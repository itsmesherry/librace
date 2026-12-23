# City surfaces for Material Maker 1.8 (MIT, github.com/RodZill4/material-maker): concrete.ptex is a cast panel 3 m long and 1 m high, paving.ptex 2.4 m of pavement slabs, wear.ptex 12 m of damage to lay over tarmac.
# 1. python3 blender/concrete.py <dir>   2. "Material Maker" --export-material --target Blender -o <dir> <dir>/*.ptex
# 3. Blender -b -P blender/concrete.py -- <dir> models    packs R = brightness (mean .5), GB = surface normal xy, like the other s_ files.
import sys, json
if '--' in sys.argv:
    import bpy, numpy as np
    src, out = sys.argv[sys.argv.index('--') + 1:][:2]
    def load(f):
        im = bpy.data.images.load(f); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(h, w, 4)[..., :3] if 'wear' in f else a.reshape(h // 2, 2, w // 2, 2, 4).mean((1, 3))[..., :3]
    for name in ('concrete', 'paving', 'wear'):
        k = load(f'{src}/{name}_albedo.png'); c, n = k[..., 0], load(f'{src}/{name}_normal.png'); print('SURFACE', name, 'tone', c.mean(), c.std(), 'normal', n.mean((0, 1)), n.std((0, 1)))
        h, w = c.shape; a = np.ones((h, w, 4), np.float32); a[..., 0] = np.clip(c / c.mean() * .5, 0, 1); a[..., 1:3] = n[..., :2]
        if name == 'wear': a[..., :3] = k
        im = bpy.data.images.new('o', w, h); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(a.ravel()); im.filepath_raw = f'{out}/s_{name}.png'; im.file_format = 'PNG'; im.save()
    sys.exit()
N, C = [], []
def node(name, typ, ins=(), port=0, **p):
    N.append(dict(name=name, type=typ, node_position=dict(x=len(N) * 220 % 1760, y=len(N) // 8 * 260), parameters=p))
    for to, src in enumerate(ins):
        if src: C.append({'from': src, 'from_port': port, 'to': name, 'to_port': to})
    return name
def noise(name, kind, x, y, it=4, pers=.55): return node(name, 'fbm2', noise=kind, scale_x=x, scale_y=y, folds=0, iterations=it, persistence=pers, offset=0)
def ramp(name, src, *pts): return node(name, 'colorize', [src], gradient=dict(type='Gradient', interpolation=1, points=[dict(pos=p, r=v, g=v, b=v, a=1) for p, v in pts]))
def mul(name, a, b, k=1): return node(name, 'blend', [a, b], blend_type=2, amount=k)
patchy = ramp('patchy', noise('n_patchy', 1, 9, 3, 6, .6), (.25, .62), (.75, 1))        # tone where the pour dried unevenly
grit = ramp('grit', noise('n_grit', 0, 180, 60, 3, .7), (.2, .72), (.8, 1))              # sand
pits = ramp('pits', noise('n_pits', 3, 84, 28, 2, .8), (.05, .3), (.16, 1))                 # air holes left by the mould...
some = ramp('some', noise('n_some', 1, 14, 5, 3), (.45, 0), (.6, 1))                     # ...in places
holes = node('holes', 'blend', [pits, node('white', 'uniform', color=dict(type='Color', r=1, g=1, b=1, a=1)), some], blend_type=0, amount=1)
runs = ramp('runs', noise('n_runs', 1, 38, 1, 5, .75), (.25, .55), (.58, 1))               # rain streaks, top to bottom
seam = ramp('seam', node('panel', 'bricks', pattern=0, repeat=1, rows=1, columns=1, row_offset=0, mortar=.005, bevel=.006, round=0, corner=.1), (0, .12), (1, 1))
height = mul('h3', mul('h2', mul('h1', patchy, grit, .5), holes, .8), seam)
tone = mul('t4', mul('t3', mul('t2', mul('t1', patchy, grit, .8), runs, .6), holes, .45), seam)
def finish(name, tone, height, rough):
    nm = node('normal', 'normal_map', [height], param0=11, param1=rough, param2=0, param4=0)
    node('Material', 'material', [tone, None, None, None, nm], albedo_color=dict(type='Color', r=1, g=1, b=1, a=1), metallic=0, roughness=1, normal=1, ao=1, emission_energy=1, depth_scale=0, sss=0, flags_transparent=False, size=11)
    json.dump(dict(name=name, label='Graph', type='graph', node_position=dict(x=0, y=0), parameters={}, nodes=N, connections=C), open(f'{sys.argv[1]}/{name}.ptex', 'w'), indent=1); N.clear(); C.clear()
finish('concrete', tone, height, .13)
# Pavement: 60 x 40 cm slabs in running bond, each its own tone, with sand, stains, dropped chewing gum and dark joints.
slab = node('slabs', 'bricks', pattern=0, repeat=1, rows=6, columns=4, row_offset=.5, mortar=.012, bevel=.016, round=0, corner=.1)
each = node('each', 'colorize', [slab], port=1, gradient=dict(type='Gradient', interpolation=1, points=[dict(pos=0, r=.66, g=.66, b=.66, a=1), dict(pos=1, r=1, g=1, b=1, a=1)]))
stain = ramp('stain', noise('n_stain', 1, 5, 5, 6, .65), (.3, .6), (.62, 1)); sand = ramp('sand', noise('n_sand', 0, 150, 150, 3, .7), (.2, .74), (.8, 1))
gum = node('gum', 'blend', [ramp('dots', noise('n_gum', 3, 17, 17, 1), (.05, .5), (.08, 1)), node('white', 'uniform', color=dict(type='Color', r=1, g=1, b=1, a=1)), ramp('few', noise('n_few', 1, 5, 5, 2), (.6, 0), (.66, 1))], blend_type=0, amount=1); joint = ramp('joint', slab, (0, .16), (1, 1))
finish('paving', mul('p4', mul('p3', mul('p2', mul('p1', each, sand, .8), stain, .8), gum, .6), joint), mul('q2', mul('q1', each, sand, .4), joint), .14)
# Road wear, 12 m square: R (and G) = fine cracks, B = stains and uneven ageing. White means untouched.
def bent(name, src, k, *n): return node(name, 'warp', [src, noise('n_' + name, 1, *n)], mode=0, amount=k, eps=.02)
def net(name, x, y): node(name, 'voronoi', scale_x=x, scale_y=y, stretch_x=1, stretch_y=1, intensity=1, randomness=.95); return node(name + '_b', 'colorize', [name], port=1, gradient=dict(type='Gradient', interpolation=1, points=[dict(pos=0, r=0, g=0, b=0, a=1), dict(pos=1, r=1, g=1, b=1, a=1)]))
def where(name, line, seed, lo, hi): return node(name, 'blend', [line, node('w_' + name, 'uniform', color=dict(type='Color', r=1, g=1, b=1, a=1)), ramp('m_' + name, noise('s_' + name, 1, *seed), (lo, 0), (hi, 1))], blend_type=0, amount=1)
fine = where('fine', ramp('fine_l', bent('fine_w', net('fine_n', 26, 26), .05, 9, 9, 5, .6), (.0, 0), (.05, 1)), (4, 5, 4), .5, .6)
age = noise('age', 1, 4, 4, 7, .62)
N.append(dict(name='rgb', type='combine', node_position=dict(x=0, y=900), parameters={})); [C.append({'from': q, 'from_port': 0, 'to': 'rgb', 'to_port': i}) for i, q in enumerate([fine, fine, age])]
finish('wear', 'rgb', fine, .1)
