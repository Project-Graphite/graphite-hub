import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { publicDirectory } from '../app/model.ts';
import { createBus } from './bus.ts';
import { createProfiles } from './profiles.ts';
import { createProjects } from './projects.ts';
import type { Redis } from './redis.ts';
import { applyEntries, type RegistryEntry } from './registry.ts';
import { createSettings } from './settings.ts';
import { createSnapshot } from './snapshot.ts';
import { memoryDatabase } from './testing.ts';

const entry = (slug: string, owner: string, login: string): RegistryEntry => ({
  slug,
  kind: 'project',
  name: slug,
  summary: 'A project summary long enough to pass.',
  repo: `project-graphite/${slug}`,
  owner,
  authors: [login],
  status: 'live',
  deploy: { kind: 'compose', host: `${slug}.project-graphite.com` },
});

function setup() {
  const db = memoryDatabase();
  for (const [handle, login] of [
    ['amrmscll', 'AmrMsCLL'],
    ['omar-mohamed24', 'Omar-Mohamed24'],
  ]) {
    db.prepare(
      "INSERT INTO members (handle, login, name, avatar_url, role, joined_at, synced_at) VALUES (?, ?, ?, '', 'member', '2026-01-01', '2026-01-01')",
    ).run(handle, login, login);
  }
  applyEntries(
    db,
    [
      entry('strata', 'amrmscll', 'AmrMsCLL'),
      entry('pixelpocket', 'omar-mohamed24', 'Omar-Mohamed24'),
    ],
    '2026-11-01T00:00:00.000Z',
  );
  for (const project of ['strata', 'pixelpocket']) {
    db.prepare(
      "INSERT INTO releases (id, project, version, date, groups) VALUES (?, ?, '1.0.0', '2026-11-02', '[]')",
    ).run(`${project}-1.0.0`, project);
  }
  for (const author of ['amrmscll', 'omar-mohamed24']) {
    db.prepare(
      `INSERT INTO posts (id, author, slug, title, status, published_at, reading_minutes, created_at, updated_at, updated_by)
       VALUES (?, ?, 'hello', 'Hello', 'published', '2026-11-03T00:00:00.000Z', 1, '2026-11-03', '2026-11-03', ?)`,
    ).run(`${author}-hello`, author, author);
  }
  const bus = createBus(db, { xadd: async () => '1-0' } as unknown as Redis);
  const settings = createSettings(db, bus);
  return {
    db,
    bus,
    snapshot: createSnapshot(db, bus, settings),
    projects: createProjects(db, bus),
    profiles: createProfiles(db, bus),
  };
}

describe('the directory snapshot', () => {
  it('shows a project and a profile change on the next read after the write', async () => {
    const { snapshot, projects, profiles } = setup();
    assert.equal(
      snapshot.get().projects.find((project) => project.slug === 'strata')?.name,
      'strata',
    );
    await projects.save('strata', { name: 'Strata' }, 'AmrMsCLL');
    assert.equal(
      snapshot.get().projects.find((project) => project.slug === 'strata')?.name,
      'Strata',
    );
    await profiles.save('amrmscll', { fields: { headline: 'Builds the hub.' } }, 'AmrMsCLL');
    assert.equal(
      snapshot.get().members.find((member) => member.handle === 'amrmscll')?.headline,
      'Builds the hub.',
    );
  });

  it('leaves out a project the registry removed, with its releases', () => {
    const { db, snapshot } = setup();
    applyEntries(db, [entry('strata', 'amrmscll', 'AmrMsCLL')], '2026-11-04T00:00:00.000Z');
    const directory = snapshot.get();
    assert.deepEqual(
      directory.projects.map((project) => project.slug),
      ['strata'],
    );
    assert.deepEqual(
      directory.releases.map((release) => release.project),
      ['strata'],
    );
  });

  it('leaves out a project its owner unlisted, with its releases', async () => {
    const { snapshot, projects } = setup();
    await projects.save('pixelpocket', { listed: false }, 'Omar-Mohamed24');
    const directory = snapshot.get();
    assert.ok(!directory.projects.some((project) => project.slug === 'pixelpocket'));
    assert.ok(!directory.releases.some((release) => release.project === 'pixelpocket'));
  });

  it('knows a login whose member left until a member sync brings them back, and no login it has no row for', async () => {
    const { db, bus, snapshot } = setup();
    const synced = (leftAt: string | null) => {
      db.prepare("UPDATE members SET left_at = ? WHERE handle = 'omar-mohamed24'").run(leftAt);
      return bus.publish({
        topic: 'members',
        kind: 'members',
        public: true,
        summary: 'Members synced',
        detail: {},
        at: '2026-11-04T00:00:00.000Z',
      });
    };
    assert.equal(snapshot.departed('Omar-Mohamed24'), false);
    await synced('2026-11-04T00:00:00.000Z');
    assert.equal(snapshot.departed('Omar-Mohamed24'), true);
    assert.equal(snapshot.departed('omar-mohamed24'), true);
    assert.equal(snapshot.departed('AmrMsCLL'), false);
    assert.equal(snapshot.departed('Newcomer'), false);
    await synced(null);
    assert.equal(snapshot.departed('Omar-Mohamed24'), false);
  });

  it('leaves out a member who left the organisation, with their posts', () => {
    const { db, snapshot } = setup();
    db.prepare(
      "UPDATE members SET left_at = '2026-11-04T00:00:00.000Z' WHERE handle = 'omar-mohamed24'",
    ).run();
    const directory = snapshot.get();
    assert.deepEqual(
      directory.members.map((member) => member.handle),
      ['amrmscll'],
    );
    assert.deepEqual(
      directory.posts.map((post) => post.author),
      ['amrmscll'],
    );
  });

  it('gives visitors a directory without unlisted members or their posts', async () => {
    const { snapshot, profiles } = setup();
    await profiles.save('omar-mohamed24', { fields: { listed: false } }, 'Omar-Mohamed24');
    const visible = publicDirectory(snapshot.get());
    assert.deepEqual(
      visible.members.map((member) => member.handle),
      ['amrmscll'],
    );
    assert.deepEqual(
      visible.posts.map((post) => post.author),
      ['amrmscll'],
    );
  });
});
