import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { describe, it } from 'node:test';
import { createReadableStreamFromReadable } from '@react-router/node';
import { httpStatus } from './errors.ts';
import { bodyLimit, contentSecurityPolicy, securityHeaders, unslashed } from './headers.ts';

describe('content security policy', () => {
  const policy = new Map(
    contentSecurityPolicy('abc')
      .split('; ')
      .map((directive) => {
        const [name, ...sources] = directive.split(' ');
        return [name, sources] as const;
      }),
  );

  it('allows inline style attributes, which carry accents and positions in the server render', () => {
    assert.deepEqual(policy.get('style-src-attr'), ["'unsafe-inline'"]);
  });

  it('keeps scripts and style elements to the request nonce', () => {
    assert.deepEqual(policy.get('script-src'), ["'self'", "'nonce-abc'"]);
    assert.deepEqual(policy.get('style-src'), ["'self'", "'nonce-abc'"]);
  });
});

function visit(
  middleware: typeof unslashed,
  url: string,
  method = 'GET',
): { status?: number; location?: string; headers: Record<string, string>; passed: boolean } {
  const seen = { headers: {} as Record<string, string>, passed: false };
  middleware(
    { method, originalUrl: url, path: url.split('?')[0] } as never,
    {
      setHeader: (name: string, value: string) => {
        seen.headers[name] = value;
      },
      redirect: (status: number, location: string) => Object.assign(seen, { status, location }),
    } as never,
    () => {
      seen.passed = true;
    },
  );
  return seen;
}

describe('one address per page', () => {
  it('moves a trailing slash to the address without it, keeping the query', () => {
    assert.deepEqual(
      [visit(unslashed, '/members/').status, visit(unslashed, '/members/').location],
      [301, '/members'],
    );
    assert.equal(visit(unslashed, '/members/amrmscll/?edit').location, '/members/amrmscll?edit');
    assert.equal(visit(unslashed, '/blog//').location, '/blog');
  });

  it('never redirects off the site', () => {
    assert.equal(visit(unslashed, '//evil.example/').location, '/evil.example');
    assert.equal(visit(unslashed, '/\\evil.example/').location, '/evil.example');
    assert.equal(visit(unslashed, '///').location, '/');
  });

  it('leaves the home page, unslashed addresses and writes alone', () => {
    assert.ok(visit(unslashed, '/').passed);
    assert.ok(visit(unslashed, '/members').passed);
    assert.ok(visit(unslashed, '/members?next=/blog/').passed);
    assert.ok(visit(unslashed, '/messages/', 'POST').passed);
  });
});

async function send(path: string, bytes: number) {
  const request = Object.assign(new PassThrough(), { method: 'POST', path, headers: {} });
  const seen = { status: undefined as number | undefined, headersSent: false };
  const response = {
    get headersSent() {
      return seen.headersSent;
    },
    status(status: number) {
      seen.status = status;
      return response;
    },
    set: () => response,
    type: () => response,
    send() {
      seen.headersSent = true;
      return response;
    },
  };
  bodyLimit(request as never, response as never, () => {});
  const read = new Response(createReadableStreamFromReadable(request)).arrayBuffer().then(
    (buffer) => buffer.byteLength,
    (error: unknown) => error,
  );
  for (let sent = 0; sent < bytes && !request.destroyed; sent += 65_536) {
    request.write(Buffer.alloc(65_536));
    await new Promise((resolve) => setImmediate(resolve));
  }
  request.end();
  return { status: seen.status, read: await read };
}

describe('request bodies', () => {
  it('refuses a body past the limit as it streams, with no length declared', async () => {
    const { status, read } = await send('/messages.data', 4 * 1_048_576);
    assert.equal(status, 413);
    assert.equal(httpStatus(read), 413);
  });

  it('lets an upload through up to the upload limit', async () => {
    assert.deepEqual(await send('/edit/upload.data', 4 * 1_048_576), {
      status: undefined,
      read: 4 * 1_048_576,
    });
    assert.equal((await send('/blog/upload', 6 * 1_048_576)).status, 413);
  });

  it('keeps reading a refused body, and drops the connection if it is still arriving after a deadline', async (t) => {
    const deadlines: { ms: number; expire: () => void }[] = [];
    t.mock.method(globalThis, 'setTimeout', (expire: () => void, ms: number) =>
      deadlines.push({ ms, expire }),
    );
    const request = Object.assign(new PassThrough(), {
      method: 'POST',
      path: '/messages',
      headers: {},
    });
    const response = {
      headersSent: false,
      status: () => response,
      type: () => response,
      send() {
        response.headersSent = true;
        return response;
      },
    };
    bodyLimit(request as never, response as never, () => {});
    const read = new Response(createReadableStreamFromReadable(request))
      .arrayBuffer()
      .catch((error: unknown) => error);
    request.write(Buffer.alloc(1_048_577));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(httpStatus(await read), 413);
    assert.ok(response.headersSent);
    request.write(Buffer.alloc(65_536));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(request.destroyed, false);
    assert.equal(request.readableFlowing, true);
    assert.equal(deadlines.length, 1);
    assert.ok(deadlines[0].ms > 0 && Number.isFinite(deadlines[0].ms));
    deadlines[0].expire();
    assert.equal(request.destroyed, true);
  });
});

describe('response headers', () => {
  it('keeps loader data out of search indexes and leaves pages indexable', () => {
    assert.equal(visit(securityHeaders, '/strata.data').headers['X-Robots-Tag'], 'noindex');
    assert.equal(
      visit(securityHeaders, '/_root.data?_routes=root').headers['X-Robots-Tag'],
      'noindex',
    );
    assert.equal(visit(securityHeaders, '/strata').headers['X-Robots-Tag'], undefined);
    assert.ok(visit(securityHeaders, '/strata').passed);
  });
});
