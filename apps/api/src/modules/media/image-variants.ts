import { Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import sharp from 'sharp';
import { MediaStorage } from './media-storage';

// One image at a time per resize, and no libvips cache: this runs on the same small
// host as Prime Tracker.
sharp.concurrency(1);
sharp.cache(false);

/**
 * Every width the site asks for — the union of WIDTHS and SRCSET in
 * apps/web/src/lib/images.js, plus the gallery's 160/200 thumbnails. Anything else
 * is redirected to the next width up rather than rendered: an open width range
 * let one image be requested at thousands of sizes, each a full decode on a
 * cache miss, and each a separate CloudFront cache entry.
 *
 * The CloudFront function in the tracker repo (infra/terraform/functions/website-img.js)
 * keeps a copy of both lists; change them together.
 */
export const WIDTH_LADDER = [160, 200, 240, 300, 360, 400, 450, 480, 600, 640, 700, 900, 960, 1200, 1280, 1600, 1920];
export const QUALITIES = [60, 75, 90];
export const DEFAULT_WIDTH = 1920;
export const DEFAULT_QUALITY = 75;

/** The quality every URL on the site uses, so the one pregenerated and backfilled. */
export const PREGENERATED_QUALITY = DEFAULT_QUALITY;

/** Variants live at media/v/<bucket>/<path>/w<width>-q<quality>.webp, beside the originals. */
export const VARIANTS_BUCKET = 'v';
const SOURCE_BUCKETS = new Set(['images']);
const VARIANT_FILE = /^(.+)\/w(\d+)-q(\d+)\.webp$/;

// A 48 MP original (8000×6000) is the largest photograph the client's cameras produce;
// anything past that is either a mistake or an attempt to exhaust memory.
const MAX_INPUT_PIXELS = 50_000_000;

// At most this many resizes at once. Each fetches its original from S3 and decodes
// it only once it holds a slot, so a request waiting in line holds no image in
// memory — which is what makes a long line safe.
// One, not two: a large original decodes to 150 MB+ of pixels, and two at once was
// what pushed the process past its memory limit (pm2.log, Nov 2026).
const MAX_ACTIVE = 1;
// Past this many waiting, or this long in line, a request is turned away with a 503
// and Retry-After rather than left queueing behind work it would time out on
// (CloudFront gives the origin 60 seconds).
const MAX_WAITING = 64;
const MAX_WAIT_MS = 45_000;

export const CACHE_FOREVER = 'public, max-age=31536000, immutable';

/** The resizer is saturated. The response says when to try again. */
export class BusyResizing extends ServiceUnavailableException {
  constructor() {
    super('Busy resizing — retry shortly');
  }
}

/**
 * A counting semaphore with a bounded, deadline-limited line: the resize is the
 * scarce resource, not the request.
 *
 * A finished job hands its slot straight to the next in line instead of freeing it,
 * so a request arriving in between can never take it and push the count past the
 * limit — which the first version allowed.
 */
export class Gate {
  private active = 0;
  private readonly line: { admit: () => void; timer: NodeJS.Timeout }[] = [];

  constructor(private readonly limits = { active: MAX_ACTIVE, waiting: MAX_WAITING, waitMs: MAX_WAIT_MS }) {}

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.active < this.limits.active) this.active++;
    else await this.wait();
    try {
      return await work();
    } finally {
      const next = this.line.shift();
      if (next) {
        clearTimeout(next.timer);
        next.admit(); // the slot passes on; `active` is unchanged
      } else {
        this.active--;
      }
    }
  }

  get load() {
    return { active: this.active, waiting: this.line.length };
  }

  private wait(): Promise<void> {
    if (this.line.length >= this.limits.waiting) return Promise.reject(new BusyResizing());
    return new Promise((resolve, reject) => {
      const entry = {
        admit: resolve,
        timer: setTimeout(() => {
          const at = this.line.indexOf(entry);
          if (at !== -1) this.line.splice(at, 1);
          reject(new BusyResizing());
        }, this.limits.waitMs),
      };
      this.line.push(entry);
    });
  }
}

const isSafePath = (path: string) => !!path && !path.split('/').some((part) => part === '..' || part === '');

/** Where a variant is stored, relative to the variants bucket. */
export function variantPath(bucket: string, path: string, width: number, quality: number): string {
  return `${bucket}/${path}/w${width}-q${quality}.webp`;
}

/** A variant path back to its original and size, or null unless every part is allowed. */
export function parseVariantPath(bucket: string, rest: string) {
  if (!SOURCE_BUCKETS.has(bucket)) return null;
  const m = VARIANT_FILE.exec(rest ?? '');
  if (!m) return null;
  const [, path, w, q] = m;
  const width = Number(w);
  const quality = Number(q);
  if (!WIDTH_LADDER.includes(width) || !QUALITIES.includes(quality) || !isSafePath(path)) return null;
  if (String(width) !== w || String(quality) !== q) return null;
  return { bucket, path, width, quality };
}

/** The one resize every route and the backfill script use, so their files match. */
export function render(original: Buffer, width: number, quality: number): Promise<Buffer> {
  return sharp(original, { failOn: 'none', limitInputPixels: MAX_INPUT_PIXELS })
    .rotate() // honour EXIF orientation before the metadata is stripped
    .resize({ width, fit: 'inside', withoutEnlargement: true })
    .webp({ quality })
    .toBuffer();
}

/**
 * Resized images, made once and kept.
 *
 * CloudFront serves /api/img/... from media/v/ in S3 and only comes here when a
 * file is missing (see ImageController.variant). Uploads make every width up front,
 * so in practice that is an image uploaded before the backfill, or a rare size.
 */
@Injectable()
export class ImageVariants {
  readonly gate = new Gate();
  private readonly logger = new Logger('ImageVariants');

  constructor(private media: MediaStorage) {}

  /** Resize one stored original. Null when the original does not exist. */
  async resize(bucket: string, path: string, width: number, quality: number): Promise<Buffer | null> {
    return this.gate.run(async () => {
      // Fetched inside the gate, so a request waiting in line holds no image.
      const original = await this.media.get(bucket, path);
      if (!original) return null;
      return render(original, width, quality).catch((err: Error) => {
        // Over the pixel limit, or not an image at all: the request, not the server.
        // The libvips text goes to the log, not the response (security audit L2).
        this.logger.warn(`Cannot resize ${bucket}/${path}: ${err.message}`);
        throw new UnprocessableEntityException('Cannot resize this image');
      });
    });
  }

  /** Resize and store one variant; the stored copy is what CloudFront serves next time. */
  async make(bucket: string, path: string, width: number, quality: number): Promise<Buffer | null> {
    const out = await this.resize(bucket, path, width, quality);
    if (out) await this.store(bucket, path, width, quality, out);
    return out;
  }

  /**
   * Every width at the site's quality, for a freshly uploaded image. Reads the original
   * once (an upload is at most 10 MB) and takes the gate per width, so a visitor's miss
   * can still get a slot in between. Never throws: the upload has already succeeded.
   */
  async pregenerate(bucket: string, path: string): Promise<void> {
    try {
      const original = await this.media.get(bucket, path);
      if (!original) return;
      for (const width of WIDTH_LADDER) {
        const out = await this.gate.run(() => render(original, width, PREGENERATED_QUALITY));
        await this.store(bucket, path, width, PREGENERATED_QUALITY, out);
      }
    } catch (err) {
      this.logger.warn(`Pregenerating ${bucket}/${path} stopped: ${(err as Error).message}`);
    }
  }

  private async store(bucket: string, path: string, width: number, quality: number, out: Buffer) {
    try {
      await this.media.put(VARIANTS_BUCKET, variantPath(bucket, path, width, quality), out, 'image/webp', CACHE_FOREVER);
    } catch (err) {
      // Served anyway; the next miss renders it again.
      this.logger.warn(`Cannot store variant of ${bucket}/${path} at ${width}: ${(err as Error).message}`);
    }
  }
}
