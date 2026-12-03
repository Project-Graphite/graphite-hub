import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as Y from 'yjs';
import { createCollab } from './collab.ts';
import { config } from './config.ts';
import { createJobs } from './jobs.ts';
import { createPosts } from './posts.ts';
import type { Sessions } from './sessions.ts';
import { memoryDatabase, recordingBus } from './testing.ts';

function setup() {
  const db = memoryDatabase();
  db.prepare(
    "INSERT INTO members (handle, login, name, avatar_url, role, joined_at, synced_at) VALUES ('omar', 'Omar-Mohamed24', 'Omar', '', 'member', '2026-01-01', '2026-01-01')",
  ).run();
  const { bus } = recordingBus();
  const posts = createPosts(
    db,
    bus,
    createJobs(db, {}, () => {}),
  );
  const sessions = {
    read: async () => ({ login: 'Omar-Mohamed24', csrf: 'csrf', owner: false }),
  } as unknown as Sessions;
  const collab = createCollab(db, posts, sessions, bus);
  const authenticate = (documentName: string) =>
    collab.hocuspocus.hooks('onAuthenticate', {
      requestHeaders: new Headers({
        origin: new URL(config.appUrl).origin,
        cookie: 'hub_session=s1',
      }),
      documentName,
      token: 'csrf',
    } as never);
  return { db, posts, collab, authenticate };
}

describe('collab', () => {
  it('lets a member edit their own post and refuses one who has left', async () => {
    const { db, posts, authenticate } = setup();
    const id = await posts.create('omar', 'omar', null);
    await authenticate(id);
    db.prepare("UPDATE members SET left_at = '2026-02-01' WHERE handle = 'omar'").run();
    await assert.rejects(authenticate(id), /not an editor/);
  });

  it('stores the last change before it reports the shutdown done', async () => {
    const { posts, collab } = setup();
    const id = await posts.create('omar', 'omar', null);
    const connection = await collab.hocuspocus.openDirectConnection(id, {
      handle: 'omar',
      login: 'Omar-Mohamed24',
      name: 'Omar',
      color: '#8b8b95',
    });
    await connection.transact((document) => document.getText('last').insert(0, 'last words'));
    await connection.disconnect({ unloadImmediately: false });
    await collab.destroy();
    const stored = new Y.Doc();
    Y.applyUpdate(stored, posts.state(id)!);
    assert.equal(stored.getText('last').toString(), 'last words');
  });
});
