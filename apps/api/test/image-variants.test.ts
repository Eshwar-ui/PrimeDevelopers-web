// Pre-made image variants (Dec 2026): CloudFront serves /api/img/<bucket>/<path>?width&quality
// from a stored file in S3 and only falls back to the resizer when that file is missing.
// These pin the contract the CloudFront function (tracker repo,
// infra/terraform/functions/website-img.js) and the backfill script rely on.
//
//   pnpm --filter @prime-developers/api test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  ImageVariants,
  PREGENERATED_QUALITY,
  VARIANTS_BUCKET,
  parseVariantPath,
  variantPath,
} from '../src/modules/media/image-variants';
import { ImageController, WIDTH_LADDER } from '../src/modules/media/image.controller';

const photo = () =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#0073a4' } })
    .jpeg()
    .toBuffer();

/** An in-memory MediaStorage: originals in `files`, every put recorded. */
function fakeMedia(files: Record<string, Buffer> = {}) {
  const puts: { bucket: string; path: string; body: Buffer; contentType: string; cacheControl: string }[] = [];
  return {
    puts,
    enabled: true,
    get: async (bucket: string, path: string) => files[`${bucket}/${path}`] ?? null,
    put: async (bucket: string, path: string, body: Buffer, contentType: string, cacheControl: string) => {
      puts.push({ bucket, path, body, contentType, cacheControl });
      return `https://site.test/media/${bucket}/${path}`;
    },
  };
}

function fakeRes() {
  const res: any = { statusCode: 0, headers: {}, body: undefined as Buffer | undefined };
  res.status = (s: number) => ((res.statusCode = s), res);
  res.set = (h: Record<string, string>) => (Object.assign(res.headers, h), res);
  res.end = (b: Buffer) => ((res.body = b), res);
  return res;
}

test('a variant is stored at <bucket>/<path>/w<width>-q<quality>.webp under the variants prefix', () => {
  assert.equal(VARIANTS_BUCKET, 'v');
  assert.equal(variantPath('images', 'site/hero/a.jpg', 1200, 75), 'images/site/hero/a.jpg/w1200-q75.webp');
});

test('a variant path parses back to its original, and only canonical sizes parse', () => {
  assert.deepEqual(parseVariantPath('images', 'site/hero/a.jpg/w1200-q75.webp'), {
    bucket: 'images',
    path: 'site/hero/a.jpg',
    width: 1200,
    quality: 75,
  });
  // Off the ladder or the quality list: refused, so the fallback can never be made to
  // render (and store) an unbounded number of sizes.
  assert.equal(parseVariantPath('images', 'a.jpg/w1201-q75.webp'), null);
  assert.equal(parseVariantPath('images', 'a.jpg/w1200-q74.webp'), null);
  assert.equal(parseVariantPath('models', 'a.jpg/w1200-q75.webp'), null);
  assert.equal(parseVariantPath('images', 'a.jpg'), null);
  assert.equal(parseVariantPath('images', '../a.jpg/w1200-q75.webp'), null);
  assert.equal(parseVariantPath('images', 'x//a.jpg/w1200-q75.webp'), null);
});

test('a missing variant is rendered from the original, stored in S3 for next time, and served', async () => {
  const media = fakeMedia({ 'images/site/hero/a.jpg': await photo() });
  const controller = new ImageController(media as any, new ImageVariants(media as any));
  const res = fakeRes();

  await controller.variant('images', 'site/hero/a.jpg/w640-q75.webp', res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Content-Type'], 'image/webp');
  assert.match(res.headers['Cache-Control'], /max-age=31536000, immutable/);
  const meta = await sharp(res.body).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 640, 320]);

  assert.equal(media.puts.length, 1);
  const [stored] = media.puts;
  assert.deepEqual([stored.bucket, stored.path, stored.contentType], ['v', 'images/site/hero/a.jpg/w640-q75.webp', 'image/webp']);
  assert.match(stored.cacheControl, /max-age=31536000, immutable/);
  assert.ok(stored.body.equals(res.body), 'the stored file is the one served');
});

test('a variant of a missing original is a 404, and nothing is stored', async () => {
  const media = fakeMedia();
  const controller = new ImageController(media as any, new ImageVariants(media as any));
  await assert.rejects(controller.variant('images', 'gone.jpg/w640-q75.webp', fakeRes()), /Not Found/);
  assert.equal(media.puts.length, 0);
});

test('a bad variant path is a 404 without reading S3', async () => {
  let reads = 0;
  const media = { ...fakeMedia(), get: async () => (reads++, null) };
  const controller = new ImageController(media as any, new ImageVariants(media as any));
  await assert.rejects(controller.variant('images', 'a.jpg/w1201-q75.webp', fakeRes()), /Not Found/);
  assert.equal(reads, 0);
});

test('a failed store still serves the image: the next miss simply renders it again', async () => {
  const media = fakeMedia({ 'images/a.jpg': await photo() });
  media.put = async () => {
    throw new Error('AccessDenied');
  };
  const controller = new ImageController(media as any, new ImageVariants(media as any));
  const res = fakeRes();
  await controller.variant('images', 'a.jpg/w300-q75.webp', res);
  assert.equal(res.statusCode, 200);
});

test('pregenerate stores every ladder width at the site quality, reading the original once', async () => {
  let reads = 0;
  const original = await photo();
  const media = fakeMedia();
  media.get = async () => (reads++, original);
  const variants = new ImageVariants(media as any);

  await variants.pregenerate('images', 'units/601.jpg');

  assert.equal(PREGENERATED_QUALITY, 75);
  assert.equal(reads, 1);
  assert.deepEqual(
    media.puts.map((p) => p.path),
    WIDTH_LADDER.map((w) => `images/units/601.jpg/w${w}-q75.webp`),
  );
});

test('pregenerate never throws: an upload must not fail because a variant could not be made', async () => {
  const media = fakeMedia({ 'images/a.jpg': Buffer.from('not an image') });
  await new ImageVariants(media as any).pregenerate('images', 'a.jpg');
  assert.equal(media.puts.length, 0);
});

test('an image upload starts making every width, without holding up the upload', async () => {
  const { UploadsService } = await import('../src/modules/uploads/uploads.service');
  const media = fakeMedia();
  const started: string[] = [];
  let finish!: () => void;
  const variants = {
    pregenerate: (bucket: string, path: string) => (started.push(`${bucket}/${path}`), new Promise<void>((r) => (finish = r))),
  };
  const service = new UploadsService(media as any, variants as any);
  const file: any = { buffer: await photo(), mimetype: 'image/jpeg', size: 1000, originalname: 'a.jpg' };

  const { url } = await service.upload('image', file, 'units'); // resolves while pregenerate is still running

  assert.equal(started.length, 1);
  assert.equal(`https://site.test/media/${started[0]}`, url);
  finish();
});

test('a model or document upload makes no image variants', async () => {
  const { UploadsService } = await import('../src/modules/uploads/uploads.service');
  const started: string[] = [];
  const service = new UploadsService(fakeMedia() as any, { pregenerate: async (b: string) => void started.push(b) } as any);
  const pdf: any = { buffer: Buffer.from('%PDF-1.7\n'), mimetype: 'application/pdf', size: 9, originalname: 'a.pdf' };
  await service.upload('document', pdf, 'docs').catch(() => {});
  assert.deepEqual(started, []);
});
