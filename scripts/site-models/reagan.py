"""Reagan Crossing, Phases I and II: one model, two tag lists.

Usage: python3 reagan.py <grouped.glb> <out-dir>

<grouped.glb> is the client's export after scripts/prepare-site-model.mjs. The
client's file has the units spread apart along each building, the second floors of
Buildings 11 and 12 lying on the ground, and thin drawing lines for roads. Units are
closed up, floors stacked, and the roads laid from the site plans in the client's
floor-plan PDFs (Phase I and Phase II, page 2 of each). Ronald Reagan Blvd is at the
top, as on those plans.
"""
import sys

from shapely.geometry import Point
from shapely.ops import unary_union

from kit import *

src, out = sys.argv[1:3]
raw = {k[4:]: v for k, v in read_glb(src).items() if k.startswith(('blk-', 'slab-'))}
raw = {k.replace('-', ''): footprint(v) for k, v in raw.items()}
pick = lambda ids: {i: raw[i] for i in ids.split()}


def label(ids, labels):
    ids, labels = ids.split(), labels.split()
    assert len(ids) == len(labels), (len(ids), len(labels))
    return dict(zip(ids, labels))


# Shape -> unit, read off the official floor plans. The plans of Buildings 3, 4 and 5
# are turned a quarter clockwise on the site plan (their riser rooms show which way).
ROWS = {
    1: label('8647 8653 8659 8665 8671 8677 8683 8689', '100 102 104+106 104+106 108+110+112+114 108+110+112+114 108+110+112+114 108+110+112+114'),
    2: label('8698 8706 8712 8736 8718 8724 8730 8742', '200+202 200+202 204+214 206 208 210 212 204+214'),
    3: label('8801 8813 8823 8831 8841 8847 8853 8859 8865', '300 302 303 305 306 307 308 309 310'),
    4: label('8881 8873 8889 8895 8901 8907 8913 8919 8925 8935 8945', '402 401 403 404 405 406 407 408 412 410 409'),
    5: label(
        '9061 9055 9043 9031 9019 9007 8989 8977 8971 8953 9069 9049 9037 9025 9013 9001 8995 8983 8961',
        '501 503 505 507 509 511 513 515 517 519 500 502 504 506 508 510 512 514 516',
    ),
    6: {'9077': '601'},
    7: label('8775 8783 8793', '701 700 702'),
    8: label('8749 8757 8767', '801 800 802'),
    9: {'8618': '901', '8624': '902'},
    10: label('8601 8611', '1001 1002'),
    11: label('9155 9098 9116 9185 9110 9136 9161 9089', '1108 1107 1106 1105 1104 1103 1102 1101'),
    12: label('9122 9104 9130 9167 9173 9142 9179 9148', '1208 1207 1206 1205 1204 1203 1202 1201'),
}
UPPER = {
    11: label('8631 8632 8633 8634 8635 8636 8637 8638', '1116 1115 1114 1113 1112 1111 1110 1109'),
    12: label('8639 8640 8641 8642 8643 8644 8645 8646', '1216 1215 1214 1213 1212 1211 1210 1209'),
}

G = {}  # (building, floor) -> {shape: polygon}
row = lambda b: {i: raw[i] for i in ROWS[b]}
G[1] = pack(row(1), 'x', anchor='max')
G[2] = pack(row(2), 'x', anchor='min')
G[3] = pack(row(3), 'z', anchor='max')
G[6] = row(6)

# Building 4 is two columns at each end and full-width bays between.
top, mid, low, big = pick('8881 8873'), pick('8889 8895 8901 8907 8913 8919'), pick('8925 8935'), pick('8945')
ends = pack({**{'8881': top['8881']}, **mid, '8925': low['8925'].union(low['8935'])}, 'z', anchor='max')
shift = lambda a, b: b.bounds[1] - a.bounds[1]
G[4] = {k: ends[k] for k in ['8881', *mid]}
G[4]['8873'] = affinity.translate(top['8873'], 0, ends['8881'].bounds[3] - top['8873'].bounds[3])
for k in ('8925', '8935', '8945'):
    p = {**low, **big}[k]
    G[4][k] = affinity.translate(p, 0, ends['8925'].bounds[1] - low['8925'].union(low['8935']).bounds[1])

left, right = '9061 9055 9043 9031 9019 9007 8989 8977 8971 8953', '9069 9049 9037 9025 9013 9001 8995 8983 8961'
G[5] = {**pack(pick(left), 'z', anchor='max'), **pack(pick(right), 'z', anchor='max')}


def close_columns(shapes, left, right, gap=0.25):
    """Bring two columns of one building together about their shared middle."""
    room = min(shapes[k].bounds[0] for k in right) - max(shapes[k].bounds[2] for k in left) - gap
    for keys, by in ((left, room / 2), (right, -room / 2)):
        for k in keys:
            shapes[k] = affinity.translate(shapes[k], by, 0)


close_columns(G[5], left.split(), right.split())
# In Building 4 the right-hand column is already in line with the full-width bays.
for l, r in ((['8881'], '8873'), (['8925', '8935'], '8945')):
    by = G[4][r].bounds[0] - max(G[4][k].bounds[2] for k in l) - 0.25
    for k in l:
        G[4][k] = affinity.translate(G[4][k], by, 0)
for b, a, c, d in ((7, '8775', '8783', '8793'), (8, '8749', '8757', '8767')):
    col = pack(pick(f'{a} {c}'), 'z', anchor='max')
    both = pack({'l': unary_union(list(col.values())), 'r': raw[d]}, 'x', anchor='centre')
    dx = both['l'].bounds[0] - unary_union(list(col.values())).bounds[0]
    G[b] = {k: affinity.translate(p, dx, 0) for k, p in col.items()}
    G[b][d] = both['r']
G[9] = pack(row(9), 'x', anchor='max')
G[10] = pack(row(10), 'x', anchor='min')
G[11] = pack(row(11), 'x', anchor='max', at=-196)
G[12] = pack(row(12), 'x', anchor='max', at=-115)
# The second floor stands on the first, set back behind the walkway along the front.
UP = {}
for b, end in ((11, 'max'), (12, 'max')):
    slabs = pack({i: raw[i] for i in UPPER[b]}, 'x', anchor=end)
    f, s = bounds(G[b]), bounds(slabs)
    sx = (f[2] - f[0]) / (s[2] - s[0])
    UP[b] = {}
    for k, p in slabs.items():
        p = affinity.translate(p, f[2] - s[2], f[3] - s[3])
        UP[b][k] = affinity.scale(p, sx, 1, origin=(f[2], 0))


def site(phase):
    s = Site()
    H = 7.3
    for b, shapes in G.items():
        mine = (b <= 8) == (phase == 1)
        for k, p in shapes.items():
            unit = ROWS[b][k]
            top = 3.75 if b in UP else H
            if not mine:
                s.neighbour(p, H if b not in UP else 3.75)
            elif unit == '902':  # let as two: 902A beside 901, 902B on the corner
                x0, z0, x1, z1 = p.bounds
                m = (x0 + x1) / 2
                s.unit(b, '902A', p.intersection(rect(x0, z0, m - 0.1, z1)), 0, H)
                s.unit(b, '902B', p.intersection(rect(m + 0.1, z0, x1, z1)), 0, H)
            else:
                same = [i for i in ROWS[b] if ROWS[b][i] == unit]
                # 412 is on the plans but not on the website, so its shape stays with the building.
                s.unit(b, None if unit == '412' else unit, p, 0, top, part=f'-{same.index(k) + 1}' if len(same) > 1 else '')
        for k, p in UP.get(b, {}).items():
            if mine:
                s.unit(b, UPPER[b][k], p, 3.95, H + 0.4)
            else:
                s.context.append((p, H + 0.4))

    # ── Ronald Reagan Blvd: two carriageways and a planted median ──
    L, R = -346, 318
    s.road(rect(L, -90, R, -78), 'Ronald Reagan Blvd')
    s.road(rect(L, -116, R, -104), 'Ronald Reagan Blvd')
    for x in (-322, 71.4):  # median openings at the junctions
        s.road(rect(x - 11, -105, x + 11, -89), 'Ronald Reagan Blvd')
    for z in (-86, -82, -112, -108):
        s.dashes([(L, z), (R, z)], dash=3.5, gap=8, width=0.4)
    # turning lanes into the site
    s.road(rounded(Polygon([(-196, -79), (-182, -72.6), (-104, -72.6), (-104, -79)]), 1), 'Ronald Reagan Blvd')
    s.road(rounded(Polygon([(-52, -79), (-34, -72.6), (66, -72.6), (66, -79)]), 1), 'Ronald Reagan Blvd')
    s.road(rounded(Polygon([(118, -79), (136, -73.4), (236, -73.4), (236, -79)]), 1), 'Ronald Reagan Blvd')

    # ── Republic Trails Blvd ──
    s.road(Polygon([(-336, -79), (-326, -79), (-326, 0), (-322.6, 19), (-322.6, 100), (-330.5, 100), (-330.5, 46), (-336, 5)]), 'Republic Trails Blvd')
    s.road(Polygon([(-318, -79), (-308.5, -79), (-308.5, 5), (-314, 47), (-314, 100), (-322.8, 100), (-322.8, 19), (-318, 0)]), 'Republic Trails Blvd')
    s.solid([(-322.7, 24), (-322.7, 100)], colour='line', width=0.4)
    s.dashes([(-313.4, -76), (-313.4, 4), (-318.4, 48), (-318.4, 98)], width=0.35)
    s.dashes([(-331, -76), (-331, 4), (-326.6, 48), (-326.6, 98)], width=0.35)

    # ── drives ──
    drives = [
        rect(-104, -80, -92.5, 90),  # shared, between the phases
        rect(65.7, -80, 77.1, -38), rect(63.5, -46, 74.6, 84.4),
        rect(235.7, -80, 247, -38), rect(226.2, -46, 235.7, 84.4),
        rect(-98, -45.4, 312, -36), rect(-98, 21.8, 70, 31.4), rect(-98, 74.6, 232, 84.4),
        rect(-80.8, -40, -71.4, 24), rect(-40.5, -40, -25.4, 24), rect(-8.6, -40, 0.6, 24), rect(35.5, -40, 48, 24),
        rect(161, -40, 170.9, 80),
        # Phase II
        rect(-250, -43.4, -98, -33), rect(-270, 20, -98, 30.6), rect(-300, 80, -98, 90.4),
        rect(-262, 6.2, -113, 11.4), rect(-209, -37, -199.7, 24), rect(-181, -37, -171.4, 24),
        path([(-240, -38.2), (-277, -38.2), (-278.5, 0), (-281, 34), (-290, 74), (-293, 88)], 9.6, 3), rect(-320, 80.5, -286, 90.4),
        rect(-118, 6.2, -98, 24), rect(-271, 6.2, -258, 24),
    ]
    s.road(fillet(unary_union(drives), 2.6).union(unary_union(drives)))
    for a, b in (
        ((-92, -40.7), (310, -40.7)), ((-92, 26.6), (62, 26.6)), ((-90, 79.5), (226, 79.5)), ((-98.2, -70), (-98.2, 84)),
        ((71.3, -72), (71.3, -46)), ((69, -34), (69, 74)), ((241.3, -72), (241.3, -46)), ((231, -34), (231, 74)), ((166, -34), (166, 74)),
        ((-270, -38.2), (-106, -38.2)), ((-266, 25.3), (-106, 25.3)), ((-284, 85.2), (-106, 85.2)),
    ):
        s.dashes([a, b], dash=2.4, gap=4, width=0.3)

    # ── parking bays ──
    for x0, x1 in ((-81.6, -44.4), (-4.6, 30.2), (32.3, 55.8), (86.9, 120.3), (120.7, 151), (154, 167.8), (188.2, 224.3), (258.4, 305.4)):
        s.stalls(x0, -52.4, x1, -45.4)
    for x0, x1 in ((-80, 30), (38.5, 55)):
        s.stalls(x0, 14.8, x1, 21.8)
    for x0, x1 in ((-81, -52), (18, 50)):
        s.stalls(x0, 31.4, x1, 37.8)
    for x0, x1 in ((-91.9, -58), (-55.2, -20.8), (-18.2, 16.3), (18.4, 52.8), (55.5, 60), (73.2, 89.6), (93, 126.8), (129.3, 156), (170.2, 200.5), (210.3, 224.2)):
        s.stalls(x0, 84.4, x1, 91.2)
    for x0, x1, z0, z1 in (
        (-87.8, -80.8, -28.4, 14.8), (-71.4, -64.8, -27, 7), (-25.4, -18.4, -28.4, 5.5), (-15.6, -8.6, -28.4, 5.5), (0.6, 5.2, -27, 7),
        (48, 55, -24, 12), (55.4, 62, -24, 12), (74.6, 80.4, -11, 62), (154.4, 161, -25, 62), (170.9, 177, -25, 62), (219.2, 226.2, -25, 62),
        (235.7, 242.6, -25, 44),
    ):
        s.stalls(x0, z0, x1, z1)
    for x0, x1 in ((86, 110), (125, 151), (182, 214), (250, 304)):
        s.stalls(x0, -36, x1, -29.6)
    for x0, x1 in ((85, 109), (121, 149), (181, 213)):
        s.stalls(x0, 68.2, x1, 74.6)
    # Phase II
    s.stalls(-185, -50, -113, -43.4)
    for x0, x1, z0, z1 in (
        (-291, -284.4, -22, 3), (-216, -209, -24, 5.5), (-199.7, -192.7, -24, 15.5), (-188.2, -181, -24, 15.5), (-171.4, -164.8, -24, 5.5),
        (-111, -104, -26, -2), (-111, -104, 40, 69),
    ):
        s.stalls(x0, z0, x1, z1)
    for x0, x1 in ((-263, -206), (-172.5, -115)):
        s.stalls(x0, 30.6, x1, 37.2)
    for x0, x1 in ((-257, -214), (-168, -119)):
        s.stalls(x0, 13.4, x1, 20)
    for x0, x1 in ((-266, -196), (-184, -116)):
        s.stalls(x0, 73.6, x1, 80)
    for x0, x1 in ((-284, -228), (-225, -172), (-168.5, -108)):
        s.stalls(x0, 90.4, x1, 97)

    # ── pavements around the buildings, the detention pond, the play area ──
    pads = [
        rect(80.6, -29, 154, 67.6), rect(177.2, -29, 219, 67.6), rect(-91, 38, 58, 73), rect(-266.5, 37.6, -111.2, 73),
        rect(242.8, -29, 281, 47), unary_union(list(G[7].values())).buffer(2.2, join_style='mitre'), unary_union(list(G[8].values())).buffer(2.2, join_style='mitre'),
        unary_union(list(G[9].values())).buffer(2.4, join_style='mitre'), unary_union(list(G[10].values())).buffer(2.4, join_style='mitre'),
        rect(-192.5, -33, -188.4, 20), rect(L, -71.6, -112, -69), rect(-86, -69, 60, -66.6), rect(82, -69, 230, -66.6), rect(252, -69, R, -66.6),
    ]
    for p in pads:
        s.walk(p)
    s.basin(rounded(rect(284, -24, 303, 46), 4))
    s.walk(rect(240, 50, 300, 88))
    return s.build(rounded(rect(L, -122, R, 102), 6))


site(1).write(f'{out}/reagan-crossing.glb')
site(2).write(f'{out}/reagan-crossing-phase-2.glb')
