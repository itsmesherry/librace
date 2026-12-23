# Turns Poly Haven photo scans (CC0, polyhaven.com) into game art. Run: Blender -b -P blender/scans.py -- <folder with the downloads> <outdir>
# s_<name>.png: R = brightness (mean .5), GB = surface normal xy. c_<name>.jpg: colour divided by brightness, halved, so the game's own tints survive.
# sky_<name>.jpg: upper half of the sky, sun turned to u = .5, brightness scaled to mean 1 and stored as log2(1 + 16 c) / 9.908, so every step is the same 2.7% (HDR in world.js undoes it).
import bpy, sys, os, math, glob, numpy as np
SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
def load(f, raw=True):
    im = bpy.data.images.load(f)
    if raw: im.colorspace_settings.name = 'Non-Color'
    w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(h, w, 4)[..., :3]
def save(f, rgb, q=0):
    h, w, _ = rgb.shape; a = np.ones((h, w, 4), np.float32); a[..., :3] = np.clip(rgb, 0, 1); im = bpy.data.images.new('o', w, h); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.ravel()); im.filepath_raw = f'{OUT}/{f}'; im.file_format = 'JPEG' if q else 'PNG'
    im.save(quality=q) if q else im.save(); bpy.data.images.remove(im)
LUM = np.array([.2126, .7152, .0722], np.float32)
def flat(a, s):  # remove light and dark patches wider than the tile can hide
    f = np.fft.fftfreq(a.shape[0]) * a.shape[0]; g = np.exp(-(f[:, None] ** 2 + f[None] ** 2) / (2 * s * s)); lo = np.fft.ifft2(np.fft.fft2(a) * g).real; return a - (lo - a.mean()) * .6
for f in sorted(glob.glob(SRC + '/*_diff_1k.jpg')):
    n = os.path.basename(f)[:-12]; d = load(f); nm = load(f.replace('_diff_', '_nor_gl_')); l = d @ LUM; k = flat(l, 2.5); k = .5 + (k - k.mean()) * min(3, .15 / k.std()); save(f's_{n}.png', np.dstack([k, nm[..., 0], nm[..., 1]]))
    c = d / np.maximum(l, .03)[..., None]; c = c / c.mean((0, 1)); c = c.reshape(256, 4, 256, 4, 3).mean((1, 3)); save(f'c_{n}.jpg', c * .5, 92); print('SCAN', n, 'normal spread', round(float(nm[..., :2].std()), 3))
for f in sorted(glob.glob(SRC + '/*_puresky_*.hdr')):
    n = os.path.basename(f).split('_puresky')[0]; a = load(f); h, w, _ = a.shape; a = a[h // 2:]; h = a.shape[0]; l = a @ LUM; b = l[:h // 8 * 8, :].reshape(h // 8, 8, w // 8, 8).mean((1, 3)); y, x = np.unravel_index(b.argmax(), b.shape)
    a = np.roll(a, w // 2 - (x * 8 + 4), 1); l = np.roll(l, w // 2 - (x * 8 + 4), 1); el = (y * 8 + 4) / h * 90; away = np.r_[0:w // 3, w * 2 // 3:w]; row = lambda e0, e1: a[int(h * e0 / 90):int(h * e1 / 90)][:, away].mean((0, 1))
    m = float(np.median(l[int(h * .1):int(h * .7)])); fmt = lambda c: '[' + ', '.join(f'{v / m:.3f}' for v in c) + ']'; c = np.maximum(a / m, 0); save(f'sky_{n}.jpg', np.log2(1 + 16 * np.minimum(c, 60)) / 9.908, 95)
    print(f'SKY {n}: {{ el: {el:.1f}, hor: {fmt(row(1, 4))}, mid: {fmt(row(14, 26))}, top: {fmt(row(55, 80))} }}')
