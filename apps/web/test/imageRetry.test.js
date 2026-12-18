// A resized image that fails (the resizer busy, a dropped connection) is asked for
// once more, a few seconds later, instead of staying a broken image until reload.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { retrySrc, retrySrcset } from '../src/lib/imageRetry.js'

const hero = 'https://theprimedeveloper.com/api/img/images/site/hero/a.webp?width=1200&quality=75'

test('a resized image URL gets a retry marker the CDN ignores', () => {
  assert.equal(retrySrc(hero), `${hero}&retry=1`)
})

test('an image is retried once only', () => {
  assert.equal(retrySrc(`${hero}&retry=1`), null)
})

test('only resized images are retried: a static file or a third-party image is not', () => {
  assert.equal(retrySrc('https://theprimedeveloper.com/media/images/a.jpg'), null)
  assert.equal(retrySrc('https://storage.googleapis.com/x/a.jpg'), null)
  assert.equal(retrySrc(''), null)
  assert.equal(retrySrc(undefined), null)
})

test('every candidate in a srcset is marked, keeping its width descriptor', () => {
  const set = `${hero.replace('1200', '640')} 640w, ${hero} 1200w`
  assert.equal(
    retrySrcset(set),
    `${hero.replace('1200', '640')}&retry=1 640w, ${hero}&retry=1 1200w`,
  )
  assert.equal(retrySrcset(''), '')
})
