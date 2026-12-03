import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { ORIGIN as SITE } from '../app/meta.ts';
import { project, testSite, type Hub } from './testing-site.ts';

const site = testSite();
let hub: Hub;

before(async () => {
  hub = await site.hub();
  hub.member('amrmscll', 'AmrMsCLL', 'owner');
  hub.member('omar-mohamed24', 'Omar-Mohamed24');
  hub.member('ghost', 'Ghost');
  hub.projects([
    project('strata', 'amrmscll', 'AmrMsCLL'),
    project('pixelpocket', 'omar-mohamed24', 'Omar-Mohamed24'),
  ]);
  hub.db
    .prepare(
      "INSERT INTO releases (id, project, version, date, groups) VALUES ('strata-1.2.0', 'strata', '1.2.0', '2026-11-10', '[]')",
    )
    .run();
  await hub.profiles.save('amrmscll', { fields: { alias: 'amr' } }, 'AmrMsCLL');
  await hub.profiles.save('ghost', { fields: { listed: false } }, 'Ghost');
  for (const [author, title] of [
    ['amrmscll', 'Notes on the hub.'],
    ['ghost', 'Unseen'],
  ]) {
    const id = await hub.posts.create(author, author, 'blank');
    await hub.posts.save(
      id,
      {
        title,
        slug: '',
        summary: 'A first post.',
        tags: [],
        project: null,
        coverUpload: null,
        editors: [],
      },
      author,
      { edit: true, manage: true },
    );
    await hub.posts.publish(id, author);
  }
});
after(() => site.close());

async function sitemap() {
  const response = await hub.request('/sitemap.xml');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /xml/);
  return new Map(
    [
      ...(await response.text()).matchAll(
        /<url><loc>([^<]*)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?<\/url>/g,
      ),
    ].map(([, loc, lastmod]) => [loc, lastmod]),
  );
}

describe('the sitemap', () => {
  it('writes every address absolute, and none but the home page with a trailing slash', async () => {
    const locs = [...(await sitemap()).keys()];
    assert.ok(locs.includes(`${SITE}/`));
    for (const loc of locs) {
      assert.ok(loc.startsWith(`${SITE}/`), loc);
      assert.ok(loc === `${SITE}/` || !loc.endsWith('/'), loc);
    }
    for (const path of [
      '/amr',
      '/members/omar-mohamed24',
      '/strata',
      '/amr/blog/notes-on-the-hub',
    ]) {
      assert.ok(locs.includes(`${SITE}${path}`), path);
    }
  });

  it('writes a last change only for an entry whose date is known', async () => {
    const entries = await sitemap();
    assert.equal(
      entries.get(`${SITE}/amr/blog/notes-on-the-hub`),
      hub.db.prepare("SELECT updated_at FROM posts WHERE author = 'amrmscll'").get()!.updated_at,
    );
    assert.equal(entries.get(`${SITE}/changelog/projects/strata`), '2026-11-10');
    for (const path of ['/status', '/pixelpocket']) {
      assert.ok(entries.has(`${SITE}${path}`), path);
      assert.equal(entries.get(`${SITE}${path}`), undefined, path);
    }
  });

  it('lists a changelog page only for a project or member with releases', async () => {
    const entries = await sitemap();
    assert.ok(entries.has(`${SITE}/changelog/projects/strata`));
    assert.ok(entries.has(`${SITE}/changelog/members/amrmscll`));
    assert.ok(!entries.has(`${SITE}/changelog/projects/pixelpocket`));
    assert.ok(!entries.has(`${SITE}/changelog/members/omar-mohamed24`));
  });

  it('leaves out an unlisted member and their writing', async () => {
    const locs = [...(await sitemap()).keys()].join('\n');
    assert.doesNotMatch(locs, /ghost/);
  });
});

describe('llms.txt', () => {
  async function llms() {
    const response = await hub.request('/llms.txt');
    assert.equal(response.status, 200);
    return { response, text: await response.text() };
  }

  it('links every page with an absolute address and no trailing slash', async () => {
    const links = [...(await llms()).text.matchAll(/\]\(([^)]*)\)/g)].map(([, link]) => link);
    assert.ok(links.length > 0);
    for (const link of links) {
      assert.ok(link.startsWith(`${SITE}/`), link);
      assert.ok(!link.endsWith('/'), link);
    }
  });

  it('links the members, the projects, the epics and the status page, and each member and project', async () => {
    const { text } = await llms();
    for (const path of [
      '/members',
      '/projects',
      '/epics',
      '/status',
      '/amr',
      '/strata',
      '/pixelpocket',
    ]) {
      assert.ok(text.includes(`](${SITE}${path})`), path);
    }
    assert.doesNotMatch(text, /ghost/i);
  });

  it('is plain text that caches publicly for a while', async () => {
    const { response } = await llms();
    assert.match(response.headers.get('content-type') ?? '', /^text\/plain/);
    assert.match(response.headers.get('cache-control') ?? '', /public, max-age=[1-9]\d*/);
  });
});

describe('the share image description', () => {
  async function alt(path: string) {
    const html = await (await hub.request(path)).text();
    return html.match(/<meta property="og:image:alt" content="([^"]*)"\/>/)?.[1];
  }

  it('joins a title that ends with a period to its subtitle with one period', async () => {
    assert.equal(await alt('/amr/blog/notes-on-the-hub'), 'Notes on the hub. A first post.');
    assert.match(
      (await alt('/'))!,
      /^Software built in the open by the members of Project Graphite\. \d/,
    );
  });

  it('adds the period a title without one needs', async () => {
    assert.equal(await alt('/blog'), 'Writing by the members. project-graphite.com');
  });
});
