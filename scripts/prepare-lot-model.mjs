// Turns a Rio Ranch lot export into a light, flat-coloured site model for the
// land pages' 3D view.
//
// Written for the two files the client sent on 10 Dec 2026, `1 acre lots
// oip.glb` (ImageToStl converter) and `COmmercial  lots oip.glb` (three.js
// GLTFExporter). Both are the whole Rio Ranch plan out of one SketchUp model,
// and both need the same clean-up (see docs/03-planning/
// prime-developers_plan_rio-ranch-3d-site-models_2026-12-10.md, section 2):
//
//   • a stray object about 9.7 km west of the site, which made auto-framing
//     show the site as a speck: every triangle outside the site is dropped;
//   • a second grey copy of the whole site, hairline lot lines and road
//     markings, which flicker: only the materials listed in LAYERS are kept;
//   • photo textures (44–85% of the bytes): each kept material becomes one
//     flat colour, merged into one mesh per layer (`scenery-grass`, …);
//   • lots modelled as 5–15 m plateaus: each lot becomes a low tile,
//     TILE_HEIGHT tall, built from its own top face;
//   • the site sitting ~10 km from the origin: it is recentred, ground at y = 0.
//
// Lots are one mesh each, named `lot-<n>`. <n> is the number on the key maps in
// docs/04-design (…rio-ranch-1-acre-lots-key-map_2026-12-10.png and the
// commercial one), found and numbered the same way: a lot is a white shape
// whose top is bigger than MIN_AREA and higher than MIN_HEIGHT, numbered south
// of Ronald Reagan Blvd first, then north, each west to east. Lot letters are
// not in the file; once the plat maps numbers to letters, the meshes can be
// tagged without re-exporting.
//
//   node scripts/prepare-lot-model.mjs <input.glb> <output.glb> acre|commercial [--report out.json]
//
// Then Draco-compress: node scripts/compress-site-model.mjs <output.glb> <final.glb>
import { readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const [input, output, kind] = args.filter((a) => !a.startsWith('--'))
const reportAt = args.includes('--report') ? args[args.indexOf('--report') + 1] : null
if (!input || !output || !['acre', 'commercial'].includes(kind)) {
  console.error('Usage: node scripts/prepare-lot-model.mjs <input.glb> <output.glb> acre|commercial [--report out.json]')
  process.exit(1)
}

const SITE_X = [9000, 12000] // the site, in the source file's metres; the stray object sits near x = 750
const HIGHWAY_Z = -420 // Ronald Reagan Blvd, in the same frame
const MIN_AREA = kind === 'acre' ? 800 : 1500 // m² of top face
const MIN_HEIGHT = kind === 'acre' ? 3 : 10 // m
const TILE_HEIGHT = 0.35

// Source material → layer. Anything else (lines, markings, the grey copy) is dropped.
const LAYERS = {
  'Grass 01': 'grass',
  '[Grass Dark Green]1': 'grass',
  '[Vegetation_Grass1]1': 'grass',
  '[Groundcover Sand Smooth]': 'sand',
  'Gravel 02': 'gravel',
  '[Carpet Plush Charcoal]': 'paving',
  '[Asphalt_New]2': 'road',
  '[Blacktop Old 01]': 'road',
  '[Water_Deep]': 'water',
}
// Draw order bottom-up: each layer sits a little above the last so nothing flickers.
const LAYER_STYLE = {
  ground: { y: 0, color: '#e4e6dc' },
  sand: { y: 0.02, color: '#e6dcc0' },
  gravel: { y: 0.04, color: '#d2cdc2' },
  grass: { y: 0.06, color: '#b9d29f' },
  paving: { y: 0.08, color: '#8a8e96' },
  road: { y: 0.1, color: '#5f636b' },
  water: { y: 0.12, color: '#8fc1e3' },
}
const LOT_COLOR = kind === 'acre' ? '#f6c47c' : '#7fb6d6'

// ── Read ─────────────────────────────────────────────────────────────────
const file = readFileSync(input)
if (file.readUInt32LE(0) !== 0x46546c67) throw new Error(`${input} is not a .glb file`)
const jsonLength = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength).toString('utf8'))
const bin = file.subarray(20 + jsonLength + 8)
const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength)
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }

function readAccessor(index) {
  const a = gltf.accessors[index]
  const v = gltf.bufferViews[a.bufferView]
  const Type = ARRAYS[a.componentType]
  const width = WIDTH[a.type]
  const size = Type.BYTES_PER_ELEMENT
  const stride = v.byteStride || size * width
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  const out = new Type(a.count * width)
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < width; c++) {
      const o = base + k * stride + c * size
      out[k * width + c] =
        Type === Float32Array ? view.getFloat32(o, true) : size === 4 ? view.getUint32(o, true) : size === 2 ? view.getUint16(o, true) : view.getUint8(o)
    }
  return out
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const multiply = (a, b) => {
  const out = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return out
}
const world = []
const stack = gltf.scenes[gltf.scene ?? 0].nodes.map((i) => [i, IDENTITY])
while (stack.length) {
  const [i, parent] = stack.pop()
  if (gltf.nodes[i].rotation || gltf.nodes[i].translation || gltf.nodes[i].scale) throw new Error(`Node ${i} uses TRS; only matrices are handled`)
  world[i] = multiply(parent, gltf.nodes[i].matrix ?? IDENTITY)
  for (const c of gltf.nodes[i].children ?? []) stack.push([c, world[i]])
}

// ── Collect ──────────────────────────────────────────────────────────────
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const facing = (t) => {
  const n = cross(sub(t[1], t[0]), sub(t[2], t[0]))
  const area = Math.hypot(...n) / 2
  return { area, up: area > 0 && Math.abs(n[1]) / (2 * area) > 0.9, height: (t[0][1] + t[1][1] + t[2][1]) / 3 }
}
const onSite = (t) => {
  const x = (t[0][0] + t[1][0] + t[2][0]) / 3
  return x > SITE_X[0] && x < SITE_X[1]
}

const layerTris = Object.fromEntries(Object.keys(LAYER_STYLE).map((k) => [k, []]))
const lots = []
let dropped = 0

gltf.nodes.forEach((node, i) => {
  if (node.mesh === undefined) return
  const m = world[i]
  for (const primitive of gltf.meshes[node.mesh].primitives) {
    if ((primitive.mode ?? 4) !== 4) continue
    const material = gltf.materials[primitive.material]?.name ?? ''
    const P = readAccessor(primitive.attributes.POSITION)
    const index = primitive.indices !== undefined ? readAccessor(primitive.indices) : null
    const at = (k) => [
      m[0] * P[k * 3] + m[4] * P[k * 3 + 1] + m[8] * P[k * 3 + 2] + m[12],
      m[1] * P[k * 3] + m[5] * P[k * 3 + 1] + m[9] * P[k * 3 + 2] + m[13],
      m[2] * P[k * 3] + m[6] * P[k * 3 + 1] + m[10] * P[k * 3 + 2] + m[14],
    ]
    const count = index ? index.length : P.length / 3
    const tris = []
    for (let t = 0; t < count; t += 3) {
      const ids = index ? [index[t], index[t + 1], index[t + 2]] : [t, t + 1, t + 2]
      const tri = [at(ids[0]), at(ids[1]), at(ids[2])]
      tri.ids = ids
      if (onSite(tri)) tris.push(tri)
      else dropped++
    }
    if (!tris.length) continue

    if (material === '[0128_White]') {
      // A lot: one node per shape in the acre file; in the commercial file every
      // block of one material is one mesh, so split it by shared vertices.
      const pieces = []
      if (kind === 'acre') pieces.push(tris)
      else {
        const parent = new Map()
        const find = (x) => {
          while (parent.get(x) !== x) x = parent.get(x)
          return x
        }
        for (const t of tris) {
          for (const v of t.ids) if (!parent.has(v)) parent.set(v, v)
          const root = find(t.ids[0])
          parent.set(find(t.ids[1]), root)
          parent.set(find(t.ids[2]), root)
        }
        const groups = new Map()
        for (const t of tris) {
          const r = find(t.ids[0])
          if (!groups.has(r)) groups.set(r, [])
          groups.get(r).push(t)
        }
        pieces.push(...groups.values())
      }
      for (const piece of pieces) {
        let area = 0, height = 0, cx = 0, cz = 0
        const tops = []
        for (const t of piece) {
          const f = facing(t)
          if (!f.up) continue
          area += f.area
          height += f.area * f.height
          cx += (f.area * (t[0][0] + t[1][0] + t[2][0])) / 3
          cz += (f.area * (t[0][2] + t[1][2] + t[2][2])) / 3
          tops.push(t)
        }
        if (area > MIN_AREA && height / area > MIN_HEIGHT) lots.push({ node: i, area, height: height / area, cx: cx / area, cz: cz / area, tops })
      }
      continue
    }
    const layer = LAYERS[material]
    if (!layer) {
      dropped += tris.length
      continue
    }
    for (const t of tris) if (facing(t).up) layerTris[layer].push(t)
  }
})

// Same order as the key maps: south of the highway first, each side west → east.
lots.sort((a, b) => (a.cz < HIGHWAY_Z) - (b.cz < HIGHWAY_Z) || a.cx - b.cx)
lots.forEach((lot, k) => (lot.n = k + 1))

// ── Recentre ─────────────────────────────────────────────────────────────
let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
for (const t of [...Object.values(layerTris).flat(), ...lots.flatMap((l) => l.tops)])
  for (const p of t) {
    x0 = Math.min(x0, p[0])
    x1 = Math.max(x1, p[0])
    z0 = Math.min(z0, p[2])
    z1 = Math.max(z1, p[2])
  }
const offset = [-(x0 + x1) / 2, -(z0 + z1) / 2]
const margin = 25
layerTris.ground.push(
  [[x0 - margin, 0, z0 - margin], [x1 + margin, 0, z1 + margin], [x1 + margin, 0, z0 - margin]],
  [[x0 - margin, 0, z0 - margin], [x0 - margin, 0, z1 + margin], [x1 + margin, 0, z1 + margin]],
)

// ── Build ────────────────────────────────────────────────────────────────
/** Flat triangles at height y, wound to face up. */
function flat(tris, y) {
  const positions = [], normals = [], indices = []
  for (const t of tris) {
    const pts = t.map((p) => [p[0] + offset[0], y, p[2] + offset[1]])
    if (cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))[1] < 0) pts.reverse()
    const base = positions.length / 3
    for (const p of pts) positions.push(...p), normals.push(0, 1, 0)
    indices.push(base, base + 1, base + 2)
  }
  return { positions, normals, indices }
}

/** A lot's top face as a tile: the top at TILE_HEIGHT, walls down its outline. */
function tile(tops) {
  const geometry = flat(tops, TILE_HEIGHT)
  const key = (p) => `${p[0].toFixed(3)},${p[2].toFixed(3)}`
  const edges = new Map()
  for (const t of tops)
    for (let e = 0; e < 3; e++) {
      const a = t[e], b = t[(e + 1) % 3]
      const k = [key(a), key(b)].sort().join('|')
      const seen = edges.get(k)
      if (seen) seen.count++
      else edges.set(k, { a, b, count: 1 })
    }
  for (const { a, b, count } of edges.values()) {
    if (count !== 1) continue
    const A = [a[0] + offset[0], a[2] + offset[1]], B = [b[0] + offset[0], b[2] + offset[1]]
    const n = [B[1] - A[1], 0, -(B[0] - A[0])]
    const len = Math.hypot(n[0], n[2]) || 1
    const base = geometry.positions.length / 3
    geometry.positions.push(A[0], 0, A[1], B[0], 0, B[1], B[0], TILE_HEIGHT, B[1], A[0], TILE_HEIGHT, A[1])
    for (let k = 0; k < 4; k++) geometry.normals.push(n[0] / len, 0, n[2] / len)
    geometry.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }
  return geometry
}

const hex = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2).concat(1)
const out = {
  asset: { version: '2.0', generator: `prepare-lot-model.mjs from ${input.split('/').pop()}` },
  scene: 0,
  scenes: [{ name: 'site', nodes: [0] }],
  nodes: [{ name: 'site', children: [] }],
  meshes: [],
  materials: [],
  accessors: [],
  bufferViews: [],
  buffers: [],
}
const chunks = []
let byteLength = 0
function pushView(typed, target) {
  const pad = (4 - (byteLength % 4)) % 4
  if (pad) chunks.push(Buffer.alloc(pad)), (byteLength += pad)
  out.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: typed.byteLength, target })
  chunks.push(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength))
  byteLength += typed.byteLength
  return out.bufferViews.length - 1
}
const materialIndex = new Map()
function material(name, color) {
  if (!materialIndex.has(name))
    materialIndex.set(
      name,
      out.materials.push({ name, pbrMetallicRoughness: { baseColorFactor: hex(color), metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true }) - 1,
    )
  return materialIndex.get(name)
}
function addMesh(name, { positions, normals, indices }, materialName, color) {
  if (!indices.length) return
  const p = new Float32Array(positions)
  const min = [0, 1, 2].map((a) => Math.min(...p.filter((_, k) => k % 3 === a)))
  const max = [0, 1, 2].map((a) => Math.max(...p.filter((_, k) => k % 3 === a)))
  const pa = out.accessors.push({ bufferView: pushView(p, 34962), componentType: 5126, count: p.length / 3, type: 'VEC3', min, max }) - 1
  const n = new Float32Array(normals)
  const na = out.accessors.push({ bufferView: pushView(n, 34962), componentType: 5126, count: n.length / 3, type: 'VEC3' }) - 1
  const wide = p.length / 3 > 65535
  const i = wide ? new Uint32Array(indices) : new Uint16Array(indices)
  const ia = out.accessors.push({ bufferView: pushView(i, 34963), componentType: wide ? 5125 : 5123, count: i.length, type: 'SCALAR' }) - 1
  const mesh = out.meshes.push({ name, primitives: [{ attributes: { POSITION: pa, NORMAL: na }, indices: ia, material: material(materialName, color) }] }) - 1
  out.nodes[0].children.push(out.nodes.push({ name, mesh }) - 1)
}

for (const [layer, { y, color }] of Object.entries(LAYER_STYLE)) addMesh(layer === 'ground' ? 'site-ground' : `scenery-${layer}`, flat(layerTris[layer], y), layer, color)
for (const lot of lots) addMesh(`lot-${lot.n}`, tile(lot.tops), 'lot', LOT_COLOR)

const binChunk = Buffer.concat(chunks)
const binPadded = Buffer.concat([binChunk, Buffer.alloc((4 - (binChunk.length % 4)) % 4)])
out.buffers.push({ byteLength: binPadded.length })
let json = Buffer.from(JSON.stringify(out), 'utf8')
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)])
const header = Buffer.alloc(12)
header.writeUInt32LE(0x46546c67, 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(12 + 8 + json.length + 8 + binPadded.length, 8)
const jsonHeader = Buffer.alloc(8)
jsonHeader.writeUInt32LE(json.length, 0)
jsonHeader.writeUInt32LE(0x4e4f534a, 4)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(binPadded.length, 0)
binHeader.writeUInt32LE(0x004e4942, 4)
writeFileSync(output, Buffer.concat([header, jsonHeader, json, binHeader, binPadded]))

// ── Report ───────────────────────────────────────────────────────────────
const report = lots.map((l) => ({
  mesh: `lot-${l.n}`,
  acres: +(l.area / 4046.86).toFixed(2),
  side: l.cz < HIGHWAY_Z ? 'north' : 'south',
  centre: [+(l.cx + offset[0]).toFixed(1), +(l.cz + offset[1]).toFixed(1)],
}))
if (reportAt) writeFileSync(reportAt, JSON.stringify({ kind, offset, size: [x1 - x0, z1 - z0], lots: report }, null, 2))
console.log(
  `${input} (${(file.length / 1e6).toFixed(2)} MB) -> ${output} (${(binPadded.length / 1e6).toFixed(2)} MB of geometry, ${out.meshes.length} meshes)`,
)
console.log(`  lots: ${lots.length} (south ${report.filter((l) => l.side === 'south').length}, north ${report.filter((l) => l.side === 'north').length})`)
console.log(`  layers: ${Object.entries(layerTris).map(([k, v]) => `${k} ${v.length}`).join(', ')}; dropped ${dropped} triangles`)
console.log(`  site ${(x1 - x0).toFixed(0)} x ${(z1 - z0).toFixed(0)} m, moved by [${offset.map((v) => v.toFixed(1)).join(', ')}]`)
