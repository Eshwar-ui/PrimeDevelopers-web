import { Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { Actor, parseActor } from './actor';
import {
  ADMIN_ACTOR_HEADER,
  ADMIN_DIGEST_HEADER,
  ADMIN_NONCE_HEADER,
  ADMIN_SIGNATURE_HEADER,
  ADMIN_TIMESTAMP_HEADER,
  NonceStore,
  bodyDigest,
  verifyAdmin,
} from './tracker-admin-signature';

export type TrackerRequest = RawBodyRequest<Request> & {
  trackerActor?: Actor;
  /** Signed digest of an upload, which only the upload handler can compare (the file is parsed after the guard). */
  trackerUploadDigest?: string;
};

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

/**
 * True for a request made on this machine and not through nginx, which always adds
 * X-Forwarded-For. Prime Tracker runs beside this API and calls it directly; nothing
 * on the internet can look like that.
 */
export const isFromThisMachine = (req: Pick<Request, 'headers'> & { socket?: { remoteAddress?: string } }) =>
  LOOPBACK.has(req.socket?.remoteAddress ?? '') && !req.headers['x-forwarded-for'];

export const isTrackerAdminRequest = (req: Pick<Request, 'headers'>) => Boolean(req.headers?.[ADMIN_SIGNATURE_HEADER]);

/** Admits an edit Prime Tracker signed for one of its users, and says who that is. */
@Injectable()
export class TrackerAdminAuth {
  private readonly logger = new Logger(TrackerAdminAuth.name);
  private readonly nonces = new NonceStore();

  constructor(private config: ConfigService) {}

  authenticate(req: TrackerRequest): Actor {
    const secret = this.config.get<string>('TRACKER_SYNC_SECRET');
    if (!secret) throw new ServiceUnavailableException('Editing from Prime Tracker is not configured');
    if (!isFromThisMachine(req)) this.refuse(req, 'not from this server');

    const parts = {
      timestamp: req.header(ADMIN_TIMESTAMP_HEADER),
      nonce: req.header(ADMIN_NONCE_HEADER),
      method: req.method,
      target: req.originalUrl,
      actor: req.header(ADMIN_ACTOR_HEADER),
      digest: req.header(ADMIN_DIGEST_HEADER),
    };
    const failure = verifyAdmin(secret, req.header(ADMIN_SIGNATURE_HEADER), parts);
    if (failure) this.refuse(req, failure);

    // A file is parsed after this guard, so its digest is compared by the upload
    // handler. Every other body has to match here.
    if (req.is('multipart/form-data')) req.trackerUploadDigest = parts.digest;
    else if (bodyDigest(req.rawBody ?? Buffer.alloc(0)) !== parts.digest) this.refuse(req, 'body does not match');

    const actor = parseActor(parts.actor);
    if (!actor) this.refuse(req, 'no actor');
    // Last, so a request refused for another reason does not use up its id.
    if (!this.nonces.claim(parts.nonce!)) this.refuse(req, 'repeated');
    return actor!;
  }

  private refuse(req: TrackerRequest, reason: string): never {
    this.logger.warn(`Refused tracker edit ${req.method} ${req.path} from ${req.ip}: ${reason}`);
    throw new UnauthorizedException(`Tracker request ${reason}`);
  }
}
