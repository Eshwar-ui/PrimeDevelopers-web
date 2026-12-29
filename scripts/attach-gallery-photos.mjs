// Give each unit the photographs of it that so far sit only in its property's
// gallery. The gallery says whose they are: by folder at Centro Plaza
// (drive/units/cen-405-…/) and by alt text at Reagan Crossing ("suite 405 storefront").
//
//   PRIME_API=http://localhost:3912 node scripts/attach-gallery-photos.mjs     dry run, no login
//   PRIME_ADMIN_EMAIL=… PRIME_ADMIN_PASSWORD=… … --commit                      writes
//
// A unit's own photographs stay first and in order. One that is the same picture
// as another it already has, uploaded twice, is skipped. The gallery is not
// changed. Each record is saved to .aws-stage/gallery-photos/before/ first and
// written with `expectedUpdatedAt`.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { photoUnits, SAME_PICTURE } from './lib/gallery-photos.mjs'

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp')
const COMMIT = process.argv.includes('--commit')
if (!process.env.PRIME_API) throw new Error('Set PRIME_API to the site, e.g. http://localhost:3912')
const SITE = process.env.PRIME_API.replace(/\/$/, '')
const API = `${SITE}/api`
const DIR = '.aws-stage/gallery-photos/before'

async function call(path, { token, ...init } = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } })
  const body = await res.text()
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${body.slice(0, 300)}`)
  return body ? JSON.parse(body) : null
}
const json = { 'Content-Type': 'application/json' }
let token = null
if (COMMIT) {
  const { PRIME_ADMIN_EMAIL: email, PRIME_ADMIN_PASSWORD: password } = process.env
  if (!email || !password) throw new Error('--commit needs PRIME_ADMIN_EMAIL and PRIME_ADMIN_PASSWORD')
  token = (await call('/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password, code: process.env.PRIME_ADMIN_CODE }) })).accessToken
}

// A picture as 256 bits, light against dark, so two exports of it compare alike.
const prints = new Map()
async function fingerprint(src) {
  const small = src.replace(/^.*?\/(?:media|api\/img)\/images\/([^?]+).*$/, (_, path) => `${src.startsWith('http') ? new URL(src).origin : SITE}/api/img/images/${path}?width=240&quality=75`)
  const res = await fetch(small, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`${small} → ${res.status}`)
  const px = await sharp(Buffer.from(await res.arrayBuffer())).greyscale().resize(17, 16, { fit: 'fill' }).raw().toBuffer()
  return Array.from({ length: 256 }, (_, i) => px[Math.floor(i / 16) * 17 + (i % 16)] > px[Math.floor(i / 16) * 17 + (i % 16) + 1])
}
const alike = (a, b) => a.filter((bit, i) => bit !== b[i]).length <= SAME_PICTURE

for (const slug of ['centro-plaza', 'reagan-crossing', 'reagan-crossing-phase-2']) {
  const property = await call(COMMIT ? `/admin/properties/${slug}` : `/properties/${slug}`, { token })
  const found = photoUnits(property)
  const queue = [...new Set([...found].flatMap(([unit, srcs]) => [...(unit.images ?? []).filter(Boolean), ...srcs]))]
  await Promise.all(Array.from({ length: 16 }, async () => {
    while (queue.length) { const src = queue.shift(); prints.set(src, await fingerprint(src)) }
  }))
  let added = 0
  const lines = []
  if (COMMIT) {
    mkdirSync(DIR, { recursive: true })
    writeFileSync(join(DIR, `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify({ property }, null, 2))
  }
  for (const [unit, srcs] of found) {
    const images = (unit.images ?? []).filter(Boolean)
    const before = images.length
    for (const src of srcs) if (!images.some((own) => alike(prints.get(own), prints.get(src)))) images.push(src)
    if (images.length === before) continue
    added += images.length - before
    lines.push(`${unit.label} ${before}→${images.length}`)
    unit.images = images
  }
  console.log(`${slug}: ${added} photographs onto ${lines.length} units: ${lines.join(', ')}`)
  if (COMMIT && added) {
    await call(`/admin/properties/${property.id}`, { token, method: 'PATCH', headers: json, body: JSON.stringify({ detail: property.detail, expectedUpdatedAt: property.updatedAt }) })
  }
}
console.log(COMMIT ? 'Done.' : 'Dry run: nothing was written.')
