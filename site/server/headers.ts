import { finished } from 'node:stream';
import type { NextFunction, Request, Response } from 'express';
import { UPLOAD_BODY_LIMIT } from '../app/profile.ts';

const DISCARD_MS = 10_000;

export function contentSecurityPolicy(nonce: string) {
  return Object.entries({
    'default-src': ["'self'"],
    'script-src': ["'self'", `'nonce-${nonce}'`],
    'style-src': ["'self'", `'nonce-${nonce}'`],
    'style-src-attr': ["'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', 'https://avatars.githubusercontent.com'],
    'font-src': ["'self'"],
    'connect-src': ["'self'"],
    'frame-src': [
      "'self'",
      'https://www.youtube-nocookie.com',
      'https://player.vimeo.com',
      'https://codepen.io',
      'https://www.figma.com',
      'https://www.loom.com',
    ],
    'form-action': ["'self'"],
    'frame-ancestors': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'upgrade-insecure-requests': [],
  })
    .map(([directive, sources]) => [directive, ...sources].join(' '))
    .join('; ');
}

export function unslashed(request: Request, response: Response, next: NextFunction) {
  if (
    request.path.length > 1 &&
    request.path.endsWith('/') &&
    ['GET', 'HEAD'].includes(request.method)
  ) {
    const query = request.originalUrl.indexOf('?');
    response.redirect(
      301,
      `/${request.path
        .split(/[\\/]+/)
        .filter(Boolean)
        .join('/')}${query < 0 ? '' : request.originalUrl.slice(query)}`,
    );
    return;
  }
  next();
}

export function bodyLimit(request: Request, response: Response, next: NextFunction) {
  if (['GET', 'HEAD'].includes(request.method)) {
    next();
    return;
  }
  const limit = /\/(upload|edit)(\.data)?$/.test(request.path) ? UPLOAD_BODY_LIMIT : 1_048_576;
  let received = 0;
  request.pause();
  request.on('data', (chunk: Buffer) => {
    received += chunk.length;
    if (received > limit && !response.headersSent) {
      request.emit(
        'error',
        Object.assign(new Error('Request body over the limit'), { status: 413 }),
      );
      response.status(413).type('text').send('That is too large.');
      request.resume();
      const deadline = setTimeout(() => request.destroy(), DISCARD_MS);
      finished(request, () => clearTimeout(deadline));
    }
  });
  next();
}

export function securityHeaders(request: Request, response: Response, next: NextFunction) {
  if (request.path.endsWith('.data')) {
    response.setHeader('X-Robots-Tag', 'noindex');
  }
  response.setHeader('Strict-Transport-Security', 'max-age=31536000');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.setHeader(
    'Permissions-Policy',
    'camera=(), geolocation=(), microphone=(), payment=(), usb=()',
  );
  response.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
}
