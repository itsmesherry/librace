// The underground garage. blender/garage.py modelled it and traced its light; here the tubes strike, the wet floor mirrors the room and the owner's other cars stand in their bays.
// The car faces -z at the origin. x across, z along; the hall runs from z -22.2 (the ramp) to 14.8 (the lifts).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, smooth } from './sim.js';
import { ROOM, LAMPS, LAMP, makeCar } from './cars.js';
import { shade } from './shade.js';

const at = f => new URL('../models/' + f, import.meta.url).href, TL = new THREE.TextureLoader(), hash = i => { const x = Math.sin(i * 91.17 + 4.7) * 43758.5; return x - Math.floor(x); };
const tex = (f, o = {}) => TL.loadAsync(at(f)).then(t => { t.anisotropy = 8; t.flipY = !o.uv; if (o.tile) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; });
const KIND = { slab: 0, conc: 0, wall: 1, low: 1, orange: 1, white: 1, black: 1, red: 1, pvc: 1, blue: 1, galv: 2, steel: 2, floor: 5 }; // 0 raw concrete, 1 paint, 2 bare metal, 3 dull
const GLOW = { neon: [2.6, .42, .05], dusk: [1, 1, 1], lamp: [9, 6.4, 3.9], street: [40, 22, 9], exit: [.012, .52, .17], exitw: [2.4, 2.7, 2.5] };
const VERT = 'attribute vec3 tone; attribute float kind; varying vec3 vP, vN, vC; varying vec2 vU; varying float vK, vZ; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; vN = normal; vC = tone; vK = kind; vU = uv; vec4 q = viewMatrix * vec4(vP, 1.); vZ = -q.z; gl_Position = projectionMatrix * q; }';
const LIGHT = `uniform sampler2D lamps, amb, conc; uniform vec3 lit; uniform float haze; varying vec3 vP, vN, vC; varying vec2 vU; varying float vK, vZ;
  vec3 lightAt(vec2 u){ vec3 l = texture2D(lamps, u).rgb, a = texture2D(amb, u).rgb; return dot(l * l, lit) * 4. * vec3(.97, 1., .985) + a * a * 4. * 1.25; }
  vec3 air(vec3 c){ return mix(c, vec3(.05, .056, .06) * (lit.y + lit.z + .12), 1. - exp(-vZ * .011)); }`; // a little mist hangs under the lamps

export async function makeGarage(R) {
  const [glb, lamps, amb, art, conc, grit, wear] = await Promise.all([new GLTFLoader().loadAsync(at('garage.glb')), tex('garage_l.png', { uv: 1 }), tex('garage_a.png', { uv: 1 }), tex('garage_f.png', { tile: 1 }), tex('s_concrete.png', { tile: 1 }), tex('s_asphalt.png', { tile: 1 }), tex('s_wear.png', { tile: 1 })]);
  const scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(R), part = { hall: [], floor: [], glow: [], tubes: [] }; scene.background = new THREE.Color(0, 0, 0); scene.environmentIntensity = 1.45; /* the cars get a little more light than the walls, as a photographer would give them */
  glb.scene.updateMatrixWorld(true); glb.scene.traverse(o => {
    if (!o.isMesh) return; const n = o.material.name.replace('*', ''), g = o.geometry.clone().applyMatrix4(o.matrixWorld), N = g.attributes.position.count, root = o.name.startsWith('tubes') || o.parent.name === 'tubes' ? 'tubes' : o.name.startsWith('glow') || o.parent.name === 'glow' ? 'glow' : n === 'floor' ? 'floor' : 'hall', c = root === 'glow' ? new THREE.Color(...GLOW[n]) : o.material.color;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 2), 2));
    g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(N * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(N).fill(root === 'glow' ? +(n === 'neon') + 2 * (n === 'dusk') : KIND[n] ?? 3), 1)); part[root].push(g);
  });
  const lit = { value: new THREE.Vector3() }, clock = { value: 0 }, flat = { value: 0 }, mrt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const base = { lamps: { value: lamps }, amb: { value: amb }, conc: { value: conc }, lit, env: { value: null } }, shader = (u, f, o = {}) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: f, toneMapped: false, ...o });
  const hall = shader({ ...base }, LIGHT + `uniform samplerCube env;
    void main(){ vec3 n = normalize(vN), a = abs(n), V = normalize(cameraPosition - vP), c = vC, L = lightAt(vU); vec2 p = a.y > .6 ? vP.xz : a.x > .6 ? vP.zy : vP.xy; float bump = a.y > .6 ? 0. : 1.; int k = int(vK + .5);
      vec3 s = texture2D(conc, a.y > .6 ? p / vec2(2.4, 1.2) : vec2(p.x / 2.4, p.y / 1.2 - .08)).rgb, f = texture2D(conc, p * vec2(.13, .31) + .37).rgb; float foot = a.y > .6 ? 0. : smoothstep(.55, .0, vP.y) * (.35 + f.r);
      if (k == 0) { c *= mix(1., s.r * 2., .85) * mix(1., f.r * 2., .55); L *= 1. + (s.b - .5) * 1.7 * bump + (s.g - .5) * .8; float runs = smoothstep(.52, .30, texture2D(conc, vec2(p.x * .41, p.y * .03)).r) * bump * smoothstep(.8, 2.6, vP.y); c *= 1. - runs * .45; }
      else if (k == 1) { c *= mix(1., f.r * 2., .22) * mix(1., s.r * 2., .12); L *= 1. + (s.b - .5) * .5 * bump; float chip = smoothstep(.60, .66, f.r + (s.r - .5) * .5 + foot * .10); c = mix(c, vec3(.40, .385, .36), chip * .8 * step(.25, vP.y + 1.)); }
      else if (k == 2) { c *= .72 + .5 * f.r + .25 * (s.r - .5); }
      c = mix(c, vec3(.05, .046, .042), clamp(foot * .7, 0., .8)); vec3 o = c * L;
      if (k == 1 || k == 2) { vec3 q = reflect(-V, n); float r = k == 2 ? .42 : .30, F = k == 2 ? 1. : .04 + .5 * pow(1. - max(dot(n, V), 0.), 5.); vec3 e = min(textureLod(env, q, k == 2 ? 5.2 : 4.2).rgb, vec3(4.)); o = k == 2 ? mix(o * .5, e * c * (.55 + s.r) * smoothstep(0., .25, dot(L, vec3(.333)) + .03), .6) : o + e * F * smoothstep(0., .2, dot(L, vec3(.333))); }
      gl_FragColor = vec4(air(o), 1.); }`, { side: THREE.DoubleSide });
  const U = { ...base, art: { value: art }, grit: { value: grit }, wear: { value: wear }, mir: { value: mrt.texture }, mirZ: { value: mrt.depthTexture }, flat, clock, size: { value: new THREE.Vector4() }, near: { value: new THREE.Vector4() }, drop: { value: new THREE.Vector4(-2.62, -2.95, -9, -9) } };
  const floor = shader(U, LIGHT + `uniform sampler2D art, grit, wear, mir; uniform highp sampler2D mirZ; uniform float flat_, clock; uniform vec4 size, near, drop; uniform mat4 viewMatrix_;
    float depth(vec2 s){ float z = textureLod(mirZ, s, 0.).r * 2. - 1.; return 2. * near.x * near.y / (near.y + near.x - z * (near.y - near.x)); }
    vec2 rings(vec2 g, float t){ vec2 d = g - drop.xy; float r = length(d) + .001, w = r - t * .34; return d / r * sin(w * 62.) * exp(-w * w * 60.) * exp(-t * 1.5) * step(0., t) / (1. + r * 3.); }
    void main(){ vec2 g = vec2(vP.x, -vP.z); vec3 V = cameraPosition - vP; float D = length(V); V /= D; vec3 a = texture2D(art, vec2(g.x / 16. + .5, g.y / 22.2 + .5)).rgb, s = texture2D(grit, g / 1.35).rgb, s2 = texture2D(grit, g.yx / 5.3 + .3).rgb, L = lightAt(vU); vec4 w = texture2D(wear, g / 9.);
      float mott = texture2D(conc, g * .07).r, ramp = step(22.3, g.y); a.r = mix(a.r, .47, ramp); a.b *= 1. - ramp;
      float h = a.r + (s.r - .5) * .012 + (s2.r - .5) * .035 + (mott - .5) * .12, soft = .014 + fwidth(h) * .7, damp = smoothstep(.27, .53, h), pool = smoothstep(.548 - soft, .548 + soft, h);
      vec3 c = vC * (.55 + .9 * mott) * mix(1., s.r * 2., .30 * (1. - pool)); c = mix(c, vec3(.020, .019, .018), clamp(a.g * (.55 + s2.r * .7), 0., .92)); c *= mix(1., .35, (1. - w.g) * .8); c *= 1. - ramp * .5 * smoothstep(.2, .9, sin(g.y * 36.)) * smoothstep(1.6, .5, fwidth(g.y * 36.));
      float paint = a.b * smoothstep(.30, .52, s2.r * .55 + s.r * .25 + mott * .35 - a.g * .25); c = mix(c, vec3(.60, .585, .54) * (.7 + .5 * s2.r), paint * .86); c *= mix(1., .50, damp);
      vec2 n = (s.gb - .5) * mix(.16, .05, damp) * (1. - pool) + (s2.gb - .5) * .05 * (1. - pool); if (pool > 0.) n += pool * (rings(g, drop.z) + rings(g, drop.w)) * .055;
      L *= 1. + dot(n, vec2(.6, .3)) * 2.;
      float rough = mix(mix(.46, .24, damp), .02, pool), al = rough * rough, up = max(V.y, .02), F = .036 + (max(1. - rough, .036) - .036) * pow(1. - up, 5.); vec3 o = c * L * (1. - F);
      if (flat_ < .5) { vec2 u = gl_FragCoord.xy * size.xy; u.y = 1. - u.y; float zp = min(depth(u), min(depth(u + vec2(0., .02)), depth(u - vec2(0., .02)))), k = clamp((zp - vZ) / zp, 0., 1.);
        u += vec2(n.x, -n.y) * k * mix(.6, 1.6, pool) * vec2(1., 1.); float ry = 2.2 * al * k / near.z + .0008, rx = ry * max(up, .16) / near.w, lod = clamp(log2(ry * size.w * .16), 0., 6.); vec3 m = vec3(0.); float sum = 0.;
        for (int i = 0; i < 15; i++) { float t = (float(i) - 7.) / 7., g2 = exp(-t * t * 2.2), x = fract(float(i) * .618) * 2. - 1.; m += min(textureLod(mir, u + vec2(x * rx, t * ry * 1.35), lod).rgb, vec3(18.)) * g2; sum += g2; } o += m / sum * F; }
      gl_FragColor = vec4(air(o), 1.); }`.replaceAll('flat_', 'flatten')); floor.uniforms.flatten = flat; floor.fragmentShader = floor.fragmentShader.replace('uniform mat4 viewMatrix_;', '');
  const glowM = shader({ clock, lit }, `varying vec3 vP, vN, vC; varying float vK, vZ; void main(){ vec3 c = vC; float f = abs(dot(normalize(vN), normalize(cameraPosition - vP))); if (vK > .5 && vK < 1.5) c = mix(c * 1.1, vec3(9., 3.4, 1.5), smoothstep(.45, 1., f)); 
    if (vK > 1.5) { // the street at the top of the ramp: afterglow, houses with a few lights on, a lamp by the kerb
      vec2 p = vP.xy; c = mix(vec3(1.7, .74, .36), vec3(.26, .40, .84), smoothstep(1.9, 3.5, p.y + .12 * sin(p.x * 1.3))); float x = p.x / .83 + .4;
      if (p.y < 2.38 + .66 * fract(sin(floor(x) * 41.7) * 97.3)) { vec2 w = vec2(x * 6., p.y * 8.5), q = floor(w), f = abs(fract(w) - .5); c = vec3(.028, .034, .052) + step(.72, fract(sin(dot(q, vec2(12.9, 78.2))) * 437.5)) * step(f.x, .29) * step(f.y, .31) * vec3(2.4, 1.4, .6) * (.35 + fract(q.x * .37 + q.y * .61)); }
      float d = distance(p, vec2(1.35, 2.86)); if (abs(p.x - 1.40) < .014 && p.y < 2.86) c = vec3(.02); c += vec3(1., .57, .23) * .03 / (d * d + .003); }
    gl_FragColor = vec4(c, 1.); }`, { side: THREE.DoubleSide });
  const tubeM = shader({ ...LAMPS }, `uniform vec4 tube[24]; varying vec3 vP, vN; varying float vZ; ${LAMP}
    void main(){ vec2 c; float l = lampAt(vP.xz, c), e = smoothstep(.735, .60, abs(vP.z - c.y)); gl_FragColor = vec4(mix(vec3(.10), mix(vec3(1., .72, .5) * 6., vec3(.94, 1., .985) * 24., e), l) + .02, 1.); }`);
  const mesh = (l, m) => { const o = new THREE.Mesh(mergeGeometries(l), m); o.matrixAutoUpdate = false; scene.add(o); return o; }, floorO = mesh(part.floor, floor); mesh(part.hall, hall); mesh(part.glow, glowM); mesh(part.tubes, tubeM);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(.006, 8, 6).scale(1, 4, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.7, 1.8), toneMapped: false })); bead.position.set(-2.62, 0, 2.95); scene.add(bead);
  // ---- lamps ----
  const T = LAMPS.tube.value, FAULT = 4 * 4 * 5 + 5; let since = 0, seen = -1, envRT = null, dripT = 1.2, fell = -9, fell2 = -9;
  const START = [1.05, .62, .15], level = (id, c, t) => { const d = t - START[c] - hash(id) * .42; if (d < 0) return 0; const b = d < .42 ? (hash(id * 7.3 + Math.floor(d * 21)) > .52 ? .55 : .04) : .74 + .26 * smooth(.4, 5, d); return id === FAULT && d > 1 ? b * (hash(Math.floor(t * 13)) > .3 ? 1 : .15) * (Math.floor(t / 3.1) % 3 ? 1 : .05) : b; };
  let heard = 0; function strike(t) { const sum = [0, 0, 0], n = [0, 0, 0]; let up = 0; for (let k = -3; k < 3; k++) for (let i = 0; i < 4; i++) for (let r = 0; r < 4; r++) { const id = (k + 3) * 16 + i * 4 + r, c = Math.min(2, Math.abs(k)), v = level(id, c, t); T[(k + 3) * 4 + i].setComponent(r, v); sum[c] += v; n[c]++; up += v > 0; } lit.value.set(sum[0] / n[0], sum[1] / n[1], sum[2] / n[2]); const caught = up - heard; heard = up; return caught > 0; }
  function capture(hide) { // what the bodywork and the pipes mirror: the room from where the car stands
    const v = hide.map(o => o.visible); hide.forEach(o => o.visible = false); flat.value = 1; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; envRT?.dispose(); envRT = pmrem.fromScene(scene, 0, .1, 60, { size: 512, position: new THREE.Vector3(0, .9, 0) }); R.toneMapping = tm; flat.value = 0; hide.forEach((o, i) => o.visible = v[i]); scene.environment = base.env.value = hall.uniforms.env.value = envRT.texture; seen = lit.value.x + lit.value.y + lit.value.z;
  }
  const mcam = new THREE.PerspectiveCamera(); mcam.matrixAutoUpdate = mcam.matrixWorldAutoUpdate = false; const M = new THREE.Matrix4().makeScale(1, -1, 1);
  let parked = [], key = '';
  return {
    scene, get lit() { return lit.value; }, get since() { return since; },
    enter(again) { since = again ? 9 : 0; seen = -1; ROOM.on.value = 1; },
    leave() { ROOM.on.value = 0; },
    // the other cars the player owns, nose or tail to the aisle, first bays first
    park(cars) { const k = JSON.stringify(cars); if (k === key) return; key = k; for (const p of parked) { scene.remove(p.g); p.dispose(); } parked = cars.slice(0, 6).map((c, i) => { const v = makeCar(c.id, c.color, true, c.finish), s = i % 2 ? -1 : 1, z = [7.45, 5.0, 9.9][i >> 1] + (hash(i) - .5) * .12; v.g.position.set(s * (5.25 + hash(i + 9) * .15), 0, z); v.g.rotation.y = s * Math.PI / 2 * ([1, 1, -1, 1, 1, -1][i]) + (hash(i + 3) - .5) * .05; for (const w of v.wheels) w.hub.position.y = .341; scene.add(v.g); return v; }); seen = -1; },
    frame(dt, car, say) { // say: plays a sound by name
      const was = since; since += dt; clock.value += dt; if (strike(since) && since < 3) say('tink'); if (START.some(q => was < q && since >= q)) say('relay'); const v = lit.value, s = v.x + v.y + v.z; if (seen < 0 || Math.abs(s - seen) > (since < 2.2 ? .34 : .2)) capture([car.g]);
      dripT -= dt; if (dripT < 0) { dripT = 2.2 + hash(clock.value) * 2.6; fell2 = fell; fell = 0; bead.userData.t = 0; } bead.userData.t += dt; const y = 2.9 - 4.905 * bead.userData.t ** 2; bead.visible = y > 0 && fell !== -9; bead.position.y = Math.max(y, 0); const land = .769; fell += dt; fell2 += dt; U.drop.value.z = fell - land; U.drop.value.w = fell2 - land;
      if (fell - dt < land && fell >= land) say('drip');
    },
    shade(car, eye) { // the cars' shadows, from the room's own light
      for (const v of parked) v.lod(Math.max(5, v.g.position.distanceTo(eye)));
      const black = new THREE.Color(0), under = v => { const p = v.g.position, y = -v.g.rotation.y; v.under = { x: p.x, y: 0, z: p.z, yaw: y, pitch: 0, roll: 0 }; return { vis: v }; };
      shade(R, [car, ...parked].map(under), eye, { sky: scene.environment, env: 1, hemi: black, sun: black, dir: new THREE.Vector3(0, 1, 0), moon: 0, night: 0, head: 0 }, null);
    },
    mirror(cam, w, h) { // the room upside down, half size: everything the wet floor shows
      w >>= 1; h >>= 1; if (mrt.width !== w || mrt.height !== h) mrt.setSize(w, h); mcam.near = cam.near; mcam.far = cam.far; mcam.projectionMatrix.copy(cam.projectionMatrix); mcam.projectionMatrix.elements[9] *= -1; mcam.projectionMatrixInverse.copy(mcam.projectionMatrix).invert(); mcam.matrixWorld.copy(M).multiply(cam.matrixWorld).multiply(M); mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert();
      const P = cam.projectionMatrix.elements; U.size.value.set(.5 / w, .5 / h, w, h); U.near.value.set(cam.near, cam.far, 2 / P[5], P[5] / P[0]); floorO.visible = false; const tm = R.toneMapping, was = R.getRenderTarget(); R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(mrt); R.clear(); R.render(scene, mcam); R.setRenderTarget(was); R.toneMapping = tm; floorO.visible = true;
    },
  };
}
