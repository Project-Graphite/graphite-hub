import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { request as sendRequest } from 'node:http';
import { after, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import sharp from 'sharp';
import { UPLOAD_LIMIT } from '../app/profile.ts';
import { sign } from './internal.ts';
import { ORIGIN, project, SECRETS, testSite, type Hub } from './testing-site.ts';

const site = testSite();
after(() => site.close());

const ELSEWHERE = 'https://evil.example';
const OMAR_PROFILE = { kind: 'profile', handle: 'omar-mohamed24' };

async function setup() {
  const hub = await site.hub();
  hub.member('amrmscll', 'AmrMsCLL', 'owner');
  hub.member('omar-mohamed24', 'Omar-Mohamed24');
  hub.member('nier0o', 'Nier0o');
  hub.projects([
    project('strata', 'amrmscll', 'AmrMsCLL'),
    project('pixelpocket', 'omar-mohamed24', 'Omar-Mohamed24'),
  ]);
  return {
    hub,
    owner: await hub.signIn('AmrMsCLL', true),
    omar: await hub.signIn('Omar-Mohamed24'),
    nier: await hub.signIn('Nier0o'),
  };
}

function refusedFromElsewhere(response: Response) {
  assert.ok([400, 403].includes(response.status), `answered ${response.status}`);
}

async function png() {
  const image = await sharp({
    create: { width: 40, height: 40, channels: 3, background: '#6f8fd1' },
  })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(image)], { type: 'image/png' });
}

async function draft(hub: Hub, author: string, editors: string[] = []) {
  const id = await hub.posts.create(author, author, 'blank');
  await hub.posts.save(
    id,
    {
      title: 'A draft',
      slug: '',
      summary: '',
      tags: [],
      project: null,
      coverUpload: null,
      editors,
    },
    author,
    { edit: true, manage: true },
  );
  return id;
}

describe('the messages wall', () => {
  it('takes a message only when it is posted from this site', async () => {
    const { hub } = await setup();
    const message = { intent: 'leave', body: 'Hello from Cairo', visibility: 'public' };
    assert.equal((await hub.post('/messages', message, { origin: null })).status, 403);
    refusedFromElsewhere(await hub.post('/messages', message, { origin: ELSEWHERE }));
    assert.equal(hub.count('messages'), 0);
    assert.equal((await hub.post('/messages', message)).status, 200);
    assert.equal(hub.count('messages'), 1);
  });

  it('refuses moderation to a guest, a wrong token and another origin, and leaves the wall alone', async () => {
    const { hub, omar } = await setup();
    await hub.messages.leave({
      name: '',
      body: 'Hello',
      public: true,
      trap: '',
      address: '203.0.113.7',
    });
    const [{ id }] = hub.messages.wall(10);
    const moderate = (intent: string) => ({ intent, id: String(id), csrf: omar.csrf });
    assert.equal((await hub.post('/messages', moderate('delete'))).status, 403);
    assert.equal(
      (await hub.post('/messages', { ...moderate('delete'), csrf: 'forged' }, { as: omar })).status,
      403,
    );
    assert.equal(
      (await hub.post('/messages', moderate('unpublish'), { as: omar, origin: null })).status,
      403,
    );
    refusedFromElsewhere(
      await hub.post('/messages', moderate('unpublish'), { as: omar, origin: ELSEWHERE }),
    );
    assert.equal(hub.messages.wall(10).length, 1);
    assert.equal(hub.count('messages'), 1);
  });

  it('lets any signed-in member take a message off the wall and delete it', async () => {
    const { hub, nier } = await setup();
    await hub.messages.leave({
      name: '',
      body: 'Hello',
      public: true,
      trap: '',
      address: '203.0.113.7',
    });
    const [{ id }] = hub.messages.wall(10);
    const moderate = (intent: string) => ({ intent, id: String(id), csrf: nier.csrf });
    assert.equal((await hub.post('/messages', moderate('unpublish'), { as: nier })).status, 200);
    assert.equal(hub.messages.wall(10).length, 0);
    assert.equal((await hub.post('/messages', moderate('delete'), { as: nier })).status, 200);
    assert.equal(hub.count('messages'), 0);
  });
});

describe('subscribing', () => {
  async function subscriber(hub: Hub) {
    await hub.subscribers.subscribe({
      email: 'reader@example.com',
      scope: 'all',
      cadence: 'each',
      trap: '',
      address: '203.0.113.7',
    });
    const { id } = hub.db.prepare('SELECT id FROM subscribers').get() as { id: string };
    const confirmed = await hub.subscribers.confirm(id);
    const row = () =>
      hub.db.prepare('SELECT cadence, unsubscribed_at FROM subscribers WHERE id = ?').get(id) as {
        cadence: string;
        unsubscribed_at: string | null;
      };
    const path = (purpose: 'manage' | 'unsubscribe') =>
      new URL(hub.subscribers.link(purpose, confirmed)).pathname;
    return { id, row, path };
  }

  it('takes a subscription only when it is posted from this site', async () => {
    const { hub } = await setup();
    const form = {
      intent: 'subscribe',
      email: 'reader@example.com',
      scope: 'all',
      cadence: 'each',
    };
    assert.equal((await hub.post('/subscribe', form, { origin: null })).status, 403);
    refusedFromElsewhere(await hub.post('/subscribe', form, { origin: ELSEWHERE }));
    assert.equal(hub.count('subscribers'), 0);
    assert.equal((await hub.post('/subscribe', form)).status, 200);
    assert.equal(hub.count('subscribers'), 1);
  });

  it('answers a link with a wrong signature, or one signed for another purpose, with 404 and changes nothing', async () => {
    const { hub } = await setup();
    const { row, path } = await subscriber(hub);
    assert.equal((await hub.request(`${path('manage').slice(0, -4)}AAAA`)).status, 404);
    for (const link of [
      `${path('unsubscribe').slice(0, -4)}AAAA`,
      path('unsubscribe').replace(/[^/]+$/, path('manage').split('/').at(-1)!),
    ]) {
      assert.equal((await hub.request(link)).status, 404, link);
      assert.equal(
        (await hub.post(link, { 'List-Unsubscribe': 'One-Click' }, { origin: null })).status,
        404,
        link,
      );
      assert.equal((await hub.post(link, { intent: 'unsubscribe' })).status, 404, link);
    }
    assert.equal(row().unsubscribed_at, null);
  });

  it('unsubscribes in one click from a mail client, which sends no origin', async () => {
    const { hub } = await setup();
    const { row, path } = await subscriber(hub);
    const response = await hub.post(
      path('unsubscribe'),
      { 'List-Unsubscribe': 'One-Click' },
      { origin: null },
    );
    assert.equal(response.status, 200);
    assert.ok(row().unsubscribed_at);
  });

  it('changes preferences on the manage page only from this site', async () => {
    const { hub } = await setup();
    const { row, path } = await subscriber(hub);
    const save = { intent: 'save', scope: 'all', cadence: 'weekly' };
    assert.equal((await hub.post(path('manage'), save, { origin: null })).status, 403);
    refusedFromElsewhere(await hub.post(path('manage'), save, { origin: ELSEWHERE }));
    assert.equal(row().cadence, 'each');
    assert.equal((await hub.post(path('manage'), save)).status, 200);
    assert.equal(row().cadence, 'weekly');
  });
});

describe('writing a post', () => {
  it('starts a post only for a member who sends their token from this site', async () => {
    const { hub, omar } = await setup();
    const stranger = await hub.signIn('Stranger');
    const form = { template: 'blank', csrf: omar.csrf };
    assert.equal((await hub.post('/blog/new', form)).status, 404);
    assert.equal(
      (await hub.post('/blog/new', { ...form, csrf: stranger.csrf }, { as: stranger })).status,
      404,
    );
    assert.equal(
      (await hub.post('/blog/new', { ...form, csrf: 'forged' }, { as: omar })).status,
      403,
    );
    assert.equal((await hub.post('/blog/new', form, { as: omar, origin: null })).status, 403);
    refusedFromElsewhere(await hub.post('/blog/new', form, { as: omar, origin: ELSEWHERE }));
    assert.equal(hub.count('posts'), 0);
    const created = await hub.post('/blog/new', form, { as: omar });
    assert.equal(created.status, 302);
    const { id, author } = hub.db.prepare('SELECT id, author FROM posts').get() as {
      id: string;
      author: string;
    };
    assert.equal(created.headers.get('location'), `/blog/${id}/edit`);
    assert.equal(author, 'omar-mohamed24');
  });

  it('trashes a post from the list only for its author or the owner', async () => {
    const { hub, owner, omar, nier } = await setup();
    const id = await draft(hub, 'omar-mohamed24');
    const trash = (as: { csrf: string }) => ({ intent: 'trash', id, csrf: as.csrf });
    assert.equal((await hub.post('/blog/mine', trash(omar))).status, 404);
    assert.equal((await hub.post('/blog/mine', trash(nier), { as: nier })).status, 404);
    assert.equal(
      (await hub.post('/blog/mine', { ...trash(omar), csrf: 'forged' }, { as: omar })).status,
      403,
    );
    assert.equal(
      (await hub.post('/blog/mine', trash(omar), { as: omar, origin: null })).status,
      403,
    );
    assert.equal(hub.posts.read(id)?.status, 'draft');
    assert.equal((await hub.post('/blog/mine', trash(omar), { as: omar })).status, 200);
    assert.equal(hub.posts.read(id)?.status, 'trashed');
    const another = await draft(hub, 'omar-mohamed24');
    assert.equal(
      (await hub.post('/blog/mine', { ...trash(owner), id: another }, { as: owner })).status,
      200,
    );
    assert.equal(hub.posts.read(another)?.status, 'trashed');
  });

  it('refuses the post editor to a guest and to a member who is neither author nor editor', async () => {
    const { hub, omar, nier } = await setup();
    const id = await draft(hub, 'omar-mohamed24');
    const before = hub.posts.read(id);
    const fields = JSON.stringify({
      title: 'Taken over',
      slug: '',
      summary: '',
      tags: [],
      project: null,
      coverUpload: null,
      editors: [],
    });
    for (const form of [
      { intent: 'save', fields },
      { intent: 'publish' },
      { intent: 'schedule', at: new Date(Date.now() + 86_400_000).toISOString() },
      { intent: 'trash' },
    ] as Record<string, string>[]) {
      assert.equal(
        (await hub.post(`/blog/${id}/edit`, { ...form, csrf: omar.csrf })).status,
        404,
        `${form.intent} by a guest`,
      );
      assert.equal(
        (await hub.post(`/blog/${id}/edit`, { ...form, csrf: nier.csrf }, { as: nier })).status,
        404,
        `${form.intent} by another member`,
      );
    }
    assert.deepEqual(hub.posts.read(id), before);
  });

  it('lets an editor save a post but keeps publishing, scheduling and trashing to its author and the owner', async () => {
    const { hub, owner, omar, nier } = await setup();
    const id = await draft(hub, 'omar-mohamed24', ['nier0o']);
    const act = (intent: string, as: { cookie: string; csrf: string }, extra = {}) =>
      hub.post(`/blog/${id}/edit`, { intent, csrf: as.csrf, ...extra }, { as });
    const later = { at: new Date(Date.now() + 86_400_000).toISOString() };
    const fields = (title: string) =>
      JSON.stringify({
        title,
        slug: '',
        summary: '',
        tags: [],
        project: null,
        coverUpload: null,
        editors: ['nier0o'],
      });
    assert.equal((await act('save', nier, { fields: fields('Edited by Nier') })).status, 200);
    assert.equal(hub.posts.read(id)?.title, 'Edited by Nier');
    assert.equal((await act('publish', nier)).status, 404);
    assert.equal((await act('schedule', nier, later)).status, 404);
    assert.equal((await act('trash', nier)).status, 404);
    assert.equal(hub.posts.read(id)?.status, 'draft');
    assert.equal((await act('schedule', omar, later)).status, 200);
    assert.equal(hub.posts.read(id)?.status, 'scheduled');
    assert.equal((await act('publish', owner)).status, 200);
    assert.equal(hub.posts.read(id)?.status, 'published');
    const trashed = await act('trash', omar);
    assert.equal(trashed.status, 302);
    assert.equal(trashed.headers.get('location'), '/blog/mine');
    assert.equal(hub.posts.read(id)?.status, 'trashed');
  });

  it('refuses the author a wrong token or a post with no origin in the post editor', async () => {
    const { hub, omar } = await setup();
    const id = await draft(hub, 'omar-mohamed24');
    assert.equal(
      (await hub.post(`/blog/${id}/edit`, { intent: 'publish', csrf: 'forged' }, { as: omar }))
        .status,
      403,
    );
    assert.equal(
      (
        await hub.post(
          `/blog/${id}/edit`,
          { intent: 'publish', csrf: omar.csrf },
          { as: omar, origin: null },
        )
      ).status,
      403,
    );
    refusedFromElsewhere(
      await hub.post(
        `/blog/${id}/edit`,
        { intent: 'publish', csrf: omar.csrf },
        { as: omar, origin: ELSEWHERE },
      ),
    );
    assert.equal(hub.posts.read(id)?.status, 'draft');
  });

  it('stores a post image only for a member who sends their token from this site', async () => {
    const { hub, omar } = await setup();
    const form = async (csrf: string) => {
      const body = new FormData();
      body.set('csrf', csrf);
      body.set('file', await png(), 'image.png');
      return body;
    };
    assert.equal((await hub.post('/blog/upload', await form(omar.csrf))).status, 404);
    assert.equal((await hub.post('/blog/upload', await form('forged'), { as: omar })).status, 403);
    assert.equal(
      (await hub.post('/blog/upload', await form(omar.csrf), { as: omar, origin: null })).status,
      403,
    );
    assert.equal(hub.count('uploads'), 0);
    assert.equal((await hub.post('/blog/upload', await form(omar.csrf), { as: omar })).status, 200);
    assert.deepEqual(
      { ...hub.db.prepare('SELECT owner, kind FROM uploads').get() },
      { owner: 'omar-mohamed24', kind: 'post' },
    );
  });
});

describe('editing on the page', () => {
  const headline = (hub: Hub) => hub.profiles.read('omar-mohamed24').headline;
  const patch = (text: string) =>
    JSON.stringify({ target: OMAR_PROFILE, fields: { headline: text } });

  it('refuses /edit to a guest, to another member, to a wrong token and to another origin, and changes nothing', async () => {
    const { hub, omar, nier } = await setup();
    const before = headline(hub);
    assert.equal((await hub.post('/edit', { patch: patch('Guest'), csrf: omar.csrf })).status, 404);
    assert.equal(
      (await hub.post('/edit', { patch: patch('Nier'), csrf: nier.csrf }, { as: nier })).status,
      404,
    );
    assert.equal(
      (await hub.post('/edit', { patch: patch('Forged'), csrf: 'forged' }, { as: omar })).status,
      403,
    );
    assert.equal(
      (
        await hub.post(
          '/edit',
          { patch: patch('No origin'), csrf: omar.csrf },
          { as: omar, origin: null },
        )
      ).status,
      403,
    );
    refusedFromElsewhere(
      await hub.post(
        '/edit',
        { patch: patch('Elsewhere'), csrf: omar.csrf },
        { as: omar, origin: ELSEWHERE },
      ),
    );
    assert.equal(headline(hub), before);
    assert.equal(hub.count('versions'), 0);
    assert.equal(
      (await hub.post('/edit', { patch: patch('Mine'), csrf: omar.csrf }, { as: omar })).status,
      200,
    );
    assert.equal(headline(hub), 'Mine');
  });

  it('stores an image through /edit/upload only for a target the viewer may edit', async () => {
    const { hub, omar, nier } = await setup();
    const form = async (csrf: string) => {
      const body = new FormData();
      body.set('csrf', csrf);
      body.set('target', JSON.stringify(OMAR_PROFILE));
      body.set('kind', 'avatar');
      body.set('file', await png(), 'avatar.png');
      return body;
    };
    assert.equal((await hub.post('/edit/upload', await form(omar.csrf))).status, 404);
    assert.equal((await hub.post('/edit/upload', await form(nier.csrf), { as: nier })).status, 404);
    assert.equal((await hub.post('/edit/upload', await form('forged'), { as: omar })).status, 403);
    assert.equal(hub.count('uploads'), 0);
    assert.equal((await hub.post('/edit/upload', await form(omar.csrf), { as: omar })).status, 200);
    assert.equal(hub.count('uploads'), 1);
  });

  it('restores through /edit/restore only a version the viewer may edit', async () => {
    const { hub, omar, nier } = await setup();
    await hub.post('/edit', { patch: patch('First'), csrf: omar.csrf }, { as: omar });
    await hub.post('/edit', { patch: patch('Second'), csrf: omar.csrf }, { as: omar });
    const { id } = hub.db
      .prepare(
        "SELECT min(id) AS id FROM versions WHERE kind = 'profile' AND key = 'omar-mohamed24'",
      )
      .get() as { id: number };
    const restore = (csrf: string) => ({ version: String(id), csrf });
    assert.equal((await hub.post('/edit/restore', restore(omar.csrf))).status, 404);
    assert.equal((await hub.post('/edit/restore', restore(nier.csrf), { as: nier })).status, 404);
    assert.equal((await hub.post('/edit/restore', restore('forged'), { as: omar })).status, 403);
    assert.equal(headline(hub), 'Second');
    assert.equal((await hub.post('/edit/restore', restore(omar.csrf), { as: omar })).status, 200);
    assert.notEqual(headline(hub), 'Second');
  });

  it('answers GET /edit/history with 404 to a guest and to a member asking about another member', async () => {
    const { hub, owner, nier } = await setup();
    const history = `/edit/history?target=${encodeURIComponent(JSON.stringify(OMAR_PROFILE))}`;
    assert.equal((await hub.request(history)).status, 404);
    assert.equal((await hub.request(history, { as: nier })).status, 404);
    assert.equal((await hub.request(history, { as: owner })).status, 200);
  });
});

describe('signing out', () => {
  it('ends only a session that sends its own token from this site', async () => {
    const { hub, omar } = await setup();
    assert.equal((await hub.post('/auth/sign-out', { csrf: omar.csrf })).status, 403);
    assert.equal((await hub.post('/auth/sign-out', { csrf: 'forged' }, { as: omar })).status, 403);
    assert.equal(
      (await hub.post('/auth/sign-out', { csrf: omar.csrf }, { as: omar, origin: null })).status,
      403,
    );
    assert.equal(
      (await hub.post('/auth/sign-out', { csrf: omar.csrf }, { as: omar, origin: ELSEWHERE }))
        .status,
      403,
    );
    assert.ok(await hub.sessions.read(omar.id));
    const signedOut = await hub.post('/auth/sign-out', { csrf: omar.csrf }, { as: omar });
    assert.equal(signedOut.status, 303);
    assert.equal(signedOut.headers.get('location'), '/');
    assert.equal(await hub.sessions.read(omar.id), undefined);
  });
});

describe('counting views', () => {
  it('counts a view only when it is sent from this site', async () => {
    const { hub } = await setup();
    const view = (origin: string | null) =>
      hub.request('/views/project/strata', {
        method: 'POST',
        origin,
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/140.0' },
      });
    assert.equal((await view(ELSEWHERE)).status, 204);
    assert.equal((await view(null)).status, 204);
    assert.equal(hub.count('views'), 0);
    assert.equal((await view(ORIGIN)).status, 204);
    assert.equal(hub.count('views'), 1);
  });
});

describe('internal routes', () => {
  const report = JSON.stringify({
    project: 'strata',
    tag: 'sha-0123456789abcdef',
    startedAt: '2026-11-20T10:00:00.000Z',
    finishedAt: '2026-11-20T10:01:00.000Z',
    ok: true,
  });
  const signed = (body: string, { secret = SECRETS.deploys, age = 0 } = {}) => {
    const stamp = String(Math.floor(Date.now() / 1000) - age);
    return {
      'Content-Type': 'application/json',
      'X-Graphite-Timestamp': stamp,
      'X-Graphite-Signature': sign(secret, stamp, body),
    };
  };
  const deploy = (hub: Hub, headers: Record<string, string>) =>
    hub.request('/internal/deploys', { method: 'POST', body: report, headers, origin: null });

  it('records a deploy report only when it is signed, fresh, sent once and not through the edge', async () => {
    const { hub } = await setup();
    assert.equal((await deploy(hub, { 'Content-Type': 'application/json' })).status, 404);
    assert.equal((await deploy(hub, signed(report, { secret: 'wrong' }))).status, 404);
    assert.equal((await deploy(hub, signed(report, { age: 600 }))).status, 404);
    assert.equal(
      (await deploy(hub, { ...signed(report), 'X-Forwarded-For': '173.245.48.10' })).status,
      404,
    );
    assert.equal(hub.count('deploys'), 0);
    const headers = signed(report);
    assert.equal((await deploy(hub, headers)).status, 204);
    assert.equal((await deploy(hub, headers)).status, 404);
    assert.equal(hub.count('deploys'), 1);
  });

  it('answers /internal/metrics only to a fresh signed request that did not come through the edge', async () => {
    const { hub } = await setup();
    const metrics = (headers: Record<string, string>) =>
      hub.request('/internal/metrics', { headers, origin: null });
    assert.equal((await metrics({})).status, 404);
    assert.equal((await metrics(signed('', { secret: 'wrong' }))).status, 404);
    assert.equal((await metrics(signed('', { age: 600 }))).status, 404);
    assert.equal(
      (await metrics({ ...signed(''), 'X-Forwarded-For': '173.245.48.10' })).status,
      404,
    );
    const answered = await metrics(signed(''));
    assert.equal(answered.status, 200);
    assert.match(answered.headers.get('content-type') ?? '', /json/);
  });

  it('records a GitHub delivery only when its signature is valid, and only once', async () => {
    const { hub } = await setup();
    const body = JSON.stringify({ zen: 'Keep it logically awesome.' });
    const deliver = (secret?: string) =>
      hub.request('/internal/github', {
        method: 'POST',
        body,
        origin: null,
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'ping',
          'X-GitHub-Delivery': 'delivery-1',
          ...(secret
            ? {
                'X-Hub-Signature-256': `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`,
              }
            : {}),
        },
      });
    assert.equal((await deliver()).status, 404);
    assert.equal((await deliver('wrong')).status, 404);
    assert.equal(hub.count('webhook_deliveries'), 0);
    assert.equal((await deliver(SECRETS.webhook)).status, 202);
    assert.equal((await deliver(SECRETS.webhook)).status, 200);
    assert.equal(hub.count('webhook_deliveries'), 1);
  });
});

describe('request bodies', () => {
  it('takes an image at the upload limit on both upload routes', async () => {
    const { hub, omar } = await setup();
    const noise = await sharp({
      create: {
        width: 1200,
        height: 1200,
        channels: 3,
        background: '#000000',
        noise: { type: 'gaussian', mean: 128, sigma: 40 },
      },
    })
      .png()
      .toBuffer();
    const image = new Uint8Array(UPLOAD_LIMIT);
    image.set(noise);
    for (const path of ['/blog/upload', '/edit/upload']) {
      const body = new FormData();
      body.set('csrf', omar.csrf);
      body.set('target', JSON.stringify(OMAR_PROFILE));
      body.set('kind', 'avatar');
      body.set('file', new Blob([image], { type: 'image/png' }), 'large.png');
      assert.equal((await hub.post(path, body, { as: omar })).status, 200, path);
    }
    assert.equal(hub.count('uploads'), 2);
  });

  const oversized = `intent=leave&visibility=public&body=Hello&padding=${'x'.repeat(2_000_000)}`;

  it('answers a 2 MB form with a declared length with 413, and the action writes nothing', async () => {
    const { hub } = await setup();
    const response = await hub.request('/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: oversized,
    });
    assert.equal(response.status, 413);
    assert.equal(hub.count('messages'), 0);
    assert.equal(hub.count('errors'), 0);
  });

  it('answers a 2 MB form sent in chunks with no length with 413, and the action writes nothing', async () => {
    const { hub } = await setup();
    const answered = await new Promise<{ status?: number; body: string }>((resolve, reject) => {
      const outgoing = sendRequest(new URL('/messages', hub.url), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: ORIGIN,
          'X-Forwarded-Host': new URL(ORIGIN).host,
        },
      });
      outgoing.on('response', (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (body += chunk));
        response.on('end', () => resolve({ status: response.statusCode, body }));
      });
      outgoing.on('error', reject);
      for (let at = 0; at < oversized.length; at += 65_536) {
        outgoing.write(oversized.slice(at, at + 65_536));
      }
      outgoing.end();
    });
    assert.deepEqual(answered, { status: 413, body: 'That is too large.' });
    assert.equal(hub.count('messages'), 0);
    assert.equal(hub.count('errors'), 0);
  });

  it('answers an image over the upload limit with 413 and stores nothing', async () => {
    const { hub, omar } = await setup();
    const body = new FormData();
    body.set('csrf', omar.csrf);
    body.set('target', JSON.stringify(OMAR_PROFILE));
    body.set('kind', 'avatar');
    body.set(
      'file',
      new Blob([new Uint8Array(UPLOAD_LIMIT + 131_072)], { type: 'image/png' }),
      'large.png',
    );
    assert.equal((await hub.post('/edit/upload', body, { as: omar })).status, 413);
    assert.equal(hub.count('uploads'), 0);
    assert.equal(hub.count('errors'), 0);
  });
});

describe('unlisted members', () => {
  async function unlisted() {
    const signedIn = await setup();
    signedIn.hub.member('ghost', 'Ghost');
    await signedIn.hub.profiles.save('ghost', { fields: { listed: false } }, 'Ghost');
    return { ...signedIn, ghost: await signedIn.hub.signIn('Ghost') };
  }

  it('opens an unlisted member’s page to signed-in members and never names them to a guest', async () => {
    const { hub, omar } = await unlisted();
    assert.equal((await hub.request('/members/ghost', { as: omar })).status, 200);
    assert.equal((await hub.request('/members/ghost')).status, 404);
    for (const path of ['/', '/members']) {
      assert.doesNotMatch(await (await hub.request(path)).text(), /ghost/i, path);
    }
  });

  it('gives each live stream its audience: public events to guests, drafts and messages to members, everything to the owner', async () => {
    const { hub, owner, omar, ghost } = await unlisted();
    const listen = async (as?: { cookie: string }) => {
      const stop = new AbortController();
      const response = await hub.request(
        '/live?topics=presence,messages,posts,errors,subscribers,console,sessions',
        { as, origin: null, signal: stop.signal },
      );
      const stream = { text: '', stop: () => stop.abort(), read: Promise.resolve() };
      stream.read = response
        .body!.pipeThrough(new TextDecoderStream())
        .pipeTo(new WritableStream({ write: (chunk) => void (stream.text += chunk) }))
        .catch((error: unknown) => assert.equal((error as Error).name, 'AbortError'));
      return stream;
    };
    const topics = (text: string) => [
      ...new Set(
        text
          .split('\n')
          .filter((line) => line.startsWith('data: '))
          .map((line) => (JSON.parse(line.slice(6)) as { topic: string }).topic)
          .filter((topic) => topic !== 'presence'),
      ),
    ];
    const streams = {
      guest: await listen(),
      member: await listen(omar),
      owner: await listen(owner),
      ghost: await listen(ghost),
    };
    const arrived = async (name: keyof typeof streams, pattern: RegExp) => {
      const deadline = Date.now() + 5_000;
      while (!pattern.test(streams[name].text)) {
        assert.ok(Date.now() < deadline, `the ${name} stream received no ${pattern} within 5 s`);
        await delay(20);
      }
    };
    await arrived('member', /"ghost"/);
    await hub.messages.leave({
      name: '',
      body: 'Only for you',
      public: false,
      trap: '',
      address: '203.0.113.7',
    });
    await hub.posts.create('omar-mohamed24', 'omar-mohamed24', 'blank');
    await hub.subscribers.subscribe({
      email: 'reader@example.com',
      scope: 'all',
      cadence: 'each',
      trap: '',
      address: '203.0.113.7',
    });
    for (const [topic, kind, key] of [
      ['errors', 'error', undefined],
      ['console', 'lifecycle', undefined],
      ['sessions', 'revoked', 'nier0o'],
    ]) {
      await hub.bus.publish({
        topic: topic!,
        kind: kind!,
        key,
        public: false,
        summary: kind!,
        detail: {},
        at: new Date().toISOString(),
      });
    }
    await hub.bus.publish({
      topic: 'presence',
      kind: 'delivered',
      public: true,
      summary: 'delivered',
      detail: {},
      at: new Date().toISOString(),
    });
    for (const name of Object.keys(streams) as (keyof typeof streams)[]) {
      await arrived(name, /"kind":"delivered"/);
    }
    assert.deepEqual(topics(streams.guest.text), []);
    assert.deepEqual(topics(streams.member.text).sort(), ['messages', 'posts']);
    assert.deepEqual(topics(streams.owner.text).sort(), [
      'console',
      'errors',
      'messages',
      'posts',
      'sessions',
      'subscribers',
    ]);
    assert.match(streams.member.text, /"ghost"/);
    assert.doesNotMatch(streams.guest.text, /ghost/i);
    await hub.messages.leave({
      name: '',
      body: 'Hello',
      public: true,
      trap: '',
      address: '203.0.113.7',
    });
    await arrived('guest', /"topic":"messages"/);
    assert.deepEqual(topics(streams.guest.text), ['messages']);
    assert.doesNotMatch(streams.guest.text, /ghost/i);
    for (const stream of Object.values(streams)) {
      stream.stop();
      await stream.read;
    }
  });
});
