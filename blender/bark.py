# Redwood bark, tileable: 1.5 m round the trunk by 3 m up. Run: Blender -b -P blender/bark.py -- models   (writes s_bark.png: R brightness, GB normal)
# Long upright plates that split and join, deep furrows between them, fibres on top. All of it is noise shaped in frequency, so it wraps by itself.
import bpy, numpy as np, sys
out, N = sys.argv[-1], 1024; r = np.random.default_rng(11); f = np.fft.fftfreq(N, 1 / N); fx, fy = np.meshgrid(f, f)
def band(kx, bx, by, ky=0): # noise with about kx plates across and features N/by long upwards
    s = np.exp(-((np.abs(fx) - kx) / bx) ** 2 - ((np.abs(fy) - ky) / by) ** 2); n = np.fft.ifft2(np.fft.fft2(r.normal(size=(N, N))) * s).real; return n / n.std()
def wrap(a, dx, dy): # a read at a shifted place, smoothly
    y, x = np.mgrid[0:N, 0:N]; x = x + dx; y = y + dy; i, j = np.floor(x).astype(int), np.floor(y).astype(int); u, v = x - i, y - j
    g = lambda q, p: a[p % N, q % N]; return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
sway = band(0, 3, 3.5) * 9 + band(5, 3, 7) * 3.5 # how far each plate leans
plate = np.abs(wrap(band(9, 4, 2.6), sway, 0)); furrow = step(.02, .75, plate) ** .7
rib = np.abs(wrap(band(30, 11, 6), sway * .8, 0)); fibre = wrap(band(90, 40, 12), sway * .6, 0); chip = band(16, 12, 14)
h = furrow * (.62 + .10 * chip.clip(-2, 2)) + .20 * step(0, .9, rib) * furrow + .035 * fibre.clip(-2.5, 2.5)
gx, gy = np.roll(h, -1, 1) - np.roll(h, 1, 1), (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5; k = 1 / np.sqrt((gx * 7) ** 2 + (gy * 7) ** 2 + 1)
c = .10 + .52 * step(.05, .8, h) + .10 * step(0, .9, rib) * furrow + .055 * fibre.clip(-2.5, 2.5) + .05 * band(3, 3, 3); c = np.clip(c * .42 / c.mean(), 0, 1)
px = np.ones((N, N, 4), np.float32); px[..., 0] = c; px[..., 1] = .5 - gx * 7 * k * .5; px[..., 2] = .5 - gy * 7 * k * .5
assert abs(px[..., 1:3].mean() - .5) < .01 and abs(px[:, 0, 0] - px[:, -1, 0]).mean() < .12 and .36 < c.mean() < .48
im = bpy.data.images.new('a', N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(px.ravel()); im.filepath_raw = out + '/s_bark.png'; im.file_format = 'PNG'; im.save(); print('BARK', c.mean(), h.min(), h.max())
