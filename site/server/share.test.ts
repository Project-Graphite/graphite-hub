import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createModel } from '../app/model.ts';
import { shareAlt, shareCard, shareHash, sharePath } from '../app/share.ts';
import type { Directory } from '../app/types.ts';
import { shareSvg, wrap } from './share.ts';

const directory = {
  members: [
    {
      handle: 'amrmscll',
      github: 'AmrMsCLL',
      name: 'Amr',
      alias: null,
      accent: '#6f8fd1',
      headline: 'Engineer',
      path: '/members/amrmscll',
    },
  ],
  projects: [
    {
      slug: 'strata',
      parent: null,
      kind: 'project',
      name: 'Strata',
      summary: 'A personal workspace.',
      owner: 'amrmscll',
      url: 'https://strata.project-graphite.com',
      path: '/strata',
    },
  ],
  releases: [],
  posts: [],
} as unknown as Directory;

describe('share cards', () => {
  const model = createModel(directory);
  const card = (path: string) => shareCard(model, path, 'Headline');

  it('maps a project to its name, summary and owner accent, and a member to theirs', () => {
    assert.deepEqual(card('/strata'), {
      label: 'strata.project-graphite.com',
      title: 'Strata',
      subtitle: 'A personal workspace.',
      accent: '#6f8fd1',
    });
    assert.equal(card('/members/amrmscll')?.title, 'Amr');
    assert.equal(card('/')?.title, 'Headline');
    assert.equal(card('/projects/nope'), undefined);
  });

  it('describes the image in one sentence end, whether or not the title has its own', () => {
    const home = shareCard(model, '/', 'Software built in the open by the members.')!;
    assert.equal(shareAlt(home), `Software built in the open by the members. ${home.subtitle}`);
    assert.equal(shareAlt(card('/strata')!), 'Strata. A personal workspace.');
  });

  it('gives a changelog page a card naming what it logs', () => {
    assert.deepEqual(card('/changelog/projects/strata'), {
      label: 'changelog',
      title: 'Strata changelog',
      subtitle: 'no releases yet',
      accent: '#6f8fd1',
    });
    assert.equal(card('/changelog/members/amrmscll')?.title, 'Amr changelog');
    assert.equal(card('/changelog/projects/nope'), undefined);
    const released = createModel({
      ...directory,
      releases: [
        { id: 'r2', project: 'strata', version: '1.1.0' },
        { id: 'r1', project: 'strata', version: '1.0.0' },
      ],
    } as unknown as Directory);
    assert.equal(
      shareCard(released, '/changelog/projects/strata', 'Headline')?.subtitle,
      '2 releases · latest v1.1.0',
    );
  });

  it('puts a content hash in the image address so a change gets a new address', () => {
    const strata = card('/strata')!;
    assert.equal(sharePath('/strata', strata), `/share/strata.png?v=${shareHash(strata)}`);
    assert.notEqual(shareHash(strata), shareHash({ ...strata, title: 'Strata 2' }));
    assert.match(sharePath('/', card('/')!), /^\/share\/home\.png\?v=/);
  });
});

describe('share image', () => {
  it('wraps words and ends an overflowing last line with an ellipsis', () => {
    assert.deepEqual(wrap('one two three four', 9, 2), ['one two', 'three…']);
    assert.deepEqual(wrap('short', 20, 3), ['short']);
  });

  it('escapes text so a title cannot break the SVG', () => {
    const svg = shareSvg({ label: 'a', title: '<script>&"', subtitle: 'b', accent: '#6f8fd1' });
    assert.ok(svg.includes('&lt;script&gt;&amp;&quot;'));
    assert.ok(!svg.includes('<script>'));
  });
});
