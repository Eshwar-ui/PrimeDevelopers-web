/**
 * Make every stored image variant ahead of time, so CloudFront serves files from S3
 * instead of waiting on the resizer (see ImageController and image-variants.ts).
 *
 * Runs on your own machine, not the server: it reads each original under
 * media/images/ in the website bucket, renders every width the site uses at the
 * site's quality with the same `render` the API uses, and writes
 * media/v/images/<path>/w<width>-q<quality>.webp. Variants already there are skipped,
 * so it is safe to stop and run again.
 *
 *   AWS_PROFILE=prime-client S3_BUCKET=prime-tracker-website-056836825737 \
 *     pnpm --filter @prime-developers/api exec ts-node --transpile-only scripts/backfill-image-variants.ts [--dry-run]
 */
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { availableParallelism } from 'node:os';
import sharp from 'sharp';
import {
  CACHE_FOREVER,
  PREGENERATED_QUALITY,
  VARIANTS_BUCKET,
  WIDTH_LADDER,
  render,
  variantPath,
} from '../src/modules/media/image-variants';

const BUCKET = process.env.S3_BUCKET;
const SOURCE = 'images';
const IMAGE = /\.(jpe?g|png|webp|avif|gif|tiff?)$/i;
const DRY_RUN = process.argv.includes('--dry-run');
const PARALLEL = Number(process.env.PARALLEL ?? 6);

// image-variants.ts keeps sharp to one thread for the small server; here the whole
// machine is ours.
sharp.concurrency(availableParallelism());

const s3 = new S3Client({ region: process.env.AWS_REGION ?? 'us-east-1' });

async function listKeys(prefix: string): Promise<{ key: string; size: number }[]> {
  const out: { key: string; size: number }[] = [];
  let token: string | undefined;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    for (const o of page.Contents ?? []) out.push({ key: o.Key!, size: o.Size ?? 0 });
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return out;
}

async function main() {
  if (!BUCKET) throw new Error('Set S3_BUCKET to the website bucket.');
  const originals = (await listKeys(`media/${SOURCE}/`)).filter((o) => IMAGE.test(o.key));
  const existing = new Set((await listKeys(`media/${VARIANTS_BUCKET}/${SOURCE}/`)).map((o) => o.key));

  const keyOf = (path: string, width: number) =>
    `media/${VARIANTS_BUCKET}/${variantPath(SOURCE, path, width, PREGENERATED_QUALITY)}`;
  const todo = originals
    .map((o) => ({ ...o, path: o.key.slice(`media/${SOURCE}/`.length) }))
    .map((o) => ({ ...o, widths: WIDTH_LADDER.filter((w) => !existing.has(keyOf(o.path, w))) }))
    .filter((o) => o.widths.length);

  const variants = todo.reduce((n, o) => n + o.widths.length, 0);
  const mb = todo.reduce((n, o) => n + o.size, 0) / 1e6;
  console.log(
    `${originals.length} originals, ${existing.size} variants already stored; ` +
      `${todo.length} originals to read (${mb.toFixed(0)} MB), ${variants} variants to make.`,
  );
  if (DRY_RUN || !todo.length) return;

  let done = 0;
  let written = 0;
  let bytes = 0;
  const failed: string[] = [];
  const started = Date.now();
  const queue = [...todo];

  async function worker() {
    for (let o = queue.shift(); o; o = queue.shift()) {
      try {
        const got = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: o.key }));
        const original = Buffer.from(await got.Body!.transformToByteArray());
        for (const width of o.widths) {
          const out = await render(original, width, PREGENERATED_QUALITY);
          await s3.send(
            new PutObjectCommand({
              Bucket: BUCKET,
              Key: keyOf(o.path, width),
              Body: out,
              ContentType: 'image/webp',
              CacheControl: CACHE_FOREVER,
            }),
          );
          written++;
          bytes += out.length;
        }
      } catch (err) {
        failed.push(`${o.key}: ${(err as Error).message}`);
      }
      done++;
      if (done % 25 === 0 || done === todo.length) {
        const s = (Date.now() - started) / 1000;
        console.log(
          `${done}/${todo.length} originals, ${written} variants, ${(bytes / 1e6).toFixed(0)} MB written, ${s.toFixed(0)} s`,
        );
      }
    }
  }

  await Promise.all(Array.from({ length: PARALLEL }, worker));
  console.log(`Done: ${written} variants, ${(bytes / 1e6).toFixed(0)} MB, ${failed.length} originals failed.`);
  for (const f of failed) console.log(`  failed ${f}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
