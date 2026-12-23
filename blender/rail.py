# 5 m of galvanised W-beam: zinc spangle, one lap joint with its bolts, rust running from bolts and edges, road spray, scrapes. Blender -b -P blender/rail.py -- models
# t_rail.png: colour. s_rail.png: R = how shiny the metal still is, G, B = surface direction. x runs along the rail and wraps, row 0 is the bottom edge.
import bpy, sys, numpy as np
OUT = sys.argv[sys.argv.index('--') + 1]; W, H = 2048, 256; R = np.random.default_rng(3); X, Y = np.meshgrid(np.arange(W) / W * 5, np.arange(H) / H * .46)   # metres along, metres over the unrolled beam
def noise(fx, fy, oct=5):   # wraps along x
    o = np.zeros((H, W)); a = 1; s = 0
    for _ in range(oct):
        g = R.random((max(2, int(fy) + 2), max(1, int(fx)))); u = X / 5 * g.shape[1]; v = Y / .46 * (g.shape[0] - 1.001); i, j = u.astype(int), v.astype(int); f, h = u - i, v - j; f, h = f * f * (3 - 2 * f), h * h * (3 - 2 * h); q = lambda y, x: g[y, x % g.shape[1]]
        o += a * ((q(j, i) * (1 - f) + q(j, i + 1) * f) * (1 - h) + (q(j + 1, i) * (1 - f) + q(j + 1, i + 1) * f) * h); s += a; a *= .5; fx *= 2; fy *= 2
    return o / s
st = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
wrap = lambda d: np.abs((d + 2.5) % 5 - 2.5)
P = R.random((700, 2)) * [5, .46]; best = np.full((H, W), 9.); idx = np.zeros((H, W), int)      # zinc crystals
for i, (a, b) in enumerate(P): d = wrap(X - a) ** 2 + (Y - b) ** 2; m = d < best; best[m] = d[m]; idx[m] = i
tone = R.random(700)[idx]; spray = noise(9, 3); hgt = np.zeros((H, W)); C = np.ones((H, W, 3)) * [.62, .645, .66] * (.93 + .08 * tone + .16 * (noise(40, 6) - .5))[..., None]
rust = np.zeros((H, W)); J = 1.0; lap = ((X - J) % 5) < .32; hgt += lap * .0035; e1 = wrap(X - J); e2 = wrap(X - J - .32)
bolts = [(J + a, b) for a in (.06, .26) for b in (.05, .16, .30, .41)] + [(J + .16, .23), (3.5, .23)]
seam = np.maximum(st(.012, 0, e1), st(.012, 0, e2)); C *= (1 - .55 * seam)[..., None]; rust += .55 * seam * noise(60, 9)
for a, b in bolts:
    d = np.hypot(wrap(X - a), Y - b); hgt = np.maximum(hgt, .012 * (d < .016) + .004 * (d < .024)); C *= (1 - .6 * st(.012, 0, np.abs(d - .024)))[..., None]; run = (Y < b) * st(.018, 0, wrap(X - a) + .006 * (noise(80, 4) - .5)) * np.clip(1 - (b - Y) / .17, 0, 1); rust += (.7 * st(.05, .018, d) + .75 * run) * (.35 + noise(50, 8))
patch = noise(14, 5, 6); rust += st(.68, .78, patch) * .6 + st(.03, 0, Y) * st(.42, .6, noise(25, 2)) + st(.43, .46, Y) * st(.45, .65, noise(25, 2)) * .8; rust = np.clip(rust, 0, 1) * (.6 + .4 * noise(120, 20))
dirt = np.clip(st(.16, 0, Y) * .8 + st(.09, 0, np.abs(Y - .23)) * .75, 0, 1) * (.35 + spray); drip = st(.55, .75, noise(110, 1, 3)) * .22; scr = st(.66, .72, noise(5, 60, 3)) * st(.45, .6, noise(4, 3, 2)) * (np.abs(np.abs(Y - .23) - .12) < .05)   # car-height scrapes on the two ridges
C = C * (1 - .85 * np.clip(dirt, 0, .85))[..., None] + np.array([.26, .235, .20]) * (.85 * np.clip(dirt, 0, .85))[..., None]; C *= (1 - drip)[..., None]; C += (scr * .16)[..., None]; rc = np.array([.36, .17, .075]) * (.55 + .8 * noise(90, 14))[..., None]; C = C * (1 - rust[..., None]) + rc * rust[..., None]
hgt += .0025 * noise(12, 3, 3) + rust * .0008 * noise(200, 30, 2) - scr * .0006; dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) / (2 * 5 / W); dy = np.gradient(hgt, .46 / H, axis=0); L = np.sqrt(1 + dx * dx + dy * dy); shine = np.clip((1 - rust * 1.3) * (1 - dirt * .9) * (.72 + .28 * tone) - drip * .5, 0, 1)
for n, a in (('t_rail', C), ('s_rail', np.dstack([shine, .5 - .5 * dx / L, .5 - .5 * dy / L]))):
    im = bpy.data.images.new(n, W, H); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([np.clip(a, 0, 1), np.ones((H, W))]).astype('f').ravel()); im.filepath_raw = f'{OUT}/{n}.png'; im.file_format = 'PNG'; im.save(); print('SAVED', n)
