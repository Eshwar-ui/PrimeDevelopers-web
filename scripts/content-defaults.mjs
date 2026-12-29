// Writes the site's built-in text to apps/api/src/modules/content/built-in-text.json,
// where the API can serve it to an editor that is not part of this site's code
// (Prime Tracker's Website section).
//
//   pnpm content:defaults
//
// Run it after changing DEFAULTS in ContentContext.jsx, data/capListings.js or
// data/centroPlazaInfo.js. apps/web/test/contentDefaults.test.js fails until you do.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const WEB = fileURLToPath(new URL('../apps/web/', import.meta.url))
export const DEFAULTS_FILE = fileURLToPath(new URL('../apps/api/src/modules/content/built-in-text.json', import.meta.url))

/** The built-in text as the site's own modules define it, with `%MEDIA%` for the media address. */
export async function readDefaults() {
  process.env.VITE_API_BASE_URL = 'https://site.invalid'
  process.env.VITE_MEDIA_BASE = '%MEDIA%'
  const { createServer } = await import(pathToFileURL(createRequire(path.join(WEB, 'package.json')).resolve('vite')).href)
  const server = await createServer({
    root: WEB,
    configFile: false,
    envDir: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
  })
  try {
    const { SECTION_NAMES, sectionDefaults } = await server.ssrLoadModule('/src/context/ContentContext.jsx')
    const { CAP_LISTINGS_DEFAULTS } = await server.ssrLoadModule('/src/data/capListings.js')
    const { DEFAULT_INFO } = await server.ssrLoadModule('/src/data/centroPlazaInfo.js')
    const sections = Object.fromEntries(SECTION_NAMES.map((name) => [name, sectionDefaults(name)]))
    return JSON.parse(JSON.stringify({ sections: { ...sections, cap_listings: CAP_LISTINGS_DEFAULTS }, propertyInfo: DEFAULT_INFO }))
  } finally {
    await server.close()
  }
}

export const readWritten = () => JSON.parse(readFileSync(DEFAULTS_FILE, 'utf8'))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const defaults = await readDefaults()
  writeFileSync(DEFAULTS_FILE, `${JSON.stringify(defaults, null, 2)}\n`)
  console.log(`Wrote ${Object.keys(defaults.sections).length} sections to ${path.relative(process.cwd(), DEFAULTS_FILE)}`)
}
