// Put the client's units checklist on the site: every unit's status, wording,
// business, logo, type and tags. The data is scripts/lib/units-checklist.json.
//
//   node scripts/apply-units-checklist.mjs --logos <dir>            dry run, no login
//   PRIME_ADMIN_EMAIL=… PRIME_ADMIN_PASSWORD=… node scripts/apply-units-checklist.mjs --logos <dir> --commit
//   … --only centro-plaza                                          one property
//
// PRIME_API picks the site and has no default, so a run is never live by accident.
// The website and its API must be deployed first: an older build does not know
// "Under contract" or "For sale with tenant" and calls both available.
//
// Each record is saved to .aws-stage/units-checklist/before/ first and written with
// `expectedUpdatedAt`, so an edit made meanwhile is refused, not overwritten.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, parse } from 'node:path'
import { CHECKLIST, applyChecklist } from './lib/units-checklist.mjs'

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp')
const argv = process.argv.slice(2)
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null)
const COMMIT = argv.includes('--commit')
const ONLY = option('--only')
const LOGOS = option('--logos')
const DIR = '.aws-stage/units-checklist'
if (!process.env.PRIME_API) throw new Error('Set PRIME_API to the site, e.g. http://localhost:3912')
if (!LOGOS) throw new Error('--logos <dir>: the folder holding the tenant logo files')
if (ONLY && !CHECKLIST[ONLY]) throw new Error(`--only ${ONLY}: not one of ${Object.keys(CHECKLIST).join(', ')}`)
const API = `${process.env.PRIME_API.replace(/\/$/, '')}/api`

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

const slugs = Object.keys(CHECKLIST).filter((s) => !ONLY || s === ONLY)
const files = new Map(
  readdirSync(LOGOS, { recursive: true })
    .map(String)
    .filter((f) => /\.(svg|png|jpe?g|webp|gif)$/i.test(f) && !f.includes('to-confirm'))
    .map((f) => [parse(f).name, join(LOGOS, f)]),
)
mkdirSync(join(DIR, 'before'), { recursive: true })
const SENT = join(DIR, 'uploaded.json')
const sent = existsSync(SENT) ? JSON.parse(readFileSync(SENT, 'utf8')) : {}
const logos = {}
for (const name of new Set(slugs.flatMap((s) => Object.values(CHECKLIST[s]).flat()).map((r) => r.logo).filter(Boolean))) {
  if (!files.has(name)) throw new Error(`no file for the logo ${name} in ${LOGOS}`)
  // Trimmed, so a mark fills its panel, and one format whatever the source is.
  const bytes = await sharp(files.get(name), { density: 300 }).trim().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
  if (!COMMIT) {
    logos[name] = `(${name})`
    continue
  }
  const key = `${API} ${createHash('sha256').update(bytes).digest('hex')}`
  if (!sent[key]) {
    const form = new FormData()
    form.append('folder', 'tenant-logos')
    form.append('file', new Blob([bytes], { type: 'image/png' }), `${name}.png`)
    sent[key] = (await call('/uploads/image', { token, method: 'POST', body: form })).url
    writeFileSync(SENT, JSON.stringify(sent, null, 2))
  }
  logos[name] = sent[key]
}
console.log(`${Object.keys(logos).length} logos`)

const totals = (p) => `${p.buildings} units, ${p.available} available`
for (const slug of slugs) {
  const property = await call(COMMIT ? `/admin/properties/${slug}` : `/properties/${slug}`, { token })
  const { next, unmatched } = applyChecklist(property, logos)
  console.log(`${slug}: ${totals(property)} → ${totals(next)}${unmatched.length ? `; NOT MATCHED: ${unmatched.join(', ')}` : ''}`)
  if (!COMMIT) continue
  writeFileSync(join(DIR, 'before', `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify({ property }, null, 2))
  const { detail, buildings, sold, available } = next
  await call(`/admin/properties/${property.id}`, { token, method: 'PATCH', headers: json, body: JSON.stringify({ detail, buildings, sold, available, expectedUpdatedAt: property.updatedAt }) })
}
console.log(COMMIT ? 'Done.' : 'Dry run: nothing was written.')
