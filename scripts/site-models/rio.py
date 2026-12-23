"""Rio Ranch, Liberty Hill: the 1 acre lots and the commercial lots.

Usage: python3 rio.py <acre.glb> <commercial.glb> <out-dir>

The two files the client sent draw one site, 25.4 m apart. Lot outlines come from
them, named by the letters on the client's lettered plan. The strips the modeller
left between lots are given back to the lots. Blocks G and H are not in either file:
they are traced from the client's commercial site plan, which fits the model to
within 4 m. Roads are redrawn on the file's centre lines.
"""
import sys

import shapely
from shapely.geometry import MultiPoint
from shapely.ops import unary_union

from kit import *

acre_src, commercial_src, out = sys.argv[1:4]
acre, commercial = read_glb(acre_src), read_glb(commercial_src)
A = lambda n: affinity.translate(footprint(acre[f'lot-{n}']), 0, 25.4)
C = lambda n: footprint(commercial[f'lot-{n}'])

ACRE = {
    'A': '1:A3 2:A4 3:A5 4:A6 5:A7 6:A8 9:A9 10:A10 8:A11 7:A12 11:A13',
    'B': '13:B1 14:B2 12:B3 15:B4 16:B5 18:B6 20:B7 22:B8 24:B9 26:B10 28:B11 30:B12',
    'C': '17:C1 19:C2 21:C3 23:C4 25:C5 27:C6 29:C7 31:C8',
    'D south': '41:D1 36:D2 34:D3 32:D4',
    'D north': '35:D6 38:D7 42:D8 37:D9 39:D10 40:D11 43:D12 44:D13 45:D14 50:D15 52:D16',
    'E': '46:E1 47:E2 48:E3 49:E4 53:E5 54:E6 57:E7 56:E8 55:E9',
}
SHOPS = {'C': '1:C9 3:C10 6:C11 5:C12 4:C13 2:C14', 'F': '9:F1', '10': '7:10'}
OPEN = A(33)  # the open space beside D4
VENUE = C(8)  # Infinity Rio Ranch, an event venue: a neighbour, not a lot for sale


def share_gaps(lots, reach=7.0, seam=1.6):
    """Give the strips between lots to whichever lot is nearer, leaving a thin seam."""
    whole = unary_union(list(lots.values()))
    block = whole.buffer(reach, join_style='mitre').buffer(-reach, join_style='mitre').union(whole)
    points, owner = [], []
    for name, p in lots.items():
        ring = p.exterior
        for d in np.arange(0, ring.length, 2.5):
            points.append(ring.interpolate(d))
            owner.append(name)
    cells = shapely.get_parts(shapely.voronoi_polygons(MultiPoint(points), extend_to=block.buffer(50)))
    tree = shapely.STRtree(cells)
    mine = {n: [] for n in lots}
    for point, name in zip(points, owner):
        mine[name] += [cells[i] for i in tree.query(point, predicate='intersects')[:1]]
    out = {}
    for name, p in lots.items():
        others = unary_union([q for n, q in lots.items() if n != name])
        got = unary_union([p, unary_union(mine[name]).intersection(block).difference(others)])
        got = got.buffer(1.2).buffer(-1.2).simplify(0.9).buffer(-seam / 2, join_style='mitre')
        out[name] = max(shapely.get_parts(got), key=lambda g: g.area)
    return out


pairs = lambda text: (x.split(':') for x in text.split())
acres = {}
for block in ACRE.values():
    acres.update(share_gaps({name: A(n) for n, name in pairs(block)}))
shops = {}
for block in SHOPS.values():
    shops.update(share_gaps({name: C(n) for n, name in pairs(block)}, reach=11, seam=3))


def plan(points):
    """Points on the commercial site plan (4x crop from 1220, 600) to metres."""
    px = [(1220 + x / 4, 600 + y / 4) for x, y in points]
    return [(1.5128 * x - 0.0038 * y - 1151.42, 0.0091 * x + 1.5212 * y - 1267.17) for x, y in px]


block_g = Polygon(plan([
    (205, 325), (268, 243), (430, 184), (470, 186), (568, 165), (558, 203), (500, 200), (345, 227), (306, 263), (330, 345), (365, 440), (400, 530), (403, 565), (395, 635),
    (370, 680), (215, 828), (215, 900), (235, 945), (262, 968), (375, 963), (430, 985), (475, 1020), (497, 1095), (495, 1115), (142, 1080), (125, 1040), (110, 980), (100, 900),
    (98, 800), (105, 700), (125, 583), (145, 520), (170, 450),
]))
block_h = Polygon(plan([(330, 1340), (462, 1348), (480, 1460), (502, 1600), (498, 1645), (503, 1695), (550, 1780), (545, 1830), (495, 1910), (388, 1908), (397, 1750), (398, 1655), (385, 1560), (355, 1440), (315, 1362)]))


def slice_block(block, cuts):
    """Cut a block across at the given plan lines, north to south."""
    parts = shapely.get_parts(shapely.ops.split(block, unary_union([LineString(plan(c)) for c in cuts])) if len(cuts) == 1 else shapely.polygonize([unary_union([block.exterior, *(LineString(plan(c)) for c in cuts)])]))
    return sorted(parts, key=lambda p: p.centroid.y)


# G2 and G3 are one red patch on the plan; the line between them splits it 1.27 : 1.09.
g = slice_block(block_g, [[(100, 446), (420, 481)], [(60, 576), (440, 605)], [(40, 748), (420, 760)], [(40, 984), (300, 966)]])
h = slice_block(block_h, [[(340, 1660), (560, 1640)]])
assert (len(g), len(h)) == (5, 2), (len(g), len(h))
for name, p in zip(('G5', 'G4', 'G3', 'G2', 'G1', 'H1', 'H2'), g + h):
    shops[name] = p.buffer(-1.5, join_style='mitre')

# ── roads ──
REAGAN = [(-905, 142), (-860, 134), (-820, 118), (-760, 97), (-700, 87), (-640, 83), (-580, 78), (-460, 60), (-340, 43), (-220, 35), (-100, 42), (20, 53), (140, 68), (260, 80), (380, 91), (500, 102), (620, 112), (740, 119), (870, 126), (925, 130)]
WIDTH, LANE = 13.5, 14.5
centre = LineString(curve(REAGAN, 2))
ROADS = {
    'West Rio Ranch Rd': ([(250, 82), (245, 170), (240, 233)], [(240, 233), (100, 227), (-37, 220)], [(-37, 220), (-40, 322)], [(-40, 322), (-100, 332), (-165, 337), (-260, 335), (-321, 330)], [(-321, 330), (-313, 285), (-303, 262), (-290, 237)]),
    'East Rio Ranch Rd': ([(256, 82), (264, -10), (272, -80), (281, -205)], [(281, -205), (415, -224), (445, -238), (472, -253)]),
    'Rio Ranch Cove': ([(120, -52), (150, -63), (200, -65), (268, -62)],),
    'Rio Park Dr': ([(472, -253), (522, -165), (534, -140), (536, -110), (527, 0), (516, 105)],),
    'County Road 258': ([(p[0], p[1]) for p in plan([(600, 107), (430, 160), (268, 219), (200, 300), (160, 375), (112, 560), (90, 680), (82, 850), (92, 960), (128, 1090), (180, 1210), (250, 1335), (300, 1440), (333, 1560), (346, 1700), (338, 1935)])],),
}
STUB = [(510, 104), (505, 180), (497, 267)]  # unnamed, south of Ronald Reagan Blvd
ENDS = {'West Rio Ranch Rd': [(240, 233), (-37, 220), (-40, 322), (-321, 330), (-290, 237)], 'East Rio Ranch Rd': [(281, -205)], 'Rio Ranch Cove': [(120, -52)], 'Rio Park Dr': [(472, -253)]}
TURN = 17
smooth = {name: 1 if name.startswith('West') else 2 for name in ROADS}

shape = {name: fillet(unary_union([path(p, 13, smooth[name]) for p in lines] + [Point(e).buffer(TURN) for e in ENDS.get(name, [])]), 5) for name, lines in ROADS.items()}
stub = fillet(unary_union([path(STUB, 13), Point(STUB[-1]).buffer(TURN)]), 5)
sides = [centre.parallel_offset(LANE, side) for side in ('left', 'right')]
reagan = unary_union([line.buffer(WIDTH / 2, cap_style='flat') for line in sides])
# Openings through the median where a side road crosses.
for x in (253, 513, 770):
    at = centre.interpolate(centre.project(Point(x, 100)))
    reagan = reagan.union(rect(at.x - 11, at.y - LANE, at.x + 11, at.y + LANE))
everything = unary_union([reagan, stub, *shape.values()])
median = centre.buffer(LANE, cap_style='flat').difference(reagan)
corners = fillet(everything, 9).difference(everything).difference(median)
clear = everything.union(corners).buffer(3.5)

OPEN_SPACE = [OPEN, *shapely.get_parts(unary_union([Polygon(t).buffer(0.05) for t in commercial['scenery-grass'][:, :, [0, 2]] if Polygon(t).area > 0.01]))]


def model(tappable, others, file):
    s = Site(lift=7, kerb=1.5)
    trim = lambda p: max(shapely.get_parts(p.difference(clear)), key=lambda q: q.area)
    for name in sorted(tappable, key=lambda n: (n[0], int(''.join(c for c in n[1:] if c.isdigit()) or 0))):
        s.lot(name, trim(tappable[name]))
    for p in others:
        s.neighbour(trim(p), PAD_Y)
    standing = unary_union([q[1] for q in s.shapes] + [q[0] for q in s.context])
    for p in OPEN_SPACE:
        s.park(p.difference(clear).difference(standing.buffer(1.5)).buffer(-7).buffer(7))
    s.road(reagan, 'Ronald Reagan Blvd')
    for name, p in shape.items():
        s.road(p, name)
    s.road(stub.union(corners))
    for line in sides:
        s.dashes(list(line.coords), dash=12, gap=20, width=1)
        for off in (5.6, -5.6):
            s.solid(list(line.coords), width=0.7, offset=off)
    away = unary_union([reagan.buffer(6), *(Point(e).buffer(TURN) for ends in ENDS.values() for e in ends), Point(STUB[-1]).buffer(TURN), Point(272, -62).buffer(10)])
    for lines, n in [(v, smooth[k]) for k, v in ROADS.items()] + [((STUB,), 0)]:
        for line in lines:
            rest = LineString(curve(line, n)).difference(away)
            for part in shapely.get_parts(rest):
                if part.length > 20:
                    s.dashes(list(part.coords), dash=8, gap=9, width=0.9, colour='line')
    land = unary_union([standing, everything, *OPEN_SPACE])
    outline = land.buffer(260).buffer(-215).simplify(1.5)
    outline = Polygon(max(shapely.get_parts(outline), key=lambda q: q.area).exterior).intersection(rect(-900, -500, 920, 500))
    s.build(outline)
    print({n: round(p.area / 4046.86, 2) for n, p in ((q[5][1], q[1]) for q in s.shapes)})
    s.write(f'{out}/{file}')
    clash = s.standing.intersection(s.asphalt).area
    assert clash < 1, clash
    return s


model(acres, [*shops.values(), VENUE], 'rio-ranch-1-acre-lots.glb')
model(shops, [*acres.values(), VENUE], 'rio-ranch-commercial-lots.glb')
