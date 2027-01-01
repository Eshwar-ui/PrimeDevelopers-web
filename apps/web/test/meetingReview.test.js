import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { SERVICE_IMAGES, serviceImage } from '../src/lib/expertise.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('every service card has a picture, under its old name and its new one', () => {
  for (const title of ['Interiors', 'Collaborations', 'Franchise', 'Invest', 'CAP/Invest']) assert.ok(serviceImage({ title }), title)
  for (const file of Object.values(SERVICE_IMAGES)) assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file)
})

test('the CAP deals stand right after the hero of the CAP/Invest page', () => {
  const page = read('src/pages/InvestPage.jsx')
  const deals = page.indexOf('<CapListingGrid')
  assert.ok(deals > page.indexOf('data-hero-copy className') && deals < page.indexOf('<TrackFacts rows={rows}'))
})
