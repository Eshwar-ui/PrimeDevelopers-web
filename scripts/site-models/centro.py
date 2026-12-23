"""Centro Plaza, Leander: ten buildings.

Usage: python3 centro.py <live.glb> <out-dir>

<live.glb> is the model already on the website, uncompressed: the client's original
file was not kept. Unit outlines come from it; the lanes follow OpenStreetMap, which
has the site mapped, turned 19.8 degrees to match the model.
"""
import sys

from shapely.ops import unary_union

from kit import *

src, out = sys.argv[1:3]
raw = read_glb(src)
shape = lambda i: footprint(raw[f'empty_{i}'])
HEIGHT = 5.0  # the file has every wall at 3 m, which disappears at site scale


def label(ids, labels):
    ids, labels = ids.split(), labels.split()
    assert len(ids) == len(labels), (len(ids), len(labels))
    return dict(zip(ids, labels))


# The numbering follows the client's own aerial (weekly sheet, Dec 2026) and plans:
# Building 1 is at the north end of the front row and 4 at the south; 5 is behind 1,
# and 10 is behind 9. The website had the front row upside down and 5 and 10 swapped.
COLUMN = {
    1: label('18 16 14 15 19 17', '101 102 103 104 105 106'),
    2: label('25 23 21 22 26 24', '201+202 201+202 203+204 203+204 205 206'),
    3: label('39 37 35 36 40 38', '301+302+303 301+302+303 301+302+303 304+305+306 304+305+306 304+305+306'),
    4: label('32 30 28 29 33 31', '401 402 403 404 405 406'),
}
odd = lambda b, names: {k: v for k, v in zip(names.split(), (f'{b}{n:02d}' for n in range(1, 20, 2)))}
even = lambda b, names: {k: v for k, v in zip(names.split(), (f'{b}{n:02d}' for n in range(2, 21, 2)))}
# Offices, back to back: evens on the north side, odds on the south, 1 and 2 at the west end.
OFFICE = {
    6: (even(6, '72 59 66 60 55 56 67 69 61 57'), odd(6, '63 65 62 64 68 73 70 58 71 74')),
    7: (even(7, '92 79 86 80 75 76 87 89 81 77'), odd(7, '83 85 82 84 88 93 90 78 91 94')),
    8: (even(8, '112 99 106 100 95 96 107 109 101 97'), odd(8, '103 105 102 104 108 113 110 98 111 114')),
}
SINGLE = {
    9: label('119 117 116 121 120 118 115 122', '901 902 903 904 905 906 907 908'),
    5: label('50 48 42 53 44 43 52 47 46', '501 502 503 504 505 506 507 508 509'),
}
# Building 10 is one shape in the file. Its party walls are at the door columns.
WALLS = [188.4, 195.9, 202.3, 209.5, 219.2, 226.3, 232.9, 240.2]


def together(building, unit):
    if building == 7:
        n = int(unit) - 700
        return '701 to 706' if n <= 6 else '707 to 714' if n <= 14 else '715 to 720'
    return {'606': '606+608', '608': '606+608', '812': '812+814', '814': '812+814'}.get(unit, unit)


s = Site()
placed = {}
for b, units in COLUMN.items():
    placed[b] = pack({i: shape(i) for i in units}, 'z')
    for i, p in placed[b].items():
        s.unit(b, units[i], p, 0, HEIGHT, part=f'-{i}' if list(units.values()).count(units[i]) > 1 else '')
for b, rows in OFFICE.items():
    north, south = (pack({i: shape(i) for i in r}, 'x', anchor='min') for r in rows)
    both = pack({'n': unary_union(list(north.values())), 's': unary_union(list(south.values()))}, 'z')
    placed[b] = {}
    for units, r, k in ((rows[0], north, 'n'), (rows[1], south, 's')):
        dz = both[k].bounds[1] - bounds(r)[1]
        for i, p in r.items():
            placed[b][i] = p = affinity.translate(p, 0, dz)
            name = together(b, units[i])
            s.unit(b, name, p, 0, HEIGHT, part=f'-{units[i]}' if name != units[i] else '')
for b, units in SINGLE.items():
    # 901 and 902 interlock, so they move as one.
    placed[b] = pack({i: shape(i) for i in units}, 'x', anchor='min')
    for i, p in placed[b].items():
        s.unit(b, '501 to 509' if b == 5 else units[i], p, 0, HEIGHT, part=f'-{units[i]}' if b == 5 else '')
whole = shape('123')
placed[10] = {}
for n, (x0, x1) in enumerate(zip([0, *WALLS], [*WALLS, 999]), 1001):
    placed[10][n] = p = whole.intersection(rect(x0 + 0.12, -99, x1 - 0.12, 99))
    s.unit(10, str(n), p, 0, HEIGHT)

# ── Ronald Reagan Blvd: two carriageways, leaning a little to the west going north ──
NORTH, SOUTH = -282, 78
west = Polygon([(-47.2, NORTH), (-34.4, NORTH), (-27, -60), (-27.5, SOUTH), (-41.2, SOUTH), (-40.4, -60)])
east = Polygon([(-20, NORTH), (-5.2, NORTH), (-3.2, -60), (-2.4, SOUTH), (-14, SOUTH), (-13, -60)])
s.road(west, 'Ronald Reagan Blvd')
s.road(east, 'Ronald Reagan Blvd')
s.road(rect(-30, 43, -12, 57), 'Ronald Reagan Blvd')
for a, b, c in ((-42.9, -36, -36.8), (-38.6, -31.5, -32.2), (-15.1, -9.7, -10), (-10.2, -6.5, -6.3)):
    s.dashes([(a, NORTH), (b, -60), (c, 40)], dash=3.5, gap=7, width=0.35)
s.road(path([(-3, 50), (40, 50), (84, 52), (130, 53), (200, 48)], 11, 2), 'Caballo Ranch Blvd')
s.dashes([(6, 50), (40, 50), (84, 52), (130, 53), (200, 48)], colour='line', width=0.35, smooth=2)

# ── lanes ──
drives = [
    path([(-7, -248), (29, -248), (29.5, -232), (36, -224), (36, -212)], 8, 2),
    rect(32, -236, 40, -8), rect(78, -236, 86, 6), rect(191, -205, 199, -31),
    rect(36, -236, 82, -228.4), rect(36, -179.8, 82, -172), rect(-6, -121.5, 82, -113), rect(36, -67, 82, -59.2), rect(36, -14.8, 82, -7),
    rect(82, -204, 199, -196), rect(82, -148.2, 199, -140.2), rect(82, -92.9, 199, -85.7), rect(82, -39, 252, -31),
    path([(82, -4), (82, 14), (85.5, 30), (86, 50)], 8, 2),
    path([(195, -89.3), (208, -76), (220, -70), (240, -40), (244, -35)], 6.5, 1),
]
both = unary_union(drives)
s.road(fillet(both, 2.8).union(both))
for a, b in (
    ((36, -218), (36, -12)), ((82, -228), (82, 0)), ((195, -194), (195, -44)), ((44, -175.9), (76, -175.9)), ((0, -117.2), (76, -117.2)), ((44, -63.1), (76, -63.1)),
    ((90, -200), (188, -200)), ((90, -144.2), (188, -144.2)), ((90, -89.3), (188, -89.3)), ((90, -35), (246, -35)),
):
    s.dashes([a, b], dash=2.4, gap=4, width=0.3)

# ── parking ──
for z0, z1 in ((-224, -184), (-166, -127), (-109, -70), (-57, -19)):
    s.stalls(26.6, z0, 32, z1)
    s.stalls(40, z0, 45.4, z1)
    s.stalls(72.6, z0, 78, z1)
for x0, x1, z0, z1 in (
    (96, 166, -209.2, -204), (96, 184, -196, -190.8), (96, 184, -155.4, -148.2), (96, 184, -140.2, -133.2), (96, 184, -97.8, -92.9), (96, 184, -85.7, -81), (96, 184, -44.6, -39),
    (96, 172, -31, -25.4), (181, 248, -31, -25.6),
):
    z0, z1 = (z1 - 5.4, z1) if z1 in (-148.2,) else (z0, z0 + 5.4) if z0 == -140.2 else (z0, z1)
    s.stalls(x0, z0, x1, z1)
for z0, z1 in ((-186, -160), (-129, -102), (-77, -50)):
    s.stalls(199, z0, 204.4, z1)

# ── pavements, the pond and the trail beside it ──
for shapes in placed.values():
    s.walk(unary_union(list(shapes.values())).buffer(1.5).buffer(-1.5).buffer(1.9, join_style='mitre'))
s.walk(path([(229, -214), (234, -188), (236, -160), (252, -128), (266, -108), (279, -84), (283, -56), (282, -26), (292, -12), (308, -11), (324, -22)], 2.6, 2))
s.walk(path([(205, -131.6), (240, -131.6), (254, -120), (252, -98), (249, -78), (264, -50), (258, -30)], 2.4, 2))
s.basin(rounded(rect(214, -128, 246, -84), 5))

land = Polygon([(-56, NORTH), (12, NORTH), (12, -262), (60, -262), (80, -252), (200, -250), (246, -240), (268, -150), (304, -62), (324, -56), (344, 4), (300, 14), (214, 20), (196, 34), (194, SOUTH), (-52, SOUTH)])
s.build(rounded(fillet(land, 12), 5))
hit = s.asphalt.intersection(s.standing).area
assert hit < 0.5, hit
s.write(f'{out}/centro-plaza.glb')
