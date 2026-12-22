# Models four kinds of city wall and photographs them flat for the game. Run: Blender -b -P blender/facades.py -- <outdir> [style...]
# Each picture is 4 bays (2.6 m) by 4 floors (3.2 m): shops along the bottom, then three ordinary floors that repeat upwards.
# f_<style>.webp: colour, alpha = 1 on glass and .5 on wall. g_<style>.webp: R, G = surface direction (right, up), B = how open each spot is.
import bpy, sys, random, numpy as np
from mathutils import Matrix, Vector, Euler
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; N = 1024; BW, FH = 2.6, 3.2
def mat(name, col, rough=.8, noise=.25, brick=None, glass=0):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; L = t.links.new; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Roughness'].default_value = rough
    b.inputs['Base Color'].default_value = (*col, 1)
    if glass: b.inputs['Emission Color'].default_value = (1, 1, 1, 1); b.inputs['Emission Strength'].default_value = 1; return m
    new = lambda k, **kw: [n := t.nodes.new(k), [n.inputs[a].__setattr__('default_value', v) for a, v in kw.items()]][0]
    geo = t.nodes.new('ShaderNodeNewGeometry'); mp = lambda s: [q := new('ShaderNodeMapping'), L(geo.outputs['Position'], q.inputs[0]), q.inputs['Scale'].__setattr__('default_value', s)][0]
    grime = new('ShaderNodeTexNoise', Scale=1., Detail=8.); L(mp((2.2, 2.2, .22)).outputs[0], grime.inputs['Vector']); fine = new('ShaderNodeTexNoise', Scale=1., Detail=6.); L(mp((9, 9, 9)).outputs[0], fine.inputs['Vector'])
    if brick:
        q = new('ShaderNodeTexBrick', Scale=1., **{'Mortar Size': .009, 'Brick Width': .23, 'Row Height': .078, 'Bias': -.1}); s = mp((1, 1, 1)); s.inputs['Rotation'].default_value = (-1.5708, 0, 0); L(s.outputs[0], q.inputs['Vector'])
        for i, c in (('Color1', col), ('Color2', brick), ('Mortar', (.30, .27, .24))): q.inputs[i].default_value = (*c, 1)
        base = q.outputs['Color']; bp = new('ShaderNodeBump', Strength=.7, Distance=.012); bp.invert = True; L(q.outputs['Fac'], bp.inputs['Height'])
    else:
        r = t.nodes.new('ShaderNodeRGB'); r.outputs[0].default_value = (*col, 1); base = r.outputs[0]; bp = new('ShaderNodeBump', Strength=.35, Distance=.02); L(fine.outputs[0], bp.inputs['Height'])
    L(bp.outputs[0], b.inputs['Normal'])
    for src, k in ((grime, noise * 2.2), (fine, noise)):  # rain streaks, then fine mottling
        r = new('ShaderNodeMapRange', **{'From Min': .3, 'From Max': .7, 'To Min': 1 - k * .5, 'To Max': 1 + k * .35}); L(src.outputs[0], r.inputs[0]); x = t.nodes.new('ShaderNodeVectorMath'); x.operation = 'SCALE'; L(base, x.inputs[0]); L(r.outputs[0], x.inputs['Scale']); base = x.outputs[0]
    L(base, b.inputs['Base Color']); return m
def build(style):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; rn = random.Random(5 + style); cache = {}
    M = dict(wall=mat('wall', [(.10, .115, .13), (.46, .41, .33), (.27, .095, .06), (.40, .39, .37)][style], noise=.3, brick=(.17, .055, .04) if style == 2 else None), trim=mat('trim', [(.16, .17, .18), (.56, .51, .42), (.50, .45, .37), (.52, .51, .49)][style], noise=.3), frame=mat('frame', [(.035, .04, .045), (.05, .045, .04), (.42, .40, .36), (.06, .06, .065)][style], .4, .08),
             dark=mat('dark', (.02, .02, .023), .5, .05), metal=mat('metal', (.36, .37, .38), .45, .3), sign=mat('sign', (.10, .10, .11), .5, .1), glass=mat('glass', (.02, .025, .03), glass=1))
    def box(m, x0, x1, z0, z1, y0, y1, bev=.012):  # y0 = back, y1 = how far it stands proud
        me = bpy.data.meshes.new('b'); v = [(x, -y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]; me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.materials.append(M[m]); o = bpy.data.objects.new('b', me); sc.collection.objects.link(o)
        import bmesh; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        if bev: q = o.modifiers.new('v', 'BEVEL'); q.width = bev; q.segments = 2
    def window(X, Z, x0, x1, z0, z1, deep, cols, rows, fr=.05):  # wall with a hole, then frame and glass set back in it
        box('wall', X, X + x0, Z, Z + FH, -.5, 0, 0); box('wall', X + x1, X + BW, Z, Z + FH, -.5, 0, 0); box('wall', X + x0, X + x1, Z, Z + z0, -.5, 0, 0); box('wall', X + x0, X + x1, Z + z1, Z + FH, -.5, 0, 0)
        pane(X + x0, X + x1, Z + z0, Z + z1, deep, cols, rows, fr)
    def pane(a, b, c, d, deep, cols, rows, fr=.05):
        box('glass', a, b, c, d, -deep - .1, -deep, 0)
        for i in range(cols + 1): x = a + (b - a) * i / cols; box('frame', x - fr / 2 - (i == cols) * fr / 2, x + fr / 2 + (i == 0) * fr / 2, c, d, -deep, -deep + .06, .006)
        for q in ([0, 1] if rows == 1 else [0, rows if isinstance(rows, float) else .5, 1]): z = c + (d - c) * q; box('frame', a, b, z - fr / 2, z + fr / 2, -deep, -deep + .07, .006)
    seed = {(i, j): (rn.random(), rn.random()) for i in range(4) for j in range(1, 4)}
    for i in range(-1, 5):
        X = i * BW
        # shop front: glazed bays, a door in every fourth, sign board and a lamp over it
        box('trim', X - .16, X + .16, 0, FH, -.6, .06); box('trim', X, X + BW, 0, .38, -.5, .02); box('sign', X + .16, X + BW - .16, 2.42, 3.0, -.4, .10); box('trim', X, X + BW, 3.0, FH, -.5, .2); pane(X + .16, X + BW - .16, .38, 2.42, .22, 1 if i % 4 != 2 else 2, .78 if i % 4 != 2 else 1, .07)
        for q in (.3, .7): box('metal', X + BW * q - .05, X + BW * q + .05, 3.02, 3.12, .2, .42)
        for j in range(1, 6):
            Z = j * FH; r, r2 = seed[i % 4, (j - 1) % 3 + 1]
            if style == 0:  # curtain wall: glass from slab to slab, metal spandrel, slim mullions
                box('wall', X, X + BW, Z, Z + .62, -.4, 0, .01); pane(X, X + BW, Z + .62, Z + FH, .05, 2, .76, .045); box('trim', X - .035, X + .035, Z, Z + FH, 0, .12, .01); box('trim', X, X + BW, Z + .58, Z + .66, 0, .07, .01)
            if style == 1:  # stone: tall paired windows under a lintel, panel below
                window(X, Z, .5, 2.1, .85, 2.75, .28, 2, .68); box('trim', X + .38, X + 2.22, Z + .70, Z + .86, 0, .13); box('trim', X + .42, X + 2.18, Z + 2.75, Z + 3.0, 0, .07); box('trim', X + .6, X + 2.0, Z + .18, Z + .55, 0, .035); box('trim', X, X + BW, Z - .05, Z + .07, 0, .09)
                for q in (.12, 2.3): box('trim', X + q, X + q + .18, Z + .07, Z + FH - .05, 0, .05)
            if style == 2:  # brick: sash windows, stone sill and lintel, a few air conditioners
                window(X, Z, .72, 1.88, .8, 2.62, .2, 1, .5, .075); box('trim', X + .6, X + 2.0, Z + .68, Z + .81, 0, .12); box('trim', X + .58, X + 2.02, Z + 2.62, Z + 2.88, 0, .05); box('trim', X + 1.2, X + 1.4, Z + 2.6, Z + 2.96, 0, .09)
                if (j - 1) % 3 == 0: box('trim', X, X + BW, Z - .02, Z + .16, 0, .1)
                if r < .36:
                    box('metal', X + .93, X + 1.67, Z + .84, Z + 1.26, -.1, .36, .02)
                    for q in range(6): box('dark', X + .97, X + 1.63, Z + .89 + q * .055, Z + .915 + q * .055, .3, .366, 0)
            if style == 3:  # apartments: sliding doors and a solid panel, slab edge showing
                box('trim', X, X + BW, Z - .02, Z + .24, -.3, .06); box('wall', X, X + .55, Z + .24, Z + FH, -.5, 0, 0); box('wall', X + .55, X + BW, Z + 2.65, Z + FH, -.5, 0, 0); pane(X + .55, X + BW, Z + .24, Z + 2.65, .22, 2 if i % 2 else 3, 1, .06)
                if r2 < .4: box('metal', X + .1, X + .45, Z + .3, Z + 1.0, 0, .28, .02); box('dark', X + .14, X + .41, Z + .38, Z + .72, .2, .286, 0)
                if i % 4 == 0: box('metal', X + .02, X + .09, Z, Z + FH, 0, .09, .02)
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; co.location = (2 * BW, -40, 2 * FH); co.rotation_euler = (1.570796, 0, 0); cam.sensor_fit = 'VERTICAL'; cam.ortho_scale = 4 * FH
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 32; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .8
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', True) for d in p.devices]; sc.cycles.device = 'GPU'
    sc.render.resolution_x = sc.render.resolution_y = N; sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = 1, FH / BW
    vl = sc.view_layers[0]; vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_ambient_occlusion = vl.use_pass_emit = True
    sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; f = f'{bpy.app.tempdir}w.exr'; sc.render.filepath = f; bpy.ops.render.render(write_still=True)
    import OpenImageIO as oiio
    sp = oiio.ImageInput.open(f); L = {}
    while True:
        s = sp.spec(); px = sp.read_image('float').reshape(s.height, s.width, -1)
        for i, n in enumerate(s.channelnames): L[n] = px[..., i]
        if not sp.seek_subimage(sp.current_subimage() + 1, 0): break
    sp.close(); g = lambda p, c: next(v for n, v in L.items() if p in n and n.endswith('.' + c))
    c = np.dstack([g('Diffuse Color', q) for q in 'RGB']); srgb = np.where(c < .0031, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055); gl = np.clip(g('Emission' if any('Emission' in n for n in L) else 'Emit', 'R'), 0, 1); ao = np.mean([g('Ambient Occlusion', q) for q in 'RGB'], 0)
    for a, nm, q in ((np.dstack([srgb, .5 + .5 * gl]), 'f_', 90), (np.dstack([g('Normal', 'X') * .5 + .5, g('Normal', 'Z') * .5 + .5, ao, np.ones((N, N))]), 'g_', 90)):
        im = bpy.data.images.new(nm, N, N, alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.ascontiguousarray(np.clip(a, 0, 1)[::-1], np.float32).ravel()); im.filepath_raw = f'{OUT}/{nm}{style}.webp'; im.file_format = 'WEBP'; im.save(quality=q)
    print('DONE', style, 'glass', gl.mean().round(2), 'colour', c.mean((0, 1)).round(2), 'open', ao.mean().round(2), flush=True)
for s in map(int, A[1:] or '0123'): build(s)
