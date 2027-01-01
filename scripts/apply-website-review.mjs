// Correct the saved text and links for the client's website review (30 Dec 2026),
// stages 1 to 3 and 5: "SF" for sizes, "CAP/Invest" on the home page card, the tenant
// links that opened another company's site, those units' business type,
// the new business names and logos, and Centro Plaza 707 to 720 one by one. The edits are in lib/website-review.mjs.
//
//   PRIME_API=… node scripts/apply-website-review.mjs --logos <dir>            dry run, no login
//   PRIME_API=… PRIME_ADMIN_EMAIL=… PRIME_ADMIN_PASSWORD=… node scripts/apply-website-review.mjs --logos <dir> --commit
//
// PRIME_API has no default, so a run is never live by accident. Each record is
// saved to .aws-stage/website-review/before/ first, and a property is written with
// `expectedUpdatedAt`, so an edit made meanwhile is refused, not overwritten.
// Publish the pages again afterwards (scripts/deploy-web-aws.sh).
import { mkdirSync, writeFileSync } from 'node:fs'
import { loadLogos } from './lib/tenant-logos.mjs'
import { RENAMED_LOGOS, reviewProperty, reviewServices } from './lib/website-review.mjs'

const COMMIT = process.argv.includes('--commit')
const LOGOS = process.argv[process.argv.indexOf('--logos') + 1]
if (!process.argv.includes('--logos') || !LOGOS) throw new Error('--logos <dir>: the folder holding the tenant logo files')
if (!process.env.PRIME_API) throw new Error('Set PRIME_API to the site, e.g. http://localhost:3912')
const API = `${process.env.PRIME_API.replace(/\/$/, '')}/api`
const BEFORE = '.aws-stage/website-review/before'

let token = null
async function call(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body && JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}

if (COMMIT) {
  const { PRIME_ADMIN_EMAIL: email, PRIME_ADMIN_PASSWORD: password } = process.env
  if (!email || !password) throw new Error('--commit needs PRIME_ADMIN_EMAIL and PRIME_ADMIN_PASSWORD')
  token = (await call('/auth/login', { method: 'POST', body: { email, password, code: process.env.PRIME_ADMIN_CODE } })).accessToken
  mkdirSync(BEFORE, { recursive: true })
}
const keep = (name, data) =>
  writeFileSync(`${BEFORE}/${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`, JSON.stringify(data, null, 2))
const report = (name, changes) => {
  console.log(`${name}: ${changes.length} to change`)
  for (const [path, was, now] of changes) console.log(`  ${path}\n    was: ${was}\n    now: ${now || '(removed)'}`)
}

const logos = await loadLogos({
  dir: LOGOS,
  names: RENAMED_LOGOS,
  api: API,
  sentFile: '.aws-stage/website-review/uploaded.json',
  upload: COMMIT && ((form) => call('/uploads/image', { method: 'POST', body: form })),
})

const list = await call('/properties')
for (const { slug } of Array.isArray(list) ? list : list.items) {
  const property = await call(COMMIT ? `/admin/properties/${slug}` : `/properties/${slug}`)
  const { next, changes } = reviewProperty(property, logos)
  report(slug, changes)
  if (!COMMIT || !changes.length) continue
  keep(slug, { property })
  await call(`/admin/properties/${property.id}`, { method: 'PATCH', body: { detail: next.detail, expectedUpdatedAt: property.updatedAt } })
}

const content = await call(COMMIT ? '/admin/content' : '/content')
const { next, changes } = reviewServices(content.services_home)
report('home page', changes)
if (COMMIT && changes.length) {
  keep('services_home', content.services_home)
  await call('/content/services_home', { method: 'PUT', body: { data: next } })
}
console.log(COMMIT ? 'Done.' : 'Dry run: nothing was written.')
