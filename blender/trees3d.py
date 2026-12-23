# Light 3D trees for beside the road, rebuilt from the same scans as the photo cards (Poly Haven, CC0). Run: Blender -b -P blender/trees3d.py -- <folder of models> <outdir> <pass|coast>
# Every main branch (fir) or clump of leaves (broadleaf) becomes a small bent sheet wearing a picture of a real one; the trunk is the scan itself, thinned out.
# b_<region>.bc3.gz: the pictures, bottom row first. b_<region>.json: per tree, positions / uv / how open to the sky each corner is / triangles.
import bpy, sys, math, json, gzip, os, numpy as np
from mathutils import Vector, Matrix, kdtree
ARGS = sys.argv[sys.argv.index('--') + 1:]; SRC, OUT, REG = ARGS
AW, AH = 2048, 1024; ATLAS = np.zeros((AH, AW, 4), np.float32)
code = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plants.py')).read(); exec(code[code.index('def cutout'):code.index('y0 = 0; info')]); exec(code[code.index('def bc3'):code.index('save(COL')])  # the same cut-out, block compression and mip levels as the photo cards
rng = np.random.default_rng(4)
def load(model):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{model}/{model}.gltf')
    soft = {m['name'] for m in json.load(open(f'{SRC}/{model}/{model}.gltf')).get('materials', []) if m.get('alphaMode', 'OPAQUE') != 'OPAQUE'}
    for m in bpy.data.materials:
        if m.name in soft: cutout(m)
    return sorted([o for o in bpy.context.scene.objects if o.type == 'MESH'], key=lambda o: -o.dimensions.z)
def grab(o):  # vertices in metres, triangles, material per triangle, and which loose piece every vertex belongs to
    me = o.data; me.calc_loop_triangles(); n = len(me.vertices); v = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.translation)
    t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); mi = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('material_index', mi); e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); p = np.arange(n)
    while True:
        q = p.copy(); np.minimum.at(q, e[:, 0], p[e[:, 1]]); np.minimum.at(q, e[:, 1], p[e[:, 0]]); q = q[q]
        if (q == p).all(): break
        p = q
    return v, t.reshape(-1, 3), mi, p, [m.name for m in me.materials]
def part(o, keep, name):  # a copy of o with only the faces of the chosen vertices
    c = o.copy(); c.data = o.data.copy(); c.name = name; bpy.context.scene.collection.objects.link(c); import bmesh; b = bmesh.new(); b.from_mesh(c.data); b.verts.ensure_lookup_table(); bmesh.ops.delete(b, geom=[x for x in b.verts if not keep[x.index]], context='VERTS'); b.to_mesh(c.data); b.free(); return c
def shoot(objs, o, U, V, N, w, h, cell):  # picture of objs, looking down -N, U to the right and V up; o = middle
    sc = bpy.context.scene
    for q in sc.objects: q.hide_render = q not in objs
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.clip_end = 100; c = bpy.data.objects.new('c', cam); sc.collection.objects.link(c); sc.camera = c; m = Matrix((U, V, N)).transposed().to_4x4(); m.translation = Vector(o) + Vector(N) * 20; c.matrix_world = m
    x0, y0, W, H = cell; px, py = W - 12, H - 12; sc.render.resolution_x, sc.render.resolution_y = px, py; a = (w / px) / (h / py); sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = (a, 1) if a >= 1 else (1, 1 / a); cam.sensor_fit = 'VERTICAL'; cam.ortho_scale = h
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 16; sc.render.film_transparent = True; sc.world = sc.world or bpy.data.worlds.new('w'); vl = sc.view_layers[0]; vl.use_pass_diffuse_color = vl.use_pass_ambient_occlusion = True; sc.world.light_settings.distance = .25
    try: sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    except Exception: pass
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; f = f'{bpy.app.tempdir}b.exr'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); import OpenImageIO as oiio
    sp = oiio.ImageInput.open(f); L = {}
    while True:
        s = sp.spec(); d = sp.read_image('float').reshape(s.height, s.width, -1); L.update({n: d[..., i] for i, n in enumerate(s.channelnames)})
        if not sp.seek_subimage(sp.current_subimage() + 1, 0): break
    sp.close(); g = lambda p, c: next(v for n, v in L.items() if p in n and n.endswith('.' + c)); al = np.clip(g('Combined', 'A'), 0, 1); inv = 1 / np.maximum(al, .02); ao = g('Ambient Occlusion', 'R') * inv
    put(np.dstack([g('Diffuse Color', q) * inv * (.45 + .6 * np.clip(ao, 0, 1)) for q in 'RGB']), al, cell)
def put(c, al, cell):  # leaf colour is bled out under the cut-out, so edges never pick up black
    x0, y0, W, H = cell; P = lambda q, v: np.pad(q, [(6, 6), (6, 6)] + [(0, 0)] * (q.ndim - 2), constant_values=v); c, al = P(c, 0), P(al, 0); m = (al > .3).astype(np.float32); cc, mm = c * m[..., None], m.copy()
    for q in (1, 2, 4, 8, 16, 32, 64):
        for ax in (0, 1): cc = cc + np.roll(cc, q, ax) * .5 + np.roll(cc, -q, ax) * .5; mm = mm + np.roll(mm, q, ax) * .5 + np.roll(mm, -q, ax) * .5
    c = np.where(al[..., None] > .3, c, cc / np.maximum(mm, 1e-6)[..., None]); ATLAS[y0:y0 + H, x0:x0 + W, :3] = np.clip(np.where(c < .0031, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055), 0, 1); ATLAS[y0:y0 + H, x0:x0 + W, 3] = al
def bark(path, cell):  # opaque, straight from the scan's own picture
    im = bpy.data.images.load(path); a = np.array(im.pixels[:], np.float32).reshape(im.size[1], im.size[0], 4)[::-1]; x0, y0, W, H = cell; k = im.size[1] // H; ATLAS[y0:y0 + H, x0:x0 + W, :3] = a[::k, ::im.size[0] // W, :3][:H, :W]; ATLAS[y0:y0 + H, x0:x0 + W, 3] = 1
def uvof(cell, u, v): x0, y0, W, H = cell; return [(x0 + 6 + u * (W - 12)) / AW, 1 - (y0 + H - 6 - v * (H - 12)) / AH]
class Tree:
    def __init__(s): s.p, s.uv, s.ao, s.ix = [], [], [], []
    def sheet(s, grid, uvs, ao, nu):  # grid of corners, nu across
        b = len(s.p); s.p += [list(map(float, q)) for q in grid]; s.uv += uvs; s.ao += ao
        for j in range(len(grid) // nu - 1):
            for i in range(nu - 1): a = b + j * nu + i; s.ix += [a, a + 1, a + nu, a + 1, a + nu + 1, a + nu]
    def solid(s, o, keep, n, cell, dark):  # the scan's own wood, thinned to about n triangles
        c = part(o, keep, 'wood'); t = len(c.data.loop_triangles) or sum(len(f.vertices) - 2 for f in c.data.polygons); w = c.modifiers.new('w', 'WELD'); w.merge_threshold = .004; d = c.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, n / max(t, 1)); d.use_collapse_triangulate = True
        me = c.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles(); uv = me.uv_layers.active.data; mw = c.matrix_world; seen = {}
        for f in me.loop_triangles:
            q = [uv[l].uv for l in f.loops]; fl = (math.floor(min(a[0] for a in q)), math.floor(min(a[1] for a in q)))
            for l, vi, a in zip(f.loops, f.vertices, q):
                k = (vi, round(a[0], 3), round(a[1], 3))
                if k not in seen: seen[k] = len(s.p); s.p.append(list(mw @ me.vertices[vi].co)); s.uv.append(uvof(cell, min(1, a[0] - fl[0]), min(1, a[1] - fl[1]))); s.ao.append(dark)
                s.ix.append(seen[k])
        print('  wood', t, '->', len(me.loop_triangles)); bpy.data.objects.remove(c)
    def turned(s, a, k, ctr, n0):  # a turned, smaller copy of the first n0 sheets' corners
        c, n = math.cos(a), len(s.p); q = math.sin(a); r = [((x - ctr[0]) * 1.08 * k, (y - ctr[1]) * 1.08 * k, (z - ctr[2]) * k + ctr[2]) for x, y, z in s.p[n0[0]:n0[1]]]; s.p += [[x * c - y * q + ctr[0], x * q + y * c + ctr[1], z] for x, y, z in r]; s.uv += s.uv[n0[0]:n0[1]]; s.ao += s.ao[n0[0]:n0[1]]; s.ix += [i - n0[0] + n for i in s.ix[n0[2]:n0[3]]]
    def out(s, v):  # foot and middle found exactly as for the photo cards
        P = v; z0, z1 = P[:, 2].min(), P[:, 2].max(); low = P[::97]; low = low[low[:, 2] < z0 + .06 * (z1 - z0)]; cx, cy = np.median(low[:, 0]), np.median(low[:, 1]); a = np.array(s.p) - [cx, cy, z0]; print('TREE corners', len(a), 'triangles', len(s.ix) // 3, 'size', np.ptp(a, 0).round(2), flush=True)
        return dict(p=[round(float(q), 3) for r in a for q in (r[0], r[2], -r[1])], uv=[round(float(q), 4) for r in s.uv for q in r], ao=[round(float(q), 2) for q in s.ao], ix=[int(i) for i in s.ix])
unit = lambda a: a / max(np.linalg.norm(a), 1e-6)
trees = []
if REG == 'pass':
    obs = load('fir_sapling_medium'); CELL = [(i * 512, 0, 512, 1024) for i in range(3)]; WOOD = (1536, 0, 512, 512); bark(f'{SRC}/fir_sapling_medium/textures/fir_sapling_medium_branches_diff_1k.jpg', WOOD)
    for k, tag in enumerate(('_a_', '_b_', '_c_')):
        o = next(q for q in obs if tag in q.name); v, t, mi, lab, mats = grab(o); kind = np.zeros(len(v), int); [kind.__setitem__(t[mi == i].ravel(), 1 if 'twigs' in m else 2 if 'dead' in m else 0) for i, m in enumerate(mats)]
        ids = [l for l in np.unique(lab[kind == 0])]; pcs = {l: np.where(lab == l)[0] for l in ids}; trunk = max(ids, key=lambda l: np.ptp(v[pcs[l], 2])); T = v[pcs[trunk]]; zs = np.linspace(T[:, 2].min(), T[:, 2].max(), 24); axis = np.array([np.median(T[np.argsort(abs(T[:, 2] - z))[:40]], 0) for z in zs]); mid = lambda z: np.array([np.interp(z, zs, axis[:, i]) for i in range(2)])
        br = [l for l in ids if l != trunk]; kd = kdtree.KDTree(sum(len(pcs[l][::3]) for l in br)); i = 0; own = []
        for b, l in enumerate(br):
            for q in v[pcs[l][::3]]: kd.insert(q, i); own.append(b); i += 1
        kd.balance(); tw = np.where(kind == 1)[0]; L = lab[tw]; u, first, inv = np.unique(L, return_index=True, return_inverse=True); cen = np.stack([np.bincount(inv, v[tw, i]) for i in range(3)], 1) / np.bincount(inv)[:, None]; g = np.array([own[kd.find(c)[1]] for c in cen]); group = g[inv]
        fr = []
        for b, l in enumerate(br):
            W = v[pcs[l]]; X = v[tw[group == b]]; r = np.linalg.norm(W[:, :2] - np.array([mid(z) for z in W[:, 2]]), axis=1); a, e = W[r.argmin()], W[r.argmax()]
            if len(X) < 60: continue
            U = unit(e - a); N = unit(np.array([0, 0, 1.]) - U * U[2]); V = np.cross(N, U); q = (X - a) @ np.array([V, U, N]).T; ln = np.percentile(q[:, 1], 99.5) * 1.02; wd = np.percentile(abs(q[:, 0]), 99) * 1.04
            if ln < .15: continue
            fr.append((b, a, U, V, N, ln, wd, q, len(X)))
        if k == 0:  # three branches sit for their portrait: a big one, a middling one, a small one, each well covered in twigs
            order = sorted(fr, key=lambda f: -f[5]); pick = [max(order[s:e], key=lambda f: f[8] / (f[5] * f[6])) for s, e in ((0, 14), (18, 40), (42, 64))]; dims = [f[5] for f in pick]
            for f, c in zip(pick, CELL): keep = np.zeros(len(v), bool); keep[tw[group == f[0]]] = True; keep[pcs[br[f[0]]]] = True; p = part(o, keep, 'pose'); shoot([p], f[1] + f[2] * f[5] / 2, f[3], f[2], f[4], 2 * f[6], f[5], c)
        tr = Tree(); R = np.percentile(np.linalg.norm(v[tw[::50]][:, :2] - mid(v[tw, 2].mean()), axis=1), 98); H0, H1 = v[:, 2].min(), v[:, 2].max()
        for f in fr:
            b, a, U, V, N, ln, wd, q, _ = f; c = CELL[int(np.argmin([abs(math.log(ln / d)) for d in dims]))]; G, uvs, ao = [], [], []; rows = 3 if ln > .8 else 2
            for j in range(rows):
                tt = j / (rows - 1); s = q[abs(q[:, 1] / ln - tt) < .22]; base = np.median(s[:, 2]) if len(s) > 9 else 0; side = abs(s[:, 0]) > wd * .4; drop = np.clip((np.median(s[side, 2]) if side.sum() > 9 else base) - base, -.3 * wd, .3 * wd) - .16 * wd
                for x in (-1, 0, 1): P = a + U * tt * ln + V * x * wd + N * (base + (drop if x else .06 * wd)); G.append(P); uvs.append(uvof(c, x * .5 + .5, tt)); ao.append(min(1, .32 + .75 * np.linalg.norm(P[:2] - mid(P[2])) / R / max(.25, 1.1 - (P[2] - H0) / (H1 - H0))))
            tr.sheet(G, uvs, ao, 3)
        n0 = (0, len(tr.p), 0, len(tr.ix)); ctr = [*mid(H0), H0]
        for turn, s in ((1.9, .93), (4.1, .84)): tr.turned(turn, s, ctr, n0)
        tr.solid(o, lab == trunk, 160, WOOD, .5); trees.append(tr.out(v))
else:
    sets = [('island_tree_02', 0, 150, 900, [(0, 0), (512, 0), (1024, 0)], (1536, 0, 512, 512), 'island_tree_02_diff_1k.jpg'), ('searsia_burchellii', 0, 110, 500, [(0, 512), (512, 512), (1024, 512)], (1536, 512, 512, 512), 'searsia_burchellii_diff_1k.jpg'), ('searsia_burchellii', 1, 90, 400, [(0, 512), (512, 512), (1024, 512)], (1536, 512, 512, 512), None)]
    for model, pick, K, nw, cells, WOOD, img in sets:
        o = load(model)[pick]; v, t, mi, lab, mats = grab(o); print(model, mats); cells = [(*c, 512, 512) for c in cells]; kind = np.zeros(len(v), int); [kind.__setitem__(t[mi == i].ravel(), 1 if 'leaves' in m else 2) for i, m in enumerate(mats)]
        if img: bark(f'{SRC}/{model}/textures/{img}', WOOD)
        lf = np.where(kind == 1)[0]; u, inv = np.unique(lab[lf], return_inverse=True); n = np.bincount(inv); cen = np.stack([np.bincount(inv, v[lf, i]) for i in range(3)], 1) / n[:, None]; C = cen[rng.choice(len(cen), K, False)]
        for _ in range(14):
            g = np.concatenate([((c[:, None] - C[None]) ** 2).sum(2).argmin(1) for c in np.array_split(cen, 1 + len(cen) // 4000)]); C = np.array([cen[g == i].mean(0) if (g == i).any() else C[i] for i in range(K)])
        group = g[inv]; core = np.median(cen, 0); core[2] = np.percentile(cen[:, 2], 25); size = np.array([np.percentile(np.linalg.norm(v[lf[group == i]] - C[i], axis=1), 93) if (group == i).any() else 0 for i in range(K)]); full = np.bincount(g, minlength=K)
        if img:  # the three fullest clumps, with the twigs that pass through them
            for i, c in zip(np.argsort(-full / np.maximum(size, .05) ** .5)[:3], cells):
                keep = np.zeros(len(v), bool); keep[lf[group == i]] = True; w = np.where(kind != 1)[0]; near = np.linalg.norm(v[w] - C[i], axis=1) < size[i] * .8; ext = {l for l in np.unique(lab[w[near]])}; thin = np.array([l for l in ext if np.ptp(v[lab == l], 0).max() < size[i] * 1.6]); keep |= np.isin(lab, thin); p = part(o, keep, 'pose'); N = unit(C[i] - core); U = unit(np.cross([0, 0, 1.], N)); shoot([p], C[i], U, np.cross(N, U), N, 2 * size[i], 2 * size[i], c)
        tr = Tree(); far = np.percentile(np.linalg.norm(cen - core, axis=1), 95)
        for i in range(K):
            if full[i] < 4: continue
            N = unit(C[i] - core); U = unit(np.cross([0, 0, 1.], N)); V = np.cross(N, U); s = size[i] * 1.12; c = cells[rng.integers(3)]; ang = rng.uniform(-.5, .5); U, V = U * math.cos(ang) + V * math.sin(ang), V * math.cos(ang) - U * math.sin(ang)
            for A, B, D in ((U, V, N), (N, V, U), (U, N, V)):
                ao = [min(1, .3 + .7 * np.linalg.norm(C[i] + (A * x + B * y) * s - core) / far) for y in (-1, 1) for x in (-1, 1)]; tr.sheet([C[i] + (A * x + B * y) * s for y in (-1, 1) for x in (-1, 1)], [uvof(c, x, y) for y in (0, 1) for x in (0, 1)], ao, 2)
        w = np.where(kind == 2)[0]; ids, iw = np.unique(lab[w], return_inverse=True); lo = np.full((len(ids), 3), 9e9); hi = -lo; np.minimum.at(lo, iw, v[w]); np.maximum.at(hi, iw, v[w]); big = ids[np.argsort(-np.linalg.norm(hi - lo, axis=1))[:26]]; tr.solid(o, np.isin(lab, big), nw, WOOD, .62); trees.append(tr.out(v))
save(ATLAS, 'b_' + REG, True); json.dump(trees, open(f'{OUT}/b_{REG}.json', 'w'), separators=(',', ':'))
im = bpy.data.images.new('a', AW, AH, alpha=True); im.pixels.foreach_set(np.ascontiguousarray(ATLAS[::-1]).ravel()); im.filepath_raw = os.path.join(bpy.app.tempdir, '..', f'b_{REG}.png'); im.file_format = 'PNG'; im.save(); print('PICTURE', os.path.abspath(im.filepath_raw))
