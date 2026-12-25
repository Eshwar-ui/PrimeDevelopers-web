import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hashId } from '../src/lib/hashId.js'

test('a hash gives the id it names', () => {
  assert.equal(hashId('#floor-plans'), 'floor-plans')
  assert.equal(hashId('#site%20plan'), 'site plan')
})

test('no hash gives an empty id', () => {
  assert.equal(hashId(''), '')
  assert.equal(hashId('#'), '')
  assert.equal(hashId(undefined), '')
})

test('a badly encoded hash is returned as written, never thrown', () => {
  assert.equal(hashId('#50%'), '50%')
  assert.equal(hashId('#%E0%A4%A'), '%E0%A4%A')
})
