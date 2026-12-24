// Cars: loads the original models built in Blender and turns them into cheap-to-draw game objects. Forward is -Z.
import { MeshoptSimplifier as MO } from 'three/addons/libs/meshopt_simplifier.module.js';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CARS, clamp } from './sim.js';
import { patch, glare } from './shade.js';

const RAD = .345;
const std = (color, roughness = .5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const M = {
  glass: std(0x04060a, .02, .3, { transparent: true, opacity: .82 }), dark: std(0x0b0b0d, .75), tyre: std(0x101011, .9), rim: std(0xb9bec6, .25, .9), chrome: std(0xdadde2, .12, 1),
  lamp: std(0xffffff, .15, 0, { emissive: 0xfff1d0, emissiveIntensity: .9 }), amber: std(0xff8a10, .4, 0, { emissive: 0xff7a00, emissiveIntensity: .5 }), white: std(0xe9ebee, .35),
};
export const carMats = M;
function geo(list) { return mergeGeometries(list.map(g => { const h = g.index ? g.toNonIndexed() : g; h.deleteAttribute('uv'); return h; })); }
function box(w, h, d, x, y, z, rx = 0) { return new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z); }
const both = f => [f(-1), f(1)];

// A wheel at speed: its own spokes swept round. Each ring is as solid, as deep and as bright as the spokes are at that radius.
function sweep(g) {
  const N = 22, r0 = .03, r1 = .285, P = g.attributes.position, C = g.attributes.color, ix = g.index, area = Array(N).fill(0), xs = Array(N).fill(0), lum = Array(N).fill(0), pos = [], col = [], out = [];
  for (let i = 0; i < ix.count; i += 3) { const [a, b, c] = [0, 1, 2].map(q => ix.getX(i + q)), y = (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3, A = ((P.getY(b) - P.getY(a)) * (P.getZ(c) - P.getZ(a)) - (P.getZ(b) - P.getZ(a)) * (P.getY(c) - P.getY(a))) / 2, k = (Math.hypot(y, z) - r0) / (r1 - r0) * N | 0; if (A > 0 && k >= 0 && k < N) { area[k] += A; xs[k] += A * (P.getX(a) + P.getX(b) + P.getX(c)) / 3; lum[k] += A * C.getX(a); } }
  for (const q of [area, xs, lum]) for (let n = 0; n < 6; n++) { const o = [...q]; for (let k = 0; k < N; k++) q[k] = (o[Math.max(0, k - 1)] + 2 * o[k] + o[Math.min(N - 1, k + 1)]) / 4; } // no hard rings
  let x = 0, l = .3; const rows = area.map((A, k) => { const r = r0 + (k + .5) * (r1 - r0) / N; if (A > 1e-6) { x = xs[k] / A; l = lum[k] / A; } return [r, x, l, clamp(A / (Math.PI * 2 * r * (r1 - r0) / N), 0, .96)]; });
  for (const [r, x, l, o] of rows) for (let a = 0; a <= 48; a++) { const t = a / 48 * Math.PI * 2; pos.push(x, r * Math.cos(t), r * Math.sin(t)); col.push(l, l, l, o); }
  for (let k = 0; k < N - 1; k++) for (let a = 0; a < 48; a++) { const e = k * 49 + a; out.push(e, e + 1, e + 49, e + 1, e + 50, e + 49); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); G.setIndex(out); G.computeVertexNormals(); return G;
}

// Bodies come from blender/cars.py. Paint, glass and lights keep their own material; the rest is one mesh whose vertices carry
// colour plus rm = (roughness, metalness, ambient occlusion), so rubber, chrome and leather share a single draw call.
// Live reflections for the player's car: a small cube map around it, refreshed one face per frame and used by the clear coat.
const liveRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), liveCam = new THREE.CubeCamera(1.2, 2600, liveRT), LIVE = { t: { value: liveRT.texture }, on: { value: 0 }, fast: { value: 0 } }, ORDER = [0, 1, 2, 0, 1, 4, 0, 1, 5], blank = new THREE.CubeTexture(Array.from({ length: 6 }, () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c; })); blank.needsUpdate = true; let face = 0;
export function reflect(R, scene, car) {
  const was = [R.getRenderTarget(), R.shadowMap.autoUpdate, car.g.visible], tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; if (!LIVE.on.value) { liveCam.coordinateSystem = R.coordinateSystem; liveCam.updateCoordinateSystem(); }
  liveCam.position.copy(car.g.position); liveCam.position.y += .9; liveCam.updateMatrixWorld(true); car.g.visible = glare.visible = false; /* the glow round a lamp belongs to the eye that looks at it: in a bumper it would be a floodlight */ R.shadowMap.autoUpdate = false;
  const faces = LIVE.on.value ? [ORDER[face++ % 9]] : [0, 1, 2, 3, 4, 5]; LIVE.on.value = 0; LIVE.t.value = blank; // the rivals in the picture must not mirror the picture itself
  for (const f of faces) { liveRT.texture.generateMipmaps = true; R.setRenderTarget(liveRT, f); R.clear(); R.render(scene, liveCam.children[f]); }
  LIVE.on.value = 1; LIVE.t.value = liveRT.texture; LIVE.fast.value = +(car.wheels[0]?.blur.visible ?? 0); [R.shadowMap.autoUpdate, car.g.visible] = was.slice(1); glare.visible = true; R.setRenderTarget(was[0]); R.toneMapping = tm;
}
export const resetReflect = () => { LIVE.on.value = 0; };
// In the garage the world is a box with rows of lamps, so a reflection is worked out for the very spot it falls on: where the ray meets a wall, and whether it meets a lamp.
// Each tube's brightness sits in 'tube': spans of 7.4 m along z, four tubes in each, four rows across (blender/garage.py hangs them there).
export const ROOM = { on: { value: 0 } }, LAMPS = { tube: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) } };
export const LAMP = 'float lampAt(vec2 h, out vec2 c){ float k = clamp(floor(h.y / 7.4 + .5), -3., 2.), i = clamp(floor((h.y - k * 7.4) / 1.6 + 2.), 0., 3.); c.y = k * 7.4 + (i - 1.5) * 1.6; vec4 v = tube[int((k + 3.) * 4. + i + .5)]; bvec3 r = lessThan(h.xxx, vec3(-4.5, 0., 4.5)); c.x = r.x ? -6.4 : r.y ? -2.6 : r.z ? 2.6 : 6.4; return r.x ? v.x : r.y ? v.y : r.z ? v.z : v.w; }';
const INROOM = `${LAMP}
  float cov(float x, float h, float w){ return max(min(x + w, h) - max(x - w, -h), 0.) / (2. * w); }
  vec3 strips(vec3 p, vec3 q, float al){ if (q.y < .02) return vec3(0.); float t = (2.775 - p.y) / q.y; vec2 h = p.xz + q.xz * t, c; float l = lampAt(h, c), s = q.z < 0. ? -1. : 1., zb = floor(c.y / 7.4 + .5) * 7.4 - s * 3.5; vec2 d = h - c, w = min(fwidth(h) * .5 + t * al * 1.5 + .0012, 3.);
    if ((zb - p.z) * s > 0.) l *= smoothstep(2.56, 2.50, p.y + q.y * (zb - p.z) / q.z); return l * cov(d.y, .74, w.y) * (vec3(.94, 1., .985) * 24. * (cov(d.x - .026, .013, w.x) + cov(d.x + .026, .013, w.x)) + 1.6 * cov(d.x, .055, w.x)); }
  vec3 roomRay(vec3 p, vec3 q, out float open){ vec3 a = max((vec3(8., 2.95, 14.8) - p) / q, (vec3(-8., 0., -22.2) - p) / q); float t = min(a.x, min(a.y, a.z)); vec3 h = p + q * t; open = 1.; if (q.y < 0. && h.y < .01 && abs(p.x) < 1.2 && abs(p.z) < 2.7) { vec2 e = max(abs(h.xz) - vec2(.80, 2.0), 0.); open = mix(.10, 1., smoothstep(.0, 1.1, length(e))); } return h - vec3(0., .9, 0.); }
  `, ROOMENV = 'uniform float roomOn; uniform vec4 tube[24];\n' + THREE.ShaderChunk.envmap_physical_pars_fragment.replace('vec3 getIBLRadiance(', INROOM + 'vec3 getIBLRadiance(').replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', `reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );
    vec3 lampsSeen = vec3(0.); float most = 1e4, open = 1.; if (roomOn > .5) { vec3 p = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz; float sharpness = smoothstep(.34, .20, roughness); if (sharpness > 0.) lampsSeen = strips(p, reflectVec, roughness * roughness) * sharpness; most = mix(1e4, 1.4, sharpness); reflectVec = roomRay(p, reflectVec, open); }`).replace('return envMapColor.rgb * envMapIntensity;', 'return (min(envMapColor.rgb, vec3(most)) * open + lampsSeen) * envMapIntensity;');
if (!ROOMENV.includes('lampsSeen = strips') || !ROOMENV.includes('* open')) throw Error('three.js changed its environment lookup: the garage reflections no longer fit');
const room = s => { s.uniforms.roomOn = ROOM.on; s.uniforms.tube = LAMPS.tube; s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ROOMENV); };
// Paint finishes: [flake, colour-shift, reflection blur], then how the clear coat and base behave. 'gloss' is the default.
const FINISH = { gloss: [.05, 0, 0, { metalness: .3, roughness: .5, clearcoat: 1, clearcoatRoughness: .02 }], metallic: [.17, 0, 0, { metalness: .72, roughness: .34, clearcoat: 1, clearcoatRoughness: .02 }], matte: [0, 0, 4.5, { metalness: .25, roughness: .62, clearcoat: .22, clearcoatRoughness: .55 }], pearl: [.10, 1, 0, { metalness: .5, roughness: .34, clearcoat: 1, clearcoatRoughness: .02 }] };
// Street and tunnel lamps light the cars as they pass beneath: the four nearest, found by shade.js. xyz: where, w: how its light thins out; colour, w: how fast.
const lampSet = () => ({ P: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 9, 0, 1)) }, C: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } }), LIVELAMPS = lampSet();
const LAMPLIT = `{ vec3 wp = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz; IncidentLight lm; lm.visible = true; float was = material.roughness; material.roughness = max(was, .16);
  #ifdef USE_CLEARCOAT
  float cc = material.clearcoatRoughness; material.clearcoatRoughness = max(cc, .13);
  #endif
  for (int i = 0; i < 4; i++) if (lampC[i].r > 0.) { vec3 L = lampP[i].xyz - wp; lm.color = lampC[i].rgb * pow(1. + dot(L.xz, L.xz) / lampP[i].w, .5 - lampC[i].w); if (lm.color.r < .02) continue; lm.direction = normalize((viewMatrix * vec4(L, 0.)).xyz); RE_Direct(lm, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); }
  material.roughness = was;
  #ifdef USE_CLEARCOAT
  material.clearcoatRoughness = cc;
  #endif
}`;
export const carSun = { value: 1 }, carDisc = { value: 1 }; // cars darken together when the road runs into the shade of a cliff or a cloud; under a closed sky there is no disc of the sun to shine in the paint
// Every car reflection passes here: below the horizon a car mirrors grey road, not the sky picture's grass or sand, and the player's car swaps the blurred sky for the
// live cube, read at the mip level that matches the surface's roughness (rough surfaces keep the properly filtered sky).
const ROAD = 'vec3 rq = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix); if (roomOn < .5) { float dn = smoothstep(.06, -.10, rq.y) * .9; radiance = mix(radiance, vec3(dot(radiance, vec3(.24, .46, .10))) * vec3(.36, .36, .38), dn); }', liveGet = 'uniform samplerCube liveT; uniform float liveOn, liveFast;\nvec3 liveAt(vec3 q, float a){ return min(textureLod(liveT, q, log2(1. + a * a * LSZ + length(fwidth(q)) * LSZ * .4)).rgb, vec3(12.)); }'.replaceAll('LSZ', liveRT.width.toFixed(1)), liveMix = 'radiance = mix(radiance, liveAt(rq, material.roughness), liveOn * smoothstep(.5, .3, material.roughness));';
const liveU = (s, on = LIVE.on) => { s.uniforms.liveT = LIVE.t; s.uniforms.liveOn = on; s.uniforms.liveFast = LIVE.fast; };
// Close-up surface detail for the player's car, drawn from the part's own coordinates so it never blurs, and faded out before it could shimmer.
// kind: 1 brake disc, 2 lathe-turned metal, 3 tyre, 4 tyre lettering, 5 honeycomb mesh, 6 woven carbon
const DETAIL = `#include <normal_fragment_maps>
  { int k = int(vK + .5); float R = length(vO.yz), px = length(fwidth(vO)); vec3 ax = abs(faceN);
    if (k == 1 || k == 2) { vec3 G = normalize(vG); float f1 = smoothstep(.0022, .0008, px), f2 = smoothstep(.0007, .0002, px), s = (h1(floor(R * 900.)) - .5) * f1 + (h1(floor(R * 4200.)) - .5) * f2; normal = normalize(normal + cross(normal, G) * s * .16); roughnessFactor *= 1. + s * .5;
      vec3 V = normalize(vViewPosition), B = cross(cross(G, V), G); if (dot(B, normal) > .05) normal = normalize(mix(normal, normalize(B), .5)); fan = cross(normal, G) * .55; // grooves stretch every highlight across them
      if (k == 1 && R > .128 && R < .208) { float a = atan(vO.z, vO.y) / 6.2832, u = (R - .131) / .0152, ring = floor(u), n = 30.; vec2 c = vec2((fract(a * n + ring * .37) - .5) * 6.2832 / n * R, (fract(u) - .5) * .0152); float h = smoothstep(.0036 + px, .0036 - px, length(c)) * step(ring, 4.); h = mix(h, .14, max(liveFast, smoothstep(.006, .012, px))); diffuseColor.rgb *= 1. - h * .93; hole = 1. - h * .95; } }
    else if (k == 3) { float rib = sin(R * 2100.) * smoothstep(.0014, .0005, px) * step(R, .334), t = vn(vO * 26.) * .6 + vn(vO * 90.) * .4; normal = normalize(normal + cross(normal, normalize(vG)) * rib * .10); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.046, .044, .042), t * t * smoothstep(.325, .345, R) * .8 + t * .05); roughnessFactor = .78 - t * .14; }
    else if (k == 4) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03), liveFast * .8);
    else if (k == 5) { vec2 p = (ax.y > .6 ? vO.xz : ax.x > .6 ? vO.zy : vO.xy) / .0145, s = vec2(1., 1.732), a = mod(p, s) - s * .5, b = mod(p - s * .5, s) - s * .5; a = abs(dot(a, a) < dot(b, b) ? a : b); float e = .5 - max(a.x, dot(a, vec2(.5, .866))), w = smoothstep(.11 + px * 40., .07, e); w = mix(w, .3, smoothstep(.003, .009, px)); diffuseColor.rgb = mix(vec3(.002), vec3(.022), w); roughnessFactor = mix(.9, .5, w); hole = mix(.1, 1., w); }
    else if (k == 6) { vec2 p = (ax.y > .6 ? vO.xz : ax.x > .6 ? vO.zy : vO.xy) / .006, i = floor(p); float o = step(mod(i.x + i.y, 4.), 1.5), f = smoothstep(.006, .002, px); vec2 q = fract(p) - .5; diffuseColor.rgb = vec3(mix(.013, mix(.008, .020, o) * (1.15 - 1.2 * dot(q, q)), f)); roughnessFactor = .2; } }`;
const FAN = 'if (dot(fan, fan) > 0. && liveOn > 0.) { vec3 s = vec3(0.); for (int i = -1; i < 2; i += 2) s += liveAt(transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, normalize(geometryNormal + fan * float(i))), viewMatrix), .34); radiance = mix(radiance, s * .5, .62 * liveOn); }'; // turned metal gathers a fan of light, above and below
const FINE = 'varying float vK; varying vec3 vG; float hole = 1.; vec3 fan = vec3(0.);\nfloat h1(float x){ return fract(sin(x * 91.17) * 43758.5); }';
const NOISE = 'float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5); }\nfloat vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 o = vec2(0., 1.); return mix(mix(mix(h3(i), h3(i + o.yxx), f.x), mix(h3(i + o.xyx), h3(i + o.yyx), f.x), f.y), mix(mix(h3(i + o.xxy), h3(i + o.yxy), f.x), mix(h3(i + o.xyy), h3(i + o.yyy), f.x), f.y), f.z); }';
// Rain on the player's paint and glass: beads in two sizes, each a tiny lens. Every bead lands somewhere new, swells and runs off; far away they fade before they could shimmer.
export const carRain = { value: new THREE.Vector2() }; // how hard it rains, clock
const BEADS = `uniform vec2 carRain; uniform mat3 normalMatrix; varying vec3 vN;
vec3 beads(vec3 p, vec3 n){ // xyz = push on the normal (view space), length up to 1
  vec3 ax = abs(n), U = ax.x > .6 && ax.y <= .7 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), V = ax.y > .7 ? vec3(0., 0., 1.) : vec3(0., 1., 0.); vec2 q = vec2(dot(p, U), dot(p, V)); float px = max(length(dFdx(p)), length(dFdy(p))); vec2 o = vec2(0.); float wall = 1. - smoothstep(.35, .8, ax.y);
  for (int i = 0; i < 3; i++) { float f = i == 0 ? 34. : i == 1 ? 78. : 140., see = smoothstep(.55, .2, px * f); if (see <= 0.) continue; vec2 g = q * f + float(i) * 7.3; g.y *= 1. - .3 * wall; g = mat2(.857, .515, -.515, .857) * g; g.y += h3(vec3(floor(g.x), float(i), 2.)) * 9.; vec2 c = floor(g); float h = h3(vec3(c, float(i))), t = carRain.y * (.10 + .16 * h) + h * 31., k = floor(t), a = fract(t), r1 = h3(vec3(c, k + 3.)), r2 = h3(vec3(c, k + 9.)), r3 = h3(vec3(c, k + 17.));
    if (r3 > (i == 0 ? .5 : .72)) continue; float r = (.15 + .27 * r1 * r1) * smoothstep(0., .06, a) * smoothstep(1., .8, a); vec2 d = fract(g) - .5 - (vec2(r1, r2) - .5) * .4; d += (vec2(h3(vec3(c, 5.)), h) - .5) * .06 * sin(atan(d.y, d.x) * 2. + h * 6.); float l = length(d) / max(r, .001); if (l < 1.) o = d * mat2(.857, .515, -.515, .857) / max(r, .001) * see * smoothstep(1., .82, l); }
  return normalMatrix * (U * o.x + V * o.y); }`;
const pbr = (m, own, live, fine, lamps, on) => { m.vertexColors = true; m.customProgramCacheKey = () => 'rm' + own + !!live + !!fine + !!lamps; m.onBeforeCompile = s => { room(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rm; varying vec3 vRm, vO;' + (live ? ' varying vec3 vN;' : '') + (fine ? ' varying float vK; varying vec3 vG;' : '') + '').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm.xyz; vO = position;' + (live ? ' vN = normal;' : '') + (fine ? ' vK = rm.w; vG = normalMatrix * vec3(0., -position.z, position.y);' : ''));
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRm, vO; uniform float carSun, carDisc;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= carSun; reflectedLight.directSpecular *= carSun * carDisc;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect *= carSun * carDisc;\n#endif\n' + (lamps ? LAMPLIT : '')).replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= mix(vRm.z * vRm.z, vRm.z, metalnessFactor);' + (fine ? ' reflectedLight.indirectSpecular *= hole; reflectedLight.directSpecular *= hole;' : '') + '\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= vRm.z;\n#endif');
  if (!own && !live) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float nv = saturate(dot(normal, normalize(vViewPosition))); diffuseColor.rgb *= mix(.35, 1., nv * nv); }'); // lacquer deepens towards the edges
  if (live) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec3 q = fract(sin(floor(vO * 700.) * mat3(127.1, 311.7, 74.7, 269.5, 183.3, 246.1, 113.5, 271.9, 124.6)) * 43758.5); // metal flake: every speck tilts its own way, fading before it could shimmer
      float D = length(vViewPosition), nv = saturate(dot(normal, normalize(vViewPosition))); normal = normalize(normal + (q - .5) * fin.x * smoothstep(7., 1.5, D)); diffuseColor.rgb *= diffuseColor.rgb * .55 + .45; diffuseColor.rgb *= mix(.3, 1.05, nv * nv); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.gbr * 1.15 + .03, fin.y * pow(1. - nv, 1.6) * .75);
      float low = smoothstep(.75, .1, vO.y), tailD = smoothstep(1.7, 2.25, vO.z) * smoothstep(1.05, .35, vO.y), thrown = smoothstep(.62, .12, vO.y) * (smoothstep(.95, .35, abs(vO.z - 2.)) + smoothstep(.95, .3, abs(vO.z + .75))), grime = wear.y * (low * .45 + tailD * .8 + thrown * .7) + wear.x * .35 * low; vec3 e = vO * vec3(11., 19., 3.2); float n1 = vn(e), n2 = vn(e * vec3(4., 9., 3.) + 7.), ends = .45 + .55 * smoothstep(.9, 2.1, abs(vO.z)) + .3 * smoothstep(.8, .95, abs(vO.x));
      worn = smoothstep(1. - wear.x * .52 * ends, 1.05 - wear.x * .42 * ends, n1 * .55 + n2 * .5) * step(.001, wear.x); float bare = worn * smoothstep(.45, .7, n2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035), worn * .7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26), bare * .6); float mud = clamp(grime * (.25 + n1 * 1.1 + .5 * smoothstep(.62, .75, vn(vO * vec3(150., 120., 60.)))), 0., .85); diffuseColor.rgb = mix(diffuseColor.rgb, soil, mud); worn = max(worn, mud);
      if (carRain.x > 0.) { bead = beads(vO, normalize(vN)) * carRain.x; float b = dot(bead, bead); diffuseColor.rgb *= (1. - .18 * carRain.x) * (1. - .45 * b); } }`).replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize(clearcoatNormal + bead * 1.15);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoatF0 = vec3(.065); material.clearcoat *= 1. - worn * .9; material.roughness = mix(material.roughness, .7, worn);');
  if (live) { liveU(s, on); s.uniforms.fin = live.fin; s.uniforms.wear = live.wear; s.uniforms.soil = live.soil; s.uniforms.carRain = carRain; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet + '\nuniform vec3 fin; uniform vec2 wear; uniform vec3 soil; float worn = 0.; vec3 bead = vec3(0.);\n' + NOISE + BEADS).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n{ vec3 q = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix); clearcoatRadiance = mix(clearcoatRadiance, min(textureCube(liveT, q, fin.z).rgb, vec3(12.)), liveOn); }'); }
  s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + ROAD + (fine ? liveMix + FAN : ''));
  if (fine) { liveU(s, on); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet + '\n' + FINE + '\n' + NOISE).replace('#include <normal_fragment_maps>', DETAIL.replace('faceN', 'normalize(cross(dFdx(vO), dFdy(vO)))')); }
  if (lamps) { s.uniforms.lampP = lamps.P; s.uniforms.lampC = lamps.C; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 lampP[4], lampC[4];'); }
  s.uniforms.carSun = carSun; s.uniforms.carDisc = carDisc; if (own) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;');
}; return m; };
const clear = (m, live, f90 = 1) => { m.onBeforeCompile = s => { room(s); s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.specularF90 = ${f90.toFixed(2)};`).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + ROAD + (live ? liveMix : '')); if (live) { liveU(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet); } if (live === 2) { s.uniforms.carRain = carRain; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vN = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;\n' + NOISE + BEADS).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (carRain.x > 0.) { vec3 b = beads(vO, normalize(vN)) * carRain.x; normal = normalize(normal + b); diffuseColor.a = min(1., diffuseColor.a + dot(b, b) * .12); }'); } s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight /= diffuseColor.a;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'clear' + +live + f90; return m; }; // however see-through the glass, its reflections stay whole
clear(M.glass); const glassLive = clear(std(0x05070a, .02, 0, { transparent: true, opacity: .58 }), 2);
const trimMat = pbr(std(0xffffff), true), trimLive = pbr(std(0xffffff), true, false, true, LIVELAMPS), lensLive = clear(std(0x020203, .03, 0, { transparent: true, opacity: .12, depthWrite: false }), true), lensMat = clear(std(0x020203, .03, 0, { transparent: true, opacity: .12, depthWrite: false }));
const OWN = ['paint', 'glass', 'lens', 'tlens', 'tail', 'drl', 'caliper', 'spokes'], KIND = { disc: 1, rim: 2, face: 2, hub: 2, rubber: 3, mark: 4, grille: 5, carbon: 6 };
function tint(g, c, rough, metal, kind = 0) { // colour a geometry for the shared material, keeping any baked occlusion
  g = g.index ? g.toNonIndexed() : g.clone(); const n = g.attributes.position.count, ao = g.attributes.color, col = new Float32Array(n * 3), rm = new Float32Array(n * 4), o = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { const a = ao ? ao.getX(i) : 1; col.set([c.r * a, c.g * a, c.b * a], i * 3); rm.set([rough, metal, a, kind], i * 4); }
  o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setAttribute('rm', new THREE.BufferAttribute(rm, 4)); return o;
}
const flat = (g, hex, rough = .5, metal = 0) => tint(g, new THREE.Color(hex), rough, metal), one = new THREE.Color(1, 1, 1), DIM = new THREE.Color(.13, .13, .13);
function split(node, wheel, big) { // -> { paint, glass, ..., trim }
  const by = {}; let plate; node.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m.name === 'plate') { o.geometry.computeBoundingBox(); plate = o.geometry.boundingBox; } const k = OWN.includes(m.name) && (wheel || m.name !== 'caliper') ? m.name : m.name === 'tdim' ? 'tail' : m.name === 'face' || big && m.name === 'rim' ? 'spokes' : 'trim'; if (m.name === 'amber') (by.amber ||= []).push(tint(o.geometry, one, .4, 0)); (by[k] ||= []).push(k === 'trim' || k === 'caliper' || k === 'spokes' ? tint(o.geometry, m.color, m.roughness, m.metalness, KIND[m.name]) : tint(o.geometry, m.name === 'tdim' ? DIM : one, .4, .4)); });
  const out = Object.fromEntries(Object.entries(by).map(([k, l]) => [k, mergeVertices(mergeGeometries(l))])); Object.defineProperty(out, 'plate', { value: plate }); return out;
}
// Above about 30 mph the spokes smear into a see-through disc, as they do on film.
const blurMat = std(0x8a8a8a, .5, .85, { transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide });
// Cars that stay on this Mac: models/private is never committed, and the game is complete without it.
const MINE = await fetch(new URL('../models/private/cars.json', import.meta.url)).then(r => r.json()).catch(() => []); CARS.push(...MINE);
const plateMat = Object.fromEntries([...MINE.map(c => [c.id, c.plate]), ['halcyon', 'HLC 010'], ['solenne', 'SOL 8GT'], ['ibex', 'IBX 006'], ['corvid', 'CRV 04R'], ['aurelian', 'ARL 001']].map(([k, txt]) => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e8e6dc'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#c8501e'; x.fillRect(0, 0, 44, 128); x.fillStyle = '#16181c'; x.font = '800 104px "DIN Condensed", "Avenir Next Condensed", Helvetica'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 278, 70, 430); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [k, std(0xffffff, .5, 0, { map: t })]; }));
const TIPS = { halcyon: [-.17, -.06, .06, .17], solenne: [-.56, -.45, .45, .56], ibex: [-.09, .09], corvid: [.50, .60], aurelian: [-.07, .07], ...Object.fromEntries(MINE.map(c => [c.id, c.tips])) };
const loader = new GLTFLoader(), SPORT = ['halcyon', 'solenne', 'ibex', 'corvid', 'aurelian'], STREET = ['sedan', 'hatch', 'van', 'bus', 'truck'], files = [...SPORT, ...STREET.map(k => k + '_lo')], SH = {};
const BIG = { bus_lo: [[-2.75, 2.75], [1.142, 1.142]], truck_lo: [[-3.32, 3.2], [1.11, 1]] }; // their wheels are modelled into the body (blender/cars.py), so the files carry no axles
await Promise.all([...files, ...MINE.map(c => c.id)].map(async f => {
  const { scene } = await loader.loadAsync(new URL(`../models/${files.includes(f) ? f : 'private/' + f}.glb`, import.meta.url).href), n = k => scene.getObjectByName(k), body = n('body'), u = body.userData, parts = split(body, false, BIG[f]); parts.paint.computeBoundingBox(); const b = parts.paint.boundingBox;
  SH[f] = { parts, wheel: n('wheelF') && [split(n('wheelF'), true), split(n('wheelR'), true)], axles: BIG[f]?.[0] || u.axles, tw: BIG[f]?.[1] || u.tw, eye: u.eye, W: u.W, tipY: u.tipz, L: b.max.z - b.min.z, tail: b.max.z }; if (!(SH[f].axles?.length === 2 && SH[f].tw?.length === 2)) throw Error(f + ' has no wheel positions: it would be solid but never drawn');
}));
const CAB = await loader.loadAsync(new URL('../models/cockpit.glb', import.meta.url).href).then(({ scene }) => { const all = n => { return split(scene.getObjectByName(n)).trim; }; return { trim: all('body'), wheel: all('wheelF') }; });
// Traffic is one body with its wheels on. The spokes stay apart, so that at speed a blur can take their place, and so do the lamps that blink: [left, right].
const HUBS = { truck_lo: [[-3.32, 1.11], [-1.95, 1], [2.05, 1], [3.2, 1]], bus_lo: [[-2.75, 1.142], [2.75, 1.142]] };
for (const k of STREET.map(k => k + '_lo')) {
  const S = SH[k], P = S.parts, big = HUBS[k], at = big || S.axles.map((z, i) => [z, S.tw[i]]), wide = big ? 1.15 : 1, sc = big ? 1.42 : 1, only = (g, ok) => { const p = g.attributes.position, ix = []; for (let i = 0; i < g.index.count; i += 3) { const v = [0, 1, 2].map(q => g.index.getX(i + q)); if (ok(...['getX', 'getY', 'getZ'].map(f => (p[f](v[0]) + p[f](v[1]) + p[f](v[2])) / 3))) ix.push(...v); } const o = g.clone(); o.setIndex(ix); return o; };
  const put = pick => mergeGeometries(at.flatMap(([z, x], i) => [-1, 1].map(s => pick(i).clone().scale(wide, sc, sc).rotateY(s < 0 ? Math.PI : 0).translate(s * x, RAD * sc, z))));
  if (big) { const one = sweep(only(P.spokes.clone().translate(-at[0][1], -RAD * sc, -at[0][0]).scale(1 / wide, 1 / sc, 1 / sc), (x, y, z) => Math.abs(x) < .3 && Math.hypot(y, z) < .36)); S.blur = put(() => one); }
  else { P.trim = mergeGeometries([P.trim, put(i => S.wheel[i].trim)]); P.spokes = put(i => S.wheel[i].spokes); S.blur = put(i => sweep(S.wheel[i].spokes)); }
  const A = P.amber, low = x => Math.abs(x) > (k === 'truck_lo' ? 1.1 : .3); delete P.amber; delete P.lens; delete P.tlens;
  S.blink = [-1, 1].map(s => { const L = [only(A, (x, y) => x * s > 0 && y < 1.6 && low(x)).toNonIndexed()]; for (const n of Object.keys(L[0].attributes)) if (n !== 'position') L[0].deleteAttribute(n); if (k === 'truck_lo') for (const z of [-4.335, 4.315]) { const b = new THREE.BoxGeometry(.13, .1, .02).translate(s * 1.08, z < 0 ? .6 : .86, z).toNonIndexed(); b.deleteAttribute('uv'); b.deleteAttribute('normal'); L.push(b); } return mergeGeometries(L); });
}
for (const k in SH) delete SH[k].parts.amber;
// Drop triangles nobody can see: no surface may move further than `err` metres, and shading, colour and material count as movement too.
// The work takes two seconds, so its result lives in models/slim.bin: [corners before, corners after, corners...] per part. If a model changes, start with ?slim to write it afresh.
const slimmable = files.flatMap(f => { const { paint, glass, ...rest } = SH[f].parts, mine = SPORT.includes(f); return [...(mine ? [] : [[paint, .004, 60], [glass, .004, 60]]), ...[...Object.values(rest), ...(SH[f].wheel || []).flatMap(q => Object.values(q))].map(g => [g, mine ? .001 : .004, 4])].filter(q => q[0]?.index); }); // glossy paint shows every ripple: the player's stays whole, the rest may barely bend
await MO.ready;
const slim = (g, err, nw) => {
  const A = g.attributes, n = A.position.count, v = new Float32Array(n * 10), w = err * 4, N = err * nw; for (let i = 0; i < n; i++) { let o = i * 10; for (const a of [A.normal, A.color, A.rm]) for (let k = 0; k < (a === A.rm ? 4 : 3); k++) v[o++] = a.getComponent(i, k); }
  return MO.simplifyWithAttributes(new Uint32Array(g.index.array), new Float32Array(A.position.array), 3, v, 10, [N, N, N, w, w, w, w, w, w, err * 50], null, 0, err, ['ErrorAbsolute'])[0];
};
if (/slim/.test(location.search)) window.SLIM = slimmable.flatMap(([g, ...how]) => { const q = slim(g, ...how); return [g.index.count, q.length, ...q]; });
else {
  const a = new Uint32Array(await (await fetch(new URL('../models/slim.bin', import.meta.url))).arrayBuffer()); let p = 0;
  for (const [g] of slimmable) { const was = a[p++], n = a[p++], ix = a.subarray(p, p += n); if (was !== g.index.count) { console.error('models/slim.bin is out of date: cars drawn in full'); break; } g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); }
}
// Fire from the exhaust: a string of soft glowing puffs out of the mouth of each pipe, so it has body from every side, even from straight behind. How deep its object is scaled is how hard it burns.
// Nitro burns blue with a white-hot core and shock diamonds; a backfire is a lick of orange.
const fire = (core, body, end, dia) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { carRain, core: { value: new THREE.Vector3(...core) }, bodyC: { value: new THREE.Vector3(...body) }, end: { value: new THREE.Vector3(...end) }, dia: { value: dia } },
  vertexShader: `uniform vec2 carRain; uniform vec3 core, bodyC, end; uniform float dia; attribute vec4 gas; varying vec2 q; varying vec3 c; // gas: how far down the flame, size, brightness, a number of its own
    void main(){ float t = gas.x, s = gas.w * 6.28, T = carRain.y; vec3 p = position; p.z += t; p.xy += t * t * .045 * vec2(sin(T * 71. + t * 9. + p.x * 40.), cos(T * 57. + t * 8. + p.x * 25.));
      vec4 v = modelViewMatrix * vec4(p, 1.); vec3 ax = (modelViewMatrix * vec4(0., 0., 1., 0.)).xyz; float r = gas.y * mix(1., 1.3, smoothstep(0., .2, t)) * (1. - .55 * t), L = length(ax.xy); vec2 u = ax.xy / max(L, 1e-4); v.xy += vec2(u.y, -u.x) * uv.x * r + u * uv.y * max(r, gas.y < .05 ? L * .13 : 0.); float along = normalize(ax).z; /* drawn out along the flame, so the puffs run into one another */
      c = (core * exp(-t * 8.) + bodyC * pow(1. - t, 1.2) + end * t * (1. - t)) * (1. + dia * pow(.5 + .5 * cos(t * 28. - .9), 5.) * exp(-t * 2.5)) * gas.z * (.78 + .22 * sin(T * 97. + t * 31. + s)) * mix(1., .3, along * along); q = uv; gl_Position = projectionMatrix * v; }`,
  fragmentShader: 'varying vec2 q; varying vec3 c; void main(){ float a = max(0., 1. - dot(q, q)); gl_FragColor = vec4(c * a * a, 1.); }' });
const nitroM = fire([3.2, 4.6, 7.5], [.16, .6, 3.6], [1.1, .35, 2.2], 1.6), popM = fire([6, 3.4, 1.2], [3.6, 1.1, .15], [.9, .16, .03], 0);
function flames(S, tips) { // one string of puffs per pipe, starting just inside its mouth, wherever the model has that
  const P = [], Q = [], U = [], ix = []; for (const tip of tips) { const [x, y] = [].concat(tip, S.tipY); let z = 0; for (const g of Object.values(S.parts)) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > z && Math.hypot(p.getX(i) - x, p.getY(i) - y) < .075) z = p.getZ(i); }
    for (let i = 0; i < 19; i++) for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(x, y, z - .02 - S.tail); U.push(u, v); Q.push(...(i < 17 ? [(i / 16) ** 1.2, .04, 1] : [i === 17 ? .02 : .3, i === 17 ? .12 : .17, i === 17 ? .07 : .022]), Math.abs(x * 7 + i * .37) % 1); if (u === 1 && v === 1) { const a = P.length / 3 - 3; ix.push(a, a + 1, a + 2, a, a + 2, a + 3); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('gas', new THREE.Float32BufferAttribute(Q, 4)); g.setIndex(ix); return g;
}
const glow = m => { m.vertexColors = true; m.onBeforeCompile = s => { room(s); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float c = saturate(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance *= vColor.r * (.25 + 1.9 * c * c * c); totalEmissiveRadiance.gb += totalEmissiveRadiance.r * .10 * c * c * c * vColor.r; }'); }; m.customProgramCacheKey = () => 'glow'; return m; }; // light guides: a hot core falling to deep red at the edges, and housings that glow faintly
const tailBase = std(0x5a0505, .3, 0, { emissive: 0xff0410, emissiveIntensity: .5 }), tlensMat = clear(std(0x1c0000, .04, 0, { transparent: true, opacity: .46, depthWrite: false }), false, .22);
const shell = type => SH[type] || SH[type + '_lo'], blinkM = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 3.2, .16), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
// Every part of a car carries four levels of detail in one list of triangles: as built, then with surfaces moved by up to 3 mm (shading still counts), 12 mm and 5 cm. Shadows and reflections never need the first.
const levels = g => g.userData.lv ||= (() => {
  const P = new Float32Array(g.attributes.position.array), all = [new Uint32Array(g.index.array), slim(g, .003, 40)], lv = []; for (const err of [.012, .05]) all.push(MO.simplify(all.at(-1), P, 3, 0, err, ['ErrorAbsolute', 'Prune', 'Permissive'])[0]);
  const ix = new Uint32Array(all.reduce((n, q) => n + q.length, 0)); let at = 0; for (const q of all) { ix.set(q, at); lv.push([at, q.length]); at += q.length; } g.setIndex(new THREE.BufferAttribute(ix, 1)); g.setDrawRange(...lv[0]); return lv;
})();
function detail(o, car) { const lv = levels(o.geometry), use = k => o.geometry.setDrawRange(...lv[k]); o.onAfterRender = o.onAfterShadow = () => use(0);
  o.onBeforeRender = (r, s, cam) => use(cam.fov === 90 ? 3 /* a reflection */ : car.level); o.onBeforeShadow = () => use(Math.max(2, car.level)); }
export const SHELL_LEN = t => shell(t).L;
// Parked cars, for streets full of them: one simple body per kind, its colours painted on the corners so that a tint only shows on the bodywork.
let lot; export const parked = () => lot ||= ['sedan', 'hatch', 'van'].map(k => { const tone = { paint: [1, 1, 1], glass: [.012, .014, .017], spokes: [.2, .2, .21], tail: [.2, .008, .008], head: [.5, .5, .5] };
  return mergeGeometries(Object.entries(SH[k + '_lo'].parts).filter(([, g]) => g.index).map(([n, g]) => { const [a, c] = levels(g)[3], o = new THREE.BufferGeometry(), N = g.attributes.position.count, col = new Float32Array(N * 3); for (let i = 0; i < N; i++) col.set(tone[n] || [.03, .03, .032], i * 3); o.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.attributes.position.array), 3)); o.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.attributes.normal.array), 3)); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setIndex([...g.index.array.subarray(a, a + c)]); return o.toNonIndexed(); })); });
// Rivals are built like the player's own car, from the same model. The live reflections are taken around the player, so only cars close by share them.
export function makeCar(type, color, other, finish = 'gloss') {
  const F = FINISH[finish] || FINISH.gloss, sport = !!TIPS[type], on = other ? { near: 0, get value() { return LIVE.on.value * this.near; } } : LIVE.on, live = sport && { fin: { value: new THREE.Vector3(...F) }, wear: { value: new THREE.Vector2() }, soil: { value: new THREE.Color(.17, .13, .09) } };
  const lamps = other ? lampSet() : LIVELAMPS, T = !sport ? trimMat : other ? pbr(std(0xffffff), true, false, true, lamps, on) : trimLive, S = shell(type), g = new THREE.Group(), body = new THREE.Group(), wheels = []; g.add(body); g.rotation.order = 'YXZ';
  const paint = pbr(live ? new THREE.MeshPhysicalMaterial({ color, ...F[3] }) : std(color, finish === 'matte' ? .62 : .09, finish === 'metallic' ? .6 : .35), false, live, false, lamps, on), tail = glow(tailBase.clone());
  const mats = { ...M, spokes: T, drl: M.lamp, lens: live ? lensLive : lensMat, tlens: tlensMat, trim: T, ...(live && { glass: glassLive }), paint, tail };
  T.shadowSide = paint.shadowSide = mats.glass.shadowSide = THREE.DoubleSide; /* the shell is open underneath: one-sided, the sun shone through it */
  for (const k in S.parts) { const m = new THREE.Mesh(S.parts[k], mats[k]); m.castShadow = k === 'paint' || k === 'trim' || k === 'glass'; m.receiveShadow = k === 'paint' || k === 'trim'; body.add(m); }
  if (sport) S.axles.forEach((z, i) => { for (const s of [-1, 1]) { const hub = new THREE.Group(), spin = new THREE.Group(), flip = o => { o.rotation.y = s < 0 ? Math.PI : 0; return o; }; hub.position.set(s * S.tw[i], RAD, z); const me = flip(new THREE.Mesh(S.wheel[i].trim, T)); me.castShadow = true; spin.add(me); const spokes = flip(new THREE.Mesh(S.wheel[i].spokes, T)), blur = flip(new THREE.Mesh(S.wheel[i].swept ||= sweep(S.wheel[i].spokes), blurMat)); blur.visible = false; spin.add(spokes, blur); hub.add(spin); hub.add(flip(new THREE.Mesh(S.wheel[i].caliper, T))); g.add(hub); wheels.push({ hub, spin, spokes, blur, front: !i }); } });
  const turn = !sport && [body.children.find(o => o.geometry === S.parts.spokes), new THREE.Mesh(S.blur, blurMat)], blink = !sport && S.blink.map(q => new THREE.Mesh(q, blinkM)); if (turn) { body.add(turn[1], ...blink); turn[1].visible = blink[0].visible = blink[1].visible = false; }
  if (sport) { const b = S.parts.plate, p = new THREE.Mesh(S.plateG ||= new THREE.PlaneGeometry(b.max.x - b.min.x - .012, b.max.y - b.min.y - .012).translate(0, (b.min.y + b.max.y) / 2, b.max.z + .003), plateMat[type]); body.add(p); }
  const flame = new THREE.Mesh(S.flame ||= flames(S, TIPS[type] || []), nitroM); flame.position.z = S.tail; flame.frustumCulled = flame.visible = false; body.add(flame); flame.burn = (nitro, pop) => { flame.visible = nitro > .05 || pop > .05; flame.material = nitro > .05 ? nitroM : popM; flame.scale.z = nitro > .05 ? nitro * (.62 + Math.random() * .22) : pop * (.2 + Math.random() * .2); };
  const car = { level: 0 }, small = [...wheels.flatMap(w => w.hub.children.slice(1)), ...body.children.filter(o => o.geometry === S.parts.lens || o.geometry === S.parts.tlens)], discs = turn ? [turn[1]] : wheels.map(w => w.blur), trims = []; g.traverse(o => { if (o.material === T && sport && other) trims.push(o); }); g.traverse(o => { if (o.isMesh && o.geometry.attributes.rm && o.geometry.index?.count > 90) detail(o, car); });
  const blob = patch(); g.add(blob); g.traverse(o => { if (o.isMesh && !o.material.transparent) o.renderOrder = o === blob ? 1 : 2; });
  const lod = far => { car.level = far < 4 ? 0 : far < 26 ? 1 : far < 60 ? 2 : 3; for (const o of small) o.visible = far < 60; if (far > 45) for (const o of discs) o.visible = false; /* place() turns them back on */ for (const o of trims) if (o.material === T || o.material === trimMat) o.material = far < 22 ? T : trimMat; if (other) on.near = clamp(2 - far / 35, 0, 1); }; // far: metres away, less through a long lens
  return { g, body, flame, wheels, turn, blink, blob, lod, mats, paint, lamps, shell: S, L: S.L, W: S.W, damage(x) { if (live) live.wear.value.x = clamp(x, 0, 1); }, dirt(x, soil) { if (live) { live.wear.value.y = clamp(x, 0, 1); if (soil) live.soil.value.setHex(soil); } }, // both 0 = showroom
     dispose() { paint.dispose(); tail.dispose(); if (sport && other) T.dispose(); blob.dispose(); } };
}
// Driver's-eye interior: dash, live gauges, wheel, pillars, mirror.
export function makeCockpit(rt) {
  const g = new THREE.Group(), cv = document.createElement('canvas'); cv.width = 512; cv.height = 192;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const add = (q, m, p) => { const o = new THREE.Mesh(q, m); (p || g).add(o); return o; };
  add(CAB.trim, trimMat);
  const gauge = add(new THREE.PlaneGeometry(.47, .176).rotateX(-.2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); gauge.position.set(0, -.212, -.65);
  const col = new THREE.Group(); col.position.set(0, -.385, -.45); col.rotation.x = -.35; g.add(col); const wheel = new THREE.Group(); col.add(wheel);
  add(CAB.wheel, trimMat, wheel);
  const mirror = add(new THREE.PlaneGeometry(.36, .1), new THREE.MeshBasicMaterial({ map: rt.texture })); mirror.position.set(.34, .165, -.62); mirror.rotation.y = -.3; mirror.scale.x = -1; mirror.material.side = THREE.DoubleSide;
  const x = cv.getContext('2d');
  const dial = (cx, val, max, stepN, red, label) => { x.lineWidth = 3; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i <= stepN; i++) { const a = 2.3 + i / stepN * 4.9; x.strokeStyle = x.fillStyle = i / stepN >= red ? '#ff4a30' : '#e8e4d6'; x.beginPath(); x.moveTo(cx + Math.cos(a) * 84, 96 + Math.sin(a) * 84); x.lineTo(cx + Math.cos(a) * 72, 96 + Math.sin(a) * 72); x.stroke(); x.font = '600 17px Helvetica'; x.fillText(Math.round(i * max / stepN), cx + Math.cos(a) * 56, 96 + Math.sin(a) * 56); } x.fillStyle = '#9a9688'; x.font = '12px Helvetica'; x.fillText(label, cx, 128); const a = 2.3 + clamp(val / max, 0, 1.02) * 4.9; x.strokeStyle = '#ff6a1f'; x.lineWidth = 5; x.beginPath(); x.moveTo(cx - Math.cos(a) * 14, 96 - Math.sin(a) * 14); x.lineTo(cx + Math.cos(a) * 74, 96 + Math.sin(a) * 74); x.stroke(); x.fillStyle = '#222'; x.beginPath(); x.arc(cx, 96, 9, 0, 7); x.fill(); };
  return { g, wheel, update(c) { x.fillStyle = '#08090a'; x.fillRect(0, 0, 512, 192); dial(120, c.rpm * 8, 8, 8, .9, 'RPM x1000'); dial(392, Math.abs(c.v) * 2.237, 220, 11, 2, 'MPH'); x.fillStyle = '#ffb347'; x.font = '700 34px Helvetica'; x.fillText(c.v < -.3 ? 'R' : c.gear, 256, 96); tex.needsUpdate = true; } };
}
