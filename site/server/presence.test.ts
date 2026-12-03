import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createPresence } from './presence.ts';
import { fakeRedis, recordingBus } from './testing.ts';

function setup() {
  let now = 1_762_500_000_000;
  const redis = fakeRedis();
  const { bus, published } = recordingBus();
  const presence = createPresence(
    redis,
    bus,
    (handle) => handle !== 'hidden',
    () => now,
  );
  return { presence, published, redis, advance: (ms: number) => (now += ms) };
}

const last = (published: { topic: string; detail: Record<string, unknown> }[], topic: string) =>
  published.filter((event) => event.topic === topic).at(-1)?.detail;

describe('presence', () => {
  it('counts tabs on the site and members online, publishing only on change', async () => {
    const { presence, published } = setup();
    await presence.join('t1', {});
    await presence.join('t2', { handle: 'amrmscll' });
    await presence.join('t3', { handle: 'amrmscll' });
    assert.deepEqual(last(published, 'presence'), { here: 3, online: ['amrmscll'] });
    assert.equal(published.filter((event) => event.topic === 'presence').length, 3);
    await presence.leave('t2');
    assert.deepEqual(last(published, 'presence'), { here: 2, online: ['amrmscll'] });
    await presence.leave('t3');
    assert.deepEqual(presence.current(true), { here: 1, online: [] });
    await presence.touch('t1');
    assert.equal(published.filter((event) => event.topic === 'presence').length, 5);
  });

  it('shows visitors only listed members online, and members everyone', async () => {
    const { presence, published } = setup();
    await presence.join('t1', { handle: 'amrmscll' });
    await presence.join('t2', { handle: 'hidden' });
    const event = published.filter((event) => event.topic === 'presence').at(-1)!;
    assert.deepEqual(event.detail, { here: 2, online: ['amrmscll', 'hidden'] });
    assert.deepEqual(event.publicDetail, { here: 2, online: ['amrmscll'] });
    assert.deepEqual(presence.current(true).online, ['amrmscll', 'hidden']);
    assert.deepEqual(presence.current(false).online, ['amrmscll']);
  });

  it('counts readers per key and forgets a tab that stops touching', async () => {
    const { presence, published, advance } = setup();
    await presence.join('t1', { reading: 'post-1' });
    await presence.join('t2', { reading: 'post-1' });
    assert.deepEqual(last(published, 'reading'), { key: 'post-1', reading: 2 });
    assert.equal(presence.reading('post-1'), 2);
    advance(60_000);
    await presence.touch('t1');
    advance(45_000);
    await presence.sweep();
    assert.deepEqual(last(published, 'reading'), { key: 'post-1', reading: 1 });
    assert.deepEqual(last(published, 'presence'), { here: 1, online: [] });
  });

  it('lights a country for ten minutes after its last tab', async () => {
    const { presence, published, advance } = setup();
    await presence.join('t1', { country: 'DE' });
    await presence.join('t2', { country: 'DE' });
    await presence.join('t3', { country: 'EG' });
    assert.deepEqual(presence.countries(), [
      { code: 'DE', count: 2 },
      { code: 'EG', count: 1 },
    ]);
    assert.equal(published.filter((event) => event.topic === 'map').at(-1)?.key, 'eg');
    await presence.leave('t1');
    await presence.leave('t2');
    await presence.leave('t3');
    advance(300_000);
    await presence.sweep();
    assert.equal(presence.countries().length, 2);
    advance(301_000);
    await presence.sweep();
    assert.deepEqual(presence.countries(), []);
    assert.deepEqual(last(published, 'map'), { country: 'EG', count: 0 });
  });

  it("forgets the previous process's tabs on start and keeps the map fading", async () => {
    const { presence, redis } = setup();
    await presence.join('t1', { reading: 'post-1', handle: 'amrmscll', country: 'DE' });
    const restarted = createPresence(
      redis,
      recordingBus().bus,
      () => true,
      () => 1_762_500_005_000,
    );
    await restarted.start();
    restarted.stop();
    assert.deepEqual(restarted.current(true), { here: 0, online: [] });
    assert.equal(restarted.reading('post-1'), 0);
    assert.deepEqual(restarted.countries(), [{ code: 'DE', count: 1 }]);
    assert.deepEqual(redis.keys(), ['map:countries']);
  });

  it('skips presence while Redis is unreachable and still reports any other failure', async () => {
    const { presence, published, redis } = setup();
    const link = redis as unknown as {
      status: string;
      zadd: (...args: unknown[]) => Promise<number>;
    };
    await presence.join('t1', { handle: 'amrmscll' });
    const before = published.length;
    link.status = 'reconnecting';
    await presence.join('t2', { handle: 'amrmscll' });
    await presence.touch('t1');
    await presence.leave('t1');
    assert.equal(published.length, before);
    link.status = 'ready';
    link.zadd = async () => {
      link.status = 'reconnecting';
      throw new Error('Reached the max retries per request limit');
    };
    await presence.touch('t2');
    link.status = 'ready';
    link.zadd = async () => {
      throw new Error('OOM command not allowed when used memory > maxmemory');
    };
    await assert.rejects(presence.touch('t2'), /OOM/);
  });

  it('keeps sweeping after a start that could not reach Redis', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const { presence, published, redis, advance } = setup();
    await presence.join('t1', { handle: 'amrmscll' });
    (redis as unknown as { scan: () => Promise<never> }).scan = async () => {
      throw new Error('Connection is closed.');
    };
    await assert.rejects(presence.start(), /Connection is closed/);
    advance(91_000);
    t.mock.timers.tick(30_000);
    await new Promise((resolve) => setImmediate(resolve));
    presence.stop();
    assert.deepEqual(last(published, 'presence'), { here: 0, online: [] });
  });

  it('keeps nothing but counters in Redis', async () => {
    const { presence, redis } = setup();
    await presence.join('t1', { reading: 'post-1', handle: 'amrmscll', country: 'DE' });
    assert.deepEqual(redis.keys().sort(), [
      'map:countries',
      'presence:online',
      'presence:reading:post-1',
      'presence:tabs',
    ]);
  });
});
