import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rankNearbyAvailable } from '../src/lib/units.js'

// A small plaza shaped like Centro Plaza: Building 10 mostly sold, its
// neighbours with some free units, and a far building with one free unit.
const plaza = [
  { building: 'Building 3', number: 3, unitList: [{ label: '301', status: 'available' }] },
  { building: 'Building 9', number: 9, unitList: [{ label: '902', status: 'available' }, { label: '903', status: 'sold' }] },
  {
    building: 'Building 10',
    number: 10,
    unitList: [
      { label: '1001', status: 'available' },
      { label: '1002' }, // no status means available
      { label: '1009', status: 'sold' },
    ],
  },
  { building: 'Building 11', number: 11, unitList: [{ label: '1101', status: 'leased' }, { label: '1102', status: 'available' }] },
]
const labels = (items) => items.map((i) => `${i.buildingLabel}/${i.unit.label}`)

test('lists the focused building’s free units first, then the nearest buildings by number', () => {
  const ranked = rankNearbyAvailable(plaza, plaza[2])
  assert.deepEqual(labels(ranked), [
    'Building 10/1001',
    'Building 10/1002',
    'Building 9/902',
    'Building 11/1102',
    'Building 3/301',
  ])
})

test('leaves out sold and leased units', () => {
  const ranked = labels(rankNearbyAvailable(plaza, plaza[2]))
  for (const taken of ['Building 10/1009', 'Building 9/903', 'Building 11/1101']) assert.ok(!ranked.includes(taken), taken)
})

test('reads the building number from its name when the number field is missing', () => {
  const unnumbered = plaza.map(({ number: _number, ...b }) => b)
  assert.deepEqual(labels(rankNearbyAvailable(unnumbered, unnumbered[2])).slice(2, 4), ['Building 9/902', 'Building 11/1102'])
})

test('keeps buildings with no number after numbered ones, in plan order', () => {
  const withNames = [...plaza, { building: 'Retail Pad', unitList: [{ label: 'R1', status: 'available' }] }]
  assert.equal(labels(rankNearbyAvailable(withNames, withNames[2])).at(-1), 'Retail Pad/R1')
})

test('returns nothing when no building is open', () => {
  assert.deepEqual(rankNearbyAvailable(plaza, null), [])
})
