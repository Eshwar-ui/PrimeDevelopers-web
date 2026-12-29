import { test } from 'node:test'
import assert from 'node:assert/strict'
import { photoRows } from '../src/lib/photoRows.js'

const TALL = 2 / 3
const WIDE = 3 / 2
const rows = (...shapes) => photoRows(shapes.map((shape) => ({ shape }))).map((row) => row.map((t) => (t.shape > 1 ? 'W' : 'T')).join(''))

test('upright photographs pair up and a wide one has a row to itself', () => {
  assert.deepEqual(rows(TALL), ['T'])
  assert.deepEqual(rows(WIDE), ['W'])
  assert.deepEqual(rows(TALL, TALL), ['TT'])
  assert.deepEqual(rows(WIDE, WIDE), ['W', 'W'])
  assert.deepEqual(rows(WIDE, TALL, TALL), ['W', 'TT'])
})

test('a leftover upright joins the row above, and there are never more than two rows', () => {
  assert.deepEqual(rows(TALL, TALL, TALL), ['TTT'])
  assert.deepEqual(rows(WIDE, TALL), ['WT'])
  assert.deepEqual(rows(WIDE, WIDE, WIDE, WIDE), ['W', 'WWW'])
  assert.deepEqual(rows(), [])
})
