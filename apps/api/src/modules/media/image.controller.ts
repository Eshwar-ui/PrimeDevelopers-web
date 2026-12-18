import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Optional,
  Param,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import type { Request, Response } from 'express';
import {
  BusyResizing,
  CACHE_FOREVER,
  DEFAULT_QUALITY,
  DEFAULT_WIDTH,
  Gate,
  ImageVariants,
  QUALITIES,
  WIDTH_LADDER,
  parseVariantPath,
} from './image-variants';
import { MediaStorage } from './media-storage';

export { BusyResizing, Gate, QUALITIES, WIDTH_LADDER };

const RETRY_AFTER_SECONDS = 5;

export function canonicalWidth(raw: unknown): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_WIDTH;
  return WIDTH_LADDER.find((w) => w >= n) ?? WIDTH_LADDER[WIDTH_LADDER.length - 1];
}

export function canonicalQuality(raw: unknown): number {
  const n = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n)) return DEFAULT_QUALITY;
  return QUALITIES.reduce((best, q) => (Math.abs(q - n) < Math.abs(best - n) ? q : best));
}

/**
 * Resized images for apps/web/src/lib/images.js.
 *
 * Same contract the site already speaks: `width` and `quality` in the query,
 * proportional scaling that never enlarges, WebP out.
 * WebP unconditionally rather than negotiated from Accept: every browser the site
 * supports decodes it, and one output per URL is what lets CloudFront cache it on
 * the query string alone.
 *
 * On the live site a CloudFront function turns /api/img/<bucket>/<path>?width&quality
 * into a stored file, media/v/<bucket>/<path>/w<width>-q<quality>.webp, and serves it
 * from S3. Only when that file is missing does CloudFront fail over to `variant`
 * below, which makes it, stores it and serves it — so each size is rendered once,
 * ever, instead of once per CloudFront edge (the US-visitor slowness of Dec 2026).
 * `resize` is the original on-demand route, kept for local development and anything
 * that still calls the API directly.
 */
@ApiTags('Media')
@Controller('img')
export class ImageController {
  private readonly variants: ImageVariants;

  constructor(
    private media: MediaStorage,
    @Optional() variants?: ImageVariants,
  ) {
    this.variants = variants ?? new ImageVariants(media);
  }

  /** The one resize slot, shared with upload pregeneration. */
  get gate(): Gate {
    return this.variants.gate;
  }

  set gate(gate: Gate) {
    (this.variants as { gate: Gate }).gate = gate;
  }

  // Reached only through CloudFront's failover, when S3 has no stored file. The
  // request comes from the Origin Shield, not the visitor, so a per-IP limit would
  // throttle every visitor together; the work is bounded instead by the gate and by
  // the fixed set of sizes, each of which is made once and stored.
  // Declared before `resize` so the `v` path is not taken for a bucket name.
  @Public()
  @SkipThrottle()
  @Get('v/:bucket/*')
  @ApiOperation({ summary: 'A missing pre-made image variant: render, store and serve it' })
  async variant(@Param('bucket') bucket: string, @Param('0') rest: string, @Res() res: Response) {
    const wanted = this.media.enabled ? parseVariantPath(bucket, rest) : null;
    if (!wanted) throw new NotFoundException();
    const out = await this.variants
      .make(wanted.bucket, wanted.path, wanted.width, wanted.quality)
      .catch((err: Error) => refuse(err, res));
    if (!out) throw new NotFoundException();
    send(res, out);
  }

  // Only cache misses reach here — CloudFront answers repeats — so this is a ceiling
  // on how fast one visitor can make the server render, not on how fast a page loads.
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 120 } })
  @Get(':bucket/*')
  @ApiOperation({ summary: 'A stored image, resized and re-encoded as WebP' })
  async resize(
    @Param('bucket') bucket: string,
    @Param('0') path: string,
    @Query('width') width: string | undefined,
    @Query('quality') quality: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    if (!this.media.enabled || bucket !== 'images') throw new NotFoundException();
    if (!path || path.split('/').some((part) => part === '..' || part === '')) {
      throw new BadRequestException('Bad image path');
    }

    const w = canonicalWidth(width);
    const q = canonicalQuality(quality);
    if (String(w) !== width || String(q) !== quality) {
      // Permanent, so CloudFront and browsers keep the redirect too and the
      // non-canonical URL never costs a render.
      const base = (req.originalUrl ?? req.url).split('?')[0];
      res.redirect(308, `${base}?width=${w}&quality=${q}`);
      return;
    }

    const out = await this.variants.resize(bucket, path, w, q).catch((err: Error) => refuse(err, res));
    if (!out) throw new NotFoundException();
    send(res, out);
  }
}

function send(res: Response, out: Buffer) {
  res
    .status(200)
    .set({ 'Content-Type': 'image/webp', 'Cache-Control': CACHE_FOREVER, 'Content-Length': String(out.length) })
    .end(out);
}

function refuse(err: Error, res: Response): never {
  if (err instanceof BusyResizing) {
    // no-store: a refusal says nothing about the image, and CloudFront would
    // otherwise replay this 503 to every visitor at that edge for its
    // error-caching TTL.
    res.set({ 'Retry-After': String(RETRY_AFTER_SECONDS), 'Cache-Control': 'no-store' });
  }
  throw err;
}
