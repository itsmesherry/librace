# Photographs plant scans (Poly Haven, CC0) from 16 sides for the game's view-turning trees. Run: Blender -b -P blender/plants.py -- <folder of models> <outdir> <region>
# p_<region>.webp: colour + cut-out. n_<region>.webp: R, G = surface direction as seen by the camera (right, up), B = how open to the sky each spot is.
import bpy, sys, math, json, numpy as np
from mathutils import Vector
SRC, OUT, REG = sys.argv[sys.argv.index('--') + 1:][:3]; SIDES = 16
# rows of the atlas: (model, object name contains, cell height px, crop: metres up to keep or 0)
SETS = {'pass': [('fir_sapling_medium', '_a_', 512), ('fir_sapling_medium', '_b_', 512), ('fir_sapling_medium', '_c_', 512), ('searsia_lucida', 0, 256), ('grass_medium_02', 0, 256)],
        'coast': [('island_tree_02', 0, 512), ('searsia_burchellii', 0, 512), ('searsia_burchellii', 1, 512), ('searsia_lucida', 0, 256), ('grass_medium_02', 0, 256)],
        'mesa': [('quiver_tree_01', 0, 512), ('wild_rooibos_bush', 0, 512), ('shrub_02', 0, 512), ('wild_rooibos_bush', 1, 256), ('grass_medium_02', 0, 256)]}
W = 4096 // SIDES; H = sum(r[2] for r in SETS[REG]); COL, NRM = np.zeros((H, 4096, 4), np.float32), np.zeros((H, 4096, 4), np.float32); COL[..., 3] = 0; NRM[...] = (.5, .5, 1, 1)
def cutout(m):  # these downloads carry no alpha: needles sit on black
    t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); l = b.inputs['Base Color'].links
    if not l: return
    c = l[0].from_socket; r = t.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .004; r.inputs['From Max'].default_value = .016; g = t.nodes.new('ShaderNodeRGBToBW'); t.links.new(c, g.inputs[0]); t.links.new(g.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], b.inputs['Alpha'])
y0 = 0; info = []
for model, pick, ch in SETS[REG]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{model}/{model}.gltf'); sc = bpy.context.scene
    ob = sorted([o for o in sc.objects if o.type == 'MESH'], key=lambda o: -o.dimensions.z); keep = [o for o in ob if pick in o.name] if isinstance(pick, str) else [ob[min(pick, len(ob) - 1)]]
    print('HAVE', model, [(o.name, [round(v, 2) for v in o.dimensions]) for o in ob][:8])
    if 'grass' in model:  # one blade cluster is too thin to read from a car: plant a clump of all the variants
        import random; rn = random.Random(3); keep = []
        for i in range(26): s = ob[i % len(ob)]; c = s.copy(); sc.collection.objects.link(c); q = rn.random() ** .7 * .42; f = rn.random() * 6.28; c.location = (q * math.cos(f), q * math.sin(f), 0); c.rotation_mode = 'XYZ'; c.rotation_euler = (0, 0, rn.random() * 6.28); c.scale = [rn.uniform(.8, 1.5)] * 3; keep.append(c)
        bpy.context.view_layer.update()
    for o in ob:
        if o not in keep: bpy.data.objects.remove(o)
    soft = {m['name'] for m in json.load(open(f'{SRC}/{model}/{model}.gltf')).get('materials', []) if m.get('alphaMode', 'OPAQUE') != 'OPAQUE'}
    for m in bpy.data.materials:
        if m.name in soft: cutout(m)
    print('SOFT', model, soft)
    P = [o.matrix_world @ Vector(c) for o in keep for c in o.bound_box]; z0 = min(p.z for p in P); z1 = max(p.z for p in P); co = np.concatenate([np.array([o.matrix_world @ v.co for v in list(o.data.vertices)[::97]]) for o in keep])
    low = co[co[:, 2] < z0 + .06 * (z1 - z0)] if ch == 512 else co; low = low if len(low) > 3 else co; cx, cy = np.median(low[:, 0]), np.median(low[:, 1]); rad = float(np.percentile(np.hypot(co[:, 0] - cx, co[:, 1] - cy), 99.7)) * 1.02; tall = (z1 - z0) * 1.01
    w = 2 * rad; h = tall; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(w, h); cam.clip_end = 500; co_ = bpy.data.objects.new('c', cam); sc.collection.objects.link(co_); sc.camera = co_
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 24; sc.render.film_transparent = True; sc.render.use_persistent_data = True
    try:
        pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d, 'use', True) for d in pr.devices]; sc.cycles.device = 'GPU'
    except Exception as e: print('cpu', e)
    # the cell is filled edge to edge; the game stretches it back to the true size
    sc.render.resolution_x, sc.render.resolution_y = W, ch; sc.render.pixel_aspect_x, sc.render.pixel_aspect_y = ((w / W) / (h / ch), 1) if (w / W) >= (h / ch) else (1, (h / ch) / (w / W))
    cam.sensor_fit = 'VERTICAL'; cam.ortho_scale = h
    vl = sc.view_layers[0]; vl.use_pass_normal = vl.use_pass_diffuse_color = vl.use_pass_ambient_occlusion = True; sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = rad * .7
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER' if hasattr(sc.render.image_settings, 'media_type') is False else sc.render.image_settings.file_format
    try: sc.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    except Exception: pass
    sc.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'; sc.render.image_settings.color_depth = '16'
    for k in range(SIDES):
        a = k / SIDES * math.tau; d = Vector((math.cos(a), math.sin(a), 0)); co_.location = Vector((cx, cy, (z0 + z1) / 2)) + d * 60; co_.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); f = f'{bpy.app.tempdir}v.exr'; sc.render.filepath = f; bpy.ops.render.render(write_still=True)
        import OpenImageIO as oiio
        sp = oiio.ImageInput.open(f); layers = {}
        while True:
            s = sp.spec(); px = sp.read_image('float').reshape(s.height, s.width, -1)
            for i, n in enumerate(s.channelnames): layers[n] = px[..., i]
            if not sp.seek_subimage(sp.current_subimage() + 1, 0): break
        sp.close(); g = lambda p, c: next(v for n, v in layers.items() if p in n and n.endswith('.' + c))
        al = np.clip(g('Combined', 'A'), 0, 1); inv = 1 / np.maximum(al, .02); right = Vector((-math.sin(a), math.cos(a), 0)); N = np.dstack([g('Normal', c) for c in 'XYZ']); c = np.dstack([g('Diffuse Color', c) for c in 'RGB']) * inv[..., None]; ao = np.mean([g('Ambient Occlusion', q) for q in 'RGB'], 0) * inv if any('Ambient' in n for n in layers) else al
        nx = (N @ np.array(right)) * inv; nz = N[..., 2] * inv; s_ = np.s_[y0:y0 + ch, k * W:(k + 1) * W]
        # bleed colour outwards under the cut-out so edges never pick up black
        m = (al > .3).astype(np.float32); cc, mm = c * m[..., None], m.copy()
        for q in (1, 2, 4, 8, 16):
            for ax in (0, 1): cc = cc + np.roll(cc, q, ax) * .5 + np.roll(cc, -q, ax) * .5; mm = mm + np.roll(mm, q, ax) * .5 + np.roll(mm, -q, ax) * .5
        fill = cc / np.maximum(mm, 1e-4)[..., None]; c = np.where(al[..., None] > .3, c, fill); srgb = np.where(c < .0031, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - .055)
        COL[s_][..., :3] = np.clip(srgb, 0, 1); COL[s_][..., 3] = al; NRM[s_][..., 0] = np.clip(nx * .5 + .5, 0, 1); NRM[s_][..., 1] = np.clip(nz * .5 + .5, 0, 1); NRM[s_][..., 2] = np.clip(ao, 0, 1)
    info.append([round(1 - (y0 + ch) / H, 4), round(ch / H, 4), round(w, 2), round(h, 2)]); y0 += ch; print('DONE', model, 'fill', round(float(COL[y0 - ch:y0, :, 3].mean()), 2), 'mean', COL[y0 - ch:y0][COL[y0 - ch:y0, :, 3] > .5][:, :3].mean(0).round(2), flush=True)
def save(a, name, q):
    a = a[::-1]; im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=True); im.alpha_mode = 'CHANNEL_PACKED'; im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel()); im.filepath_raw = f'{OUT}/{name}.webp'; im.file_format = 'WEBP'; im.save(quality=q)
save(COL, 'p_' + REG, 90); save(NRM.reshape(H // 2, 2, 2048, 2, 4).mean((1, 3)), 'n_' + REG, 88); print('ROWS', REG, info)
