import { MAX_VIDEO_BYTES, presignRequestSchema, ValidationError } from '@nitw/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { validator } from 'hono/validator';
import { requireAuth } from '../../shared/auth';
import { publicRead } from '../../shared/middleware';
import { rateLimit } from '../../shared/rate-limit';
import type { AppEnv } from '../../shared/types';
import { parseInput } from '../../shared/validate';
import { presignUpload, readEvidence, storeUpload } from './service';

// Ten reports of three photos, plus retries.
const uploadRule = { limit: 60, windowS: 3600 };
const presignLimit = rateLimit('presign', uploadRule, (c) => c.get('user')!.id);
const putLimit = rateLimit('upload', uploadRule, (c) => c.get('user')!.id);
const tooLarge = () => {
  throw new ValidationError('File is too large');
};

export const uploadRoutes = new Hono<AppEnv>()
  .post(
    '/api/uploads/presign',
    requireAuth,
    presignLimit,
    validator('json', (value) => parseInput(presignRequestSchema, value)),
    async (c) => c.json(await presignUpload(c.get('config'), c.get('user').id, c.req.valid('json')), 200),
  )
  .put('/api/uploads/object', requireAuth, putLimit, bodyLimit({ maxSize: MAX_VIDEO_BYTES, onError: tooLarge }), async (c) => {
    const stored = await storeUpload(c.get('config'), c.get('user').id, c.req.header('X-Upload-Token'), await c.req.arrayBuffer());
    return c.json(stored, 201);
  })
  .get('/api/public/evidence/:key', publicRead, async (c) => {
    const object = await readEvidence(c.get('config'), c.req.param('key'));
    return new Response(object.body as unknown as ReadableStream, {
      headers: {
        'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
        'Content-Length': String(object.size),
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        // Short enough that a moderation takedown takes effect within the hour.
        'Cache-Control': `${c.get('config').PUBLIC_READ_ENABLED ? 'public' : 'private'}, max-age=3600`,
        ETag: object.httpEtag,
      },
    });
  });
