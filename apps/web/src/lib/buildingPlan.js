import { buildingKey } from './propertyInfo.js'

/**
 * One building's share of a site model's viewer entries, for drawing that
 * building alone (BuildingPlan2D).
 *
 * `indexes` — every entry index of the building (its shell and its units),
 * each once: what the camera frames and what counts as selected.
 * `meshes` — the mesh names to keep visible: the building's own plus the road,
 * so the plan keeps its street edge for orientation. Null when the building
 * has no geometry, which tells the caller to keep its static sheet.
 * `unitCount` — how many distinct units the model draws for it. Zero means
 * the model has only the building's shell (Centro Plaza's Buildings 1, 3, 4
 * and 7): the live plan would be one grey block, so the caller keeps the
 * sheet, which at least shows what is sold.
 *
 * Labels are compared with buildingKey(), the same rule the info page uses to
 * match its buildings to the property's, so "Building 01" finds "Building 1"
 * and Building 1 never picks up Building 10.
 */
export function buildingIndexes(entries = [], label = '') {
  const key = buildingKey(label)
  const indexes = []
  const meshes = new Set()
  const units = new Set()
  for (const e of entries) {
    if (e.building && buildingKey(e.building.building) === key) {
      if (!indexes.includes(e.index)) indexes.push(e.index)
      meshes.add(e.meshName)
      if (e.kind === 'unit') units.add(e.index)
    }
  }
  if (indexes.length === 0) return { indexes, meshes: null, unitCount: 0 }
  for (const e of entries) if (e.kind === 'road') meshes.add(e.meshName)
  return { indexes, meshes, unitCount: units.size }
}

const sameUnit = (a, b) =>
  String(a ?? '')
    .trim()
    .toLowerCase() ===
  String(b ?? '')
    .trim()
    .toLowerCase()

const isUnitOf = (entry, key) => entry.kind === 'unit' && entry.unit && entry.building && buildingKey(entry.building.building) === key

/**
 * What the plan highlights and frames: the selected unit where the model draws
 * it, otherwise the whole building — a unit can exist in the data without a
 * shape (Centro Plaza's Buildings 3, 4 and 7 are drawn as shells only), and the
 * plan should then show where the building is rather than nothing.
 */
export function planSelection(entries = [], buildingLabel = '', unitLabel = null) {
  const key = buildingKey(buildingLabel)
  if (unitLabel != null) {
    const hit = entries.find((e) => isUnitOf(e, key) && sameUnit(e.unit.label, unitLabel))
    if (hit) return [hit.index]
  }
  return buildingIndexes(entries, buildingLabel).indexes
}

/**
 * The unit a tap on the plan means, or null. Only this building's units
 * count: its shell, the road and any other building's shapes are context, and
 * a tap on them should not open a panel for something the visitor is not
 * looking at.
 */
export function unitLabelAt(entries = [], buildingLabel = '', index) {
  const key = buildingKey(buildingLabel)
  const hit = entries.find((e) => e.index === index && isUnitOf(e, key))
  return hit ? hit.unit.label : null
}
