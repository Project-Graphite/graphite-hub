import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Redis } from 'ioredis';
import type { ServerBuild } from 'react-router';
import type { ViteDevServer } from 'vite';
import { createAdmin } from './admin.ts';
import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { createBus } from './bus.ts';
import { createCollab } from './collab.ts';
import { config } from './config.ts';
import { createEdit } from './edit.ts';
import { createErrors } from './errors.ts';
import { createJobs } from './jobs.ts';
import { createLive } from './live.ts';
import { createMessages } from './messages.ts';
import { createMetrics } from './metrics.ts';
import { createPosts } from './posts.ts';
import { createPresence } from './presence.ts';
import { createProfiles } from './profiles.ts';
import { createProjects } from './projects.ts';
import { createReads } from './reads.ts';
import { applyEntries, type RegistryEntry } from './registry.ts';
import { createSessions } from './sessions.ts';
import { createSettings } from './settings.ts';
import { createShare } from './share.ts';
import { createSnapshot } from './snapshot.ts';
import { createSubscribers } from './subscribers.ts';
import { createSync } from './sync.ts';
import { createUploads } from './uploads.ts';
import { createViews } from './views.ts';
import { memoryDatabase } from './testing.ts';

export const ORIGIN = new URL(config.appUrl).origin;

export const SECRETS = { webhook: 'test-webhook-secret', deploys: 'test-deploy-secret' };

export function project(slug: string, owner: string, login: string): RegistryEntry {
  return {
    slug,
    kind: 'project',
    name: slug,
    summary: 'A project summary long enough to pass.',
    repo: `project-graphite/${slug}`,
    owner,
    authors: [login],
    status: 'live',
    deploy: { kind: 'compose', host: `${slug}.project-graphite.com` },
  };
}

async function openHub(build: () => Promise<ServerBuild>, assets: ViteDevServer['middlewares']) {
  Object.assign(config, { webhookSecret: SECRETS.webhook, deployReportSecret: SECRETS.deploys });
  const db = memoryDatabase();
  const prefix = `hub-test:${randomUUID()}:`;
  const redis = new Redis(config.redisUrl, {
    keyPrefix: prefix,
    maxRetriesPerRequest: 2,
    lazyConnect: true,
  });
  await redis.connect().catch((error: unknown) => {
    redis.disconnect();
    throw new Error('The test site cannot reach Redis at REDIS_URL', { cause: error });
  });
  const uploadsDirectory = mkdtempSync(path.join(tmpdir(), 'hub-site-'));
  const bus = createBus(db, redis);
  const capture = createErrors(db, bus, async () => true);
  const sessions = createSessions(redis, config.sessionSecret);
  const settings = createSettings(db, bus);
  const snapshot = createSnapshot(db, bus, settings);
  const auth = createAuth(sessions, redis, (login) => snapshot.departed(login));
  const presence = createPresence(redis, bus, (handle) =>
    snapshot.get().members.some((member) => member.handle === handle && member.listed),
  );
  const jobs = createJobs(db, {}, capture);
  const subscribers = createSubscribers(db, jobs, bus, {
    secret: config.sessionSecret,
    origin: ORIGIN,
    allow: async () => true,
    settings: settings.get,
    directory: snapshot.get,
    deliver: async () => randomUUID(),
  });
  const posts = createPosts(db, bus, jobs, subscribers.queuePost);
  const collab = createCollab(db, posts, sessions, bus);
  const profiles = createProfiles(db, bus);
  const projects = createProjects(db, bus);
  const uploads = createUploads(db, uploadsDirectory, async () => true);
  const messages = createMessages(db, bus, async () => true, config.sessionSecret);
  const views = createViews(db, redis, bus, {
    exists: (kind, key) =>
      kind === 'post'
        ? snapshot.get().posts.some((post) => post.id === key)
        : snapshot.get().projects.some((entry) => entry.slug === key),
    allow: async () => true,
  });
  const app = createApp(
    {
      db,
      redis,
      bus,
      snapshot,
      settings,
      reads: createReads(db, bus),
      admin: createAdmin(db, bus, settings, sessions),
      share: createShare(),
      profiles,
      projects,
      edit: createEdit(db, { settings, profiles, projects, uploads }),
      uploads,
      messages,
      posts,
      subscribers,
      collab,
      presence,
      views,
      auth,
      live: createLive(bus, auth, presence, {
        handleOf: (login) =>
          db
            .prepare(
              'SELECT handle FROM members WHERE login = ? COLLATE NOCASE AND left_at IS NULL',
            )
            .get(login)?.handle as string | undefined,
        countryOf: () => undefined,
      }),
      sync: createSync(db, bus, sessions, capture),
      capture,
      metrics: createMetrics(),
    },
    build,
    uploadsDirectory,
    assets,
  );
  const server = await new Promise<Server>((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  function member(handle: string, login: string, role: 'owner' | 'member' = 'member') {
    db.prepare(
      "INSERT INTO members (handle, login, name, avatar_url, role, joined_at, synced_at) VALUES (?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')",
    ).run(handle, login, login, `https://avatars.githubusercontent.com/${login}`, role);
  }

  async function signIn(login: string, owner = false) {
    const id = await sessions.create(
      login,
      owner,
      `https://avatars.githubusercontent.com/${login}`,
      'token',
    );
    return { id, cookie: `hub_session=${id}`, csrf: (await sessions.read(id))!.csrf };
  }

  function request(
    pathname: string,
    init: RequestInit & { as?: { cookie: string }; origin?: string | null } = {},
  ) {
    const { as, origin = ORIGIN, headers, ...rest } = init;
    return fetch(`${url}${pathname}`, {
      redirect: 'manual',
      ...rest,
      headers: {
        'X-Forwarded-Host': new URL(ORIGIN).host,
        ...(origin ? { Origin: origin } : {}),
        ...(as ? { Cookie: as.cookie } : {}),
        ...headers,
      },
    });
  }

  function post(
    pathname: string,
    fields: Record<string, string> | FormData,
    init: { as?: { cookie: string }; origin?: string | null } = {},
  ) {
    return request(pathname, {
      method: 'POST',
      body: fields instanceof FormData ? fields : new URLSearchParams(fields),
      ...init,
    });
  }

  function count(table: string) {
    return db.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n as number;
  }

  async function close() {
    try {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await collab.destroy();
      jobs.stop();
      const keys = await redis.keys(`${prefix}*`);
      if (keys.length > 0) {
        await redis.del(...keys.map((key) => key.slice(prefix.length)));
      }
    } finally {
      redis.disconnect();
      rmSync(uploadsDirectory, { recursive: true, force: true });
    }
  }

  return {
    url,
    db,
    bus,
    sessions,
    posts,
    profiles,
    subscribers,
    messages,
    member,
    projects: (entries: RegistryEntry[]) => applyEntries(db, entries, '2026-01-01T00:00:00.000Z'),
    signIn,
    request,
    post,
    count,
    close,
  };
}

export type Hub = Awaited<ReturnType<typeof openHub>>;

let vite: Promise<ViteDevServer> | undefined;
let cacheDir: string | undefined;
let sites = 0;

export function testSite() {
  const open: Hub[] = [];
  sites += 1;
  return {
    async hub() {
      vite ??= import('vite').then(({ createServer }) => {
        cacheDir = mkdtempSync(path.join(tmpdir(), 'hub-vite-'));
        return createServer({
          appType: 'custom',
          logLevel: 'silent',
          cacheDir,
          server: { middlewareMode: true, hmr: false, watch: null },
        });
      });
      const server = await vite;
      const hub = await openHub(
        () => server.ssrLoadModule('virtual:react-router/server-build') as Promise<ServerBuild>,
        server.middlewares,
      );
      open.push(hub);
      return hub;
    },
    async close() {
      try {
        await Promise.all(open.map((hub) => hub.close()));
      } finally {
        sites -= 1;
        if (sites === 0) {
          try {
            await (await vite)?.close();
          } finally {
            if (cacheDir) {
              rmSync(cacheDir, { recursive: true, force: true });
            }
          }
        }
      }
    },
  };
}
