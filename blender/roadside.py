# Roadside buildings and steelwork, modelled here, with dirt, rust and soft sky light baked into one atlas.
# Blender -b -P blender/roadside.py -- models [size] [samples]
# roadside.glb: one mesh per object (front faces +z in the game). b_road.bc3.gz: colour x sky light, A = 0 where there is glass. Guard rail: blender/rail.py.
import bpy, sys, math, os, numpy as np
sys.path.insert(0, os.path.dirname(__file__)); from bc3 import save
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; N = int(A[1]) if len(A) > 1 else 4096; SMP = int(A[2]) if len(A) > 2 else 48
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection; MAT = {}
def lin(h): return [((h >> s & 255) / 255) ** 2.2 for s in (16, 8, 0)] + [1]
def mat(kind, hx, dirt=0x3b3226, wear=.5):
    # kind picks the pattern: plaster, tile, slate, plank, steel, wood, stone, glass
    key = (kind, hx, dirt, wear)
    if key in MAT: return MAT[key]
    m = bpy.data.materials.new(kind); m.use_nodes = True; t = m.node_tree; nd, ln = t.nodes, t.links; nd.clear()
    out = nd.new('ShaderNodeOutputMaterial'); df = nd.new('ShaderNodeBsdfDiffuse'); em = nd.new('ShaderNodeEmission'); em.name = 'mask'; em.inputs[0].default_value = [0 if kind == 'glass' else 1] * 3 + [1]; df.name = 'dif'; ln.new(df.outputs[0], out.inputs[0])
    geo = nd.new('ShaderNodeTexCoord').outputs['Object']
    def noise(scale, det=5, stretch=(1, 1, 1), lo=.35, hi=.65):
        mp = nd.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; ln.new(geo, mp.inputs[0]); n = nd.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = det; ln.new(mp.outputs[0], n.inputs[0])
        r = nd.new('ShaderNodeMapRange'); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; ln.new(n.outputs[0], r.inputs[0]); return r.outputs[0]
    def math_(op, a, b=0, c=0):
        q = nd.new('ShaderNodeMath'); q.operation = op
        for i, v in enumerate((a, b, c)):
            if hasattr(v, 'node'): ln.new(v, q.inputs[i])
            elif i < len(q.inputs): q.inputs[i].default_value = v
        return q.outputs[0]
    def mix(a, b, f, mode='MIX'):
        q = nd.new('ShaderNodeMix'); q.data_type = 'RGBA'; q.blend_type = mode; q.clamp_factor = True
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, 'node'): ln.new(v, q.inputs[i])
            else: q.inputs[i].default_value = v
        return q.outputs[2]
    sep = nd.new('ShaderNodeSeparateXYZ'); ln.new(geo, sep.inputs[0]); X, Y, Z = sep.outputs; c = lin(hx); D = lin(dirt); dark = lambda k: [v * k for v in c[:3]] + [1]
    nor = nd.new('ShaderNodeSeparateXYZ'); ln.new(nd.new('ShaderNodeNewGeometry').outputs['Normal'], nor.inputs[0]); side = math_('GREATER_THAN', math_('ABSOLUTE', nor.outputs[0]), .6)
    along = math_('ADD', math_('MULTIPLY', X, math_('SUBTRACT', 1, side)), math_('MULTIPLY', Y, side)); k = c
    ao = nd.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .5; ao.samples = 8; edge = math_('SUBTRACT', 1, ao.outputs['AO'])
    if kind == 'glass': k = mix([.012, .016, .02, 1], [.09, .10, .10, 1], noise(.9, 2, (1, 1, 2)))
    if kind == 'plaster':
        k = mix(c, dark(.72), noise(.7, 6)); k = mix(k, dark(1.12), noise(6, 8, lo=.45, hi=.75)); k = mix(k, D, math_('MULTIPLY', noise(1.6, 7, (3, 3, .22), .5, .78), .55 * wear))   # rain streaks
        k = mix(k, D, math_('MULTIPLY', math_('SUBTRACT', math_('MULTIPLY', noise(1.3, 6, lo=.2, hi=.7), 1.5), math_('MULTIPLY', Z, .8)), .8))                                         # splashed foot
        k = mix(k, [.30, .24, .19, 1], math_('MULTIPLY', noise(.55, 9, lo=.665, hi=.675), wear))                                                                                        # plaster fallen off
    if kind in ('tile', 'slate'):
        w, h = (.24, .36) if kind == 'tile' else (.30, .24); row = math_('DIVIDE', Y if False else Z, h * .55); u = math_('DIVIDE', along, w); fr = math_('FRACT', row)
        if kind == 'slate': u = math_('ADD', u, math_('MULTIPLY', math_('FLOOR', math_('MULTIPLY', math_('FRACT', math_('MULTIPLY', math_('FLOOR', row), .5)), 2)), .5))
        fu = math_('ABSOLUTE', math_('SUBTRACT', math_('FRACT', u), .5)); wn = nd.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '2D'; cb = nd.new('ShaderNodeCombineXYZ'); ln.new(math_('FLOOR', u), cb.inputs[0]); ln.new(math_('FLOOR', row), cb.inputs[1]); ln.new(cb.outputs[0], wn.inputs['Vector'])
        k = mix(dark(.55), dark(1.35), wn.outputs[0]); sh = math_('MULTIPLY', math_('SUBTRACT', 1, math_('MULTIPLY', math_('POWER', math_('MULTIPLY', fu, 2), 2 if kind == 'tile' else 14), .8)), math_('SUBTRACT', 1, math_('MULTIPLY', math_('POWER', fr, 6), .65)))
        k = mix([0, 0, 0, 1], k, sh); k = mix(k, [.10, .105, .06, 1], math_('MULTIPLY', noise(1.1, 8, lo=.52, hi=.7), .7 * wear))                                                          # lichen
    if kind in ('plank', 'wood'):
        u = math_('DIVIDE', Z if kind == 'plank' else along, .19); wn = nd.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'; ln.new(math_('FLOOR', u), wn.inputs['W'])
        k = mix(dark(.65), dark(1.3), wn.outputs[0]) if kind == 'plank' else mix(dark(.75), c, noise(2))
        k = mix(k, dark(.5), noise(4, 8, (.6, .6, 14) if kind == 'plank' else (14, 14, .5), .45, .7)); k = mix(k, [.33, .32, .30, 1], math_('MULTIPLY', noise(.8, 6, lo=.45, hi=.75), .45 * wear))    # silvered by weather
        if kind == 'plank': k = mix(k, [.012, .01, .008, 1], math_('LESS_THAN', math_('FRACT', u), .09))
        k = mix(k, D, math_('MULTIPLY', math_('SUBTRACT', .8, Z), .4)) if kind == 'plank' else k
    if kind == 'steel':
        k = mix(c, dark(.7), noise(1.2, 6)); k = mix(k, dark(1.25), noise(14, 3, lo=.5, hi=.7)); rust = mix([.16, .055, .02, 1], [.05, .02, .012, 1], noise(5, 8))
        k = mix(k, rust, math_('MULTIPLY', math_('ADD', noise(1.5, 9, (1.6, 1.6, .5), .56, .66), math_('MULTIPLY', edge, 1.1)), wear)); k = mix(k, D, math_('MULTIPLY', noise(2, 6, (4, 4, .3), .5, .8), .4))
    if kind == 'stone':
        v = nd.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = 1.9; ln.new(geo, v.inputs['Vector']); k = mix(dark(.6), dark(1.3), noise(1.7, 3)); k = mix(k, dark(.7), noise(9, 7)); k = mix(k, dark(.3), math_('LESS_THAN', v.outputs[0], .035))
    if kind != 'glass': k = mix(k, D, math_('MULTIPLY', edge, .75))   # dirt gathers in corners
    ln.new(k, df.inputs[0]); MAT[key] = m; return m
PARTS = []
def obj(V, F, m):
    me = bpy.data.meshes.new('p'); me.from_pydata(V, [], F); me.materials.append(m); o = bpy.data.objects.new('p', me); col.objects.link(o); PARTS.append(o); return o
def box(w, d, h, x, y, z, m, rz=0, ry=0, rx=0):   # centre x, y; z is the underside unless it is turned
    X, Y, Z = w / 2, d / 2, h / 2; o = obj([(a * X, b * Y, c * Z) for c in (-1, 1) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], m)
    o.location = (x, y, z + Z); o.rotation_euler = (rx, ry, rz); return o
def bar(a, b, w, m, d=None):   # a beam from a to b
    from mathutils import Vector; a, b = Vector(a), Vector(b); v = b - a; o = box(w, d or w, v.length, 0, 0, 0, m); o.location = (a + b) / 2; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = v.to_track_quat('Z', 'Y'); return o
def cyl(r0, r1, h, x, y, z, m, n=16, cap=True):
    V = [((r0, r1)[k] * math.cos(q / n * 6.28319), (r0, r1)[k] * math.sin(q / n * 6.28319), k * h) for k in (0, 1) for q in range(n)]; F = [(q, (q + 1) % n, (q + 1) % n + n, q + n) for q in range(n)] + ([tuple(range(n, 2 * n))] if cap else [])
    o = obj(V, F, m); o.location = (x, y, z)
    for f in o.data.polygons[:n]: f.use_smooth = True
    return o
def done(name, scale=1):   # weld the parts into one mesh; scale = how much texture it gets
    global PARTS
    bpy.ops.object.select_all(action='DESELECT')
    for o in PARTS: o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[0]; bpy.ops.object.join(); o = bpy.context.object; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.name = o.data.name = name; o['tex'] = scale; PARTS = []; DONE.append(o); return o
DONE = []; GLASS = mat('glass', 0)
def house(name, w, h, d, wall, roof, pitch, shut, kind='plaster', cover='tile', extra=''):
    W = mat(kind, wall); RF = mat(cover, roof); TR = mat('wood', 0xcfc6b4 if kind == 'plaster' else 0x4a3322, wear=.3); SH = mat('wood', shut); ST = mat('stone', 0x8a7f70); GU = mat('steel', 0x6b6f70); cuts = []; body = box(w, d, h, 0, 0, 0, W); rise = w / 2 * pitch
    def window(x, z, s, axis, ww=1.0, hh=1.25, door=False):   # s = which side; axis 'y' = front or back wall, 'x' = gable end
        rz = {('y', -1): 0, ('y', 1): math.pi, ('x', 1): math.pi / 2, ('x', -1): -math.pi / 2}[(axis, s)]; D2 = d / 2 if axis == 'y' else w / 2; ca, sa = math.cos(rz), math.sin(rz)
        def at(bw, bd, bh, lx, ly, lz, m, turn=0): cx, cy = x if axis == 'y' and s < 0 else x, 0; px, py = lx, ly - D2; o = box(bw, bd, bh, 0, 0, lz, m, rz + turn); o.location.x = px * ca - py * sa + (x if axis == 'y' else 0); o.location.y = px * sa + py * ca + (x if axis == 'x' else 0); return o
        cuts.append(at(ww, .44, hh, 0, 0, z, W)); PARTS.remove(cuts[-1])
        if door: at(ww, .06, hh, 0, .17, z, mat('plank' if kind == 'plank' else 'wood', shut)); at(ww + .5, .7, .16, 0, -.35, -.05, ST); at(ww + .9, .9, .08, 0, -.42, z + hh + .28, RF).rotation_euler.x = .18 if rz == 0 else 0; return
        at(ww, .03, hh, 0, .19, z, GLASS)
        for lx in (-ww / 2 + .035, 0, ww / 2 - .035): at(.07, .07, hh, lx, .15, z, TR)
        for lz in (z, z + hh * .55, z + hh - .07): at(ww, .07, .07, 0, .15, lz, TR)
        at(ww + .24, .26, .08, 0, -.06, z - .08, ST if kind == 'plaster' else TR); at(ww + .2, .06, .13, 0, -.02, z + hh, TR)
        if shut and axis == 'y':
            for q in (-1, 1):
                at(.5, .05, hh + .06, q * (ww / 2 + .27), -.045, z - .03, SH)
                for j in range(5): at(.4, .03, .08, q * (ww / 2 + .27), -.08, z + .08 + j * hh / 5.3, SH)
    dx = w * .12; z = .95
    while z < h - .9:
        for s in (-1, 1):
            x = -w / 2 + 1.5
            while x < w / 2 - .8:
                if s > 0 or z > 2 or abs(x - dx) > 1.4: window(x, z, s, 'y')
                x += 2.6
            y = -d / 2 + 1.8
            while y < d / 2 - .8: window(y, z, s, 'x', .9); y += 3.1
        z += 2.8
    window(dx, .1, -1, 'y', 1.1, 2.15, True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in cuts: o.select_set(True)
    bpy.context.view_layer.objects.active = cuts[0]; bpy.ops.object.join(); cut = bpy.context.object; md = body.modifiers.new('c', 'BOOLEAN'); md.object = cut; md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; bpy.context.view_layer.objects.active = body; bpy.ops.object.modifier_apply(modifier='c'); bpy.data.objects.remove(cut)
    box(w + .16, d + .16, 6, 0, 0, -5.9, ST)
    if pitch:
        obj([(-w / 2, y, h) for y in (-d / 2, d / 2)] + [(w / 2, y, h) for y in (-d / 2, d / 2)] + [(0, y, h + rise) for y in (-d / 2, d / 2)], [(0, 2, 4), (3, 1, 5)], W); L = math.hypot(w / 2 + .55, (w / 2 + .55) * pitch); a = math.atan(pitch)
        for s in (-1, 1):
            o = box(L, d + 1.1, .13, 0, 0, 0, RF); o.rotation_euler = (0, s * a, 0); o.location = (s * (w / 4 + .275), 0, h + rise - (w / 4 + .275) * pitch + .1)
            ex, ez = s * (w / 2 + .6), h - .5 * pitch; box(.14, d + 1.1, .12, ex, 0, ez - .06, GU); box(.09, .09, ez, s * (w / 2 + .08), -d / 2 + .25, 0, GU); bar((ex, -d / 2 + .25, ez), (s * (w / 2 + .08), -d / 2 + .25, ez - .45), .09, GU)
            for y in (-1, 1): bar((s * (w / 2 + .55), y * (d / 2 + .5), h - .55 * pitch + .02), (0, y * (d / 2 + .5), h + rise + .02), .05, TR, .24)
        box(.3, d + 1.1, .12, 0, 0, h + rise + .12, RF)
        if kind == 'plank': 
            for y in np.arange(-d / 2 + .4, d / 2, 1.1): bar((-w / 2 - .5, y, h - .5 * pitch - .06), (0, y, h + rise - .06), .12, TR); bar((w / 2 + .5, y, h - .5 * pitch - .06), (0, y, h + rise - .06), .12, TR)
    else:
        for s in (-1, 1): box(w + .24, .3, .5, 0, s * (d / 2 - .03), h - .02, W); box(.3, d, .5, s * (w / 2 - .03), 0, h - .02, W)
        for x in np.arange(-w / 2 + .6, w / 2, 1.05): box(.17, d + 1.1, .17, x, 0, h - .55, mat('wood', 0x5a4028))
    cx, cy = w * .22, d * .2; cz = h + max(0, rise * .35); CH = ST if kind == 'plank' else W; box(.75, .75, rise * .65 + 1.1, cx, cy, cz, CH); box(.95, .95, .12, cx, cy, cz + rise * .65 + 1.1, ST); cyl(.14, .14, .4, cx, cy, cz + rise * .65 + 1.2, mat('tile', 0x8a4a30), 8)
    if 'balcony' in extra: 
        Z = 3.55; dp = 1.15; box(w * .9, dp, .16, 0, -d / 2 - dp / 2, Z - .2, TR if kind == 'plank' else ST); IR = mat('wood', 0x553a26) if kind == 'plank' else mat('steel', 0x26282a)
        for z2 in (.12, .98): box(w * .9, .06, .06, 0, -d / 2 - dp, Z + z2, IR)
        for x in np.arange(-w * .45, w * .451, .22): box(.035, .035, .95, x, -d / 2 - dp, Z, IR)
        for x in (-w * .42, 0, w * .42): bar((x, -d / 2, Z - 1), (x, -d / 2 - dp + .1, Z - .2), .12, TR)
    if 'porch' in extra:
        o = box(w * .8, 2.5, .1, 0, -d / 2 - 1.15, 2.6, mat('steel', 0x8a8f8c, wear=.9)); o.rotation_euler = (.14, 0, 0)
        for x in (-w * .38, 0, w * .38): box(.13, .13, 2.5, x, -d / 2 - 2.2, 0, TR)
        box(w * .84, 2.6, .5, 0, -d / 2 - 1.25, -.42, ST)
    if 'ac' in extra: box(.9, .5, .65, -w * .3, d / 2 + .3, h - 1.2, mat('steel', 0xc8c8c0)); box(1.1, 1.0, .9, w * .25, -d * .2, h + .1, mat('steel', 0xb8b8b2, wear=.8))
    bar((-w * .3, d * .1, h), (-w * .3, d * .1, h + rise * .4 + 2.4), .04, GU)
    for j in range(4): z2 = h + rise * .4 + 1.5 + j * .24; bar((-w * .3 - .4 + j * .06, d * .1, z2), (-w * .3 + .4 - j * .06, d * .1, z2), .025, GU)
    done(name)
house('coast0', 9, 5.6, 7, 0xe2d3b8, 0xa8532f, .45, 0x3f6a62, extra='balcony'); house('coast1', 7, 3.2, 10, 0xeee8da, 0xb05c38, .4, 0x3c5f86); house('coast2', 11, 6, 8, 0xd6a274, 0x9c4a2c, .4, 0x59683c, extra='balcony ac')
house('pass0', 9, 5.4, 9, 0x6b4529, 0x4a484a, .9, 0x3d5a3a, 'plank', 'slate', 'balcony'); house('pass1', 8, 3.4, 10, 0xd6cfc0, 0x565052, .8, 0x6a2f24, 'plaster', 'slate', 'porch')
house('mesa0', 11, 3.6, 8, 0xc48a5e, 0, 0, 0x2f6a72, extra='porch ac'); house('mesa1', 8, 3.2, 7, 0xd8c8b2, 0x8c5238, .3, 0x7a3a26, extra='porch')
G = mat('steel', 0x7c8284, wear=.55); GD = mat('steel', 0x565b5e, wear=.8); WD = mat('wood', 0x5d4632); BL = mat('plank', 0x6a6660); CON = mat('plaster', 0x9a978e, wear=.8)
# billboard: panel centre 7 m up, 12.4 x 4.9 m; braced H posts, catwalk with a rail, lamps on arms
for x in (-4.4, 0, 4.4):
    for y in (.3, .62): box(.34, .05, 13.3, x, y, -4, G)
    box(.05, .3, 13.3, x, .46, -4, G); bar((x, .6, 5), (x, 2.5, -1), .16, G); box(1, 1.1, 4.4, x, .46, -4, CON)
for z in (4.85, 6.2, 7.7, 9.2): box(12.2, .12, .16, 0, .24, z, GD)
for x in np.arange(-6, 6.01, 1.0): box(.1, .1, 4.7, x, .15, 4.65, GD)
box(12.4, .06, 4.9, 0, .1, 4.55, BL)
for z in (4.5, 9.4): box(12.6, .2, .14, 0, .05, z, G)
for x in (-6.24, 6.24): box(.14, .2, 5.0, x, .05, 4.5, G)
box(12.4, .75, .06, 0, -.45, 4.2, GD); box(12.4, .04, .04, 0, -.8, 5.1, G); box(12.4, .04, .04, 0, -.8, 4.7, G)
for x in np.arange(-6.1, 6.11, 1.525): box(.05, .05, .95, x, -.8, 4.2, G)
for x in (-4.4, 0, 4.4): bar((x, .3, 3.6), (x, -.75, 4.2), .1, G)
for x in (-4.5, -1.5, 1.5, 4.5): bar((x, -.5, 4.25), (x, -1.6, 4.55), .06, GD); o = box(.62, .34, .2, x, -1.65, 4.5, GD); o.rotation_euler = (-.7, 0, 0)
done('ad', .8)
# power pole: base 1 m down, cross arm at 8.8
cyl(.17, .115, 10.6, 0, 0, -1.05, mat('wood', 0x6a5440, wear=.8), 10); box(2.6, .13, .15, 0, -.16, 8.75, WD); bar((-.75, -.16, 8.8), (0, -.13, 8.05), .05, G); bar((.75, -.16, 8.8), (0, -.13, 8.05), .05, G); cyl(.27, .27, .85, .34, .05, 7.0, mat('steel', 0x8c9294, wear=.6), 12); box(.2, .2, .1, .16, .05, 7.4, G)
for x in (-1.1, 0, 1.1): cyl(.03, .03, .1, x, -.16, 8.9, G, 6); cyl(.075, .05, .2, x, -.16, 8.98, mat('plaster', 0x6f8f86, wear=0), 8)
done('pole', 1.4)
# water tower: legs from 1.5 m down to 12, tank 12 to 17
TK = mat('plank', 0x6e4e36) ; HO = mat('steel', 0x4a4644, wear=1)
o = cyl(3.6, 3.5, 5, 0, 0, 12, mat('wood', 0x77563c, wear=.9), 28)
for z in (12.3, 13.1, 14, 15, 16.2): cyl(3.64, 3.64, .1, 0, 0, z, HO, 28, False)
cyl(4, .1, 1.8, 0, 0, 17, mat('steel', 0x8a4a34, wear=1), 20); box(6.6, 6.6, .25, 0, 0, 11.75, WD); cyl(.16, .16, 12, 0, 0, -.5, HO, 8)
P4 = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
for a, b in P4: bar((a * 3.0, b * 3.0, -1.6), (a * 2.5, b * 2.5, 11.8), .32, WD); box(.9, .9, 2, a * 3, b * 3, -1.9, CON)
for q in range(4):
    (a, b), (c, d) = P4[q], P4[(q + 1) % 4]
    for z0, z1 in ((.4, 5.6), (5.9, 11.2)):
        r = lambda z: 3.0 - .5 * (z + 1.6) / 13.4
        bar((a * r(z0), b * r(z0), z0), (c * r(z1), d * r(z1), z1), .07, HO); bar((c * r(z0), d * r(z0), z0), (a * r(z1), b * r(z1), z1), .07, HO); bar((a * r(z1), b * r(z1), z1), (c * r(z1), d * r(z1), z1), .2, WD)
for x in (-.22, .22): bar((x, -3.3, -1), (x, -3.72, 17), .05, HO)
for z in np.arange(-.6, 17, .45): box(.44, .04, .04, 0, -3.32 - .42 * (z + 1) / 18, z, HO)
done('tank', .8)
# start / finish gate: two lattice legs and a lattice beam, 22.4 m apart
for s in (-1, 1):
    for a, b in P4: box(.1, .1, 8.6, s * 11.2 + a * .36, b * .36, -.4, GD)
    for j in range(9):
        z = -.3 + j * .93
        for a, b, c, d in ((-1, -1, 1, -1), (1, 1, -1, 1), (-1, 1, -1, -1), (1, -1, 1, 1)): bar((s * 11.2 + a * .36, b * .36, z), (s * 11.2 + c * .36, d * .36, z + .93), .05, GD)
    box(1.3, 1.3, .5, s * 11.2, 0, -.5, CON)
for y in (-.3, .3):
    for z in (6.05, 8.3): box(23.1, .1, .1, 0, y, z, GD)
    for j in range(24): x = -11.4 + j * .95; bar((x, y, 6.1 if j % 2 else 8.35), (x + .95, y, 8.35 if j % 2 else 6.1), .05, GD)
box(22.2, .05, 2.2, 0, -.33, 6.1, GD); done('gate', .7)
# guard-rail post (galvanised channel with a block behind the beam), sign post, lighthouse
GV = mat('steel', 0x9aa1a3, wear=.35); box(.12, .012, 1.35, 0, .06, -.55, GV); box(.012, .12, 1.35, .055, 0, -.55, GV); box(.012, .12, 1.35, -.055, 0, -.55, GV)
box(.13, .17, .3, 0, -.1, .46, mat('wood', 0x4f4a42)); box(.24, .26, .1, 0, 0, -.13, CON); done('post', 6)
for x in (-.55, .55): cyl(.038, .038, 2.9, x, .05, -.8, GV, 8)
box(1.96, .03, 1.0, 0, .045, 1.05, GV); [box(1.7, .05, .06, 0, .06, z, GV) for z in (1.3, 1.8)]; done('chev', 3)
z = 0; WH, RD = mat('plaster', 0xf0ebdf, wear=1), mat('plaster', 0xb23a2c, 0x33241c, 1)
for r0, r1, h, m in ((2.9, 2.5, 6, WH), (2.5, 2.2, 5, RD), (2.2, 1.95, 5, WH), (1.95, 1.75, 4, RD)): cyl(r0, r1, h, 0, 0, z, m, 28, False); z += h
IR = mat('steel', 0x34383c, wear=.9); cyl(1.9, 2.6, .35, 0, 0, 19.7, WH, 28); cyl(2.6, 2.6, .15, 0, 0, 20.05, IR, 28); cyl(1.3, 1.3, .3, 0, 0, 20.2, WH, 16); cyl(1.25, 1.25, .25, 0, 0, 22.5, IR, 16); cyl(1.55, .12, 1.4, 0, 0, 22.75, RD, 16); cyl(.12, .1, .5, 0, 0, 24.1, IR, 8)
for q in range(20):
    a = q * .31416; box(.05, .05, 1.05, math.cos(a) * 2.5, math.sin(a) * 2.5, 20.2, IR); b = a + .31416
    for zz in (20.7, 21.22): bar((math.cos(a) * 2.5, math.sin(a) * 2.5, zz), (math.cos(b) * 2.5, math.sin(b) * 2.5, zz), .045, IR)
for q in range(8): box(.07, .07, 2.3, math.cos(q * .7854) * 1.2, math.sin(q * .7854) * 1.2, 20.3, IR)
for q, z in ((-1.2, 3), (-2.0, 7.5), (-1.2, 12), (-2.0, 16.5)): r = 2.9 - z * .058; box(.7, .16, 1.1, math.cos(q) * r, math.sin(q) * r, z, WH, q + 1.5708); box(.46, .04, .86, math.cos(q) * (r + .08), math.sin(q) * (r + .08), z + .12, GLASS, q + 1.5708)
box(8, 5, 3.4, 6, 0, 0, WH); L = math.hypot(4.5, 1.3)
for s in (-1, 1): o = box(8.8, math.hypot(3, 1.2), .13, 6, s * 1.45, 3.85, mat('tile', 0xa04c30)); o.rotation_euler = (-s * .38, 0, 0)
obj([(2, -2.5, 3.4), (2, 2.5, 3.4), (2, 0, 4.4), (10, -2.5, 3.4), (10, 2.5, 3.4), (10, 0, 4.4)], [(1, 0, 2), (3, 4, 5)], WH)
for x in (4, 6, 8): box(1.2, .1, 1.45, x, -2.52, 1.0, mat('wood', 0x3f6a62)); box(.9, .06, 1.2, x, -2.57, 1.12, GLASS)
done('light', .8)

# faces nobody can ever see (inside walls, under floors) would eat a third of the atlas
from mathutils.bvhtree import BVHTree
from mathutils import Vector
import bmesh; rs = np.random.default_rng(1).normal(size=(24, 3)); DIR = [Vector(v).normalized() for v in rs]
def cull(o):
    b = bmesh.new(); b.from_mesh(o.data); tr = BVHTree.FromBMesh(b); bad = []
    for f in b.faces:
        c = f.calc_center_median(); n = f.normal
        if n.z < -.9 and c.z < -.3: bad.append(f); continue
        for q in [c] + [c.lerp(v.co, k) for v in f.verts for k in (.5, .9)]:
            q = q + n * .004
            if any(tr.ray_cast(q, d if d.dot(n) > 0 else -d)[0] is None for d in DIR): break
        else: bad.append(f)
    gone = set(bad); assert 'coast' not in o.name or any(f not in gone and o.data.materials[f.material_index].name.startswith('glass') for f in b.faces), 'windows lost their glass'
    print('CULL', o.name, len(bad), 'of', len(b.faces)); bmesh.ops.delete(b, geom=bad, context='FACES'); b.to_mesh(o.data); b.free()
# one atlas for everything
for o in DONE:
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); cull(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0, scale_to_bounds=False, correct_aspect=False); bpy.ops.object.mode_set(mode='OBJECT')
    me = o.data; uv = np.empty(len(me.loops) * 2, 'f'); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); me.calc_loop_triangles(); a3 = a2 = 0
    for t in me.loop_triangles: a3 += t.area; p, q, r = uv[list(t.loops)]; a2 += abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2
    uv *= math.sqrt(a3 / a2) * o['tex'] * .01
    for f in me.polygons:   # buried footings get little texture
        if me.materials[f.material_index].name.startswith('stone') and f.area > 20: i = slice(f.loop_start, f.loop_start + f.loop_total); m = uv[i].mean(0); uv[i] = m + (uv[i] - m) * .4
    me.uv_layers[0].data.foreach_set('uv', uv.ravel()); print('MESH', o.name, len(me.loop_triangles), 'tris', round(a3), 'm2')
for o in DONE: o.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, rotate_method='AXIS_ALIGNED', scale=True, margin_method='FRACTION', margin=.0007, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
for i, o in enumerate(DONE): o.location = (i * 60, 0, 0)
bpy.ops.object.duplicate(); bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]; bpy.ops.object.join(); ALL = bpy.context.object   # one object, so one render instead of eighteen
for o in DONE: o.hide_render = True
print('BAKING', flush=True); sc.render.engine = 'CYCLES'; sc.cycles.samples = SMP; sc.cycles.max_bounces = 3
try: P = bpy.context.preferences.addons['cycles'].preferences; P.compute_device_type = 'METAL'; P.get_devices(); [setattr(d, 'use', d.type == 'METAL') for d in P.devices]; sc.cycles.device = 'GPU'
except Exception as e: print('CPU', e)
w = sc.world = bpy.data.worlds.new('w'); w.use_nodes = True; n = w.node_tree.nodes; l = w.node_tree.links; g = n.new('ShaderNodeTexCoord'); s = n.new('ShaderNodeSeparateXYZ'); r = n.new('ShaderNodeMapRange'); r.inputs[1].default_value = -.3; r.inputs[2].default_value = .5; r.inputs[3].default_value = .4; r.inputs[4].default_value = 1.15; l.new(g.outputs['Generated'], s.inputs[0]); l.new(s.outputs[2], r.inputs[0]); l.new(r.outputs[0], n['Background'].inputs[0])
def bake(kind):
    im = bpy.data.images.new(kind, N, N, float_buffer=True); im.generated_color = (0, 0, 0, 0)
    for m in MAT.values(): q = m.node_tree.nodes.new('ShaderNodeTexImage'); q.image = im; m.node_tree.nodes.active = q
    sc.render.bake.margin = 8; bpy.ops.object.bake(type=kind, **({'pass_filter': {'DIRECT', 'INDIRECT', 'COLOR'}} if kind == 'DIFFUSE' else {})); a = np.empty(N * N * 4, 'f'); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(N, N, 4)
c = bake('DIFFUSE'); print('BAKED', sc.cycles.device, flush=True)
for m in MAT.values(): t = m.node_tree; t.links.new(t.nodes['mask'].outputs[0], t.nodes['Material Output'].inputs[0])
sc.cycles.samples = 1; e = bake('EMIT')
rgb = np.clip(c[..., :3], 0, 1); rgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-6) ** (1 / 2.4) - .055); cov = c[..., 3] > 0; print('FILL', round(float(cov.mean()), 2), 'mean', rgb[cov].mean(0).round(2))
rgb[~cov] = rgb[cov].mean(0); a = np.dstack([rgb, np.where(e[..., 3] > 0, (e[..., 0] > .5), 1)]); save(a, 'b_road', False, OUT)
bpy.data.objects.remove(ALL)
for o in DONE: o.select_set(True); o.location = (0, 0, 0); o.data.materials.clear(); o.data.materials.append(bpy.data.materials.get('steel'))
bpy.ops.export_scene.gltf(filepath=f'{OUT}/roadside.glb', use_selection=True, export_yup=True, export_materials='NONE', export_normals=True, export_texcoords=True); print('GLB', os.path.getsize(f'{OUT}/roadside.glb'))
im = bpy.data.images.new('look', N, N); im.pixels.foreach_set(np.dstack([a[..., :3], np.ones((N, N))]).astype('f').ravel()); im.filepath_raw = '/private/tmp/claude-502/s/818078668980/scratchpad/inf/atlas.png' if os.path.isdir('/private/tmp/claude-502/s/818078668980/scratchpad/inf') else f'{OUT}/../atlas.png'; im.file_format = 'PNG'; im.save()
