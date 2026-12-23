# Bakes what the sky still sees of the road under and around each car, wheels on, into models/ao_<car>.png.
# Run: Blender -b -P blender/contact.py -- models [car ...]. Image: 1.75 x the car's width, 1.3 x its length, nose up.
import bpy, sys, os, math
import numpy as np
from mathutils import Matrix, Vector
A = sys.argv[sys.argv.index('--') + 1:]; D = A[0]; R, SINK = .345, .004
BIG = {'bus_lo': [[-2.75, 2.75], [1.142, 1.142]], 'truck_lo': [[-3.32, 3.2], [1.11, 1]]}
for key in A[1:] or ['halcyon', 'solenne', 'ibex', 'corvid', 'aurelian', 'sedan_lo', 'hatch_lo', 'van_lo', 'bus_lo', 'truck_lo']:
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; bpy.ops.import_scene.gltf(filepath=f'{D}/{key}.glb')
    body = bpy.data.objects['body']; bpy.context.view_layer.update(); W = body['W']
    paint = [o for o in [body, *body.children_recursive] if o.type == 'MESH']; ys = [(o.matrix_world @ o.data.vertices[i].co).y for o in paint for f in o.data.polygons if o.material_slots[f.material_index].material.name.split('.')[0] == 'paint' for i in f.vertices]; L = max(ys) - min(ys)
    if key not in BIG:
        for i, n in enumerate(('wheelF', 'wheelR')):
            w = bpy.data.objects[n]; base = w.matrix_world.copy()
            for s in (1, -1):
                for o in [w, *w.children_recursive]:
                    if o.type == 'MESH': c = o.copy(); sc.collection.objects.link(c); c.parent = None; c.matrix_world = Matrix.Translation((s * body['tw'][i], -body['axles'][i], R - SINK)) @ Matrix.Rotation(0 if s > 0 else math.pi, 4, 'Z') @ base.inverted() @ o.matrix_world
            for o in [w, *w.children_recursive]: o.hide_render = True
    dark = bpy.data.materials.new('dark'); dark.use_nodes = True; dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .12, .12, 1)
    for o in sc.objects:
        if o.type == 'MESH': o.data.materials.clear(); o.data.materials.append(dark); o.visible_camera = False
    me = bpy.data.meshes.new('g'); q = 40; me.from_pydata([(-q, -q, 0), (q, -q, 0), (q, q, 0), (-q, q, 0)], [], [(0, 1, 2, 3)]); g = bpy.data.objects.new('g', me); sc.collection.objects.link(g); wm = bpy.data.materials.new('w'); wm.use_nodes = True; nt = wm.node_tree; nt.nodes.clear(); d = nt.nodes.new('ShaderNodeBsdfDiffuse'); d.inputs[0].default_value = (1, 1, 1, 1); nt.links.new(d.outputs[0], nt.nodes.new('ShaderNodeOutputMaterial').inputs[0]); me.materials.append(wm)
    wd = bpy.data.worlds.new('w'); wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1); sc.world = wd
    X, Y = W * 1.75, L * 1.3; cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = Y; cam.data.sensor_fit = 'VERTICAL'; cam.location = (0, 0, 12);
    h = 512 if '_lo' not in key else 256; w = round(h * X / Y / 4) * 4; sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.engine = 'CYCLES'; sc.cycles.samples = 256; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 2; sc.view_settings.view_transform = 'Raw'
    sc.render.image_settings.file_format = 'OPEN_EXR'; tmp = os.path.join(bpy.app.tempdir, 'ao.exr'); sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp); im.colorspace_settings.name = 'Non-Color'; a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[..., 0]
    # Beside the car the sun still lands, so only the sky's share is lost there; underneath, both are. Fade out before the image ends.
    s = np.clip((a - .12) / .5, 0, 1); s = s * s * (3 - 2 * s); a = a + (1 - a) * .5 * s
    y, x = np.mgrid[0:h, 0:w]; e = np.minimum(np.minimum(x + .5, w - x - .5) / w, np.minimum(y + .5, h - y - .5) / h); e = np.clip(e / .09, 0, 1); a = 1 - (1 - a) * e * e * (3 - 2 * e)
    a = np.clip(a, 0, 1) ** (1 / 2.2); out = bpy.data.images.new('o', w, h); out.colorspace_settings.name = 'Non-Color'; out.pixels = np.dstack([a, a, a, np.ones_like(a)]).ravel().tolist(); sc.render.image_settings.file_format = 'PNG'; out.file_format = 'PNG'; out.filepath_raw = f'{D}/ao_{key}.png'; out.save(); print('AO', key, w, h, 'under the middle %.2f' % a[h // 2, w // 2], 'edge %.2f' % a[0, 0])
