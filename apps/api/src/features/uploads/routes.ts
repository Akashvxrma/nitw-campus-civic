import { MAX_VIDEO_BYTES, presignRequestSchema, UnauthorizedError, ValidationError } from '@nitw/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import { MEDIA_URL_TTL_S, verifyEvidenceSignature } from '../../shared/media-url';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { contentRange } from './range';
import { presignUpload, readEvidence, storeUpload } from './service';

// Ten reports of three photos, plus retries.
const uploadRule = { limit: 60, windowS: 3600 };
const presignLimit = rateLimit('presign', uploadRule, (c) => c.get('user')!.id);
const putLimit = rateLimit('upload', uploadRule, (c) => c.get('user')!.id);
const tooLarge = () => {
  throw new ValidationError('File is too large');
};

/**
 * Evidence is readable when campus reads are public, by a signed-in user, or with a valid signed link
 * (`?exp=&sig=`, 15 min, bound to this key). A link that is present but bad is a 403, never a fallback.
 */
const evidenceAccess = createMiddleware<AppEnv>(async (c, next) => {
  const { exp, sig } = c.req.query();
  if (exp !== undefined || sig !== undefined) {
    await verifyEvidenceSignature(c.get('config'), c.req.param('key') ?? '', exp ?? '', sig ?? '');
  } else if (!c.get('config').PUBLIC_READ_ENABLED && !c.get('user')) {
    throw new UnauthorizedError('Sign in to view campus data');
  }
  await next();
});

export const uploadRoutes = new Hono<AppEnv>()
  .post(
    '/api/uploads/presign',
    requireAuth,
    presignLimit,
    validator('json', (value) => parseInput(presignRequestSchema, value)),
    async (c) => c.json(await presignUpload(c.get('config'), c.get('user'), c.req.valid('json')), 200),
  )
  .put('/api/uploads/object', requireAuth, putLimit, bodyLimit({ maxSize: MAX_VIDEO_BYTES, onError: tooLarge }), async (c) => {
    const stored = await storeUpload(c.get('config'), c.get('user').id, c.req.header('X-Upload-Token'), await c.req.arrayBuffer());
    return c.json(stored, 201);
  })
  .get('/api/public/evidence/:key', evidenceAccess, async (c) => {
    const config = c.get('config');
    const read = await readEvidence(config, c.req.param('key'), { range: c.req.header('Range'), ifNoneMatch: c.req.header('If-None-Match') });
    const headers = new Headers({
      'Accept-Ranges': 'bytes',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'X-Content-Type-Options': 'nosniff',
      // Short enough that a moderation takedown takes effect within the hour; signed links never outlive their expiry.
      'Cache-Control': config.PUBLIC_READ_ENABLED ? 'public, max-age=3600' : `private, max-age=${MEDIA_URL_TTL_S}`,
    });
    if (read.kind === 'unsatisfiable') {
      headers.set('Content-Range', `bytes */${read.size}`);
      return new Response(null, { status: 416, headers });
    }
    if (read.kind === 'not-modified') {
      headers.set('ETag', read.etag);
      return new Response(null, { status: 304, headers });
    }
    const { object, range } = read;
    headers.set('Content-Type', object.httpMetadata?.contentType ?? 'application/octet-stream');
    headers.set('ETag', object.httpEtag);
    headers.set('Content-Length', String(range ? range.length : object.size));
    if (range) headers.set('Content-Range', contentRange(range, object.size));
    return new Response(object.body as unknown as ReadableStream, { status: range ? 206 : 200, headers });
  });
