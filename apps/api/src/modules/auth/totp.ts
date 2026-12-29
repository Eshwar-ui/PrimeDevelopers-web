import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Codes from an authenticator app (RFC 6238: SHA-1, 30 seconds, 6 digits — the only
 * settings every app supports), and the encryption their secrets are stored under.
 */

const STEP_SECONDS = 30;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function newSecret(): string {
  return Array.from(randomBytes(32), (byte) => ALPHABET[byte & 31]).join('');
}

function decodeBase32(secret: string): Buffer {
  let bits = '';
  for (const char of secret) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) throw new Error('Not a base32 secret');
    bits += value.toString(2).padStart(5, '0');
  }
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', decodeBase32(secret)).update(counter).digest();
  const offset = mac[19] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

/**
 * The time step a code belongs to, or null if it is wrong. One step either side is
 * accepted, for a phone whose clock is a little out. The caller stores the step and
 * refuses it, and anything older, next time: a code works once.
 */
export function matchStep(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(now / 1000 / STEP_SECONDS);
  let match: number | null = null;
  for (const step of [current - 1, current, current + 1]) {
    if (timingSafeEqual(Buffer.from(codeAt(secret, step)), Buffer.from(code))) match = step;
  }
  return match;
}

export const setupLink = (secret: string, email: string): string =>
  `otpauth://totp/${encodeURIComponent(`Prime Developer website:${email}`)}?secret=${secret}&issuer=${encodeURIComponent('Prime Developer website')}`;

// A copy of the database alone must not be enough to make codes, so the secret is
// encrypted with a key derived from one the database never holds. Changing
// JWT_ACCESS_SECRET therefore means every admin sets their phone up again.
const keyFrom = (serverSecret: string) => Buffer.from(hkdfSync('sha256', serverSecret, '', 'website-admin-totp', 32));

/** `userId` is bound in, so a stored secret cannot be moved to another account. */
export function seal(secret: string, serverSecret: string, userId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(serverSecret), iv).setAAD(Buffer.from(userId));
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function unseal(sealed: string, serverSecret: string, userId: string): string {
  const raw = Buffer.from(sealed, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(serverSecret), raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(userId)).setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
