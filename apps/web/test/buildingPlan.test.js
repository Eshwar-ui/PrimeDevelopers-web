import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildingIndexes, planSelection, unitLabelAt } from '../src/lib/buildingPlan.js'

// Viewer entries as toViewerEntries() makes them for a small plaza: two
// buildings, one of them with a shell and two units (one unit split over two
// meshes that share an index), and the road.
const b1 = { building: 'Building 1' }
const b10 = { building: 'Building 10' }
const entries = [
  { index: 0, kind: 'building', meshName: 'B1_shell', building: b1 },
  {
    index: 1,
    kind: 'unit',
    meshName: 'B1_101',
    building: b1,
    unit: { label: '101' },
  },
  {
    index: 1,
    kind: 'unit',
    meshName: 'B1_101_wall',
    building: b1,
    unit: { label: '101' },
  },
  {
    index: 2,
    kind: 'unit',
    meshName: 'B1_102',
    building: b1,
    unit: { label: '102' },
  },
  {
    index: 3,
    kind: 'unit',
    meshName: 'B10_1001',
    building: b10,
    unit: { label: '1001' },
  },
  { index: 4, kind: 'road', meshName: 'Road_main' },
]

test('frames every shape of the named building, each index once', () => {
  assert.deepEqual(buildingIndexes(entries, 'Building 1').indexes, [0, 1, 2])
})

test('keeps the building and the road visible, hides the other buildings', () => {
  const { meshes } = buildingIndexes(entries, 'Building 1')
  assert.deepEqual([...meshes].sort(), ['B1_101', 'B1_101_wall', 'B1_102', 'B1_shell', 'Road_main'])
})

test('does not confuse Building 1 with Building 10', () => {
  assert.deepEqual(buildingIndexes(entries, 'Building 10').indexes, [3])
})

test('matches the label the way the info page writes it (case, spacing, leading zeros)', () => {
  assert.deepEqual(buildingIndexes(entries, '  building  01 ').indexes, [0, 1, 2])
})

test('finds nothing for a building the model does not have, so the page keeps its sheet', () => {
  const { indexes, meshes } = buildingIndexes(entries, 'Building 7')
  assert.deepEqual(indexes, [])
  assert.equal(meshes, null)
})

test('counts the units drawn in the model, so a shell-only building keeps its sheet', () => {
  assert.equal(buildingIndexes(entries, 'Building 1').unitCount, 2)
  const shellOnly = [{ index: 0, kind: 'building', meshName: 'B3_shell', building: { building: 'Building 3' } }]
  assert.equal(buildingIndexes(shellOnly, 'Building 3').unitCount, 0)
})

test('a selected unit that is drawn in the model is what the plan highlights', () => {
  assert.deepEqual(planSelection(entries, 'Building 1', '102'), [2])
})

test('with no unit selected, or one the model does not draw, the plan frames the whole building', () => {
  assert.deepEqual(planSelection(entries, 'Building 1', null), [0, 1, 2])
  assert.deepEqual(planSelection(entries, 'Building 1', '199'), [0, 1, 2])
})

test('unit labels match regardless of case and spacing', () => {
  assert.deepEqual(planSelection(entries, 'Building 1', ' 101 '), [1])
})

test('a tap on a unit of this building gives that unit', () => {
  assert.equal(unitLabelAt(entries, 'Building 1', 1), '101')
})

test("a tap on the building's shell, the road or another building gives nothing", () => {
  assert.equal(unitLabelAt(entries, 'Building 1', 0), null)
  assert.equal(unitLabelAt(entries, 'Building 1', 4), null)
  assert.equal(unitLabelAt(entries, 'Building 1', 3), null)
})
