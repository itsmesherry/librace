# Dry-stone walling for THE CORNICHE. Run: Blender -b -P blender/masonry.py -- models
# s_stone.png: one 2.4 m tile, R = brightness (mean .5), GB = surface normal. The courses are laid here; the face of every stone is a different piece of the rock scan (s_rock_face_03.png).
import bpy, sys, numpy as np
OUT = sys.argv[sys.argv.index('--') + 1]; N = 1024; rs = np.random.RandomState(8); im = bpy.data.images.load(f'{OUT}/s_rock_face_03.png'); im.colorspace_settings.name = 'Non-Color'; a = np.empty(N * N * 4, np.float32); im.pixels.foreach_get(a); rock = a.reshape(N, N, 4)[..., :3]
f = np.fft.fftfreq(N) * N; q = np.hypot(f[:, None], f[None])
def noise(lo, hi, p): g = np.where((q >= lo) & (q <= hi), 1 / np.maximum(q, 1) ** p, 0); n = np.fft.ifft2(np.fft.fft2(rs.randn(N, N)) * g).real; return n / n.std()
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32); X = xx + 7 * noise(3, 40, 1.4) + 1.5 * noise(30, 200, 1); Y = yy + 9 * noise(2, 30, 1.4) + 1.5 * noise(30, 200, 1)   # no line in a dry wall is straight
hs = rs.uniform(48, 104, 14); hs = np.r_[0, np.cumsum(hs / hs.sum() * N)]; H = np.zeros((N, N), np.float32); L = np.zeros((N, N), np.float32); G = np.full((N, N, 2), .5, np.float32); Y %= N
for j in range(14):
    ws = rs.uniform(.9, 2.6, rs.randint(7, 11)); ws = np.cumsum(ws / ws.sum() * N); off = rs.rand() * N; row = (Y >= hs[j]) & (Y < hs[j + 1]); u = (X + off) % N; a0 = 0
    for w in ws:
        m = row & (u >= a0) & (u < w); h = hs[j + 1] - hs[j]; lo = hs[j] + (h * rs.uniform(.0, .12)); d = np.minimum(np.minimum(u[m] - a0, w - u[m]), np.minimum(Y[m] - lo, hs[j + 1] - Y[m])); r = rs.uniform(9, 17); e = np.clip(d / r, 0, 1); sy, sx = rs.randint(0, N, 2)
        p = rock[(yy[m].astype(int) + sy) % N, (xx[m].astype(int) + sx) % N]; H[m] = (1 - (1 - e) ** 2.4) * rs.uniform(.75, 1.1); L[m] = (.55 + .9 * (p[:, 0] - .5) + rs.uniform(-.13, .13)) * (.16 + .84 * np.clip(d / 5, 0, 1)); G[m] = p[:, 1:]; a0 = w
gx, gy = [(np.roll(H, 1, k) - np.roll(H, -1, k)) * 5 for k in (1, 0)]; L *= 1 + .10 * noise(2, 12, 1); L = .5 + (L - L.mean()) * .17 / L.std()
o = np.ones((N, N, 4), np.float32); o[..., 0] = L; o[..., 1] = .5 + (G[..., 0] - .5) * .9 + gx * .34; o[..., 2] = .5 + (G[..., 1] - .5) * .9 + gy * .34; im = bpy.data.images.new('o', N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.clip(o, 0, 1).ravel()); im.filepath_raw = f'{OUT}/s_stone.png'; im.file_format = 'PNG'; im.save(); print('STONE', o[..., 0].mean())
