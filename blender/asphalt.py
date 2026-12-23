# Packed road stones, 2.1 m square, tileable. Run: Blender -b -P blender/asphalt.py -- models   (writes s_asphalt.png: R brightness, GB normal)
import bpy, numpy as np, sys
out, N, G = sys.argv[-1], 1024, 150; r = np.random.default_rng(7) # G stones across: about 14 mm each
jx, jy, size, tone = r.random((G, G)), r.random((G, G)), .30 + .32 * r.random((G, G)), r.random((G, G))
y, x = np.mgrid[0:N, 0:N] / N * G; ix, iy = x.astype(int), y.astype(int)
best = np.full((N, N), 9.); hgt = np.zeros((N, N)); col = np.zeros((N, N))
for a in (-1, 0, 1):
    for b in (-1, 0, 1):
        u, v = (ix + a) % G, (iy + b) % G; d = np.hypot((ix + a + jx[v, u] - x), (iy + b + jy[v, u] - y) * (.8 + .4 * tone[v, u])) / size[v, u]
        m = d < best; best = np.where(m, d, best); col = np.where(m, tone[v, u], col)
stone = np.clip((1.05 - best) / .3, 0, 1); hgt = stone * (.55 + .45 * np.sqrt(np.clip(1 - best ** 2, 0, 1)))
shade = np.where(col > .90, 1.0, np.where(col > .68, .56, .20 + .26 * col)) # a few pale stones, some grey, most coated in tar
c = .15 * (1 - stone) + shade * stone + r.normal(0, .025, (N, N)); c = np.clip(c * .38 / c.mean(), 0, 1)
gx, gy = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1), np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0); k = 1 / np.sqrt(gx ** 2 + gy ** 2 + 1)
px = np.ones((N, N, 4), np.float32); px[..., 0] = c; px[..., 1] = .5 - gx * k * .5; px[..., 2] = .5 - gy * k * .5
assert abs(px[..., 1:3].mean() - .5) < .01 and .33 < c.mean() < .42
im = bpy.data.images.new('a', N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(px.ravel()); im.filepath_raw = out + '/s_asphalt.png'; im.file_format = 'PNG'; im.save(); print('ASPHALT', c.mean())
