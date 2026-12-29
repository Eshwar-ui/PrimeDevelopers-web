// Swap stored photographs for clean copies, everywhere their property uses them.
//
//   PRIME_API=http://localhost:3912 node scripts/replace-photo.mjs <property> <list.json>
//   PRIME_ADMIN_EMAIL=… PRIME_ADMIN_PASSWORD=… … --commit
//
// The list is { "end of old path": "new file" }. One already swapped is skipped.
// Each new file gets its own address, so no cache can go on serving the old one,
// and the old files are left in place. The record is saved to
// .aws-stage/gallery-photos/before/ first and written with `expectedUpdatedAt`.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

const COMMIT = process.argv.includes('--commit')
const [slug, list] = process.argv.slice(2).filter((a) => a !== '--commit')
if (!process.env.PRIME_API || !list) throw new Error('Set PRIME_API and give: <property> <list.json>')
const photos = Object.entries(JSON.parse(readFileSync(list, 'utf8')))
const API = `${process.env.PRIME_API.replace(/\/$/, '')}/api`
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
const property = await call(COMMIT ? `/admin/properties/${slug}` : `/properties/${slug}`, { token })
const swap = (value, old, url) => {
  if (typeof value === 'string') return value.split('?')[0].endsWith(`/${old}`) ? url : value
  if (Array.isArray(value)) return value.map((v) => swap(v, old, url))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, swap(v, old, url)]))
  return value
}
let fields = { image: property.image, gallery: property.gallery, detail: property.detail }
const text = JSON.stringify(fields)
const due = photos.filter(([old]) => JSON.stringify(swap(fields, old, '')) !== text)
console.log(`${slug}: ${due.length} of ${photos.length} photographs to swap`)
for (const [, file] of due) readFileSync(file)
if (COMMIT && due.length) {
  mkdirSync(DIR, { recursive: true })
  writeFileSync(join(DIR, `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify({ property }, null, 2))
  for (const [old, file] of due) {
    const form = new FormData()
    form.append('folder', 'properties')
    form.append('file', new Blob([readFileSync(file)], { type: 'image/jpeg' }), basename(file))
    fields = swap(fields, old, (await call('/uploads/image', { token, method: 'POST', body: form })).url)
  }
  await call(`/admin/properties/${property.id}`, { token, method: 'PATCH', headers: json, body: JSON.stringify({ ...fields, expectedUpdatedAt: property.updatedAt }) })
  console.log('Done.')
} else console.log('Nothing was written.')
