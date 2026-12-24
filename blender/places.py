# Buildings and landmarks of TIMBERLINE, WHITE BASIN, VIADUCT NINE and THE CORNICHE, baked into an atlas of their own.
# Blender -b -P blender/places.py -- models [size] [samples]      -> places.glb, b_place.bc3.gz
# The materials, the shape helpers and the bake are roadside.py's: its first and last part run here around a different list of objects.
import os; src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'roadside.py')).read(); __file__ = os.path.abspath(__file__)
head = src[:src.index("house('coast0'")]
a = head.index("        k = mix(c, dark(.72), noise(.7, 6))"); b = head.index("    if kind in ('tile', 'slate'):"); head = head[:a] + '''        k = mix(dark(.84), dark(1.1), noise(.32, 4)); k = mix(k, dark(.78), math_('MULTIPLY', noise(1.1, 9, lo=.5, hi=.75), .6 * wear)); k = mix(k, dark(1.12), noise(9, 8, lo=.45, hi=.8))   # bleached here, damp there; the grain of the trowel
        k = mix(k, D, math_('MULTIPLY', math_('MULTIPLY', noise(1, 5, (9, 9, .1), .55, .8), noise(.45, 3, lo=.48, hi=.68)), .55 * wear))   # thin rain marks, only in places
        k = mix(k, dark(1.2), math_('MULTIPLY', noise(.42, 5, lo=.635, hi=.65), .5 * wear))   # a patch of newer plaster
        k = mix(k, D, math_('MULTIPLY', math_('SUBTRACT', math_('MULTIPLY', noise(1.3, 6, lo=.2, hi=.7), 1.5), math_('MULTIPLY', Z, .8)), .7))
        k = mix(k, [.30, .24, .19, 1], math_('MULTIPLY', noise(.55, 9, lo=.655, hi=.67), .85 * wear))   # and where it has fallen off
''' + head[b:]
for a, b in (("noise(1.1, 8, lo=.52, hi=.7), .7 * wear", "noise(1.1, 8, lo=.46, hi=.66), 1.1 * wear"),): assert a in head; head = head.replace(a, b)   # an old town: lichen on the tiles
a = "    if kind == 'stone':"; assert a in head; head = head.replace(a, '''    if kind == 'sheet':
        u = math_('DIVIDE', along, .16); fu = math_('ABSOLUTE', math_('SUBTRACT', math_('FRACT', u), .5)); wn = nd.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '2D'; cb = nd.new('ShaderNodeCombineXYZ'); ln.new(math_('FLOOR', math_('DIVIDE', along, 1.12)), cb.inputs[0]); ln.new(math_('FLOOR', math_('DIVIDE', Z, 2.6)), cb.inputs[1]); ln.new(cb.outputs[0], wn.inputs['Vector'])
        k = mix(dark(.62), dark(1.15), wn.outputs[0]); k = mix(k, dark(.6), noise(.7, 6)); lap = math_('POWER', math_('FRACT', math_('DIVIDE', Z, 2.6)), 3); rust = mix([.17, .062, .024, 1], [.055, .024, .014, 1], noise(5, 8))
        k = mix(k, rust, math_('MULTIPLY', math_('ADD', math_('MULTIPLY', noise(1.4, 9, (2.6, 2.6, .2), .47, .66), .8), math_('MULTIPLY', lap, math_('MULTIPLY', noise(2.2, 6, (3, 3, .3), .42, .6), .8))), wear)); k = mix(k, [.02, .018, .016, 1], math_('MULTIPLY', math_('POWER', math_('MULTIPLY', fu, 2), 3), .55)); k = mix(k, D, math_('MULTIPLY', math_('SUBTRACT', 1.6, Z), .3))
''' + a)
exec(head)
rnd = __import__('random').Random(4); G = mat('steel', 0x7c8284, wear=.55); GD = mat('steel', 0x565b5e, wear=.8); WD = mat('wood', 0x5d4632); CON = mat('plaster', 0x9a978e, wear=.8)
def quad(c, u, v, m):   # a flat patch: centre, half width and half height as vectors
    from mathutils import Vector; c, u, v = map(Vector, (c, u, v)); return obj([tuple(c - u - v), tuple(c + u - v), tuple(c + u + v), tuple(c - u + v)], [(0, 1, 2, 3)], m)
def lathe(prof, m, n=24, x=0, y=0, z=0, cap=False):   # prof: (radius, height)
    V = [(r * math.cos(q / n * 6.28319), r * math.sin(q / n * 6.28319), h) for r, h in prof for q in range(n)]; F = [(j * n + q, j * n + (q + 1) % n, (j + 1) * n + (q + 1) % n, (j + 1) * n + q) for j in range(len(prof) - 1) for q in range(n)]
    o = obj(V, F, m); o.location = (x, y, z)
    for f in o.data.polygons: f.use_smooth = True
    return o
def windows(w, d, z0, floors, step, shut, frame, ww=.95, hh=1.45, cx=0, cy=0, skip=.05):   # painted on flat: a frame, dark glass in the shade of its lintel, shutters open, shut or gone, a railed balcony now and then. Cheap enough for a whole town
    SH = [mat('wood', shut, wear=1), mat('wood', sum(int((shut >> k & 255) * .72 + 34) << k for k in (16, 8, 0)), wear=1)] if shut else None; FR = mat('plaster', frame, wear=.7); DK = mat('steel', 0x0c0c0c, wear=0); IR = mat('steel', 0x24262a, wear=.6); CL = [mat('plaster', c, wear=.1) for c in (0xd8d6d0, 0x8c9aa8, 0xa8786c)]
    for ax, L, D in ((0, w, d), (1, d, w)):
        k = int((L - 1.4) / step); xs = [(i - (k - 1) / 2) * step for i in range(k)]
        for s in (-1, 1):
            tall = rnd.choice(xs) if xs else 0
            for f in range(floors):
                for x in xs:
                    if rnd.random() < skip: continue
                    door = SH and x == tall and f % 2 == 0; H = hh + (.75 if door else 0); z = z0 + f * 3.2 + (.2 if door else .95) + H / 2; p = lambda a, b, zz: (cx + a, cy + s * (D / 2 + b), zz) if ax == 0 else (cx + s * (D / 2 + b), cy + a, zz); U = lambda q: (q * -s, 0, 0) if ax == 0 else (0, q * s, 0); up = (0, 0, H / 2); t = rnd.random()
                    quad(p(x, .03, z - .03), U(ww / 2 + .13), (0, 0, H / 2 + .13), FR)
                    if SH and t < .22: quad(p(x, .06, z), U(ww / 2), up, rnd.choice(SH)); quad(p(x, .07, z), U(.02), up, DK)
                    else:
                        quad(p(x, .05, z), U(ww / 2), up, GLASS); quad(p(x, .06, z + H / 2 - .09), U(ww / 2), (0, 0, .09), DK); quad(p(x, .06, z - .05), U(.035), (0, 0, H / 2 - .05), FR)
                        if t < .38: quad(p(x - ww * .24, .058, z - .1), U(ww * .22), (0, 0, H / 2 - .1), CL[0])   # a curtain
                        if SH and rnd.random() < .85:
                            c = rnd.choice(SH)
                            for e in (-1, 1):
                                if rnd.random() < .94: quad(p(x + e * (ww / 2 + .3), .07, z), U(.27), (0, 0, H / 2 + .03), c)
                    if door:
                        b = box(*((2.3, .8, .14) if ax == 0 else (.8, 2.3, .14)), *p(x, .4, z0 + f * 3.2 + .02), FR)
                        for h in (.55, 1.05): quad(p(x, .8, z0 + f * 3.2 + h), U(1.15), (0, 0, .025), IR)
                        for q in range(8): quad(p(x - 1.1 + q * .314, .8, z0 + f * 3.2 + .6), U(.018), (0, 0, .46), IR)
                    elif SH and t > .93:
                        for q in range(4): quad(p(x - .7 + q * .46, .3, z - H / 2 - .5), U(.19), (0, 0, .28 + .1 * (q % 2)), CL[(q + f) % 3])   # washing on a line
def hip(w, d, h, rise, m, over=.5, ridge=.45, cx=0, cy=0):   # tiled roof with four slopes
    W, D = w / 2 + over, d / 2 + over; r = max(0, W - D) + ridge if w >= d else ridge; q = ridge if w >= d else max(0, D - W) + ridge
    obj([(cx + a * W, cy + b * D, h) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(cx + a * r, cy + b * q, h + rise) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [(cx + a * (w / 2 - .1), cy + b * (d / 2 - .1), h) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (1, 0, 8, 9), (2, 1, 9, 10), (3, 2, 10, 11), (0, 3, 11, 8), (11, 10, 9, 8)], m)   # the eaves have an underside of their own, or the sky shows through
def block(name, w, d, floors, wall, roof, shut, wing=None, base=0x8a7f70, frame=0xd8d0c0, tex=.62):   # a town house, plain enough to stand in hundreds
    W = mat('plaster', wall, wear=1); RF = mat('tile', roof); h = floors * 3.2 + .8; box(w, d, h, 0, 0, 0, W); box(w + .14, d + .14, 2.9, 0, 0, 0, mat('stone', base)); box(w + .5, d + .5, .3, 0, 0, h - .3, W); hip(w, d, h, min(w, d) * .27, RF); windows(w, d, 3.2, floors - 1, 2.35, shut, frame); windows(w, d, 0, 1, 3.4, 0, 0x4a3a2c, 1.5, 1.7)
    for x, y in ((w * .25, d * .1), (-w * .3, -d * .15)): box(.8, .6, min(w, d) * .27 + .9, x, y, h, W); box(1, .8, .15, x, y, h + min(w, d) * .27 + .9, mat('stone', base))
    if wing: a, b, f = wing; H = f * 3.2 + .8; X, Y = w / 2 + a / 2 - .01, (d - b) / 2; box(a, b, H, X, Y, 0, W); hip(a, b, H, min(a, b) * .27, RF, cx=X, cy=Y); windows(a, b, 3.2, f - 1, 2.35, shut, frame, cx=X, cy=Y)
    done(name, tex)
# --- the old town and the terraces (front faces -y here, +z in the game) ---
block('old0', 13, 11, 5, 0xc4a884, 0x7d4c37, 0x3a4a40); block('old1', 11, 12, 4, 0xd2c8b4, 0x87573f, 0x4c545a, (7, 8, 3)); block('old2', 16, 11, 6, 0xad8468, 0x6e4434, 0x54402f); block('old3', 10, 10, 3, 0xcfc8ba, 0x8f6249, 0x44586c, (6, 7, 2))
W = mat('plaster', 0xb8ac98, wear=1); box(12, 12, 16.4, 0, 0, 0, W); box(12.14, 12.14, 2.9, 0, 0, 0, mat('stone', 0x7d7466)); windows(12, 12, 3.2, 4, 2.35, 0x5a5548, 0xc4bba8); windows(12, 12, 0, 1, 3.4, 0, 0x4a3a2c, 1.5, 1.7)   # one with a roof terrace, a water tank and a stair head, among all the hips
for x, y, a, b in ((0, -5.85, 12.2, .3), (0, 5.85, 12.2, .3), (-5.85, 0, .3, 12.2), (5.85, 0, .3, 12.2)): box(a, b, 1, x, y, 16.4, W)
box(3.2, 3.6, 2.5, -3.6, 3.4, 16.4, W); box(3.5, 3.9, .18, -3.6, 3.4, 18.9, mat('tile', 0x7d5540)); cyl(.8, .8, 1.5, 3.6, 3.8, 16.9, mat('steel', 0x8a8f90, wear=1), 12); bar((-4.5, -4, 16.4), (-4.5, -4, 18.4), .08, GD); bar((4.5, -4, 16.4), (4.5, -4, 18.4), .08, GD); [quad((x, -4, 17.8), (.55, 0, 0), (0, 0, .5), mat('plaster', c, wear=.1)) for x, c in ((-3.4, 0xd8d6d0), (-2, 0xa8786c), (-.8, 0xd8d6d0), (1.2, 0x8c9aa8), (2.8, 0xd8d6d0))]; done('old4', .62)
block('villa0', 13, 9, 3, 0xe2dac8, 0x8c5a42, 0x47686a, (6, 7, 2), frame=0xe2dac8); block('villa1', 11, 9, 3, 0xc9a878, 0x80503a, 0x44584a, (5, 6, 1)); block('villa2', 10, 8, 4, 0xcba693, 0x865442, 0x52665a)
def arches(n, w, h, t, x0, y, m, step):   # a row of round arches in a wall t thick, opening w wide
    for i in range(n):
        x = x0 + i * step; P = [(x + w / 2 * math.cos(a), h + w / 2 * math.sin(a)) for a in [math.pi * k / 8 for k in range(9)]]; top = h + w / 2 + .5
        for yy, sg in ((y - t / 2, 1), (y + t / 2, -1)):
            for (a, b), (c, e) in zip(P, P[1:]): obj([(a, yy, b), (c, yy, e), (c, yy, top), (a, yy, top)], [(0, 1, 2, 3) if sg < 0 else (3, 2, 1, 0)], m)
        for (a, b), (c, e) in zip(P, P[1:]): obj([(a, y - t / 2, b), (a, y + t / 2, b), (c, y + t / 2, e), (c, y - t / 2, e)], [(0, 1, 2, 3)], m)
        for s in (-1, 1): box((step - w) / 2, t, top, x + s * (w / 2 + (step - w) / 4), y, 0, m)
def bell(x, y, w, h, wall, roof, z=0, dome=False):   # bell tower with an open top storey
    W = mat('plaster', wall); T = mat('stone', 0x9a8e7a); box(w, w, h, x, y, z, W); Z = z + h
    for q in (.33, .66, 1): box(w + .4, w + .4, .35, x, y, z + h * q - .35, T)
    for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)): box(w * .24, w * .24, w * .95, x + a * w * .38, y + b * w * .38, Z, W)
    box(w, w, .5, x, y, Z + w * .95, W); box(w * .3, w * .3, w * .4, x, y, Z + w * .5, mat('steel', 0x5a4a2c)); box(w + .5, w + .5, .3, x, y, Z + w * .95 + .5, T)
    for i in range(3): box(.5, .06, 1.6, x, y - w / 2 - .02, z + h * (.2 + .27 * i), GLASS)
    if dome: lathe([(w * .5 * math.cos(a), w * .6 * math.sin(a)) for a in [k * math.pi / 14 for k in range(8)]], mat('tile', roof), 16, x, y, Z + w * .95 + .8)
    else: hip(w, w, Z + w * .95 + .8, w * 1.1, mat('tile', roof), .15, .05, x, y)
    return Z + w * 2
# basilica: nave, transept, drum and dome, two bell towers
W = mat('plaster', 0xdccdb0); T = mat('stone', 0xa09480); box(18, 40, 20, 0, 4, 0, W); hip(18, 40, 20, 6, mat('tile', 0x7a4a36), .6, .3, 0, 4); box(38, 14, 18, 0, 10, 0, W); hip(38, 14, 18, 5, mat('tile', 0x7a4a36), .6, .3, 0, 10); box(26, 4, 24, 0, -17, 0, W); box(27, 4.6, .8, 0, -17, 23.6, T); box(27, 4.6, .6, 0, -17, 12, T); obj([(-9, -19.2, 24.4), (9, -19.2, 24.4), (0, -19.2, 30), (-9, -15, 24.4), (9, -15, 24.4), (0, -15, 30)], [(0, 1, 2), (4, 3, 5), (1, 4, 5, 2), (3, 0, 2, 5)], W)
cyl(8.6, 8.6, 12, 0, 10, 18, W, 24); cyl(9.1, 9.1, .8, 0, 10, 29.4, T, 24); cyl(9, 9, .6, 0, 10, 23.6, T, 24); lathe([(8.7 * math.cos(a) + .0, 11 * math.sin(a)) for a in [k * math.pi / 26 for k in range(13)]], mat('slate', 0x5f7f74), 24, 0, 10, 30.2); cyl(1.5, 1.5, 4, 0, 10, 40.6, W, 12); lathe([(1.7, 0), (1.3, 1), (.1, 2.6)], mat('slate', 0x5f7f74), 12, 0, 10, 44.6)
for q in range(12): a = q * math.pi / 6; o = quad((8.66 * math.cos(a), 10 + 8.66 * math.sin(a), 26.5), (-.7 * math.sin(a), .7 * math.cos(a), 0), (0, 0, 1.7), GLASS); box(.7, .7, 5.4, 9 * math.cos(a + .26), 10 + 9 * math.sin(a + .26), 24.2, T, a + .26)
for s in (-1, 1): bell(s * 12.4, -16.6, 6, 27, 0xdccdb0, 0x5f7f74, dome=True); [quad((s * 9.06, y, 13), (0, s * .9, 0), (0, 0, 3), GLASS) for y in (-9, -4, 1)]; [quad((s * 19.06, y, 11), (0, s * .9, 0), (0, 0, 3), GLASS) for y in (7, 13)]
for x in (-7.5, 0, 7.5): box(3.6 if x else 4.6, .3, 6 if x else 8, x, -19.05, 0, mat('wood', 0x3a2618))
bpy.context.view_layer.update(); quad((0, -19.06, 18), (2.2, 0, 0), (0, 0, 2.6), GLASS); done('dome', .5)
bell(0, 0, 6.5, 32, 0xb8946c, 0x7d4c37); done('camp', .6)
# chapel on the headland: white, blue dome, bell gable
W = mat('plaster', 0xf6f1e6); box(8, 14, 6, 0, 0, 0, W); hip(8, 14, 6, 2.4, mat('tile', 0xb5613a), .4, .2); cyl(3.4, 3.4, 3.2, 0, 3, 6, W, 20); cyl(3.7, 3.7, .3, 0, 3, 9, mat('stone', 0x9a8e7a), 20); lathe([(3.5 * math.cos(a), 3.8 * math.sin(a)) for a in [k * math.pi / 20 for k in range(11)]], mat('tile', 0x2f6f9c), 20, 0, 3, 9.3); bell(-5.6, -4.6, 3.2, 12, 0xf6f1e6, 0xb5613a); box(1.8, .2, 3.2, 0, -7.05, 0, mat('wood', 0x2f5f86)); quad((0, -7.03, 4.8), (.6, 0, 0), (0, 0, .6), GLASS)
for s in (-1, 1): [quad((s * 4.03, y, 3.4), (0, s * .4, 0), (0, 0, 1), GLASS) for y in (-4, 0, 4)]
box(24, 22, 9, -1, 0, -9, mat('stone', 0x9a8e7a)); box(24.4, .5, 1, -1, -11, 0, W); box(24.4, .5, 1, -1, 11, 0, W); done('chapel', .8)
# gallery cut into the cliff, one 5 m bay: pillars and an arch on the sea side (+x), beams across, slab on top
ST = mat('stone', 0xb0a48e); SL = mat('plaster', 0xb8ae9a, wear=.9)
for s in (-1, 1): box(1.2, .75, 4.6, 11.1, s * 2.125, -.4, ST); box(1.5, .95, .3, 11.1, s * 2.0, 3.9, SL)
for k in range(8):
    a, b = [math.pi * q / 8 for q in (k, k + 1)]; pa, pb = (1.75 * math.cos(a), 4.2 + 1.5 * math.sin(a)), (1.75 * math.cos(b), 4.2 + 1.5 * math.sin(b))
    obj([(x, y, z) for x in (10.55, 11.65) for y, z in (pa, pb, (pb[0], 6.6), (pa[0], 6.6))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6)], ST)
for s in (-1, 1): box(1.1, .75, 2.4, 11.1, s * 2.125, 4.2, ST)
box(23.4, .7, .75, -.2, 0, 5.85, SL); box(24, 5.02, .7, 0, 0, 6.55, SL); box(.5, 5.02, 1.0, 11.9, 0, 6.9, ST); box(1, 5.02, 7.2, -11.2, 0, -.4, ST); box(.8, 5.02, .9, 10.75, 0, -.2, ST); done('gal', 1.3)
# boats: a moored yacht and a fishing boat, waterline at 0
def hull(L, B, H, m, deck, y=0, stern=.75):
    n = 12; V, F = [], []
    for i in range(n + 1): t = i / n; b = B / 2 * (stern + (1 - stern) * math.sin(min(1, t * 2.2) * 1.571)) * (1 - max(0, t - .45) ** 2 * 3.3); z = H * (1 + .35 * t * t); V += [(-b, t * L - L / 2, z), (-b * .72, t * L - L / 2, -.35), (0, t * L * .97 - L / 2, -.8 + .5 * t * t), (b * .72, t * L - L / 2, -.35), (b, t * L - L / 2, z)]
    F = [(i * 5 + j + 5, i * 5 + j + 6, i * 5 + j + 1, i * 5 + j) for i in range(n) for j in range(4)] + [(0, 1, 2, 3, 4)]; obj(V, F, m); obj([v for i in range(n + 1) for v in (V[i * 5], V[i * 5 + 4])], [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(n)], deck).location.z = -.12
WH = mat('plaster', 0xf6f5f0, wear=.1); TK = mat('wood', 0xa8793f, wear=.2); hull(11, 3.4, 1.05, WH, TK); box(1.9, 4.2, .6, 0, .3, .95, WH); quad((-.97, .3, 1.3), (0, -1.6, 0), (0, 0, .14), GLASS); quad((.97, .3, 1.3), (0, 1.6, 0), (0, 0, .14), GLASS); cyl(.09, .06, 14, 0, 1.2, 1, WH, 6); bar((0, 1.1, 2.4), (0, -3.6, 2.3), .12, WH); bar((0, 1, 2.62), (0, -3.5, 2.5), .34, mat('plaster', 0x24527c, wear=.1)); [bar(a, (0, 1.2, 14.8), .04, G) for a in ((0, 5.6, 1.4), (0, -5.4, 1), (-1.6, .8, 1), (1.6, .8, 1))]; done('yacht', 1.4)
hull(7, 2.6, .8, mat('plaster', 0x2f6fa0, wear=.6), TK, stern=.6); box(1.5, 1.7, 1.6, 0, -.6, .6, WH); box(1.8, 2.1, .12, 0, -.6, 2.2, mat('plaster', 0xc0452e, wear=.4)); quad((0, .27, 1.8), (-.6, 0, 0), (0, 0, .3), GLASS); cyl(.05, .04, 3, 0, 1.6, .6, WD, 6); done('boat', 1.6)
# --- the logging road ---
BK, CUT = mat('wood', 0x4a3524, wear=.9), mat('wood', 0xc79a5e, wear=.25)
def log(x, y, z, r, L, along=0):   # lies along x (0) or y (1)
    k = rnd.uniform(.86, 1); o = cyl(r, r * k, L, 0, 0, 0, BK, 9, False); o.rotation_euler = (0, math.pi / 2, 0) if not along else (-math.pi / 2, 0, 0); o.location = (x - L / 2, y, z) if not along else (x, y - L / 2, z)
    for e, q in ((-1, r), (1, r * k)): P = [(math.cos(i / 9 * 6.28319 + (0 if along else 1.571)) * q, math.sin(i / 9 * 6.28319 + (0 if along else 1.571)) * q) for i in range(9)]; V = [(x + e * L / 2, y + a, z + b) if not along else (x + a, y + e * L / 2, z + b) for a, b in P]; obj(V, [tuple(range(9))], CUT)
for j, (n, z) in enumerate(((9, .42), (8, 1.12), (7, 1.82), (6, 2.52), (4, 3.2))):
    for i in range(n): r = rnd.uniform(.3, .42); log(rnd.uniform(-.25, .25), (i - (n - 1) / 2) * .82, z + rnd.uniform(-.04, .04), r, rnd.uniform(9.4, 10.6))
for x in (-3.6, 3.6):
    for y in (-4.1, 4.1): box(.2, .2, 3.4, x, y, -.4, GD)
    box(.4, 8.6, .3, x, 0, -.25, WD)
done('logs', 1.0)
R1 = mat('sheet', 0x7a5646, wear=1); PL = mat('plank', 0x7a5a3c); TR = mat('wood', 0x5a4330); w, d = 34, 13   # open-fronted mill shed, saw line inside
for x in np.arange(-w / 2, w / 2 + .1, w / 6):
    for y in (-d / 2, d / 2): box(.4, .4, 6.2, x, y, -.6, TR)
    bar((x, -d / 2 - 1, 5.6), (x, 0, 8.6), .22, TR); bar((x, d / 2 + 1, 5.6), (x, 0, 8.6), .22, TR); box(.25, d, .3, x, 0, 5.3, TR); bar((x, 0, 5.4), (x, 0, 8.5), .2, TR)
for s in (-1, 1): o = box(w + 2.4, math.hypot(d / 2 + 1.3, 3.35), .12, 0, 0, 0, R1); o.rotation_euler = (-s * math.atan(3 / (d / 2 + 1)), 0, 0); o.location = (0, s * (d / 4 + .6), 7.2)
box(w, .12, 5.6, 0, d / 2, 0, PL); box(.12, d, 5.6, w / 2, 0, 0, PL); box(w, d, .5, 0, 0, -.55, CON); box(12, 1.6, 1, -6, -.5, 0, GD); log(-8, -.5, 1.4, .42, 9); box(2.2, 2.6, 2.4, 1.5, .2, 0, mat('steel', 0x2f5f4a, wear=.8)); cyl(.8, .8, .08, .2, -.5, .9, G, 18).rotation_euler = (math.pi / 2, 0, 0)
for i, x in enumerate((6, 9.4, 12.8)): [box(2.8, 5, .16, x, -2.2 + (i % 2) * 1.6, .1 + j * .26, CUT) for j in range(5 + i)]
bar((-w / 2 - 12, -.5, .4), (-w / 2, -.5, 1.4), .25, TR, 1.6); [box(.3, 1.6, 1.6, -w / 2 - x, -.5, -.9, TR) for x in (4, 9)]; cyl(.5, .42, 15, w / 2 + 2.4, 3, -.5, R1, 12); box(5, 6, 4, w / 2 + 3, 3, -.5, PL); hip(5, 6, 3.5, 1.4, R1, .4, .2, w / 2 + 3, 3); done('mill', .7)
lathe([(5.6, -.6), (5.3, 1.5), (2.7, 12), (2.7, 12.6)], mat('steel', 0x7a4a34, wear=1), 20); lathe([(2.75, 12.6), (2.5, 14), (1.5, 15), (.05, 15.4)], GD, 16)   # waste burner
for z, r in ((3, 4.98), (6, 4.22), (9, 3.48)): cyl(r + .1, r + .04, .25, 0, 0, z, GD, 20, False)
box(2.2, .5, 2.4, 0, -5.25, -.3, GD); bar((14, 0, 3), (3.4, 0, 10.6), .9, G, 1.1); [bar((x, y, -.6), (x, 0, h), .18, GD) for x, h in ((13, 3.6), (8, 7)) for y in (-1.2, 1.2)]; done('burner', .6)
TM = mat('wood', 0x6a4c33, wear=.9); SHG = mat('slate', 0x6a5a48)   # covered bridge, one 5 m bay: portal frame, braces, slatted sides, shingle roof
for s in (-1, 1):
    X = s * 10.9; box(.5, .5, 7.4, X, 2.2, -.6, TM); bar((X, 2.0, .2), (X, -2.4, 6.1), .3, TM); bar((X, -2.4, .2), (X, 2.0, 6.1), .3, TM); box(.45, 5.02, .45, X, 0, 6.2, TM); box(.4, 5.02, .4, X, 0, -.3, TM)
    for z in (.25, .85, 1.45, 2.05): box(.08, 5.02, .42, X + s * .3, 0, z, mat('plank', 0x7a4030, wear=.8))
    for z in (4.75, 5.35): box(.08, 5.02, .42, X + s * .3, 0, z, mat('plank', 0x7a4030, wear=.8))
    bar((X, 2.2, 5), (s * 7.6, 2.2, 7), .28, TM); bar((s * 11.6, 2.2, 6.5), (0, 2.2, 10.4), .32, TM); o = box(math.hypot(12.4, 4.2), 5.02, .14, 0, 0, 0, SHG); o.rotation_euler = (0, s * math.atan(4.2 / 12.4), 0); o.location = (s * 6.1, 0, 8.55)
box(22, .36, .42, 0, 2.2, 6.75, TM); box(.3, .3, 3.4, 0, 2.2, 7.1, TM); bar((0, 2.2, 7.1), (5.6, 2.2, 8.6), .22, TM); bar((0, 2.2, 7.1), (-5.6, 2.2, 8.6), .22, TM); box(.5, 5.02, .3, 0, 0, 10.45, TM); done('bay', 1.0)
for x in (-9.5, -4.8, 0, 4.8, 9.5): bar((x, 0, 0), (x * 1.0, 0, -10), .42, TM)   # trestle bent: 10 m of it, stacked as deep as the ravine
box(21, .5, .5, 0, 0, -.5, TM); box(20, .25, .3, 0, .25, -5.2, TM)
for a, b in ((-9.5, 0), (0, 9.5)): bar((a, .28, -.4), (b, .28, -9.8), .22, TM); bar((b, -.28, -.4), (a, -.28, -9.8), .22, TM)
done('bent', 1.0)
# --- the salt ---
AL = mat('steel', 0xc9cdd0, 0x7a6a58, wear=.28); RS = mat('steel', 0xb5482c, 0x5a4030, wear=.35)   # airliner broken in two on the flat; nose to -x
def body(x0, prof, m, n=18):
    V = [(x0 + x, r * math.cos(q / n * 6.28319), 1.75 + c + r * math.sin(q / n * 6.28319)) for x, r, c in prof for q in range(n)]; o = obj(V, [(j * n + q, j * n + (q + 1) % n, (j + 1) * n + (q + 1) % n, (j + 1) * n + q) for j in range(len(prof) - 1) for q in range(n)], m)
    for f in o.data.polygons: f.use_smooth = True
    return o
fr = [body(-12, [(0, .05, -.35), (.5, .75, -.3), (1.6, 1.35, -.12), (3, 1.62, 0), (6, 1.65, 0), (12, 1.65, 0), (14.2, 1.65, 0)], AL)]; body(-9, [(0, 1.67, 0), (11.1, 1.67, 0)], RS).scale = (1, 1, 1); PARTS[-1].dimensions; bpy.data.objects.remove(PARTS.pop())
for s in (-1, 1):
    for i in range(9): quad((-8 + i * 1.12, s * 1.6, 2.2), (-.2 * s, 0, 0), (0, -s * .06, .26), GLASS)
    quad((-3.4, s * 1.665, 1.55), (-6 * s, 0, 0), (0, 0, .17), RS); quad((-10.35, s * .72, 2.45), (-.32 * s, .3 * -1, 0) if s > 0 else (.32, -.3, 0), (.1, -s * .16, .24), GLASS)
def wing(x, y0, y1, z0, z1, c0, c1, m): V = [(x - c0 * .45, y0, z0), (x + c0 * .55, y0, z0), (x + .6 + c1 * .5, y1, z1), (x + .6 - c1 * .5, y1, z1)]; t = .22; obj([(a, b, c - t) for a, b, c in V] + [(a, b, c + t * .6) for a, b, c in V], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)] if y1 > y0 else [(0, 1, 2, 3), (7, 6, 5, 4), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)], m)
wing(-2.5, -1.2, -13.5, 1.1, .15, 3.6, 1.5, AL); wing(-2.5, 1.2, 6.2, 1.1, .7, 3.6, 2.6, AL); body(-6.6, [(0, .3, -.7), (.5, .62, -.7), (3.4, .55, -.7), (4.4, .15, -.7)], AL, 12).location = (0, -5.2, -.5)
for q in range(3): a = q * 2.094 + .5; bar((-6.6, -5.2, .55), (-6.7, -5.2 + 1.5 * math.cos(a), .55 + 1.5 * math.sin(a)), .1, mat('steel', 0x2a2c2e), .24)
n0 = len(PARTS); body(5, [(0, 1.62, 0), (2, 1.6, .02), (6, .95, .5), (9, .3, .95), (9.3, .1, 1)], AL); V = [(11.6, 0, 2.7), (14.4, 0, 2.9), (15, 0, 7), (13.4, 0, 7)]; obj([(a, -.12, c) for a, b, c in V] + [(a, .12, c) for a, b, c in V], [(0, 1, 2, 3), (7, 6, 5, 4), (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)], RS); wing(12.8, .1, 4.4, 2.8, 2.7, 2.2, 1.1, AL); wing(12.8, -.1, -4.4, 2.8, 2.7, 2.2, 1.1, AL)
for o in PARTS[n0:]: o.rotation_euler = (.16, .05, .42); o.location = (1.6, -2.0, -.35)
for i in range(9): o = box(rnd.uniform(.4, 1.6), rnd.uniform(.3, 1.2), .05, rnd.uniform(1, 7), rnd.uniform(-5, 4), .1, AL); o.rotation_euler = (rnd.uniform(-.4, .4), rnd.uniform(-.4, .4), rnd.random() * 6)
bpy.context.view_layer.update(); done('plane', 1.6)
RW = [mat('steel', 0xd8d4cc, wear=.4), mat('steel', 0xc0402a, wear=.4)]; P3 = [(.55 * math.cos(q * 2.094), .55 * math.sin(q * 2.094)) for q in range(3)]   # 24 m of radio mast, in red and white
for j in range(12):
    M = RW[j // 3 % 2]
    for q in range(3): (a, b), (c, e) = P3[q], P3[(q + 1) % 3]; bar((a, b, j * 2), (a, b, j * 2 + 2), .1, M); bar((a, b, j * 2), (c, e, j * 2 + 2), .06, M); bar((a, b, j * 2), (c, e, j * 2), .06, M)
done('mast', 1.0)
W = mat('steel', 0xd6d2c6, wear=.75); CR = mat('sheet', 0xb4aea0, wear=1)   # salt works: tall shed, silo, conveyor up to the top of a heap
box(22, 13, 9, 0, 0, -.4, CR); box(22.1, 13.1, 1.5, 0, 0, -.4, CON); [box(.12, 13.1, 9, x, 0, -.4, GD) for x in (-11, -5.5, 0, 5.5, 11)]; L = math.hypot(7, 2.6)
for s in (-1, 1): o = box(23, L, .12, 0, 0, 0, mat('sheet', 0x8a5648, wear=1)); o.rotation_euler = (-s * math.atan(2.6 / 7), 0, 0); o.location = (0, s * 3.4, 9.95)
obj([(-11, -6.5, 8.6), (-11, 6.5, 8.6), (-11, 0, 11), (11, -6.5, 8.6), (11, 6.5, 8.6), (11, 0, 11)], [(1, 0, 2), (3, 4, 5)], CR); box(5, .1, 5, -4, -6.56, 0, GD); box(3, .1, 3, 5, -6.56, 0, mat('plank', 0x4f6a78)); [quad((x, -6.56, 6.8), (.9, 0, 0), (0, 0, .5), GLASS) for x in (-8, -4, 0, 4, 8)]
cyl(2.6, 2.6, 13, 15, 2, -.4, W, 18); cyl(2.7, .3, 1.6, 15, 2, 12.6, GD, 18); bar((12, -2, 1), (34, -2, 12.5), 1.2, GD, 1.0)
for x, h in ((18, 4), (25, 7.6), (32, 11.2)): [bar((x + e * 1.2, -2 + y * 1.4, -.5), (x, -2, h), .16, GD) for e in (-1, 1) for y in (-1, 1)]
done('works', .7)
# --- the expressway ---
# pier and pylon stand on z = 0 here, 36 and 30 m under the deck: the dirt in the plaster climbs from 0. Shapes must be closed, or Blender guesses which side is out
box(15, 2.4, 1.5, 0, 0, 33, CON); obj([(-7.5, -1.2, 33), (7.5, -1.2, 33), (7.5, 1.2, 33), (-7.5, 1.2, 33), (-2.4, -1.2, 30), (2.4, -1.2, 30), (2.4, 1.2, 30), (-2.4, 1.2, 30)], [(4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3), (0, 1, 2, 3), (7, 6, 5, 4)], CON); box(4.8, 2.4, 30.5, 0, 0, 0, CON); done('pier', .5)
LW = mat('steel', 0xc4c8ca, wear=.3); NR = 18   # steel hoop over both carriageways
P = [(-math.cos(a) * 11.2, -.4 if k in (0, NR) else 2 + 6.6 * math.sin(a)) for k, a in enumerate([math.pi * k / NR for k in range(NR + 1)])]
for (a, b), (c, e) in zip(P, P[1:]): bar((a, 0, b), (c, 0, e), .34, LW, .5)
done('rib', 1.4)
SW = mat('plaster', 0xe2e0da, wear=.45)   # pylon of the cable-stayed span: an A over the road, legs 14 m apart at the deck
for s in (-1, 1): bar((s * 13.2, 0, 0), (s * 13.2, 0, 32), 2.4, SW, 3.2); bar((s * 13.2, 0, 31), (s * 1.1, 0, 76), 2.0, SW, 3.0)
box(3.6, 3.2, 26, 0, 0, 74, SW); box(26, 2.6, 2.2, 0, 0, 25.8, SW); box(1, 1, 3, 0, 0, 100, GD); done('pylon', .5)
def outward(o):   # Blender cannot tell the front of a single loose patch: it is the side with no wall right behind it
    b = __import__('bmesh').new(); b.from_mesh(o.data)
    for f in b.faces:
        if all(e.is_boundary for e in f.edges) and len(f.edges) == 4 and abs(f.normal.z) < .5:
            c = f.calc_center_median(); n = f.normal; ray = WALLS[o.name].ray_cast(c, -n, .5)[0]
            if ray is None: f.normal_flip()
    b.to_mesh(o.data); b.free()
WALLS = {}
for o in DONE:
    b = __import__('bmesh').new(); b.from_mesh(o.data); [b.faces.remove(f) for f in list(b.faces) if all(e.is_boundary for e in f.edges)]; WALLS[o.name] = __import__('mathutils.bvhtree', fromlist=['BVHTree']).BVHTree.FromBMesh(b); b.free()
exec(src[src.index('# faces nobody'):].replace("bpy.ops.object.mode_set(mode='OBJECT'); cull(o)", "bpy.ops.object.mode_set(mode='OBJECT'); outward(o); cull(o)").replace("'b_road'", "'b_place'").replace('roadside.glb', 'places.glb').replace("assert 'coast' not in", "assert 'old' not in"))
