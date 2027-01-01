import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadPages, recall, remember, savePages } from '../src/lib/pageMemory.js'

const storage = (value = null) => ({ value, getItem() { return this.value }, setItem(_, v) { this.value = v } })

test('a page is found as it was left, and the oldest are dropped', () => {
  remember('a', 'scroll', 900)
  remember('a', 'units-shown', 36)
  assert.equal(recall('a', 'scroll'), 900)
  assert.equal(recall('a', 'units-shown'), 36)
  assert.equal(recall('b', 'scroll'), undefined)
  for (let i = 0; i < 60; i++) remember(`k${i}`, 'scroll', i)
  assert.equal(recall('a', 'scroll'), undefined)
  assert.equal(recall('k59', 'scroll'), 59)
})

test('a refresh restores the first page of the visit; a typed address does not', () => {
  const saved = JSON.stringify([['default', { scroll: 500 }], ['z', { scroll: 70 }]])
  loadPages(storage(saved), 'navigate')
  assert.equal(recall('default', 'scroll'), undefined)
  assert.equal(recall('z', 'scroll'), 70)
  loadPages(storage(saved), 'reload')
  assert.equal(recall('default', 'scroll'), 500)
})

test('damaged or refused storage is ignored', () => {
  loadPages(storage('{nope'), 'reload')
  savePages({ setItem() { throw new Error('full') } })
})
