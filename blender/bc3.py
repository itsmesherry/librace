# GPU block compression (BC3) with every mip level, for the game's big colour atlases.
import gzip, numpy as np
def bc3(a):  # a: h, w, 4 floats in 0..1. Ends of each 4x4 block's colour line come from its bounding box, flipped where red runs against green or blue
    h, w = a.shape[:2]; b = a.reshape(h // 4, 4, w // 4, 4, 4).swapaxes(1, 2).reshape(-1, 16, 4); out = np.zeros(len(b), [('a0', 'u1'), ('a1', 'u1'), ('ai', 'u1', 6), ('c0', '<u2'), ('c1', '<u2'), ('ci', '<u4')])
    for s in range(0, len(b), 1 << 17):
        q = b[s:s + (1 << 17)]; o = out[s:s + (1 << 17)]; al = np.rint(q[..., 3] * 255); hi, lo = al.max(1), al.min(1); k = np.rint((hi[:, None] - al) / np.maximum(hi - lo, 1)[:, None] * 7).astype(np.uint64); k = np.where(k == 0, 0, np.where(k == 7, 1, k + 1)).astype(np.uint64)
        bits = (k << (np.arange(16, dtype=np.uint64) * np.uint64(3))).sum(1, dtype=np.uint64); o['a0'], o['a1'] = hi, lo; o['ai'] = bits[:, None].view('u1').reshape(-1, 8)[:, :6]
        c = q[..., :3]; m = c.mean(1, keepdims=True); d = c - m; cov = (d[..., 1:2] * d).sum(1); mx, mn = c.max(1), c.min(1); g = (mx - mn) / 16; mx, mn = mx - g, mn + g; f = cov < 0; e0, e1 = np.where(f, mn, mx), np.where(f, mx, mn); lv = np.array([31, 63, 31]); p0, p1 = np.rint(e0 * lv).astype(np.uint32), np.rint(e1 * lv).astype(np.uint32)
        pack = lambda p: p[:, 0] << 11 | p[:, 1] << 5 | p[:, 2]; v0, v1 = pack(p0), pack(p1); sw = v0 < v1; p0, p1 = np.where(sw[:, None], p1, p0), np.where(sw[:, None], p0, p1); o['c0'], o['c1'] = np.maximum(v0, v1), np.minimum(v0, v1)
        r0, r1 = p0 / lv, p1 / lv; ax = r1 - r0; u = ((c - r0[:, None]) * ax[:, None]).sum(2) / np.maximum((ax * ax).sum(1), 1e-6)[:, None]; k = np.clip(np.rint(u * 3), 0, 3).astype(np.uint32); k = np.array([0, 2, 3, 1], np.uint32)[k]; o['ci'] = (k << (np.arange(16, dtype=np.uint32) * 2)).sum(1, dtype=np.uint32)
    return out.tobytes()
def save(a, name, cut, OUT):  # rows already run bottom to top here once flipped; colours are averaged by how solid they are, so edges keep the leaf colour
    a = np.ascontiguousarray(a[::-1]).astype(np.float32); o = []
    while True:
        o.append(bc3(np.clip(a, 0, 1)))
        if min(a.shape[:2]) <= 4 or min(a.shape[:2]) // 2 % 4: break
        s = lambda v: v.reshape(v.shape[0] // 2, 2, v.shape[1] // 2, 2, -1).sum((1, 3)); w = a[..., 3:] + .02 if cut else np.ones_like(a[..., 3:]); a = np.dstack([s(a[..., :3] * w) / s(w), s(a[..., 3:]) / 4])
    open(f'{OUT}/{name}.bc3.gz', 'wb').write(gzip.compress(b''.join(o), 6)); print('SAVED', name, len(o), 'levels')
