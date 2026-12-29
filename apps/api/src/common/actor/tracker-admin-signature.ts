import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * How Prime Tracker signs an edit it makes on a person's behalf.
 *
 * The website is edited from the tracker: staff sign in there, and the tracker's
 * server calls this API's admin routes for them. Every part that decides what the
 * request does is signed — the method, the address, the body and who is asking —
 * plus a one-time id, so a captured request cannot be sent a second time.
 *
 * The key is derived from TRACKER_SYNC_SECRET rather than being that secret: a unit
 * push (tracker-signature.ts) and an edit are signed with different keys, so neither
 * can ever be passed off as the other, and there is no second secret to look after.
 *
 * Prime Tracker carries the mirror image of this file
 * (apps/api/src/modules/website-admin/website-admin-signature.ts). Both test suites
 * assert the same vector.
 */
export const ADMIN_SIGNATURE_HEADER = 'x-prime-admin-signature';
export const ADMIN_TIMESTAMP_HEADER = 'x-prime-admin-timestamp';
export const ADMIN_NONCE_HEADER = 'x-prime-admin-nonce';
export const ADMIN_ACTOR_HEADER = 'x-prime-admin-actor';
export const ADMIN_DIGEST_HEADER = 'x-prime-admin-digest';
export const ADMIN_TOLERANCE_MS = 2 * 60 * 1000;

const KEY_LABEL = 'prime-website-admin-v1';

export interface SignedParts {
  timestamp: string;
  nonce: string;
  method: string;
  /** Path plus query string, exactly as sent. */
  target: string;
  /** base64url of the actor's JSON. */
  actor: string;
  /** sha256 of the body: `bodyDigest()` for JSON, `uploadDigest()` for a file. */
  digest: string;
}

export const bodyDigest = (body: string | Buffer) => createHash('sha256').update(body).digest('hex');

/** A multipart body is re-encoded on the way, so what is signed is what it carries. */
export const uploadDigest = (folder: string, file: Buffer) =>
  createHash('sha256').update(`${folder}\n`).update(file).digest('hex');

export function signAdmin(secret: string, parts: SignedParts): string {
  const key = createHmac('sha256', secret).update(KEY_LABEL).digest();
  const text = [parts.timestamp, parts.nonce, parts.method.toUpperCase(), parts.target, parts.actor, parts.digest].join('\n');
  return `sha256=${createHmac('sha256', key).update(text).digest('hex')}`;
}

export type AdminFailure = 'missing' | 'stale' | 'mismatch' | 'repeated';

export function verifyAdmin(
  secret: string,
  signature: string | undefined,
  parts: { [K in keyof SignedParts]: string | undefined },
  now = Date.now(),
): Exclude<AdminFailure, 'repeated'> | null {
  if (!signature || !parts.timestamp || !parts.nonce || !parts.actor || !parts.digest || !parts.method || !parts.target) return 'missing';
  const sentAt = Number(parts.timestamp);
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > ADMIN_TOLERANCE_MS) return 'stale';
  const expected = Buffer.from(signAdmin(secret, parts as SignedParts));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given) ? null : 'mismatch';
}

/**
 * Remembers the ids of requests already admitted, for as long as their timestamp
 * would still pass. In memory: the API is one pm2 process, and a restart takes
 * longer than anyone needs to worry about inside a two-minute window.
 */
export class NonceStore {
  private readonly seen = new Map<string, number>();

  /** False when the id was used before. */
  claim(nonce: string, now = Date.now()): boolean {
    for (const [key, until] of this.seen) {
      if (until > now) break; // Insertion order is expiry order.
      this.seen.delete(key);
    }
    if (this.seen.has(nonce)) return false;
    this.seen.set(nonce, now + 2 * ADMIN_TOLERANCE_MS);
    return true;
  }
}
