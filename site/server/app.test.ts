import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { createApp, type Services } from './app.ts';
import { config } from './config.ts';
import { log } from './log.ts';
import type { Redis } from './redis.ts';
import { memoryDatabase } from './testing.ts';

function countingRedis() {
  const counts = new Map<string, number>();
  return {
    multi() {
      let key = '';
      const chain = {
        zremrangebyscore: (bucket: string) => {
          key = bucket;
          return chain;
        },
        zadd: () => chain,
        zcard: () => chain,
        pexpire: () => chain,
        exec: async () => {
          counts.set(key, (counts.get(key) ?? 0) + 1);
          return [null, null, [null, counts.get(key)], null];
        },
      };
      return chain;
    },
  } as unknown as Redis;
}

describe('the GitHub webhook', () => {
  it('keeps unsigned deliveries out of the bucket the signed ones use', async () => {
    log.level = 'silent';
    config.webhookSecret = 'webhook-test-secret';
    const delivered: string[] = [];
    const onward = (_request: unknown, _response: unknown, next: () => void) => next();
    const app = createApp(
      {
        db: memoryDatabase(),
        redis: countingRedis(),
        auth: { gate: onward, router: onward },
        live: { handler: onward },
        sync: { webhook: async (event: string) => void delivered.push(event) },
        metrics: { observe: () => {} },
        capture: () => {},
      } as unknown as Services,
      async () => {
        throw new Error('no build in this test');
      },
      'uploads',
    );
    const server = app.listen(0);
    const url = `http://localhost:${(server.address() as AddressInfo).port}/internal/github`;
    const deliver = (delivery: string, signature: string) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-github-delivery': delivery,
          'x-github-event': 'ping',
          'x-hub-signature-256': signature,
        },
        body: '{}',
      }).then((response) => response.status);
    try {
      const refused = [];
      for (let attempt = 0; attempt < 601; attempt += 1) {
        refused.push(await deliver(`forged-${attempt}`, 'sha256=forged'));
      }
      assert.deepEqual(new Set(refused), new Set([404, 429]));
      assert.equal(refused.at(-1), 429);
      const signature = `sha256=${createHmac('sha256', config.webhookSecret).update('{}').digest('hex')}`;
      assert.equal(await deliver('real', signature), 202);
      assert.deepEqual(delivered, ['ping']);
      const untyped = await fetch(url, {
        method: 'POST',
        headers: { 'x-github-delivery': 'untyped', 'x-hub-signature-256': signature },
        body: '{}',
      });
      assert.equal(untyped.status, 429);
    } finally {
      server.close();
    }
  });
});
