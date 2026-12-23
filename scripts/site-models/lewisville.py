"""Prime Offices & Warehouses, Lewisville: Phase I (Buildings 1-5) and II (6-7).

Usage: python3 lewisville.py <phase-1.glb> <phase-2.glb> <out-dir>

The inputs are the client's site file split by phase, uncompressed. Shapes keep
their own size; the gaps between them are closed, and the streets are laid from
OpenStreetMap, which lines up with the client's drawing to within a metre.
Everything is worked out square to the site and turned to its real angle at the end.

The drives and parking around Buildings 6 and 7 are indicative: the client's Phase II
plans show the buildings only.
"""
import sys

from shapely.ops import unary_union

from kit import *

one, two, out = sys.argv[1:4]
TURN = 29.12
square = lambda g: affinity.rotate(g, TURN, origin=(0, 0))
real = lambda g: affinity.rotate(g, -TURN, origin=(0, 0))
raw = {k: square(footprint(v)) for f in (one, two) for k, v in read_glb(f).items() if k[0] == 'B' and k[1].isdigit()}


def row(building, names, units=None):
    units = units or names
    return {u: raw[f'B{building}-{n}'] for n, u in zip(names.split(), units.split())}


def building(top, bottom, anchor='min'):
    """Two rows back to back, closed up along and across."""
    top, bottom = pack(top, 'x', anchor=anchor), pack(bottom, 'x', anchor=anchor)
    both = pack({'t': unary_union(list(top.values())), 'b': unary_union(list(bottom.values()))}, 'z')
    dt = both['t'].bounds[1] - bounds(top)[1]
    db = both['b'].bounds[1] - bounds(bottom)[1]
    return {**{k: affinity.translate(p, 0, dt) for k, p in top.items()}, **{k: affinity.translate(p, 0, db) for k, p in bottom.items()}}


# Building 3, even side: the file's first shape is 302 and 304 together (57 ft on the
# plan: 37 + 20), and every name after it is one unit out.
even3 = row(3, '302 304 306 308 310 312', '302 306 308 310 312 314')
pair = even3['302']
cut = pair.bounds[0] + 6.0
even3['304'] = pair.intersection(rect(pair.bounds[0], -99, cut - 0.12, 99))
even3['302'] = pair.intersection(rect(cut + 0.12, -99, 999, 99))

B = {
    1: building(row(1, '101 103 105 107 109 111'), row(1, '102 104 106 108 110 112 114 116 118')),
    2: building(row(2, '201 203 205 207 209 211 213 215'), row(2, '202 204 206 208 210 212 214 216')),
    3: building(row(3, '301 303 305 307 309'), even3),
    4: building(row(4, 'w1 w2 w3 w4 w5 w6 w7 w8', '401 403 405 407 409 411 413 415'), row(4, '402 404 e3 e4 e5 e6 e7 e8', '402 404 406 408 410 412 414 416')),
    # Building 5, odd side: the first shape is 501 with 503 (one tenant), then one unit out.
    5: building(row(5, '501 503 505 507 509 511 513 515', '501 505 507 509 511 513 515 517'), row(5, '502 504 506 508 510 512 514 516 518')),
    # Building 6: the plan has the highway at the top, so it reads the other way round here.
    6: building(row(6, '601 603 605 607 609 611', '611 609 607 605 603 601'), row(6, '602 604 606 608', '608 606 604 602')),
}
left = pack(row(7, '701 703 705 707 709 711'), 'z', anchor='min')
right = pack(row(7, '702 704 706 708 710 712'), 'z', anchor='min')
both = pack({'l': unary_union(list(left.values())), 'r': unary_union(list(right.values()))}, 'x')
B[7] = {
    **{k: affinity.translate(p, both['l'].bounds[0] - bounds(left)[0], 0) for k, p in left.items()},
    **{k: affinity.translate(p, both['r'].bounds[0] - bounds(right)[0], 0) for k, p in right.items()},
}
TOGETHER = {(5, '513'): '513+515', (5, '515'): '513+515'}

LEORA = [
    (108.3, 207), (108.7, 192), (109.4, 165.3), (111.2, 86.7), (103.9, 35.6), (101.9, 28.9), (87.8, -17.9), (60, -66.5), (53.9, -74.4), (22.8, -110.9),
    (2.4, -130.5), (-23.5, -149.4), (-42, -161.3), (-70, -178), (-92, -193),
]


def site(phase):
    s = Site(real)
    for b, shapes in B.items():
        for unit, p in shapes.items():
            if (b <= 5) == (phase == 1):
                s.unit(b, TOGETHER.get((b, unit), unit), p, part=f'-{unit}' if (b, unit) in TOGETHER else '')
            else:
                s.neighbour(p)

    leora = path(LEORA, 12, 2)
    s.road(leora, 'Leora Lane')
    s.dashes(LEORA, dash=3, gap=5, width=0.35, colour='line', smooth=2)
    highway = rect(-190, 199.5, 250, 214.5)
    s.road(fillet(highway.union(rect(102.3, 190, 114.5, 201)), 6).difference(leora.difference(highway)), 'State Hwy 121')
    for v in (203.3, 207, 210.7):
        s.dashes([(-190, v), (250, v)], dash=3.5, gap=7, width=0.35)

    ring = [(-62.6, -110), (-30, -113.5), (0, -115.5), (10, -98), (36, -61), (43.3, -45), (51.7, -31.8), (68.6, 4.8), (73.6, 22), (83, 85)]
    lanes = [
        path(ring, 8, 2), rect(-67, -113, -58.6, 200), path([(-34.5, -156), (-44, -141), (-62, -113), (-62.8, -96)], 8, 2),
        path([(33, -58), (45, -67), (55, -75)], 8, 1), rect(-62, -50.2, 44, -41.4), rect(-62, 15.8, 72, 24.4), rect(-62, 81, 108, 89.4),
        # Phase II, indicative
        rect(9.6, 85, 18.2, 178), rect(-62, 170.4, 92, 178.8), rect(84, 85, 92, 178.8),
    ]
    shape = unary_union(lanes)
    s.road(fillet(shape, 3).union(shape))
    for a, b in (((-52, -45.8), (36, -45.8)), ((-52, 20.1), (64, 20.1)), ((-52, 85.2), (98, 85.2)), ((-62.8, -92), (-62.8, 192)), ((13.9, 96), (13.9, 164)), ((-52, 174.6), (80, 174.6))):
        s.dashes([a, b], dash=2.4, gap=4, width=0.3)

    # Bays along the fronts of the buildings.
    for u0, u1, v0, v1 in (
        (-53, 18, -55.6, -50.2), (-52, 0, -41.4, -36), (7, 40, -41.4, -36), (-52, 0, 10.6, 15.8), (7, 48, 10.6, 15.8), (-52, 0, 24.4, 29.4), (7, 66, 24.4, 29.4),
        (-52, 0, 75.6, 81), (7, 70, 75.6, 81), (-50, 2, 89.4, 94.8), (-50, 2, 165, 170.4), (28, 74, 178.8, 184.2), (-50, 8, 178.8, 184.2),
    ):
        s.stalls(u0, v0, u1, v1)
    for u0, u1, v0, v1 in ((18.2, 23.6, 96, 162), (78.6, 84, 96, 162), (92, 97.4, 96, 170)):
        s.stalls(u0, v0, u1, v1)
    for b, shapes in B.items():
        s.walk(unary_union(list(shapes.values())).buffer(0.6).buffer(-0.6).buffer(2, join_style='mitre'))
    walk = LineString(curve(LEORA, 2)).parallel_offset(10.5, 'right')
    s.walk(walk.buffer(1, cap_style='flat').difference(rect(-200, 188, 250, 260)))

    land = Polygon([(-80, -130), (-80, -178), (-20, -160), (70, -70), (118, 30), (124, 90), (122, 222), (-80, 222)])
    edge = unary_union([land, leora.buffer(9)]).intersection(rect(-80, -186, 128, 222))
    # Checks: nothing drives through a building.
    s.build(rounded(fillet(edge, 20), 5))
    hit = s.asphalt.intersection(s.standing).area
    if hit > 0.5:
        print(f'warning: {hit:.1f} sq m of road under buildings')
    return s


site(1).write(f'{out}/pow-lewisville.glb')
site(2).write(f'{out}/pow-lewisville-phase-ii.glb')
