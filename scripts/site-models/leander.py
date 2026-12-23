"""Prime Offices & Warehouses, Leander: one site, five buildings.

Usage: python3 leander.py <grouped.glb> <out-dir>

<grouped.glb> is the client's export after scripts/prepare-site-model.mjs. The units
are closed up and put where the site plan in the client's floor-plan PDF has them;
drives, parking and pavements are measured off the same plan. Ronald Reagan Blvd is
on the right. Building 5 is 1.3 times too big in the client's file, so its size
comes from the plan.
"""
import sys

from shapely.ops import unary_union

from kit import *

src, out = sys.argv[1:3]
raw = {k[4:]: footprint(v) for k, v in read_glb(src).items() if k.startswith('blk-')}

# The site plan's pixels to metres: the plan is the model turned a quarter turn.
X = lambda py: 0.146 * (py - 569)
Z = lambda px: 0.146 * (723 - px)


def line(ids, first, step):
    return {i: str(first + n * step) for n, i in enumerate(ids.split())}


ROWS = {
    1: (line('144 150 168 162 156 174 180 186 192 198', 0, 1), line('252 228 210 246 234 264 216 258 240 222', 10, 1), (-75, -42.8)),
    2: (line('474 414 582 390 426 480 408 450 438 420', 290, -10), line('396 456 564 468 462 402 570 432 444 576', 295, -10), (2.3, -42.8)),
    3: (line('366 378 348 330 312 336 372 360 342 324', 305, 10), line('384 300 276 270 288 354 282 318 306 294', 300, 10), (-75, 12.1)),
    4: (line('558 540 516 504 528 492 534 546 510 486', 405, 10), line('552 606 612 624 594 522 618 498 588 600', 400, 10), (2.3, 12.1)),
}
# Let as one: the retail ends of Building 4, and LEGO in Building 3.
TOGETHER = {'375': '375+385', '385': '375+385', '480': '480+490', '490': '480+490', '485': '485+495', '495': '485+495'}

s = Site()
standing = {}
for b, (top, bottom, (x, z)) in ROWS.items():
    placed = {}
    for ids, edge in ((top, z), (bottom, z + 15.35)):
        for k, p in pack({i: raw[i] for i in ids}, 'x', gap=0.14, anchor='min', at=x).items():
            placed[ids[k]] = affinity.translate(p, 0, edge - p.bounds[1])
    standing[b] = unary_union(list(placed.values()))
    if b == 1:  # one tenant, drawn as one block on the site plan
        s.unit(1, '101+112', standing[b].buffer(0.3, join_style='mitre').buffer(-0.3, join_style='mitre'))
        continue
    for unit, p in placed.items():
        s.unit(b, TOGETHER.get(unit, unit), p, part=f'-{unit}' if unit in TOGETHER else '')
standing[5] = rect(45.4, 67.3, 74.9, 88.8)
s.unit(5, '510', standing[5])

# ── Ronald Reagan Blvd ──
s.road(rect(119, -90, 130.5, 110), 'Ronald Reagan Blvd')
s.road(rect(146, -90, 157.5, 110), 'Ronald Reagan Blvd')
for x in (122.8, 126.7, 149.8, 153.7):
    s.dashes([(x, -90), (x, 110)], dash=3.5, gap=7, width=0.35)

# ── drives ──
drives = unary_union([
    rect(-84, 51, 87, 58.8), rect(-84, -3.9, 87, 3.9), rect(-84, -58.8, 87, -51), rect(-88.9, -58.8, -80.9, 58.8), rect(83, -58.8, 91.1, 95), rect(90, -16.8, 120, -7.6),
])
mouth = fillet(unary_union([rect(90, -16.8, 120, -7.6), rect(119, -60, 130.5, 60)]), 8).difference(rect(119, -90, 140, 110))
s.road(fillet(drives, 6).union(mouth))
for z in (54.9, 0, -54.9):
    s.dashes([(-76, z), (79, z)], dash=2.4, gap=4, width=0.3)
s.dashes([(87.05, -48), (87.05, 92)], dash=2.4, gap=4, width=0.3)
s.dashes([(-84.9, -48), (-84.9, 48)], dash=2.4, gap=4, width=0.3)
s.dashes([(94, -12.2), (117, -12.2)], dash=2.4, gap=4, width=0.3, colour='line')

# ── parking, between the planted islands on the plan ──
for px, spans in {
    (283, 320): ((187, 338), (384, 535), (580, 770), (787, 863), (880, 1080)),
    (374, 410): ((79, 551), (606, 905), (923, 1079)),
    (660, 696): ((79, 378), (396, 533), (606, 905), (923, 1079)),
    (750, 786): ((79, 214), (232, 551), (606, 743), (760, 1079)),
    (1036, 1072): ((79, 551), (587, 1079)),
    (1126, 1163): ((123, 217), (235, 330), (347, 442), (460, 555), (572, 667), (684, 779), (796, 891), (908, 1002), (1020, 1170)),
}.items():
    for a, b in spans:
        s.stalls(X(a), Z(px[0]), X(b), Z(px[1]), pitch=2.7)
for a, b in ((118, 250), (434, 528), (546, 645), (810, 885), (921, 1017)):
    s.stalls(77.7, Z(a), 83, Z(b), pitch=2.7)
for a, b in ((209, 417), (920, 1015), (1033, 1127)):
    s.stalls(91.1, Z(a), 96.5, Z(b), pitch=2.7)

# ── pavements and the detention pond ──
for a, b in ((410, 660), (786, 1036)):
    s.walk(rect(X(46), Z(a), 77.6, Z(b)))
s.walk(rect(43.6, 64.4, 77.6, 90.4))
s.walk(unary_union([rect(101.6, -7, 104.7, 110), rect(101.6, -90, 104.7, -17.4)]))
rim = Polygon([(X(42), 65.8), (X(845), 65.8), (X(870), 69.6), (X(870), 90.2), (X(42), 90.2)])
path_ = LineString([(X(45), 83.5), (X(735), 83.5), (X(760), 82), (X(858), 67.4)]).buffer(0.9, cap_style='flat').union(rect(X(620), 65.8, X(633), 83.5))
s.walk(path_.union(rim.difference(rim.buffer(-0.8, join_style='mitre'))))
s.basin(rim)

s.build(rounded(rect(-96, -74, 166, 97), 6))
hit = s.asphalt.intersection(s.standing).area
assert hit < 0.5, hit
s.write(f'{out}/pow-leander.glb')
