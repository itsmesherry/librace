# Builds the game's original cars. Run: Blender -b -P blender/cars.py -- <outdir> [car ...] [--preview dir]
# A car is one control cage: stations nose->tail, each an 11-point half ring (floor, sill, rocker, mid-door, shoulder, belt,
# glass base, glass top, roof edge, roof mid, centre) plus front/rear fascia grids. Subdivision makes the surfaces; patches become
# paint, glass, lamps and intakes; borders between panels become real shut lines.
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; PREV = A[A.index('--preview') + 1] if '--preview' in A else None
WANT = [a for a in A[1:] if not a.startswith('--') and a != PREV]
R, ARCH = .345, .392

# ring rows: (y, front/back sweep, [(x, z) * 11])
def ring(floor, w, rock, mid, sh, belt, gb, gt, re, rm, c): return [(w * .6, floor), (w * .93, floor + .01), rock, mid, sh, belt, gb, gt, re, rm, (0, c)]
CARS = {
 # low mid-engine wedge
 'halcyon': dict(ax=(1.30, -1.32), tw=.812, tyre=(.245, .315), wind=(3, 5), side=(3, 7), rearg=(7, 8), scoop=(7, (3, 4)), eye=(-.35, .10, 1.0), wing=1, spokes=10, st=[
  (2.18, .34, ring(.13, .84, (.86, .24), (.87, .36), (.85, .48), (.76, .545), (.66, .57), (.48, .585), (.34, .59), (.18, .595), .595)),
  (1.78, .16, ring(.13, .95, (.955, .27), (.95, .43), (.95, .60), (.87, .70), (.74, .69), (.56, .665), (.40, .665), (.20, .67), .675)),
  (1.30, .06, ring(.13, .96, (.965, .29), (.965, .48), (.975, .69), (.89, .795), (.77, .77), (.59, .73), (.42, .735), (.21, .745), .75)),
  (.86, .20, ring(.13, .955, (.96, .25), (.915, .44), (.955, .69), (.885, .80), (.80, .805), (.66, .80), (.48, .805), (.24, .815), .82)),
  (.42, .14, ring(.13, .955, (.96, .24), (.895, .43), (.945, .70), (.885, .805), (.815, .83), (.655, .985), (.49, 1.0), (.25, 1.015), 1.02)),
  (-.02, .07, ring(.13, .955, (.965, .24), (.895, .43), (.95, .715), (.895, .82), (.825, .85), (.625, 1.085), (.50, 1.125), (.26, 1.145), 1.15)),
  (-.42, .0, ring(.13, .955, (.97, .25), (.91, .44), (.965, .735), (.91, .84), (.825, .875), (.61, 1.09), (.49, 1.13), (.26, 1.15), 1.155)),
  (-.80, .0, ring(.13, .965, (.98, .27), (.945, .47), (.985, .765), (.93, .88), (.815, .91), (.59, 1.055), (.47, 1.095), (.25, 1.115), 1.12)),
  (-1.14, .0, ring(.13, .98, (.99, .29), (.985, .51), (1.0, .80), (.94, .92), (.79, .93), (.56, .995), (.44, 1.03), (.23, 1.05), 1.055)),
  (-1.48, .0, ring(.14, .985, (.99, .31), (.99, .53), (1.0, .815), (.93, .93), (.77, .93), (.54, .94), (.42, .965), (.22, .98), .985)),
  (-1.86, -.03, ring(.18, .96, (.97, .34), (.975, .55), (.975, .81), (.90, .92), (.74, .925), (.53, .92), (.40, .925), (.21, .93), .93)),
  (-2.12, -.10, ring(.24, .91, (.925, .38), (.93, .56), (.925, .77), (.86, .885), (.72, .905), (.53, .91), (.40, .912), (.21, .915), .915))]),
 # long-bonnet front-engine GT
 'solenne': dict(ax=(1.42, -1.38), tw=.80, tyre=(.255, .305), wind=(4, 6), side=(4, 8), rearg=(7, 9), scoop=(3, (3,)), eye=(-.36, -.30, 1.07), wing=0, spokes=7, st=[
  (2.28, .32, ring(.14, .82, (.84, .26), (.855, .42), (.84, .58), (.76, .655), (.66, .68), (.48, .70), (.34, .71), (.18, .715), .72)),
  (1.92, .16, ring(.14, .93, (.94, .28), (.945, .47), (.94, .67), (.865, .775), (.74, .785), (.56, .785), (.40, .80), (.20, .815), .82)),
  (1.42, .06, ring(.14, .955, (.96, .30), (.96, .51), (.97, .745), (.885, .865), (.76, .855), (.58, .845), (.42, .865), (.21, .885), .89)),
  (.92, .10, ring(.14, .945, (.95, .26), (.915, .47), (.95, .745), (.875, .87), (.78, .875), (.61, .88), (.44, .90), (.22, .92), .925)),
  (.44, .20, ring(.14, .94, (.945, .25), (.89, .46), (.935, .745), (.875, .865), (.80, .885), (.65, .895), (.48, .905), (.24, .925), .93)),
  (.06, .14, ring(.14, .94, (.945, .25), (.88, .455), (.93, .75), (.875, .87), (.81, .905), (.655, 1.065), (.49, 1.085), (.25, 1.105), 1.11)),
  (-.30, .07, ring(.14, .94, (.95, .25), (.885, .46), (.935, .76), (.88, .88), (.815, .92), (.625, 1.165), (.50, 1.21), (.26, 1.235), 1.24)),
  (-.72, .0, ring(.14, .945, (.955, .26), (.90, .47), (.95, .785), (.895, .90), (.81, .94), (.61, 1.175), (.485, 1.22), (.25, 1.245), 1.25)),
  (-1.12, .0, ring(.14, .965, (.975, .29), (.96, .52), (.985, .825), (.925, .935), (.79, .96), (.58, 1.115), (.455, 1.16), (.24, 1.185), 1.19)),
  (-1.52, .0, ring(.15, .97, (.98, .31), (.98, .55), (.985, .835), (.915, .945), (.765, .955), (.545, 1.02), (.42, 1.055), (.22, 1.075), 1.08)),
  (-1.92, -.03, ring(.20, .94, (.95, .35), (.955, .57), (.95, .82), (.875, .93), (.725, .945), (.52, .955), (.40, .965), (.21, .975), .98)),
  (-2.20, -.12, ring(.26, .88, (.895, .39), (.90, .58), (.895, .775), (.83, .89), (.70, .925), (.52, .94), (.40, .945), (.21, .95), .95))]),
 # compact rear-engine coupe
 'ibex': dict(ax=(1.22, -1.20), tw=.79, tyre=(.235, .305), wind=(3, 5), side=(3, 7), rearg=(6, 8), scoop=None, eye=(-.35, .02, 1.10), wing=2, spokes=5, st=[
  (2.02, .32, ring(.14, .80, (.82, .26), (.835, .41), (.82, .56), (.745, .635), (.65, .655), (.47, .655), (.34, .655), (.18, .66), .66)),
  (1.66, .16, ring(.14, .91, (.92, .28), (.925, .47), (.925, .68), (.845, .80), (.71, .785), (.53, .735), (.38, .73), (.20, .735), .74)),
  (1.22, .06, ring(.14, .925, (.935, .30), (.94, .51), (.945, .75), (.855, .885), (.73, .87), (.57, .815), (.41, .815), (.21, .825), .83)),
  (.78, .20, ring(.14, .915, (.92, .26), (.885, .47), (.915, .745), (.85, .865), (.77, .875), (.64, .875), (.47, .885), (.24, .90), .905)),
  (.38, .14, ring(.14, .91, (.915, .25), (.865, .46), (.91, .75), (.855, .87), (.785, .90), (.65, 1.08), (.49, 1.10), (.25, 1.12), 1.125)),
  (.0, .07, ring(.14, .91, (.92, .25), (.865, .46), (.915, .76), (.86, .88), (.79, .915), (.62, 1.19), (.50, 1.24), (.26, 1.265), 1.27)),
  (-.40, .0, ring(.14, .92, (.93, .26), (.88, .47), (.935, .785), (.88, .895), (.785, .93), (.605, 1.195), (.485, 1.245), (.25, 1.27), 1.275)),
  (-.80, .0, ring(.14, .945, (.955, .28), (.93, .50), (.97, .815), (.915, .92), (.77, .945), (.575, 1.12), (.455, 1.17), (.24, 1.20), 1.205)),
  (-1.20, .0, ring(.15, .96, (.975, .31), (.975, .54), (.985, .825), (.91, .935), (.75, .94), (.54, 1.01), (.42, 1.05), (.22, 1.075), 1.08)),
  (-1.60, .0, ring(.18, .945, (.96, .34), (.965, .56), (.96, .80), (.88, .905), (.715, .90), (.52, .91), (.40, .925), (.21, .94), .945)),
  (-1.90, -.06, ring(.22, .90, (.915, .37), (.925, .56), (.91, .75), (.84, .845), (.69, .85), (.51, .845), (.39, .85), (.21, .855), .86)),
  (-2.06, -.14, ring(.26, .84, (.86, .40), (.865, .56), (.85, .70), (.785, .785), (.66, .80), (.50, .80), (.38, .80), (.21, .805), .805))]),
 # everyday traffic
 'sedan': dict(ax=(1.42, -1.38), tw=.79, tyre=(.215, .215), wind=(3, 5), side=(3, 8), rearg=(7, 9), scoop=None, eye=(-.36, 0, 1.2), wing=0, spokes=5, plain=1, st=[
  (2.28, .24, ring(.19, .82, (.835, .32), (.845, .48), (.83, .64), (.76, .72), (.66, .745), (.48, .76), (.34, .77), (.18, .775), .78)),
  (1.92, .12, ring(.18, .88, (.89, .32), (.90, .53), (.895, .73), (.82, .83), (.70, .85), (.54, .86), (.39, .875), (.20, .885), .89)),
  (1.42, .06, ring(.18, .895, (.905, .32), (.91, .56), (.91, .78), (.84, .895), (.74, .915), (.57, .925), (.42, .94), (.21, .955), .96)),
  (.86, .18, ring(.18, .895, (.905, .30), (.895, .55), (.91, .80), (.86, .915), (.80, .94), (.68, .955), (.50, .97), (.25, .985), .99)),
  (.44, .12, ring(.18, .895, (.905, .29), (.89, .55), (.91, .81), (.865, .925), (.815, .96), (.70, 1.19), (.53, 1.215), (.27, 1.23), 1.235)),
  (.04, .06, ring(.18, .895, (.905, .29), (.89, .55), (.91, .82), (.87, .935), (.82, .975), (.67, 1.35), (.54, 1.405), (.28, 1.43), 1.435)),
  (-.42, .0, ring(.18, .895, (.905, .29), (.89, .55), (.91, .83), (.87, .945), (.82, .985), (.66, 1.37), (.53, 1.425), (.28, 1.45), 1.455)),
  (-.88, .0, ring(.18, .895, (.905, .30), (.895, .56), (.91, .84), (.87, .955), (.815, .995), (.65, 1.34), (.52, 1.395), (.27, 1.42), 1.425)),
  (-1.32, .0, ring(.18, .895, (.905, .32), (.905, .58), (.91, .85), (.86, .965), (.79, 1.0), (.635, 1.18), (.50, 1.225), (.26, 1.245), 1.25)),
  (-1.70, .0, ring(.20, .89, (.90, .34), (.905, .59), (.90, .85), (.84, .965), (.74, 1.0), (.58, 1.025), (.44, 1.04), (.22, 1.05), 1.055)),
  (-2.02, -.04, ring(.23, .87, (.88, .37), (.89, .60), (.88, .84), (.81, .955), (.70, .995), (.54, 1.01), (.41, 1.015), (.21, 1.02), 1.02)),
  (-2.28, -.10, ring(.27, .82, (.84, .40), (.85, .60), (.84, .81), (.77, .93), (.67, .97), (.52, .985), (.40, .99), (.21, .99), .99))]),
 'hatch': dict(ax=(1.28, -1.26), tw=.79, tyre=(.215, .215), wind=(3, 5), side=(3, 9), rearg=(9, 10), scoop=None, eye=(-.36, 0, 1.4), wing=0, spokes=5, plain=1, lift=.1, st=[
  (2.10, .22, ring(.23, .82, (.84, .38), (.85, .56), (.84, .74), (.77, .84), (.67, .87), (.48, .89), (.34, .90), (.18, .905), .91)),
  (1.76, .11, ring(.23, .88, (.90, .38), (.91, .61), (.905, .83), (.83, .94), (.71, .97), (.54, .985), (.39, 1.0), (.20, 1.01), 1.015)),
  (1.28, .06, ring(.23, .895, (.915, .38), (.92, .63), (.92, .87), (.85, .99), (.75, 1.02), (.58, 1.035), (.42, 1.05), (.21, 1.06), 1.065)),
  (.86, .16, ring(.23, .895, (.915, .35), (.90, .62), (.92, .89), (.87, 1.0), (.81, 1.03), (.69, 1.05), (.51, 1.07), (.25, 1.085), 1.09)),
  (.50, .10, ring(.23, .895, (.915, .35), (.90, .62), (.92, .90), (.875, 1.01), (.825, 1.05), (.72, 1.31), (.55, 1.34), (.27, 1.36), 1.365)),
  (.14, .05, ring(.23, .895, (.915, .35), (.90, .62), (.92, .905), (.875, 1.02), (.83, 1.06), (.70, 1.51), (.57, 1.57), (.29, 1.60), 1.605)),
  (-.36, .0, ring(.23, .895, (.915, .35), (.90, .62), (.92, .91), (.875, 1.025), (.83, 1.065), (.695, 1.54), (.565, 1.60), (.29, 1.63), 1.635)),
  (-.84, .0, ring(.23, .895, (.915, .36), (.905, .63), (.92, .915), (.875, 1.03), (.83, 1.07), (.69, 1.53), (.56, 1.59), (.29, 1.62), 1.625)),
  (-1.30, .0, ring(.23, .895, (.915, .39), (.915, .65), (.92, .92), (.87, 1.035), (.82, 1.075), (.68, 1.50), (.55, 1.56), (.28, 1.59), 1.595)),
  (-1.70, .0, ring(.25, .885, (.905, .41), (.91, .66), (.905, .92), (.86, 1.035), (.80, 1.08), (.665, 1.44), (.53, 1.50), (.27, 1.525), 1.53)),
  (-1.96, -.04, ring(.28, .86, (.88, .43), (.89, .67), (.885, .91), (.835, 1.03), (.77, 1.07), (.67, 1.12), (.51, 1.14), (.26, 1.15), 1.155)),
  (-2.08, -.08, ring(.31, .83, (.85, .45), (.86, .67), (.855, .88), (.80, .99), (.73, 1.03), (.60, 1.05), (.46, 1.06), (.24, 1.065), 1.065))]),
}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {  # name: colour, metallic, roughness, emission
 'paint': ((.55, .015, .012), .45, .28, 0), 'glass': ((.012, .015, .018), 0, .03, 0), 'black': ((.012, .012, .013), .1, .22, 0), 'gap': ((.002, .002, .002), 0, .9, 0),
 'grille': ((.01, .01, .011), .3, .55, 0), 'bucket': ((.018, .018, .02), .8, .3, 0), 'drl': ((1, 1, 1), 0, .3, 6), 'tail': ((.5, .008, .006), 0, .25, 2.5), 'lens': ((.6, .62, .65), 0, .03, 0),
 'tlens': ((.16, .003, .003), 0, .05, 0),
 'interior': ((.022, .021, .022), 0, .8, 0), 'chrome': ((.75, .76, .78), 1, .16, 0), 'rubber': ((.014, .014, .015), 0, .85, 0), 'rim': ((.42, .43, .45), 1, .24, 0), 'spokes': ((.42, .43, .45), 1, .24, 0), 'skin': ((.42, .24, .16), 0, .6, 0), 'suit': ((.05, .06, .09), 0, .8, 0), 'helmet': ((.78, .78, .76), 0, .2, 0), 'disc': ((.32, .32, .33), 1, .38, 0), 'caliper': ((.75, .07, .02), .1, .35, 0), 'plate': ((.8, .8, .78), 0, .5, 0)}
def mat(n):
    m = bpy.data.materials.get(n)
    if m: return m
    c, me, ro, em = MATS[n]; m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = me; b.inputs['Roughness'].default_value = ro
    if em: b.inputs['Emission Color'].default_value = (*((1, .03, .02) if n == 'tail' else (1, .96, .9)), 1); b.inputs['Emission Strength'].default_value = em
    if n == 'paint': b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .03
    if n in ('glass', 'lens', 'tlens'): b.inputs['Alpha'].default_value = {'glass': .55, 'lens': .22, 'tlens': .6}[n]
    return m
def obj(name, bm, m, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(mat(m))
    for p in me.polygons: p.use_smooth = smooth
    return o
def sharp(o, deg=32):
    bm = bmesh.new(); bm.from_mesh(o.data)
    for e in bm.edges: e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(deg))
    bm.to_mesh(o.data); bm.free(); return o
def bevel(o, w, seg=2):
    m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = .6; return apply(o)
def apply(o):
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me; return o
def box(name, m, size, loc, rot=(0, 0, 0), bev=.006):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.LocRotScale(Vector(loc), __import__('mathutils').Euler(rot), Vector(size))); o = obj(name, bm, m)
    if bev: bevel(o, bev)
    return sharp(o)
def lathe(name, m, prof, seg=48, axis='x', loc=(0, 0, 0)):
    bm = bmesh.new(); rows = []
    for i in range(seg):
        a = i / seg * math.tau; rows.append([bm.verts.new((x, r * math.cos(a), r * math.sin(a))) for x, r in prof])
    for i in range(seg):
        p, q = rows[i], rows[(i + 1) % seg]
        for j in range(len(prof) - 1): bm.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
    if axis == 'y': bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi / 2, 3, 'Z'), verts=bm.verts)
    bmesh.ops.translate(bm, vec=loc, verts=bm.verts); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return sharp(obj(name, bm, m), 28)

def cage(S):
    """-> bmesh with material_index = patch id, list of patch names"""
    st, bm, names = S['st'], bmesh.new(), []; pid = lambda n: names.index(n) if n in names else (names.append(n) or len(names) - 1)
    crease = bm.edges.layers.float.new('crease_edge'); row = bm.verts.layers.float.new('row'); N = len(st); V = {}
    def pos(i, x, z):
        y, sw, r = st[i]; w = r[4][0]; return (x, y - sw * (x / w) ** 2 if i < N - 3 else y - sw * (x / w) ** 2, z)
    for i in range(N):
        for k, (x, z) in enumerate(st[i][2]):
            for s in ((1, -1) if k < 10 else (1,)): V[i, k, s] = bm.verts.new(pos(i, s * x, z))
        V[i, 10, -1] = V[i, 10, 1]
    w0, w1 = S['wind']; g0, g1 = S['side']; b0, b1 = S['rearg']; plain = S.get('plain')
    def patch(i, k):
        if w0 <= i < w1 and k >= 8: return 'G:wind'
        if g0 <= i < g1 and k == 6: return 'G:side%d' % (0 if i < (g0 + g1 + 1) // 2 else 1) if plain else 'G:side'
        if b0 <= i < b1 and k >= 8: return 'G:rear'
        if S['scoop'] and i == S['scoop'][0] and k in S['scoop'][1]: return 'I:scoop'
        if k <= 1: return 'B:sill'
        if g0 <= i < g1 and k == 5: return 'P:belt'
        if g0 <= i < g1 - (0 if plain else 1) and k < 5: return 'P:door%d' % (0 if not plain or i < (g0 + g1) // 2 + (g1 - g0) % 2 else 1)
        if i == 0: return 'P:fbump'
        if i < w0: return 'P:hood' if k >= 6 else 'P:fender'
        if i >= b1 and k >= 7 and i < N - 1: return 'P:deck'
        if i >= N - 2 and k < 6: return 'P:rbump'
        return 'P:body'
    for i in range(N - 1):
        for k in range(10):
            for s in (1, -1):
                a, b, c, d = V[i, k, s], V[i, k + 1, s], V[i + 1, k + 1, s], V[i + 1, k, s]
                f = bm.faces.new((a, b, c, d) if s > 0 else (d, c, b, a)); f.material_index = pid(patch(i, k))
    # fascias: rows follow ring points 5,4,3,2,1 at the side; columns follow ring points 5..10
    def fascia(i, front):
        y0, sw, r = st[i]; w = r[4][0]; rows = [5, 4, 3, 2, 1]; F = {}; bulge = (.0, .045, .065, .06, .02) if front else (.0, .03, .035, .02, -.04)
        for q, rk in enumerate(rows):
            for k in range(5, 11):
                for s in ((1, -1) if k < 10 else (1,)):
                    if q == 0: F[q, k, s] = V[i, k, s]
                    elif k == 5: F[q, k, s] = V[i, rk, s]
                    else:
                        x = r[k][0] * 1.02; t = 1 - (x / w) ** 2; ztop = r[k][1]; z = ztop + (r[1][1] - ztop) * ((r[5][1] - r[rk][1]) / (r[5][1] - r[1][1]))
                        F[q, k, s] = bm.verts.new((s * x, y0 - sw * (x / w) ** 2 + (bulge[q] * t) * (1 if front else -1), z))
            F[q, 10, -1] = F[q, 10, 1]
        for q in range(4):
            for k in range(5, 10):
                for s in (1, -1):
                    f = bm.faces.new((F[q, k, s], F[q + 1, k, s], F[q + 1, k + 1, s], F[q, k + 1, s])); f.normal_update()
                    if (f.normal.y > 0) != front: f.normal_flip()
                    f.material_index = pid(S['face'](q, k, front))
        for (q, k, s), v in F.items(): v[row] = q
    fascia(0, True); fascia(N - 1, False)
    bm.verts.index_update(); bm.edges.ensure_lookup_table()
    line = {}
    for (i, k, s), v in V.items(): line[v] = (i, k)
    for e in bm.edges:
        a, b = (line.get(v) for v in e.verts)
        if a and b and a[1] == b[1]: e[crease] = {4: .72, 2: .62, 1: .8, 7: .62, 5: .2}.get(a[1], 0)
        fm = {names[f.material_index][:2] for f in e.link_faces}
        if len(fm) > 1 and fm & {'I:', 'L:', 'T:'}: e[crease] = max(e[crease], .75)
        if len(fm) > 1 and 'G:' in fm: e[crease] = max(e[crease], .5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, names

def faces_sport(q, k, front):
    if front: return {0: 'L:head' if k in (5, 6) else 'P:fbump', 1: 'P:fbump', 2: 'I:side' if k in (5, 6) else 'I:mid', 3: 'B:split'}[q]
    return {0: 'P:rbump', 1: 'T:tail' if k <= 7 else 'B:panel', 2: 'P:rbump' if k <= 8 else 'P:rbump', 3: 'I:vent' if k == 6 else 'B:diff'}[q]
def faces_plain(q, k, front):
    if front: return {0: 'L:head' if k in (5, 6) else 'I:mid' if k >= 7 else 'P:fbump', 1: 'P:fbump', 2: 'I:low' if k >= 7 else 'P:fbump', 3: 'B:split'}[q]
    return {0: 'T:tail' if k in (5, 6) else 'P:deck', 1: 'P:rbump', 2: 'P:rbump', 3: 'B:diff'}[q]

def shell(key, S, level):
    S['face'] = faces_plain if S.get('plain') else faces_sport
    bm, names = cage(S); o = obj('cage', bm, None)  # (materials.clear() would reset every face to slot 0)
    for n in names: o.data.materials.append(bpy.data.materials.new('patch ' + n))
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = level; m.boundary_smooth = 'PRESERVE_CORNERS'; bm = bmesh.new(); bm.from_mesh(apply(o).data); bpy.data.objects.remove(o)
    P = lambda f: names[f.material_index]
    # wheel arches: flare, then cut a true circle and give the lip thickness
    lift = S.get('lift', 0); wz = R + lift * .3
    for v in bm.verts:
        for ay in S['ax']:
            d = math.hypot(v.co.y - ay, v.co.z - wz)
            if abs(v.co.x) > .7 and v.co.z > .2: v.co.x += math.copysign(.022 * math.exp(-((d - ARCH) / .055) ** 2), v.co.x)
    f0, r0 = S['ax']; tri = lambda t: max(0, 1 - abs(t))
    for v in bm.verts:
        x, y, z = v.co; s = math.copysign(1, x)
        if abs(x) > .78 and z < .9:
            t = (y - r0) / (f0 - r0); w = min(1, max(0, (t + .1) / .15)) * min(1, max(0, (1.0 - t) / .2)); zl = (.60 if not S.get('plain') else .74) - .10 * t; v.co.x += s * w * (.016 * tri((z - zl) / .05) - .014 * tri((z - zl + .13) / .11))
        elif S['st'][S['wind'][0]][0] + .05 < y < S['st'][1][0] and z > .5: xl = .30 + .10 * (S['st'][0][0] - y) / 1.4; v.co.z += (.013 * min(1, max(0, (xl + .012 - abs(x)) / .022))) * min(1, (S['st'][1][0] - y) / .12) * min(1, (y - S['st'][S['wind'][0]][0] - .05) / .2)
    for ay in S['ax']:
        rad = lambda v: math.hypot(v.co.y - ay, v.co.z - wz); side = lambda c: abs(c.x) > (.56 if c.z < .4 else .78)  # never reach into a low bonnet
        for e in [e for e in bm.edges if all(side(v.co) for v in e.verts)]:
            a, b = e.verts; ra, rb = rad(a), rad(b)
            if (ra - ARCH) * (rb - ARCH) < 0:
                v = a if abs(ra - ARCH) < abs(rb - ARCH) else b; r = rad(v)
                if r > .05: v.co.y = ay + (v.co.y - ay) * ARCH / r; v.co.z = wz + (v.co.z - wz) * ARCH / r
        # a quad with one corner inside: keep its outer triangle, or the edge comes out saw-toothed
        for f in [f for f in bm.faces if len(f.verts) == 4 and side(f.calc_center_median())]:
            vs = list(f.verts); ins = [i for i in range(4) if rad(vs[i]) < ARCH - .0015]
            if len(ins) == 1 and rad(vs[(ins[0] + 2) % 4]) > ARCH + .0015: bmesh.utils.face_split(f, vs[(ins[0] + 1) % 4], vs[(ins[0] + 3) % 4])
        dead = [f for f in bm.faces if side(f.calc_center_median()) and any(rad(v) < ARCH - .0015 for v in f.verts)]
        bmesh.ops.delete(bm, geom=dead, context='FACES')
    parts = {}
    def take(faces, name, off=0, m='x'):  # copy faces to a new part, optionally offset along the normal
        nb = bmesh.new(); mp = {}
        for f in faces:
            vs = []
            for v in f.verts:
                if v not in mp: mp[v] = nb.verts.new(v.co + v.normal * off)
                vs.append(mp[v])
            nb.faces.new(vs)
        parts.setdefault(name, []).append(sharp(obj(name, nb, m), 40)); return parts[name][-1]
    bm.normal_update()
    groups = {}
    for f in bm.faces: groups.setdefault((P(f), f.calc_center_median().x > 0 if P(f)[0] in 'ILTG' and P(f) not in ('I:mid', 'I:low', 'G:wind', 'G:rear') else 0), []).append(f)
    slots = ['paint', 'black', 'gap', 'grille', 'bucket']; final = {}
    glass, extra = [], []
    # lamps: clear lens at the surface, light guide just under it, bucket behind
    for (n, s), fs in groups.items():
        if n[0] in 'LT':
            zs = [f.calc_center_median() for f in fs]; lo, hi = min(c.z for c in zs), max(c.z for c in zs); h = hi - lo; xs = [abs(c.x) for c in zs]; x0, x1 = min(xs), max(xs)
            head = n[0] == 'L'; rl = bm.verts.layers.float['row']; rq = [sum(v[rl] for v in f.verts) / len(f.verts) for f in fs]; q0, q1 = min(rq), max(rq); band = [f for f, u in zip(fs, rq) if (((u - q0) / (q1 - q0) > .84) if head else (.14 < (u - q0) / (q1 - q0) < .36 or .64 < (u - q0) / (q1 - q0) < .86))]
            take(band, 'drl' if head else 'tail', -.010, 'drl' if head else 'tail'); take(fs, 'lens' if head else 'tlens', .0015, 'lens' if head else 'tlens')
            if head:
                for t in (.30, .52, .74):
                    c = min(zs, key=lambda c: abs((abs(c.x) - x0) / (x1 - x0) - t) + abs((c.z - lo) / h - .62)); bs = bmesh.new(); bmesh.ops.create_uvsphere(bs, u_segments=16, v_segments=10, radius=min(.034, h * .30)); bmesh.ops.translate(bs, vec=c + Vector((0, -.06, -.012)), verts=bs.verts); parts.setdefault('chrome', []).append(obj('proj', bs, 'chrome'))
        if n[0] == 'G': glass += fs
    take(glass, 'glass', -.004, 'glass')
    # recess lamps and intakes
    for (n, s), fs in list(groups.items()):
        if n[0] in 'ILT':
            nrm = sum((f.normal for f in fs), Vector()).normalized(); depth = {'I': .075, 'L': .06, 'T': .03}[n[0]]; ids = {f.material_index for f in fs}
            r = bmesh.ops.extrude_face_region(bm, geom=fs); vs = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]; bmesh.ops.translate(bm, vec=-nrm * depth, verts=vs); bmesh.ops.delete(bm, geom=[f for f in fs if f.is_valid], context='FACES_KEEP_BOUNDARY')
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if P(f)[0] == 'G'], context='FACES')
    # shut lines: pull each panel 2 mm back from its neighbour and sink the seam between them
    gap = len(names); names.append('gap'); body = lambda f: P(f)[0] in 'PB'
    seams = [e for e in bm.edges if len(e.link_faces) == 2 and all(body(f) for f in e.link_faces) and P(e.link_faces[0]) != P(e.link_faces[1])]
    pull, new = {}, {}
    for e in seams:
        for f in e.link_faces:
            d = (e.verts[1].co - e.verts[0].co).normalized(); q = f.calc_center_median() - e.verts[0].co; q -= d * q.dot(d)
            for v in e.verts: pull.setdefault((P(f), v), Vector()); pull[P(f), v] += q.normalized()
    for (n, v), d in pull.items(): new[n, v] = bm.verts.new(v.co + d.normalized() * .0022)
    quads = [((new[P(f), e.verts[0]], new[P(f), e.verts[1]], e.verts[1], e.verts[0]), f.normal.copy()) for e in seams for f in e.link_faces]; touched = {v for e in seams for v in e.verts}
    for f in [f for f in {f for v in touched for f in v.link_faces} if body(f)]:
        vs = [new.get((P(f), v), v) for v in f.verts]
        if vs != list(f.verts): m = f.material_index; g = bm.faces.new(vs); g.material_index = m; bm.faces.remove(f)
    for vs, n in quads:
        g = bm.faces.new(vs); g.material_index = gap; g.normal_update()
        if g.normal.dot(n) < 0: g.normal_flip()
    for v in touched: v.co -= v.normal * .007
    # arch lips and glass-frame returns: give every open edge some thickness
    be = [e for e in bm.edges if e.is_boundary]; r = bmesh.ops.extrude_edge_only(bm, edges=be); ev = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]
    bm.normal_update(); black = names.index('B:sill')
    for v in ev:
        near = [ay for ay in S['ax'] if abs(math.hypot(v.co.y - ay, v.co.z - wz) - ARCH) < .012 and abs(v.co.x) > .6]
        if near: v.co.x -= math.copysign(.05, v.co.x)
        elif v.co.z > .6: v.co += Vector((-v.co.x * .025, 0, -.018))
        else: v.co.z += .03
    for g in r['geom']:
        if isinstance(g, bmesh.types.BMFace): g.material_index = black
    kind = {'P': 0, 'B': 1, 'g': 2, 'I': 3, 'L': 4, 'T': 4}
    for f in bm.faces: f.material_index = kind[names[f.material_index][0]]
    o = obj('body', bm, None); order = ['paint', 'black', 'gap', 'grille', 'bucket']
    for m in order: o.data.materials.append(mat(m))
    parts['body'] = [sharp(o, 38)]; return parts

def wheel(width, spokes, plain, lo):
    w = width / 2; o = []; n = 28 if lo else 56
    o.append(lathe('tyre', 'rubber', [(-w + .012, .266), (-w - .002, .284), (-w - .004, .312), (-w + .010, .335), (-w + .03, R), (-w * .38, R + .001), (-w * .37, R - .008), (-w * .31, R - .008), (-w * .30, R + .001), (w * .30, R + .001), (w * .31, R - .008), (w * .37, R - .008), (w * .38, R + .001), (w - .03, R), (w - .010, .335), (w + .002, .322), (w + .005, .320), (w + .005, .312), (w + .002, .310), (w + .002, .284), (w - .012, .266)], n))
    o.append(lathe('barrel', 'disc', [(-w + .01, .272), (-w + .012, .258), (w - .06, .246), (w - .014, .262), (w - .002, .276), (w + .001, .282), (w - .006, .272), (w - .03, .254)], n))
    o.append(lathe('disc', 'disc', [(-.012, .07), (-.012, .205), (.012, .205), (.012, .07)], 20 if lo else 40, loc=(w - .12, 0, 0)))
    o.append(lathe('hub', 'spokes', [(w - .10, .0001), (w - .10, .060), (w - .050, .056), (w - .036, .032), (w - .030, .0001)], 24))
    o.append(box('cal', 'caliper', (.06, .085, .17), (w - .115, .172, .02), (0, 0, 0), .012))
    twin = .055 if spokes < 9 else 0
    for i in range(spokes):
        for t in ((-twin, twin) if twin and not plain else (0,)):
            a = i / spokes * math.tau + t; bm = bmesh.new(); W = .034 if plain else .015 if spokes < 9 else .013; pr = [(.045, W * 1.5, w - .055, .03), (.12, W * .9, w - .042, .026), (.20, W * .74, w - .020, .022), (.264, W * 1.2, w - .012, .020)]; rows = []
            for rr, hw, x, th in pr: rows.append([bm.verts.new(p) for p in ((x, -hw, rr), (x, hw, rr), (x - th, hw * 1.25, rr), (x - th, -hw * 1.25, rr))])
            for p, q in zip(rows, rows[1:]):
                for j in range(4): bm.faces.new((p[j], p[(j + 1) % 4], q[(j + 1) % 4], q[j]))
            bmesh.ops.rotate(bm, matrix=Matrix.Rotation(a, 3, 'X'), verts=bm.verts); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s = obj('spoke', bm, 'rim'); lo or bevel(s, .004, 2); s.data.materials[0] = mat('spokes'); o.append(sharp(s, 40))
    for i in range(0 if lo else 5):
        a = i / 5 * math.tau; o.append(lathe('nut', 'disc', [(w - .04, .0001), (w - .04, .009), (w - .026, .008), (w - .025, .0001)], 8, loc=(0, .04 * math.cos(a), .04 * math.sin(a))))
    return o

def splitter(o, st):  # thin blade that follows the nose in plan, with upturned ends; plus mesh behind the grille bars
    y0, sw, r = st[0]; w = r[4][0]; bm = bmesh.new(); rows = []
    for i in range(33):
        x = (-1 + i / 16) * .99; y = y0 - sw * x * x + .05 - .02 * x * x; z = r[0][1] - .004 + .03 * max(0, abs(x) - .9) / .1; rows.append([bm.verts.new((x * w, a, z + b)) for a, b in ((y, 0), (y - .004, .010), (y - .26, .012), (y - .26, -.002))])
    for p, q in zip(rows, rows[1:]):
        for k in range(4): bm.faces.new((p[k], p[(k + 1) % 4], q[(k + 1) % 4], q[k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj('split', bm, 'interior')))
    lo, hi = r[2][1] - .06, r[3][1] - .035
    for i in range(25):
        x = (-.5 + i / 24) * .98; o.append(box('vbar', 'black', (.005, .010, hi - lo), (x, y0 - sw * (x / w) ** 2 + .05 * (1 - (x / w) ** 2) - .036, (lo + hi) / 2), bev=0))
def details(key, S):
    st, o = S['st'], []; N = len(st); f, r = S['ax']; plain = S.get('plain'); w0 = S['wind'][0]; g0, g1 = S['side']; lift = S.get('lift', 0)
    # wheel wells and underbody
    for ay, wd in zip(S['ax'], S['tyre']):
        for s in (1, -1):
            bm = bmesh.new(); rows = []
            for i in range(21):
                a = math.pi * (i / 20 * 1.24 - .12); z = R + lift * .3 + ARCH * 1.02 * math.sin(a); rows.append([bm.verts.new((s * x, ay + ARCH * 1.02 * math.cos(a), min(z, .60 + lift) if x < .7 else z)) for x in (.62, .85)])
            for p, q in zip(rows, rows[1:]): bm.faces.new((p[0], p[1], q[1], q[0]))
            c = bm.verts.new((s * .62, ay, R));
            for p, q in zip(rows, rows[1:]): bm.faces.new((p[0], q[0], c))
            o.append(obj('well', bm, 'gap'))
    fl = st[4][2][0][1]; mid = (f + r) / 2; o.append(box('floor', 'gap', (1.0, st[0][0] - st[-1][0] - .5, .03), (0, (st[0][0] + st[-1][0]) / 2, fl + .03), bev=0)); o.append(box('floor2', 'gap', (1.7, f - r - 2 * ARCH - .02, .03), (0, mid, fl + .02), bev=0))
    # cabin
    cy = st[g0 + 2][0]; cz = st[g0 + 2][2][5][1]; top = st[g0 + 2][2][10][1]; sy = S['eye'][1] - .22
    o.append(box('tubfloor', 'interior', (1.5, st[g0][0] - st[g1][0] + .1, .04), (0, (st[g0][0] + st[g1][0]) / 2, fl + .14), bev=0)); o.append(box('dash', 'interior', (1.46, .42, .2), (0, st[w0][0] - .32, cz - .10), (.12, 0, 0), .05)); o.append(box('tunnel', 'interior', (.24, 1.2, .3), (0, sy + .35, fl + .28), bev=.04)); o.append(box('bulk', 'interior', (1.5, .05, .55), (0, max(sy - .38, st[g1][0] + .05), cz - .25), (-.15, 0, 0), .01))
    for s in (1, -1): o.append(box('card', 'interior', (.03, st[g0][0] - st[g1][0] - .1, .46), (s * .80, (st[g0][0] + st[g1][0]) / 2, cz - .27), bev=0))
    for s in (1, -1):
        for rowy in ((sy, sy - .85) if plain else (sy,)):
            o.append(box('seat', 'interior', (.46, .5, .15), (s * .36, rowy + .2, fl + .30), (.12, 0, 0), .05)); o.append(box('back', 'interior', (.45, .13, .62), (s * .36, rowy - .10, min(fl + .62, top - .42)), (.22 if not plain else .16, 0, 0), .05)); o.append(box('rest', 'interior', (.25, .09, .15), (s * .36, rowy - .20, min(fl + .99, top - .13)), (.2, 0, 0), .035))
    # driver: helmet in the race cars, bare head in traffic
    ex, ey, ez = S['eye']; hz = min(ez, top - .02) - .045
    def ball(n, m, r, loc, sc):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=r, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*sc, 1))); o.append(obj(n, bm, m))
    ball('head', 'skin' if plain else 'helmet', .118 if plain else .128, (ex, ey - .06, hz), (.82, .98, 1.08) if plain else (.92, 1.05, 1)); o.append(box('torso', 'suit', (.40, .20, .46), (ex, ey - .10, hz - .40), (.18, 0, 0), .07))
    ball('hair', 'interior', .122, (ex, ey - .075, hz + .022), (.86, .98, 1)) if plain else o.append(box('visor', 'black', (.20, .09, .070), (ex, ey + .045, hz + .010), (0, 0, 0), .022))
    for s in (1, -1):
        a, b = Vector((ex + s * .19, ey - .06, hz - .24)), Vector((ex + s * .15, ey + .36, cz + .03)); d = b - a; q = box('armr', 'suit', (.085, d.length, .085), (0, 0, 0), bev=.03); q.data.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat('Y', 'Z').to_matrix().to_4x4()); o.append(q)
    t = bmesh.new(); bmesh.ops.create_cone; ob = lathe('wheelrim', 'black', [(.012 * math.cos(a), .17 + .012 * math.sin(a)) for a in [i / 8 * math.tau for i in range(9)]], 32, 'y'); ob.data.transform(Matrix.Translation((S['eye'][0], S['eye'][1] + .38, cz - .02)) @ Matrix.Rotation(.35, 4, 'X')); o.append(ob); t.free()
    # mirrors
    my, mz, mx = st[w0][0] - .22, st[w0 + 1][2][5][1] + .105, st[w0 + 1][2][5][0]
    for s in (1, -1):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); ob = obj('mirror', bm, 'paint'); ob.data.transform(Matrix.Translation((s * (mx + .10), my, mz)) @ Matrix.Rotation(s * -.12, 4, 'Z') @ Matrix.Diagonal((.235, .15, .135, 1))); mb = bmesh.new(); mb.from_mesh(ob.data); cl = mb.edges.layers.float.new('crease_edge')
        for v in mb.verts:
            if v.co.y > my: v.co.x += (s * (mx + .10) - v.co.x) * .38; v.co.z += (mz - v.co.z) * .42
            if v.co.z > mz: v.co.x += (s * (mx + .10) - v.co.x) * .10
        for e in mb.edges: e[cl] = .9 if all(v.co.y < my for v in e.verts) else .35
        mb.to_mesh(ob.data); mb.free(); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = 3; apply(ob)
        for p in ob.data.polygons: p.use_smooth = True
        o.append(ob); o.append(box('mface', 'chrome', (.185, .008, .100), (s * (mx + .10), my - .0735, mz), (0, 0, s * -.12), .004)); o.append(box('arm', 'black', (.13, .035, .02), (s * (mx - .0), my, mz - .06), (0, s * -.3, 0), .006))
        dz, dx = st[g0 + 3][2][4][1] + .012, st[g0 + 3][2][4][0]; o.append(box('handle', 'black' if not plain else 'chrome', (.014, .17, .022), (s * (dx - .012), st[g0 + 3][0] + .05, dz), bev=.005))
    wy, wzz = st[w0][0], st[w0][2]
    for x0 in (-.50, .06):
        n = 9; bm = bmesh.new(); rs = []
        for i in range(n): x = x0 + .56 * i / (n - 1); zz = wzz[9][1] + (wzz[8][1] - wzz[9][1]) * min(1, abs(x) / .5) + .018; yy = wy - st[w0][1] * (x / wzz[4][0]) ** 2 - .035 - .03 * i / n; rs.append([bm.verts.new((x, yy + a, zz + b + .012 * i / n)) for a, b in ((.007, 0), (0, .009), (-.007, 0))])
        for p, q in zip(rs, rs[1:]):
            for k in range(3): bm.faces.new((p[k], p[(k + 1) % 3], q[(k + 1) % 3], q[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(obj('wiper', bm, 'black'))
    # tail: plate, exhausts, fins; nose: splitter, grille bars
    ty = st[-1][0]; tr = st[-1][2]; o.append(box('plate', 'plate', (.42, .012, .11), (0, ty - .052, (tr[2][1] + tr[3][1]) / 2 + .035), bev=.003))
    if not plain:
        for x in {'halcyon': (-.17, -.06, .06, .17), 'solenne': (-.56, -.45, .45, .56), 'ibex': (-.09, .09)}[key]:
            o.append(lathe('tip', 'chrome', [(-.06, .040), (.06, .046), (.066, .043), (.06, .038), (-.08, .034), (-.08, .0001)], 24, 'y', (0, 0, 0))); o[-1].data.transform(Matrix.Translation((x, ty + .035, tr[1][1] + .085)) @ Matrix.Rotation(math.pi, 4, 'Z'))
        for x in (-.48, -.32, -.24 if key != 'halcyon' else -.25, .25, .32, .48): o.append(box('fin', 'black', (.012, .30, .10), (x, ty + .10, tr[0][1] - .015), (-.18, 0, 0), .003))
        o.append(box('split', 'black', (.9, .3, .012), (0, st[0][0] - .3, st[0][2][0][1] - .004), bev=0)); splitter(o, st)
        for s in (1, -1): o.append(box('skirt', 'black', (.07, f - r - 2 * ARCH - .02, .10), (s * .925, mid, fl + .055), bev=.016))
    y0, sw, rr = st[0]; w = rr[4][0]; hi, lo = (rr[3][1] - .035, rr[2][1] - .06) if not plain else (rr[5][1] - .02, rr[4][1] + .0)
    for q in range(6 if not plain else 4):
        z = lo + (hi - lo) * (q + .5) / (6 if not plain else 4); bm = bmesh.new(); rows = []
        for i in range(17):
            x = (-.5 + i / 16) * (.98 if not plain else .92); y = y0 - sw * (x / w) ** 2 + .05 * (1 - (x / w) ** 2) - .028; rows.append([bm.verts.new((x, y + a, z + b)) for a, b in ((.008, 0), (0, .005), (-.012, .003), (-.012, -.003))])
        for p, u in zip(rows, rows[1:]):
            for k in range(4): bm.faces.new((p[k], p[(k + 1) % 4], u[(k + 1) % 4], u[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(obj('bar', bm, 'black' if not plain else 'chrome'))
    if S['wing']:
        big = S['wing'] == 1; wy, wz2 = ty + .16, tr[10][1] + (.20 if big else .10); prof = [(.13, .0), (.08, .018), (0, .024), (-.09, .014), (-.14, .004), (-.09, -.002), (0, -.004), (.08, -.008)]; bm = bmesh.new(); rows = []
        for i in range(25):
            x = -1 + i / 12; rows.append([bm.verts.new((x * (.86 if big else .74), wy + a * (1 - .25 * abs(x) ** 4) - .07 * x * x * -.5, wz2 + b - .05 * abs(x) ** 3 * (0 if big else 1))) for a, b in prof])
        for p, q in zip(rows, rows[1:]):
            for j in range(8): bm.faces.new((p[j], p[(j + 1) % 8], q[(j + 1) % 8], q[j]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj('wing', bm, 'black' if big else 'paint'), 50))
        for s in (1, -1): o.append(box('stay', 'black', (.016, .13, wz2 - tr[10][1] + .06), (s * .46, wy + .02, (wz2 + tr[10][1]) / 2 - .02), (.12, 0, 0), .004))
        if big:
            for s in (1, -1): o.append(box('endp', 'black', (.012, .26, .10), (s * .86, wy, wz2), bev=.003))
    if key == 'halcyon':  # engine-cover louvres
        for q in range(5): y = -.98 - q * .13; o.append(box('louv', 'black', (.70 - q * .03, .085, .008), (0, y, 1.085 - (q * .13) * .30 + .004), (.10, 0, 0), .002))
    return o

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for x in objs: x.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    bpy.context.view_layer.objects.active.name = name; return bpy.context.view_layer.objects.active

def build(key, level):
    MATS['spokes'] = ({'halcyon': (.13, .095, .06), 'ibex': (.03, .03, .033)}.get(key, (.42, .43, .45)), 1, .26, 0); S = CARS[key]; parts = shell(key, S, level); body = join([x for l in parts.values() for x in l] + details(key, S), 'body'); wh = []
    for n, wd in zip(('wheelF', 'wheelR'), S['tyre']): wh.append(join(wheel(wd, S['spokes'], S.get('plain'), level < 3), n))
    f, r = S['ax']; e = S['eye']; body['axles'] = [-f, -r]; body['tw'] = [S['tw'] + .02 - (w - .24) / 2 for w in S['tyre']]; body['eye'] = [e[0], e[2], -e[1]]
    return S, body, wh
def ao(o, n=32, dist=.45):  # ambient occlusion into vertex colour, baked by Cycles
    sc = bpy.context.scene; me = o.data; at = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = at
    sc.render.engine = 'CYCLES'; sc.cycles.samples = n; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = dist; hid = [x for x in sc.objects if x != o and not x.hide_render]
    for x in hid: x.hide_render = True
    bm = bmesh.new(); bmesh.ops.create_grid(bm, size=4); g = obj('floor0', bm, 'gap'); g.location.z = -.01 if 'wheel' not in o.name and dist > .3 else -9
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    for x in hid: x.hide_render = False
    bpy.data.objects.remove(g); c = np.empty(len(me.vertices) * 4, np.float32); at.data.foreach_get('color', c); c = c.reshape(-1, 4); c[:, :3] = np.clip(c[:, :3] ** 1.25, .06, 1); c[:, 3] = 1
    skip = {i for i, m in enumerate(me.materials) if m.name in ('lens', 'tlens', 'glass', 'drl', 'tail')}
    for p in me.polygons:
        if p.material_index in skip: c[list(p.vertices)] = 1
    at.data.foreach_set('color', c.ravel())

def preview(key, S, body, wh):
    sc = bpy.context.scene; made = []
    for w, ay, wd in zip(wh, S['ax'], S['tyre']):
        for s in (1, -1): c = w.copy(); sc.collection.objects.link(c); c.location = (s * (S['tw'] + .02 - (wd - .24) / 2 + .0), ay, R); c.rotation_euler = (0, 0, 0 if s > 0 else math.pi); made.append(c)
        w.hide_render = True
    bm = bmesh.new(); bmesh.ops.create_grid(bm, size=30); g = obj('ground', bm, 'gap'); g.data.materials.clear(); gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.12, .12, .13, 1); gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .5; g.data.materials.append(gm)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .55, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .6
    for loc, e, sz in (((4, 5, 6), 500, 3), ((-5, 0, 4), 260, 4), ((0, -6, 5), 380, 3)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.size = sz; lo = bpy.data.objects.new('l', l); sc.collection.objects.link(lo); lo.location = loc; lo.rotation_euler = (Vector((0, 0, .5)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 55
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 20; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = 900, 480; sc.view_settings.view_transform = 'AgX'
    try: p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices(); [setattr(d, 'use', True) for d in p.devices]; sc.cycles.device = 'GPU'
    except Exception as e: print('cpu render', e)
    for n, loc, at in (('front', (3.9, 5.2, 1.5), (0, 0, .55)), ('rear', (-3.6, -5.4, 1.9), (0, 0, .55)), ('side', (7.4, 0, 1.0), (0, 0, .55)), ('close', (2.2, 4.0, 1.5), (.35, 1.8, .6))):
        cam.location = loc; cam.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{PREV}/{key}_{n}.png'; bpy.ops.render.render(write_still=True)

def cockpit():  # driver's-eye interior; origin is the driver's eye, wheel is its own object
    sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a)))); o = []
    prof = [(1.45, -.24), (1.15, -.20), (.90, -.185), (.76, -.19), (.70, -.205), (.675, -.235), (.69, -.27), (.70, -.33), (.685, -.375), (.64, -.40), (.66, -.46), (.74, -.60)]; bm = bmesh.new(); rows = []
    for i in range(97):
        x = -.56 + i / 96 * 1.80; b = 1 - sm(.245, .315, abs(x)); hump = b * (1 - .12 * (x / .3) ** 2); r = []
        for q, (y, z) in enumerate(prof): k = (0, .1, .7, 1.25, 1.35, 1.5, 1.6, 0, 0, 0, 0, 0)[q]; r.append(bm.verts.new((x, y - .13 * hump * (q in (3, 4, 5)) + .035 * b * (q in (6, 7, 8)), z + .098 * hump * k)))
        rows.append(r)
    for p, q in zip(rows, rows[1:]):
        for j in range(len(prof) - 1): bm.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
    d = obj('dash', bm, 'leather'); m = d.modifiers.new('s', 'SUBSURF'); m.levels = 1; apply(d); [setattr(p, 'use_smooth', True) for p in d.data.polygons]; o.append(d)
    o += [box('strip', 'rim', (.84, .02, .018), (.80, .668, -.352), bev=.004), box('strip2', 'rim', (.20, .02, .018), (-.44, .668, -.352), bev=.004)]
    for x in (-.42, .74, 1.08):
        for r in (lathe('vent', 'rim', [(-.01, .048), (-.022, .052), (-.026, .047), (-.012, .043)], 32, 'y'), lathe('ventb', 'black', [(-.004, .046), (-.004, .0001)], 32, 'y')): r.data.transform(Matrix.Translation((x, .672, -.292)) @ (Matrix.Rotation(math.pi, 4, 'Z') if r.name.startswith('x') else Matrix())); o.append(r)
        for z in (-.022, 0, .022): o.append(box('vane', 'interior', (.082 if z == 0 else .07, .016, .004), (x, .662, -.292 + z), bev=0))
    o += [box('screen', 'black', (.27, .018, .155), (.42, .635, -.30), (-.14, 0, 0), .008), box('bez', 'rim', (.278, .010, .163), (.42, .643, -.30), (-.14, 0, 0), .009)]
    for i in range(5): o.append(box('btn', 'rim' if i == 2 else 'black', (.036, .02, .018), (.33 + i * .045, .628, -.425), bev=.004))
    o += [box('console', 'leather', (.25, .95, .30), (.42, .20, -.62), (.10, 0, 0), .05), box('plate2', 'black', (.17, .55, .012), (.42, .32, -.452), (.10, 0, 0), .004), lathe('gait', 'interior', [(0, .045), (.03, .032), (.075, .012), (.10, .010)], 20, 'x')]
    o[-1].data.transform(Matrix.Translation((.42, .36, -.45)) @ Matrix.Rotation(-math.pi / 2, 4, 'Y')); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=.026); bmesh.ops.translate(bm, vec=(.42, .36, -.335), verts=bm.verts); o.append(obj('knob', bm, 'rim'))
    def tube(pts, w, h, m):  # rounded bar through points
        bm = bmesh.new(); rs = []
        for i, p in enumerate(pts):
            t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized(); a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((0, 1, 0))).normalized(); c = a.cross(t); rs.append([bm.verts.new(Vector(p) + a * w * math.cos(q / 12 * math.tau) + c * h * math.sin(q / 12 * math.tau)) for q in range(12)])
        for p, q in zip(rs, rs[1:]):
            for j in range(12): bm.faces.new((p[j], p[(j + 1) % 12], q[(j + 1) % 12], q[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj('tube', bm, m)
    for x0, x1, s in ((-.60, -.50, -1), (1.27, 1.17, 1)):
        o.append(tube([(x0 + (x1 - x0) * k, 1.12 - .86 * k, -.24 + .56 * k + .05 * math.sin(k * math.pi)) for k in [i / 10 for i in range(11)]], .028, .042, 'interior'))
        o += [box('door', 'leather', (.07, 1.9, .55), (x0 + s * .03, .02, -.55), bev=.03), box('arm', 'interior', (.09, .60, .05), (x0 - s * .05, .18, -.50), bev=.02), box('pull', 'rim', (.018, .20, .022), (x0 - s * .022, .38, -.40), bev=.006), box('sill', 'interior', (.075, 1.9, .02), (x0 + s * .02, .02, -.268), bev=.008)]
    o += [tube([(-.52 + i / 12 * 1.71, .27 + .05 * math.sin(i / 12 * math.pi), .315 + .012 * math.sin(i / 12 * math.pi)) for i in range(13)], .045, .024, 'interior'), box('roof', 'interior', (1.72, 1.0, .04), (.335, -.25, .345), bev=.01), box('floor', 'interior', (1.9, 2.0, .04), (.34, .1, -.95), bev=0)]
    for s, x in ((-1, .11), (1, .57)): o.append(box('visor', 'leather', (.40, .15, .018), (x - .11 + (.17 if s > 0 else -.17), .22, .285), (.12, 0, 0), .007))
    o += [box('mir', 'black', (.385, .022, .118), (.348, .640, .165), (0, 0, -.3), .010), tube([(.345, .64, .20), (.34, .55, .27), (.335, .40, .31)], .008, .008, 'black'), tube([(0, .45, -.385), (0, .75, -.49)], .045, .045, 'black')]
    # steering wheel, in its own plane: x right, z up, facing -y
    w = []; bm = bmesh.new(); rs = []
    for i in range(72):
        a = i / 72 * math.tau; c = Vector((.18 * math.cos(a), 0, max(.18 * math.sin(a), -.148 - .012 * math.cos(a * 2) * -1))); g = .0165 + .002 * math.cos(2 * a) ** 4; n = Vector((math.cos(a), 0, math.sin(a))); rs.append([bm.verts.new(c + n * g * math.cos(q / 12 * math.tau) + Vector((0, g * math.sin(q / 12 * math.tau), 0))) for q in range(12)])
    for i in range(72):
        p, q = rs[i], rs[(i + 1) % 72]
        for j in range(12): f = bm.faces.new((p[j], p[(j + 1) % 12], q[(j + 1) % 12], q[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); w.append(obj('grip', bm, 'interior')); w += [box('mark', 'caliper', (.010, .035, .035), (0, 0, .18), bev=.004), box('boss', 'leather', (.115, .045, .095), (0, .004, -.005), bev=.02), box('badge', 'rim', (.03, .006, .03), (0, -.020, 0), (0, .785, 0), .003)]
    for s in (1, -1): w += [box('spoke', 'rim', (.115, .010, .026), (s * .112, .006, .0), (0, s * .08, 0), .004), box('pad', 'black', (.045, .014, .034), (s * .082, -.004, -.001), bev=.005), box('paddle', 'rim', (.05, .006, .085), (s * .125, .04, .025), (0, s * -.2, 0), .003)]
    w.append(box('spoke3', 'rim', (.030, .010, .11), (0, .006, -.095), bev=.004))
    return join(o, 'body'), join(w, 'wheelF')
MATS['leather'] = ((.045, .040, .038), 0, .62, 0)
if 'cockpit' in WANT or not WANT:
    reset(); c = cockpit(); [ao(x, 32, .22) for x in c]; bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in c]; print('COCKPIT', *(len(x.data.polygons) for x in c))
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/cockpit.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
for key in [k for k in WANT if k != 'cockpit'] if WANT else CARS:
    for tag, level in ((('', 3),) if PREV else (('', 4), ('_lo', 2))):
        if tag == '' and CARS[key].get('plain') and not PREV: continue
        reset(); S, body, wh = build(key, level)
        tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons); print('CAR', key + tag, 'body', tri(body), 'wheel', tri(wh[0]))
        if PREV: preview(key, S, body, wh); continue
        ao(body, 26 if level > 3 else 40); [ao(w, 24, .15) for w in wh]
        bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in (body, *wh)]
        bpy.ops.export_scene.gltf(filepath=f'{OUT}/{key}{tag}.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_extras=True)
