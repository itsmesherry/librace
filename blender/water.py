# Wind waves, tileable. Run: Blender -b -P blender/water.py -- models   (writes s_water.png: R height, GB slope, all mean .5 and std .14)
import bpy, numpy as np, sys
out, N = sys.argv[-1], 1024; r = np.random.default_rng(11)
f = np.fft.fftfreq(N, 1 / N); kx, ky = np.meshgrid(f, f); k = np.hypot(kx, ky); k[0, 0] = 1
c = kx / k; spread = .04 + np.clip(c, 0, 1) ** 5                                        # most waves run with the wind (+x), a few across it
amp = np.sqrt(np.exp(-(11 / k) ** 2) / k ** 3.9 * spread) * np.exp(-(k / 300) ** 2); amp[0, 0] = 0
H = np.fft.fft2(r.normal(size=(N, N))) * amp; h = np.fft.ifft2(H).real; h /= h.std()
h = h + .22 * (h ** 2 - 1)                                                              # sharper crests, flatter troughs
F = np.fft.fft2(h); gx, gy = np.fft.ifft2(F * 1j * kx).real, np.fft.ifft2(F * 1j * ky).real; s = np.hypot(gx, gy).std()
px = np.ones((N, N, 4), np.float32)
for i, q in enumerate((h / h.std(), gx / gx.std(), gy / gx.std())): px[..., i] = np.clip(.5 + .14 * q, 0, 1)
assert abs(px[..., 0].mean() - .5) < .02 and np.abs(px[0] - px[-1]).mean() < .05        # tiles
im = bpy.data.images.new('w', N, N); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(px.ravel()); im.filepath_raw = out + '/s_water.png'; im.file_format = 'PNG'; im.save(); print('WATER', gy.std() / gx.std())
