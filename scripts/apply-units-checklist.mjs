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
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadLogos } from './lib/tenant-logos.mjs'
import { CHECKLIST, applyChecklist } from './lib/units-checklist.mjs'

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
mkdirSync(join(DIR, 'before'), { recursive: true })
const logos = await loadLogos({
  dir: LOGOS,
  names: slugs.flatMap((s) => Object.values(CHECKLIST[s]).flat()).map((r) => r.logo).filter(Boolean),
  api: API,
  sentFile: join(DIR, 'uploaded.json'),
  upload: COMMIT && ((form) => call('/uploads/image', { token, method: 'POST', body: form })),
})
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
