import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { after, afterEach, describe, it, mock } from 'node:test';
import { project, SECRETS, testSite, type Hub } from './testing-site.ts';

const site = testSite();
after(() => site.close());
afterEach(() => mock.restoreAll());

function organisation(logins: string[]) {
  const network = globalThis.fetch;
  mock.method(globalThis, 'fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.github.com') {
      return network(input, init);
    }
    const user = url.pathname.match(/^\/users\/(.+)$/)?.[1];
    const body = user
      ? {
          login: user,
          name: user,
          avatar_url: `https://avatars.githubusercontent.com/${user}`,
          public_repos: 1,
          followers: 1,
          created_at: '2020-01-01T00:00:00Z',
        }
      : (url.searchParams.get('role') === 'admin' ? ['AmrMsCLL'] : logins).map((login) => ({
          login,
        }));
    return Response.json(body);
  });
}

async function membershipChanged(hub: Hub, delivery: string) {
  const body = JSON.stringify({ action: 'removed' });
  const response = await hub.request('/internal/github', {
    method: 'POST',
    body,
    origin: null,
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': 'organization',
      'X-GitHub-Delivery': delivery,
      'X-Hub-Signature-256': `sha256=${createHmac('sha256', SECRETS.webhook).update(body).digest('hex')}`,
    },
  });
  assert.equal(response.status, 202);
  const processed = () =>
    hub.db
      .prepare('SELECT processed_at FROM webhook_deliveries WHERE delivery_id = ?')
      .get(delivery)?.processed_at;
  while (!processed()) {
    assert.deepEqual(hub.errors, []);
    await delay(10);
  }
}

async function setup() {
  const hub = await site.hub();
  hub.member('amrmscll', 'AmrMsCLL', 'owner');
  hub.member('omar-mohamed24', 'Omar-Mohamed24');
  hub.projects([project('strata', 'amrmscll', 'AmrMsCLL')]);
  await hub.profiles.save('omar-mohamed24', { fields: { alias: 'omar' } }, 'Omar-Mohamed24');
  await hub.profiles.setShortLink(
    'omar-mohamed24',
    { name: 'cv', url: 'https://example.com/cv', listed: true },
    'Omar-Mohamed24',
  );
  const id = await hub.posts.create('omar-mohamed24', 'omar-mohamed24', 'blank');
  await hub.posts.save(
    id,
    {
      title: 'Leaving notes',
      slug: '',
      summary: 'What I learned.',
      tags: [],
      project: null,
      coverUpload: null,
      editors: [],
    },
    'omar-mohamed24',
    { edit: true, manage: true },
  );
  await hub.posts.publish(id, 'omar-mohamed24');
  return { hub, id, omar: await hub.signIn('Omar-Mohamed24') };
}

describe('a member who left the organisation', () => {
  it('no longer answers on their alias, their member page or their short links', async () => {
    const { hub } = await setup();
    assert.equal((await hub.request('/omar')).status, 200);
    assert.equal((await hub.request('/omar/go/cv')).status, 302);
    organisation(['AmrMsCLL']);
    await membershipChanged(hub, 'left');
    for (const path of ['/omar', '/members/omar-mohamed24', '/omar/go/cv', '/omar/blog']) {
      assert.equal((await hub.request(path)).status, 404, path);
    }
  });

  it('is signed out, and their old cookie opens no member page', async () => {
    const { hub, omar } = await setup();
    assert.equal((await hub.request('/blog/mine', { as: omar })).status, 200);
    organisation(['AmrMsCLL']);
    await membershipChanged(hub, 'left');
    assert.equal(await hub.sessions.read(omar.id), undefined);
    assert.equal((await hub.request('/blog/mine', { as: omar })).status, 404);
    assert.equal(
      (await hub.post('/blog/new', { template: 'blank', csrf: omar.csrf }, { as: omar })).status,
      404,
    );
    assert.equal(hub.count('posts'), 1);
  });

  it('keeps their published posts in the database but takes them off every page, feed and index', async () => {
    const { hub, id } = await setup();
    const listings = ['/blog', '/blog/feed.xml', '/blog/atom.xml', '/sitemap.xml', '/llms.txt'];
    const listed = async (path: string) => {
      const page = await hub.request(path);
      assert.equal(page.status, 200, path);
      return /\/blog\/leaving-notes/.test(await page.text());
    };
    assert.equal((await hub.request('/omar/blog/leaving-notes')).status, 200);
    for (const path of listings) {
      assert.ok(await listed(path), path);
    }
    organisation(['AmrMsCLL']);
    await membershipChanged(hub, 'left');
    assert.equal(hub.posts.read(id)?.status, 'published');
    for (const path of ['/omar/blog/leaving-notes', '/members/omar-mohamed24/blog/leaving-notes']) {
      assert.equal((await hub.request(path)).status, 404, path);
    }
    for (const path of listings) {
      assert.ok(!(await listed(path)), path);
    }
  });

  it('gets their alias and their posts back, intact, when they return', async () => {
    const { hub } = await setup();
    organisation(['AmrMsCLL']);
    await membershipChanged(hub, 'left');
    mock.restoreAll();
    organisation(['AmrMsCLL', 'Omar-Mohamed24']);
    await membershipChanged(hub, 'returned');
    assert.equal((await hub.request('/omar')).status, 200);
    assert.equal((await hub.request('/omar/blog/leaving-notes')).status, 200);
    assert.match(await (await hub.request('/blog')).text(), /Leaving notes/);
  });
});
