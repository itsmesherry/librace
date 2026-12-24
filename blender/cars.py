# Builds the game's original cars. Run: Blender -b -P blender/cars.py -- <outdir> [car ...] [--preview dir]
# A car is one control cage: stations nose->tail, each an 11-point half ring (floor, sill, rocker, mid-door, shoulder, belt,
# glass base, glass top, roof edge, roof mid, centre) plus front/rear fascia grids. Subdivision makes the surfaces; patches become
# paint, glass, lamps and intakes; borders between panels become real shut lines.
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; PREV = A[A.index('--preview') + 1] if '--preview' in A else None
WANT = [a for a in A[1:] if not a.startswith('--') and a != PREV]
R, ARCH = .345, .366
LO = False  # building the light version: fewer segments on small parts

# ring rows: (y, front/back sweep, [(x, z) * 11])
def ring(floor, w, rock, mid, sh, belt, gb, gt, re, rm, c): return [(w * .6, floor), (w * .93, floor + .01), rock, mid, sh, belt, gb, gt, re, rm, (0, c)]
CARS = {
 # low mid-engine wedge
 'halcyon': dict(rear='I:vent2', ax=(1.30, -1.32), tw=.812, tyre=(.245, .315), wind=(3, 5), side=(3, 7), rearg=(7, 8), scoop=(6, (3, 4)), nose={(1, 5): 'I:side'}, stern={(2, 5): 'I:rvent'}, eye=(-.35, .10, 1.0), wing=1, spokes=10, st=[
  (2.20, .30, ring(.12, .87, (.89, .19), (.90, .41), (.88, .50), (.80, .625), (.68, .635), (.48, .625), (.34, .625), (.18, .63), .63)),
  (1.80, .15, ring(.13, .95, (.955, .25), (.95, .43), (.955, .62), (.885, .745), (.75, .725), (.56, .69), (.40, .69), (.20, .695), .70)),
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
 'solenne': dict(rear='T:bar', ax=(1.42, -1.38), tw=.80, tyre=(.255, .305), wind=(4, 6), side=(4, 8), rearg=(7, 9), scoop=(3, (3,)), nose={(1, 8): 'I:mid', (1, 9): 'I:mid', (2, 7): 'P:fbump'}, tall=1, duck=.03, eye=(-.36, -.30, 1.07), wing=0, spokes=7, st=[
  (2.30, .27, ring(.13, .86, (.88, .21), (.89, .45), (.87, .60), (.79, .725), (.67, .735), (.48, .74), (.34, .75), (.18, .755), .76)),
  (1.92, .15, ring(.14, .93, (.94, .26), (.945, .47), (.945, .68), (.88, .81), (.75, .81), (.56, .80), (.40, .815), (.20, .83), .835)),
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
 'ibex': dict(rear='B:panel', stern={(2, 5): 'I:rvent'}, ax=(1.22, -1.20), tw=.79, tyre=(.235, .305), wind=(3, 5), side=(3, 7), rearg=(6, 8), scoop=None, nose={(2, 7): 'I:side', (2, 8): 'P:fbump', (2, 9): 'P:fbump'}, eye=(-.35, .02, 1.10), wing=2, spokes=5, st=[
  (2.04, .27, ring(.13, .84, (.86, .20), (.87, .44), (.85, .555), (.775, .70), (.665, .705), (.47, .69), (.34, .685), (.18, .69), .69)),
  (1.66, .15, ring(.14, .91, (.92, .26), (.925, .47), (.93, .69), (.86, .825), (.72, .80), (.53, .75), (.38, .745), (.20, .75), .755)),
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
 # boxy little rally coupe
 'corvid': dict(ax=(1.24, -1.22), tw=.835, tyre=(.235, .235), wind=(3, 5), side=(3, 8), rearg=(8, 10), scoop=None, eye=(-.36, .02, 1.22), wing=3, spokes=6, hard=1.25, flare=.055, tips=(.50, .60), rear='B:panel', st=[
  (2.00, .12, ring(.16, .85, (.87, .28), (.885, .45), (.88, .66), (.83, .765), (.72, .785), (.54, .795), (.38, .80), (.20, .80), .80)),
  (1.72, .06, ring(.16, .90, (.915, .30), (.925, .50), (.925, .75), (.865, .845), (.74, .86), (.56, .865), (.40, .87), (.20, .875), .88)),
  (1.24, .03, ring(.16, .905, (.915, .31), (.925, .53), (.925, .80), (.87, .895), (.76, .91), (.58, .915), (.42, .925), (.21, .93), .935)),
  (.78, .10, ring(.16, .90, (.91, .27), (.895, .49), (.92, .81), (.87, .915), (.80, .935), (.67, .95), (.49, .96), (.25, .97), .975)),
  (.46, .07, ring(.16, .90, (.91, .26), (.89, .49), (.92, .815), (.875, .925), (.815, .955), (.70, 1.24), (.54, 1.265), (.27, 1.28), 1.285)),
  (.16, .04, ring(.16, .90, (.91, .26), (.89, .49), (.92, .82), (.875, .93), (.82, .965), (.69, 1.355), (.57, 1.405), (.29, 1.425), 1.43)),
  (-.32, .0, ring(.16, .90, (.91, .26), (.89, .49), (.92, .825), (.875, .935), (.82, .97), (.685, 1.375), (.565, 1.425), (.29, 1.445), 1.45)),
  (-.82, .0, ring(.16, .90, (.91, .27), (.90, .50), (.925, .83), (.875, .94), (.815, .975), (.675, 1.355), (.555, 1.405), (.28, 1.425), 1.43)),
  (-1.24, .0, ring(.17, .905, (.915, .31), (.925, .54), (.93, .835), (.875, .945), (.80, .98), (.65, 1.27), (.53, 1.315), (.27, 1.335), 1.34)),
  (-1.56, .0, ring(.19, .905, (.915, .34), (.925, .56), (.925, .83), (.865, .945), (.775, .985), (.61, 1.10), (.49, 1.125), (.25, 1.14), 1.145)),
  (-1.86, -.02, ring(.22, .89, (.90, .37), (.91, .57), (.905, .82), (.85, .94), (.745, .985), (.57, 1.0), (.43, 1.005), (.22, 1.01), 1.01)),
  (-1.98, -.05, ring(.26, .86, (.875, .40), (.885, .57), (.88, .79), (.825, .90), (.72, .945), (.55, .955), (.42, .96), (.21, .96), .96))]),
 # long-tail hypercar: cabin far forward, wheels standing proud of the body, everything else swept back
 'aurelian': dict(ax=(1.40, -1.40), tw=.815, tyre=(.255, .335), wind=(3, 5), side=(3, 7), rearg=(7, 8), scoop=(6, (3, 4)), stern={(2, 5): 'I:rvent'}, eye=(-.31, .36, .94), wing=4, spokes=9, tips=(-.07, .07), tipz=.02, rear='I:vent2', st=[
  (2.28, .38, ring(.09, .87, (.89, .16), (.90, .35), (.88, .43), (.80, .56), (.67, .535), (.48, .495), (.34, .49), (.18, .495), .495)),
  (1.90, .18, ring(.10, .945, (.95, .21), (.95, .42), (.955, .62), (.875, .745), (.73, .69), (.55, .585), (.40, .575), (.20, .58), .585)),
  (1.40, .06, ring(.10, .96, (.97, .26), (.97, .48), (.975, .71), (.87, .835), (.73, .79), (.58, .665), (.42, .655), (.21, .675), .68)),
  (1.02, .22, ring(.10, .955, (.96, .23), (.92, .44), (.955, .675), (.86, .785), (.735, .775), (.60, .74), (.45, .765), (.23, .79), .795)),
  (.56, .16, ring(.10, .955, (.96, .22), (.865, .42), (.935, .665), (.845, .765), (.735, .795), (.585, .95), (.45, .975), (.23, .995), 1.0)),
  (.10, .08, ring(.10, .955, (.96, .22), (.845, .41), (.93, .675), (.845, .785), (.735, .825), (.545, 1.035), (.42, 1.07), (.22, 1.085), 1.09)),
  (-.36, .0, ring(.10, .955, (.965, .23), (.86, .42), (.94, .70), (.855, .81), (.72, .845), (.515, 1.045), (.395, 1.08), (.20, 1.095), 1.10)),
  (-.84, .0, ring(.10, .965, (.98, .25), (.93, .45), (.98, .745), (.88, .85), (.70, .865), (.47, 1.015), (.35, 1.05), (.18, 1.065), 1.07)),
  (-1.40, .0, ring(.12, .98, (.99, .29), (.99, .51), (.995, .79), (.89, .89), (.68, .865), (.44, .93), (.32, .965), (.16, .985), .99)),
  (-1.94, .0, ring(.18, .965, (.975, .33), (.98, .54), (.98, .78), (.88, .865), (.67, .83), (.44, .845), (.32, .865), (.16, .88), .885)),
  (-2.36, -.03, ring(.26, .94, (.95, .38), (.955, .56), (.95, .735), (.865, .81), (.68, .795), (.46, .79), (.33, .795), (.16, .80), .80)),
  (-2.64, -.10, ring(.32, .89, (.90, .43), (.905, .57), (.90, .695), (.83, .765), (.68, .765), (.47, .765), (.34, .765), (.17, .77), .77))]),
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
 'van': dict(ax=(1.62, -1.58), tw=.83, tyre=(.215, .215), wind=(3, 5), side=(3, 5), rearg=(10, 10), scoop=None, eye=(-.40, .85, 1.75), wing=0, spokes=5, plain=1, lift=.12, st=[
  (2.52, .16, ring(.26, .88, (.90, .42), (.91, .62), (.905, .84), (.85, .95), (.75, .99), (.54, 1.01), (.38, 1.02), (.20, 1.025), 1.03)),
  (2.30, .10, ring(.26, .935, (.95, .43), (.96, .68), (.955, .95), (.90, 1.07), (.79, 1.11), (.60, 1.13), (.43, 1.145), (.22, 1.155), 1.16)),
  (1.92, .08, ring(.26, .95, (.965, .43), (.97, .70), (.965, 1.03), (.92, 1.15), (.82, 1.19), (.64, 1.22), (.46, 1.24), (.23, 1.25), 1.255)),
  (1.62, .10, ring(.26, .95, (.965, .43), (.97, .71), (.965, 1.07), (.93, 1.19), (.86, 1.235), (.72, 1.29), (.52, 1.31), (.26, 1.32), 1.325)),
  (1.12, .08, ring(.26, .95, (.965, .40), (.97, .71), (.965, 1.09), (.94, 1.22), (.90, 1.265), (.80, 1.76), (.60, 1.80), (.30, 1.82), 1.825)),
  (.66, .04, ring(.26, .95, (.965, .40), (.97, .71), (.968, 1.09), (.95, 1.23), (.925, 1.275), (.83, 2.00), (.68, 2.09), (.34, 2.12), 2.125)),
  (.40, .0, ring(.26, .95, (.965, .40), (.97, .71), (.97, 1.09), (.955, 1.23), (.935, 1.28), (.84, 2.02), (.69, 2.12), (.34, 2.15), 2.155)),
  (-.40, .0, ring(.26, .95, (.965, .40), (.97, .71), (.97, 1.09), (.957, 1.23), (.94, 1.28), (.845, 2.03), (.695, 2.13), (.35, 2.16), 2.165)),
  (-1.20, .0, ring(.26, .95, (.965, .42), (.97, .71), (.97, 1.09), (.957, 1.23), (.94, 1.28), (.845, 2.03), (.695, 2.13), (.35, 2.16), 2.165)),
  (-1.95, .0, ring(.28, .95, (.965, .44), (.97, .71), (.97, 1.09), (.955, 1.23), (.935, 1.28), (.84, 2.02), (.69, 2.12), (.34, 2.15), 2.155)),
  (-2.42, -.01, ring(.30, .94, (.955, .46), (.96, .72), (.96, 1.09), (.945, 1.23), (.925, 1.28), (.83, 1.99), (.68, 2.09), (.34, 2.12), 2.125)),
  (-2.56, -.03, ring(.33, .91, (.93, .48), (.935, .73), (.935, 1.08), (.92, 1.22), (.90, 1.27), (.80, 1.93), (.65, 2.02), (.32, 2.05), 2.055))]),
}

for S in CARS.values():  # race cars: pinched between the wheels, broad over the rear ones, and a tail that wraps round instead of ending in a flat board
    if S.get('plain'): continue
    f, r = S['ax']; n = len(S['st'])
    for i, (y, sw, q) in enumerate(S['st']):
        b = max(0, math.sin(math.pi * min(1, max(0, (y - r - .30) / (f - r - .60))))); h = math.exp(-((y - r) / .38) ** 2)
        q = [(x + (.016 * h if 3 <= k <= 5 else 0) - b * {3: .034, 4: .012}.get(k, 0), z) for k, (x, z) in enumerate(q)]
        S['st'][i] = (y, {n - 1: -.21, n - 2: -.09}.get(i, sw) * (.45 if S.get('hard') and i > 6 else 1), q)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
MATS = {  # name: colour, metallic, roughness, emission
 'paint': ((.55, .015, .012), .45, .28, 0), 'glass': ((.012, .015, .018), 0, .03, 0), 'black': ((.012, .012, .013), .1, .22, 0), 'gap': ((.002, .002, .002), 0, .9, 0),
 'grille': ((.008, .008, .009), 0, .85, 0), 'bucket': ((.018, .018, .02), .8, .3, 0), 'drl': ((1, 1, 1), 0, .3, 6), 'tail': ((.5, .008, .006), 0, .25, 2.5), 'lens': ((.6, .62, .65), 0, .03, 0),
 'tlens': ((.16, .003, .003), 0, .05, 0),
 'face': ((.74, .75, .77), 1, .2, 0), 'lip': ((.62, .63, .65), 1, .15, 0), 'hub': ((.42, .43, .45), 1, .24, 0), 'carbon': ((.03, .03, .032), .1, .2, 0), 'letter': ((.80, .81, .83), .35, .38, 0), 'mirror': ((.86, .87, .89), 1, .02, 0),
 'tdim': ((.5, .008, .006), 0, .2, .4), 'proj': ((.05, .06, .09), .9, .05, 0), 'mark': ((.20, .20, .20), 0, .7, 0),
 'interior': ((.022, .021, .022), 0, .8, 0), 'chrome': ((.75, .76, .78), 1, .16, 0), 'rubber': ((.031, .030, .030), 0, .82, 0), 'rim': ((.42, .43, .45), 1, .24, 0), 'spokes': ((.42, .43, .45), 1, .24, 0), 'skin': ((.42, .24, .16), 0, .6, 0), 'suit': ((.05, .06, .09), 0, .8, 0), 'helmet': ((.78, .78, .76), 0, .2, 0), 'disc': ((.50, .49, .48), 1, .28, 0), 'caliper': ((.75, .07, .02), .1, .35, 0), 'plate': ((.8, .8, .78), 0, .5, 0), 'barrel': ((.10, .10, .105), 1, .35, 0), 'cloth': ((.10, .035, .025), 0, .85, 0), 'white': ((.75, .75, .73), 0, .45, 0), 'amber': ((.8, .25, .02), 0, .3, 0)}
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
    m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = 1 if LO else seg; m.limit_method = 'ANGLE'; m.angle_limit = .6; return apply(o)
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
    crease = bm.edges.layers.float.new('crease_edge'); row = bm.verts.layers.float.new('row'); col = bm.verts.layers.float.new('col'); up = bm.verts.layers.float.new('up'); N = len(st); V = {}
    def pos(i, k, x, z):
        y, sw, r = st[i]; w = r[4][0]; return (x, y - sw * (1 if 0 < k < 6 else (x / w) ** 2), z)  # one sweep down the whole side, so shut lines run straight
    for i in range(N):
        for k, (x, z) in enumerate(st[i][2]):
            for s in ((1, -1) if k < 10 else (1,)): V[i, k, s] = bm.verts.new(pos(i, k, s * x, z))
        V[i, 10, -1] = V[i, 10, 1]
    for (i, k, s), v in V.items(): v[up] = k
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
                    f.material_index = pid(S['face'](q, k, front, S))
        for (q, k, s), v in F.items():
            v[row] = q; v[col] = k
            if v not in own: own[v] = q
    own = {v: None for v in V.values()}; fascia(0, True); fascia(N - 1, False)
    bm.verts.index_update(); bm.edges.ensure_lookup_table()
    line = {}
    for (i, k, s), v in V.items(): line[v] = (i, k)
    for e in bm.edges:
        a, b = (line.get(v) for v in e.verts)
        if a and b and a[1] == b[1]: e[crease] = min(1, ({4: .72, 2: .62, 1: .8, 7: .62, 5: .2} if S.get('plain') else {4: .92, 2: .85, 1: .85, 7: .72, 5: .62}).get(a[1], 0) * S.get('hard', 1))
        qa, qb = (own.get(v) for v in e.verts)  # bumper lines, so the nose reads as folded metal and not a balloon
        if qa and qa == qb: e[crease] = ({1: .5, 2: .7, 3: .55} if S.get('plain') else {1: .85, 2: .92, 3: .85}).get(qa, 0)
        if a and b and a[0] == b[0] and a[0] in (0, N - 1) and a[1] >= 5 and b[1] >= 5: e[crease] = .45 if a[0] else .3
        fm = {names[f.material_index][:2] for f in e.link_faces}
        if len(fm) > 1 and fm & {'I:', 'L:', 'T:'}: e[crease] = max(e[crease], .75)
        if len(fm) > 1 and 'G:' in fm: e[crease] = max(e[crease], .5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm, names

def faces_sport(q, k, front, S):
    own = S.get('nose' if front else 'stern', {}).get((q, k))
    if own: return own
    if front and S.get('hard'): return {0: 'L:head' if k in (5, 6) else 'I:mid' if k >= 7 else 'P:fbump', 1: 'P:fbump', 2: 'I:low' if k >= 6 else 'P:fbump', 3: 'B:split'}[q]
    if front: return {0: 'L:head' if k in (5, 6) else 'P:fbump', 1: 'P:fbump', 2: 'I:side' if k in (5, 6) else 'I:mid', 3: 'B:split'}[q]
    return {0: 'P:rbump', 1: S['rear'] if k > 7 or S['rear'] == 'T:bar' else 'T:tail', 2: 'P:rbump', 3: 'I:vent' if k == 6 else 'B:diff'}[q]
def faces_plain(q, k, front, S):
    if S['st'][5][2][10][1] > 2 and not front: return {0: 'P:deck', 1: 'P:rbump', 2: 'P:rbump', 3: 'B:diff'}[q]  # van
    if front: return {0: 'L:head' if k in (5, 6) else 'I:mid' if k >= 7 else 'P:fbump', 1: 'P:fbump', 2: 'I:low' if k >= 7 else 'P:fbump', 3: 'B:split'}[q]
    return {0: 'T:tail' if k in (5, 6) else 'P:deck', 1: 'P:rbump', 2: 'P:rbump', 3: 'B:diff'}[q]

# lamp graphics in lamp coordinates: u 0 inner .. 1 outer, v 0 top .. 1 bottom; (material, radius, path)
TAILS = {
 'halcyon': [('tail', .010, [(.03, .24), (.90, .24), (.95, .34), (.95, .66), (.90, .76), (.03, .76)])],
 'solenne': [('tail', .009, [(0, .26), (.93, .26), (.97, .36), (.97, .78)])] + [('tail', .0035, [(.03 + i * .058, .50), (.03 + i * .058, .80)]) for i in range(16)],
 'ibex': [('tail', .009, [(.10, .20), (.90, .20), (.95, .30), (.95, .70), (.90, .80), (.10, .80), (.05, .70), (.05, .30), (.10, .20)]), ('tail', .005, [(.24, .5), (.76, .5)])],
 'corvid': [('tail', .019, [(a, v), (a + .19, v)]) for a in (.08, .40, .72) for v in (.29, .71)],
 'aurelian': [('tail', .006, [(.02, .17), (.97, .17)])] + [('tail', .0045, [(.05 + i * .092, .42), (.10 + i * .092, .82)]) for i in range(10)],
 'plain': [('tail', .013, [(.05, .22), (.86, .22), (.92, .34), (.92, .80)]), ('white', .013, [(.10, .66), (.38, .66)]), ('amber', .013, [(.48, .66), (.76, .66)])]}
HEADS = {
 'halcyon': [('drl', .005, [(.04, .22), (.04, .84), (.09, .92), (.97, .92)])], 'solenne': [('drl', .005, [(.03, .92), (.97, .92)]), ('drl', .004, [(.03, .10), (.40, .10)])],
 'ibex': [('drl', .005, [(.55, .10), (.09, .10), (.04, .20), (.04, .80), (.09, .91), (.55, .91)])], 'corvid': [], 'aurelian': [('drl', .004, [(.03, .15), (.03, .90), (.97, .90)])], 'plain': [('drl', .006, [(.03, .90), (.97, .90)])]}
def lamp(fs, bm, n, head, key, put):
    rl, cl = bm.verts.layers.float['row'], bm.verts.layers.float['col']; G = {(round(v[rl] * n), round(v[cl] * n)): (v.co.copy(), v.normal.copy()) for f in fs for v in f.verts}; i0, i1 = min(g[0] for g in G), max(g[0] for g in G); j0, j1 = min(g[1] for g in G), max(g[1] for g in G)
    def at(u, v, d=0):  # point under the lamp's surface, and the surface normal
        a, b = i0 + (i1 - i0) * v, j1 - (j1 - j0) * u; i, j = min(int(a), i1 - 1), min(int(b), j1 - 1); a -= i; b -= j; q = [G[i, j], G[i, j + 1], G[i + 1, j], G[i + 1, j + 1]]; w = ((1 - a) * (1 - b), (1 - a) * b, a * (1 - b), a * b)
        nn = sum((x[1] * k for x, k in zip(q, w)), Vector()).normalized(); return sum((x[0] * k for x, k in zip(q, w)), Vector()) - nn * d, nn
    def tube(m, r, path, d):  # half-round light guide lying in the lamp
        pts = [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for a, b in zip(path, path[1:]) for k in [1 + int(abs(b[0] - a[0]) * (5 if LO else 16))] for i in range(k)] + [path[-1]]; P = [at(*p, d) for p in pts]; rows = []
        for i, (p, nn) in enumerate(P): t = (P[min(i + 1, len(P) - 1)][0] - P[max(i - 1, 0)][0]).normalized(); e = nn.cross(t).normalized(); rows.append([p + e * r * math.cos(h * math.pi / 4) + nn * r * .9 * math.sin(h * math.pi / 4) for h in ((0, 2, 4) if LO else range(5))])
        put(m, loft('guide', m, rows, 75))
    def facets(m, nu, nv, d):  # moulded reflector: little pyramids that each catch the light differently
        b = bmesh.new()
        for i in range(nu):
            for j in range(nv):
                c = [b.verts.new(at(u0 + (.99 - u0) * (i + x) / nu, .04 + .92 * (j + y) / nv, d)[0]) for x, y in ((0, 0), (1, 0), (1, 1), (0, 1))]; h = b.verts.new(at(u0 + (.99 - u0) * (i + .5) / nu, .04 + .92 * (j + .5) / nv, d - .006)[0]); [b.faces.new((c[k], c[(k + 1) % 4], h)) for k in range(4)]
        b.normal_update()
        for f in b.faces:
            if f.normal.dot(nrm) < 0: f.normal_flip()
        put(m, obj('facets', b, m, False))
    nrm = at(.5, .5)[1]; u0 = 0 if key == 'solenne' and not head else .01; facets('bucket' if head else 'tdim', *((8, 2) if LO else (30, 4 if head else 6)), .055 if head else .030)
    for m, r, path in (HEADS if head else TAILS).get(key, (HEADS if head else TAILS)['plain']): tube(m, r, path, .010 if head else .016)
    for u in ((.24, .74) if key == 'corvid' else (.24, .48, .70)) if head else ():  # projector: bright bezel, dark bowl, glass, hot centre
        c, h = at(u, .50, .030)[0], (at(u, .06)[0] - at(u, .94)[0]).length; r = min(.038, h * .42)
        for m, pr in (('chrome', [(-.03, r * .92), (0, r), (.004, r * .95), (-.003, r * .84)]), ('black', [(-.003, r * .84), (-.022, r * .66)]), ('proj', [(-.022, r * .70), (-.006, r * .52), (.001, r * .28), (.003, .0001)]), ('drl', [(.0036, r * .24), (.005, .0001)])): q = lathe('proj', m, pr, 12 if LO else 28, 'y'); q.data.transform(Matrix.Translation(c)); put(m, q)
        if key == 'corvid': q = lathe('ring', 'drl', [(0, .042), (.008, .047), (0, .052), (-.004, .047), (0, .042)], 24, 'y'); q.data.transform(Matrix.Translation(c + Vector((0, .008, 0)))); put('drl', q)

def shell(key, S, level):
    S['face'] = faces_plain if S.get('plain') else faces_sport
    bm, names = cage(S); o = obj('cage', bm, None)  # (materials.clear() would reset every face to slot 0)
    for n in names: o.data.materials.append(bpy.data.materials.new('patch ' + n))
    m = o.modifiers.new('s', 'SUBSURF'); m.levels = level; m.boundary_smooth = 'PRESERVE_CORNERS'; bm = bmesh.new(); bm.from_mesh(apply(o).data); bpy.data.objects.remove(o)
    P = lambda f: names[f.material_index]
    # wheel arches: flare, then cut a true circle and give the lip thickness
    lift = S.get('lift', 0); wz = R + lift * .3; flare = S.get('flare', .022)
    for v in bm.verts:
        for ay in S['ax']:
            d = math.hypot(v.co.y - ay, v.co.z - wz)
            if abs(v.co.x) > .7 and v.co.z > .2: v.co.x += math.copysign(flare * (math.exp(-((d - ARCH) / .055) ** 2) if flare < .03 else min(1, max(0, (.545 - d) / .075)) ** .6), v.co.x)
    f0, r0 = S['ax']; ul = bm.verts.layers.float['up']
    for v in bm.verts:
        x, y, z = v.co; s = math.copysign(1, x); k = v[ul]  # both lines run along rows of the surface itself: a line that crosses rows comes out as a row of dashes under a strip light
        if abs(x) > .78 and 1 < k < 5:
            t = (y - r0) / (f0 - r0); w = min(1, max(0, (t + .1) / .15)) * min(1, max(0, (1.0 - t) / .2)); q = (k - 3.5) * .25; v.co.x += s * w * ((.016 if S.get('plain') else .024) * (max(0, 1 - q / .10) if q > 0 else max(0, 1 + q / .20)) - .006)  # one crisp crease, falling away below
        elif S['st'][S['wind'][0]][0] + .05 < y < S['st'][1][0] and z > .5 and k > 6: v.co.z += ((.013 if S.get('plain') else .020) * min(1, max(0, (k - 7.75) / .25))) * min(1, (S['st'][1][0] - y) / .12) * min(1, (y - S['st'][S['wind'][0]][0] - .05) / .2)
    rl, cl = bm.verts.layers.float['row'], bm.verts.layers.float['col']; ty, tb = S['st'][-1][0], S['st'][-1][2][5][1]
    for v in bm.verts:  # bumpers fold in below a crisp line; a duck tail kicks up
        t = (v[rl] - (1 if v.co.y > 0 else 2)); k = min(1, max(0, v[cl] - 5), *(abs(v[cl] - e) for q, c in S.get('nose' if v.co.y > 0 else 'stern', {}) if q == (1 if v.co.y > 0 else 2) for e in (c, c + 1))) if v[cl] else 0
        if 0 < t < 1 and k: v.co.y -= math.copysign(.020, v.co.y) * k * min(1, max(0, (t - .30) / .10)) * min(1, max(0, (1.0 - t) / .5))
        if S.get('duck') and v.co.y < ty + .30 and v.co.z > tb - .03: v.co.z += S['duck'] * ((ty + .30 - v.co.y) / .30) ** 2
    skin = BVHTree.FromBMesh(bm)
    for ay in S['ax']:
        rad = lambda v: math.hypot(v.co.y - ay, v.co.z - wz); side = lambda c: abs(c.x) > (.56 if c.z < .4 else .78)  # never reach into a low bonnet
        for e in [e for e in bm.edges if all(side(v.co) for v in e.verts)]:
            a, b = e.verts; ra, rb = rad(a), rad(b)
            if (ra - ARCH) * (rb - ARCH) < 0:
                v = a if abs(ra - ARCH) < abs(rb - ARCH) else b; r = rad(v)
                if r > .05: v.co.y = ay + (v.co.y - ay) * ARCH / r; v.co.z = wz + (v.co.z - wz) * ARCH / r; h = skin.ray_cast(Vector((math.copysign(2, v.co.x), v.co.y, v.co.z)), Vector((-math.copysign(1, v.co.x), 0, 0)))[0]; v.co.x = h.x if h and abs(h.x) > .7 else v.co.x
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
    for f in bm.faces: groups.setdefault((P(f), f.calc_center_median().x > 0 if P(f)[0] in 'ILTG' and P(f) not in ('I:mid', 'I:low', 'I:vent2', 'T:bar', 'G:wind', 'G:rear') else 0), []).append(f)
    slots = ['paint', 'black', 'gap', 'grille', 'bucket']; final = {}
    glass = []
    # lamps: clear lens at the surface, light guide just under it, bucket behind
    for (n, s), fs in groups.items():
        if n[0] in 'LT':
            head = n[0] == 'L'; take(fs, 'lens' if head else 'tlens', .0015, 'lens' if head else 'tlens')
            for sd in (1, -1):
                half = [f for f in fs if f.calc_center_median().x * sd > 0]
                if half: lamp(half, bm, 2 ** level, head, key, lambda m, q: parts.setdefault(m, []).append(q))
        if n[0] == 'G': glass += fs
    take(glass, 'glass', -.004, 'glass')
    # recess lamps and intakes
    duct = len(names); names.append('B:duct')
    for (n, s), fs in list(groups.items()):
        if n[0] in 'ILT':
            if S.get('tall') and n == 'I:mid':  # bright frame round an upright grille
                nx = {}; [nx.setdefault(v, []).append(e.other_vert(v)) for e in bm.edges if sum(f in fs for f in e.link_faces) == 1 for v in e.verts]; v = next(iter(nx)); lp = [v]
                while (w := next((q for q in nx[lp[-1]] if q not in lp), None)): lp.append(w)
                mid = sum((v.co for v in lp), Vector()) / len(lp); parts.setdefault('chrome', []).append(loft('frame', 'chrome', [[v.co + (v.co - mid).normalized() * a + Vector((0, b, 0)) for a, b in ((-.007, -.01), (-.007, .004), (-.002, .008), (.004, .004), (.004, -.01))] for v in lp + lp[:1]], 60))
            nrm = sum((f.normal for f in fs), Vector()).normalized(); depth = {'I': .075 if S.get('plain') else .115, 'L': .075, 'T': .036}[n[0]]; ids = {f.material_index for f in fs}
            r = bmesh.ops.extrude_face_region(bm, geom=fs); vs = [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]; bmesh.ops.translate(bm, vec=-nrm * depth, verts=vs); walls = {f for v in vs for f in v.link_faces if P(f)[0] == 'B'}; [setattr(f, 'material_index', duct) for f in walls]; bmesh.ops.delete(bm, geom=[f for f in fs if f.is_valid], context='FACES_KEEP_BOUNDARY')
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
    black, near = names.index('B:sill'), lambda v: abs(v.co.x) > .6 and any(abs(math.hypot(v.co.y - ay, v.co.z - wz) - ARCH) < .03 for ay in S['ax']); bm.normal_update()
    for step in (0, 1):  # arches: a painted return 2 cm deep, then the dark liner
        be = [e for e in bm.edges if e.is_boundary and (not step or all(near(v) for v in e.verts))]; paint = {e for e in be if all(near(v) and v.co.z > .30 for v in e.verts)}; r = bmesh.ops.extrude_edge_only(bm, edges=be)
        for v in [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert)]:
            if near(v): v.co.x -= math.copysign(.095 if step else .020, v.co.x)
            elif v.co.z > .6: v.co += Vector((-v.co.x * .025, 0, -.018))
            else: v.co.z += .03
        for g in r['geom']:
            if isinstance(g, bmesh.types.BMFace): g.material_index = gap if step else names.index('P:body') if any(e in paint for e in g.edges) else black
    kind = {'P': 0, 'B': 1, 'g': 2, 'I': 3, 'L': 4, 'T': 4}
    for f in bm.faces: n = names[f.material_index]; f.material_index = 1 if n == 'P:belt' and not S.get('plain') else 2 if n == 'B:duct' else kind[n[0]]  # gloss-black window surround
    o = obj('body', bm, None); order = ['paint', 'black', 'gap', 'grille', 'bucket']
    for m in order: o.data.materials.append(mat(m))
    parts['body'] = [sharp(o, 38)]; return parts

def wheel(width, spokes, plain, lo, cut=True, bolts=0):
    w = width / 2; o = []; n = 28 if lo else 112
    side = [(.266, -.014), (.272, -.004), (.284, .002), (.300, .0045), (.310, .004), (.313, .0055), (.319, .0055), (.322, .003), (.331, -.004), (.338, -.012), (.343, -.021), (R, -.032)] if not lo else [(.266, -.012), (.284, .002), (.312, .005), (.335, -.010), (R, -.03)]
    o.append(lathe('tyre', 'rubber', [(-w - x, rr) for rr, x in side] + [(-w * .38, R + .001), (-w * .37, R - .008), (-w * .31, R - .008), (-w * .30, R + .001), (w * .30, R + .001), (w * .31, R - .008), (w * .37, R - .008), (w * .38, R + .001)] + [(w + x, rr) for rr, x in side[::-1]], n))
    if not lo and not plain:
        bm = bmesh.new()  # tread sipes and sidewall lettering
        for i in range(72):
            for x0, x1, k in ((-.97, -.42, .03), (-.27, .27, -.02), (.42, .97, .03)): bm.faces.new([bm.verts.new((x * w, rr * math.sin(a), rr * math.cos(a))) for x, da in ((x0, 0), (x1, k), (x1, k + .014), (x0, .014)) for a in [i / 72 * math.tau + da] for rr in [R + .0015 - (.004 if abs(x) > .9 else 0)]])
        o.append(obj('sipe', bm, 'gap'))
        for half in (0, math.pi):
            for i, ch in enumerate('MERIDIAN GT'):
                if ch != ' ': q = text(ch, 'mark', .021, (0, 0, 0), (0, 0, 0)); q.data.transform(Matrix.Rotation(half - (i - 5) * .072, 4, 'X') @ Matrix.Translation((w + .0025, 0, .298)) @ Matrix(((0, 0, .8, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); o.append(q)
    o.append(lathe('lip', 'lip', [(w - .014, .259), (w + .001, .273), (w + .006, .280), (w + .001, .286)] if lo else [(w - .004, .2885), (w + .0045, .2870), (w + .0070, .2845), (w + .0070, .2815), (w + .0055, .2795), (w + .0005, .2780), (w - .0005, .2770), (w - .0005, .2675), (w - .0015, .2665), (w - .0075, .2655), (w - .0085, .2645)], n))
    o.append(lathe('barrel', 'barrel', [(-w + .01, .272), (-w + .012, .258), (w - .06, .246), (w - .014, .262), (w - .002, .276), (w + .001, .282), (w - .006, .272), (w - .03, .254)] if lo else [(-w + .01, .272), (-w + .012, .258), (w - .075, .246), (w - .07, .243), (w - .045, .247), (w - .022, .256), (w - .012, .2645), (w - .0085, .2645)], n))
    d = w - .12
    if lo: o.append(lathe('disc', 'disc', [(-.012, .07), (-.012, .205), (.012, .205), (.012, .125), (.022, .12), (.022, .07)], 20, loc=(d, 0, 0)))
    else:  # vented disc on a dark bell with floating-rotor buttons
        o += [lathe('disc', 'disc', [(-.013, .11), (-.013, .213), (-.012, .214), (-.005, .214), (-.005, .20)], 96, loc=(d, 0, 0)), lathe('disc', 'disc', [(.005, .20), (.005, .214), (.011, .214), (.012, .213), (.012, .126), (.009, .124)], 96, loc=(d, 0, 0)), lathe('bell', 'barrel', [(.006, .128), (.011, .122), (.024, .117), (.027, .112), (.027, .06)], 64, loc=(d, 0, 0))]
        for i in range(48): a = i / 48 * math.tau; q = box('vane', 'gap', (.010, .003, .016), (d, 0, .205), bev=0); q.data.transform(Matrix.Rotation(a, 4, 'X')); o.append(q)
        for i in range(10): a = (i + .5) / 10 * math.tau; o.append(lathe('btn', 'chrome', [(.010, .0062), (.0145, .0055), (.0150, .003), (.0135, .0001)], 12, loc=(d, .1245 * math.cos(a), .1245 * math.sin(a))))
    if lo: o.append(lathe('hub', 'spokes', [(w - .10, .0001), (w - .10, .060), (w - .050, .056), (w - .036, .032), (w - .030, .0001)], 16))
    else:  # centre: turned boss, deep nut pockets, dark cap in a bright ring
        o += [lathe('boss', 'hub', [(w - .11, .060), (w - .060, .064), (w - .050, .062), (w - .048, .060), (w - .048, .031), (w - .052, .030)], 64), lathe('cap', 'lip', [(w - .052, .030), (w - .044, .0295), (w - .0425, .0285), (w - .0425, .0255), (w - .0440, .0250)], 48), lathe('capf', 'black', [(w - .0440, .0250), (w - .0425, .012), (w - .0420, .0001)], 48)]
        q = text('M', 'chrome', .026, (0, 0, 0), (0, 0, 0)); q.data.transform(Matrix.Translation((w - .0425, 0, 0)) @ Matrix(((0, 0, .5, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); o.append(q)
        for i in range(5): a = (i + .5) / 5 * math.tau; c = (0, .0455 * math.cos(a), .0455 * math.sin(a)); o += [lathe('pock', 'gap', [(w - .0475, .0115), (w - .0476, .0001)], 20, loc=c), lathe('nut', 'chrome', [(w - .048, .0082), (w - .034, .0080), (w - .032, .0062), (w - .033, .0040), (w - .038, .0001)], 6, loc=c)]
        o.append(lathe('valve', 'gap', [(-.012, .003), (.010, .003), (.012, .0001)], 8, loc=(w - .022, .2505 * math.sin(.33), .2505 * math.cos(.33))))
        for i in range(bolts): a = i / bolts * math.tau; o.append(lathe('bolt', 'chrome', [(-.001, .0034), (.0022, .0032), (.0026, .0001)], 6, loc=(w - .0005, .2722 * math.cos(a), .2722 * math.sin(a))))
    q = loft('cal', 'caliper', [[(x, rr * math.cos(a), rr * math.sin(a)) for x, rr in ((w - .148, .150), (w - .080, .150), (w - .074, .158), (w - .072, .200), (w - .082, .228), (w - .148, .228))] for a in [(-.5 + i / 14) * 1.15 + .1 for i in range(15)]]); o.append(q if lo else bevel(q, .006))
    if not lo:
        for i, ch in enumerate('KESTREL'):  # maker's name along the caliper, pistons and bridge bolts
            q = text(ch, 'white', .021, (0, 0, 0), (0, 0, 0)); q.data.transform(Matrix.Rotation(-math.pi / 2 + .1 - (i - 3) * .098, 4, 'X') @ Matrix.Translation((w - .0735, 0, .180)) @ Matrix(((0, 0, .8, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))); o.append(q)
        for a in (-.40, .60): o.append(lathe('cb', 'disc', [(-.002, .0075), (.005, .0070), (.006, .0001)], 6, loc=(w - .0745, .192 * math.cos(a), .192 * math.sin(a))))
    twin = spokes < 9; rs = (.045, .12, .20, .264) if lo else (.054, .062, .074, .095, .125, .16, .20, .23, .248, .258, .2655)
    for i in range(spokes):
        for t in ((-1, 1) if twin and not plain else (0,)):  # flat machined face, crisp chamfers, painted flanks that open out into hub and rim
            a = i / spokes * math.tau; bm = bmesh.new(); W = .030 if plain else .0085 if spokes < 9 else .0095; rows = []
            for rr in rs: u = (rr - .054) / .2115; hw = W * (1 + .55 * (1 - u) ** 2 + (1.1 * math.exp((rr - .2655) / .008) + .7 * math.exp((.054 - rr) / .012) if not lo else 0)); x = w - .046 + .044 * max(0, u) ** 1.5 - .006 * math.sin(math.pi * u); th = .026 - .006 * u; off = t * (.017 + .021 * u); rows.append([bm.verts.new((p[0], p[1] + off, p[2])) for p in (((x, -hw, rr), (x, hw, rr), (x - th, hw * 1.35, rr), (x - th, -hw * 1.35, rr)) if lo else ((x, -hw, rr), (x, hw, rr), (x - .0022, hw + .0022, rr), (x - th, hw * 1.35 + .0022, rr), (x - th, -hw * 1.35 - .0022, rr), (x - .0022, -hw - .0022, rr)))])
            bm.faces.new(rows[0]); bm.faces.new(rows[-1])
            for p, q in zip(rows, rows[1:]):
                for j in range(len(p)): f = bm.faces.new((p[j], p[(j + 1) % len(p)], q[(j + 1) % len(p)], q[j])); f.material_index = 1 if j == 0 and cut and not plain else 0
            bmesh.ops.rotate(bm, matrix=Matrix.Rotation(a, 3, 'X'), verts=bm.verts); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s = obj('spoke', bm, 'spokes'); s.data.materials.append(mat('face')); o.append(sharp(s, 25))
    return o

def splitter(o, st, tall):  # thin blade that follows the nose in plan, with upturned ends; plus mesh behind the grille bars
    y0, sw, r = st[0]; w = r[4][0]; bm = bmesh.new(); rows = []
    for i in range(33):
        x = (-1 + i / 16) * .99; y = y0 - sw * x * x + .05 - .02 * x * x; z = r[0][1] - .004 + .03 * max(0, abs(x) - .9) / .1; rows.append([bm.verts.new((x * w, a, z + b)) for a, b in ((y, 0), (y - .004, .010), (y - .26, .012), (y - .26, -.002))])
    for p, q in zip(rows, rows[1:]):
        for k in range(4): bm.faces.new((p[k], p[(k + 1) % 4], q[(k + 1) % 4], q[k]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj('split', bm, 'carbon')))
    lo, hi = r[2][1] - .06, r[4][1] - .02 if tall else r[3][1] - .035
    for i in range(0 if LO else 25):
        x = (-.5 + i / 24) * .98; o.append(box('vbar', 'black', (.005, .010, hi - lo), (x, y0 - sw * (x / w) ** 2 + .05 * (1 - (x / w) ** 2) - .036, (lo + hi) / 2), bev=0))
def loft(name, m, rows, deg=40):  # rows of equal point loops -> closed skin
    bm = bmesh.new(); vs = [[bm.verts.new(p) for p in r] for r in rows]; n = len(rows[0])
    for p, q in zip(vs, vs[1:]):
        for k in range(n): bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
    bm.faces.new(vs[0]); bm.faces.new(vs[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return sharp(obj(name, bm, m), deg)
def text(s, m, size, loc, rot):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.extrude = .003; c.align_x = 'CENTER'; c.align_y = 'CENTER'; c.resolution_u = 2 if LO else 3; c.space_character = 1.35; o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); q = bpy.data.objects.new('txt', me); bpy.context.scene.collection.objects.link(q); me.materials.clear(); me.materials.append(mat(m)); me.transform(Matrix.LocRotScale(Vector(loc), __import__('mathutils').Euler(rot), None)); return q
AERO = [(.13, .0), (.08, .018), (0, .024), (-.09, .014), (-.14, .004), (-.09, -.002), (0, -.004), (.08, -.008)]
def drop(S, x, y): h = next(h for e in (0, .001, .003, .006, .012) for h in [S['skin'].ray_cast(Vector((x - math.copysign(e, x), y + e / 2, 3)), Vector((0, 0, -1)))] if h[0]); return h[0].z, math.atan2(h[1].x, h[1].z), -math.atan2(h[1].y, h[1].z)  # height and tilt of the bodywork under a point
def band(o, S, m, pts, h, d=.005, to=2, on='skin', up=(0, 0, 1), deg=30):  # moulding pressed onto the bodywork through (x, z) seen from the front (to=2) or back (-2), or (y, z) from a side (1, -1)
    rows = []
    for a, b in pts:
        g, v = ((Vector((3 * to, a, b)), Vector((-to, 0, 0))) if abs(to) == 1 else (Vector((a, 4.5 * to, b)), Vector((0, -to / 2, 0)))); p, n = S[on].ray_cast(g, v)[:2]
        if not p: return
        if n.dot(v) > 0: n = -n
        u = Vector(up); u = (u - n * u.dot(n)).normalized(); rows.append([p + u * x * h / 2 + n * y for x, y in ((-1, -.008), (-1, d * .5), (-.8 if h > .012 else -.5, d), (.8 if h > .012 else .5, d), (1, d * .5), (1, -.008))])
    o.append(loft('band', m, rows, deg))
span = lambda a, b, n: [a + (b - a) * i / n for i in range(n + 1)]
def extras(key, S, o):  # what makes each car itself
    st = S['st']; ty = st[-1][0]; tr = st[-1][2]
    N = len(st); fr = st[0][2]; f, r = S['ax']; plain = S.get('plain'); b0 = S['rearg'][0]; zs = lambda y, k: float(np.interp(-y, [-q[0] + q[1] for q in st], [q[2][k][1] for q in st])); y = st[b0][0] + (.05 if key != 'van' else 0)
    if key != 'van': z, rx, ry = drop(S, 0, y); o.append(box('stopb', 'black', (.40, .050, .016), (0, y, z + .003), (ry, 0, 0), .005)); o.append(box('stop', 'tail', (.34, .012, .016), (0, y - .024, z + .004 - .024 * math.tan(ry)), (ry, 0, 0), .003))  # high stop lamp
    for s in () if LO else (1, -1): band(o, S, 'amber', [(y, zs(y, 3) + .12) for y in span(f - .505, f - .56, 3)], .012, .0015, s)
    if key in ('solenne', 'sedan', 'hatch'):
        y = st[b0][0] + .22; z = drop(S, 0, y)[0]; o.append(loft('ant', 'paint', [[(-w0, y + a, z - .01 + h), (-w0 * .5, y + b, z - .01 + h), (w0 * .5, y + b, z - .01 + h), (w0, y + a, z - .01 + h)] for h, a, b, w0 in ((0, .07, -.07, .022), (.03, .015, -.07, .012), (.06, -.035, -.068, .005))], 60))
    if plain and key != 'van':
        g0, g1 = S['side']; ya, yb = st[g0][0] - .10, st[g1][0] + .06; ym = st[g0 + (g1 - g0) // 2 + (g1 - g0) % 2][0]
        for s in (1, -1):
            band(o, S, 'chrome', [(y, zs(y, 5) - .004) for y in span(ya, yb, 12)], .014, .004, s); band(o, S, 'black', [(y, .47 if key == 'sedan' else .53) for y in span(f - .44, r + .44, 8)], .055, .012, s)
            band(o, S, 'black', [(ym + .02, z) for z in span(zs(ym, 6) + .02, zs(ym, 7) - .02, 5)], .075, .003, s, 'glassb', (0, 1, 0))
            zt = zs(ty, 4); band(o, S, 'amber', [(s * x, zt - .035) for x in span(.56, .76, 5)], .030, .006, -2); band(o, S, 'white', [(s * x, zt - .035) for x in span(.44, .55, 3)], .030, .006, -2); band(o, S, 'amber', [(s * x, fr[4][1] - .012) for x in span(.52, .74, 5)], .022, .005)
            if key == 'hatch': o.append(loft('rail', 'black', [[(s * (.60 + a), y, drop(S, s * .60, y)[0] + b + (.035 if 0 < i < 8 else 0)) for a, b in ((-.012, 0), (-.012, .014), (.012, .014), (.012, 0))] for i, y in enumerate(span(.0, -1.25, 8))], 40))
        band(o, S, 'black', [(x, (tr[2][1] + tr[1][1]) / 2 + .10) for x in span(-.74, .74, 14)], .075, .010, -2); band(o, S, 'chrome', [(x, tr[4][1] + .035) for x in span(-.36, .36, 8)], .016, .006, -2); band(o, S, 'chrome', [(x, fr[5][1] + .004) for x in span(-.44, .44, 10)], .012, .005)
    if key == 'van':
        for s in (1, -1):
            x = .862; ys = [S['skin'].ray_cast(Vector((s * x, -9, z)), Vector((0, 1, 0)))[0].y for z in (.86, 1.34)]; y = min(ys); rt = (math.atan2(ys[0] - ys[1], -.48) + math.pi if 0 else math.atan((ys[1] - ys[0]) / .48) * -1, 0, s * .10); o.append(box('tl', 'black', (.118, .05, .52), (s * x, sum(ys) / 2 + .006, 1.10), rt, .014))
            for m, z, h in (('tail', 1.245, .20), ('amber', 1.075, .11), ('white', .955, .09)): o.append(box('tlb', m, (.090, .02, h), (s * x, sum(ys) / 2 - .016 - (z - 1.10) * math.tan(rt[0]), z), rt, .006))
            band(o, S, 'black', [(y, .55) for y in span(f - .46, r + .46, 8)], .085, .014, s); band(o, S, 'gap', [(y, 1.155) for y in span(.30, -2.30, 8)], .020, .002, s); band(o, S, 'amber', [(s * x, fr[4][1] - .014) for x in span(.56, .78, 5)], .024, .005)
            for y in (-1.02,): band(o, S, 'gap', [(y, z) for z in span(.45, 1.95, 10)], .006, .001, s, up=(0, 1, 0))
            for z in (.86, 1.62): band(o, S, 'paint', [(y, z) for y in span(.18, -2.20, 10)], .034, .007, s)
            o.append(box('hand', 'black', (.03, .16, .035), (s * .985, .12, 1.09), bev=.008))
    if key == 'ibex':  # one light line joins the lamps, over a slim mesh intake
        z = (fr[5][1] + fr[4][1]) / 2; band(o, S, 'black', [(x, z) for x in span(-.43, .43, 20)], .036, .006); band(o, S, 'drl', [(x, z) for x in span(-.42, .42, 20)], .007, .0085)
        z = (fr[2][1] + fr[3][1]) / 2 - .04; band(o, S, 'black', [(x, z) for x in span(-.34, .34, 14)], .105, .006); band(o, S, 'grille', [(x, z) for x in span(-.325, .325, 14)], .086, .0075)
    if key == 'corvid':  # rubber bumper with a bright insert, and tow loops
        z = fr[3][1] + .075; band(o, S, 'black', [(x, z) for x in span(-.80, .80, 26)], .060, .016); band(o, S, 'chrome', [(x, z) for x in span(-.78, .78, 26)], .009, .019)
        for s in (1, -1): o.append(lathe('tow', 'caliper', [(-.006, .022), (.006, .022), (.006, .034), (-.006, .034), (-.006, .022)], 24)); o[-1].data.transform(Matrix.Translation((s * .52, st[0][0] + .012, fr[2][1] + .0)))
    if S.get('plain'):  # number plates; the van also gets a pair of glazed doors at the back
        back = lambda x, z: S['skin'].ray_cast(Vector((x, -9, z)), Vector((0, 1, 0)))[0].y; zf = (fr[4][1] + fr[3][1]) / 2; yf = S['skin'].ray_cast(Vector((0, 9, zf)), Vector((0, -1, 0)))[0].y; no = {'sedan': 'KTE 482', 'hatch': 'BRO 175', 'van': 'VLT 906'}[key]
        o.append(box('plate', 'plate', (.42, .012, .10), (0, yf + .006, zf), bev=.003)); o.append(text(no, 'black', .085, (0, yf + .011, zf), (math.pi / 2, 0, math.pi))); o.append(text(no, 'black', .09, (0, ty - .057, (tr[2][1] + tr[3][1]) / 2 + .035), (math.pi / 2, 0, 0)))
        if key == 'van':
            zs = [.62 + i * .12 for i in range(12)]; o.append(loft('split', 'gap', [[(-.006, back(0, z) - .002, z), (.006, back(0, z) - .002, z), (.006, back(0, z) + .02, z), (-.006, back(0, z) + .02, z)] for z in zs]))
            for s in (1, -1):
                for m, g, d in (('black', .0, .003), ('glass', .025, .006)): o.append(loft('win', m, [[(s * x, back(s * x, z) + e, z) for x, e in ((.07 + g, -d), (.38, -d), (.68 - g, -d), (.68 - g, .02), (.07 + g, .02))] for z in (1.26 + g, 1.42, 1.58, 1.74 - g)]))
                o.append(box('hand', 'black', (.13, .03, .035), (s * .11, back(s * .11, 1.12) - .012, 1.12), bev=.006))
                for z in (.80, 1.20, 1.70): o.append(box('hinge', 'black', (.10, .02, .05), (s * .76, back(s * .74, z) - .004, z), (0, 0, s * .12), .004))
        return
    zt = (tr[4][1] + tr[3][1]) / 2; o.append(text({'halcyon': 'HALCYON', 'solenne': 'SOLENNE', 'ibex': 'IBEX', 'corvid': 'CORVID R', 'aurelian': 'AURELIAN'}[key], 'letter', .075 if key != 'ibex' else .10, (0, ty - .068, zt if key in ('ibex', 'corvid') else (tr[4][1] + tr[5][1]) / 2 + (.018 if key == 'solenne' else -.012)), (math.pi / 2, 0, 0)))
    rr = st[0][2]; hi, lo = rr[3][1] - .035, rr[2][1] - .06; face = lambda x, z: S['skin'].ray_cast(Vector((x, 5, z)), Vector((0, -1, 0)))[0]
    for s in (1, -1):  # blades across the outer intakes, following the bodywork
        for q in range(0 if LO or key == 'corvid' else 4):
            z = lo + (hi - lo) * (q + .7) / 4.4; p = [face(s * x, z) for x in (.53, .60, .67, .74)]
            if all(p) and max(a.y - b.y for a, b in zip(p, p[1:])) < .09: o.append(loft('blade', 'black', [[(v.x, v.y + a, z + b) for a, b in ((.022, 0), (.004, .007), (-.02, 0), (.004, -.007))] for v in p]))
    by = st[0][0] - .16; z, rx, ry = drop(S, 0, by)  # enamel badge on the nose
    for m, r, h in (('chrome', .036, .006), ('caliper', .029, .0075)): q = lathe('badge', m, [(-.004, r), (h - .002, r), (h, r * .93), (h, .0001)], 28, 'x'); q.data.transform(Matrix.Translation((0, by, z)) @ Matrix.Rotation(ry, 4, 'X') @ Matrix.Rotation(-math.pi / 2, 4, 'Y')); o.append(q)
    if key in ('halcyon', 'aurelian'):
        for q in range(0 if LO else 4): o.append(box('slat', 'interior', (.86, .012, .008), (0, ty - .018, tr[3][1] + (tr[4][1] - tr[3][1]) * (q + .7) / 4.4), (.3, 0, 0), .002))
        for q in range(0 if LO else 9): o.append(box('slatv', 'interior', (.006, .010, tr[4][1] - tr[3][1]), (-.4 + q * .1, ty - .008, zt), bev=0))
    if key == 'corvid':
        for i, x in enumerate((-.42, -.15, .15, .42)):  # lamp pod
            y = st[0][0] + .015; z = .70; r = .092 if abs(x) < .3 else .098
            for n, m, pr in (('can', 'black', [(-.10, .0001), (-.09, r * .72), (-.02, r), (.012, r), (.012, r * .93), (.0, r * .90)]), ('refl', 'white', [(0, r * .90), (-.03, r * .5), (-.034, .0001)]), ('bulb', 'chrome', [(-.03, .022), (-.008, .018), (-.004, .0001)])):
                q = lathe(n, m, pr, 24, 'y'); n == 'refl' and q.data.polygons[0].normal.y < 0 and q.data.flip_normals(); q.data.transform(Matrix.Translation((x, y, z))); o.append(q)
            q = lathe('glass', 'lens', [(.008, r * .92), (.018, r * .5), (.020, .0001)], 24, 'y'); q.data.transform(Matrix.Translation((x, y, z))); o.append(q)
        o.append(box('podbar', 'black', (1.06, .02, .025), (0, st[0][0] - .06, .605), bev=.006))
        o.append(loft('scoop', 'black', [[(x * w, y, z0 + b * h) for x, b in ((-1, -.3), (-.86, .8), (-.6, 1), (.6, 1), (.86, .8), (1, -.3))] for y, w, z0, h in ((.10, .20, 1.415, .085), (-.10, .20, 1.44, .075), (-.42, .15, 1.45, .012))]))
        o.append(box('scoopin', 'gap', (.32, .01, .05), (0, .103, 1.45), bev=.01))
        prof = [(a * .95, b) for a, b in AERO]; o.append(loft('lip', 'paint', [[(x * .57, -1.30 + a - .05 * x * x, 1.385 - .03 * x * x + b) for a, b in prof] for x in [-1 + i / 10 for i in range(21)]], 50))
        for s in (1, -1): o.append(box('lipstay', 'black', (.02, .14, .07), (s * .40, -1.24, 1.355), bev=.004)); [o.append(box('flap', 'black', (.24, .012, .26), (s * .82, ay - .44, .25), (.12, 0, 0), .004)) for ay in S['ax']]
        for s in (1, -1):
            for q in range(5): y = 1.18 + q * .05; z, rx, ry = drop(S, s * .32, y); o.append(box('ventb', 'gap', (.20, .044, .004), (s * .32, y, z + .001), (ry, rx, 0), 0)); o.append(box('vane', 'black', (.20, .026, .004), (s * .32, y, z + .006), (ry + .35, rx, 0), 0))
        o.append(box('skid', 'disc', (.86, .30, .012), (0, st[0][0] - .14, .175), (-.35, 0, 0), .004))
    if key == 'aurelian':
        ys = [-.78 - i * .12 for i in range(16)]; ridge = lambda y: float(np.interp(-y, [-s[0] for s in st], [s[2][10][1] for s in st]))
        o.append(loft('fin', 'paint', [[(-.009, y, ridge(y) - .03), (-.004, y, ridge(y) + .26 * min(1, i / 9) ** 1.4), (.004, y, ridge(y) + .26 * min(1, i / 9) ** 1.4), (.009, y, ridge(y) - .03)] for i, y in enumerate(ys)]))
        wy, wz2 = -2.50, 1.04
        o.append(loft('wing', 'carbon', [[(x * .90, wy + a * 1.05 + .08 * x * x, wz2 + b) for a, b in AERO] for x in [-1 + i / 12 for i in range(25)]], 50))
        for s in (1, -1):
            pts = [(-2.355, 1.08), (-2.37, 1.12), (-2.42, 1.135), (-2.66, 1.14), (-2.70, 1.12), (-2.70, 1.02), (-2.665, .975), (-2.57, .97), (-2.42, 1.01)]; bm = bmesh.new(); c = [Vector(p) for p in pts]; L = []  # end plate: a flat sheet with rounded corners
            for i in range(len(c)): a, b, d, e = c[i - 1], c[i], c[(i + 1) % len(c)], c[(i + 2) % len(c)]; L += [.5 * (2 * b + (d - a) * u + (2 * a - 5 * b + 4 * d - e) * u * u + (3 * b - a - 3 * d + e) * u ** 3) for u in ((0, .5) if LO else (0, .25, .5, .75))]
            n = len(L); F = [[bm.verts.new((s * x, q.x, q.y)) for q in L] for x in (.898, .908)]; bm.faces.new(F[0]); bm.faces.new(F[1]); [bm.faces.new((F[0][k], F[0][(k + 1) % n], F[1][(k + 1) % n], F[1][k])) for k in range(n)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj('endp', bm, 'carbon'), 35))
            neck = [(-2.12 - .39 * (i / 14) ** .85, .77 + .345 * math.sin(math.pi * .62 * i / 14) / math.sin(math.pi * .5) - .03 * (i / 14) ** 6) for i in range(15)]; T = [Vector(neck[min(i + 1, 14)]) - Vector(neck[max(i - 1, 0)]) for i in range(15)]  # the wing hangs from two swan necks
            o.append(loft('stay', 'black', [[(s * .42 + a, p[0] - d.normalized().y * h * w, p[1] + d.normalized().x * h * w) for a, h in ((-.007, -1), (.007, -1), (.007, 1), (-.007, 1))] for p, d, w in zip(neck, T, [.05 - .028 * i / 14 for i in range(15)])]))
            for q in range(6): y = 1.22 + q * .055; o.append(loft('lou', 'gap', [[(s * x, y + a, drop(S, s * x, y + a)[0] + b) for a, b in ((.016, .0015), (-.016, .004), (-.016, -.004), (.016, -.004))] for x in [.76 + i * .02 for i in range(6)]]))
        o.append(loft('snorkel', 'black', [[(x * w, y, z0 + b * h) for x, b in ((-1, -.3), (-.8, .8), (-.5, 1), (.5, 1), (.8, .8), (1, -.3))] for y, w, z0, h in ((-.14, .15, 1.085, .085), (-.34, .15, 1.09, .085), (-.80, .05, 1.06, .02))])); o.append(box('snin', 'gap', (.23, .01, .05), (0, -.136, 1.122), bev=.01))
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
            if s < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])   # mirrored, so inside out: you could see daylight through the left wheels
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
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=10 if LO else 20, v_segments=8 if LO else 14, radius=r, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*sc, 1))); o.append(obj(n, bm, m))
    ball('head', 'skin' if plain else 'helmet', .118 if plain else .128, (ex, ey - .06, hz), (.82, .98, 1.08) if plain else (.92, 1.05, 1)); o.append(box('torso', 'suit', (.40, .20, .46), (ex, ey - .10, hz - .40), (.18, 0, 0), .07))
    ball('hair', 'interior', .122, (ex, ey - .075, hz + .022), (.86, .98, 1))
    if not plain:
        for nm, mt, r2, keep in (('visor', 'black', .1305, lambda c: c.y > .045 and -.035 < c.z < .035), ('stripe', 'caliper', .1295, lambda c: abs(c.x) < .022 and c.z > .02)):
            bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20 if LO else 40, v_segments=14 if LO else 30, radius=r2); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f.calc_center_median())], context='FACES'); bm.transform(Matrix.Translation((ex, ey - .06, hz)) @ Matrix.Diagonal((.92, 1.05, 1, 1))); o.append(obj(nm, bm, mt))
        for s in (1, -1):  # belts and bolsters
            q = box('belt', 'caliper', (.045, .012, .40), (ex + s * .09, ey + .012, hz - .36), (.18, 0, 0), .003); o.append(q)
            for sx in () if LO else (.36, -.36): o.append(box('bolster', 'cloth', (.07, .16, .50), (sx + s * .21, sy - .06, min(fl + .60, top - .46)), (.22, 0, 0), .03))
    for s in (1, -1):
        a, b = Vector((ex + s * .19, ey - .06, hz - .24)), Vector((ex + s * .15, ey + .36, cz + .03)); d = b - a; q = box('armr', 'suit', (.085, d.length, .085), (0, 0, 0), bev=.03); q.data.transform(Matrix.Translation((a + b) / 2) @ d.to_track_quat('Y', 'Z').to_matrix().to_4x4()); o.append(q)
    t = bmesh.new(); bmesh.ops.create_cone; ob = lathe('wheelrim', 'black', [(.012 * math.cos(a), .17 + .012 * math.sin(a)) for a in [i / 8 * math.tau for i in range(9)]], 32, 'y'); ob.data.transform(Matrix.Translation((S['eye'][0], S['eye'][1] + .38, cz - .02)) @ Matrix.Rotation(.35, 4, 'X')); o.append(ob); t.free()
    # mirrors
    ms = 1 if plain else .8; my, mz, mx = st[w0][0] - .22, st[w0 + 1][2][5][1] + .105, st[w0 + 1][2][5][0]
    for s in (1, -1):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); ob = obj('mirror', bm, 'paint'); ob.data.transform(Matrix.Translation((s * (mx + .10), my, mz)) @ Matrix.Rotation(s * -.12, 4, 'Z') @ Matrix.Diagonal((.235 * ms, .15 * ms, .135 * ms, 1))); mb = bmesh.new(); mb.from_mesh(ob.data); cl = mb.edges.layers.float.new('crease_edge')
        for v in mb.verts:
            if v.co.y > my: v.co.x += (s * (mx + .10) - v.co.x) * .38; v.co.z += (mz - v.co.z) * .42
            if v.co.z > mz: v.co.x += (s * (mx + .10) - v.co.x) * .10
        for e in mb.edges: e[cl] = .9 if all(v.co.y < my for v in e.verts) else .35
        mb.to_mesh(ob.data); mb.free(); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = 1 if LO else 3; apply(ob)
        for p in ob.data.polygons: p.use_smooth = True
        o.append(ob); o.append(box('mrim', 'black', (.200 * ms, .010, .112 * ms), (s * (mx + .10), my - .0725 * ms, mz), (0, 0, s * -.12), .004)); o.append(box('mface', 'mirror', (.184 * ms, .006, .097 * ms), (s * (mx + .10), my - .0725 * ms - .004, mz), (0, 0, s * -.12), .001)); o.append(box('arm', 'black', (.17, .075, .026), (s * (mx + .0), my + .005, mz - .066), (0, s * -.42, 0), .010))
        dz, dx = st[g0 + 3][2][4][1] + .012, st[g0 + 3][2][4][0]; o.append(box('handle', 'black' if not plain else 'chrome', (.014, .17, .022), (s * (dx - .012), st[g0 + 3][0] + (.17 if S['scoop'] and S['scoop'][0] == g0 + 3 else .05), dz), bev=.005))
    wy, wzz = st[w0][0], st[w0][2]
    for x0 in (-.50, .06):
        n = 9; bm = bmesh.new(); rs = []
        for i in range(n): x = x0 + .56 * i / (n - 1); zz = wzz[9][1] + (wzz[8][1] - wzz[9][1]) * min(1, abs(x) / .5) + .018; yy = wy - st[w0][1] * (x / wzz[4][0]) ** 2 - .035 - .03 * i / n; rs.append([bm.verts.new((x, yy + a, zz + b + .012 * i / n)) for a, b in ((.007, 0), (0, .009), (-.007, 0))])
        for p, q in zip(rs, rs[1:]):
            for k in range(3): bm.faces.new((p[k], p[(k + 1) % 3], q[(k + 1) % 3], q[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(obj('wiper', bm, 'black'))
    # tail: plate, exhausts, fins; nose: splitter, grille bars
    ty = st[-1][0]; tr = st[-1][2]; o.append(box('plate', 'plate', (.42, .012, .11), (0, ty - .052, (tr[2][1] + tr[3][1]) / 2 + .035), bev=.003))
    for s in (1, -1):
        z = tr[2][1] + .045; h = S['skin'].ray_cast(Vector((s * .60, -9, z)), Vector((0, 1, 0)))[0]
        if h: o.append(box('refl', 'tdim', (.13, .010, .020), (h.x, h.y - .001, z), (0, 0, s * .08), .003))
    if not plain:
        for x in S.get('tips') or {'halcyon': (-.17, -.06, .06, .17), 'solenne': (-.56, -.45, .45, .56), 'ibex': (-.09, .09)}[key]:
            o.append(lathe('tip', 'chrome', [(-.06, .040), (.06, .046), (.066, .043), (.06, .038), (-.08, .034), (-.08, .0001)], 24, 'y', (0, 0, 0))); o[-1].data.transform(Matrix.Translation((x, ty + .035, tr[1][1] + .085 + S.get('tipz', 0))) @ Matrix.Rotation(math.pi, 4, 'Z'))
        under = lambda y: float(np.interp(-y, [-s[0] for s in st], [s[2][0][1] for s in st])); fy = ty + .62
        for x in (-.60, -.40, -.20, 0, .20, .40, .60):  # diffuser: blades hang from the rising floor, their lower edges level above the road
            end = ty - st[-1][1] * (x / tr[1][0]) ** 2 + .014; o.append(loft('fin', 'carbon', [[(x + a, y, under(y) + .02 if q else min(under(fy) - .012 + .05 * (fy - y), under(y) - .003)) for a, q in ((-.005, 1), (.005, 1), (.003, 0), (-.003, 0))] for y in [fy + (end - fy) * i / 8 for i in range(9)]]))
        o.append(box('split', 'black', (.9, .3, .012), (0, st[0][0] - .3, st[0][2][0][1] - .004), bev=0)); splitter(o, st, S.get('tall'))
        for s in (1, -1): o.append(box('skirt', 'carbon', (.07, f - r - 2 * ARCH - .02, .10), (s * .925, mid, fl + .055), bev=.016))
    y0, sw, rr = st[0]; w = rr[4][0]; hi, lo = (rr[4][1] - .02 if S.get('tall') else rr[3][1] - .035, rr[2][1] - .06) if not plain else (rr[5][1] - .02, rr[4][1] + .0)
    nb = 4 if plain else 9 if S.get('tall') else 6
    for q in range(nb):
        z = lo + (hi - lo) * (q + .5) / nb; bm = bmesh.new(); rows = []
        for i in range(17):
            x = (-.5 + i / 16) * (.98 if not plain else .92); y = y0 - sw * (x / w) ** 2 + .05 * (1 - (x / w) ** 2) - .028; rows.append([bm.verts.new((x, y + a, z + b)) for a, b in ((.008, 0), (0, .005), (-.012, .003), (-.012, -.003))])
        for p, u in zip(rows, rows[1:]):
            for k in range(4): bm.faces.new((p[k], p[(k + 1) % 4], u[(k + 1) % 4], u[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(obj('bar', bm, 'black' if not plain else 'chrome'))
    extras(key, S, o)
    if S['wing'] in (1, 2):
        big = S['wing'] == 1; wy, wz2 = ty + .16, tr[10][1] + (.20 if big else .10); prof = [(.13, .0), (.08, .018), (0, .024), (-.09, .014), (-.14, .004), (-.09, -.002), (0, -.004), (.08, -.008)]; bm = bmesh.new(); rows = []
        for i in range(25):
            x = -1 + i / 12; rows.append([bm.verts.new((x * (.86 if big else .74), wy + a * (1 - .25 * abs(x) ** 4) - .07 * x * x * -.5, wz2 + b - .05 * abs(x) ** 3 * (0 if big else 1))) for a, b in prof])
        for p, q in zip(rows, rows[1:]):
            for j in range(8): bm.faces.new((p[j], p[(j + 1) % 8], q[(j + 1) % 8], q[j]))
        bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o.append(sharp(obj('wing', bm, 'carbon' if big else 'paint'), 50))
        for s in (1, -1): o.append(box('stay', 'black', (.016, .13, wz2 - tr[10][1] + .06), (s * .46, wy + .02, (wz2 + tr[10][1]) / 2 - .02), (.12, 0, 0), .004))
        if big:
            for s in (1, -1): o.append(box('endp', 'carbon', (.012, .26, .10), (s * .86, wy, wz2), bev=.003))
    if key == 'halcyon':  # engine-cover louvres
        for q in range(5): y = -.98 - q * .13; o.append(box('louv', 'black', (.70 - q * .03, .085, .008), (0, y, 1.085 - (q * .13) * .30 + .004), (.10, 0, 0), .002))
    return o

def prism(name, m, rows, seg=5):  # rounded-rectangle sections stacked in z: (z, front y, back y, half width, corner radius)
    def loop(z, y0, y1, w, r): return [(cx + r * math.cos(a), cy + r * math.sin(a), z) for cx, cy, a0 in ((w - r, y0 - r, 0), (-w + r, y0 - r, 1), (-w + r, y1 + r, 2), (w - r, y1 + r, 3)) for a in [(a0 + i / (seg - 1)) * math.pi / 2 for i in range(seg)]]
    return loft(name, m, [loop(*r) for r in rows], 30)
def screen(rows, z0, z1, keep):  # glass that follows the front of a prism
    zs = [r[0] for r in rows]; at = lambda z: [z] + [float(np.interp(z, zs, [r[i] for r in rows])) for i in range(1, 5)]; q = prism('scr', 'glass', [[z, y0 + .010, y1, w + .010, r] for z, y0, y1, w, r in (at(z0 + (z1 - z0) * i / 6) for i in range(7))], 7); bm = bmesh.new(); bm.from_mesh(q.data); bm.normal_update(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not (f.normal.y > keep and abs(f.normal.z) < .7)], context='FACES'); bm.to_mesh(q.data); bm.free(); return q
def big(kind):  # lorry and coach: wheels are part of the body
    global LO; LO = True; o = []; q = lambda n, m, s, l, r=(0, 0, 0), b=.006: o.append(box(n, m, s, l, r, b)); both = (1, -1)
    def wh(y, x):
        for s in both:
            w = join(wheel(.26, 8, 1, True), 'w')
            for i, mm in enumerate(w.data.materials):
                if mm.name in ('spokes', 'caliper', 'barrel'): w.data.materials[i] = mat('rim' if mm.name != 'caliper' else 'gap')
            w.data.transform(Matrix.Translation((s * x, y, R * 1.42)) @ Matrix.Rotation(0 if s > 0 else math.pi, 4, 'Z') @ Matrix.Diagonal((1.15, 1.42, 1.42, 1))); o.append(w)
            if kind == 'bus' or y > 3:  # dark arch laid on the skin, wheel standing just proud of it
                sk = 1.222 if kind == 'bus' else 1.192
                for n, m, pr in (('arch', 'gap', [(-.02, .0001), (-.02, .60), (.010, .60), (.010, .0001)]), ('archl', 'black', [(-.02, .595), (.020, .595), (.020, .635), (-.02, .635)])):
                    a = lathe(n, m, [(s * u, r) for u, r in pr], 32, loc=(s * sk, y, R * 1.42)); [setattr(v.co, 'z', max(v.co.z, .28)) for v in a.data.vertices]; o.append(a)
    def face(y, x, z, w, h):  # headlamp: dark housing, two projectors, light strip
        for s in both: q('hs', 'black', (w, .05, h), (s * x, y, z), b=.015); q('drl', 'drl', (w * .86, .02, .022), (s * x, y + .022, z + h * .32), b=.004); [o.append(lathe('pr', 'chrome', [(0, .0001), (.012, .03), (0, .052), (-.02, .056)], 16, 'y', (0, 0, 0))) or o[-1].data.transform(Matrix.Translation((s * (x + d), y + .024, z - h * .10))) for d in (-w * .22, w * .22)]
    if kind == 'truck':
        L, W = 8.6, 2.42; cab = [(.62, 4.22, 2.42, 1.17, .16), (1.20, 4.27, 2.40, 1.19, .18), (1.62, 4.24, 2.40, 1.19, .18), (2.42, 4.04, 2.42, 1.15, .20), (2.72, 3.86, 2.44, 1.10, .24), (2.80, 3.70, 2.52, 1.00, .26)]
        o += [prism('cab', 'paint', cab), screen(cab, 1.66, 2.46, .45), prism('bump', 'black', [(.34, 4.24, 3.98, 1.17, .14), (.40, 4.30, 3.98, 1.20, .16), (.74, 4.32, 3.98, 1.20, .16), (.78, 4.28, 3.98, 1.18, .16)]), prism('fair', 'paint', [(2.74, 3.55, 2.46, .98, .22), (3.05, 3.12, 2.46, 1.06, .20), (3.34, 2.74, 2.46, 1.10, .16)])]
        for s in both:
            q('win', 'glass', (.02, .95, .66), (s * 1.166, 3.42, 2.02), (0, s * -.045, 0), .008); q('winf', 'black', (.02, 1.03, .74), (s * 1.160, 3.42, 2.02), (0, s * -.045, 0), .008); q('hand', 'black', (.03, .16, .03), (s * 1.19, 3.02, 1.52)); q('dl', 'gap', (.006, .012, 1.15), (s * 1.192, 2.88, 1.42), b=0); q('dl', 'gap', (.006, .012, 1.0), (s * 1.192, 3.98, 1.40), b=0)
            for z in (.55, .86): q('step', 'disc', (.10, .52, .03), (s * 1.15, 3.96 if z < .6 else 3.92, z))
            q('mirr', 'black', (.10, .13, .52), (s * 1.42, 4.02, 2.05), (0, 0, s * .15), .035); q('mirf', 'chrome', (.075, .01, .46), (s * 1.42, 3.952, 2.05), (0, 0, s * .15), .003); [q('ma', 'black', (.26, .03, .03), (s * 1.28, 4.0, z)) for z in (1.86, 2.26)]
            o.append(lathe('tank', 'chrome', [(-.55, .0001), (-.55, .27), (-.53, .29), (.53, .29), (.55, .27), (.55, .0001)], 24, 'y', (0, 0, 0))); o[-1].data.transform(Matrix.Translation((s * .84, .95, .72))); q('skirt', 'black', (.03, 2.3, .55), (s * 1.17, -.75, .76), b=.01); q('mark', 'amber', (.012, .10, .04), (s * 1.215, 1.7, 1.12)); q('mark', 'amber', (.012, .10, .04), (s * 1.215, -1.2, 1.12)); q('guard', 'black', (.42, 1.25, .03), (s * .98, 3.32 - .0, 1.03 if 0 else 1.0), b=.01)
        q('gr', 'black', (1.50, .03, .60), (0, 4.262, 1.24), b=.02); [q('grb', 'disc', (1.44, .03, .022), (0, 4.278, 1.00 + i * .095), (.4, 0, 0), .003) for i in range(6)]; o.append(text('ORRIN', 'chrome', .15, (0, 4.268, 1.60), (math.pi / 2, 0, math.pi))); face(4.30, .92, .60, .40, .20); q('np', 'plate', (.46, .012, .11), (0, 4.325, .48), b=.003); q('visor', 'black', (1.9, .22, .03), (0, 4.10, 2.55), (.35, 0, 0), .01)
        q('box', 'white', (2.40, 6.35, 2.38), (0, -1.08, 2.26), b=.035); bm = bmesh.new(); bm.from_mesh(o[-1].data)
        for a, lo, hi, n in ((0, -1.2, 1.2, 20), (1, -4.25, 2.1, 24), (2, 1.07, 3.45, 11)):  # cut fine enough to hold the dirt that grime() puts on it
            for i in range(1, n): e = Vector((a == 0, a == 1, a == 2)); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=e * (lo + (hi - lo) * i / n), plane_no=e)
        bm.to_mesh(o[-1].data); bm.free(); sharp(o[-1]); q('chas', 'gap', (.9, 7.6, .22), (0, -.2, .86), b=.0); q('chas2', 'gap', (2.2, 6.2, .06), (0, -1.08, 1.05), b=0)
        for s in both:
            q('band', 'paint', (.012, 6.30, .42), (s * 1.202, -1.08, 1.60), b=0); o.append(text('SALTWIND FREIGHT', 'paint', .46, (s * 1.203, -1.05, 2.55), (math.pi / 2, 0, s * math.pi / 2)))
            for i in range(12): q('rib', 'white', (.012, .035, 2.30), (s * 1.202, 1.9 - i * .545, 2.26), b=0) if i in (0, 11) else None
            for z in (1.09, 3.42): q('rail', 'disc', (.03, 6.36, .06), (s * 1.195, -1.08, z), b=.006)
            q('tl', 'black', (.46, .05, .16), (s * .94, -4.27, .86), b=.01); q('tail', 'tail', (.40, .02, .10), (s * .94, -4.30, .86), b=.004); q('frame', 'disc', (.055, .03, 2.40), (s * 1.178, -4.262, 2.26), b=.004); q('bump', 'black', (.13, .10, .13), (s * 1.12, -4.325, 1.085), b=.02)
            for i, x in enumerate((.27, .85)):  # two locking rods to a door, in their guides, each with its handle folded flat
                q('rod', 'disc', (.036, .036, 2.30), (s * x, -4.29, 2.26), b=.015); [q('guide', 'black', (.10, .055, .055), (s * x, -4.282, z), b=.01) for z in (1.32, 2.04, 2.74, 3.26)]; q('hand', 'disc', (.42, .02, .036), (s * (x + (.19 if i == 0 else -.19)), -4.312, 1.70 - i * .16), (0, s * (.05 if i else -.05), 0), .008); q('hasp', 'black', (.07, .05, .10), (s * (.62 if i == 0 else .50), -4.29, 1.70 - i * .16), b=.01)
            for z in (1.42, 2.08, 2.72, 3.24): q('strap', 'disc', (.26, .014, .055), (s * 1.05, -4.264, z), b=.004); q('knuck', 'disc', (.045, .05, .10), (s * 1.19, -4.27, z), b=.012)
            o.append(text('SALTWIND' if s < 0 else 'FREIGHT', 'paint', .17, (s * .59, -4.257, 2.42), (math.pi / 2, 0, 0))); q('tl2', 'tail', (.12, .015, .035), (s * 1.0, -4.262, 3.34), b=.002)
            for i in range(4): q('chev', 'amber' if i % 2 == 0 else 'white', (.26, .012, .10), (s * (.13 + i * .27), -4.265, 1.21), b=0)
        q('split', 'gap', (.026, .014, 2.30), (0, -4.258, 2.26), b=0); q('lintel', 'disc', (2.40, .03, .07), (0, -4.262, 3.42), b=.004); q('sill', 'disc', (2.42, .07, .11), (0, -4.275, 1.085), b=.008); [q('tl3', 'tail', (.11, .015, .03), (d, -4.283, 3.42), b=.002) for d in (-.2, 0, .2)]; q('under', 'disc', (2.1, .10, .14), (0, -4.18, .52), b=.02); q('np2', 'plate', (.42, .012, .11), (0, -4.30, .86), b=.003); q('dash', 'interior', (2.0, .5, .3), (0, 3.7, 1.55), b=.04); q('bk', 'interior', (2.0, .1, 1.2), (0, 2.6, 1.9), b=0)
        for s in both: q('flap', 'gap', (.5, .02, .42), (s * .93, -3.92, .52), b=0)
        for y in (3.32, 1.95, -2.05, -3.20): wh(y, 1.11 if y > 3 else 1.0)
        ex = (-.55, 3.35, 2.02)
    else:
        L, W = 9.8, 2.46; bd = [(.34, 4.76, -4.80, 1.17, .20), (.44, 4.84, -4.84, 1.21, .22), (1.15, 4.86, -4.86, 1.225, .22), (2.55, 4.72, -4.82, 1.205, .24), (2.88, 4.58, -4.74, 1.15, .30), (3.00, 4.38, -4.60, 1.02, .34)]
        o += [prism('bus', 'paint', bd), screen(bd, 1.06, 2.44, .40), prism('low', 'black', [(.26, 4.7, -4.7, 1.15, .2), (.40, 4.80, -4.80, 1.215, .22), (.44, 4.80, -4.80, 1.218, .22)])]
        for s in both:
            q('band', 'black', (.012, 8.55, 1.02), (s * 1.213, -.30, 1.88), (0, s * -.014, 0), 0); q('win', 'glass', (.014, 8.40, .92), (s * 1.218, -.30, 1.88), (0, s * -.014, 0), 0); [q('pil', 'gap', (.018, .035, .92), (s * 1.219, 3.4 - i * 1.22, 1.88), (0, s * -.014, 0), 0) for i in range(7)]
            q('stripe', 'white', (.010, 9.2, .10), (s * 1.224, -.05, 1.02), b=0); q('stripe', 'white', (.010, 9.2, .035), (s * 1.224, -.05, .90), b=0); [q('hatch', 'gap', (.004, .012, .42), (s * 1.222, y, .66), b=0) for y in (1.9, .9, -.1, -1.1, -3.5, -4.2)]
            q('tl', 'black', (.17, .03, .80), (s * .99, -4.855, 1.40), b=.02); q('tail', 'tail', (.11, .02, .26), (s * .99, -4.872, 1.60), b=.006); q('amb', 'amber', (.11, .02, .12), (s * .99, -4.872, 1.36), b=.006); q('mirr', 'black', (.17, .10, .34), (s * 1.36, 4.90, 2.18), (0, 0, s * .1), .04); q('ma', 'black', (.05, .30, .05), (s * 1.24, 4.80, 2.42), (0, 0, s * -.5), .015); [q('mk', 'amber', (.012, .09, .035), (s * 1.226, y, .80), b=.002) for y in (3.9, .4, -3.9)]
        for y in (3.98,): q('door', 'black', (.02, .98, 1.95), (1.214, y, 1.42), (0, -.010, 0), .01); [q('doorg', 'glass', (.02, .42, 1.78), (1.222, y + d, 1.45), (0, -.010, 0), .006) for d in (-.24, .24)]
        q('sign', 'black', (1.7, .05, .26), (0, 4.70, 2.60), (.12, 0, 0), .02); o.append(text('14  LANTERN PT', 'amber', .17, (0, 4.735, 2.60), (math.pi / 2, 0, math.pi))); q('rg', 'glass', (1.7, .03, .70), (0, -4.838, 2.10), (-.03, 0, 0), .02); q('rgf', 'black', (1.8, .03, .80), (0, -4.832, 2.10), (-.03, 0, 0), .02); q('eng', 'black', (1.5, .02, .50), (0, -4.858, .84), b=.01); [q('engs', 'gap', (1.4, .03, .02), (0, -4.862, .66 + i * .06), b=0) for i in range(7)]; q('np2', 'plate', (.42, .012, .11), (0, -4.875, 1.28), b=.003); q('np', 'plate', (.46, .012, .11), (0, 4.85, .46), b=.003)
        face(4.845, .84, .74, .46, .22); q('ac', 'white', (1.5, 2.2, .20), (0, -1.6, 3.06), b=.06); q('ac2', 'white', (1.2, 1.1, .14), (0, 2.0, 3.04), b=.05); q('fl', 'interior', (2.2, 9.2, .05), (0, 0, .95), b=0); q('ceil', 'white', (2.1, 9.0, .03), (0, 0, 2.55), b=0)
        for y in [2.6 - i * .85 for i in range(8)]:
            for s in both: q('seat', 'cloth', (.86, .12, .75), (s * .62, y, 1.40), (.12, 0, 0), .04)
        wh(2.75, 1.142); wh(-2.75, 1.142); ex = (-.62, 3.95, 1.95)
    for n, m, r, d in (('head', 'skin', .12, 0), ('hair', 'interior', .124, .03)): bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=r, matrix=Matrix.Translation((ex[0], ex[1] - d, ex[2] + d))); o.append(obj(n, bm, m))
    q('torso', 'suit', (.46, .24, .60), (ex[0], ex[1] - .06, ex[2] - .44), b=.08)
    b = join(o, 'body'); b['W'] = W; b['axles'] = []; b['tw'] = []; b['eye'] = [0, 0, 0]; b['tipz'] = .3; return b
def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for x in objs: x.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    bpy.context.view_layer.objects.active.name = name; return bpy.context.view_layer.objects.active

def build(key, level):
    global LO; LO = level < 3
    MATS['spokes'] = MATS['hub'] = {'halcyon': ((.30, .21, .12), 1, .24, 0), 'ibex': ((.035, .035, .038), .6, .24, 0), 'corvid': ((.62, .62, .60), .1, .28, 0), 'aurelian': ((.20, .20, .21), 1, .24, 0)}.get(key, ((.42, .43, .45), 1, .22, 0)); S = CARS[key]; parts = shell(key, S, level); bb = bmesh.new(); bb.from_mesh(parts['body'][0].data); S['skin'] = BVHTree.FromBMesh(bb); bb.free(); bb = bmesh.new(); bb.from_mesh(parts['glass'][0].data); S['glassb'] = BVHTree.FromBMesh(bb); bb.free(); body = join([x for l in parts.values() for x in l] + details(key, S), 'body'); wh = []
    for n, wd in zip(('wheelF', 'wheelR'), S['tyre']): wh.append(join(wheel(wd, S['spokes'], S.get('plain'), level < 3, key != 'corvid', {'corvid': 20, 'aurelian': 27}.get(key, 0)), n))
    f, r = S['ax']; e = S['eye']; body['W'] = 2 * max(q[2][2][0] for q in S['st']); body['tipz'] = S['st'][-1][2][1][1] + .085 + S.get('tipz', 0); body['axles'] = [-f, -r]; body['tw'] = [S['tw'] + .02 - (w - .24) / 2 for w in S['tyre']]; body['eye'] = [e[0], e[2], -e[1]]
    return S, body, wh
def ao(o, n=32, dist=.45, doors=False):  # ambient occlusion into vertex colour, baked by Cycles
    sc = bpy.context.scene; me = o.data; at = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = at
    sc.render.engine = 'CYCLES'; sc.cycles.samples = n; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = dist; hid = [x for x in sc.objects if x != o and not x.hide_render]
    for x in hid: x.hide_render = True
    bm = bmesh.new(); bmesh.ops.create_grid(bm, size=4); g = obj('floor0', bm, 'gap'); g.location.z = -.01 if 'wheel' not in o.name and dist > .3 else -9
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    c = np.empty(len(me.vertices) * 4, np.float32); at.data.foreach_get('color', c); c = c.reshape(-1, 4)
    if g.location.z > -1:  # again without the road: what looks sideways still gets light off it, only what faces down is truly dark
        near0 = c.copy(); g.location.z = -9; bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); at.data.foreach_get('color', c.ravel()); c2 = np.empty(c.size, np.float32); at.data.foreach_get('color', c2); c = c2.reshape(-1, 4); nz = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', nz); down = np.clip((-nz.reshape(-1, 3)[:, 2:] - .4) / .4, 0, 1)
        lit = c * (.55 + .45 * np.clip(near0 / np.maximum(c, .05), 0, 1)); c = lit + (near0 - lit) * down
    for x in hid: x.hide_render = False
    bpy.data.objects.remove(g); c[:, :3] = np.clip(c[:, :3] ** 1.25, .06, 1); c[:, 3] = 1
    low = {'lip': .92, 'face': .95, 'disc': .55, 'spokes': .35, 'hub': .5, 'caliper': .5, 'chrome': .5, 'mirror': 1}
    for p in me.polygons:
        if (k := low.get(me.materials[p.material_index].name)): i = list(p.vertices); c[i, :3] = np.maximum(c[i, :3], k)
    for p in me.polygons:
        if me.materials[p.material_index].name == 'spokes' and p.normal.x > .8: i = list(p.vertices); c[i, :3] = np.maximum(c[i, :3], .85)
    skip = {i for i, m in enumerate(me.materials) if m.name in ('lens', 'tlens', 'glass', 'drl', 'tail', 'tdim') or m.name == 'white' and o.get('W', 0) > 2.3}  # a lorry's side is one quad: baked corners would shade all of it
    for p in me.polygons:
        if p.material_index in skip: c[list(p.vertices)] = 1
    pa = {i for i, m in enumerate(me.materials) if m.name == 'paint'}; P, O = set(), set()  # shut lines are dark inside, but must not smudge the panels beside them
    for p in me.polygons: (P if p.material_index in pa else O).update(p.vertices)
    near = {}
    for e in me.edges:
        for a, b in (e.vertices, e.vertices[::-1]):
            if a in P and a in O and b in P and b not in O: near.setdefault(a, []).append(c[b, 0])
    for v, l in near.items(): c[v, :3] = max(c[v, 0], sum(l) / len(l))
    if doors:  # windows and hinges lie on the van's doors: do not let them soot the paint
        for v in P:
            if me.vertices[v].normal.y < -.7 and me.vertices[v].co.z > .6: c[v, :3] = .92
    at.data.foreach_set('color', c.ravel())

def polish(o, n=6):  # even out the paint's shading normals, so reflections flow instead of wobbling; real creases (over about 30 degrees) stay
    me = o.data; m = len(me.loops); N = np.empty(m * 3, np.float32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); lv = np.empty(m, np.int32); me.loops.foreach_get('vertex_index', lv); k = len(me.polygons); st, ct, mi = (np.empty(k, np.int32) for _ in range(3)); me.polygons.foreach_get('loop_start', st); me.polygons.foreach_get('loop_total', ct); me.polygons.foreach_get('material_index', mi)
    _, first, node = np.unique(np.column_stack((lv, np.round(N * 40).astype(np.int32))), axis=0, return_index=True, return_inverse=True); node = node.ravel(); nx = np.arange(m) + 1; nx[st + ct - 1] = st; pa = np.repeat(mi == [x.name for x in me.materials].index('paint'), ct); order = np.concatenate([np.arange(a, a + b) for a, b in zip(st, ct)]) if (np.diff(st) < 0).any() else np.arange(m); P = np.zeros(m, bool); P[order] = pa
    a, b = node[P], node[nx[P]]; G = N[first].copy()
    for _ in range(n):
        w = np.clip((np.einsum('ij,ij->i', G[a], G[b]) - .85) / .14, 0, 1)[:, None]; H = G * 2; np.add.at(H, a, G[b] * w); np.add.at(H, b, G[a] * w); G = H / np.linalg.norm(H, axis=1, keepdims=True)
    N[P] = G[node[P]]; me.normals_split_custom_set(N)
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
    def stitch(name, spots):  # (where, along, out of the leather): one short thread each
        bm = bmesh.new()
        for c, u, n in spots: u = u.normalized(); w = n.cross(u).normalized(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(c + n * .0003) @ Matrix((u, w, n)).transposed().to_4x4() @ Matrix.Diagonal((.0058, .0014, .0016, 1)))
        return obj(name, bm, 'thread')
    bb = bmesh.new(); bb.from_mesh(d.data); T = BVHTree.FromBMesh(bb); bb.free(); sp = []
    for y in (.752, .758):
        last = None
        for i in range(212):
            h, n, *_ = T.ray_cast(Vector((-.5 + i * .008, y, .2)), Vector((0, 0, -1)))
            if h and last and (h - last).length < .02: sp.append((h, h - last, n if n.z > 0 else -n))
            last = h
    o.append(stitch('seam', sp))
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
    o += [tube([(-.52 + i / 12 * 1.71, .27 + .05 * math.sin(i / 12 * math.pi), .315 + .012 * math.sin(i / 12 * math.pi)) for i in range(13)], .045, .024, 'interior'), box('roof', 'interior', (1.72, 1.0, .04), (.335, -.25, .345), bev=.01), box('floor', 'interior', (1.9, 2.0, .04), (.34, .1, -.95), bev=0), box('bulkhead', 'interior', (1.9, .04, .46), (.34, .84, -.74), bev=0)]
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
    sp = []
    for i in range(188):
        a = i / 188 * math.tau; n = Vector((math.cos(a), 0, math.sin(a))); u = Vector((-math.sin(a), 0, math.cos(a))); f = -n * .62 + Vector((0, -1, 0)) * .78; c = Vector((.18 * math.cos(a), 0, max(.18 * math.sin(a), -.148 + .012 * math.cos(a * 2)))) + f * (.0163 + .002 * math.cos(2 * a) ** 4)
        sp.append((c, u + f.cross(u) * (.75 if i % 2 else -.75), f))
    w.append(stitch('sew', sp)); w.append(box('spoke3', 'rim', (.030, .010, .11), (0, .006, -.095), bev=.004))
    return join(o, 'body'), join(w, 'wheelF')
def noise3(p, k): return __import__('mathutils').noise.noise(p * k)
def hand():  # the driver's left hand, gloved and closed round the rim. Drawn in millimetres: (out from the hub, toward the driver, up along the rim), then bent onto the wheel
    V = lambda *q: Vector(q); caps = []; folds = []
    for t, r, pip, dip, tip in ((29, 9.6, (19, -27), (-10, -26.5), (-26, -7)), (10, 9.9, (20, -28), (-10, -27.5), (-27, -8)), (-9.5, 9.5, (19, -27), (-10, -26.5), (-26, -7)), (-27, 8.5, (16, -25), (-10, -24), (-24, -7))):
        m = V(33 if abs(t) < 15 else 30, 15, t); a = V(*pip, t * .97 + 1); b = V(*dip, t * .92 + 2); c = V(*tip, t * .88 + 3)
        caps += [(m, a, 11.4, r + .7), (a, b, r + .5, r), (b, c, r, r - .9)]; folds += [(a, (b - m).normalized(), r), (b, (c - a).normalized(), r), (m.lerp(a, .5), (a - m).normalized(), r)]
        w = V(16, 86, -34 + t * .42); caps.append((m, w, 11.6, 13.5))
    k = V(2, 43, 20); i = V(-11, 28, 48); e = V(-18, 18.5, 71); caps += [(V(8, 76, -16), k, 16.5, 13), (k, i, 12, 10.6), (i, e, 10.4, 8.6), (V(8, 74, -48), V(18, 36, -31), 15, 12), (V(13, 62, -20), V(24, 31, -2), 17, 12.5), (V(12, 60, -8), V(16, 38, 18), 15, 11), (V(14, 84, -35), V(9, 112, -51), 22, 26)]
    folds += [(i, (e - k).normalized(), 10.6), (k, (i - V(8, 76, -16)).normalized(), 12.5)]
    bm = bmesh.new()
    for a, b, ra, rb in caps:
        s = bmesh.new(); bmesh.ops.create_icosphere(s, subdivisions=3, radius=ra, matrix=Matrix.Translation(a)); bmesh.ops.create_icosphere(s, subdivisions=3, radius=rb, matrix=Matrix.Translation(b)); h = bmesh.ops.convex_hull(s, input=s.verts); bmesh.ops.delete(s, geom=list({v for v in h['geom_interior'] + h['geom_unused'] if isinstance(v, bmesh.types.BMVert)}), context='VERTS'); me = bpy.data.meshes.new('c'); s.to_mesh(me); s.free(); bm.from_mesh(me)
    o = obj('hand', bm, 'glove'); q = o.modifiers.new('r', 'REMESH'); q.mode = 'VOXEL'; q.voxel_size = 1.1; apply(o); q = o.modifiers.new('s', 'SMOOTH'); q.factor = .5; q.iterations = 9; apply(o)
    M = o.data; N = [v.normal.copy() for v in M.vertices]; guard = lambda p, n: abs((p - V(31, 24, 0)).dot(V(.1, .9, -.35).normalized())) < 13 - 3 * abs(p.z) / 40 and n.x > .45 and abs(p.z) < 39
    for v, n in zip(M.vertices, N):
        p = v.co.copy(); d = .35 * noise3(p, .09) + .16 * noise3(p, .31)
        for j, u, r in folds:
            if (p - j).length < r * 1.5: s = (p - j).dot(u) + .8 * noise3(p, .2); d += -1.1 * math.exp(-(s / 1.3) ** 2) + .5 * math.exp(-((abs(s) - 3) / 1.5) ** 2)
        c = (p - V(14, 88, -37)).dot(V(-.16, .86, -.48)); d += -1.4 * math.exp(-(c / 1.5) ** 2) + .9 * (c > 3) + (1.5 if guard(p, n) else 0); v.co = p + n * d
    M.update(); [M.materials.append(mat(m)) for m in ('gloveG', 'gloveT')]
    for f in M.polygons:
        c = f.center; f.use_smooth = True; f.material_index = 1 if guard(c, f.normal) else 2 if 12 < (c - V(14, 88, -37)).dot(V(-.16, .86, -.48)) < 19 else 0
    q = o.modifiers.new('d', 'DECIMATE'); q.ratio = min(1, 16000 / (2 * len(M.polygons))); apply(o); M = o.data; near = []
    for v in M.vertices: n, b, t = v.co; near.append(math.hypot(n, b) - 17); a = math.radians(148) - t / 180; g = (180 + n) / 1000; v.co = (g * math.cos(a), -b / 1000, g * math.sin(a))
    M.flip_normals(); M.update(); o['near'] = near; o.name = 'handL'; return o
def sleeve():  # forearm in a jacket, from the wrist (origin) back toward the elbow (-y)
    bm = bmesh.new(); rs = []
    for i in range(65):
        y = i / 64 * .40; w = .0335 + .055 * y; r = []
        for q in range(40): a = q / 40 * math.tau; p = Vector((math.cos(a) * 1.08, y * 40, math.sin(a))); f = noise3(Vector((p.x * .8, y * 34, p.z * .8)), 1) * .0042 + noise3(Vector((p.x * 2, y * 90, p.z * 2)), 1) * .0014; e = w + (f if y > .022 else .0012 if y < .016 else -.0012) ; r.append(bm.verts.new((math.cos(a) * 1.08 * e, -y, math.sin(a) * e)))
        rs.append(r)
    for p, q in zip(rs, rs[1:]):
        for j in range(40): bm.faces.new((p[j], p[(j + 1) % 40], q[(j + 1) % 40], q[j]))
    inn = [bm.verts.new((v.co.x * .84, -.05, v.co.z * .84)) for v in rs[0]]
    for j in range(40): bm.faces.new((inn[j], inn[(j + 1) % 40], rs[0][(j + 1) % 40], rs[0][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return obj('armL', bm, 'sleeve')
MATS['leather'] = ((.045, .040, .038), 0, .62, 0); MATS['thread'] = ((.55, .20, .055), 0, .7, 0); MATS['glove'] = ((.27, .135, .062), 0, .55, 0); MATS['gloveG'] = ((.13, .066, .034), 0, .5, 0); MATS['gloveT'] = ((.62, .16, .04), 0, .6, 0); MATS['sleeve'] = ((.042, .047, .062), 0, .88, 0)
if 'cockpit' in WANT or not WANT:
    reset(); c = (*cockpit(), hand(), sleeve()); [ao(x, 32, .22 if x.name[0] in 'bw' else .05) for x in c]
    at = c[2].data.color_attributes['Color'].data
    for i, d in enumerate(c[2]['near']):  # where the glove presses on the rim no light gets in
        k = .25 + .75 * min(1, max(0, d / 9)); at[i].color = [q * k for q in at[i].color[:3]] + [1]
    del c[2]['near']; bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in c]; print('COCKPIT', *(len(x.data.polygons) for x in c))
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/cockpit.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
def grime(o):  # what a winter of motorways leaves on a lorry: spray sucked up its back doors, a dirty skirt, streaks run down from the roof rail
    from mathutils import noise; me = o.data; c = me.color_attributes['Color'].data; seen = set(); n = lambda a, b: .5 + .5 * noise.noise((a, b, 3.7))
    for p in me.polygons:
        if me.materials[p.material_index].name not in ('white', 'paint', 'disc', 'plate', 'amber'): continue
        for i in set(p.vertices) - seen:
            seen.add(i); x, y, z = me.vertices[i].co
            d = min(1, max(0, (3.25 - z) / 2.1)) ** .8 * (.42 + .8 * n(x * 2.6, z * .8)) + .34 * n(x * 8, z * .4) ** 2 if y < -4.2 else .75 * math.exp(-max(0, z - 1.05) / .42) * (.5 + n(y * 1.3, z)) + .42 * n(y * 4.2, z * .3) ** 2.5 + (.25 if z > 3.4 else 0)
            d = min(.86, max(0, d)); k = c[i].color; c[i].color = [k[0] * (1 - d * .66), k[1] * (1 - d * .72), k[2] * (1 - d * .80), 1]
for key in [k for k in ('truck', 'bus') if k in WANT or not WANT]:
    reset(); b = big(key); print('CAR', key, sum(len(p.vertices) - 2 for p in b.data.polygons)); ao(b, 40, .6); key == 'truck' and grime(b); bpy.ops.object.select_all(action='DESELECT'); b.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{key}_lo.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_extras=True)
for key in [k for k in WANT if k in CARS] if WANT else CARS:
    for tag, level in ((('', 3),) if PREV else (('_lo', 2),) if CARS[key].get('plain') else (('', 4),)):  # everyday traffic is only ever built light
        reset(); S, body, wh = build(key, level)
        tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons); print('CAR', key + tag, 'body', tri(body), 'wheel', tri(wh[0]))
        if PREV: preview(key, S, body, wh); continue
        ao(body, 64 if level > 3 else 32, doors=key == 'van'); [ao(w, 24, .15) for w in wh]; polish(body, 5 if level > 3 else 1)
        bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in (body, *wh)]
        bpy.ops.export_scene.gltf(filepath=f'{OUT}/{key}{tag}.glb', export_format='GLB', use_selection=True, export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False, export_extras=True)
