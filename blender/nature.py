# Makes the scenery art. Run: Blender -b -P blender/nature.py -- <outdir>
# plants.png: 2x2 atlas (fir branch, leaf clump / grass tuft, scrub), near-neutral colour so the game can tint it.
# rock/turf/asphalt.png: tileable, R = brightness, GB = surface normal xy.
import bpy, sys, math, random, os, numpy as np
from mathutils import Vector, Matrix
OUT = sys.argv[sys.argv.index('--') + 1]; TMP = bpy.app.tempdir

# ---- tileable surfaces ----
N = 1024; rs = np.random.RandomState(4); fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')
def norm(a): return (a - a.min()) / (a.max() - a.min())
def noise(lo, hi, p=1.0, ax=1, ay=1):  # band-limited periodic noise with 1/f^p falloff
    f = np.hypot(fx * ax, fy * ay); g = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** p, 0); return norm(np.fft.ifft2(np.fft.fft2(rs.randn(N, N)) * g).real)
def blur(a, s): return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi * s / N) ** 2 * (fx ** 2 + fy ** 2))).real
def cells(c, jx=0, jy=0):  # periodic Voronoi: nearest, second nearest, cell value
    P = rs.rand(c, c, 2); val = rs.rand(c, c); yy, xx = np.mgrid[0:N, 0:N] / N * c; xx = xx + jx; yy = yy + jy; ix, iy = np.floor(xx).astype(int), np.floor(yy).astype(int); d1 = np.full((N, N), 9.); d2 = d1.copy(); v = d1.copy()
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            gx, gy = ix + ox, iy + oy; q = P[gy % c, gx % c]; d = np.hypot(gx + q[..., 0] - xx, gy + q[..., 1] - yy); n = d < d1; d2 = np.where(n, d1, np.minimum(d2, d)); v = np.where(n, val[gy % c, gx % c], v); d1 = np.where(n, d, d1)
    return d1, d2, v
def save(name, h, alb, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = np.sqrt(dx * dx + dy * dy + 1); px = np.ones((N, N, 4), np.float32); px[..., 0] = np.clip(alb, 0, 1); px[..., 1] = .5 - .5 * dx / l; px[..., 2] = .5 - .5 * dy / l
    im = bpy.data.images.new(name, N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(px.ravel()); im.filepath_raw = f'{OUT}/{name}.png'; im.file_format = 'PNG'; im.save(); print('TEX', name, round(float(px[..., 0].mean()), 3))
w1, w2 = noise(2, 40, 1.4) - .5, noise(2, 40, 1.4) - .5
a1, a2, av = cells(7, w1 * 1.6, w2 * 1.6); b1, b2, bv = cells(22, w1 * 4, w2 * 4)
h = av * .5 + np.clip((a2 - a1) * 3, 0, 1) * .22 + bv * .16 + np.clip((b2 - b1) * 3, 0, 1) * .08 + noise(3, 400, 1.3) * .5 + (1 - np.abs(noise(4, 200, 1.4, .35, 1) * 2 - 1)) * .25
cav = h - blur(h, 14); save('rock', h, .5 + cav * 1.1 + (noise(2, 30, 1.2) - .5) * .35 + (noise(60, 500, .3) - .5) * .22, 34)
t = sum(noise(20, 500, .5, *((1, .18) if q % 2 else (.18, 1))) for q in range(4)) / 4; t = norm(t) * .6 + noise(8, 60, 1) * .5; cav = t - blur(t, 8); save('turf', t, .5 + cav * 1.5 + (noise(2, 24, 1.1) - .5) * .4, 16)
s1, s2, sv = cells(150); u1, u2, uv = cells(64); st = np.clip((s2 - s1) * 2.2, 0, 1) * (.5 + .5 * sv); big = np.clip((u2 - u1) * 2.6, 0, 1) * (uv > .72); h = np.maximum(st * .7, big) + noise(3, 60, 1) * .25
save('asphalt', h, .5 + (sv - .5) * .34 * np.clip(st * 2, 0, 1) + big * (uv - .8) * .7 - (1 - np.clip((s2 - s1) * 5, 0, 1)) * .16 + (noise(2, 16, 1) - .5) * .16, 1.7)

# smoke.png: 2x2 puffs, R = density, GB = surface normal, so the sun can light one side
sm = np.zeros((N, N, 4), np.float32); sm[..., 3] = 1; H = N // 2; yy, xx = np.mgrid[0:H, 0:H] / H * 2 - 1
for q in range(4):
    b = np.zeros((H, H)); 
    for i in range(34):  # billows: overlapping soft spheres, biggest in the middle
        a, r = rs.rand() * 6.283, rs.rand() ** .7 * .52; s = .34 * (1 - r) + .12; b = np.maximum(b, np.sqrt(np.clip(s * s - (xx - r * math.cos(a)) ** 2 - (yy - r * math.sin(a)) ** 2, 0, None)) * 1.5 + 0)
    f = noise(3, 200, 1.5)[:H, :H]; g = noise(8, 300, 1.2)[:H, :H]; edge = np.clip(1 - np.hypot(xx, yy), 0, 1); h = b + (f - .5) * .5 + (g - .5) * .16; d = np.clip(h * 1.7, 0, 1) * np.clip(edge * 2.6, 0, 1) ** 1.2
    hs = h; dx = (np.roll(hs, -2, 1) - np.roll(hs, 2, 1)) * 16; dy = (np.roll(hs, -2, 0) - np.roll(hs, 2, 0)) * 16; dx = dx - xx * 1.2; dy = dy - yy * 1.2; dx, dy = -(-dx), -(-dy); l = np.sqrt(dx * dx + dy * dy + 1); r0, c0 = (q // 2) * H, (q % 2) * H
    sm[r0:r0 + H, c0:c0 + H, 0] = d; sm[r0:r0 + H, c0:c0 + H, 1] = .5 - .5 * dx / l; sm[r0:r0 + H, c0:c0 + H, 2] = .5 - .5 * dy / l
im = bpy.data.images.new('smoke', N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(sm.ravel()); im.scale(512, 512); im.filepath_raw = f'{OUT}/smoke.png'; im.file_format = 'PNG'; im.save(); print('TEX smoke')

# ---- plant cards ----
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; random.seed(8); U = random.uniform
class Mesh:
    def __init__(s): s.v, s.f, s.c = [], [], []
    def add(s, pts, faces, col): b = len(s.v); s.v += pts; s.f += [tuple(b + i for i in f) for f in faces]; s.c += [col] * len(pts)
    def blade(s, p, d, up, L, w, col, bend=0, seg=1):  # tapered strip along d
        side = d.cross(up).normalized() * w; pts, fs = [], []
        for i in range(seg + 1):
            t = i / seg; q = p + d * L * t + up * bend * L * t * t; k = (1 - t) ** .6 if seg > 1 else (1 if i == 0 else .35); pts += [q - side * k, q + side * k]
        s.add(pts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(seg)], col)
    def leaf(s, p, d, up, L, w, col):
        side = d.cross(up).normalized() * w; m = p + d * L * .45 - up * w * .25; s.add([p, m - side + up * w * .3, m, m + side + up * w * .3, p + d * L], [(0, 1, 2), (0, 2, 3), (1, 4, 2), (2, 4, 3)], col)
    def obj(s):
        me = bpy.data.meshes.new('m'); me.from_pydata(s.v, [], s.f); a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', [x for c in s.c for x in (*c, 1)]); m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'c'; nt.links.new(at.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .6; me.materials.append(m); o = bpy.data.objects.new('m', me); sc.collection.objects.link(o); return o
def green(v=.25, base=(.50, .60, .34)): k = U(1 - v, 1 + v); y = U(0, .12); return (base[0] * k + y, base[1] * k + y * .6, base[2] * k)
def unit(): 
    while 1:
        v = Vector((U(-1, 1), U(-1, 1), U(-1, 1)))
        if .1 < v.length < 1: return v.normalized()
wood = (.20, .14, .10); Z = Vector((0, 0, 1)); Y = Vector((0, 1, 0))
def fir():
    m = Mesh(); p0 = Vector((0, -.94, 0))
    def twig(p, d, L, dens):
        m.blade(p, d, Z, L, .010 if L > 1 else .006, wood); n = int(L * dens)
        for i in range(n):
            t = i / n; q = p + d * L * t
            for s in (-1, 1): nd = (d * U(.5, .8) + d.cross(Z) * s * U(.6, .9) + Z * U(-.2, .45)).normalized(); m.blade(q, nd, Z, U(.055, .08) * (1.1 - .5 * t), .0052, green(.3, (.42, .56, .36)))
    twig(p0, Y, 1.86, 85)
    for i in range(15):
        t = .10 + i / 15 * .84
        for s in (-1, 1): L = (1 - t) ** .8 * .92 + .07; twig(p0 + Y * 1.86 * (t + U(-.02, .02)), (Y * U(.7, .95) + Vector((s, 0, U(-.12, .12)))).normalized(), L * U(.8, 1.05), 85)
        if i < 10:
            for s in (-1, 1):
                L = ((1 - t) ** .8 * .92); b = p0 + Y * 1.86 * t + (Y * .8 + Vector((s, 0, 0))).normalized() * L * .4
                for e in (0, .35): twig(b + Vector((s * e * L * .5, e * L * .4, 0)), (Y * 1.2 + Vector((s * .25, 0, U(-.1, .2)))).normalized(), L * .34, 90)
    return m
def clump(n, L, w, base, sq=1):
    m = Mesh()
    for i in range(26): d = unit(); d.z = abs(d.z) * .6; e = Vector((d.x * .75, d.y * .75 * sq, d.z * .6)); m.blade(Vector((0, -.7, -.2)), (e - Vector((0, -.7, -.2))).normalized(), Z, (e - Vector((0, -.7, -.2))).length, .012, wood)
    for i in range(n):
        d = unit(); r = U(.25, 1) ** .45 * (.62 + .25 * math.sin(d.x * 5 + 1) * math.sin(d.y * 6)); p = Vector((d.x * r, d.y * r * sq, d.z * r * .8)); q = (d + unit() * .9 + Vector((0, -.25, 0))).normalized(); m.leaf(p, q, (Z + unit() * .7).normalized(), L * U(.7, 1.2), w * U(.8, 1.2), green(.35, base))
    return m
def tuft():
    m = Mesh()
    for i in range(130):
        x = U(-.55, .55); d = Vector((x * .5 + U(-.3, .3), 1, U(-.1, .1))).normalized(); m.blade(Vector((x, -.97, U(-.3, .3))), d, Vector((U(-1, 1), -.15, .4)).normalized(), U(.6, 1.7) * (1 - abs(x) * .55), .014, green(.35, (.55, .58, .36)), U(.05, .35), 6)
    return m
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.08; cam.location = (0, 0, 6); sc.collection.objects.link(cam); sc.camera = cam
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[1].default_value = 1.1; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 1.6; sun.data.angle = .5; sun.rotation_euler = (-.7, .15, 0); sc.collection.objects.link(sun)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = 512; sc.view_settings.view_transform = 'Standard'; sc.render.image_settings.color_mode = 'RGBA'
atlas = np.zeros((N, N, 4), np.float32)
for q, mk in enumerate((fir, lambda: clump(1500, .15, .038, (.50, .60, .32)), tuft, lambda: clump(2600, .085, .017, (.54, .58, .38), .8))):
    o = mk().obj(); sc.render.filepath = f'{TMP}p{q}.png'; bpy.ops.render.render(write_still=True); bpy.data.objects.remove(o); im = bpy.data.images.load(sc.render.filepath); a = np.empty(512 * 512 * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(512, 512, 4)
    al = a[..., 3:].copy(); mean = (a[..., :3] * al).sum((0, 1)) / al.sum(); acc, wt = a[..., :3] * al, al.copy()  # bleed leaf colour outward so mips have no dark fringe
    for s in (1, 2, 4, 8): acc = acc + sum(np.roll(acc, r, x) for r in (s, -s) for x in (0, 1)) * .2; wt = wt + sum(np.roll(wt, r, x) for r in (s, -s) for x in (0, 1)) * .2
    bg = np.where(wt > .004, acc / np.maximum(wt, .004), mean); a[..., :3] = np.where(al > .5, a[..., :3], bg); r, c = (512 if q < 2 else 0), (q % 2) * 512; atlas[r:r + 512, c:c + 512] = a; print('CARD', q, 'cover', round(float(al.mean()), 2), 'mean', mean)
atlas[0:40, N - 40:] = (.75, .75, .75, 1)  # solid patch for trunks
im = bpy.data.images.new('plants', N, N, alpha=True); im.alpha_mode = 'STRAIGHT'; im.pixels.foreach_set(atlas.ravel()); im.filepath_raw = f'{OUT}/plants.png'; im.file_format = 'PNG'; im.save()
