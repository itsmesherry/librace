# Builds the VANTA F9, the game's open-wheel racer. Run: Blender -b -P blender/formula.py -- <outdir> [--preview dir]
# The painted body is one skin: at every slice along the car the nose, sidepods and engine cover are soft shapes melted together, so no seam breaks a
# reflection. Intakes and cockpit are cut out of it afterwards. Everything else (wings, floor, arms, halo, driver) is lofted on its own. +Y is forward.
import sys, math, os
if 'formula' not in sys.argv: sys.argv.insert(sys.argv.index('--') + 2, 'formula')  # cars.py then lends its tools and builds nothing
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
import cars as C
from cars import obj, sharp, bevel, box, lathe, loft, text, mat, join, apply, MATS
R = C.R; FY, RY = 1.68, -1.78; TYRE = (.305, .405); T = .86; both = (1, -1)
MATS.update({'band': ((.86, .60, .02), 0, .55, 0), 'bmark': ((.86, .60, .02), 0, .55, 0), 'duct': ((.03, .03, .032), .1, .3, 0), 'titan': ((.36, .30, .30), 1, .30, 0), 'nut': ((.75, .07, .02), .6, .3, 0),
 'spokes': ((.045, .045, .048), .8, .30, 0), 'pad': ((.030, .030, .032), 0, .85, 0), 'suit': ((.62, .63, .65), 0, .8, 0), 'glove': ((.55, .06, .02), 0, .8, 0), 'lcd': ((.02, .10, .09), 0, .3, 0), 'helmet': ((.80, .80, .78), 0, .14, 0), 'hstripe': ((.02, .02, .025), 0, .15, 0), 'satin': ((.018, .018, .020), .1, .42, 0), 'wood': ((.10, .065, .035), 0, .7, 0)})

def mono(X, Y):  # smooth curve through points that never overshoots
    o = np.argsort(X); X = np.array(X, float)[o]; Y = np.array(Y, float)[o]; h = np.diff(X); d = np.diff(Y) / h; m = np.zeros(len(X)); m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(X) - 1): m[i] = 0 if d[i - 1] * d[i] <= 0 else 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
    def f(x):
        x = np.clip(x, X[0], X[-1]); i = np.clip(np.searchsorted(X, x) - 1, 0, len(h) - 1); t = (x - X[i]) / h[i]; return (1 + 2 * t) * (1 - t) ** 2 * Y[i] + t * (1 - t) ** 2 * h[i] * m[i] + t * t * (3 - 2 * t) * Y[i + 1] + t * t * (t - 1) * h[i] * m[i + 1]
    return f
def table(rows): ys = [r[0] for r in rows]; fs = [mono(ys, [r[k] for r in rows]) for k in range(1, len(rows[0]))]; return lambda y: [float(f(y)) for f in fs]
span = lambda a, b, n: [a + (b - a) * i / (n - 1) for i in range(n)]
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---- body ---- (y, half width, bottom, top, squareness)
NOSE, POD, HOOP = 2.66, .56, -.10
TUB = table([(2.66, .100, .168, .232, 2.6), (2.45, .118, .165, .278, 2.7), (2.10, .140, .180, .358, 2.8), (1.68, .172, .205, .450, 2.9), (1.20, .218, .200, .548, 3.0), (.85, .255, .160, .612, 3.1), (.50, .290, .090, .642, 3.2), (.0, .315, .066, .650, 3.2), (-.5, .310, .066, .600, 3.0), (-1.0, .250, .066, .480, 2.8), (-1.6, .165, .08, .40, 2.6), (-2.12, .10, .15, .34, 2.4)])
# inner edge, outer edge, bottom, top, squareness
SIDE = table([(.56, .24, .775, .300, .612, 3.4), (.25, .22, .800, .275, .604, 3.3), (-.15, .18, .790, .245, .575, 3.1), (-.6, .12, .715, .215, .505, 2.9), (-1.0, .06, .560, .180, .430, 2.7), (-1.4, .0, .375, .150, .372, 2.5), (-1.8, .0, .225, .150, .335, 2.4), (-2.12, .0, .13, .17, .32, 2.3)])
COVER = table([(-.10, .118, .30, .965, 2.5), (-.35, .150, .30, .965, 2.35), (-.75, .160, .30, .905, 2.25), (-1.2, .138, .28, .780, 2.2), (-1.7, .108, .26, .640, 2.2), (-2.12, .085, .30, .545, 2.2)])
def lip(d, r): return r * (1 - math.sqrt(max(0, 1 - (1 - min(1, max(0, d / r))) ** 2)))  # how much smaller the section is this far behind a rounded front edge
def section(y, m):  # half ring, underside centre -> spine
    def se(x, z, cx, cz, a, b, n): return (((np.abs(x - cx) / a) ** n + (np.abs(z - cz) / b) ** n) ** (1 / n) - 1) * min(a, b)
    def melt(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
    a, z0, z1, n = TUB(y); e = lip(NOSE - y, .055); zc = (z0 + z1) / 2; tub = (0, zc, a - e, (z1 - z0) / 2 - e * .55, n); c = zc if y > 1 else zc + (.36 - zc) * float(ss(1, .6, y))
    pod = cov = None
    if y <= POD: i, o, p0, p1, q = SIDE(y); e = lip(POD - y, .05); pod = ((i + o) / 2, (p0 + p1) / 2, (o - i) / 2 - e, (p1 - p0) / 2 - e, q)
    if y <= HOOP: w, h0, h1, q = COVER(y); e = lip(HOOP - y, .035); cov = (0, (h0 + h1) / 2, w - e, (h1 - h0) / 2 - e, q)
    th = np.linspace(-math.pi / 2, math.pi / 2, 721)[:, None]; rr = np.linspace(1.05, .012, 260)[None]; grow = float(ss(POD, POD - .35, y))
    def f(r):
        x, z = r * np.cos(th), c + r * np.sin(th); v = se(x, z, *tub)
        if pod: v = melt(v, se(x, z, *pod), .02 + .09 * grow)
        if cov: v = melt(v, se(x, z, *cov), .02 + .10 * float(ss(HOOP, HOOP - .3, y)))
        return v
    ins = f(rr) < 0; j = np.argmax(ins, 1); j[~ins.any(1)] = rr.shape[1] - 1; hi = rr[0][np.maximum(j - 1, 0)][:, None]; lo = rr[0][j][:, None]
    for _ in range(26): mid = (hi + lo) / 2; g = f(mid) < 0; lo = np.where(g, mid, lo); hi = np.where(g, hi, mid)
    x, z = (lo * np.cos(th)).ravel(), (c + lo * np.sin(th)).ravel(); x[0] = x[-1] = 0; s = np.hypot(np.diff(x), np.diff(z)); d = np.unwrap(np.arctan2(np.diff(z), np.diff(x))); bend = np.abs(np.diff(d, prepend=d[0])); u = np.concatenate(([0], np.cumsum(s + .035 * np.minimum(bend, .3)))); q = np.linspace(0, u[-1], m + 1)
    return np.interp(q, u, x), np.interp(q, u, z)
def sweep_y(x, y, z):  # intakes lean back: sidepods in plan, the roll hoop in profile
    ax = abs(x); y0 = y; y -= .30 * max(0, ax - .33) * float(ss(-.5, .3, y0)); return y - (.42 * max(0, z - .70) * float(ss(-1.2, -.3, y0)) if y0 <= HOOP else 0)
def rrect(cx, cz, w, h, r, n=5): return [(cx + sx * (w - r) + r * math.cos(a), cz + sz * (h - r) + r * math.sin(a)) for sx, sz, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in [(a0 + i / (n - 1)) * math.pi / 2 for i in range(n)]]
OPEN = [(-.115, .175), (-.06, .222), (.05, .243), (.20, .246), (.36, .232), (.48, .200), (.56, .150), (.60, .085)]  # cockpit edge in plan: y, half width
def body(lo):
    ys = [NOSE - .055 * (1 - math.cos(a)) for a in span(0, math.pi / 2, 4 if lo else 9)] + span(NOSE - .055, POD + .001, 14 if lo else 62)[1:] + [POD - .05 * (1 - math.cos(a)) for a in span(0, math.pi / 2, 4 if lo else 9)] + span(POD - .05, HOOP + .001, 6 if lo else 24)[1:] + [HOOP - .035 * (1 - math.cos(a)) for a in span(0, math.pi / 2, 3 if lo else 7)] + span(HOOP - .035, -2.12, 16 if lo else 66)[1:]
    m = 26 if lo else 112; bm = bmesh.new(); rows = []
    for y in ys:
        X, Z = section(y, m); r = [bm.verts.new((x, sweep_y(x, y, z), z)) for x, z in zip(X, Z)]; rows.append(r + [bm.verts.new((-x, sweep_y(x, y, z), z)) for x, z in list(zip(X, Z))[-2:0:-1]])
    n = len(rows[0])
    for p, q in zip(rows, rows[1:]):
        for k in range(n): bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj('hull', bm, 'paint')
    sb = bmesh.new(); sb.from_mesh(o.data); sb.normal_update(); skin = BVHTree.FromBMesh(sb); sb.faces.ensure_lookup_table()
    e2 = smooth2([(w, y) for y, w in OPEN], 3 if lo else 6); ring = [(v.x, v.y) for v in e2] + [(-v.x, v.y) for v in e2[::-1]]
    cuts = [loft('cut', 'interior', [[(x * k, y, z) for x, y in ring] for z, k in ((.17, .92), (.40, .97), (.66, 1), (1.3, 1.02))], 30)]
    for s in both: cuts.append(loft('cut', 'gap', [[(s * x, y - .30 * max(0, x - .33), z) for x, z in rrect(.548, .487 + g * .2, .180 - g, .083 - g, .055 - g * .3, 3 if lo else 6)] for y, g in ((.75, 0), (.40, .012), (.22, .02))], 30))
    cuts.append(loft('cut', 'gap', [[(x, y - .42 * (z - .70), z) for x, z in rrect(0, .868 - g, .078 - g * .6, .060 - g, .042 - g, 3 if lo else 6)] for y, g in ((.10, 0), (-.18, .005), (-.34, .012))], 30))
    for c in cuts: q = o.modifiers.new('b', 'BOOLEAN'); q.object = c; q.operation = 'DIFFERENCE'; q.solver = 'MANIFOLD'; q.material_mode = 'TRANSFER'
    apply(o); [bpy.data.objects.remove(c) for c in cuts]; me = o.data
    for p in me.polygons: p.use_smooth = True
    sharp(o, 30); me = o.data; N = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); pi = next(i for i, k in enumerate(me.materials) if k.name == 'paint')
    for p in me.polygons:  # the cuts leave slivers: shade the skin from the surface it was cut out of
        if p.material_index != pi: continue
        for l in p.loop_indices:
            v = me.vertices[me.loops[l].vertex_index].co; fi = skin.find_nearest(v)[2]; w = [1 / ((v - q.co).length + 1e-5) ** 2 for q in sb.faces[fi].verts]; n = sum((q.normal * k for q, k in zip(sb.faces[fi].verts, w)), Vector()).normalized()
            if n.dot(p.normal) > .8: N[l] = n
    me.normals_split_custom_set(N); sb.free(); return o, skin
def smooth2(P, k, closed=False):  # Catmull-Rom through 2D or 3D points
    P = [Vector(p) for p in P]; n = len(P); g = (lambda i: P[i % n]) if closed else (lambda i: P[min(n - 1, max(0, i))]); L = []
    for i in range(n if closed else n - 1): a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2); L += [.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3) for u in [j / k for j in range(k)]]
    return L if closed else L + [P[-1]]

# ---- parts ----
def tube(name, m, pts, w, h=None, seg=12, up=(0, 0, 1), deg=50):  # bar through points; w and h may change along it
    rows = []; h = h or w; n = len(pts); at = lambda v, i: v(i / (n - 1)) if callable(v) else v; pts = [Vector(p) for p in pts]
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized(); a = t.cross(Vector(up)).normalized(); c = a.cross(t); rows.append([p + a * at(w, i) * math.cos(q / seg * math.tau) + c * at(h, i) * math.sin(q / seg * math.tau) for q in range(seg)])
    return loft(name, m, rows, deg)
def arm(m, p, q, chord=.030, th=.010, n=8):  # wing-shaped suspension arm, long side along the car
    p, q = Vector(p), Vector(q); d = (q - p).normalized(); f = Vector((0, 1, 0)); f = (f - d * f.dot(d)).normalized(); u = d.cross(f); return loft('arm', m, [[v + f * chord * math.cos(a) + u * th * math.sin(a) for a in [i / n * math.tau for i in range(n)]] for v in (p, p + (q - p) * .5, q)], 70)
def foil(k, tau=.11, camber=.10):  # wing section upside down: hollow side up. (back, up) per unit of chord
    ts = [(1 - math.cos(i / k * math.pi)) / 2 for i in range(k + 1)]; th = lambda t: 5 * tau * (.2969 * math.sqrt(t) - .126 * t - .3516 * t * t + .2843 * t ** 3 - .1015 * t ** 4) + .003; cl = lambda t: -camber * 4 * t * (1 - t)
    return [(t, cl(t) + th(t)) for t in ts] + [(t, cl(t) - th(t)) for t in ts[::-1]]
def wing(name, m, st, k=10, tau=.11, camber=.10):  # st: x, y and z of the leading edge, chord, angle in degrees
    F = foil(5 if C.LO else k, tau, camber); o = []
    for s in both:
        rows = []
        for x, y, z, c, a in st: a = math.radians(a); rows.append([(s * x, y - c * (t * math.cos(a) - h * math.sin(a)), z + c * (t * math.sin(a) + h * math.cos(a))) for t, h in F])
        o.append(loft(name, m, rows, 40))
    return o
def plate(name, m, outline, xf, th=.012, k=5):  # thin shaped sheet; outline in (y, z), xf gives how far out each point stands
    L = smooth2(outline, 2 if C.LO else k, True); c = sum(L, Vector((0, 0))) / len(L); o = []; n = len(L)
    for s in both:
        bm = bmesh.new(); F = []; ks = (1, .5) if C.LO else (1, .985, .8, .55, .3)
        for off in (th / 2, -th / 2):
            vs = [[bm.verts.new((s * (xf(*(c + (q - c) * j)) + off * (.45 if j == 1 else 1)), *(c + (q - c) * j))) for q in L] for j in ks]; h = bm.verts.new((s * (xf(*c) + off), *c)); F.append(vs[0])
            for p, q in zip(vs, vs[1:]): [bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i])) for i in range(n)]
            [bm.faces.new((vs[-1][i], vs[-1][(i + 1) % n], h)) for i in range(n)]
        [bm.faces.new((F[0][i], F[0][(i + 1) % n], F[1][(i + 1) % n], F[1][i])) for i in range(n)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj(name, bm, m), 38))
    return o
def onto(skin, x, y): h = skin.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1))); return h[0].z if h[0] else None
def seam(skin, pts, w=.0035, side=0, m='gap'):  # shut line lying on the skin. pts: (x, y) from above, or (y, z) from one side
    rows = []
    for a, b in pts:
        p, n = (skin.ray_cast(Vector((3 * side, a, b)), Vector((-side, 0, 0))) if side else skin.ray_cast(Vector((a, b, 3)), Vector((0, 0, -1))))[:2]
        if p: rows.append((p, n))
    out = []
    for i, (p, n) in enumerate(rows): t = (rows[min(i + 1, len(rows) - 1)][0] - rows[max(i - 1, 0)][0]).normalized(); e = n.cross(t).normalized() * w / 2; out.append([p - e - n * .003, p - e + n * .0014, p + e + n * .0014, p + e - n * .003])
    return [loft('seam', m, out, 60)] if len(rows) > 1 else []
def oval(n, sq=1): return [(math.copysign(abs(math.cos(t)) ** sq, math.cos(t)), math.copysign(abs(math.sin(t)) ** sq, math.sin(t))) for t in [i / n * math.tau for i in range(n)]]

def front_wing():
    lo = C.LO; o = []; xs = span(.0, .955, 6 if lo else 22); sw = lambda x: 2.655 - .20 * x ** 1.6; lift = lambda x: .030 * math.exp(-(x / .22) ** 2) + .018 * float(ss(.75, .955, x)); c0 = lambda x: .205 + .02 * x
    el = [('carbon', [(x, sw(x), .092 + lift(x), c0(x), 5) for x in xs])]; y, z = (lambda x: sw(x) - c0(x) * .90), (lambda x: .092 + lift(x) + .026)
    for m, ch, an, x0 in (('carbon', lambda x: .135 + .015 * x, lambda x: 15 + 5 * x, .085), ('paint', lambda x: .118 + .020 * x, lambda x: 24 + 9 * x, .095), ('paint', lambda x: .085 + .045 * float(ss(.1, .7, x)), lambda x: 32 + 14 * x, .105)):
        el.append((m, [(x, y(x), z(x), ch(x), an(x)) for x in span(x0, .955, 5 if lo else 20)]))
        y, z = (lambda x, y=y, ch=ch, an=an: y(x) - ch(x) * math.cos(math.radians(an(x))) * .90), (lambda x, z=z, ch=ch, an=an: z(x) + ch(x) * math.sin(math.radians(an(x))) + .014)
    for m, st in el: o += wing('fw', m, st, tau=.085)
    ex = lambda y, z: .957 + .030 * max(0, (2.42 - y) / .36) ** 2 + .020 * max(0, (z - .16) / .16) ** 2
    o += plate('fend', 'paint', [(2.60, .058), (2.45, .055), (2.25, .055), (2.07, .060), (2.035, .10), (2.035, .22), (2.065, .300), (2.14, .325), (2.26, .312), (2.42, .272), (2.56, .222), (2.635, .165), (2.645, .095)], ex, .010)
    for s in both:
        o.append(loft('foot', 'carbon', [[(s * (ex(y, .06) + a), y, .055 + b) for a, b in ((-.02, .0), (-.02, .006), (w, .012 + w * .3), (w, .006 + w * .3))] for y, w in ((2.60, .004), (2.5, .024), (2.3, .036), (2.06, .034))], 40))
        o.append(loft('npyl', 'carbon', [[(s * (.075 + a), y, z) for a, y in ((-.006, 2.60), (.006, 2.60), (.006, 2.47), (-.006, 2.47))] for z in (.108, .190)], 60))
        if not lo:
            o.append(loft('dive', 'carbon', [[(s * (ex(y, z) + a), y, z + b) for a, b in ((-.01, 0), (-.01, .005), (w, .008), (w, .003))] for y, z, w in ((2.42, .135, .004), (2.32, .150, .030), (2.20, .182, .040), (2.12, .215, .034))], 40))
            o += [box('slotg', 'chrome', (.004, .055, .028), (s * x, 2.655 - .20 * x ** 1.6 - .195 - j * .115, .125 + j * .040), (-.35 - .1 * j, 0, 0), 0) for x in (.33, .60, .80) for j in range(3)]
    return o
def floor():
    lo = C.LO; o = []; E = mono([.74, .66, .52, .32, 0, -.6, -1.10, -1.30, -1.42, -1.60, -2.30], [.30, .46, .66, .775, .815, .815, .800, .720, .585, .540, .530]); ZB = mono([.74, .4, -1.5, -1.8, -2.32], [.075, .045, .045, .070, .255]); rows = []
    for y in span(.74, -2.32, 18 if lo else 70):
        w, z = float(E(y)), float(ZB(y)); curl = .030 * float(ss(.5, .2, y)) * float(ss(-1.35, -1.1, y)); up = [(0, 0), (.90, 0), (.965, curl * .35), (1, curl)]; rows.append([(u * w, y, z + h + .020) for u, h in up] + [(u * w, y, z + h + (.012 if u == 1 else 0)) for u, h in up[::-1]])
    for s in both: o.append(loft('floor', 'carbon', [[(s * x, y, z) for x, y, z in r] for r in rows], 35))
    o.append(box('plank', 'wood', (.30, 2.5, .018), (0, -.50, .037), bev=0)); sheet = lambda n, st: loft(n, 'carbon', [[(s * (x - .004), y, a), (s * (x + .004), y, a), (s * (x + .004), y, b), (s * (x - .004), y, b)] for x, y, a, b in st], 40)
    for s in both:
        for i, x in enumerate((.34, .45, .56)): o.append(sheet('fence', [(x + d, y - i * .06, .05, z - i * k) for y, d, z, k in ((.80, -.02, .10, 0), (.70, .0, .20, .02), (.58, .035, .235, .025), (.44, .09, .215, .02))]))
        for x in (.14, .30, .44): o.append(sheet('strake', [(x, -1.72, .035, .07), (x, -2.0, .070, .15), (x, -2.32, .165, .262)]))
        o.append(sheet('dwall', [(.531, -1.62, .035, .10), (.531, -1.9, .04, .15), (.531, -2.15, .09, .24), (.531, -2.36, .16, .31)]))
        if not lo:  # floor-edge wing, held off the floor by little brackets
            o.append(loft('fedge', 'carbon', [[(s * (.838 + w * a), y, .070 + b) for a, b in ((-.018, .010), (.0, .016), (.022, .020), (.022, .016), (0, .011), (-.018, .005))] for y, w in ((.18, .3), (.05, 1), (-.4, 1), (-.95, 1), (-1.05, .5))], 40)); o += [box('br', 'carbon', (.03, .004, .022), (s * .822, y, .072), bev=0) for y in span(.05, -.9, 6)]
        o += [box('rad', 'grille', (.36, .006, .17), (s * .548, .305, .49), (0, 0, s * -.29), 0), loft('vane', 'carbon', [[(s * x, .51 - .30 * (x - .33) + a, .489 + b) for a, b in ((.018, 0), (.004, .006), (-.10, 0), (.004, -.006))] for x in span(.37, .725, 5)], 60)]  # radiator and a splitter in the intake
    # gearbox tail, exhaust, rain light
    o.append(loft('crash', 'carbon', [[(a * w, y, z + b * h) for a, b in oval(8 if lo else 20, .6)] for y, w, h, z in ((-1.95, .085, .10, .30), (-2.2, .070, .085, .325), (-2.45, .058, .075, .345), (-2.60, .052, .072, .350))], 40))
    o += [box('rlh', 'black', (.108, .03, .150), (0, -2.607, .352), bev=.008), box('rlb', 'tdim', (.092, .01, .134), (0, -2.620, .352), bev=.003)]
    o += [box('rl', 'tail', (.080, .01, .120), (0, -2.624, .352), bev=0)] if lo else [box('rl', 'tail', (.0215, .010, .0165), (x * .0275, -2.625, .352 + z * .0225), bev=.003) for x in (-1, 0, 1) for z in (-2.5, -1.5, -.5, .5, 1.5, 2.5)]
    ex = lambda y: .478 + (-2.0 - y) * .16; pipe = lambda m, st: loft('exh', m, [[(r * a, y, ex(y) + r * b) for a, b in oval(14 if lo else 40)] for y, r in st], 40)
    o += [pipe('titan', [(-1.98, .066), (-2.24, .066), (-2.300, .068), (-2.306, .062), (-2.300, .058), (-2.2, .056)]), pipe('gap', [(-2.10, .0565), (-2.24, .0565)])]
    if not lo:
        for s in both: o.append(tube('waste', 'titan', [(s * .075, -2.0, .43), (s * .078, -2.12, .435), (s * .078, -2.23, .45)], .021, seg=16))
        for i in range(4): o.append(lathe('ring', 'disc', [(-.003, .0665), (-.003, .069), (.003, .069), (.003, .0665)], 40, 'y')); o[-1].data.transform(Matrix.Translation((0, -2.05 - i * .05, ex(-2.05 - i * .05))))
    return o
def rear_wing():
    lo = C.LO; o = []; W = .515; X = span(0, W, 4 if lo else 12); curve = lambda x: .018 * (x / W) ** 2
    o += wing('rw', 'carbon', [(x, -2.275 - .02 * (x / W) ** 2, .748 + curve(x), .255, 11) for x in X], 14, .10, .12); o += wing('rf', 'paint', [(x, -2.515, .822 + curve(x) * .7, .165, 48) for x in X], 14, .085, .11)
    ex = lambda y, z: .520 - .062 * float(ss(.66, .36, z)) + .006 * math.sin(min(1, max(0, (z - .66) / .3)) * math.pi)
    o += plate('rend', 'paint', [(-2.24, .700), (-2.25, .800), (-2.31, .905), (-2.42, .965), (-2.56, .985), (-2.685, .980), (-2.70, .930), (-2.695, .800), (-2.665, .660), (-2.60, .540), (-2.535, .400), (-2.45, .270), (-2.33, .225), (-2.23, .245), (-2.20, .330), (-2.225, .500)], ex, .013, 4)
    for s in both:
        yb = mono([.52, .54, .66, .80, .93], [-2.592, -2.600, -2.665, -2.695, -2.70]); o.append(loft('tl', 'tail', [[(s * (ex(-2.65, q) + a), float(yb(q)) + b, q) for a, b in ((-.006, .010), (.006, .010), (.006, -.005), (-.006, -.005))] for q in span(.54, .82, 3 if lo else 9)], 40))  # light strips down the trailing edges
        if not lo: o += [box('gill', 'gap', (.0155, .115 - j * .012, .007), (s * ex(-2.36, .90), -2.40 + j * .004, .935 - j * .022), (-.10, 0, 0), .001) for j in range(4)]
    B = span(0, .47, 3 if lo else 9); o += wing('beam', 'carbon', [(x, -2.235, .372 + .03 * (x / .47) ** 2, .125, 16) for x in B], tau=.08); o += wing('beam', 'carbon', [(x, -2.345, .425 + .03 * (x / .47) ** 2, .100, 36) for x in B], tau=.08)
    o.append(loft('pylon', 'carbon', [[(a * .011, y + b * c, z) for a, b in ((-1, .3), (-.6, 1), (0, 1.15), (.6, 1), (1, .3), (1, -.5), (0, -1), (-1, -.5))] for y, z, c in smooth2([(-2.02, .50, .080), (-2.10, .62, .065), (-2.13, .74, .060), (-2.20, .835, .060), (-2.34, .868, .070)], 1 if lo else 5)], 60))
    o.append(loft('drs', 'paint', [[(a * w, y, .885 + b * h) for a, b in oval(8 if lo else 18)] for y, w, h in ((-2.27, .006, .006), (-2.30, .018, .018), (-2.38, .026, .024), (-2.50, .020, .020), (-2.60, .008, .010))], 60)); return o
def suspension():
    lo = C.LO; o = []; a = lambda s, p, q, c, t: o.append(arm('carbon', (s * p[0], *p[1:]), (s * q[0], *q[1:]), c, t, 6 if lo else 14))
    for s in both:
        for p, q in (((.12, 1.98, .345), (.70, 1.73, .475)), ((.18, 1.34, .500), (.70, 1.67, .475)), ((.11, 1.95, .215), (.70, 1.73, .195)), ((.20, 1.22, .235), (.70, 1.66, .195))): a(s, p, q, .034, .011)
        a(s, (.13, 2.04, .300), (.70, 1.86, .325), .024, .009); a(s, (.66, 1.68, .225), (.165, 1.60, .435), .020, .014)
        for p, q in (((.10, -1.42, .44), (.62, -1.76, .485)), ((.08, -2.02, .42), (.62, -1.82, .485)), ((.12, -1.36, .20), (.62, -1.74, .195)), ((.08, -2.08, .23), (.62, -1.83, .195)), ((.62, -1.95, .30), (.09, -2.10, .28))): a(s, p, q, .032, .011)
        a(s, (.13, -1.50, .22), (.60, -1.74, .46), .018, .013); o.append(tube('shaft', 'barrel', [(s * .08, -1.79, .335), (s * .35, -1.79, .34), (s * .62, -1.78, .345)], .022, seg=8 if lo else 20))
    return o
def cabin(skin):
    lo = C.LO; o = []; hx, hy, hz = 0, .085, .752; seg = (12, 8) if lo else (44, 30)
    edge = smooth2([(w, y) for y, w in OPEN], 2 if lo else 5); rim = [(v.x, v.y) for v in edge] + [(-v.x, v.y) for v in edge[::-1]]; pts = [(x * 1.01, y, z + .001) for x, y in rim for z in [onto(skin, x * 1.05 + math.copysign(.004, x), y + (.012 if y > .5 else 0))] if z and z < .72]
    o.append(tube('rim', 'pad', pts, .0085, .0065, 6 if lo else 10))
    # headrest: padded horseshoe round the helmet
    U = smooth2([(.200, .30), (.212, .16), (.205, .02), (.170, -.075), (.085, -.112), (0, -.118)], 2 if lo else 6); U = U + [Vector((-v.x, v.y)) for v in U[-2::-1]]
    o.append(tube('rest', 'pad', [(v.x * .93, v.y, .668 + .05 * float(ss(.2, -.1, v.y))) for v in U], .028, lambda t: .045 + .02 * math.sin(t * math.pi), 8 if lo else 14))
    def ball(n, m, r, keep=None):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg[0], v_segments=seg[1], radius=r)
        if keep: bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES')
        bm.transform(Matrix.Translation((hx, hy, hz)) @ Matrix.Diagonal((.90, 1.10, 1, 1))); o.append(obj(n, bm, m))
    ball('helmet', 'helmet', .128); ball('vis2', 'hstripe', .1292, lambda c: c.y > .008 and -.032 < c.z < .050); ball('visor', 'chrome', .1300, lambda c: c.y > .020 and -.022 < c.z < .040); ball('hs', 'hstripe', .1290, lambda c: abs(c.x) < .030 and c.z > .05); ball('hb', 'glove', .1288, lambda c: -.075 < c.z < -.050)
    if not lo: ball('hs2', 'glove', .1290, lambda c: .036 < abs(c.x) < .046 and c.z > .05); o.append(box('hsp', 'helmet', (.10, .05, .012), (hx, hy - .118, hz + .062), (.5, 0, 0), .005)); o += [box('hv', 'gap', (.022, .006, .006), (x, hy + .128, hz - .070), bev=0) for x in (-.03, 0, .03)]
    o += [box('chin', 'helmet', (.13, .07, .06), (hx, hy + .095, hz - .068), (.25, 0, 0), .025), box('torso', 'suit', (.40, .22, .40), (0, .02, .46), (.35, 0, 0), .07), box('hans', 'black', (.20, .10, .05), (0, .055, .642), (.3, 0, 0), .02)]
    for s in both:
        o.append(box('belt', 'glove', (.046, .012, .30), (s * .075, .165, .52), (.42, 0, 0), .003)); o.append(tube('leg', 'suit', [(s * .09, .18, .30), (s * .10, .55, .42), (s * .08, .9, .30)], .065, seg=6 if lo else 12))
        o.append(tube('arm', 'suit', smooth2([(s * .185, .06, .60), (s * .215, .20, .52), (s * .185, .34, .515), (s * .135, .44, .545)], 2 if lo else 6), lambda t: .050 - .014 * t, seg=8 if lo else 18))
        c = Vector((s * .500, .800, .728)); shape = lambda n, m, st: loft(n, m, [[(c.x + a * w, c.y + y, c.z + b * h) for a, b in rrect(0, 0, 1, 1, .45, 3 if lo else 6)] for y, w, h in st], 50)  # mirrors on stalks
        o += [shape('mirror', 'paint', ((.055, .035, .010), (.046, .062, .020), (.022, .083, .031), (-.010, .090, .035), (-.030, .090, .035))), shape('mrim', 'black', ((-.028, .091, .036), (-.034, .091, .036))), box('mface', 'mirror', (.166, .003, .056), (c.x, c.y - .0350, c.z), bev=0)]
        o += [arm('carbon', (s * .245, .84, .592), (s * .44, .815, .712), .020, .006, 6 if lo else 12), arm('carbon', (s * .50, .47, .585), (s * .515, .795, .702), .016, .005, 6 if lo else 12)]
    return o
def steer():  # the wheel in the driver's hands, its own object: x right, z up, facing back, centred on the column
    lo = C.LO; o = [bevel(loft('sw', 'carbon', [[(x, y, z) for x, z in smooth2([(.105, .055), (.06, .062), (-.06, .062), (-.105, .055), (-.118, .0), (-.100, -.055), (-.05, -.070), (.05, -.070), (.100, -.055), (.118, 0)], 1 if lo else 4, True)] for y in (.012, -.010)], 40), .003)]
    def knob(m, prof, seg, x, z): q = lathe('btn', m, prof, seg, 'y'); q.data.transform(Matrix.Translation((x, -.010, z)) @ Matrix.Rotation(math.pi, 4, 'Z')); o.append(q)
    for s in both:
        o.append(tube('grip', 'pad', smooth2([(s * .108, 0, .062), (s * .130, 0, .045), (s * .138, 0, .0), (s * .130, 0, -.045), (s * .104, 0, -.066)], 2 if lo else 6), .0165, .014, 8 if lo else 16, up=(0, 1, 0))); o.append(box('glove', 'glove', (.050, .062, .078), (s * .134, .004, .006), (0, s * .15, 0), .022))
        if lo: continue
        o += [box('fing', 'glove', (.030, .017, .0165), (s * .128, -.022, .032 - j * .0185), (0, 0, s * .3), .007) for j in range(4)] + [box('thumb', 'glove', (.040, .018, .018), (s * .108, -.018, .038), (0, s * .5, s * .2), .008), box('pad', 'chrome', (.055, .003, .050), (s * .098, .026, .0), bev=.001)]
        for j, m in enumerate(('caliper', 'band', 'white', 'amber')): knob(m, [(-.002, .0075), (.005, .0070), (.006, .0055), (.006, .0001)], 14, s * (.074 + .012 * (j % 2)), .038 - j * .026)
    for x in () if lo else (-.034, 0, .034): knob('black', [(0, .0125), (.007, .0120), (.009, .010), (.009, .0001)], 18, x, -.047); o.append(box('tick', 'white', (.002, .002, .009), (x, -.0195, -.043), bev=0))
    o.append(box('lcd', 'black', (.106, .006, .066), (0, -.011, .010), bev=.002)); return o
def halo():
    lo = C.LO; k = 2 if lo else 8; P = smooth2([(.292, -.045, .650), (.298, .00, .700), (.300, .12, .800), (.288, .28, .848), (.235, .44, .862), (.135, .575, .858), (.0, .635, .852)], k); P += [Vector((-v.x, v.y, v.z)) for v in P[-2::-1]]; o = [tube('halo', 'satin', P, .0265, .0215, 8 if lo else 20)]
    o.append(loft('pillar', 'satin', [[(a * .5 * w, y + b * c, z) for a, b in ((-1, .1), (-.7, .7), (0, 1), (.7, .7), (1, .1), (.6, -.6), (0, -1), (-.6, -.6))] for y, z, w, c in smooth2([Vector(q) for q in ((.625, .852, .036, .036), (.665, .78, .024, .036), (.715, .70, .024, .042), (.775, .605, .034, .060))], 1 if lo else 5)], 60))
    if not lo: o += [loft('hfin', 'satin', [[(x * a, y + b, z + c) for a, b, c in ((1.0, .012 * (y > .3), .014), (1.0, .0, .026), (.965, -.022, .032), (.965, -.020, .026), (.98, -.004, .016))] for x, y, z in P[k:-k]], 50)] + [box('hfoot', 'carbon', (.05, .11, .035), (s * .292, -.045, .640), bev=.012) for s in both]
    return o
def dress(skin):  # -> fin, cameras and aerials; then shut lines, gills and bolts, which lie on the skin and must not soot it when the shade is baked
    lo = C.LO; o = []; top = lambda y: onto(skin, 0, y); fin = mono([-.62, -.80, -1.05, -1.6, -2.05, -2.12], [.0, .025, .10, .215, .285, .250]); q3 = 3 if lo else 5
    o.append(loft('fin', 'paint', [[(x, y, t + h * k + (-.03 if k == 0 else 0)) for x, k in ((-.008, 0), (-.006, .5), (-.0035, 1), (.0035, 1), (.006, .5), (.008, 0))] for y in span(-.62, -2.10, 8 if lo else 24) for t, h in [(top(y), float(fin(y)))]]))
    z = top(-.30); o += [loft('tcam', 'black', [[(a * w, y, z + .045 + b * h) for a, b in rrect(0, 0, 1, 1, .5, q3)] for y, w, h in ((-.225, .050, .010), (-.24, .075, .017), (-.30, .078, .018), (-.335, .070, .012))], 40), box('tcs', 'black', (.02, .06, .05), (0, -.29, z + .015), bev=.004), box('tcl', 'band', (.13, .004, .010), (0, -.224, z + .045), bev=0)]
    for s in both: o += [arm('carbon', (s * .095, 1.86, .40), (s * .165, 1.86, .43), .030, .010, 6 if lo else 12), loft('ncam', 'black', [[(s * .185 + a * w, y, .438 + b * h) for a, b in rrect(0, 0, 1, 1, .5, q3)] for y, w, h in ((1.925, .012, .006), (1.91, .026, .014), (1.86, .029, .016), (1.81, .022, .012))], 40)]
    if lo: return o, []
    solid, o = o, []; stud = lambda m, r, x, y: (lambda q: (q.data.transform(Matrix.Translation((x, y, onto(skin, x, y))) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')), o.append(q)))(lathe('bolt', m, [(-.002, r), (.0012, r * .9), (.0014, .0001)], 12, 'x'))
    y0 = 1.02; o += seam(skin, [(x, y0) for x in span(-.225, .225, 40)]); [o.extend(seam(skin, [(y0, q) for q in span(.24, .53, 24)], side=s)) for s in both]  # nose joint
    for s in both:
        o += seam(skin, [(s * x, .16 - .5 * (x - .33)) for x in span(.335, .74, 90)]); o += seam(skin, [(s * (.30 - .03 * t), -.24 - 1.47 * t) for t in span(0, 1, 240)])
        for i in range(5): o += seam(skin, [(s * x, -.62 - i * .070 - .10 * (x - .3)) for x in span(.365, .53 - i * .020, 24)], .020)  # cooling gills
        for x, y in ((.17, 1.10), (.17, .96), (.40, .08), (.62, -.02), (.62, -.16), (.40, -.10), (.30, -.62)): stud('disc', .0055, s * x, y)
        solid.append(tube('ant', 'black', [(s * .07, .93 + .02 * s, .59), (s * .071, .93 + .02 * s, .70)], .0022, seg=6, up=(0, 1, 0)))
    stud('caliper', .018, .14, .80); solid += [tube('pitot', 'chrome', [(0, 1.10, .555), (0, 1.12, .665), (0, 1.17, .672)], .004, seg=8, up=(1, 0, 0)), box('duct', 'gap', (.16, .035, .010), (0, 1.36, top(1.36) - .001), (-.19, 0, 0), .003)]; return solid, o

def wheel(width, front):
    lo = C.LO; w = width / 2; o = []; n = 30 if lo else 128; Ri = .240
    side = [(Ri, -.020), (.247, -.007), (.262, .001), (.285, .004), (.306, .002), (.322, -.006), (.334, -.019), (.342, -.040), (R, -.075)] if not lo else [(Ri, -.018), (.262, .001), (.300, .003), (.328, -.012), (R, -.06)]
    at = lambda r: w + float(np.interp(r, [s[0] for s in side], [s[1] for s in side])); turned = lambda M, a, *q: [(p.data.transform(Matrix.Rotation(a, 4, 'X') @ M), o.append(p)) for p in q]
    o.append(lathe('tyre', 'rubber', [(-w - x, r) for r, x in side] + [(w + x, r) for r, x in side[::-1]], n))
    for s in both: o.append(lathe('band', 'band', [(s * (at(r) + .0012), r) for r in span(.2735, .2865, 3 if lo else 6)], n))
    if not lo:
        for half in (0, math.pi):
            for i, ch in enumerate('MERIDIAN'): turned(Matrix.Translation((at(.306) - .0012, 0, .306)) @ Matrix.Rotation(-.22, 4, 'Y') @ Matrix(((0, 0, .8, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), half - (i - 3.5) * .098, text(ch, 'bmark', .030, (0, 0, 0), (0, 0, 0)))
    d = w - .10; g = 18 if lo else 64
    o += [lathe('lip', 'lip', [(w - .024, .226), (w - .010, .232), (w - .004, .238), (w - .006, .243), (w - .016, .245)], n), lathe('barrel', 'barrel', [(-w + .012, .243), (-w + .010, .232), (-w + .03, .222), (w - .06, .218), (w - .024, .226)], n), lathe('disc', 'disc', [(-.046, .06), (-.046, .170), (-.014, .170), (-.014, .06)], g, loc=(d, 0, 0)), lathe('back', 'gap', [(d - .10, .222), (d - .10, .0001)], g)]
    o += [lathe('hub', 'spokes', [(w - .10, .072), (w - .055, .064), (w - .040, .050), (w - .038, .0001)] if lo else [(w - .11, .074), (w - .066, .070), (w - .052, .064), (w - .046, .054), (w - .046, .0001)], 14 if lo else 56), lathe('nut', 'nut', [(w - .044, .036), (w - .022, .034), (w - .018, .029), (w - .019, .018), (w - .030, .016), (w - .030, .0001)], 8 if lo else 40)]
    k = 7 if lo else 14; rs = (.055, .13, .229) if lo else (.054, .066, .085, .115, .150, .185, .208, .220, .229)
    for i in range(k):  # pairs of thin blades that part towards the rim
        for t in both:
            rows = []
            for r in rs: u = (r - .054) / .175; hw = .0055 + .004 * (1 - u) ** 2 + .010 * math.exp((r - .229) / .010); x = w - .056 + .036 * u ** 1.4 - .010 * math.sin(math.pi * u); f = t * (.004 + (.06 if lo else .030) * u ** 1.5); rows.append([(x, f - hw, r), (x, f + hw, r), (x - .020, f + hw * 1.25, r), (x - .020, f - hw * 1.25, r)])
            turned(Matrix(), i / k * math.tau, loft('spoke', 'spokes', rows, 25))
    if lo: return o
    for i in range(36): turned(Matrix(), i / 36 * math.tau, box('drill', 'gap', (.034, .008, .008), (d - .03, 0, .1695), bev=0))
    # brake drum, scoop and little winglets behind the wheel: steer with it, never spin
    o += [lathe('duct', 'duct', [(d - .07, .205), (d - .12, .212), (-w - .010, .212), (-w - .022, .200), (-w - .022, .0001)], 64), loft('scoop', 'duct', [[(-w - .04 + a * .06, y, z + b * h) for a, b in rrect(0, 0, 1, 1, .5, 5)] for y, z, h in ((.245, .06, .070), (.20, .05, .080), (.05, .03, .06))], 40)]
    o += [loft('wl', 'duct', [[(-w - .02 - q, y, z + b), (-w - .02 - q, y, z + b + .004), (-w + .01, y, z + b + .004), (-w + .01, y, z + b)] for y, b, q in ((.16, 0, .02), (0, .006, .05), (-.17, .03, .05))], 40) for z in (.10, .155, -.13, -.175)]
    o.append(bevel(loft('cal', 'caliper', [[(x, r * math.cos(a), r * math.sin(a)) for x, r in ((d - .065, .115), (d + .005, .115), (d + .010, .176), (d - .065, .176))] for a in [(-.5 + i / 12) * 1.05 for i in range(13)]]), .005)); return o

def lift(o):  # the back of the rear wing is what the player looks at all race: keep its colour out of the baked shade
    c = o.data.color_attributes['Color'].data; pi = next(i for i, m in enumerate(o.data.materials) if m.name == 'paint')
    for p in o.data.polygons:
        if p.material_index == pi and p.center.y < -2.2 and p.center.z > .68:
            for v in p.vertices: a = max(.82, c[v].color[0]); c[v].color = (a, a, a, 1)
ST = Matrix.Translation((0, .470, .565)) @ Matrix.Rotation(-.38, 4, 'X')
def build(lo):
    C.LO = lo; hull, skin = body(lo); solid, marks = dress(skin); parts = [hull, *front_wing(), *floor(), *rear_wing(), *suspension(), *cabin(skin), *halo(), *solid]; sw = join(steer(), 'steer')
    if lo or C.PREV: sw.data.transform(ST); parts.append(sw); sw = None
    b = join(parts, 'body'); wh = [join(wheel(w, not i), n) for i, (n, w) in enumerate(zip(('wheelF', 'wheelR'), TYRE))]
    b['W'] = 2.0; b['axles'] = [-FY, -RY]; b['tw'] = [T + .02 - (w - .24) / 2 for w in TYRE]; b['eye'] = [0, .772, -.165]; b['tipz'] = .53; return b, wh, sw, marks and join(marks, 'marks')
if __name__ == '__main__':
    OUT = sys.argv[sys.argv.index('--') + 1]
    for tag, lo in (('', False),) if C.PREV else (('_lo', True), ('', False)):
        C.reset(); b, wh, sw, marks = build(lo); tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons); print('CAR formula' + tag, 'body', tri(b), 'wheel', tri(wh[0]), 'steer', sw and tri(sw))
        if C.PREV: C.preview('formula', dict(ax=(FY, RY), tyre=TYRE, tw=T), b, wh); continue
        C.ao(b, 32 if lo else 64); lift(b)
        if marks: a = marks.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.ones(len(marks.data.vertices) * 4, np.float32)); marks.hide_render = False; b = join([b, marks], 'body'); b.data.color_attributes.active_color = b.data.color_attributes['Color']
        [C.ao(w, 24, .15) for w in wh]; sw and C.ao(sw, 32, .1); C.polish(b, 1 if lo else 3); bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in (b, *wh, *([sw] if sw else []))]
        bpy.ops.export_scene.gltf(filepath=f'{OUT}/formula{tag}.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_extras=True)
