// The tenant logo files, prepared and uploaded the same way by every script that loads them.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, parse } from 'node:path'

const sharp = createRequire(new URL('../../apps/api/package.json', import.meta.url))('sharp')

/** File name (without its ending) → path, for every confirmed logo under `dir`. */
export const logoFiles = (dir) =>
  new Map(
    readdirSync(dir, { recursive: true })
      .map(String)
      .filter((f) => /\.(svg|png|jpe?g|webp|gif)$/i.test(f) && !f.includes('to-confirm'))
      .map((f) => [parse(f).name, join(dir, f)]),
  )

/** Trimmed, so a mark fills its panel, and one format whatever the source is. */
export const logoPng = (path) =>
  sharp(path, { density: 300 }).trim().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true }).png().toBuffer()

/** Logo name → URL for `names`. `upload(form)` sends one; without it nothing is sent. `sentFile` remembers what `api` already has. */
export async function loadLogos({ dir, names, api, sentFile, upload }) {
  const files = logoFiles(dir)
  const sent = existsSync(sentFile) ? JSON.parse(readFileSync(sentFile, 'utf8')) : {}
  const logos = {}
  for (const name of new Set(names)) {
    if (!files.has(name)) throw new Error(`no file for the logo ${name} in ${dir}`)
    const bytes = await logoPng(files.get(name))
    if (!upload) {
      logos[name] = `(${name})`
      continue
    }
    const key = `${api} ${createHash('sha256').update(bytes).digest('hex')}`
    if (!sent[key]) {
      const form = new FormData()
      form.append('folder', 'tenant-logos')
      form.append('file', new Blob([bytes], { type: 'image/png' }), `${name}.png`)
      sent[key] = (await upload(form)).url
      writeFileSync(sentFile, JSON.stringify(sent, null, 2))
    }
    logos[name] = sent[key]
  }
  return logos
}
