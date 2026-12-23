// Cars: loads the original models built in Blender and turns them into cheap-to-draw game objects. Forward is -Z.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp } from './sim.js';

const RAD = .345;
const std = (color, roughness = .5, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const M = {
  glass: std(0x04060a, .02, .3, { envMapIntensity: 1.5, transparent: true, opacity: .82 }), dark: std(0x0b0b0d, .75), tyre: std(0x101011, .9), rim: std(0xb9bec6, .25, .9), chrome: std(0xdadde2, .12, 1),
  lamp: std(0xffffff, .15, 0, { emissive: 0xfff1d0, emissiveIntensity: .9 }), amber: std(0xff8a10, .4, 0, { emissive: 0xff7a00, emissiveIntensity: .5 }), white: std(0xe9ebee, .35),
};
export const carMats = M;
function geo(list) { return mergeGeometries(list.map(g => { const h = g.index ? g.toNonIndexed() : g; h.deleteAttribute('uv'); return h; })); }
function box(w, h, d, x, y, z, rx = 0) { return new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z); }
const both = f => [f(-1), f(1)];

// Contact shadow: dark beneath the sills, black where each tyre meets the road. Drawn once per car shape, in metres.
const OPEN = { formula: { stiff: .3, tread: [.14, .19], blur: [.115, .165], flame0: [.565, 2.33], steer: [0, .565, -.47], feet: [[.5, .72, 1.42, .2, .8, .3], [-1.7, .16, .85, .1, .45, .3], [-2.36, .93, .24, .08, .62, .16], [2.45, .5, .2, .1, .3, .4]] } }; // what an open-wheel car needs besides its model. stiff: share of a road car's lean. feet: what darkens the road: [z, half width, half length, corner, how dark, soft edge]
const BLOB = [1.75, 1.3]; // plane size over the car's width and length
function contact(S) {
  const w = 96, h = 192, X = S.W * BLOB[0], Z = S.L * BLOB[1], a = new Uint8Array(w * h * 4), edge = (x, z, hx, hz, r) => { const qx = Math.abs(x) - hx + r, qz = Math.abs(z) - hz + r; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r; }, fade = (d, out, inn) => { const q = clamp((out - d) / (out + inn), 0, 1); return q * q * (3 - 2 * q); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = ((i + .5) / w - .5) * X, z = (.5 - (j + .5) / h) * Z; let l = 1; for (const [at, hx, hz, r, k, out] of S.feet || [[0, S.W / 2 - .04, S.L / 2 - .08, .3, .86, .42]]) l *= 1 - k * fade(edge(x, z - at, hx, hz, r), out, .22); S.axles.forEach((q, k) => { l *= 1 - .93 * fade(edge(Math.abs(x) - S.tw[k], z - q, S.tread?.[k] || .12, .15, .05), .13, .04); }); a[(j * w + i) * 4 + 3] = 255 * (1 - l); }
  const t = new THREE.DataTexture(a, w, h); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}

// Bodies come from blender/cars.py. Paint, glass and lights keep their own material; the rest is one mesh whose vertices carry
// colour plus rm = (roughness, metalness, ambient occlusion), so rubber, chrome and leather share a single draw call.
// Live reflections for the player's car: a small cube map around it, refreshed one face per frame and used by the clear coat.
const liveRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), liveCam = new THREE.CubeCamera(1.2, 2600, liveRT), LIVE = { t: { value: liveRT.texture }, on: { value: 0 }, fast: { value: 0 } }, ORDER = [0, 1, 2, 0, 1, 4, 0, 1, 5]; let face = 0;
export function reflect(R, scene, car) {
  const was = [R.getRenderTarget(), R.shadowMap.autoUpdate, car.g.visible], tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; if (!LIVE.on.value) { liveCam.coordinateSystem = R.coordinateSystem; liveCam.updateCoordinateSystem(); }
  liveCam.position.copy(car.g.position); liveCam.position.y += .9; liveCam.updateMatrixWorld(true); car.g.visible = false; R.shadowMap.autoUpdate = false;
  for (const f of LIVE.on.value ? [ORDER[face++ % 9]] : [0, 1, 2, 3, 4, 5]) { liveRT.texture.generateMipmaps = true; R.setRenderTarget(liveRT, f); R.clear(); R.render(scene, liveCam.children[f]); }
  LIVE.on.value = 1; LIVE.fast.value = +(car.wheels[0]?.blur.visible ?? 0); [R.shadowMap.autoUpdate, car.g.visible] = was.slice(1); R.setRenderTarget(was[0]); R.toneMapping = tm;
}
export const resetReflect = () => { LIVE.on.value = 0; };
// Paint finishes: [flake, colour-shift, reflection blur], then how the clear coat and base behave. 'gloss' is the default.
const FINISH = { gloss: [.05, 0, 0, { metalness: .3, roughness: .5, clearcoat: 1, clearcoatRoughness: .02 }], metallic: [.17, 0, 0, { metalness: .72, roughness: .34, clearcoat: 1, clearcoatRoughness: .02 }], matte: [0, 0, 4.5, { metalness: .25, roughness: .62, clearcoat: .22, clearcoatRoughness: .55 }], pearl: [.10, 1, 0, { metalness: .5, roughness: .34, clearcoat: 1, clearcoatRoughness: .02 }] };
export const carSun = { value: 1 }; // cars darken together when the road runs into the shade of a cliff or a cloud
// Every car reflection passes here: below the horizon a car mirrors grey road, not the sky picture's grass or sand, and the player's car swaps the blurred sky for the
// live cube, read at the mip level that matches the surface's roughness (rough surfaces keep the properly filtered sky).
const ROAD = 'vec3 rq = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix); { float dn = smoothstep(.06, -.10, rq.y) * .9; radiance = mix(radiance, vec3(dot(radiance, vec3(.24, .46, .10))) * vec3(.36, .36, .38), dn); }', liveGet = 'uniform samplerCube liveT; uniform float liveOn, liveFast;\nvec3 liveAt(vec3 q, float a){ return min(textureLod(liveT, q, log2(1. + a * a * LSZ + length(fwidth(q)) * LSZ * .4)).rgb, vec3(12.)); }'.replaceAll('LSZ', liveRT.width.toFixed(1)), liveMix = 'radiance = mix(radiance, liveAt(rq, material.roughness), liveOn * smoothstep(.5, .3, material.roughness));';
const liveU = s => { s.uniforms.liveT = LIVE.t; s.uniforms.liveOn = LIVE.on; s.uniforms.liveFast = LIVE.fast; };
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
// Racing colours for the open-wheel car, painted under the lacquer. One picture serves every car: red = second colour, green = lettering, blue = accent. It is laid on
// from the left, right, top or back, whichever the surface faces, so letters stay sharp on any curve. Each paint colour picks the partners that show up on it.
const PX = 370, ROWS = [0, 407, 814, 1576], NUMS = [9, 21, 7, 44, 33, 58, 16, 88, 5, 72], seat = new Map();
const liveryMap = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 2048); x.textAlign = 'center'; x.textBaseline = 'middle';
  const word = (t, px, py, h, { rot = 0, col = '#0f0', font = '900 italic', gap = 0, max } = {}) => { x.save(); x.translate(px, py); x.rotate(rot); x.font = `${font} ${h * PX / .72}px "Avenir Next", "Helvetica Neue", Helvetica, Arial`; x.letterSpacing = gap * PX + 'px'; x.fillStyle = col; x.fillText(t, gap * PX / 2, 0, max && max * PX); x.restore(); };
  const bar = (px, py, w, h, col, skew = 0) => { x.fillStyle = col; x.beginPath(); x.moveTo(px + skew, py); x.lineTo(px + w + skew, py); x.lineTo(px + w, py + h); x.lineTo(px, py + h); x.fill(); };
  for (const sd of [0, 1]) { const Z = z => 1024 + (sd ? -z : z) * PX, Y = y => ROWS[sd] + (1.05 - y) * PX, w = (t, z, y, h, o) => word(t, Z(z), Y(y), h, o);
    w('OKTANE', -.02, .425, .100, { gap: .012 }); w('VANTA', 1.72, .735, .085, { gap: .012 }); w('SALTWIND', -.98, .40, .058, { gap: .007, font: '800' }); w('F9', 2.47, .80, .15); w('TIDEWATER', 2.46, .69, .036, { font: '800', gap: .004 }); w('MERIDIAN', -2.27, .115, .040, { font: '800', gap: .005 }); }
  const top = z => 1024 + z * PX, mid = ROWS[2] + 381; // seen from the front: the top of a letter points at the driver
  for (const q of [-1, 1]) { bar(top(-2.62), mid + q * 14 - 3, 1.02 * PX, 6, '#00f'); word('VANTA', top(-2.206), mid + q * .56 * PX, .046, { rot: Math.PI / 2 - q * .222, gap: .012 }); word('KESTREL', top(.27), mid + q * .54 * PX, .050, { rot: q < 0 ? Math.PI : 0, font: '800', gap: .008 }); }
  word('VANTA', top(-1.98), mid, .034, { rot: Math.PI / 2, gap: .004 }); word('VANTA', 381, ROWS[3] + (1.05 - .882) * PX, .072, { gap: .055 });
  NUMS.forEach((n, i) => { x.save(); x.translate(780 + 126 * (i + .5), ROWS[3] + 100); x.scale(.8, 1); x.font = '900 italic 170px "Avenir Next", Helvetica'; x.fillStyle = '#0f0'; x.fillText(n, -6, 6, 140); x.restore(); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t;
})();
function racing(color) { // paint colour -> the uniforms its livery needs
  const c = new THREE.Color(color), L = c.r * .21 + c.g * .72 + c.b * .07, C = h => ({ value: new THREE.Color(h) }), pale = L > .35, deep = L < .12; if (!seat.has(color)) seat.set(color, seat.size % NUMS.length);
  return { lvT: { value: liveryMap }, lv2: C(deep ? 0xe6e8ec : 0x0c0d10), lvInk: C(pale ? 0x0c0d10 : 0xf4f5f7), lvInk2: C(deep ? 0x0c0d10 : 0xf4f5f7), lvHot: C(pale ? 0xd81e12 : c.r > .4 ? 0xf2b705 : 0xff5a1a), lvNum: { value: seat.get(color) } };
}
const LIVERY = `{ vec3 p = vO, a = dFdx(p), b = dFdy(p), n = normalize(vN); float px = max(length(a), length(b)), K = ${(PX / 2048).toFixed(6)}; vec2 u, ua, ub, cell = vec2(9.); bool side = abs(n.x) > .55, back = !side && n.z > .6; float f = n.x > 0. ? -1. : 1.;
  if (side) { u = vec2(.5 + f * p.z * K, (n.x > 0. ? ${ROWS[1]}. : ${ROWS[0]}.) / 2048. + (1.05 - p.y) * K); ua = vec2(f * a.z, -a.y) * K; ub = vec2(f * b.z, -b.y) * K; cell = vec2(f * (p.z - .90 - (p.y - .60) * .55) / .27, (.60 - p.y) / .21); }
  else if (back) { u = vec2((p.x + 1.03) * K, ${ROWS[3]}. / 2048. + (1.05 - p.y) * K); ua = vec2(a.x, -a.y) * K; ub = vec2(b.x, -b.y) * K; }
  else { u = vec2(.5 + p.z * K, ${ROWS[2]}. / 2048. + (1.03 - p.x) * K); ua = vec2(a.z, -a.x) * K; ub = vec2(b.z, -b.x) * K; cell = vec2(-p.x / .23, -(p.z + 1.28) / .40); }
  vec3 m = textureGrad(lvT, u, ua, ub).rgb; if (abs(cell.x) < .5 && abs(cell.y) < .5) m.g = max(m.g, textureLod(lvT, vec2(${780}. + 126. * (lvNum + .5 + cell.x), ${ROWS[3]}. + (cell.y + .5) * 200.) / 2048., log2(max(1., px * 550.))).g);
  float q = p.z - .55 * (p.y - .60), hull = step(p.z, 2.18) * step(-2., p.z); #define BAND(x, l, h) (smoothstep(l - px, l + px, x) - smoothstep(h - px, h + px, x))
  m.r = max(m.r, BAND(q, .70, 1.10) * hull); m.b = max(m.b, (BAND(q, .645, .675) + BAND(q, 1.125, 1.140)) * hull); // the slash across the engine cover
  m.r = max(m.r, smoothstep(-px, px, .56 + (p.z - 2.45) * .35 - p.y) * step(2.18, p.z)); m.r = max(m.r, smoothstep(-px, px, abs(p.x) - .80 - (p.z + 2.2) * .3) * step(p.z, -2.03) * step(abs(p.x), .945));
  vec3 c = mix(diffuseColor.rgb, lv2, m.r); c = mix(c, mix(lvInk, lvInk2, m.r), m.g); diffuseColor.rgb = mix(c, lvHot, m.b); }
#include <color_fragment>`.replace(/ #define (.*)\n/, '\n#define $1\n');
const pbr = (m, own, live, fine, race) => { m.vertexColors = true; m.customProgramCacheKey = () => 'rm' + own + !!live + !!fine + !!race; m.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 rm; varying vec3 vRm, vO;' + (live || race ? ' varying vec3 vN;' : '') + (fine ? ' varying float vK; varying vec3 vG;' : '') + '').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRm = rm.xyz; vO = position;' + (live || race ? ' vN = normal;' : '') + (fine ? ' vK = rm.w; vG = normalMatrix * vec3(0., -position.z, position.y);' : ''));
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRm, vO; uniform float carSun;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= carSun; reflectedLight.directSpecular *= carSun;\n#ifdef USE_CLEARCOAT\nclearcoatSpecularDirect *= carSun;\n#endif').replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= mix(vRm.z * vRm.z, vRm.z, metalnessFactor);' + (fine ? ' reflectedLight.indirectSpecular *= hole; reflectedLight.directSpecular *= hole;' : '') + '\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect *= vRm.z;\n#endif');
  if (race) { Object.assign(s.uniforms, race); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D lvT; uniform vec3 lv2, lvInk, lvInk2, lvHot; uniform float lvNum;' + (live ? '' : ' varying vec3 vN;')).replace('#include <color_fragment>', LIVERY); }
  if (!own && !live) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float nv = saturate(dot(normal, normalize(vViewPosition))); diffuseColor.rgb *= mix(.35, 1., nv * nv); }'); // lacquer deepens towards the edges
  if (live) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec3 q = fract(sin(floor(vO * 700.) * mat3(127.1, 311.7, 74.7, 269.5, 183.3, 246.1, 113.5, 271.9, 124.6)) * 43758.5); // metal flake: every speck tilts its own way, fading before it could shimmer
      float D = length(vViewPosition), nv = saturate(dot(normal, normalize(vViewPosition))); normal = normalize(normal + (q - .5) * fin.x * smoothstep(7., 1.5, D)); diffuseColor.rgb *= diffuseColor.rgb * .55 + .45; diffuseColor.rgb *= mix(.3, 1.05, nv * nv); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.gbr * 1.15 + .03, fin.y * pow(1. - nv, 1.6) * .75);
      float low = smoothstep(.75, .1, vO.y), tailD = smoothstep(1.7, 2.25, vO.z) * smoothstep(1.05, .35, vO.y), thrown = smoothstep(.62, .12, vO.y) * (smoothstep(.95, .35, abs(vO.z - 2.)) + smoothstep(.95, .3, abs(vO.z + .75))), grime = wear.y * (low * .45 + tailD * .8 + thrown * .7) + wear.x * .35 * low; vec3 e = vO * vec3(11., 19., 3.2); float n1 = vn(e), n2 = vn(e * vec3(4., 9., 3.) + 7.), ends = .45 + .55 * smoothstep(.9, 2.1, abs(vO.z)) + .3 * smoothstep(.8, .95, abs(vO.x));
      worn = smoothstep(1. - wear.x * .52 * ends, 1.05 - wear.x * .42 * ends, n1 * .55 + n2 * .5) * step(.001, wear.x); float bare = worn * smoothstep(.45, .7, n2);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.035), worn * .7); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26), bare * .6); float mud = clamp(grime * (.25 + n1 * 1.1 + .5 * smoothstep(.62, .75, vn(vO * vec3(150., 120., 60.)))), 0., .85); diffuseColor.rgb = mix(diffuseColor.rgb, soil, mud); worn = max(worn, mud);
      if (carRain.x > 0.) { bead = beads(vO, normalize(vN)) * carRain.x; float b = dot(bead, bead); diffuseColor.rgb *= (1. - .18 * carRain.x) * (1. - .45 * b); } }`).replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize(clearcoatNormal + bead * 1.15);').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoatF0 = vec3(.065); material.clearcoat *= 1. - worn * .9; material.roughness = mix(material.roughness, .7, worn);');
  if (live) { liveU(s); s.uniforms.fin = live.fin; s.uniforms.wear = live.wear; s.uniforms.soil = live.soil; s.uniforms.carRain = carRain; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet + '\nuniform vec3 fin; uniform vec2 wear; uniform vec3 soil; float worn = 0.; vec3 bead = vec3(0.);\n' + NOISE + BEADS).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n{ vec3 q = inverseTransformDirection(reflect(-geometryViewDir, geometryClearcoatNormal), viewMatrix); clearcoatRadiance = mix(clearcoatRadiance, min(textureCube(liveT, q, fin.z).rgb, vec3(12.)), liveOn); }'); }
  s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + ROAD + (fine ? liveMix + FAN : ''));
  if (fine) { liveU(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet + '\n' + FINE + '\n' + NOISE).replace('#include <normal_fragment_maps>', DETAIL.replace('faceN', 'normalize(cross(dFdx(vO), dFdy(vO)))')); }
  s.uniforms.carSun = carSun; if (own) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRm.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRm.y;');
}; return m; };
const clear = (m, live, f90 = 1) => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\nmaterial.specularF90 = ${f90.toFixed(2)};`).replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + ROAD + (live ? liveMix : '')); if (live) { liveU(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + liveGet); } if (live === 2) { s.uniforms.carRain = carRain; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position; vN = normal;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;\n' + NOISE + BEADS).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (carRain.x > 0.) { vec3 b = beads(vO, normalize(vN)) * carRain.x; normal = normalize(normal + b); diffuseColor.a = min(1., diffuseColor.a + dot(b, b) * .12); }'); } s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight /= diffuseColor.a;\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'clear' + +live + f90; return m; }; // however see-through the glass, its reflections stay whole
clear(M.glass); const glassLive = clear(std(0x05070a, .02, 0, { transparent: true, opacity: .58 }), 2);
const trimMat = pbr(std(0xffffff), true), trimLive = pbr(std(0xffffff), true, false, true), lensLive = clear(std(0x020203, .03, 0, { transparent: true, opacity: .12, depthWrite: false }), true), lensMat = clear(std(0x020203, .03, 0, { transparent: true, opacity: .12, depthWrite: false }));
const OWN = ['paint', 'glass', 'lens', 'tlens', 'tail', 'drl', 'caliper', 'spokes'], KIND = { disc: 1, rim: 2, face: 2, hub: 2, rubber: 3, mark: 4, bmark: 4, grille: 5, carbon: 6 };
function tint(g, c, rough, metal, kind = 0) { // colour a geometry for the shared material, keeping any baked occlusion
  g = g.index ? g.toNonIndexed() : g.clone(); const n = g.attributes.position.count, ao = g.attributes.color, col = new Float32Array(n * 3), rm = new Float32Array(n * 4), o = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { const a = ao ? ao.getX(i) : 1; col.set([c.r * a, c.g * a, c.b * a], i * 3); rm.set([rough, metal, a, kind], i * 4); }
  o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setAttribute('color', new THREE.BufferAttribute(col, 3)); o.setAttribute('rm', new THREE.BufferAttribute(rm, 4)); return o;
}
const flat = (g, hex, rough = .5, metal = 0) => tint(g, new THREE.Color(hex), rough, metal), one = new THREE.Color(1, 1, 1), DIM = new THREE.Color(.13, .13, .13);
function split(node, wheel) { // -> { paint, glass, ..., trim }
  const by = {}; let plate; node.traverse(o => { if (!o.isMesh) return; const m = o.material; if (m.name === 'plate') { o.geometry.computeBoundingBox(); plate = o.geometry.boundingBox; } const k = OWN.includes(m.name) && (wheel || m.name !== 'caliper') ? m.name : m.name === 'tdim' ? 'tail' : m.name === 'face' ? 'spokes' : wheel && m.name === 'duct' ? 'caliper' : 'trim'; (by[k] ||= []).push(k === 'trim' || k === 'caliper' || k === 'spokes' ? tint(o.geometry, m.color, m.roughness, m.metalness, KIND[m.name]) : tint(o.geometry, m.name === 'tdim' ? DIM : one, .4, .4)); });
  const out = Object.fromEntries(Object.entries(by).map(([k, l]) => [k, mergeVertices(mergeGeometries(l))])); Object.defineProperty(out, 'plate', { value: plate }); return out;
}
// Above about 30 mph the spokes smear into a see-through disc, as they do on film.
const blurG = new THREE.RingGeometry(.045, .27, 40, 1).rotateY(Math.PI / 2), blurMat = std(0x85888d, .35, .8, { transparent: true, opacity: .5, depthWrite: false });
const plateMat = Object.fromEntries([['halcyon', 'HLC 010'], ['solenne', 'SOL 8GT'], ['ibex', 'IBX 006'], ['corvid', 'CRV 04R'], ['aurelian', 'ARL 001']].map(([k, txt]) => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e8e6dc'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#c8501e'; x.fillRect(0, 0, 44, 128); x.fillStyle = '#16181c'; x.font = '800 104px "DIN Condensed", "Avenir Next Condensed", Helvetica'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 278, 70, 430); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return [k, std(0xffffff, .5, 0, { map: t })]; }));
const TIPS = { halcyon: [-.17, -.06, .06, .17], solenne: [-.56, -.45, .45, .56], ibex: [-.09, .09], corvid: [.50, .60], aurelian: [-.07, .07], formula: [0] };
const loader = new GLTFLoader(), SPORT = ['halcyon', 'solenne', 'ibex', 'corvid', 'aurelian', 'formula'], files = [...SPORT, ...[...SPORT, 'sedan', 'hatch', 'van', 'bus', 'truck'].map(k => k + '_lo')], SH = {};
const BIG = { bus_lo: [[-2.75, 2.75], [1.142, 1.142]], truck_lo: [[-3.32, 3.2], [1.11, 1]] }; // their wheels are modelled into the body (blender/cars.py), so the files carry no axles
await Promise.all(files.map(async f => {
  const { scene } = await loader.loadAsync(new URL(`../models/${f}.glb`, import.meta.url).href), n = k => scene.getObjectByName(k), body = n('body'), u = body.userData, parts = split(body); parts.paint.computeBoundingBox(); const b = parts.paint.boundingBox;
  SH[f] = { parts, wheel: n('wheelF') && [split(n('wheelF'), true), split(n('wheelR'), true)], axles: BIG[f]?.[0] || u.axles, tw: BIG[f]?.[1] || u.tw, eye: u.eye, W: u.W, tipY: u.tipz, L: b.max.z - b.min.z, tail: b.max.z, ...OPEN[f.replace('_lo', '')], hands: n('steer') && split(n('steer')).trim }; if (!(SH[f].axles?.length === 2 && SH[f].tw?.length === 2)) throw Error(f + ' has no wheel positions: it would be solid but never drawn');
}));
const CAB = await loader.loadAsync(new URL('../models/cockpit.glb', import.meta.url).href).then(({ scene }) => { const all = n => { return split(scene.getObjectByName(n)).trim; }; return { trim: all('body'), wheel: all('wheelF') }; });
const bakeWheels = (S, W, sc = 1) => S.axles.flatMap((z, i) => [-1, 1].map(s => mergeGeometries([W[i].trim, W[i].spokes]).clone().scale(sc, sc, sc).rotateY(s < 0 ? Math.PI : 0).translate(s * S.tw[i], RAD * sc, z)));
for (const k of ['sedan_lo', 'hatch_lo', 'van_lo']) { const S = SH[k]; delete S.parts.lens; delete S.parts.tlens; S.parts.trim = mergeGeometries([S.parts.trim, ...bakeWheels(S, S.wheel)]); } // traffic wheels are part of the body: nobody sees them turn
for (const k of SPORT) { delete SH[k + '_lo'].parts.lens; delete SH[k + '_lo'].parts.tlens; }
// Drop triangles nobody can see: no surface may move further than `err` metres, and shading, colour and material count as movement too.
// The work takes two seconds, so its result lives in models/slim.bin: [corners before, corners after, corners...] per part. If a model changes, start with ?slim to write it afresh.
const slimmable = files.flatMap(f => { const { paint, glass, ...rest } = SH[f].parts, mine = SPORT.includes(f); return [...(mine ? [] : [[paint, .004, 60], [glass, .004, 60]]), ...[...Object.values(rest), ...(SH[f].wheel || []).flatMap(q => Object.values(q))].map(g => [g, mine ? .001 : .004, 4])].filter(q => q[0]?.index); }); // glossy paint shows every ripple: the player's stays whole, the rest may barely bend
if (/slim/.test(location.search)) {
  const { MeshoptSimplifier: MO } = await import('three/addons/libs/meshopt_simplifier.module.js'); await MO.ready;
  window.SLIM = slimmable.flatMap(([g, err, nw]) => {
    const A = g.attributes, n = A.position.count, v = new Float32Array(n * 10), w = err * 4, N = err * nw; for (let i = 0; i < n; i++) v.set([A.normal.getX(i), A.normal.getY(i), A.normal.getZ(i), A.color.getX(i), A.color.getY(i), A.color.getZ(i), A.rm.getX(i), A.rm.getY(i), A.rm.getZ(i), A.rm.getW(i)], i * 10);
    const [out] = MO.simplifyWithAttributes(new Uint32Array(g.index.array), new Float32Array(A.position.array), 3, v, 10, [N, N, N, w, w, w, w, w, w, err * 50], null, 0, err, ['ErrorAbsolute']); return [g.index.count, out.length, ...out];
  });
} else {
  const a = new Uint32Array(await (await fetch(new URL('../models/slim.bin', import.meta.url))).arrayBuffer()); let p = 0;
  for (const [g] of slimmable) { const was = a[p++], n = a[p++], ix = a.subarray(p, p += n); if (was !== g.index.count) { console.error('models/slim.bin is out of date: cars drawn in full'); break; } g.setIndex(new THREE.BufferAttribute(ix.slice(), 1)); }
}
const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(.8, 2.2, 7), transparent: true, opacity: .8, blending: THREE.AdditiveBlending, depthWrite: false });
const glow = m => { m.vertexColors = true; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ float c = saturate(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance *= vColor.r * (.25 + 1.9 * c * c * c); totalEmissiveRadiance.gb += totalEmissiveRadiance.r * .10 * c * c * c * vColor.r; }'); }; m.customProgramCacheKey = () => 'glow'; return m; }; // light guides: a hot core falling to deep red at the edges, and housings that glow faintly
const tailBase = std(0x5a0505, .3, 0, { envMapIntensity: .5, emissive: 0xff0410, emissiveIntensity: .5 }), tlensMat = clear(std(0x1c0000, .04, 0, { transparent: true, opacity: .46, envMapIntensity: .3, depthWrite: false }), false, .22);
const shell = (type, light) => SH[light ? type + '_lo' : type] || SH[type];
export const SHELL_LEN = t => shell(t, true).L;
export function makeCar(type, color, traffic, finish = 'gloss') {
  const F = FINISH[finish] || FINISH.gloss, live = !traffic && { fin: { value: new THREE.Vector3(...F) }, wear: { value: new THREE.Vector2() }, soil: { value: new THREE.Color(.17, .13, .09) } };
  const T = live ? trimLive : trimMat, S = shell(type, traffic), rolling = !!TIPS[type], g = new THREE.Group(), body = new THREE.Group(), wheels = []; g.add(body); g.rotation.order = 'YXZ';
  const paint = pbr(live ? new THREE.MeshPhysicalMaterial({ color, envMapIntensity: .72, ...F[3] }) : std(color, finish === 'matte' ? .62 : .09, finish === 'metallic' ? .6 : .35), false, live, false, OPEN[type] && racing(color)), tail = glow(tailBase.clone());
  const mats = { ...M, drl: M.lamp, lens: live ? lensLive : lensMat, tlens: tlensMat, trim: T, ...(live && { glass: glassLive }), paint, tail };
  T.shadowSide = paint.shadowSide = mats.glass.shadowSide = THREE.DoubleSide; /* the shell is open underneath: one-sided, the sun shone through it */
  for (const k in S.parts) { const m = new THREE.Mesh(S.parts[k], mats[k]); m.castShadow = k === 'paint' || k === 'trim' || k === 'glass'; m.receiveShadow = k === 'paint' || k === 'trim'; body.add(m); }
  if (rolling) S.axles.forEach((z, i) => { for (const s of [-1, 1]) { const hub = new THREE.Group(), spin = new THREE.Group(), flip = o => { o.rotation.y = s < 0 ? Math.PI : 0; return o; }; hub.position.set(s * S.tw[i], RAD, z); const me = flip(new THREE.Mesh(S.wheel[i].trim, T)); me.castShadow = true; spin.add(me); const spokes = flip(new THREE.Mesh(S.wheel[i].spokes, T)), blur = flip(new THREE.Mesh(blurG, blurMat)); blur.visible = false; blur.position.x = s * (S.blur?.[i] ?? .085); if (S.blur) blur.scale.setScalar(.85); spin.add(spokes, blur); hub.add(spin); if (!traffic) hub.add(flip(new THREE.Mesh(S.wheel[i].caliper, T))); g.add(hub); wheels.push({ hub, spin, spokes, blur, front: !i }); } });
  if (rolling && S.parts.plate) { const b = S.parts.plate, p = new THREE.Mesh(S.plateG ||= new THREE.PlaneGeometry(b.max.x - b.min.x - .012, b.max.y - b.min.y - .012).translate(0, (b.min.y + b.max.y) / 2, b.max.z + .003), plateMat[type]); body.add(p); }
  if (S.hands) { const col = new THREE.Group(), w = new THREE.Mesh(S.hands, T); col.position.set(...S.steer); col.rotation.x = -.38; col.add(w); body.add(col); w.onBeforeRender = () => { w.rotation.z = wheels[0].hub.rotation.y * 3; }; }
  const flame = new THREE.Mesh(S.flame ||= geo((TIPS[type] || [0]).map(x => new THREE.ConeGeometry(.05, .8, 8, 1, true).rotateX(Math.PI / 2).translate(x, 0, .4))), flameM); flame.position.set(0, S.flame0?.[0] ?? S.tipY, S.flame0?.[1] ?? S.L / 2 + .06); flame.visible = false; g.add(flame);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(S.W * BLOB[0], S.L * BLOB[1]).rotateX(-Math.PI / 2), S.blobM ||= contact(S)); blob.position.y = .03; g.add(blob);
  return { g, body, flame, wheels, blob, mats, paint, shell: S, L: S.L, W: S.W, damage(x) { if (live) live.wear.value.x = clamp(x, 0, 1); }, dirt(x, soil) { if (live) { live.wear.value.y = clamp(x, 0, 1); if (soil) live.soil.value.setHex(soil); } }, // both 0 = showroom
     dispose() { paint.dispose(); tail.dispose(); blob.geometry.dispose(); } };
}
// Driver's-eye interior: dash, live gauges, wheel, pillars, mirror.
export function makeCockpit(rt) {
  const top = new THREE.Group(), g = new THREE.Group(), cv = document.createElement('canvas'); cv.width = 512; cv.height = 192; top.add(g);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const add = (q, m, p) => { const o = new THREE.Mesh(q, m); (p || g).add(o); return o; };
  add(CAB.trim, trimMat);
  const gauge = add(new THREE.PlaneGeometry(.47, .176).rotateX(-.2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); gauge.position.set(0, -.212, -.65);
  const col = new THREE.Group(); col.position.set(0, -.385, -.45); col.rotation.x = -.35; g.add(col); const wheel = new THREE.Group(); col.add(wheel);
  add(CAB.wheel, trimMat, wheel);
  const mirror = add(new THREE.PlaneGeometry(.36, .1), new THREE.MeshBasicMaterial({ map: rt.texture })); mirror.position.set(.34, .165, -.62); mirror.rotation.y = -.3; mirror.scale.x = -1; mirror.material.side = THREE.DoubleSide;
  const x = cv.getContext('2d');
  const dial = (cx, val, max, stepN, red, label) => { x.lineWidth = 3; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i <= stepN; i++) { const a = 2.3 + i / stepN * 4.9; x.strokeStyle = x.fillStyle = i / stepN >= red ? '#ff4a30' : '#e8e4d6'; x.beginPath(); x.moveTo(cx + Math.cos(a) * 84, 96 + Math.sin(a) * 84); x.lineTo(cx + Math.cos(a) * 72, 96 + Math.sin(a) * 72); x.stroke(); x.font = '600 17px Helvetica'; x.fillText(Math.round(i * max / stepN), cx + Math.cos(a) * 56, 96 + Math.sin(a) * 56); } x.fillStyle = '#9a9688'; x.font = '12px Helvetica'; x.fillText(label, cx, 128); const a = 2.3 + clamp(val / max, 0, 1.02) * 4.9; x.strokeStyle = '#ff6a1f'; x.lineWidth = 5; x.beginPath(); x.moveTo(cx - Math.cos(a) * 14, 96 - Math.sin(a) * 14); x.lineTo(cx + Math.cos(a) * 74, 96 + Math.sin(a) * 74); x.stroke(); x.fillStyle = '#222'; x.beginPath(); x.arc(cx, 96, 9, 0, 7); x.fill(); };
  // The open-wheel car needs no dashboard model: you sit in the real car, inside the helmet, behind the halo, with your own front wheels at work beside you.
  let seat = null; const lcd = document.createElement('canvas'); lcd.width = 384; lcd.height = 240; const y = lcd.getContext('2d'), lcdT = new THREE.CanvasTexture(lcd); lcdT.colorSpace = THREE.SRGBColorSpace; const lcdM = new THREE.MeshBasicMaterial({ map: lcdT, toneMapped: false }), rear = new THREE.MeshBasicMaterial({ map: rt.texture });
  function sit(v) {
    const q = new THREE.Group(), S = v.shell, b = v.body.clone(true); b.visible = true; b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); q.position.set(...S.eye).negate(); q.add(b); top.add(q); const hands = b.children.find(o => o.isGroup).children[0];
    const face = add(new THREE.PlaneGeometry(.100, .0625), lcdM, hands); face.position.set(0, .010, .0145);
    for (const s of [-1, 1]) { const p = new THREE.PlaneGeometry(.164, .055), uv = p.attributes.uv; for (let i = 0; i < 4; i++) uv.setX(i, (1 - uv.getX(i)) * .8 + (s < 0 ? 0 : .2)); add(p, rear, q).position.set(s * .50, .728, -.762); }
    return { v, q, hands, hubs: v.wheels.map(w => { const h = w.hub.clone(true); h.visible = true; q.add(h); return { h, spin: h.children[0] }; }) };
  }
  function drive(c) {
    seat.hands.rotation.z = wheel.rotation.z; seat.hubs.forEach(({ h, spin }, i) => { const w = seat.v.wheels[i]; h.position.copy(w.hub.position); h.rotation.copy(w.hub.rotation); spin.rotation.copy(w.spin.rotation); spin.children.forEach((o, k) => { o.visible = w.spin.children[k].visible; }); });
    y.fillStyle = '#05070a'; y.fillRect(0, 0, 384, 240); const n = Math.round(clamp((c.rpm - .45) / .5, 0, 1) * 15); for (let i = 0; i < 15; i++) { y.fillStyle = i < n ? i < 5 ? '#27e36a' : i < 10 ? '#ff3b30' : '#5b7bff' : '#1b2026'; y.beginPath(); y.arc(24 + i * 24, 22, 9, 0, 7); y.fill(); }
    y.textAlign = 'center'; y.textBaseline = 'middle'; y.fillStyle = n > 14 ? '#5b7bff' : '#fff'; y.font = '800 150px "Avenir Next", Helvetica'; y.fillText(c.v < -.3 ? 'R' : c.gear, 192, 134); y.fillStyle = '#ffd23a'; y.font = '700 54px "Avenir Next", Helvetica'; y.fillText(Math.round(Math.abs(c.v) * 2.237), 66, 120); y.fillStyle = '#8b95a3'; y.font = '600 22px "Avenir Next", Helvetica'; y.fillText('MPH', 66, 160); y.fillText('RPM', 318, 160); y.fillStyle = '#fff'; y.font = '700 42px "Avenir Next", Helvetica'; y.fillText((c.rpm * 14.8).toFixed(1), 318, 120); y.fillStyle = '#1b2026'; y.fillRect(16, 206, 352, 18); y.fillStyle = '#27c8e3'; y.fillRect(16, 206, 352 * clamp(c.thr, 0, 1), 18); lcdT.needsUpdate = true;
  }
  return { g: top, wheel, update(c) { const own = c.vis?.shell.hands && c.vis; if (seat && seat.v !== own) { top.remove(seat.q); seat = null; } if (own && !seat) seat = sit(own); g.visible = !own; if (own) return drive(c); x.fillStyle = '#08090a'; x.fillRect(0, 0, 512, 192); dial(120, c.rpm * 8, 8, 8, .9, 'RPM x1000'); dial(392, Math.abs(c.v) * 2.237, 220, 11, 2, 'MPH'); x.fillStyle = '#ffb347'; x.font = '700 34px Helvetica'; x.fillText(c.v < -.3 ? 'R' : c.gear, 256, 96); tex.needsUpdate = true; } };
}
