# Photographs plant scans (Poly Haven, CC0) from 16 sides for the game's view-turning trees. Run: Blender -b -P blender/plants.py -- <folder of models> <outdir> <region> [row]
# With a row number only that plant is rendered, into a scratch file; without one, missing rows are rendered and everything is packed.
# p_<region>.bc3.gz: colour + cut-out. n_<region>.bc3.gz (half size): R, G = surface direction as seen by the camera (right, up), A = how open to the sky each spot is.
# Both are GPU block compression with all mip levels, bottom row first: a quarter of the memory of plain pixels.
import bpy, sys, math, json, gzip, random, numpy as np
from mathutils import Vector, noise
SRC, OUT, REG, *ONLY = sys.argv[sys.argv.index('--') + 1:]; import os, tempfile; TMP = os.path.join(tempfile.gettempdir(), 'plants_%s_%d.npy'); SIDES = 16
# rows of the atlas: (model, object name contains, cell height px, crop: metres up to keep or 0)
SETS = {'wood': [('fir_sapling_medium', '_a_', 1024), ('fir_sapling_medium', '_b_', 1024), ('fir_sapling_medium', '_c_', 1024), ('fern', 0, 512), ('grass_medium_02', 0, 512)],
        'pass': [('fir_sapling_medium', '_a_', 1024), ('fir_sapling_medium', '_b_', 1024), ('fir_sapling_medium', '_c_', 1024), ('searsia_lucida', 0, 512), ('grass_medium_02', 0, 512)],
        'coast': [('island_tree_02', 0, 1024), ('searsia_burchellii', 0, 1024), ('searsia_burchellii', 1, 1024), ('searsia_lucida', 0, 512), ('grass_medium_02', 0, 512)],
        'corniche': [('pine', 0, 512), ('aleppo', 0, 512), ('cypress', 0, 512), ('palm', 0, 512)],  # half size and all grown here; the game lays them on top of p_coast's second mip level, which has the scanned trees, shrub and grass
        'city': [('plane', 0, 1024), ('plane2', 0, 1024)],
        'mesa': [('quiver_tree_01', 0, 1024), ('wild_rooibos_bush', 0, 1024), ('shrub_02', 0, 1024), ('wild_rooibos_bush', 1, 512), ('grass_medium_02', 0, 512)]}
WIDE = 4096 if REG == 'corniche' else 8192; W = WIDE // SIDES; H = sum(r[2] for r in SETS[REG]); COL, NRM = np.zeros((H, WIDE, 4), np.float32), np.zeros((H, WIDE, 4), np.float32); COL[..., 3] = 0; NRM[...] = (.5, .5, 1, 1)
def cutout(m):  # these downloads carry no alpha: needles sit on black
    t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); l = b.inputs['Base Color'].links
    if not l: return
    c = l[0].from_socket; r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .004; r.inputs['From Max'].default_value = .016; g = t.nodes.new('ShaderNodeRGBToBW'); t.links.new(c, g.inputs[0]); t.links.new(g.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs['Alpha'])
def matt(name, lo, hi, scale):  # a plain material mottled between two colours
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; n = t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; r = t.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position, r.color_ramp.elements[1].position = .35, .65
    r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = (*lo, 1), (*hi, 1); t.links.new(n.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], next(q for q in t.nodes if q.type == 'BSDF_PRINCIPLED').inputs['Base Color']); return m
def mesh(name, V, F, mat): me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.materials.append(mat); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def tube(V, F, path, rad, n=14):  # a round stem along a line of points
    b = len(V)
    for (x, y, z), q in zip(path, rad): V += [(x + q * math.cos(k / n * math.tau), y + q * math.sin(k / n * math.tau), z) for k in range(n)]
    F += [(b + i * n + k, b + i * n + (k + 1) % n, b + (i + 1) * n + (k + 1) % n, b + (i + 1) * n + k) for i in range(len(path) - 1) for k in range(n)]
def stilt(keep, seed):  # forest spruce: shade has killed the lower branches, so the crown sits on a tall bare trunk with a few dead stubs
    rn = random.Random(seed); lift = 6.5 + rn.random() * 2.5; V, F = [], []; pts = [(.12 * math.sin(z * .3 + seed), .1 * math.sin(z * .23), z) for z in [i * .4 for i in range(int((lift + 3.4) / .4))]]; tube(V, F, pts, [.21 * (1 - .062 * q[2]) + .16 * math.exp(-q[2] * 2.2) for q in pts])
    for i in range(26): z = 1.4 + rn.random() * lift; a = rn.random() * 6.28; l = .3 + rn.random() * 1.5 * (.4 + z / lift); tube(V, F, [(q * l * math.cos(a), q * l * math.sin(a), z - .25 * q * q * l) for q in (0, .35, .7, 1)], [.028, .02, .013, .005], 5)
    for o in keep: o.location.z += lift; o.scale = [o.scale[0] * .72, o.scale[1] * .72, o.scale[2] * .98]
    tr = mesh('trunk', V, F, matt('bark', (.022, .016, .012), (.085, .066, .05), 9)); tr.location = (keep[0].location.x, keep[0].location.y, 0); return [tr]
def ferns(seed=5):  # nine lady ferns: a ring of arching fronds, each with rows of tapering leaflets
    rn = random.Random(seed); out = []; mats = [matt('f%d' % i, lo, hi, 5) for i, (lo, hi) in enumerate([((.03, .075, .012), (.085, .17, .03)), ((.045, .10, .018), (.12, .21, .04)), ((.12, .12, .025), (.24, .20, .05))])]
    for c in range(9):
        V, F = [], []; q = 0 if c == 0 else .45 + rn.random() * .6; f = c * 2.4; cx, cy, size = q * math.cos(f), q * math.sin(f), rn.uniform(.75, 1.25) * (1.1 - .3 * q)
        for k in range(13):
            a = k / 13 * math.tau + rn.random() * .4; L = size * rn.uniform(.75, 1.1); up = rn.uniform(.55, 1.05); d = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-d.y, d.x, 0)); at = lambda s: Vector((cx, cy, 0)) + d * (L * (.12 * s + .72 * s ** 1.7)) + Vector((0, 0, L * up * (1.25 * s - .82 * s ** 2.4)))
            for j in range(2, 30):
                s = j / 30; w = L * .24 * math.sin(math.pi * min(1, s * .93 + .07)) ** .8 * (1.15 - s * .6); p, n = at(s), at(s + .034)
                for e in (-1, 1): tip = p + side * e * w + (n - p) * 1.3 - Vector((0, 0, w * .28)); m = p.lerp(tip, .45); b = len(V); V += [tuple(p), tuple(m - (n - p) * .32), tuple(tip), tuple(m + (n - p) * .55)]; F.append((b, b + 1, b + 2, b + 3))
        out.append(mesh('fern%d' % c, V, F, mats[2 if rn.random() < .16 else c % 2]))
    return out
def leaves(name, spots, mat, l, w, rn):  # one narrow leaf per spot: where it grows, which way it points
    V, F = [], []
    for p, d in spots: d = (d + Vector([rn.gauss(0, .35) for _ in 'xyz'])).normalized(); s = d.cross(Vector([rn.gauss(0, 1) for _ in 'xyz'])).normalized() * w; k = l * rn.uniform(.6, 1.3); b = len(V); V += [tuple(p), tuple(p + d * k * .5 + s), tuple(p + d * k), tuple(p + d * k * .5 - s)]; F.append((b, b + 1, b + 2, b + 3))
    return mesh(name, V, F, mat)
def ball(rn): return Vector([rn.gauss(0, 1) for _ in 'xyz']).normalized()
def cypress(seed=2):  # a dark flame of upright sprays round a solid heart, split and leaning out here and there
    rn = random.Random(seed); lob = [(rn.random() * math.tau, rn.uniform(1.5, 8), rn.uniform(.10, .34)) for _ in range(22)]
    r = lambda z, a=0: 1.05 * min(1, (z / 1.1) ** .6) * (1 - (z / 10.3) ** 2.1) * (1 + sum(k * math.exp(-((z - h) / .9) ** 2 - (math.sin((a - b) / 2) / .32) ** 2) for b, h, k in lob)) * (1 + .07 * math.sin(z * 2.3 + a)); S = [[], [], []]; V, F = [], []
    for i in range(30000): z = .35 + 9.6 * rn.random() ** .9; a = rn.random() * math.tau; q = max(.03, r(z, a)) * (1 - .34 * rn.random() ** 1.6) * (1 + .16 * rn.random() ** 6); t = rn.random(); S[0 if t < .62 else 1 if t < .92 else 2].append((Vector((q * math.cos(a), q * math.sin(a), z)), Vector((.5 * math.cos(a), .5 * math.sin(a), 1))))
    tube(V, F, [(0, 0, z * .5) for z in range(20)], [max(.02, r(max(.1, z * .5)) * .60) if z > 1 else .13 for z in range(20)], 16)
    return [leaves('a', S[0], matt('a', (.020, .034, .014), (.050, .072, .028), 1.6), .34, .03, rn), leaves('b', S[1], matt('b', (.050, .070, .026), (.090, .108, .042), 1.6), .3, .03, rn), leaves('d', S[2], matt('d', (.075, .062, .034), (.13, .10, .055), 3), .22, .03, rn), mesh('core', V, F, matt('c', (.008, .013, .006), (.016, .024, .010), 4))]
def crown(rn, lobes, boughs, name):  # cushions of needles, each its own green, on boughs; ragged at the edge and open enough to see sky through
    S = [[], [], []]; V, F = boughs; CV, CF = [], []
    for e, R, sq in lobes:
        old = rn.random() < .22
        for i in range(int(1150 * R * R)): d = ball(rn); d.z = abs(d.z) if rn.random() < .72 else d.z; k = rn.random() ** .3 * (1 + .22 * rn.random() ** 5); S[1 if d.z > .25 and rn.random() < .4 else 2 if old and rn.random() < .5 else 0].append((e + Vector((d.x * R * k, d.y * R * k, d.z * R * sq * k)), d + Vector((0, 0, .7))))
        tube(CV, CF, [(e.x, e.y, e.z + z * R * sq * 2) for z in (-.12, 0, .16, .3)], [R * .2, R * .55, R * .45, R * .08], 9)
    return [mesh('trunk', V, F, matt('bark', (.055, .036, .027), (.16, .105, .078), 7)), leaves('a', S[0], matt('a', (.026, .042, .016), (.062, .084, .032), .9), .26, .013, rn), leaves('b', S[1], matt('b', (.066, .088, .034), (.115, .135, .056), .9), .24, .013, rn), leaves('d', S[2], matt('d', (.085, .080, .036), (.14, .115, .058), 2), .24, .013, rn), mesh('core', CV, CF, matt('c', (.010, .017, .007), (.022, .032, .013), 3))]
def pine(seed=7):  # stone pine: a bare leaning trunk that forks, boughs like the ribs of an umbrella, a domed crown in cushions
    rn = random.Random(seed); V, F = [], []; tube(V, F, [(.7 * math.sin(z * .26), .2 * math.sin(z * .5), z) for z in [i * .5 for i in range(13)]], [.31 - .012 * i + .18 * math.exp(-i) for i in range(13)], 12); top = Vector((.7 * math.sin(1.56), .2 * math.sin(3), 6)); L = []
    forks = [top + Vector((1.1 * math.cos(a), 1.1 * math.sin(a), rn.uniform(1, 1.6))) for a in (.4, 2.3, 4.4)]; [tube(V, F, [tuple(top), tuple(top.lerp(f, .5) + Vector((0, 0, -.1))), tuple(f)], [.2, .16, .13], 8) for f in forks]
    for c in range(58):
        q = 4.3 * math.sqrt((c + .4) / 58) * rn.uniform(.86, 1.12); a = c * 2.39996 + rn.uniform(-.2, .2); e = Vector((top.x + q * math.cos(a), top.y + .94 * q * math.sin(a), 9.9 - .105 * q * q + rn.uniform(-.45, .35)))
        if q > 2.2 and rn.random() < .16: continue
        R = rn.uniform(.62, 1.15) * (1.15 - .06 * q); f = min(forks, key=lambda f: (f - e).length); m = f.lerp(e, .55) - Vector((0, 0, .3)); tube(V, F, [tuple(f), tuple(m), tuple(e)], [.09, .055, .02], 6); L.append((e, R, .62))
    return crown(rn, L, (V, F), 'pine')
def aleppo(seed=19):  # Aleppo pine: crooked, its crown in loose clouds one above the other, wind-pulled to one side
    rn = random.Random(seed); V, F = [], []; at = lambda z: Vector((.55 * math.sin(z * .45) + .035 * z * z * .5, .35 * math.sin(z * .7 + 1), z)); tube(V, F, [tuple(at(i * .5)) for i in range(20)], [.27 - .0115 * i + .15 * math.exp(-i) for i in range(20)], 11); L = []
    for c in range(17):
        z = 3.1 + 6.6 * (c / 16) ** .85; a = c * 2.39996 + rn.uniform(-.3, .3); l = rn.uniform(.75, 1.15) * 2.9 * math.sin(math.pi * min(1, .28 + .66 * (c / 16))) ** .9; b = at(z * .93); e = b + Vector((l * math.cos(a) + .5, l * math.sin(a), rn.uniform(.5, 1.1))); m = b.lerp(e, .5) + Vector((0, 0, -.15)); tube(V, F, [tuple(b), tuple(m), tuple(e)], [.09, .06, .02], 6)
        for k in range(4): p = b.lerp(e, rn.uniform(.5, 1.08)) + Vector((rn.gauss(0, .55), rn.gauss(0, .55), rn.uniform(-.1, .5))); L.append((p, rn.uniform(.5, .95), .58))
    return crown(rn, L, (V, F), 'aleppo')
def palm(seed=11):  # date palm: ringed trunk, a fountain of fronds, dead ones hanging under it
    rn = random.Random(seed); V, F = [], []; n = 46; at = lambda z: Vector((.35 * (z / 7) ** 2, .1 * math.sin(z * .6), z)); tube(V, F, [tuple(at(i * 7 / n)) for i in range(n + 1)], [(.24 + .10 * math.exp(-i * .35) + (.05 if i > n - 6 else 0)) * (1.1 if i % 2 else .93) for i in range(n + 1)], 12); top = at(7); out = [mesh('trunk', V, F, matt('bark', (.045, .030, .020), (.17, .125, .085), 8))]; G = [([], []) for _ in range(3)]
    for k in range(62):
        dead = k > 53; a = k * 2.39996; up = rn.uniform(-1.3, -.9) if dead else 1.35 - 1.75 * (k / 54) ** 1.1; L = rn.uniform(1.5, 2) if dead else rn.uniform(2.5, 3.2); d = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-d.y, d.x, 0)); pt = lambda s: top + d * (L * s * math.cos(up * (1 - .35 * s))) + Vector((0, 0, L * (s * math.sin(up) - (.1 if dead else .55) * s * s))); V, F = G[2 if dead else k % 2]
        for j in range(3, 46):
            s = j / 46; p, q = pt(s), pt(s + .02); fw = (q - p).normalized(); w = L * .2 * math.sin(math.pi * min(1, s * .86 + .12)) ** .6
            for e in (-1, 1): tip = p + side * e * w * .85 + fw * w * .75 + Vector((0, 0, w * (.12 - .35 * rn.random()))); m = p.lerp(tip, .4); b = len(V); V += [tuple(p), tuple(m + fw * .03), tuple(tip), tuple(m - fw * .03)]; F.append((b, b + 1, b + 2, b + 3))
        b = len(V); tube(V, F, [tuple(pt(s / 6)) for s in range(7)], [.03, .026, .022, .018, .013, .008, .004], 5)
    return out + [mesh('f%d' % i, *G[i], matt('f%d' % i, lo, hi, 2)) for i, (lo, hi) in enumerate([((.030, .058, .016), (.075, .115, .032)), ((.050, .085, .022), (.11, .15, .045)), ((.13, .085, .035), (.26, .18, .08))])]
def plane(seed=3, wide=3.5, tall=3.9, clear=2.7):  # London plane, the tree of half the world's streets: a mottled trunk, limbs that climb and fork towards the light, leaves in sprays at their ends
    rn = random.Random(seed); lob = [(ball(rn), rn.uniform(.35, .6), rn.uniform(-.36, .20)) for _ in range(18)]; mid = clear + tall * .92; A = []  # the crown is an egg with dents in it; these are the places its twigs try to reach
    while len(A) < 4000:
        d = ball(rn); k = (1 + sum(h * math.exp(-((d - c).length / w) ** 2) for c, w, h in lob)) * rn.random() ** .38; a = Vector((d.x * wide * k, d.y * wide * k, mid + d.z * k * tall * (1.02 if d.z > 0 else .86)))
        if noise.noise(a * .72 + Vector((seed, 0, 0))) > -.13: A.append(tuple(a))  # foliage hangs in masses with sky between them
    A = np.array(A); N = [np.array((.07 * math.sin(z * .8 + seed), .06 * math.sin(z * 1.1), z)) for z in np.arange(0, clear + .3, .15)]; up = [-1] + list(range(len(N) - 1))
    for it in range(230):  # each step, every twig that is nearest to some free place grows a hand's breadth towards it
        if not len(A): break
        Q = np.array(N); far = lambda a, b: np.sqrt(np.maximum(0, (a * a).sum(1)[:, None] + (b * b).sum(1) - 2 * a @ b.T)); D = far(A, Q[9:]); near = D.argmin(1) + 9; dist = D.min(1); pull = {}
        for a, i, e in zip(A, near, dist):
            if e < 4.5: pull[i] = pull.get(i, 0) + (a - Q[i]) / max(e, 1e-6)
        for i, v in pull.items(): back = Q[i] - Q[up[i]]; v = v / max(np.linalg.norm(v), 1e-6) + back / max(np.linalg.norm(back), 1e-6) * .75 + np.array((rn.gauss(0, .16), rn.gauss(0, .16), .10)); N.append(Q[i] + v / np.linalg.norm(v) * .15); up.append(i)
        new = np.array(N[len(Q):]); A = A[far(A, new).min(1) > .27] if len(new) else A
    N = np.array(N); kids = [0] * len(N); area = np.zeros(len(N))
    for i in range(len(N) - 1, 0, -1): area[i] += 1 if not kids[i] else 0; area[up[i]] += area[i]; kids[up[i]] += 1
    R = np.maximum(area, 1) ** (1 / 2.05); R *= .175 / R[4]; V, F = [], []
    for i in range(1, len(N)):
        a, b = Vector(N[up[i]]), Vector(N[i]); ax = (b - a).normalized(); s = ax.cross(Vector((.3, 1, .2))).normalized(); u = ax.cross(s); r0, r1 = [q + .07 * math.exp(-z * 2.4) for q, z in ((min(R[up[i]], R[i] * 1.35), a.z), (R[i], b.z))]; n = 14 if r1 > .06 else 6 if r1 > .02 else 3; c = len(V)
        for p, r in ((a - ax * r0 * .3, r0), (b, r1)): V += [tuple(p + (s * math.cos(k / n * math.tau) + u * math.sin(k / n * math.tau)) * max(r, .004)) for k in range(n)]
        F += [(c + k, c + (k + 1) % n, c + n + (k + 1) % n, c + n + k) for k in range(n)]
    lobe = [(0, 0), (.30, -.16), (.42, .10), (.62, .22), (.38, .42), (.34, .62), (.14, .66), (0, 1), (-.14, .66), (-.34, .62), (-.38, .42), (-.62, .22), (-.42, .10), (-.30, -.16)]; G = [([], []) for _ in range(4)]; heart = Vector((0, 0, mid - tall * .35))  # one leaf: five blunt points, like a maple's
    for i in range(20, len(N)):
        if R[i] > .015: continue
        p0 = Vector(N[i]); out = (p0 - heart).normalized(); tuft = rn.random()
        for _ in range(rn.randint(2, 6) + (6 if not kids[i] else 0)):
            p = p0 + Vector([rn.gauss(0, .13) for _ in 'xyz']); f = (out * .55 + Vector([rn.gauss(0, .5) for _ in 'xyz']) - Vector((0, 0, .35))).normalized(); nrm = (Vector((0, 0, 1)) + out * .55 + Vector([rn.gauss(0, .38) for _ in 'xyz'])); s = f.cross(nrm).normalized(); z = rn.uniform(.09, .175); c = len(q := G[3 if rn.random() < .018 else 0 if tuft < .45 else 1 if tuft < .85 else 2][0])
            q += [tuple(p + s * x * z + f * y * z - Vector((0, 0, abs(x) * z * .25))) for x, y in lobe]; (next(g for g in G if g[0] is q)[1]).append(tuple(range(c, c + len(lobe))))
    tones = [((.030, .058, .012), (.058, .098, .022)), ((.045, .078, .016), (.080, .125, .030)), ((.070, .105, .024), (.112, .155, .044)), ((.16, .13, .03), (.25, .19, .05))]
    print('GREW', len(N), 'twigs', sum(len(g[1]) for g in G), 'leaves'); return [mesh('trunk', V, F, matt('bark', (.060, .055, .040), (.235, .22, .155), 34))] + [mesh('l%d' % i, *G[i], matt('l%d' % i, lo, hi, 2.2)) for i, (lo, hi) in enumerate(tones) if G[i][0]]
GROWN = {'plane': plane, 'plane2': lambda: plane(11, 2.9, 4.4, 3.1), 'fern': ferns, 'pine': pine, 'aleppo': aleppo, 'cypress': cypress, 'palm': palm}
y0 = 0; info = []
for row, (model, pick, ch) in enumerate(SETS[REG]):
    if ONLY and int(ONLY[0]) != row: y0 += ch; continue
    if not ONLY and os.path.exists(TMP % (REG, row)): d = np.load(TMP % (REG, row)); COL[y0:y0 + ch] = d[..., :4]; NRM[y0:y0 + ch] = d[..., 4:]; y0 += ch; continue
    bpy.ops.wm.read_factory_settings(use_empty=True); own = model in GROWN; own or bpy.ops.import_scene.gltf(filepath=f'{SRC}/{model}/{model}.gltf'); sc = bpy.context.scene; own and GROWN[model]()
    ob = sorted([o for o in sc.objects if o.type == 'MESH'], key=lambda o: -o.dimensions.z); keep = ob[:] if own else [o for o in ob if pick in o.name] if isinstance(pick, str) else [ob[min(pick, len(ob) - 1)]]
    print('HAVE', model, [(o.name, [round(v, 2) for v in o.dimensions]) for o in ob][:8])
    if 'grass' in model:  # one blade cluster is too thin to read from a car: plant a clump of all the variants
        rn = random.Random(3); keep = []
        for i in range(80): s = ob[i % len(ob)]; c = s.copy(); sc.collection.objects.link(c); q = rn.random() ** .6 * 1.05; f = rn.random() * 6.28; c.location = (q * math.cos(f), q * math.sin(f), 0); c.rotation_mode = 'XYZ'; c.rotation_euler = (0, 0, rn.random() * 6.28); c.scale = [rn.uniform(.7, 1.6) * (1.1 - .45 * q)] * 3; keep.append(c)
        bpy.context.view_layer.update()
    if 'fir' in model:  # a sapling is see-through: turned copies of itself fill the crown out to a grown tree
        o = keep[0]
        for turn, k in ((1.9, .93), (4.1, .84), (5.3, .7)): c = o.copy(); sc.collection.objects.link(c); c.rotation_mode = 'XYZ'; c.rotation_euler = (0, 0, turn); c.scale = [v * k for v in (1.08, 1.08, 1)]; keep.append(c)
        if REG == 'wood' and row in (1, 2): keep += stilt(keep, row)
        bpy.context.view_layer.update()
    for o in ob:
        if o not in keep: bpy.data.objects.remove(o)
    soft = set() if own else {m['name'] for m in json.load(open(f'{SRC}/{model}/{model}.gltf')).get('materials', []) if m.get('alphaMode', 'OPAQUE') != 'OPAQUE'}
    for m in bpy.data.materials:
        if m.name in soft: cutout(m)
    print('SOFT', model, soft)
    P = [o.matrix_world @ Vector(c) for o in keep for c in o.bound_box]; z0 = min(p.z for p in P); z1 = max(p.z for p in P); co = np.concatenate([np.array([o.matrix_world @ v.co for v in list(o.data.vertices)[::97]]) for o in keep])
    low = co[co[:, 2] < z0 + .06 * (z1 - z0)] if ch == WIDE // 8 else co; low = low if len(low) > 3 else co; cx, cy = np.median(low[:, 0]), np.median(low[:, 1]); rad = float(np.percentile(np.hypot(co[:, 0] - cx, co[:, 1] - cy), 99.7)) * 1.02; tall = (z1 - z0) * 1.01
    w = 2 * rad; h = tall; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h); cam.clip_end = 500; co_ = bpy.data.objects.new('c', cam); sc.collection.objects.link(co_); sc.camera = co_
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 8; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 12; sc.render.film_transparent = True; sc.render.use_persistent_data = True
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d, 'use', True) for d in pr.devices]; sc.cycles.device = 'GPU'
    except Exception as e: print('cpu', e)
    # the cell is filled edge to edge; the game stretches it back to the true size
    sc.render.resolution_x, sc.render.resolution_y = W, ch; sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = ((w / W) / (h / ch), 1) if (w / W) >= (h / ch) else (1, (h / ch) / (w / W))
    cam.sensor_fit = 'VERTICAL'; cam.ortho_scale = h
    vl = sc.view_layers[0]; vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_ambient_occlusion = True; sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = rad * .7
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER' if hasattr(sc.render.image_settings, 'media_type') is False else sc.render.image_settings.file_format
    try: sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    except Exception: pass
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth = '16'
    for k in range(SIDES):
        a = k / SIDES * math.tau; d = Vector((math.cos(a), math.sin(a), 0)); co_.location = Vector((cx, cy, (z0 + z1) / 2)) + d * 60; co_.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); f = f'{bpy.app.tempdir}v.exr'; sc.render.filepath = f; bpy.ops.render.render(write_still=True)
        import OpenImageIO as oiio
        sp = oiio.ImageInput.open(f); layers = {}
        while True:
            s = sp.spec(); px = sp.read_image('float').reshape(s.height, s.width, -1)
            for i, n in enumerate(s.channelnames): layers[n] = px[..., i]
            if not sp.seek_subimage(sp.current_subimage() + 1, 0): break
        sp.close(); g = lambda p, c: next(v for n, v in layers.items() if p in n and n.endswith('.' + c))
        al = np.clip(g('Combined', 'A'), 0, 1); inv = 1 / np.maximum(al, .02); right = Vector((-math.sin(a), math.cos(a), 0)); N = np.dstack([g('Normal', c) for c in 'XYZ']); c = np.dstack([g('Diffuse Color', c) for c in 'RGB']) * inv[..., None]; ao = np.mean([g('Ambient Occlusion', q) for q in 'RGB'], 0) * inv if any('Ambient' in n for n in layers) else al
        nx = (N @ np.array(right)) * inv; nz = N[..., 2] * inv; s_ = np.s_[y0:y0 + ch, k * W:(k + 1) * W]
        if REG == 'city': lo, hi = np.percentile(ao[al > .5], [8, 88]); ao = np.clip((ao - lo) / (hi - lo), 0, 1); c = c * (.55 + .45 * ao[..., None])  # an airy crown still darkens towards its heart
        # bleed colour outwards under the cut-out so edges never pick up black
        m = (al > .3).astype(np.float32); cc, mm = c * m[..., None], m.copy()
        for q in (1, 2, 4, 8, 16):
            for ax in (0, 1): cc = cc + np.roll(cc, q, ax) * .5 + np.roll(cc, -q, ax) * .5; mm = mm + np.roll(mm, q, ax) * .5 + np.roll(mm, -q, ax) * .5
        fill = cc / np.maximum(mm, 1e-4)[..., None]; c = np.where(al[..., None] > .3, c, fill); srgb = np.where(c < .0031, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
        COL[s_][..., :3] = np.clip(srgb, 0, 1); COL[s_][..., 3] = al; NRM[s_][..., 0] = np.clip(nx * .5 + .5, 0, 1); NRM[s_][..., 1] = np.clip(nz * .5 + .5, 0, 1); NRM[s_][..., 2] = np.clip(ao, 0, 1)
    if ONLY: np.save(TMP % (REG, row), np.dstack([COL[y0:y0 + ch], NRM[y0:y0 + ch]]).astype(np.float16))
    info.append([round(1 - (y0 + ch) / H, 4), round(ch / H, 4), round(w, 2), round(h, 2)]); y0 += ch; print('DONE', model, 'fill', round(float(COL[y0 - ch:y0, :, 3].mean()), 2), 'mean', COL[y0 - ch:y0][COL[y0 - ch:y0, :, 3] > .5][:, :3].mean(0).round(2), flush=True)
if ONLY: print('ROW', REG, row, info); sys.exit()
sys.path.insert(0, __import__('os').path.dirname(__file__)); from bc3 import save
save(COL, 'p_' + REG, True, OUT); n = NRM.reshape(H // 2, 2, WIDE // 2, 2, 4).mean((1, 3)); n[..., 3] = n[..., 2]; n[..., 2] = .5; save(n, 'n_' + REG, False, OUT); print('ROWS', REG, info)
