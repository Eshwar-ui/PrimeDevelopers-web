"""Shared pieces for the site-model builders in this folder.

A builder reads the client's own 3D file, keeps the footprint and height of each
unit, and writes a clean model around it: ground, roads with kerbs and lane
markings, parking bays, pavements and water. It also writes the tag list
(`siteModel` fields) so every unit shape is bound to its unit.

Coordinates: x right, z down the page (the plan as seen from above), y up, metres.

Mesh names are a contract with apps/web/src/lib/siteLayers.js:
  B<building>-<unit>      a unit (or a building with no unit split)
  lot-<letter and number> a plot of land
  road-<Name>             a named road, tappable
  scenery-<layer>         ground, road, paving, walk, kerb, marking, line, water, basin, park, context
"""
import json
import math
import struct

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import unary_union

# Heights in metres. The ground stands above the road, and the kerb above both,
# so a road reads as a road from any angle and no two faces share a height.
ROAD_Y = 0.5
GROUND_Y = 0.7
WALK_Y = 0.8
KERB_Y = 0.95
MARK_Y = 0.64
WATER_Y = 0.3
BASIN_Y = 0.25
PARK_Y = 0.85
PAD_Y = 0.9
KERB_W = 0.35

COLOURS = {
    'ground': '#b9d29f', 'road': '#565c63', 'paving': '#8a9197', 'walk': '#d9d6cf', 'kerb': '#eceae4',
    'marking': '#f7f7f5', 'line': '#fca42e', 'water': '#8fc1e3', 'basin': '#9dbb80', 'park': '#9ccb86', 'context': '#c3c8cc', 'unit': '#9aa3aa', 'lot': '#f6c47c',
}

# ── reading ────────────────────────────────────────────────────────────────

_CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_W = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def read_glb(path):
    """{node name: triangles (n, 3, 3) in world space}. Uncompressed files only."""
    raw = open(path, 'rb').read()
    size = struct.unpack('<I', raw[12:16])[0]
    gltf = json.loads(raw[20:20 + size])
    data = raw[20 + size + 8:]

    def accessor(i):
        a = gltf['accessors'][i]
        view = gltf['bufferViews'][a['bufferView']]
        dtype = np.dtype(_CT[a['componentType']])
        width = _W[a['type']]
        offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        stride = view.get('byteStride') or dtype.itemsize * width
        rows = np.frombuffer(data, np.uint8, count=stride * (a['count'] - 1) + dtype.itemsize * width, offset=offset)
        out = np.lib.stride_tricks.as_strided(rows, (a['count'], dtype.itemsize * width), (stride, 1)).copy()
        return out.view(dtype).reshape(a['count'], width)

    def local(node):
        if 'matrix' in node:
            return np.array(node['matrix'], float).reshape(4, 4).T
        m = np.eye(4)
        if 'rotation' in node:
            x, y, z, w = node['rotation']
            m[:3, :3] = [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        if 'scale' in node:
            m[:3, :3] = m[:3, :3] * np.array(node['scale'])
        if 'translation' in node:
            m[:3, 3] = node['translation']
        return m

    out = {}
    stack = [(r, np.eye(4)) for r in gltf['scenes'][gltf.get('scene', 0)]['nodes']]
    while stack:
        i, parent = stack.pop()
        node = gltf['nodes'][i]
        world = parent @ local(node)
        stack += [(c, world) for c in node.get('children', [])]
        if 'mesh' not in node:
            continue
        for prim in gltf['meshes'][node['mesh']]['primitives']:
            if prim.get('mode', 4) != 4:
                continue
            v = accessor(prim['attributes']['POSITION']).astype(float) @ world[:3, :3].T + world[:3, 3]
            ix = accessor(prim['indices']).ravel().astype(int) if 'indices' in prim else np.arange(len(v))
            out.setdefault(node.get('name', str(i)), []).append(v[ix].reshape(-1, 3, 3))
    return {k: np.concatenate(v) for k, v in out.items()}


def footprint(tris):
    """The outline of a shape seen from above. Walls project to nothing."""
    plan = tris[:, :, [0, 2]]
    a, b = plan[:, 1] - plan[:, 0], plan[:, 2] - plan[:, 0]
    area = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2
    merged = unary_union([Polygon(t).buffer(0) for t in plan[area > 1e-4]]).buffer(0.03, join_style='mitre').buffer(-0.03, join_style='mitre')
    if isinstance(merged, MultiPolygon):
        merged = max(merged.geoms, key=lambda g: g.area)
    return Polygon(merged.exterior).simplify(0.06)


# ── plan helpers ───────────────────────────────────────────────────────────

def rect(x0, z0, x1, z1):
    return box(min(x0, x1), min(z0, z1), max(x0, x1), max(z0, z1))


def path(points, width, smooth=0):
    """A road along a centre line."""
    return LineString(curve(points, smooth)).buffer(width / 2, cap_style='flat', join_style='round', quad_segs=12)


def curve(points, rounds=2):
    """Corner cutting (Chaikin): a coarse line becomes a smooth bend. Ends stay put."""
    pts = [np.array(p, float) for p in points]
    for _ in range(rounds):
        out = [pts[0]]
        for p, q in zip(pts, pts[1:]):
            out += [p * 0.75 + q * 0.25, p * 0.25 + q * 0.75]
        pts = out + [pts[-1]]
    return [tuple(p) for p in pts]


def fillet(shape, radius):
    """Round the inside corners where two roads meet, like a kerb return."""
    return shape.buffer(radius, quad_segs=10).buffer(-radius, quad_segs=10)


def rounded(shape, radius):
    """Round the outside corners."""
    return shape.buffer(-radius, quad_segs=10).buffer(radius, quad_segs=10)


def pack(shapes, axis, gap=0.25, anchor='centre', at=None):
    """Close the gaps the modeller left between units in one row.

    `shapes` is {key: polygon}. Only empty strips are squeezed, so every unit
    keeps its own size. `anchor` says which end stays where it was: 'min', 'max' or
    'centre'; `at` puts that end somewhere else.
    """
    i = 0 if axis == 'x' else 1
    spans = sorted((p.bounds[i], p.bounds[i + 2]) for p in shapes.values())
    blocks = []
    for lo, hi in spans:
        if blocks and lo <= blocks[-1][1] + 0.02:
            blocks[-1][1] = max(blocks[-1][1], hi)
        else:
            blocks.append([lo, hi])
    offsets, shift = [], 0.0
    for n, (lo, hi) in enumerate(blocks):
        if n:
            shift += max(lo - blocks[n - 1][1] - gap, 0)
        offsets.append((lo, hi, -shift))
    lo, hi = blocks[0][0], blocks[-1][1]
    base = {'min': 0.0, 'max': shift, 'centre': shift / 2}[anchor]
    if at is not None:
        base = at - {'min': lo, 'max': hi - shift, 'centre': (lo + hi - shift) / 2}[anchor]
    out = {}
    for key, p in shapes.items():
        start = p.bounds[i]
        move = next(o for a, b, o in offsets if a - 0.03 <= start <= b) + base
        out[key] = affinity.translate(p, move, 0) if axis == 'x' else affinity.translate(p, 0, move)
    return out


def bounds(shapes):
    return unary_union(list(shapes.values() if isinstance(shapes, dict) else shapes)).bounds


# ── the scene ──────────────────────────────────────────────────────────────

class Site:
    def __init__(self, transform=None, lift=1, kerb=KERB_W):
        # A mile-wide site seen whole needs its kerbs and roads exaggerated, or
        # every layer is within a depth-buffer step of the next and flickers.
        self.lift, self.kerb = lift, kerb
        # Plan coordinates to model coordinates, for a site drawn square but
        # standing at an angle.
        self.place = transform or (lambda g: g)
        self.shapes = []  # (name, polygon, y0, y1, colour, tag)
        self.roads = {}  # name -> [polygons]; None is the unnamed drives
        self.bays = []
        self.walks = []
        self.waters = []
        self.basins = []
        self.parks = []
        self.marks = []
        self.bay_marks = []
        self.lines = []
        self.context = []

    # what stands on the site
    def unit(self, building, unit, polygon, y0=0.0, y1=7.3, part=''):
        """`unit` None tags the shape to the building alone."""
        number = str(building)
        label = f'B{number}-{unit}' if unit else f'B{number}-shell'
        name = ''.join(c if c.isalnum() or c in '-+' else '_' for c in label).replace('+', '_') + part
        self.shapes.append((name, self.place(polygon), y0, y1, 'unit', (f'Building {number}', unit)))

    def lot(self, label, polygon, y1=1.5):
        self.shapes.append((f'lot-{label}', self.place(polygon), 0, y1, 'lot', (None, label)))

    def park(self, polygon):
        """Shared open space."""
        self.parks.append(self.place(polygon))

    def neighbour(self, polygon, y1=7.3):
        """A building or lot of the other phase: there to look at, not to tap."""
        self.context.append((self.place(polygon), y1))

    # what lies on the ground
    def road(self, polygon, name=None):
        self.roads.setdefault(name, []).append(self.place(polygon))

    def walk(self, polygon):
        self.walks.append(self.place(polygon))

    def water(self, polygon):
        self.waters.append(self.place(polygon))

    def basin(self, polygon):
        """A detention pond: dry most of the year, so a grass hollow, not water."""
        self.basins.append(self.place(polygon))

    def paving(self, polygon):
        self.bays.append(self.place(polygon))

    def stalls(self, x0, z0, x1, z1, pitch=2.75, along=None):
        """A row of parking bays, with a painted line between each."""
        r = rect(x0, z0, x1, z1)
        x0, z0, x1, z1 = r.bounds
        along = along or ('x' if x1 - x0 > z1 - z0 else 'z')
        self.paving(r)
        length = x1 - x0 if along == 'x' else z1 - z0
        count = max(1, round(length / pitch))
        for n in range(count + 1):
            t = n * length / count
            half = 0.14
            if along == 'x':
                t = min(max(t, half), length - half)
                self.bay_marks.append(self.place(rect(x0 + t - half, z0, x0 + t + half, z1)))
            else:
                t = min(max(t, half), length - half)
                self.bay_marks.append(self.place(rect(x0, z0 + t - half, x1, z0 + t + half)))

    def mark(self, polygon):
        self.marks.append(self.place(polygon))

    def dashes(self, points, dash=3.0, gap=4.5, width=0.32, colour='marking', smooth=0):
        line = LineString(curve(points, smooth))
        d = gap / 2
        target = self.marks if colour == 'marking' else self.lines
        while d < line.length - dash / 2:
            piece = shapely.ops.substring(line, d, min(d + dash, line.length))
            target.append(self.place(piece.buffer(width / 2, cap_style='flat')))
            d += dash + gap

    def solid(self, points, width=0.32, colour='marking', smooth=0, offset=0.0):
        line = LineString(curve(points, smooth))
        if offset:
            line = line.parallel_offset(abs(offset), 'left' if offset > 0 else 'right')
        (self.marks if colour == 'marking' else self.lines).append(self.place(line.buffer(width / 2, cap_style='flat')))

    # writing
    def build(self, outline, ground=True):
        """`outline`: the edge of the model. Everything on the ground is cut to it."""
        outline = self.place(outline)
        KERB_W = self.kerb
        meshes = []
        named = {}
        taken = Polygon()
        # Named roads win where they overlap a drive, so the junction belongs to one shape.
        for name in sorted((n for n in self.roads if n), key=str):
            shape = unary_union(self.roads[name]).intersection(outline).difference(taken)
            taken = taken.union(shape)
            named[name] = shape
        drives = unary_union(self.roads.get(None, [])).intersection(outline).difference(taken)
        asphalt = unary_union([taken, drives])
        standing = unary_union([s[1] for s in self.shapes] + [c[0] for c in self.context])
        bays = unary_union(self.bays).intersection(outline).difference(asphalt)
        paved = unary_union([asphalt, bays])
        water = unary_union(self.waters).intersection(outline).difference(paved)
        walks = unary_union(self.walks).intersection(outline).difference(paved.buffer(KERB_W)).difference(water)
        basin = unary_union(self.basins).intersection(outline).difference(unary_union([paved.buffer(1), walks, water]))
        kerb = paved.buffer(KERB_W, quad_segs=6).difference(paved).intersection(outline)
        kerb = unary_union([kerb, water.buffer(KERB_W).difference(water).difference(paved)]) if not water.is_empty else kerb
        park = unary_union(self.parks).intersection(outline).difference(unary_union([paved.buffer(KERB_W), walks, water, standing]))
        land = outline.difference(unary_union([paved.buffer(KERB_W - 0.01), walks, basin, water.buffer(KERB_W - 0.01)]))

        if ground:
            meshes.append(('scenery-ground', extrude(land, 0, GROUND_Y), 'ground'))
        for name, shape in named.items():
            meshes.append((f'road-{name.replace(" ", "_")}', extrude(shape, 0, ROAD_Y), 'road'))
        for layer, shape, top in (
            ('road', drives, ROAD_Y), ('paving', bays, ROAD_Y), ('walk', walks, WALK_Y), ('kerb', kerb, KERB_Y), ('water', water, WATER_Y), ('basin', basin, BASIN_Y), ('park', park, PARK_Y),
        ):
            if not shape.is_empty:
                meshes.append((f'scenery-{layer}', extrude(shape, 0, top), layer))
        lanes = unary_union(self.marks).intersection(asphalt.buffer(-0.05)) if self.marks else Polygon()
        spaces = unary_union(self.bay_marks).intersection(bays.buffer(-0.05)) if self.bay_marks else Polygon()
        centre = unary_union(self.lines).intersection(asphalt.buffer(-0.05)) if self.lines else Polygon()
        for layer, paint in (('marking', unary_union([lanes, spaces])), ('line', centre)):
            if not paint.is_empty:
                meshes.append((f'scenery-{layer}', flat(paint, MARK_Y), layer))
        if self.context:
            meshes.append(('scenery-context', np.concatenate([extrude(p, 0, h) for p, h in self.context]), 'context'))
        for name, poly, y0, y1, colour, _ in self.shapes:
            meshes.append((name, extrude(poly, y0, y1), colour))
        self.meshes = [(name, tris * [1, self.lift, 1], colour) for name, tris, colour in meshes]
        self.named = list(named)
        self.standing = standing
        self.asphalt = asphalt
        return self

    def tags(self):
        units, buildings = {}, {}
        for name, *_, (building, unit) in self.shapes:
            if building:
                buildings[name] = building
            if unit:
                units[name] = {'buildingLabel': building or '', 'unitLabel': unit}
        roads = {f'road-{n.replace(" ", "_")}': n for n in self.named}
        return {
            'meshNames': [m[0] for m in self.meshes],
            'triangles': int(sum(len(m[1]) for m in self.meshes)),
            'unitBindings': units,
            'buildingBindings': buildings,
            'roads': [{'name': n, 'trafficNote': ''} for n in self.named],
            'roadBindings': roads,
        }

    def write(self, out):
        names = [m[0] for m in self.meshes]
        twice = {n for n in names if names.count(n) > 1}
        if twice:
            raise SystemExit(f'mesh names used twice: {sorted(twice)}')
        write_glb(out, self.meshes)
        with open(out.replace('.glb', '.tags.json'), 'w') as f:
            json.dump(self.tags(), f, indent=1)
        t = self.tags()
        print(f"{out.split('/')[-1]}: {len(names)} meshes, {t['triangles']} triangles, {len(t['unitBindings'])} unit shapes, roads {self.named}")


# ── geometry ───────────────────────────────────────────────────────────────

def _polygons(shape):
    parts = shapely.get_parts(shape) if hasattr(shape, 'geoms') else [shape]
    out = []
    for p in parts:
        if p.geom_type == 'Polygon' and p.area > 0.02:
            q = shapely.make_valid(p.simplify(0.03))
            out += [r for r in (shapely.get_parts(q) if hasattr(q, 'geoms') else [q]) if r.geom_type == 'Polygon' and r.area > 0.02]
    return out


def flat(shape, y):
    """Upward-facing triangles."""
    out = []
    for poly in _polygons(shape):
        for t in shapely.get_parts(shapely.constrained_delaunay_triangles(poly)):
            (ax, az), (bx, bz), (cx, cz) = list(t.exterior.coords)[:3]
            turn = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
            if abs(turn) < 1e-6:
                continue
            tri = [(ax, y, az), (bx, y, bz), (cx, y, cz)]
            out.append(tri if turn < 0 else [tri[0], tri[2], tri[1]])
    return np.array(out, float).reshape(-1, 3, 3)


def extrude(shape, y0, y1):
    """A solid without its underside, which nothing ever sees."""
    parts = [flat(shape, y1)]
    walls = []
    for poly in _polygons(shape):
        poly = shapely.geometry.polygon.orient(poly, 1.0)
        for ring in [poly.exterior, *poly.interiors]:
            pts = list(ring.coords)
            for (ax, az), (bx, bz) in zip(pts, pts[1:]):
                a0, b0, a1, b1 = (ax, y0, az), (bx, y0, bz), (ax, y1, az), (bx, y1, bz)
                walls += [[a0, a1, b0], [b0, a1, b1]]
    if walls:
        parts.append(np.array(walls, float))
    return np.concatenate(parts)


def _linear(hex_colour):
    c = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [round(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4, 5) for v in c] + [1]


def write_glb(path_out, meshes, colours=COLOURS):
    used = sorted({m[2] for m in meshes})
    materials = [
        {'name': k, 'pbrMetallicRoughness': {'baseColorFactor': _linear(colours[k]), 'metallicFactor': 0, 'roughnessFactor': 0.95}} for k in used
    ]
    blob, views, accessors, gmeshes, nodes = b'', [], [], [], []
    for name, tris, colour in meshes:
        v = np.round(tris.reshape(-1, 3), 3)
        unique, index = np.unique(v, axis=0, return_inverse=True)
        index = index.ravel()
        pos = unique.astype('<f4')
        idx = index.astype('<u4')
        for data, target in ((pos, 34962), (idx, 34963)):
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': data.nbytes, 'target': target})
            blob += data.tobytes()
        accessors += [
            {'bufferView': len(views) - 2, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()},
            {'bufferView': len(views) - 1, 'componentType': 5125, 'count': len(idx), 'type': 'SCALAR'},
        ]
        gmeshes.append({'name': name, 'primitives': [{'attributes': {'POSITION': len(accessors) - 2}, 'indices': len(accessors) - 1, 'material': used.index(colour)}]})
        nodes.append({'name': name, 'mesh': len(gmeshes) - 1})
    gltf = {
        'asset': {'version': '2.0', 'generator': 'prime site-models'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}],
        'nodes': nodes, 'meshes': gmeshes, 'materials': materials, 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    blob += b'\0' * (-len(blob) % 4)
    with open(path_out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)))
        f.write(struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + blob)
