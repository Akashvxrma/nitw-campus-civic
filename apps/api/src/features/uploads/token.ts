import { MEDIA_TYPES, UnauthorizedError, UPLOAD_PHASES } from '@nitw/shared';
import { Jwt } from 'hono/utils/jwt';
import { z } from 'zod';

const ISSUER = 'nitw-civic';
const AUDIENCE = 'nitw-civic-upload'; // distinct, so access and upload tokens are never interchangeable
export const UPLOAD_TTL_S = 5 * 60;

const claimsSchema = z.object({
  sub: z.string(),
  key: z.string(),
  contentType: z.enum(MEDIA_TYPES),
  bytes: z.number().int().positive(),
  phase: z.enum(UPLOAD_PHASES),
  redacted: z.boolean().optional(),
});
export type UploadClaims = z.infer<typeof claimsSchema>;

export function signUploadToken(claims: UploadClaims, secret: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return Jwt.sign({ ...claims, iss: ISSUER, aud: AUDIENCE, iat: now, exp: now + UPLOAD_TTL_S }, secret, 'HS256');
}

export async function verifyUploadToken(token: string | undefined, secret: string): Promise<UploadClaims> {
  try {
    return claimsSchema.parse(await Jwt.verify(token ?? '', secret, { alg: 'HS256', iss: ISSUER, aud: AUDIENCE }));
  } catch {
    throw new UnauthorizedError('Invalid or expired upload token');
  }
}
