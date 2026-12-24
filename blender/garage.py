# Builds the underground garage and lights it with a path tracer. Run: Blender -b -P blender/garage.py -- models [--size 2048] [--spp 96] [--nolight]
# garage.glb    the hall in one mesh (material name = surface, uv = place in the light maps) plus 'tubes' and 'glow', the things that shine
# garage_l.png  light from the ceiling tubes, one channel per circuit: R over the car, G the spans beside it, B the far ends. garage_a.png  light that never goes off, in colour: dusk down
#               the ramp, the lift lobby, the neon. Both hold sqrt(light / 4) for a white surface. garage_f.png  the floor: R water, G dirt and rubber, B paint; it covers x -8..8 and repeats every 22.2 m
# Blender axes: x across, y along (the car faces +y), z up.
import bpy, bmesh, sys, math, random, os
import numpy as np
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]; OUT = os.path.abspath(A[0]); opt = lambda k, d: type(d)(A[A.index(k) + 1]) if k in A else d
SIZE, SPP = opt('--size', 2048), opt('--spp', 96)
random.seed(4); bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
W, H, Y0, Y1, SPAN, BEAM = 8, 2.95, -14.8, 22.2, 7.4, 2.53  # half width, slab, ends, beam spacing, underside of the beams
ROWS, LAMP = (-6.4, -2.6, 2.6, 6.4), 2.775                    # lamp rows and height of the tubes: src/garage.js draws their reflections from these
MATS = dict(slab=(.40, .39, .37), conc=(.44, .43, .41), wall=(.60, .59, .56), low=(.17, .18, .19), orange=(.88, .20, .035), white=(.78, .77, .74), black=(.03, .03, .032), galv=(.46, .47, .48), red=(.46, .025, .018), pvc=(.23, .24, .25),
            rubber=(.022, .022, .023), steel=(.30, .31, .33), floor=(.20, .195, .185), lobby=(.80, .74, .64), wood=(.30, .19, .10), blue=(.05, .11, .22), card=(.36, .25, .15))
hall, names = bmesh.new(), list(MATS)
def face(vs, m, bm=hall): f = bm.faces.new([bm.verts.new(v) for v in vs]); f.material_index = names.index(m); return f
def box(m, x0, x1, y0, y1, z0, z1, skip='', bm=hall):  # skip: hidden sides, any of x X y Y z Z
    p = lambda i: (x1 if i & 1 else x0, y1 if i & 2 else y0, z1 if i & 4 else z0)
    for s, q in (('x', (0, 4, 6, 2)), ('X', (1, 3, 7, 5)), ('y', (0, 1, 5, 4)), ('Y', (2, 6, 7, 3)), ('z', (0, 2, 3, 1)), ('Z', (4, 5, 7, 6))):
        if s not in skip: face([p(i) for i in q], m, bm)
def at(m, x, y, z, a, b, c, **k): box(m, x - a / 2, x + a / 2, y - b / 2, y + b / 2, z, z + c, **k)
def pipe(m, pts, r, n=10, bm=hall, cap=False):
    pts = [Vector(p) for p in pts]; rows = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); u = t.orthogonal().normalized() if not rows else (u - t * u.dot(t)).normalized(); v = t.cross(u)
        rows.append([p + (u * math.cos(a) + v * math.sin(a)) * r for a in [k / n * math.tau for k in range(n)]])
    for a, b in zip(rows, rows[1:]):
        for k in range(n): f = face([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]], m, bm); f.smooth = True
    if cap: face(rows[0][::-1], m, bm); face(rows[-1], m, bm)
def ring(m, c, r, prof, n=28, axis='z'):  # lathe: (radius, height) pairs
    for i in range(n):
        a, b = i / n * math.tau, (i + 1) / n * math.tau; P = lambda t, q: Vector((c[0] + q[0] * math.cos(t), c[1] + q[0] * math.sin(t), c[2] + q[1])) if axis == 'z' else Vector((c[0] + q[1], c[1] + q[0] * math.cos(t), c[2] + q[0] * math.sin(t)))
        for p, q in zip(prof, prof[1:]): f = face([P(a, p), P(b, p), P(b, q), P(a, q)], m); f.smooth = True
def words(s, m, size, loc, rot, deep=.004, bm=hall, italic=0):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.extrude = deep / 2; c.align_x = c.align_y = 'CENTER'; c.resolution_u = 4; c.shear = italic; o = bpy.data.objects.new('t', c); scene.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); q = bmesh.new(); q.from_mesh(me); R = __import__('mathutils').Euler(rot).to_matrix()
    for f in q.faces:
        if f.calc_area() > 1e-7 and f.normal.z > -.5: face([R @ v.co + Vector(loc) for v in f.verts], m, bm)

# ---- the shell ----
beams = [Y0 + SPAN / 2 + i * SPAN for i in range(5)]
face([(-W, Y0, 0), (W, Y0, 0), (W, Y1, 0), (-W, Y1, 0)], 'floor')
for a, b in zip([Y0] + [y + .2 for y in beams], [y - .2 for y in beams] + [Y1]): face([(-W, a, H), (-W, b, H), (W, b, H), (W, a, H)], 'slab')
for y in beams:
    box('conc', -W, W, y - .2, y + .2, BEAM, H, 'xXZ')
    for s in (1, -1):  # columns: chamfered, hazard sleeve on the corners, a painted band with the bay letter
        x = s * 7.72; q = [(x - .28, y - .25), (x - .25, y - .28), (x + .25, y - .28), (x + .28, y - .25), (x + .28, y + .25), (x + .25, y + .28), (x - .25, y + .28), (x - .28, y + .25)]
        for z0, z1, m, g in ((0, .10, 'low', .004), (.10, 1.18, 'low', .004), (1.18, 1.30, 'orange', .004), (1.30, BEAM, 'conc', 0)):
            for a, b in zip(q, q[1:] + q[:1]): c = lambda p: (x + (p[0] - x) * (1 + g / .28), y + (p[1] - y) * (1 + g / .28)); face([(*c(a), z0), (*c(b), z0), (*c(b), z1), (*c(a), z1)], m)
        words('%d' % (beams.index(y) * 2 + (1 if s > 0 else 2)), 'white', .42, (x - s * .286, y, .86), (math.pi / 2, 0, -s * math.pi / 2))
        for e in (-1, 1): pipe('pvc', [(s * 7.93, y + e * .36, 0), (s * 7.93, y + e * .36, 2.5)], .035 if e > 0 else .05, 12)
door, lob = (-3.0, 3.0, 2.45), (3.3, 6.9, 2.3)
bands = ((0, .10, 'low'), (.10, 1.18, 'low'), (1.18, 1.30, 'orange'), (1.30, H, 'conc'))
for s in (1, -1):
    for z0, z1, m in bands: a, b = (Y1, Y0)[::s]; face([(s * W, a, z0), (s * W, b, z0), (s * W, b, z1), (s * W, a, z1)], m)
def end(y, hole, flip):
    x0, x1, zt = hole
    for z0, z1, m in bands:
        for a, b, c, d in ((-W, x0, z0, z1), (x1, W, z0, z1), (x0, x1, max(z0, zt), z1)):
            if d > c: q = [(a, y, c), (b, y, c), (b, y, d), (a, y, d)]; face(q[::-1] if flip else q, m)
end(Y1, door, 0); end(Y0, lob, 1)
# ramp up to the evening, wet from the rain
x0, x1, zt = door; R = [(Y1, 0), (Y1 + 2.0, .10), (Y1 + 14, 2.05)]
for (a, za), (b, zb) in zip(R, R[1:]):
    face([(x0, a, za), (x1, a, za), (x1, b, zb), (x0, b, zb)], 'floor')
    for s, x in ((1, x0), (-1, x1)): q = [(x, a, za), (x, b, zb), (x, b, 4.6), (x, a, 4.6)]; face(q if s > 0 else q[::-1], 'conc')
face([(x0, Y1, zt), (x0, Y1 + 4, zt), (x1, Y1 + 4, zt), (x1, Y1, zt)], 'slab'); face([(x0, Y1 + 4, zt), (x0, Y1 + 4, 4.6), (x1, Y1 + 4, 4.6), (x1, Y1 + 4, zt)], 'conc')
for x in (x0 + .5, x1 - .5): pipe('galv', [(x, Y1 + 1, .95), (x, Y1 + 2.5, 1.05), (x, Y1 + 13, 2.8)], .025, 8)
# a drain across the foot of the ramp
box('black', x0, x1, Y1 + .10, Y1 + .38, 0, .003, 'z'); [box('steel', x0, x1, y, y + .025, .003, .008, 'z') for y in (Y1 + .085, Y1 + .37)]; [box('steel', x0 + i * .05, x0 + i * .05 + .022, Y1 + .11, Y1 + .37, .003, .007, 'z') for i in range(120)]
# rolled-up shutter and its rails
ring('steel', (x0 + .05, Y1 - .20, 2.68), 0, [(.001, 0), (.19, 0), (.19, 5.9), (.001, 5.9)], 24, 'x')
for i in range(7): box('steel', x0 + .06, x1 - .06, Y1 - .035, Y1 - .015, zt - .02 - i * .075, zt + .045 - i * .075)
for x in (x0 - .06, x1 + .0): box('galv', x, x + .07, Y1 - .09, Y1, 0, 2.62, 'Yz')
for s in (1, -1): [box(('orange', 'black')[i % 2], s * 3.12 - .06, s * 3.12 + .06, Y1 - .50, Y1 - .38, .12 * i, .12 * i + .12, 'zZ' if i < 8 else 'z') for i in range(9)]
# lift lobby behind glass
x0, x1, zt = lob; yb = Y0 - 2.2
for q, m in (([(x0, Y0, 0), (x1, Y0, 0), (x1, yb, 0), (x0, yb, 0)], 'white'), ([(x0, Y0, zt), (x0, yb, zt), (x1, yb, zt), (x1, Y0, zt)], 'lobby'), ([(x0, yb, 0), (x1, yb, 0), (x1, yb, zt), (x0, yb, zt)], 'lobby'), ([(x0, Y0, 0), (x0, yb, 0), (x0, yb, zt), (x0, Y0, zt)], 'lobby'), ([(x1, yb, 0), (x1, Y0, 0), (x1, Y0, zt), (x1, yb, zt)], 'lobby')): face(q[::-1], m)
for x in (4.28, 5.42): box('galv', x - .54, x + .54, yb, yb + .03, .02, 2.08, 'y'); box('black', x - .004, x + .004, yb + .03, yb + .032, .02, 2.08)
for x in (x0 + .03, 4.75, 5.75, x1 - .03): box('black', x - .03, x + .03, Y0 - .05, Y0 + .02, 0, zt)
box('black', x0, x1, Y0 - .05, Y0 + .02, 2.08, 2.14); box('black', x0, x1, Y0 - .05, Y0 + .02, zt - .04, zt + .02)
words('B2', 'orange', 2.3, (-1.6, Y0 + .004, 1.52), (math.pi / 2, 0, math.pi), italic=.18); words('LIFTS', 'white', .30, (1.9, Y0 + .004, 2.42), (math.pi / 2, 0, math.pi)); box('white', 1.35, 2.5, Y0, Y0 + .004, 2.18, 2.22)
# ---- overhead ----
glow, tubes = bmesh.new(), bmesh.new()
for i in range(-2, 4):
    for k in range(4):
        y = i * SPAN + (k - 1.5) * 1.6
        if not Y0 + .8 < y < Y1 - .8: continue
        for x in ROWS:
            at('white', x, y, LAMP + .022, .11, 1.54, .05); at('galv', x, y - .5, LAMP + .07, .02, .04, H - LAMP - .07, skip='zZ'); at('galv', x, y + .5, LAMP + .07, .02, .04, H - LAMP - .07, skip='zZ')
            for e in (-.026, .026): pipe('white', [(x + e, y - .74, LAMP), (x + e, y + .74, LAMP)], .013, 8, tubes)
for x in ROWS: pipe('galv', [(x + .10, Y0, H - .02), (x + .10, Y1, H - .02)], .011, 6)
pipe('red', [(5.0, Y0, 2.44), (5.0, Y1, 2.44)], .057, 14)
for i in range(10):
    y = Y0 + 1.85 + i * 3.7; z = 2.70
    if min(abs(y - b) for b in beams) > .3: pipe('red', [(5.0, y, 2.44), (5.0, y, z), (-5.6, y, z)], .021, 8); [ring('galv', (x, y, z - .10), 0, [(.001, 0), (.018, .006), (.007, .012), (.007, .05), (.012, .08)], 8) for x in (-5.4, -1.3, 1.3, 4.0)]
    for x, z in ((5.0, 2.50),): at('galv', x, y + .9, z, .03, .03, H - z, skip='zZ'); ring('galv', (x, y + .9, 2.44), 0, [(.062, -.016), (.066, -.016), (.066, .016), (.062, .016)], 14)
for a, b in ((-4.72, -4.70), (-4.42, -4.40)): box('galv', a, b, Y0, Y1, 2.40, 2.47, 'yY')
box('galv', -4.72, -4.40, Y0, Y1, 2.398, 2.402, 'yY')
for i in range(5): pipe('black' if i % 2 else 'pvc', [(-4.68 + i * .055 + .012 * math.sin(y * .9 + i), y, 2.418) for y in np.linspace(Y0, Y1, 40)], .017 + .004 * (i % 3), 6)
for i in range(13): y = Y0 + 1.3 + i * 2.9; at('galv', -4.56, y, 2.385, .42, .04, .015); [at('galv', x, y, 2.40, .012, .012, H - 2.40, skip='zZ') for x in (-4.75, -4.37)]
box('galv', -7.35, -6.75, Y0, Y1, 2.08, 2.44, 'yY')  # air duct with flanges and grilles
for i in range(24): y = Y0 + .8 + i * 1.55; box('galv', -7.385, -6.715, y - .018, y + .018, 2.045, 2.475)
for i in range(8): y = Y0 + 2.3 + i * 4.65; box('black', -6.752, -6.742, y - .32, y + .32, 2.15, 2.37); [box('galv', -6.746, -6.728, y - .32, y + .32, 2.16 + j * .035, 2.17 + j * .035) for j in range(6)]
for y in (7.4, 16.6):  # jet fans
    ring('galv', (0, y, 2.42), 0, [(.001, 0)] * 2, 4); q = [(r, h) for r, h in ((.17, -1.15), (.21, -1.10), (.21, -.55), (.23, -.52), (.23, .52), (.21, .55), (.21, 1.10), (.17, 1.15))]
    for i in range(24):
        a, b = i / 24 * math.tau, (i + 1) / 24 * math.tau; P = lambda t, c: (c[0] * math.cos(t), y + c[1], 2.52 + c[0] * math.sin(t))
        for c, d in zip(q, q[1:]): f = face([P(a, c), P(a, d), P(b, d), P(b, c)], 'galv'); f.smooth = True
        for e in (-1.12, 1.12): face([P(a, (.17, e)), P(b, (.17, e)), (0, y + e, 2.52)][::1 if e < 0 else -1], 'black')
    for e in (-.4, .4): at('galv', 0, y + e, 2.72, .30, .04, H - 2.72, skip='Z')
pipe('pvc', [(6.95, Y0, 2.62), (6.95, 1.1, 2.56), (6.95, Y1, 2.62)], .055, 12)
for y in (-9.5, -2.2, 1.1, 9.0, 15.0): ring('pvc', (6.95, y, 2.59), 0, [(.056, -.05), (.066, -.05), (.066, .05), (.056, .05)], 14)
# ---- down the sides ----
for s in (1, -1):
    for y in np.arange(Y0 + 2.45, Y1 - 1, 2.45):
        if min(abs(y - b) for b in beams) < .5: continue
        for e in (-.62, .62):
            if s < 0 and -3.4 < y < 3.4: continue
            box('rubber', s * 7.12 - .07, s * 7.12 + .07, y + e - .29, y + e + .29, 0, .10, 'z'); [box('orange', s * 7.12 - .072, s * 7.12 + .072, y + e + q - .035, y + e + q + .035, .0, .102, 'z') for q in (-.18, .18)]
def cabinet(x, y, s):  # fire hose and extinguisher
    box('red', x - .10, x + .10, y - .33, y + .33, .82, 1.58); box('white', x - s * .102 - .001, x - s * .102 + .001, y - .20, y + .20, 1.12, 1.44); words('FIRE', 'red', .12, (x - s * .106, y, 1.28), (math.pi / 2, 0, -s * math.pi / 2))
    ring('red', (x - s * .02, y + .56, .28), 0, [(.001, 0), (.07, 0), (.078, .02), (.078, .40), (.055, .47), (.025, .50)], 18); ring('black', (x - s * .02, y + .56, .78), 0, [(.03, 0), (.03, .05), (.012, .06), (.012, .10)], 10); box('white', x + s * .085, x + s * .087, y + .46, y + .66, 1.05, 1.35)
cabinet(7.88, -4.6, 1); cabinet(-7.88, 12.2, -1)
box('galv', 7.72, 8, 12.4, 13.2, .55, 1.95, 'X'); box('black', 7.715, 7.72, 12.45, 12.49, 1.1, 1.3)
for y in (12.5, 12.8, 13.1): pipe('galv', [(7.9, y, 1.95), (7.9, y, H)], .022, 8)
# the owner's corner: tool chest, bench, tyres, jack
y = -1.9; box('black', -7.86, -7.36, y - .62, y + .62, .10, 1.02); [box('red', -7.362, -7.345, y - .60, y + .60, .14 + i * .124, .25 + i * .124) for i in range(7)]; [box('galv', -7.345, -7.325, y - .50, y + .50, .222 + i * .124, .236 + i * .124) for i in range(7)]
box('rubber', -7.88, -7.34, y - .64, y + .64, 1.02, 1.045); [ring('rubber', (-7.36 - dx, y + dy, .05), 0, [(.001, -.05), (.05, -.05), (.05, .05), (.001, .05)], 12) for dx in (.05, .45) for dy in (-.5, .5)]
box('wood', -7.95, -7.30, -.95, 1.15, .86, .92); [box('steel', x - .03, x + .03, yy - .03, yy + .03, 0, .86, 'zZ') for x in (-7.9, -7.35) for yy in (-.9, 1.1)]; box('wood', -7.93, -7.34, -.90, 1.10, .28, .31)
for x, yy, a, b, c, m in ((-7.7, -.6, .30, .42, .26, 'card'), (-7.65, -.1, .34, .36, .20, 'blue'), (-7.68, .45, .32, .50, .30, 'card'), (-7.62, .92, .20, .20, .34, 'red')): at(m, x, yy, .31, a, b, c)
for x, yy, a, b, c, m in ((-7.72, -.70, .22, .40, .19, 'orange'), (-7.70, .72, .30, .24, .14, 'blue'), (-7.60, .12, .16, .16, .20, 'black')): at(m, x, yy, .92, a, b, c)
box('wood', -7.995, -7.97, -.95, 1.15, 1.42, 2.02); [box('galv', -7.97, -7.955, -.8 + i * .2, -.77 + i * .2, 1.55 + .04 * (i % 3), 1.92) for i in range(9)]
TY = [(.215, 0), (.30, .0), (.335, .03), (.342, .07), (.342, .17), (.335, .21), (.30, .24), (.215, .24), (.205, .20), (.205, .04), (.215, 0)]
for x, yy, n in ((-7.45, 1.72, 4), (-7.42, 2.46, 3)): [ring('rubber', (x + .012 * (i % 2), yy + .015 * ((i * 7) % 3 - 1), i * .245), 0, TY, 32) for i in range(n)]
box('orange', -6.62, -6.30, 2.0, 2.62, .05, .15); pipe('orange', [(-6.46, 2.0, .12), (-6.46, 1.2, .95)], .018, 8, cap=True); [ring('black', (-6.62 + dx, yy, .045), 0, [(.001, -.02), (.045, -.02), (.045, .02), (.001, .02)], 10, 'x') for dx in (0, .32) for yy in (2.05, 2.55)]
for y in (-13.6, 20.6): ring('steel', (-7.5, y, 0), 0, [(.20, 0), (.21, .01), (.22, .62), (.20, .64), (.19, .62), (.18, .05)], 20)
# ---- what shines ----
names += ['neon', 'dusk', 'lamp', 'exit', 'exitw', 'blank', 'street']
STROKES = dict(C=[[(.62, .80), (.5, 1), (.12, 1), (0, .85), (0, .15), (.12, 0), (.5, 0), (.62, .20)]], O=[[(.31, 0), (.5, 0), (.62, .15), (.62, .85), (.5, 1), (.12, 1), (0, .85), (0, .15), (.12, 0), (.31, 0)]], A=[[(0, 0), (.27, 1), (.35, 1), (.62, 0)], [(.12, .33), (.5, .33)]],
    S=[[(.6, .82), (.48, 1), (.14, 1), (.02, .86), (.02, .66), (.14, .53), (.48, .47), (.6, .34), (.6, .14), (.48, 0), (.14, 0), (.02, .18)]], T=[[(0, 1), (.62, 1)], [(.31, .98), (.31, 0)]], B=[[(0, 0), (0, 1), (.46, 1), (.58, .88), (.58, .64), (.46, .53), (.02, .53)], [(.46, .53), (.62, .40), (.62, .13), (.5, 0), (0, 0)]],
    R=[[(0, 0), (0, 1), (.48, 1), (.6, .88), (.6, .62), (.48, .5), (.02, .5)], [(.32, .5), (.62, 0)]], E=[[(.6, 1), (.1, 1), (0, .9), (0, .1), (.1, 0), (.6, 0)], [(.02, .52), (.5, .52)]], K=[[(0, 0), (0, 1)], [(.6, 1), (.03, .42)], [(.2, .6), (.62, 0)]], L=[[(0, 1), (0, .1), (.1, 0), (.6, 0)]], I=[[(0, 0), (0, 1)]])
def neon(word, h, y, z, s):  # bent glass tube, letter by letter, on stand-offs from the wall
    wide = [.21 if c == 'I' else .80 for c in word]; w = (sum(wide) - .18) * h; x = s * (W - .055)
    for i, ch in enumerate(word):
        for st in STROKES[ch]:
            p = [Vector(q) for q in st]
            for _ in range(3): p = [p[0]] + [a + (b - a) * t for a, b in zip(p, p[1:]) for t in (.25, .75)] + [p[-1]] if len(p) > 2 else p
            pts = [(x, y + s * (w / 2 - sum(wide[:i]) * h - (q.x + .20 * q.y) * h), z + q.y * h) for q in p]; pipe('neon', pts, .0075, 8, glow, True)
            for q in (pts[0], pts[-1]): pipe('black', [q, (s * W, q[1], q[2])], .009, 6)
neon('LIBRACE', .74, .15, 1.60, 1)
face([(-4.5, Y1 + 14.1, 1.6), (-4.5, Y1 + 14.1, 9), (4.5, Y1 + 14.1, 9), (4.5, Y1 + 14.1, 1.6)][::-1], 'dusk', glow); face([(-4.5, Y1 + 4.2, 6.4), (4.5, Y1 + 4.2, 6.4), (4.5, Y1 + 14.1, 9), (-4.5, Y1 + 14.1, 9)][::-1], 'dusk', glow)
box('street', 1.1, 1.6, Y1 + 11.4, Y1 + 11.65, 5.35, 5.42, '', glow)  # a street lamp by the exit shines down the ramp
box('lamp', 4.0, 6.2, Y0 - 1.5, Y0 - .7, 2.27, 2.295, 'Z', glow)
for y, s in ((Y0 + .02, 1), (Y1 - .02, -1)):
    X = 4.2 if s > 0 else -4.6; box('black', X - .34, X + .34, y - .03 if s < 0 else y, y if s < 0 else y + .03, 2.34 + .0, 2.62); yy = y + s * .032; q = [(X - .32, yy, 2.36), (X + .32, yy, 2.36), (X + .32, yy, 2.60), (X - .32, yy, 2.60)]; face(q[::-1] if s > 0 else q, 'exit', glow)
    words('EXIT', 'exitw', .20, (X, yy + s * .002, 2.48), (math.pi / 2, 0, math.pi if s > 0 else 0), .001, glow)
EMIT = dict(neon=(1, .20, .035, 26), dusk=(.20, .40, 1, 1.15), lamp=(1, .74, .46, 9), street=(1, .56, .22, 900), exit=(.04, .9, .32, 2.2), exitw=(1, 1, 1, 4), white=(1, 1, 1, 1))
bmesh.ops.remove_doubles(hall, verts=hall.verts, dist=1e-5); bmesh.ops.remove_doubles(glow, verts=glow.verts, dist=1e-6); bmesh.ops.remove_doubles(tubes, verts=tubes.verts, dist=1e-6)
def thing(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    for n in names:
        m = bpy.data.materials.get(n + ('*' if name != 'hall' else ''))
        if not m:
            m = bpy.data.materials.new(n + ('*' if name != 'hall' else '')); m.use_nodes = True; t = m.node_tree; c = MATS.get(n, (0, 0, 0)); b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 1; b.inputs['Specular IOR Level'].default_value = 0
            if name != 'hall' and n in EMIT: e = EMIT[n]; b.inputs['Emission Color'].default_value = (*e[:3], 1); b.inputs['Emission Strength'].default_value = e[3]; b.inputs['Base Color'].default_value = (0, 0, 0, 1)
        me.materials.append(m)
    return o
hallO, glowO, tubesO = thing('hall', hall), thing('glow', glow), thing('tubes', tubes)
print('HALL', len(hallO.data.polygons), 'faces', sum(p.area for p in hallO.data.polygons), 'm2')
bpy.context.view_layer.objects.active = hallO; hallO.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0, correct_aspect=False, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=1.5 / SIZE, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
uv = hallO.data.uv_layers.active.data; used = sum(abs(sum(uv[a].uv.x * uv[b].uv.y - uv[b].uv.x * uv[a].uv.y for a, b in zip(p.loop_indices, list(p.loop_indices)[1:] + [p.loop_start])) / 2) for p in hallO.data.polygons); print('ATLAS used %.2f, %.1f px/m' % (used, math.sqrt(used * SIZE * SIZE / sum(p.area for p in hallO.data.polygons))))

# ---- light ----
scene.render.engine = 'CYCLES'; cy = scene.cycles; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d, 'use', d.type == 'METAL') for d in pr.devices]; cy.device = 'GPU'
cy.max_bounces = 10; cy.diffuse_bounces = 10; cy.caustics_reflective = cy.caustics_refractive = False; cy.sample_clamp_indirect = 6; scene.render.bake.margin = 6; scene.render.bake.use_pass_color = False
me = tubesO.data; span = lambda p: abs(round(p.center.y / SPAN)); [setattr(p, 'material_index', len(me.materials) + min(span(p), 2)) for p in me.polygons]
for k in 'ABC': m = bpy.data.materials.new('lamp' + k); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0, 0, 0, 1); me.materials.append(m)
def light(tube, amb):  # which circuits are on
    for i, k in enumerate('ABC'): b = bpy.data.materials['lamp' + k].node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (1, 1, 1, 1); b.inputs['Emission Strength'].default_value = 24 * tube[i]
    for n, e in EMIT.items():
        m = bpy.data.materials.get(n + '*')
        if m and n != 'white': m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = e[3] * amb
def bake(size, spp):
    im = bpy.data.images.new('b', size, size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; cy.samples = spp
    for m in hallO.data.materials: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n
    bpy.ops.object.select_all(action='DESELECT'); hallO.select_set(True); bpy.context.view_layer.objects.active = hallO; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}); a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a)
    for m in hallO.data.materials: m.node_tree.nodes.remove(m.node_tree.nodes.active)
    bpy.data.images.remove(im); return a.reshape(size, size, 4)[..., :3]
def save(f, rgb):
    h, w, _ = rgb.shape; a = np.ones((h, w, 4), np.float32); a[..., :3] = np.clip(rgb, 0, 1); im = bpy.data.images.new('o', w, h); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.ravel()); im.filepath_raw = f'{OUT}/{f}'; im.file_format = 'PNG'; im.save(); bpy.data.images.remove(im)
def clean(rgb):  # Blender's denoiser, run over the baked map
    h, w, _ = rgb.shape; im = bpy.data.images.new('n', w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; a = np.ones((h, w, 4), np.float32); a[..., :3] = rgb; im.pixels.foreach_set(a.ravel()); f = f'{OUT}/_n.exr'
    s2 = bpy.data.scenes.new('clean'); s2.render.resolution_x, s2.render.resolution_y, s2.render.resolution_percentage = w, h, 100; s2.view_settings.view_transform = 'Raw'; s2.camera = bpy.data.objects.new('c', bpy.data.cameras.new('c')); s2.collection.objects.link(s2.camera); s2.render.engine = 'BLENDER_WORKBENCH'
    g = bpy.data.node_groups.new('clean', 'CompositorNodeTree'); g.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); s2.compositing_node_group = g; i, d, o = g.nodes.new('CompositorNodeImage'), g.nodes.new('CompositorNodeDenoise'), g.nodes.new('NodeGroupOutput'); i.image = im
    g.links.new(i.outputs[0], d.inputs[0]); g.links.new(d.outputs[0], o.inputs[0]); s2.render.image_settings.file_format = 'OPEN_EXR'; s2.render.image_settings.color_depth = '32'; s2.render.filepath = f; bpy.ops.render.render(write_still=True, scene=s2.name)
    q = bpy.data.images.load(f); q.colorspace_settings.name = 'Non-Color'; b = np.empty(w * h * 4, np.float32); q.pixels.foreach_get(b); bpy.data.images.remove(q); bpy.data.images.remove(im); bpy.data.scenes.remove(s2); os.remove(f); b = b.reshape(h, w, 4)[..., :3]
    print('CLEAN mean', rgb.mean(), '->', b.mean(), 'roughness', np.abs(np.diff(rgb, axis=1)).mean(), '->', np.abs(np.diff(b, axis=1)).mean(), flush=True); return np.maximum(b, 0)
import time; t0 = time.time()
if '--nolight' not in A:
    L = []
    for i in range(3): light([i == j for j in range(3)], 0); L.append(bake(SIZE, SPP).mean(2)); print('CIRCUIT', 'ABC'[i], 'mean', L[-1].mean(), 'max', L[-1].max(), '%.0fs' % (time.time() - t0), flush=True)
    save('garage_l.png', np.sqrt(clean(np.dstack(L)) / 4)); light((0, 0, 0), 1); a = bake(SIZE // 2, SPP * 2); print('AMBIENT mean', a.mean((0, 1)), 'max', a.max(), '%.0fs' % (time.time() - t0), flush=True); save('garage_a.png', np.sqrt(clean(a) / 4))

# ---- the floor's own picture ----
def floor_art(w=1536, L=22.2):
    h = round(w * L / 16); rng = np.random.default_rng(12); fx = np.fft.fftfreq(w, 16 / w); fy = np.fft.fftfreq(h, L / h); f = np.hypot(fx[None], fy[:, None]); f[0, 0] = 1
    def cloud(size, rough, seed): n = np.random.default_rng(seed).normal(size=(h, w)); s = np.fft.ifft2(np.fft.fft2(n) * f ** -rough * np.exp(-(1 / (f * size)) ** 2)).real; return (s - s.mean()) / s.std()
    x = (np.arange(w) + .5) / w * 16 - 8; y = (np.arange(h) + .5) / h * L - L / 2; X, Y = np.meshgrid(x, y)
    # water gathers where the slab sags: along the aisle, by the leak, under the lamps the eye follows
    dip = lambda cx, cy, rx, ry: np.exp(-((X - cx) / rx) ** 2 - ((Y - cy) / ry) ** 2)
    water = cloud(7, 1.9, 3) * .62 + cloud(1.6, 1.8, 5) * .22 + 1.1 * dip(-2.7, 3.0, 1.7, 1.9) + 1.0 * dip(2.7, -2.4, 1.3, 2.2) + 1.2 * dip(6.7, -1.1, 1.0, 1.4) + .8 * dip(-3.4, -3.2, 1.2, 1.2) + .7 * dip(.4, 6.6, 2.4, 1.2) - .9 * dip(0, 0, 1.3, 2.6) - .25
    R = np.clip(.5 + water * .22, 0, 1)
    dirt = np.clip(.16 + .13 * cloud(4, 1.7, 7) + .07 * cloud(.8, 1.2, 8), 0, 1)
    def arc(cx, cy, r, a0, a1, w0, k):  # one tyre's rubber
        d = np.abs(np.hypot(X - cx, Y - cy) - r); a = np.degrees(np.arctan2(Y - cy, X - cx)); on = np.clip((a - a0) / 6, 0, 1) * np.clip((a1 - a) / 6, 0, 1); return k * on * np.clip((w0 / 2 - d) / .03, 0, 1) * np.clip(.75 + .4 * cloud(.5, 1, 9), 0, 1)
    for cx, cy, r, a0, a1, k in ((6.4, 6.9, 5.2, 178, 268, .5), (-6.4, 7.4, 5.0, -88, 2, .42), (6.2, -8.2, 5.4, 95, 182, .45), (-6.0, -7.2, 4.7, -2, 88, .36), (-14, -1, 12.4, -30, 40, .22)):
        for off in (-.78, .78): dirt = np.maximum(dirt, arc(cx, cy, r + off, a0, a1, .21, k))
    for off in (-.80, .80, -.62, .95): dirt = np.maximum(dirt, .20 * np.clip((.12 - np.abs(X - off - .10 * np.sin(Y * math.tau / L * 2 + off))) / .05, 0, 1) * np.clip(.6 + .5 * cloud(1.2, 1.3, 11), 0, 1))
    for _ in range(46): cx, cy, r, k = rng.uniform(-7, 7), rng.uniform(-L / 2, L / 2), rng.uniform(.03, .20) ** 1.0, rng.uniform(.25, .75); d = np.hypot(X - cx, Y - cy) + .06 * r / .2 * cloud(.4, 1.4, 13); dirt = np.maximum(dirt, k * np.clip((r - d) / (.35 * r) + .5, 0, 1) * (1 - .3 * np.clip(1 - d / r, 0, 1)))  # drips of oil
    for v, lines in ((X, (-3.35, 3.35)), (Y, (-7.4, -3.7, 0, 3.7, 7.4))): [np.maximum(dirt, .85 * np.clip((.011 - np.abs(v - q)) / .006, 0, 1), out=dirt) for q in lines]  # saw cuts
    paint = np.zeros_like(X); bar = lambda x0, x1, y0, y1: np.maximum(paint, np.clip(np.minimum(np.minimum(X - x0, x1 - X), np.minimum(Y - y0, y1 - Y)) / .012 + .5, 0, 1), out=paint)
    for s in (1, -1):
        for y0 in np.arange(-L / 2 + .05, L / 2, 2.45): bar(*sorted((s * 3.0, s * 7.9)), y0 - .05, y0 + .05)
    for i in range(2):  # an arrow each way down the aisle
        cy, s, cx = ((-7.6, 1, 1.45), (7.6, -1, -1.45))[i]; bar(cx - .075, cx + .075, cy - .9, cy + .5); t = (s * (Y - cy) - .35) / .85; np.maximum(paint, np.clip((np.minimum(.34 * (1 - t) - np.abs(X - cx), t * .85)) / .012 + .5, 0, 1), out=paint)
    save('garage_f.png', np.dstack([R, dirt, paint])); print('FLOOR', w, h, 'wet share %.2f' % (R > .5).mean(), 'dirt', dirt.mean())
floor_art()

# ---- out ----
me = tubesO.data; me.polygons.foreach_set('material_index', [names.index('white')] * len(me.polygons)); [me.materials.pop(index=len(me.materials) - 1) for _ in 'ABC']
for o in (hallO, glowO, tubesO): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/garage.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_texcoords=True, export_normals=True, export_materials='EXPORT', export_image_format='NONE')
print('GLB', os.path.getsize(f'{OUT}/garage.glb') // 1024, 'KB', '%.0fs' % (time.time() - t0))
