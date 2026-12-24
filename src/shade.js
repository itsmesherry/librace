// Car shadows, worked out live from each car's own shape and the lights round it. Nothing here is a picture painted in advance.
import * as THREE from 'three';
import { drawn, at, clamp } from './sim.js';

// ---- the sun ----
// One shadow map holds two pictures side by side: 110 m of scenery, and the 16 m round the car being followed with only cars in it, 3.5 times finer.
// The scenery's picture leaves those cars out. Where the fine one sits travels in two numbers three.js already sends to every material: shadowIntensity and shadowRadius.
const WIDE = 110, NEAR = 16, C = THREE.ShaderChunk;
const swap = (k, a, b) => { const t = C[k].replace(a, b); if (t === C[k]) throw Error('three.js changed ' + k + ': the fine sun shadow no longer fits'); C[k] = t; };
swap('shadowmap_pars_fragment', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', 'varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ]; uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];');
swap('shadowmap_pars_fragment', /bool inFrustum[\s\S]*?return mix\( 1\.0, shadow, shadowIntensity \);/, `vec2 px = 1. / shadowMapSize; float phi = interleavedGradientNoise(gl_FragCoord.xy) * PI2;
  if (shadowCoord.x > 0. && shadowCoord.x < 1. && shadowCoord.y > 0. && shadowCoord.y < 1. && shadowCoord.z <= 1.) { shadow = 0.;
    for (int i = 0; i < 5; i++) shadow += .2 * texture(shadowMap, vec3(clamp(shadowCoord.xy + vogelDiskSample(i, 5, phi) * px, px, 1. - px) * vec2(2. / 3., 1.), shadowCoord.z)); }
  #if NUM_DIR_LIGHT_SHADOWS > 0
  shadowCoord.xyz -= directionalShadowMatrix[0][1].xyz * .038; // three.js looks 5 cm above the surface: from there a low sun would leave a gap between tyre and shadow
  vec2 f = (shadowCoord.xy - vec2(shadowIntensity, shadowRadius)) * ${(WIDE / NEAR).toFixed(4)} + .5;
  if (f.x > .01 && f.x < .99 && f.y > .01 && f.y < .99) { float s = 0.; for (int i = 0; i < 6; i++) s += texture(shadowMap, vec3((f + vogelDiskSample(i, 6, phi) * px * 2.6) * vec2(1. / 3., .5) + vec2(2. / 3., 0.), min(shadowCoord.z, .99999) - .00004)); shadow *= s / 6.; }
  #endif
  return shadow;`);
export function fineSun(light) { // { follow(car, all, scenery), done() }
  const sh = light.shadow, wide = sh.camera, fine = new THREE.OrthographicCamera(-NEAR / 2, NEAR / 2, NEAR / 2, -NEAR / 2, wide.near, wide.far), view = new THREE.Frustum(), m = new THREE.Matrix4(), v = new THREE.Vector3(), aim = sh.updateMatrices; let hero, cars = [], scenery, near = [], back = [];
  sh._viewportCount = 2; sh._frameExtents.set(1.5, 1); sh._viewports.push(new THREE.Vector4(1, 0, .5, .5));
  const set = (o, on) => { back.push([o, o.visible]); o.visible = on; }, lit = o => v.copy(o.position).applyMatrix4(wide.matrixWorldInverse);
  sh.updateMatrices = (...a) => { aim.apply(sh, a); if (!hero) return; const c = lit(hero.g).clone(); fine.position.set(c.x, c.y, 0).applyMatrix4(wide.matrixWorld); fine.quaternion.copy(wide.quaternion); fine.updateMatrixWorld(); view.setFromProjectionMatrix(m.multiplyMatrices(fine.projectionMatrix, fine.matrixWorldInverse));
    sh.intensity = c.x / WIDE + .5; sh.radius = c.y / WIDE + .5; near = cars.filter(o => o.g.visible && (lit(o.g), Math.max(Math.abs(v.x - c.x), Math.abs(v.y - c.y)) < NEAR / 2 - Math.max(o.L / 2, 1.5))); };
  sh.getFrustum = i => i ? view : sh._frustum;
  sh.getCamera = i => { if (!i) for (const o of near) set(o.g, false); else { for (const o of near) set(o.g, true); if (scenery) set(scenery, false); if (hero) for (const o of [hero.body, ...hero.wheels.map(w => w.hub)]) set(o, true); /* from the driver's seat your car is not drawn, but it still has a shadow */ } return i ? fine : wide; };
  return { follow(h, all, root) { hero = h; cars = all; scenery = root; }, done() { while (back.length) { const [o, on] = back.pop(); o.visible = on; } } };
}

// ---- headlights ----
// The six nearest cars' lamps, for the road and for smoke. beamP: the middle of the nose, and how bright; beamD: which way it points (x, z), how long the car is, and how bright its tail is; beamB: the car in front of the nearest one (how far ahead, how far to the side), which leaves a shadow on the road beyond.
const NB = 6, vec4s = () => ({ value: Array.from({ length: NB }, () => new THREE.Vector4()) });
export const BEAMS = { beamP: vec4s(), beamD: vec4s(), beamB: { value: new THREE.Vector2() } }, beamL = vec4s(); // beamL: half the gap between the lamps, in front and behind, and how much higher the tail lamps sit
const lampsOf = S => S.lit ||= (() => { // the middle of a car's own lamps, from its model: half the gap, height, place along the car; front, then tail
  const mid = (g, y0 = 9) => { const p = g.attributes.position, m = [0, 0, 0]; let n = 0; for (let i = 0; i < p.count; i++) y0 = Math.min(y0, p.getY(i)); for (let i = 0; i < p.count; i++) if (p.getY(i) < y0 + .6) { m[0] += Math.abs(p.getX(i)); m[1] += p.getY(i); m[2] += p.getZ(i); n++; } return m.map(v => v / n); };
  const { drl, lens, tlens, tail } = S.parts, a = [drl, lens].filter(Boolean).map(g => mid(g)), f = a[0] || [.66, .6, S.tail - S.L + .1], b = tlens || tail ? mid(tlens || tail) : [.66, .7, S.tail]; return [Math.max(...a.map(q => q[0]), a.length ? 0 : f[0]), f[1], f[2], ...b];
})();
export const BEAM = `uniform vec4 beamP[${NB}], beamD[${NB}]; uniform vec2 beamB; const vec3 HEADC = vec3(1., .93, .8), TAILC = vec3(1., .035, .012);
  float beamE(float x, float z){ float a = (abs(x) - .62 / (1. + z * .1)) / (1. + z * .09), v = x / (2.3 + z * .72), f = max(0., 1. - z / 150.); a = 1. + a * a; v = 1. + v * v; return f * (5.2 * smoothstep(2., 17., z) / (a * a * a * (1. + z * z * .0005)) + 2.1 * smoothstep(.4, 5., z) / (v * v * (1. + z * z * .0035))); } // what a pair of lamps puts on the road: two tongues that join and reach far ahead, over a wide fan. 15 m ahead it is brighter than the ground below a street lamp, as on a real road
  float beamCut(vec2 b, float x, float z){ return b.x > 0. ? 1. - smoothstep(b.x, b.x + 1.5, z) * (1. - smoothstep(.8, 1.15 + z * .012, abs(x * b.x / max(z, .1) - b.y))) * .92 : 1.; }`;
const NT = 12, amber = { value: Array.from({ length: NT }, () => new THREE.Vector4()) }; let lit = 0; // indicators alight this frame: where, and 1
export const BLINK = { clear() { lit = 0; for (const v of amber.value) v.w = 0; }, at(p) { if (lit < NT) amber.value[lit++].set(p.x, p.y, p.z, 1); } };
// The dazzle of a lamp that points at you: brightest dead ahead, gone from the side. Two lamps at each end of those same six cars, then the indicators.
export const glare = (() => { const g = new THREE.InstancedBufferGeometry(); g.instanceCount = NB * 4 + NT; g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...BEAMS, beamL, amber }, vertexShader: `${BEAM} uniform vec4 beamL[${NB}], amber[${NT}]; varying vec2 q; varying vec3 c; void main(){ if (gl_InstanceID >= ${NB * 4}) { vec4 P = amber[gl_InstanceID - ${NB * 4}], v = viewMatrix * vec4(P.xyz, 1.); float d = -v.z; q = position.xy; c = vec3(1., .36, .02) * smoothstep(260., 120., d); v.xy += q * (.16 + d * .0085); v.xyz *= 1. - min(.4, .5 / d); gl_Position = P.w < .5 ? vec4(2., 2., 2., 1.) : projectionMatrix * v; return; }
    int i = gl_InstanceID / 4, k = gl_InstanceID % 4; vec4 P = beamP[i], D = beamD[i], G = beamL[i]; float tail = k > 1 ? 1. : 0.; vec3 F = vec3(D.x, 0., D.y), w = P.xyz + vec3(-F.z, 0., F.x) * (k % 2 == 0 ? -1. : 1.) * mix(G.x, G.y, tail) - F * D.z * tail + vec3(0., G.z * tail, 0.), e = cameraPosition - w; float d = length(e), a = max(0., dot(e / d, F) * (1. - 2. * tail)), I = mix(P.w * a * a * a, D.w * a * smoothstep(9., 40., d) * .5, tail);
    q = position.xy; c = mix(HEADC, TAILC, tail) * I; vec4 v = viewMatrix * vec4(w, 1.); v.xy += q * mix(.42 + d * .017, .2 + d * .008, tail); v.xyz *= 1. - min(.4, .5 / d); gl_Position = I < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * v; }`,
    fragmentShader: 'varying vec2 q; varying vec3 c; void main(){ float r = dot(q, q), h = max(0., 1. - r); gl_FragColor = vec4(c * (exp(-r * 46.) * 9. + exp(-r * 9.) * .5 + h * h * .05), 1.); }' })); m.frustumCulled = false; m.renderOrder = 19; return m; })();
// For a road's own shader. All the light landing on a spot is added up first, then falls on it once; of all the lamps, the one that mirrors best in it does so, a long streak when it is wet. Paint sends your own light back to you, as road paint does.
export const CARLIGHTS = (paint, shine) => `{ float sum = 0., best = .002; vec2 way = vec2(0.), up = normalize(vW - cameraPosition.xz); vec4 lamp = vec4(0.); vec2 F2 = vec2(0.);
  for (int i = 0; i < ${NB}; i++) { vec4 D = beamD[i]; vec2 q = vW - beamP[i].xz; float z = dot(q, D.xy), x = q.y * D.x - q.x * D.y;
    if (z > 0.) { float e = beamP[i].w * beamE(x, z); if (i == 0) e *= beamCut(beamB, x, z) * (1. + ${paint} * 1.6); vec2 L = -normalize(q); sum += e; way += L * e; e = min(e, 1.4) * ${shine} * smoothstep(.75, .97, dot(L, up)); /* its mirror image must not burn a hole in the road */ if (e > best) { best = e; lamp = vec4(beamP[i].xyz, 1.); F2 = D.xy; } }
    else if (z < -D.z) { z += D.z; float e = D.w * ${(shine * 1.8).toFixed(3)} / ((1. + x * x / (2. + z * z * .2)) * (1. + z * z * .02)) * smoothstep(.75, .97, dot(-normalize(q + D.xy * D.z), up)); if (e > best) { best = e; lamp = vec4(beamP[i].xyz - vec3(D.x, 0., D.y) * D.z, 2.); F2 = D.xy; } } }
  vec3 N0 = nonPerturbedNormal, P = -vViewPosition; if (sum > .003) { vec3 K = normalize((viewMatrix * vec4(way.x / sum, .12, way.y / sum, 0.)).xyz + N0 * 1.1); reflectedLight.directDiffuse += HEADC * sum * max(0., dot(normal, K)) / dot(N0, K) * BRDF_Lambert(material.diffuseContribution${shine > .1 ? ' + .035' : ''}); } /* dry stone sends a little light back the way it came, however black the tar */
  if (lamp.w > 0.) { vec3 H = (viewMatrix * vec4(lamp.xyz, 1.)).xyz, F = (viewMatrix * vec4(F2.x, 0., F2.y, 0.)).xyz, R = cross(F, N0), rf = reflect(-geometryViewDir, N0); float t = dot(rf, F); t = dot(H - P, F) / (abs(t) < .02 ? .02 : t); IncidentLight lm; lm.visible = true; lm.direction = normalize(H + R * (dot(P + rf * t - H, R) < 0. ? -.62 : .62) - P); lm.color = (lamp.w > 1.5 ? TAILC : HEADC) * best / max(.03, dot(N0, lm.direction)); vec3 was = reflectedLight.directDiffuse; RE_Direct(lm, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); reflectedLight.directDiffuse = was; } }`;

// ---- the ground under each car ----
// How much of its light each bit of road loses to the car above it: from the sky (brighter one way than another), the sun and up to four lamps, each softening with distance.
// The sky's share needs a hundred rays or so but hardly changes, so each frame adds four to a running mean. Under a plain white sky it comes within .02 of the same car path traced in Blender.
// It also gains a little from the car's own tail lamps and nitro. The answer multiplies the road, after the road is drawn but before any car, so it can never lie on a tyre.
// The car is known by its top and its underside at every spot seen from above, so its shadow lifts, tilts, spreads and swings round exactly as it does.
const AW = 512, AH = 704, EDGE = 3.2, NX = 8, NZ = 12;
const CELLS = [...[0, 1].map(i => [i * 256, 0, 256, 352]), ...[0, 1, 2, 3].map(i => [i * 128, 352, 128, 176]), ...Array.from({ length: 16 }, (_, i) => [(i % 8) * 64, 528 + (i >> 3) * 88, 64, 88])]; // the nearer a car, the finer its picture
const target = o => new THREE.WebGLRenderTarget(AW, AH, { type: THREE.HalfFloatType, depthBuffer: false, ...o }), atlas = target({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 }), heaven = target({ minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), flatCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Scene(), skies = new THREE.Scene(), quad = new THREE.PlaneGeometry(2, 2), old = new THREE.Color();
export const shadeM = new THREE.MeshBasicMaterial({ map: atlas.texture, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false, toneMapped: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor });
const V = [96, 192], outline = new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: 'varying float y; void main(){ y = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y, -y, 0., 1.); }' });
function volume(R, S) { // r: the bodywork's top, g: minus its underside. Outside the car the top lies below the underside: nothing there
  const s = new THREE.Scene(), hw = S.W / 2 + .5, hl = S.L / 2 + .5, zc = S.tail - S.L / 2, t = new THREE.WebGLRenderTarget(...V, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cam = new THREE.OrthographicCamera(-hw, hw, hl, -hl, 0, 20); let H = 0;
  for (const g of Object.values(S.parts)) { s.add(new THREE.Mesh(g, outline)); g.computeBoundingBox(); H = Math.max(H, g.boundingBox.max.y); }
  s.add(new THREE.Mesh(new THREE.BoxGeometry(S.W - .3, .2, S.L - .7).translate(0, .28, zc), outline)); // a floor: some models are open underneath
  cam.position.set(0, 10, zc); cam.up.set(0, 0, 1); cam.lookAt(0, 0, zc); cam.updateMatrixWorld();
  const was = R.getRenderTarget(), a = R.getClearAlpha(); R.getClearColor(old); R.setClearColor(new THREE.Color(-.3, -1.6, 0), 1); R.setRenderTarget(t); R.clear(); const auto = R.autoClear; R.autoClear = false; R.render(s, cam); R.autoClear = auto; R.setRenderTarget(was); R.setClearColor(old, a);
  return { t: t.texture, box: new THREE.Vector4(hw, zc, hl, H + .1), wheel: S.wheel || S.parts.trim && S.L < 5.6 ? new THREE.Vector4(...S.axles, ...S.tw) : new THREE.Vector4(99, 99, 0, 0) };
}
const GLSL = `precision highp float; varying vec2 vUv; uniform sampler2D vol; uniform vec4 box, wheel, lampP[4], lampC[4]; uniform mat4 toCar; uniform mat3 toWorld; uniform vec3 sus, hemiE, sunE, sunD, tail; uniform vec2 area, beam; uniform samplerCube sky; uniform float envE, size, moon, share; uniform ivec3 ray; uniform int steps;
  vec3 from(vec3 d){ return hemiE + envE * textureLod(sky, toWorld * d, log2(float(textureSize(sky, 0).x)) - 3.).rgb; }`; // from: the sky's light from one side
const OPEN = `float inside(vec3 q, float r){ // how deep in the car q is, in metres, blurred over r
    float y = q.y - sus.x + q.z * sus.y - q.x * sus.z; vec2 h = textureLod(vol, vec2(-q.x, q.z - box.y) / (2. * box.xz) + .5, log2(max(r * 32., 1.))).rg;
    vec2 w = vec2(abs(q.z - wheel.x) < abs(q.z - wheel.y) ? vec2(wheel.x, wheel.z) : vec2(wheel.y, wheel.w)); return max(min(h.x - y, y + h.y), min(.345 - length(vec2(q.y - .341, q.z - w.x)), .13 - abs(abs(q.x) - w.y))); }
  float open(vec3 p, vec3 d, float far, float spread, int n, float at){ // how much of a light 'spread' wide is still seen from p
    d += 1e-5; vec3 a = (vec3(-box.x, -.4, box.y - box.z) - p) / d, b = (vec3(box.x, box.w, box.y + box.z) - p) / d, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(min(hi.x, hi.y), min(hi.z, far)), m = 0.; if (t1 <= t0) return 1.;
    for (int i = 0; i < n; i++) { float u = (float(i) + at) / float(n), t = mix(t0, t1, u * mix(u, 1., min(t0, 1.))), r = max(t * spread, .012); m = max(m, smoothstep(-r, r * .5, inside(p + d * t, r))); if (m > .99) return 0.; } return 1. - m; }`;
const SPOT = 'vec3 p = vec3((vUv.x - .5) * 2. * area.x, 0., (vUv.y - .5) * 2. * area.y + box.y), o = (toCar * vec4(p, 1.)).xyz; mat3 T = mat3(toCar);';
const HEAVEN = `${GLSL} ${OPEN} void main(){ ${SPOT} vec3 amb = vec3(0.), left = vec3(0.);
    for (int i = 0; i < ray.y; i++) { float k = float(ray.x + i), a; vec2 u = fract(vec2(.7548777, .5698403) * k + .5); a = u.y * 6.2831853; vec3 d = vec3(vec2(cos(a), sin(a)) * sqrt(u.x), sqrt(1. - u.x)).xzy, e = from(d); amb += e; left += e * open(o, T * d, 1e4, .06, ray.z, fract(k * .618034)); }
    gl_FragColor = vec4(left / amb, share); }`;
const FRAG = `${GLSL} ${BEAM} uniform sampler2D heaven; varying vec3 amb; ${OPEN} void main(){ ${SPOT} vec3 all = amb, lit = amb * texelFetch(heaven, ivec2(gl_FragCoord.xy), 0).rgb;
    if (sunE.r > 0.) { float s = open(o, T * sunD, 1e4, .006, moon > 0. ? steps : min(steps, 8), .5); lit += sunE * s; all += sunE * max(s, moon); } // by day its shadow is already on the road: here it only thins the others out
    for (int i = 0; i < 4; i++) { vec3 q = lampP[i].xyz - p, e = lampC[i].rgb * pow(1. + dot(q.xz, q.xz) / lampP[i].w, -lampC[i].w); if (e.r < .01 * all.r) continue; float D = length(q); all += e; lit += e * open(o, T * (q / D), D, size / D, steps, .5); }
    if (beam.x > 0. && p.z < beam.y) { vec3 e = HEADC * beam.x * beamE(p.x, beam.y - p.z); all += e; lit += e; }
    for (float s = -1.; s < 2.; s += 2.) { vec3 q = o - vec3(s * box.x * .42, .72, tail.x); float D = length(q); lit += vec3(1., .035, .02) * tail.y * abs(q.y) / (D * D * D) * smoothstep(-.1, .6, q.z / D); }
    { vec3 q = o - vec3(0., .4, tail.x + .5); float D = length(q); lit += vec3(.10, .28, 1.) * tail.z * abs(q.y) / (D * D * D); }
    vec2 g = smoothstep(vec2(.5), vec2(.40), abs(vUv - .5)); gl_FragColor = vec4(mix(vec3(1.), lit / all, g.x * g.y), 1.); }`;
const VERT = `${GLSL.replace('precision highp float;', '')} uniform vec4 cell; varying vec3 amb; void main(){ vUv = uv; amb = vec3(0.); for (int i = 0; i < 32; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + .5) / 32.); amb += from(vec3(r * cos(a), sqrt(1. - r * r), r * sin(a))) / 32.; } gl_Position = vec4(cell.xy + position.xy * cell.zw, 0., 1.); }`;
const E = new THREE.Euler(0, 0, 0, 'YXZ'), qt = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at3 = new THREE.Vector3(), W = new THREE.Matrix4(), WI = new THREE.Matrix4(), ix = []; for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
export function patch() { // the piece of road one car's shadow falls on: a grid that follows every rise and dip
  const n = (NX + 1) * (NZ + 1), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(ix);
  const o = new THREE.Mesh(g, shadeM); o.frustumCulled = o.matrixWorldAutoUpdate = false; // it lies in the world, however its car may fly
  const uniforms = { cell: { value: new THREE.Vector4() }, vol: { value: null }, box: { value: null }, wheel: { value: null }, toCar: { value: new THREE.Matrix4() }, toWorld: { value: new THREE.Matrix3() }, sus: { value: new THREE.Vector3() }, hemiE: { value: new THREE.Color() }, sunE: { value: new THREE.Color() }, sunD: { value: new THREE.Vector3() }, tail: { value: new THREE.Vector3() }, area: { value: new THREE.Vector2() }, beam: { value: new THREE.Vector2() }, sky: { value: null }, envE: { value: 0 }, size: { value: .35 }, moon: { value: 0 }, ray: { value: new THREE.Vector3() }, steps: { value: 8 }, share: { value: 1 }, heaven: { value: heaven.texture }, lampP: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 9, 0, 1)) }, lampC: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) } };
  const tile = (fragmentShader, transparent) => { const m = new THREE.Mesh(quad, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent, vertexShader: VERT, fragmentShader, uniforms })); m.frustumCulled = false; return m; };
  o.tile = tile(FRAG, false); o.sky = tile(HEAVEN, true); o.dispose = () => { g.dispose(); for (const m of [o.tile, o.sky]) { m.material.dispose(); m.removeFromParent(); } }; return o;
}
let turn = 0;
// cars: [{ vis, sun (share of it that reaches the car), burn, brk }], light: { sky, env, hemi, sun, dir, night, head, lamps(x, z) }, path: null on a flat floor. A car's 'under' says where on the road it is (game.js, place).
export function shade(R, cars, eye, light, path) {
  turn++; for (const c of cars) c.far = c.vis.g.position.distanceToSquared(eye); cars.sort((a, b) => a.far - b.far); let next = 0; for (let i = cars.length; i < NB; i++) BEAMS.beamP.value[i].w = BEAMS.beamD.value[i].w = 0;
  cars.forEach(c => { const k = Math.min(CELLS.length - 1, Math.max(next, c.far > 1800 ? 6 : c.far > 200 ? 2 : 0)); next = k + 1; // which picture: fine ones only for cars close by
    const { vis: v } = c, o = v.blob, u = v.under, S = v.shell, cell = CELLS[k], U = o.tile.material.uniforms, hx = S.W / 2 + EDGE, hz = S.L / 2 + EDGE, zc = S.tail - S.L / 2, cs = Math.cos(u.yaw), sn = Math.sin(u.yaw), P = o.geometry.attributes.position, T = o.geometry.attributes.uv, fresh = o.cell !== cell;
    const q = path && 1 / (1 - u.d * at(path.k, u.s)), bend = path && at(path.k, u.s) / 2; let i = 0;
    for (let b = 0; b <= NZ; b++) for (let a = 0; a <= NX; a++, i++) { const x = (a / NX - .5) * 2 * hx, z = (b / NZ - .5) * 2 * hz + zc, ahead = -z * u.c - x * u.n, side = x * u.c - z * u.n; P.setXYZ(i, u.x + x * cs - z * sn, path ? drawn(path, u.s + ahead * q, u.d + side - bend * ahead * ahead) + .012 : u.y + .012, u.z + x * sn + z * cs); if (fresh) T.setXY(i, (cell[0] + a / NX * cell[2]) / AW, (cell[1] + b / NZ * cell[3]) / AH); }
    P.needsUpdate = true; if (fresh) { T.needsUpdate = true; o.cell = cell; } if (o.tile.parent !== sheet) { sheet.add(o.tile); skies.add(o.sky); }
    if (!(o.sky.visible = o.tile.visible = fresh || k < 2 || (turn + k) % (k < 6 ? 2 : 4) === 0)) return;
    const M = S.vol ||= volume(R, S); U.vol.value = M.t; U.box.value = M.box; U.wheel.value = M.wheel; U.cell.value.set((cell[0] + cell[2] / 2) / AW * 2 - 1, (cell[1] + cell[3] / 2) / AH * 2 - 1, cell[2] / AW, cell[3] / AH); U.steps.value = k < 2 ? 16 : k < 6 ? 10 : 6; U.area.value.set(hx, hz);
    const rays = fresh ? 32 : 4, high = v.g.position.y - u.y, still = Math.abs(u.x - o.x) + Math.abs(u.z - o.z) < 1e-4; U.ray.value.set(fresh ? o.seen = 0 : o.seen % 4096, rays, 8); U.share.value = fresh ? 1 : Math.max(rays / (o.seen + rays), Math.min(.5, (still ? .004 : .07) + Math.abs(high - o.high) * 5)); // a jump or a landing shows at once, a parked car settles to a perfect picture
    o.seen += rays; o.high = high; o.x = u.x; o.z = u.z;
    W.compose(at3.set(u.x, u.y, u.z), qt.setFromEuler(E.set(u.pitch, -u.yaw, u.roll)), one); WI.copy(W).invert(); U.toWorld.value.setFromMatrix4(W); v.g.updateMatrix(); U.toCar.value.copy(v.g.matrix).invert().multiply(W); U.sus.value.set(v.body.position.y, v.body.rotation.x, v.body.rotation.z);
    U.sky.value = light.sky; U.envE.value = light.env; U.hemiE.value.copy(light.hemi); U.sunD.value.copy(light.dir).transformDirection(WI); U.sunE.value.copy(light.sun).multiplyScalar(Math.max(0, U.sunD.value.y) * (c.sun ?? 0)); U.tail.value.set(S.tail, light.night * (c.brk > .05 ? 1.1 : .22), (c.burn || 0) * (.25 + light.night) * 1.6); U.moon.value = light.moon; U.beam.value.set(light.night, S.tail - S.L);
    if (k < NB) { const p = BEAMS.beamP.value[k], d = BEAMS.beamD.value[k], b = BEAMS.beamB.value, fx = Math.sin(u.yaw), fz = -Math.cos(u.yaw); const l = lampsOf(S); beamL.value[k].set(l[0], l[3], l[4] - l[1], 0); at3.set(0, l[1], l[2]).applyMatrix4(v.g.matrixWorld); p.set(at3.x, at3.y, at3.z, light.night * (c.out ? 0 : light.flood ? .3 : 1)); /* under stadium lights the eye hardly sees a headlamp */ d.set(fx, fz, l[5] - l[2], light.night * (c.brk > .05 ? 1 : .22)); if (!k) b.set(0, 0); // whoever is in the way
      if (!k) for (const o of cars) if (o !== c) { const g = o.vis.g.position, dx = g.x - at3.x, dz = g.z - at3.z, z = dx * fx + dz * fz - o.vis.shell.L / 2, x = dz * fx - dx * fz; if (z > .5 && z < 70 && Math.abs(x) < 1 + z * .12 && (!b.x || z < b.x)) b.set(z, x); } }
    const near = light.lamps?.(u.x, u.z) || []; for (let i = 0; i < 4; i++) { const l = near[i], p = U.lampP.value[i], q = U.lampC.value[i], vp = v.lamps.P.value[i], vc = v.lamps.C.value[i]; if (!l || light.flood) vc.set(0, 0, 0, 1); else { vp.set(l.x, l.y, l.z, l.h2); vc.set(...l.c, l.q); } if (!l) { q.set(0, 0, 0, 1); continue; } at3.set(l.x, l.y, l.z).applyMatrix4(WI); p.set(at3.x, at3.y, at3.z, l.h2); q.set(...l.c, l.q); U.size.value = l.r; }
  });
  for (const s of [sheet, skies]) for (const o of s.children) if (!cars.some(c => c.vis.blob.tile === o || c.vis.blob.sky === o)) o.visible = false;
  const was = R.getRenderTarget(), auto = R.autoClear; R.autoClear = false; R.setRenderTarget(heaven); R.render(skies, flatCam); R.setRenderTarget(atlas); R.render(sheet, flatCam); R.setRenderTarget(was); R.autoClear = auto;
}
