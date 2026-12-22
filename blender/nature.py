# Makes the tyre-smoke art. Run: Blender -b -P blender/nature.py -- <outdir>
# Ground, rock, road and skies are photo scans (scans.py), and so are the plants (plants.py).
import bpy, sys, math, random, os, numpy as np
from mathutils import Vector, Matrix
OUT = sys.argv[sys.argv.index('--') + 1]; TMP = bpy.app.tempdir

# ---- tileable surfaces ----
N = 1024; rs = np.random.RandomState(4); fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij')
def norm(a): return (a - a.min()) / (a.max() - a.min())
def noise(lo, hi, p=1.0, ax=1, ay=1):  # band-limited periodic noise with 1/f^p falloff
    f = np.hypot(fx * ax, fy * ay); g = np.where((f >= lo) & (f <= hi), 1 / np.maximum(f, 1) ** p, 0); return norm(np.fft.ifft2(np.fft.fft2(rs.randn(N, N)) * g).real)
def blur(a, s): return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (math.pi * s / N) ** 2 * (fx ** 2 + fy ** 2))).real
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

