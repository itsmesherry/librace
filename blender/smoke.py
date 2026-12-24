# Tyre smoke as a film: a real fluid simulation, seen from the side, with the light that reaches the eye worked out through its depth for a lamp on the right, on the left and above.
# Run: Blender -b -P blender/smoke.py -- <outdir>     Writes smoke.png: 8x8 frames, two puffs of 32. R = lit from the right, G = from the left, B = from above, A = how much it hides.
import bpy, sys, math, random, numpy as np, tempfile
OUT = sys.argv[sys.argv.index('--') + 1]; RES, PX, N = int(next((a[4:] for a in sys.argv if a.startswith('res=')), 80)), 192, 32
def sim(seed):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.frame_start, s.frame_end = 1, 200; R = random.Random(seed)
    bpy.ops.mesh.primitive_cube_add(size=4); dom = bpy.context.object; m = dom.modifiers.new('f', 'FLUID'); m.fluid_type = 'DOMAIN'; d = m.domain_settings
    d.domain_type = 'GAS'; d.resolution_max = RES; d.cache_type = 'REPLAY'; d.cache_directory = tempfile.mkdtemp(); d.alpha = .02; d.beta = 0; d.vorticity = .16; d.use_adaptive_domain = False; d.time_scale = 1; d.gravity = (0, 0, -9.81)
    for i in range(34): # jets of smoke bursting out of a ball, each its own way
        v = [R.gauss(0, 1) for _ in range(3)]; l = math.hypot(*v); v = [q / l for q in v]; sp = R.uniform(.9, 2.3); r = R.uniform(.05, .46)
        bpy.ops.mesh.primitive_ico_sphere_add(radius=R.uniform(.12, .22), subdivisions=2, location=[q * r for q in v]); f = bpy.context.object.modifiers.new('f', 'FLUID'); f.fluid_type = 'FLOW'; fl = f.flow_settings
        fl.flow_type = 'SMOKE'; fl.flow_behavior = 'INFLOW'; fl.density = 1; fl.temperature = 0; fl.use_initial_velocity = True; fl.velocity_coord = [q * sp for q in v]; fl.surface_distance = .5; fl.use_inflow = True
        fl.keyframe_insert('use_inflow', frame=1); fl.use_inflow = False; fl.keyframe_insert('use_inflow', frame=6)
    bpy.ops.object.effector_add(type='TURBULENCE', location=(0, 0, 0)); t = bpy.context.object.field; t.strength = 1.1; t.size = .6; t.noise = .5; t.seed = seed
    out = []; pick = {round(4 + 50 * (i / (N - 1)) ** 1.1): i for i in range(N)}
    for f in range(1, 55):
        s.frame_set(f)
        if f in pick:
            q = dom.evaluated_get(bpy.context.evaluated_depsgraph_get()).modifiers['f'].domain_settings; a = np.array(q.density_grid, 'f'); r = tuple(q.domain_resolution); a = a.reshape(r[2], r[1], r[0]); out.append(a); print('SIM', seed, f, r, a.max().round(2), a.mean().round(4), flush=True)
    return out
def light(rho, age): # rho[z, y, x], seen along +y. How far light gets through smoke is worked out cell by cell; scattered light goes further than straight light, so two depths are mixed
    h = 4 / rho.shape[0]; k = 13 * h; rho = np.clip(rho, 0, 1.2); body = np.exp(-np.cumsum(rho * k, 1) + rho * k); w = body * (1 - np.exp(-rho * k)); A = w.sum(1)
    def lit(ax, rev):
        q = np.flip(rho, ax) if rev else rho; d = np.cumsum(q, ax) - q * .5; d = np.flip(d, ax) if rev else d; return (((.66 * np.exp(-d * k * .6) + .34 * np.exp(-d * k * .13)) * w).sum(1) + .7 * .02) / (A + .02)
    return np.stack([lit(2, True), lit(2, False), lit(0, True), A], -1) # from +x, from -x, from above
def fit(im, w): # the middle w of the box, to PX square, bilinear, gone before the edge
    n = im.shape[0]; g = ((np.arange(PX) + .5) / PX - .5) * n * w + n / 2 - .5; i = np.clip(np.floor(g).astype(int), 0, n - 2); f = np.clip(g - i, 0, 1)[:, None, None]; im = im[i] * (1 - f) + im[i + 1] * f; f = f.reshape(1, -1, 1); o = im[:, i] * (1 - f) + im[:, i + 1] * f; q = (np.arange(PX) + .5) / PX * 2 - 1; o[..., 3] *= np.clip((1 - np.hypot(q[:, None], q[None])) * 2.6, 0, 1); return o
if __name__ == '__main__':
    S = np.zeros((8 * PX, 8 * PX, 4), 'f')
    for p in range(2):
        for i, rho in enumerate(sim(3 + p * 4)):
            c = i + p * N; S[(7 - c // 8) * PX:(8 - c // 8) * PX, (c % 8) * PX:(c % 8 + 1) * PX] = fit(light(rho, i / N), .42 + .56 * (i / (N - 1)) ** .8)
    np.save(OUT + '/smoke.npy', S); e = np.clip(S, 0, 1); print('EDGE', [round(float(e[..., 3][k::PX].max()), 3) for k in (0, PX - 1)])
    im = bpy.data.images.new('smoke', 8 * PX, 8 * PX, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'CHANNEL_PACKED'; im.pixels.foreach_set(e.ravel()); im.filepath_raw = OUT + '/smoke.png'; im.file_format = 'PNG'; im.save()
    v = bpy.data.images.new('v', 8 * PX, 8 * PX); a = e[..., 3:]; c = (.25 + .75 * e[..., :1] + .3 * e[..., 2:3]) * .8; q = np.concatenate([np.repeat(c * a + .16 * (1 - a), 3, 2), np.ones_like(a)], 2); v.pixels.foreach_set(q.ravel()); v.filepath_raw = OUT + '/view.png'; v.file_format = 'PNG'; v.save(); print('DONE')
