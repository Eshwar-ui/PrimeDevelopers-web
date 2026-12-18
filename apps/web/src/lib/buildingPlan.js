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
