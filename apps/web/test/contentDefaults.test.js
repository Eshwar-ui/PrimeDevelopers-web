// The API serves the site's built-in text from a file (built-in-text.json).
// This is what keeps that file the same as the text in the site's own code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readDefaults, readWritten } from '../../../scripts/content-defaults.mjs'

test('the built-in text the API serves is the text the site ships with (pnpm content:defaults)', async () => {
  const shipped = await readDefaults()
  const served = readWritten()
  for (const name of new Set([...Object.keys(shipped.sections), ...Object.keys(served.sections)])) {
    assert.deepEqual(served.sections[name], shipped.sections[name], `${name} differs: run pnpm content:defaults`)
  }
  assert.deepEqual(served.propertyInfo, shipped.propertyInfo)
})
