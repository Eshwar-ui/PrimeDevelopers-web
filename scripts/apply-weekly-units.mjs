// Put the units, the rebuilt 3D models with their preview pictures, and the info
// pages on the live site. The data is in scripts/lib: tracker-units.mjs (each
// unit's status, from Prime Tracker), weekly-units.mjs (units, sizes and lots, from
// the client's weekly sheets) and info-pages/ (from the client's Bitly pages). A full
// run also sets the footer's sales address and the social links left empty.
//
//   node scripts/apply-weekly-units.mjs                     dry run, no login
//   PRIME_ADMIN_EMAIL=… PRIME_ADMIN_PASSWORD=… node scripts/apply-weekly-units.mjs --commit
//   … --only centro-plaza                                   one property
//   … --files <dir>                                         default .aws-stage/site-models-2026-12-23
//
// The website must be deployed first: the models name their shapes for
// apps/web/src/lib/siteLayers.js, which an older build does not know.
//
// Each record is saved to <dir>/before/ first, and written with
// `expectedUpdatedAt`, so an edit made meanwhile is refused, not overwritten.
// To put one back: PATCH its `detail`, `address`, `buildings`, `sold` and
// `available` from that file. The old model files stay in storage.
//
// Stopped part way? Run it again: pictures and models already sent are remembered in
// <dir>/uploaded.json, so nothing is sent twice.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { contentUpdate, propertyUpdate } from './lib/tracker-units.mjs'
import { WEEKLY_SLUGS } from './lib/weekly-units.mjs'
import { isTrackerUnit, withTrackerOverrides } from '../apps/web/src/admin/unitChecks.js'

const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp')

const argv = process.argv.slice(2)
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null)
const COMMIT = argv.includes('--commit')
const ONLY = option('--only')
const DIR = option('--files') ?? '.aws-stage/site-models-2026-12-23'
const API = `${(process.env.PRIME_API ?? 'https://theprimedeveloper.com').replace(/\/$/, '')}/api`
if (ONLY && !WEEKLY_SLUGS.includes(ONLY)) throw new Error(`--only ${ONLY}: not one of ${WEEKLY_SLUGS.join(', ')}`)

async function call(path, { token: auth, ...init } = {}, again = false, tries = 4) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...init.headers } })
  // A login lasts 15 minutes and moving every picture can take longer.
  if (res.status === 401 && auth && !again) {
    token = await login()
    return call(path, { ...init, token }, true, tries)
  }
  // Over the 100-a-minute limit, or the server is restarting.
  if ([429, 502, 503, 504].includes(res.status) && tries > 1) {
    await sleep(20_000)
    return call(path, { ...init, token: auth }, again, tries - 1)
  }
  const body = await res.text()
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} → ${res.status} ${body.slice(0, 300)}`)
  return body ? JSON.parse(body) : null
}

const json = { 'Content-Type': 'application/json' }
let token = null
async function login() {
  const email = process.env.PRIME_ADMIN_EMAIL
  const password = process.env.PRIME_ADMIN_PASSWORD
  if (!email || !password) throw new Error('--commit needs PRIME_ADMIN_EMAIL and PRIME_ADMIN_PASSWORD (an admin login for the site)')
  return (await call('/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ email, password, code: process.env.PRIME_ADMIN_CODE }) })).accessToken
}
if (COMMIT) token = await login()

const SENT = join(DIR, 'uploaded.json')
const sent = existsSync(SENT) ? JSON.parse(readFileSync(SENT, 'utf8')) : {}

async function upload(kind, folder, file, type) {
  if (!COMMIT) return `(${file})`
  const bytes = readFileSync(file)
  const key = `${API} ${folder} ${createHash('sha256').update(bytes).digest('hex')}`
  if (!sent[key]) {
    const form = new FormData()
    form.append('folder', folder)
    form.append('file', new Blob([bytes], { type }), basename(file))
    const { url } = await call(`/uploads/${kind}`, { token, method: 'POST', body: form })
    sent[key] = url
    writeFileSync(SENT, JSON.stringify(sent, null, 2))
    if (kind === 'image') await keepPace(url)
  }
  return sent[key]
}

/**
 * The server makes 17 sizes of every picture, one at a time, on the small machine it
 * shares with Prime Tracker. Never more than a few pictures ahead of it.
 */
const making = []
async function keepPace(url) {
  if (!url.includes('/media/images/')) return // a local server
  making.push(url.replace('/media/images/', '/media/v/images/') + '/w1920-q75.webp')
  if (making.length <= 4) return
  const last = making.shift()
  for (let i = 0; i < 15; i += 1) {
    if ((await fetch(last, { method: 'HEAD' }).catch(() => null))?.ok) return
    await sleep(3000)
  }
}

/**
 * A property that follows Prime Tracker is rewritten by its hourly push. A field
 * set here that the tracker disagrees with is marked as the website's own, the
 * same as an edit in the admin, and a unit the tracker does not list is marked
 * website-only so the push does not drop it.
 */
function keepFromTracker(before, detail) {
  const old = new Map((before.floorPlans?.buildings ?? []).flatMap((b) => (b.unitList ?? []).map((u) => [`${b.building}::${u.label}`, u])))
  let overridden = 0
  let websiteOnly = 0
  const buildings = (detail.floorPlans?.buildings ?? []).map((building) => ({
    ...building,
    unitList: building.unitList.map((unit) => {
      if (!isTrackerUnit(unit)) {
        websiteOnly += unit.websiteOnly ? 0 : 1
        return { ...unit, websiteOnly: true }
      }
      const next = withTrackerOverrides(unit, old.get(`${building.building}::${unit.label}`))
      if (next.trackerOverrides?.length) overridden += 1
      return next
    }),
  }))
  console.log(`  follows Prime Tracker: ${overridden} units keep a value of the website's own, ${websiteOnly} marked website-only`)
  return { ...detail, floorPlans: { ...detail.floorPlans, buildings } }
}

const BITLY_IMAGES = 'https://storage.googleapis.com/bitly-image-upload/'

/**
 * A Bitly picture, ready to send. Read from its bytes, because Bitly calls a third of
 * its PNGs JPEG. The site shows nothing wider than 1920, so 2560 loses nothing, and a
 * 9 MB original becomes a few hundred KB.
 */
async function picture(url) {
  const file = join(DIR, 'bitly', `${url.slice(BITLY_IMAGES.length)}.webp`)
  if (!existsSync(file)) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url} → ${res.status}`)
    const out = await sharp(Buffer.from(await res.arrayBuffer()), { failOn: 'error' })
      .rotate()
      .resize({ width: 2560, height: 2560, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer()
    mkdirSync(join(DIR, 'bitly'), { recursive: true })
    writeFileSync(file, out)
  }
  return file
}

/**
 * The info page's content, its Bitly pictures moved to the site's own storage: from
 * Bitly they arrive full size, up to 9 MB each, and go when the client edits that page.
 */
async function infoPage(slug) {
  const file = new URL(`./lib/info-pages/${slug}.mjs`, import.meta.url)
  if (!existsSync(file)) return null
  const { default: info } = await import(file)
  const urls = [...new Set(JSON.stringify(info).match(/https:\/\/storage\.googleapis\.com\/bitly-image-upload\/[\w-]+/g) ?? [])]
  const pictures = [info.site, info.gallery, info.investment].reduce((n, band) => n + (band?.images?.length ?? 0), 0)
  console.log(`  info page: ${pictures} pictures, ${info.buildings?.items?.length ?? 0} buildings, ${info.links?.length ?? 0} links; ${urls.length} pictures to move from Bitly`)
  // Before anything is sent, and on a dry run too, so a bad picture shows up early.
  const files = []
  for (let i = 0; i < urls.length; i += 5) files.push(...(await Promise.all(urls.slice(i, i + 5).map(picture))))
  if (!COMMIT) return info
  let text = JSON.stringify(info)
  for (const [i, url] of urls.entries()) {
    text = text.replaceAll(`"${url}"`, JSON.stringify(await upload('image', `properties/${slug}/info`, files[i], 'image/webp')))
  }
  return JSON.parse(text)
}

const totals = (p) => `${p.buildings} units, ${p.sold} taken, ${p.available} available`

for (const slug of WEEKLY_SLUGS.filter((s) => !ONLY || s === ONLY)) {
  const property = await call(COMMIT ? `/admin/properties/${slug}` : `/properties/${slug}`, { token })
  const model = join(DIR, 'models', `${slug}.glb`)
  const poster = join(DIR, 'posters', `${slug}.png`)
  const plan = (n) => join(DIR, 'plans', `${slug}-building-${n}.png`)
  const plans = [1, 2, 3, 4, 5, 6].filter((n) => existsSync(plan(n)))
  console.log(`${slug} (${property.name})`)

  // Worked out in full before anything is uploaded, so bad data stops here.
  const tags = existsSync(model) ? JSON.parse(readFileSync(join(DIR, 'tags', `${slug}.tags.json`))) : null
  const draft = propertyUpdate(property, tags && { ...tags, url: 'x', fileSize: statSync(model).size }, Object.fromEntries(plans.map((n) => [n, 'x'])))
  console.log(`  ${totals(property)} → ${totals(draft)}${draft.address === property.address ? '' : `; address → ${draft.address}`}`)
  console.log(`  ${tags ? `3D model ${(statSync(model).size / 1024).toFixed(0)} KB, ${Object.keys(tags.unitBindings).length} shapes tagged` : 'no 3D model'}${existsSync(poster) ? ', preview picture' : ''}${plans.length ? `, ${plans.length} floor plans` : ''}`)
  if (!COMMIT) {
    await infoPage(slug)
    continue
  }

  mkdirSync(join(DIR, 'before'), { recursive: true })
  const backup = join(DIR, 'before', `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  writeFileSync(backup, JSON.stringify({ takenAt: new Date().toISOString(), property }, null, 2))

  const files = tags && {
    ...tags,
    url: await upload('model', `properties/${slug}/site-model/model`, model, 'model/gltf-binary'),
    fileSize: statSync(model).size,
    uploadedAt: new Date().toISOString(),
    ...(existsSync(poster) ? { poster: await upload('image', `properties/${slug}/site-model`, poster, 'image/png') } : {}),
  }
  const planImages = {}
  for (const n of plans) planImages[n] = await upload('image', `properties/${slug}/floor-plans`, plan(n), 'image/png')

  const next = propertyUpdate(property, files, planImages)
  const info = await infoPage(slug)
  if (info) next.detail = { ...next.detail, info }
  if (property.trackerProjectId) next.detail = keepFromTracker(property.detail ?? {}, next.detail)
  await call(`/admin/properties/${property.id}`, { token, method: 'PATCH', headers: json, body: JSON.stringify({ ...next, expectedUpdatedAt: property.updatedAt }) })
  console.log(`  saved; the record as it was is in ${backup}`)
}
// Site content, not a property, so only on a full run. Read again right before it is
// written: the API replaces a section whole.
if (!ONLY) {
  const content = await call(COMMIT ? '/admin/content' : '/content', { token })
  const changes = contentUpdate(content)
  for (const [section, data] of Object.entries(changes)) {
    const changed = [data.email !== content[section].email && `email → ${data.email}`, 'social links'].filter(Boolean)
    console.log(`${section}: ${changed.join(', ')}`)
    if (!COMMIT) continue
    mkdirSync(join(DIR, 'before'), { recursive: true })
    writeFileSync(join(DIR, 'before', `content-${section}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), JSON.stringify(content[section], null, 2))
    await call(`/content/${section}`, { token, method: 'PUT', headers: json, body: JSON.stringify({ data }) })
  }
}
console.log(COMMIT ? '\nDone.' : '\nDry run: nothing was written. Add --commit with an admin login to save.')
