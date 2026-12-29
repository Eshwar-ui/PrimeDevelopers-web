// Photographs set in rows: everything in a row is one height, and each is as
// wide as its own shape (width over height) asks, so none is cropped.

// The combined shape a row aims for. Two upright phone photographs side by side
// come to 1.33 and one wide photograph to 1.5, so either fills a row.
const FULL = 1.3

/** Split `tiles` ({ shape }) into rows, in order. A leftover upright one joins the row above. */
export function photoRows(tiles) {
  const rows = []
  let row = []
  let width = 0
  for (const tile of tiles) {
    row.push(tile)
    width += tile.shape
    if (width >= FULL) {
      rows.push(row)
      row = []
      width = 0
    }
  }
  if (row.length) {
    if (rows.length) rows[rows.length - 1].push(...row)
    else rows.push(row)
  }
  // More than two rows is taller than the screen beside it: the rest go
  // together in the second.
  return rows.length > 2 ? [rows[0], rows.slice(1).flat()] : rows
}
