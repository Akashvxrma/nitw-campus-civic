import { PUBLIC_ID_ZONE_CODES, type PublicIdZoneCode } from './constants';

/** Crockford Base32: no I, L, O, U. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CODE_LENGTH = 6;

export const PUBLIC_ID_PATTERN = new RegExp(
  `^NITW-INFRA-(${PUBLIC_ID_ZONE_CODES.join('|')})-[${ALPHABET}]{${CODE_LENGTH}}$`,
);

/** Random, not guaranteed unique: callers rely on the unique index and retry. */
export function generatePublicId(zone: PublicIdZoneCode): string {
  // 256 is a multiple of 32, so the modulo introduces no bias.
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
  return `NITW-INFRA-${zone}-${code}`;
}

export function isPublicId(value: string): boolean {
  return PUBLIC_ID_PATTERN.test(value);
}
