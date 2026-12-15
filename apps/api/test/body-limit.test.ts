// JSON body limit (15 Dec 2026): an admin save sends a property's whole record,
// and Centro Plaza outgrew Express's 100 KB default. The parsers main.ts
// registers must take a save well past that, refuse an absurd one, keep the raw
// bytes the Prime Tracker HMAC check reads, and still parse CSP reports as text.
//
//   pnpm --filter @prime-developers/api test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';

test('JSON bodies up to 1 MB are parsed (raw bytes kept); larger ones get 413; CSP reports stay text', async () => {
  const { NestFactory } = await import('@nestjs/core');
  const { Body, Controller, Module, Post, Req } = await import('@nestjs/common');
  const { useBodyParsers } = await import('../src/common/body-parsers');

  @Controller()
  class ProbeController {
    @Post('json')
    json(@Body() body: any, @Req() req: any) {
      return { units: body?.detail?.units?.length ?? null, raw: req.rawBody?.length ?? null };
    }

    @Post('report')
    report(@Body() body: any) {
      return { type: typeof body, length: typeof body === 'string' ? body.length : null };
    }
  }

  @Module({ controllers: [ProbeController] })
  class ProbeModule {}

  const app: any = await NestFactory.create(ProbeModule, { logger: false, abortOnError: false, rawBody: true });
  useBodyParsers(app);
  await app.listen(0, '127.0.0.1');
  try {
    const base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
    const post = (path: string, body: string, type = 'application/json') =>
      fetch(`${base}/${path}`, { method: 'POST', headers: { 'Content-Type': type }, body });
    // A property record shaped like Centro Plaza's: unit rows full of photo URLs.
    const record = (units: number) =>
      JSON.stringify({
        detail: {
          units: Array.from({ length: units }, (_, i) => ({
            label: String(600 + i),
            images: Array.from({ length: 4 }, () => `https://example.com/media/images/projects/centro-plaza/drive/units/${'x'.repeat(80)}.webp`),
          })),
        },
      });

    const big = record(300); // about 140 KB: over the old 100 KB default
    assert.ok(big.length > 130_000 && big.length < 1_000_000, `fixture is ${big.length} bytes`);
    const ok = await post('json', big);
    assert.equal(ok.status, 201);
    assert.deepEqual(await ok.json(), { units: 300, raw: Buffer.byteLength(big) });

    const tooBig = record(2500); // about 1.2 MB
    assert.ok(tooBig.length > 1_048_576, `fixture is ${tooBig.length} bytes`);
    assert.equal((await post('json', tooBig)).status, 413);

    const report = JSON.stringify({ 'csp-report': { 'violated-directive': 'img-src' } });
    const parsed = await post('report', report, 'application/csp-report');
    assert.equal(parsed.status, 201);
    assert.deepEqual(await parsed.json(), { type: 'string', length: report.length });
  } finally {
    await app.close();
  }
});
