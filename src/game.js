import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePost } from './post.js';
import { CARS, STAGES, LANE, WALL, clamp, lerp, noise, smooth, ease, pull, follow, buildPath, stand, sample, height, at, newCar, stepCar, steerTo, assist, tooFast, brakeHelp, autopilot, collide, curveSpeed, crash, vs } from './sim.js';
import { buildWorld, MOODS, STORM, stormy, MIRROR } from './world.js';
import { PASS } from './grass.js';
import * as K from './career.js';
import { field, driveRival } from './rivals.js';
import { recorder, record, pack, unpack, replay, behind } from './ghost.js';
import { tape, film, cut, show as rewind, jump, director } from './replay.js';
import { menus } from './menu.js';
import { makeHud } from './hud.js';
import { makeGarage } from './garage.js';
import { shade, fineSun, glare, BLINK } from './shade.js';
import { smoke, smokeU, puff, clearSmoke } from './smoke.js';
import { still, put } from './rewind.js';
import { makeCar, makeCockpit, parked, SHELL_LEN, carMats, carSun, carDisc, carRain, reflect, resetReflect } from './cars.js';
import { initAudio, driveAudio, musicTick, sfx, audio, bang } from './audio.js';

const $ = id => document.getElementById(id), MPH = 2.237, START = 60, HZ = 1 / 120;
const show = (id, on) => $(id).classList.toggle('hide', !on);
const fmt = t => `${t / 60 | 0}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let store = {}; try { store = JSON.parse(localStorage.cb || '{}') || {}; } catch { } /* a damaged save must not stop the game */ const save = () => { try { localStorage.cb = JSON.stringify(store); } catch { const g = Object.keys(store.ghosts || {}); if (!g.length) return; delete store.ghosts[g[0]]; save(); } }; // storage full: the oldest ghost goes, never the career
const COLORS = [0xd81e12, 0xf2b705, 0x0f3f8f, 0x0c5b3c, 0xe4e6e8, 0x17181c, 0x5a1670];

const career = Object.assign(K.fresh(), store.career), set = Object.assign({ master: 8, music: 6, sfx: 10, kmh: 0, shake: 10, quality: 1, rumble: 1 }, store.set); store.career = career; store.set = set;
for (const { id, mine, price, tier } of CARS) if (mine) { K.PRICE[id] = price; K.TIER[id] = tier; if (!career.own.includes(id)) career.own.push(id); } career.own = career.own.filter(id => K.carById(id) >= 0); // private cars are simply yours, and a save outlives the folder they came in
const volumes = () => { audio.volMaster = set.master / 10; audio.volMusic = set.music / 10; audio.volSfx = set.sfx / 10; }; volumes();
const speed = v => Math.abs(v) * (set.kmh ? 3.6 : MPH) | 0, unit = () => set.kmh ? 'km/h' : 'mph';

// ---- renderer ----
const R = new THREE.WebGLRenderer({ canvas: $('c'), powerPreference: 'high-performance' });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.AgXToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .12, 5000), pmrem = new THREE.PMREMGenerator(R);
const sunL = new THREE.DirectionalLight(0xffffff, 3), hemi = new THREE.HemisphereLight(); scene.add(sunL, sunL.target, hemi);
sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048); Object.assign(sunL.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 420 }); sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .05;
const head = new THREE.SpotLight(0xfff0d0, 0, 130, .5, .6, 1.2); scene.add(head, head.target);
const post = makePost(R);
let budget = 2.25e6, road = ''; // pixels drawn; an M1 Air holds 60 with this
const fit = () => road + set.quality, cap = (k = store.fit?.[fit()] ?? .76) => Math.min(devicePixelRatio, set.quality > 1 ? 2 : 1.5, Math.sqrt(budget * k * [.7, 1, 1.45][set.quality] / (innerWidth * innerHeight))); let ratio = cap(); // fit: the share of the budget this Mac kept up with on that road last time; a road never driven starts a little soft, not stuttering
function resize() { R.setPixelRatio(Math.min(devicePixelRatio, 1.78)); /* the last pass runs at screen resolution, the scene at 'ratio' */ R.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth * ratio | 0, innerHeight * ratio | 0); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', () => { ratio = cap(); resize(); }); resize();
const mirrorRT = new THREE.WebGLRenderTarget(512, 144, { type: THREE.HalfFloatType }), mirrorCam = new THREE.PerspectiveCamera(17, 512 / 144, .5, 900);
const cockpit = makeCockpit(mirrorRT, MIRROR); cockpit.g.visible = false;

// ---- smoke + skids ----
scene.add(smoke, glare);
const SN = 700, sp = new Float32Array(SN * 12), sg = new THREE.BufferGeometry(); let si = 0; { const ix = []; for (let i = 0; i < SN; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); sg.setIndex(ix); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); }
const skids = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x050505, blending: THREE.CustomBlending /* with the road, before the cars: a mark never lies on a tyre */, opacity: .34, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); skids.frustumCulled = false; skids.renderOrder = 1; scene.add(skids);
function skid(e, side, x, y, z, h) { const w = .09, a = [x - Math.cos(h) * w, y, z - Math.sin(h) * w, x + Math.cos(h) * w, y, z + Math.sin(h) * w], k = 'sk' + side; if (e[k]) { sp.set([...e[k], ...a], si * 12); si = (si + 1) % SN; sg.attributes.position.needsUpdate = true; } e[k] = a; }

// Speed gates: a lit arch over the road, five of them in one draw.
const arch = (() => { const b = (w, h, d, x, y) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0), W = WALL + .7, g = mergeGeometries([b(.5, 7, .5, -W, 3.5), b(.5, 7, .5, W, 3.5), b(W * 2 + .5, .9, .6, 0, 7)]), lit = mergeGeometries([b(W * 2 - 1, .16, .7, 0, 6.45), b(.16, 6, .7, -W + .3, 3), b(.16, 6, .7, W - .3, 3)]); const all = mergeGeometries([g, lit], true); return new THREE.InstancedMesh(all, [new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: .6 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.7, .5) })], 5); })(), archO = new THREE.Object3D(); arch.visible = arch.frustumCulled = false; scene.add(arch);

// ---- options ----
const OPTS = { traffic: ['Traffic', ['One way', 'Two way', 'None']], level: ['Rivals', ['Easy', 'Normal', 'Hard']], assist: ['Steering help', ['On', 'Off']], brake: ['Auto braking', ['Off', 'On']], kind: ['Event', ['Race', 'Time trial', 'Knockout', 'Style run', 'Hunt', 'Speed gates']] };
const opt = Object.assign({ traffic: 0, level: 1, assist: 0, brake: 0, kind: 0 }, store.opt);
// The rules of the event being driven: a quick race built from the options, or a career event.
let rule; const quick = () => { const type = ['race', 'trial', 'knockout', 'style', 'hunt', 'speed'][opt.kind] || 'race'; return { type, st: stI, mood: moodI, level: opt.level, traffic: STAGES[stI].points || type === 'trial' || type === 'speed' ? 2 : type === 'style' && opt.traffic === 2 ? 0 : opt.traffic, n: ['race', 'knockout', 'hunt'].includes(type) ? 5 : 0 }; }, oneWay = () => rule.traffic !== 1;
// ---- state ----
let stI = STAGES[store.st] ? store.st : 0, moodI = store.mood ?? 0, carI = CARS[store.car] ? store.car : 0, paint = store.paint ?? CARS[carI].color, rivals = [], nos = .5, burn = 0, mode = 'menu', world, path, buzz = 0, me, traffic = [], all = [];
let time = 0, clock = 0, count = 0, view = store.view || 0, shake = 0, tunnelMix = 0, endCam = 0, storm = { t: 0, next: 5, at: -9, km: 1, boom: 0, twice: .1, show: 0 }, muted = false, look = 0, wrong = 0;
const camP = new THREE.Vector3(), tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), Q = {}, keys = {};
const camR = { x: 0, v: 0 }, camA = { x: 0, v: 0 }, camF = { x: 58, v: 0 }; let hitT = -9, held = 0, airT = 0, placeWas = -1, slo = 1, finC = null, camH = 0, tow = 0, launch = 0, press = 9, out = 0, chain = { p: 0, m: 1, t: 0 }, score = 0, gate = 0, gates = [], lapT = 0, laps = [], rec, ghost = null, reel = tape(), play = null, ending = null, away = false, orbitA = 0, photo = null, dmg = 0, headK = 1, past = [], rew = null, spare = 3, calm = 0;
const moods = i => MOODS[STAGES[i].look || STAGES[i].id];
rule = quick();
const panel = makeHud({ $, set }), goal = { textContent: '' }; let feedT = 0;
const feed = (t, s = 3) => { if (feedT > 1.4) return; panel.feed(t, s); feedT = s; }; // one quiet line about the rivals
const say = (t, sub = '', s = 1.6) => panel.say(t, sub, s, /^(WRECKED|CHAIN LOST)$/.test(t));

let loaded = '', envRT; function loadStage(i, mood = 0) {
  const key = [i, mood, oneWay()].join(); stI = i; moodI = mood; if (key === loaded) return; loaded = key; road = `${i}.${mood}.`; const st = STAGES[i];
  budget = { pass: st.snowline ? 1.7e6 : 1.85e6, mesa: 2e6, coast: 2.05e6 }[st.id] || 2.25e6; ratio = cap(); resize(); resetReflect(); if (world) { scene.remove(world.root); world.dispose(); }
  path = buildPath(st); world = buildWorld(st, path, oneWay(), mood, parked); scene.add(world.root); post.tv = world.tv; const T = world.T; post.recall = T.wet > .3 && !T.snow || T.mirror > .5 || T.shaft > 0 || !!world.river; if (T.rain) { budget *= .86; ratio = cap(); resize(); } // drops, spray and mirrors cost more
  scene.fog = new THREE.FogExp2(T.fog, T.fogD); sunL.color.set(T.sun); sunL.intensity = T.sunI; sunL.castShadow = !T.night; { const m = st.look === 'timber' ? 1408 : 2048, sh = sunL.shadow; /* a wall of firs fills the shadow map many times over */ if (sh.mapSize.x !== m) { sh.mapSize.set(m, m); sh.map?.dispose(); sh.map = null; } } hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2]; R.toneMappingExposure = T.exposure;
  const now = world; skylight(st); world.far?.then(() => { if (world === now) skylight(st); }); // once more when the mountains are in
  head.intensity = T.night ? 420 : 0; grade();
  sp.fill(0); sg.attributes.position.needsUpdate = true;
}
function skylight(st) { // what paint and glass mirror: the sky, its mountains, the ground's colour below
  const T = world.T, es = new THREE.Scene(), fl = new THREE.Mesh(new THREE.SphereGeometry(3400, 16, 8, 0, 7, Math.PI / 2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.hemi[1]).multiplyScalar(T.night ? .4 : .7), side: THREE.BackSide })); es.add(world.dome, fl);
  if (T.night && st.id === 'city' && !st.look) for (let q = 0; q < 14; q++) { const b = new THREE.Mesh(new THREE.BoxGeometry(260, 90, 260), new THREE.MeshBasicMaterial({ color: new THREE.Color([0xffb060, 0x30a0ff, 0xff3080][q % 3]).multiplyScalar(3) })); b.position.set(Math.cos(q * .45) * 1800, 260 + q % 4 * 200, Math.sin(q * .45) * 1800); es.add(b); }
  world.dome.position.set(0, 0, 0); envRT?.dispose(); envRT = pmrem.fromScene(es, 0, 1, 6000, { size: 512 }); scene.environment = envRT.texture; world.root.add(world.dome); es.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); scene.environmentIntensity = T.env;
}
function grade() { // how the camera sees this road
  const T = world.T, U = post.U; U.lens.value.y = 0; carDisc.value = T.sunI >= 2 ? 1 : T.night && !T.rain ? .15 : .02; carMats.lamp.emissiveIntensity = T.night ? 5 : .9; U.bloom.value = T.night ? .16 : .07; U.rays.value = T.rays; U.tint.value.set(...(T.tint || [1, 1, 1])); U.leaf.value = T.snow || T.night || world.mesa ? 0 : .16; U.film.value.set(...(T.snow ? [.45, .45, 1.12, 0] : T.night ? [.65, .45, 1.12, .1] : T.sunI < 2 ? [.55, .35, 1.12, .2] : world.mesa ? [.7, .45, 1, .1] : [.8, .5, 1.1, .2])); /* film: colour kept in bright light, contrast, colour, lift for weak colours */
}
// Everything on the road is drawn once, seen or not, while the loading screen is still up: no shape or shader is met for the first time in the middle of a race.
let warm = ''; function warmUp() { const k = loaded + '|' + carI; if (k === warm) return; warm = k; const back = []; scene.traverse(o => { if (!o.isLight && o !== scene) { back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; } }); post.render(scene, cam); for (const [o, v, c] of back) { o.visible = v; o.frustumCulled = c; } }
function drop(e) { e.vis.g.removeFromParent(); e.vis.dispose(); }
function add(e, type, color, light, finish) { e.vis = makeCar(type, color, light, finish); e.L = e.vis.L; e.W = e.vis.W ?? (type === 'truck' ? 2.4 : 1.9); e.type = type; scene.add(e.vis.g); all.push(e); return e; }
const TC = [0x8b1e1e, 0x1f3d66, 0xd9dad5, 0x3b3f44, 0x6b7c5a, 0xb9a06a, 0x101216, 0x7c8894];
const TT = ['sedan', 'hatch', 'van', 'sedan', 'truck', 'hatch', 'bus'], ghostM = new THREE.ShaderMaterial({ transparent: true, // brightest where the bodywork turns away, so its shape and angle read at a glance
  vertexShader: 'varying vec3 n, v; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -m.xyz; gl_Position = projectionMatrix * m; }',
  fragmentShader: 'varying vec3 n, v; void main(){ float f = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6); gl_FragColor = vec4(mix(vec3(.12, .5, .85), vec3(.8, 1.3, 1.6), f), .3 + .6 * f); }' });
function setup() { // place everything for the menu or a race
  ratio = cap(); resize();
  play = rew = null; past = []; spare = 3; calm = 0; reel = tape(); ghost = null; rec = recorder(); score = tow = launch = out = dmg = held = airT = 0; placeWas = -1; slo = 1; finC = null; feedT = 0; panel.clear(); goal.textContent = ''; press = 9; chain = { p: 0, m: 1, t: 0 }; if (me) me.vis.g.remove(cockpit.g); all.forEach(drop); all = []; traffic = [];
  const ci = carI, id = CARS[ci].id, wet = world.T.grip, race = mode !== 'menu', sp0 = q => ({ ...q, grip: q.grip * wet, wet });
  me = add(newCar(K.tuned(CARS[ci], career.up[id], wet), START, LANE[0]), id, paint, false, store.finish); me.name = 'You'; me.st = { start: 0, drift: 0, near: 0, tow: 0, lead: 0, clean: 0, nitro: 0, air: 0 }; me.auto = !store.manual; me.vis.g.add(cockpit.g); cockpit.g.position.set(...me.vis.shell.eye);
  rivals = race ? field(rule, { car: ci, up: career.up[id], wet, paint, path }) : []; for (const r of rivals) add(r, r.spec.id, r.color, true);
  if (race) {
    for (let i = 0; i < [14, 20, 0][rule.traffic]; i++) { const type = TT[i % TT.length], e = add({ v: 24, s: 0, d: 0, dir: 1, y: null, gy: 0, wreck: 0, yaw: 0, mass: type === 'truck' || type === 'bus' ? 3 : type === 'van' ? 1.5 : 1 }, type, TC[i % 8], true); traffic.push(e); spawn(e, 330 + i * 60); }
    const g = rule.type === 'trial' && store.ghosts?.[bestKey()]; if (g) { const c = CARS[g.car] || CARS[0]; ghost = add({ ...newCar(c, START, LANE[0]), ghost: unpack(g.r) }, c.id, 0xffffff, true); const { flame, mats } = ghost.vis; ghost.vis.g.traverse(o => { if (o.isMesh) { o.castShadow = false; if (o.material === mats.lens || o.material === mats.tlens) o.scale.setScalar(0); if (o !== flame && o.material !== mats.tail) o.material = ghostM; } }); } // see-through, but its brake lights and nitro burn
  }
  gate = lapT = 0; gates = []; laps = []; if (rule.type === 'hunt' && race) { me.s = -999; for (let i = 0; i < 1200; i++) { time = i / 120; for (const r of rivals) driveRival(r, { ...grid, me, all, rivals, path, time, racing: true, feed() { } }, 1 / 120); } for (const r of rivals) { r.ev.length = 0; r.done = 0; } me.s = START; }
  arch.visible = race && rule.type === 'speed'; if (arch.visible) K.GATES.forEach((g, i) => { const q = sample(path, path.finish * g, 0); archO.position.set(q.x, q.y, q.z); archO.rotation.y = -q.h; archO.updateMatrix(); arch.setMatrixAt(i, archO.matrix); arch.instanceMatrix.needsUpdate = true; });
  time = burn = 0; hitT = -9; nos = .5; me.top = me.near = 0; count = 3.6; me.dist = 0; camH = at(path.h, me.s); camP.set(0, 0, 0); shake = 0;
  for (const e of all) place(e, 0);
}
function spawn(e, ahead) {
  for (let i = 0; i < 8; i++) { e.s = me.s + ahead + i * 45; e.dir = oneWay() || Math.random() < .5 ? 1 : -1; e.d = (oneWay() && Math.random() < .5 ? -1 : e.dir) * LANE[Math.random() * 2 | 0]; e.pg = null; if (!traffic.some(o => o !== e && Math.abs(o.s - e.s) < 28 && Math.abs(o.d - e.d) < 3)) break; }
  e.lane = e.to = e.d; e.sig = 0; e.cruise = (oneWay() ? 27 : 21) + Math.random() * 8 - (e.type === 'truck' ? 3 : 0); e.v = e.cruise; e.wreck = 0; e.yaw = 0; e.vis.g.visible = e.s < path.length - 60; e.dead = !e.vis.g.visible;
}

// ---- input ----
const pad = () => navigator.getGamepads?.().find(Boolean); let padWas = [];
const K1 = k => keys[k] ? 1 : 0, KD = (...k) => k.some(q => keys[q]) ? 1 : 0;
addEventListener('keydown', e => {
  if (e.metaKey) { for (const k in keys) delete keys[k]; return; } /* macOS never reports keys let go while Cmd is down */ if (/Arrow|Space|Tab/.test(e.code) && mode !== 'pause' && mode !== 'end') e.preventDefault(); keys[e.code] = 1; if (e.repeat) { if (/Space|Enter/.test(e.code)) e.preventDefault(); return; } /* a held handbrake must not press the results button */ initAudio();
  const c = e.code;
  if (c === 'KeyM') { audio.music = !audio.music; if (mode !== 'menu') say(audio.music ? 'MUSIC ON' : 'MUSIC OFF', '', .8); }
  if (UI.key(c, e)) return;
  if (c === 'Escape' || c === 'KeyP') return pause();
  if (mode === 'count' && /ArrowUp|KeyW/.test(c)) press = count;
  act(c);
});
addEventListener('keyup', e => delete keys[e.code]); addEventListener('blur', () => { away = true; for (const k in keys) delete keys[k]; if (mode === 'race' || mode === 'count') pause(); }); addEventListener('focus', () => { away = false; });
addEventListener('pointermove', e => { if (e.buttons & 1 && (mode === 'menu' || photo)) { orbitA += e.movementX * .006; if (photo) photo.p = clamp(photo.p + e.movementY * .004, -.05, 1.2); } }); addEventListener('wheel', e => { if (photo) photo.r = clamp(photo.r * (1 + e.deltaY * .001), 2.6, 22); });
function rumble(a, ms) { if (set.rumble) pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(a, 0, 1), weakMagnitude: clamp(a * .7, 0, 1) }); }
function act(c) {
  if (c === 'KeyC') { view = store.view = (view + 1) % 3; save(); } if (c === 'KeyH') { sfx.horn(); for (const t of traffic) if (t.dir > 0 && t.s > me.s && t.s < me.s + 60 && Math.abs(t.d - me.d) < 2 && !t.sig && clear(t, other(t))) { t.to = other(t); t.sig = .5; } }
  if (c === 'KeyT') { me.auto = !me.auto; store.manual = !me.auto; save(); say(me.auto ? 'AUTOMATIC' : 'MANUAL', me.auto ? '' : 'E up, Q down', 1); }
  if (!me.auto && mode === 'race') { if (c === 'KeyE' && me.gear < me.spec.gears.length) { me.gear++; me.shift = .13; } if (c === 'KeyQ' && me.gear > 1 && me.v / me.spec.gears[me.gear - 2] < 1.02) { me.gear--; me.shift = .08; } }
  if (c === 'KeyZ') wind(); if (c === 'KeyR' && mode === 'race' && !me.crash) { me.v = 0; me.psi = me.phi = me.yaw = me.steer = 0; me.d = LANE[0]; me.gear = 1; me.y = null; me.vy = 0; me.gy = undefined; me.drift = 0; }
}
function readInput(dt) {
  let st = KD('ArrowRight', 'KeyD') - KD('ArrowLeft', 'KeyA'), thr = KD('ArrowUp', 'KeyW'), brk = KD('ArrowDown', 'KeyS'), hand = KD('Space'), nx = KD('ShiftLeft', 'ShiftRight'); look = KD('KeyB'); const g = pad();
  if (g) {
    const b = i => g.buttons[i]?.value || 0, ax = g.axes[0]; if (Math.abs(ax) > .1) st = Math.sign(ax) * ((Math.abs(ax) - .1) / .9) ** 1.5; const foot = x => clamp((x - .04) / .92, 0, 1) ** 1.3; /* fine control early in the travel */ thr = Math.max(thr, foot(b(7))); brk = Math.max(brk, foot(b(6))); hand ||= b(0); nx ||= b(2); look ||= b(1);
    if (mode === 'count' && b(7) > .5 && !padWas[7]) press = count; [[3, 'KeyC'], [5, 'KeyE'], [4, 'KeyQ'], [10, 'KeyH'], [8, 'KeyR'], [14, 'KeyZ']].forEach(([i, k]) => { if (b(i) > .5 && !padWas[i]) act(k); }); if (b(9) > .5 && !padWas[9]) pause(); padWas = g.buttons.map(q => q.value > .5);
  }
  steerTo(me, st, dt); const go = nx && nos > .01 && !me.crash && mode === 'race'; if (go && !burn) sfx.whoosh(); burn = go ? Math.min(1, burn + dt * 6) : Math.max(0, burn - dt * 4); nos = clamp(nos + (go ? -.24 / (1 + (me.spec.nitro || 0) * .15) : .018 + tow * .05) * dt, 0, 1); me.boost = 1 + burn * (.95 + (me.spec.nitro || 0) * .1) + tow * .2 + (launch > 0 ? .5 : 0); if (go) thr = 1;
  const i = { thr, brk, hand }; if (opt.assist) return opt.brake ? brakeHelp(me, i, path) : i; return assist(me, i, path, dt, !!opt.brake);
}

// ---- race ----
function start() { if (!rule.id) { rule = quick(); store.st = stI; store.mood = moodI; } store.car = carI; store.paint = paint; loadStage(rule.st, rule.mood); (store.fit ||= {})[fit()] = Math.min(1, (store.fit[fit()] ?? .76) * 1.03); save(); /* each race tries a little more again */ mode = 'count'; frames = late = 0; UI.show(null); show('hud', 1); setup(); document.activeElement?.blur(); }
function drive1(ev) { rule = ev || quick(); if (ev?.type === 'cup') { if (career.cup?.id !== ev.id) career.cup = K.cupStart(ev); const [st, mood] = K.EVENTS.find(e => e.id === ev.id).rounds[career.cup.round]; rule = { ...ev, st, mood }; } $('load').innerHTML = UI.plate(rule); $('load').style.opacity = 1; setTimeout(() => { start(); count = 4.1; if (ev?.goal && !career.goals[ev.id]) { feed('Bonus: ' + K.goalText(ev).toLowerCase(), 4); } let n = 4; const lift = () => n-- ? requestAnimationFrame(lift) : $('load').style.opacity = 0; lift(); /* first frames compile and upload behind the curtain */ }, 80); }
function toMenu(scr) { mode = 'menu'; photo = null; show('hud', 0); rule = { ...quick(), type: 'race' }; setup(); UI.show(typeof scr === 'string' ? scr : 'home'); }
let was; function pause() { if (mode === 'race' || mode === 'count') { was = mode; mode = 'pause'; UI.show('pause'); } else if (mode === 'pause') { if (photo) return snapEnd(); mode = was; UI.show(null); document.activeElement?.blur(); } }
function snap() { photo = { p: .22, r: 6.2 }; orbitA = camH + .7; UI.show('photo'); show('hud', 0); }
function snapEnd() { photo = null; UI.show('pause'); show('hud', 1); }
function savePhoto() { post.render(scene, cam); $('c').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `coastbreaker-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }); }
const NTH = ['WINNER', '2ND PLACE', '3RD PLACE', '4TH PLACE', '5TH PLACE', '6TH PLACE'], bestKey = () => `best-${stI}-${rule.traffic}${moodI ? '-m' + moodI : ''}${rule.type === 'trial' ? '-t' : ''}`;
const place6 = () => rivals.filter(r => !r.out && (r.done || r.s > me.s)).length;
function table(lost) { // final order; cars still driving are timed at their current pace
  const t = time; return [...rivals.map(r => ({ name: r.name, car: r.spec.name, out: r.out, t: r.out ? 1e6 - r.out : r.done || time + Math.max(0, path.finish - r.s) / Math.max(r.v, 30) })), { name: 'You', me: 1, car: me.spec.name, out: lost, t: lost ? 1e6 - time : t }].sort((a, b) => a.t - b.t);
}
function bank() { if (chain.p) { score += chain.p * chain.m | 0; panel.pop(`+${(chain.p * chain.m | 0).toLocaleString('en')}`); } chain = { p: 0, m: 1, t: 0 }; }
function finish(why) { // why: out (knocked out), or nothing for a clean finish
  if (mode === 'end') return; bank(); const t = time, k = bestKey(), order = table(why === 'out'), pl = order.findIndex(o => o.me), done = !why; mode = 'end'; endCam = 0;
  if (done) { const q = sample(path, me.s + clamp(me.v * .72, 12, 60), me.d > 0 ? -7.6 : 7.6); finC = new THREE.Vector3(q.x, q.y + .9, q.z); camF.x = 18; camF.v = 0; } // trackside camera, slowed for a moment
 
  const best = done && rule.type !== 'style' && (!store[k] || t < store[k]), hi = `score-${stI}-${moodI}`, bestS = done && rule.type === 'style' && score > (store[hi] || 0); if (best) { store[k] = t; if (rule.type === 'trial') (store.ghosts ||= {})[k] = { car: carI, r: pack(rec) }; } if (bestS) store[hi] = score;
  const cup = rule.type === 'cup' && done && (() => { const c = career.cup, table = K.cupScore(c, order), last = c.round >= rule.rounds.length; if (last) delete career.cup; return { table, round: c.round, rounds: rule.rounds.length, last, next: last ? '' : STAGES[rule.rounds[c.round][0]].name }; })();
  const place = cup?.last ? cup.table.findIndex(o => o.name === 'You') + 1 : pl + 1, res = { place, time: t, score, gates: gates.reduce((a, b) => a + b, 0), out: !!why }, medal = cup && !cup.last ? 0 : rule.id || rule.type !== 'race' ? K.judge(rule.id ? rule : { ...rule, need: 0, id: '' }, res) : done ? Math.max(0, 3 - pl) : 0, pay = cup && !cup.last ? null : rule.id ? K.award(career, rule, medal, done && K.goalMet(rule, me.st)) : null; if (done && pl === 0 && rivals.length) store.wins = (store.wins || 0) + 1; save();
  const title = why === 'out' ? 'KNOCKED OUT' : cup?.last ? place === 1 ? 'CUP WINNER' : NTH[place - 1] : rivals.length ? NTH[pl] : ['FINISHED', 'BRONZE', 'SILVER', 'GOLD'][medal], end = { title, medal, pay, order: rivals.length ? order : null, ev: rule.id ? rule : null, cup, rows: [rule.type === 'style' ? ['Score', score.toLocaleString('en') + (bestS ? ' (new best)' : '')] : null, done ? ['Time', fmt(t) + (best ? ' (new record)' : '')] : ['Distance', ((me.s - START) / (set.kmh ? 1000 : 1609)).toFixed(1) + (set.kmh ? ' km' : ' mi')], done && rivals.length ? [pl ? 'Behind the winner' : 'Won by', `${Math.abs(order[pl ? 0 : 1].t - t).toFixed(2)} s`] : null, rule.type === 'speed' ? ['Speed in all', `${speed(res.gates)} ${unit()}`] : null, laps.length > 1 ? ['Fastest lap', fmt(Math.min(...laps))] : null, rule.id && !(cup && !cup.last) ? ['Bonus goal', K.goalText(rule) + (done && K.goalMet(rule, me.st) ? `: done${pay.extra ? `, +${pay.extra} CR` : ''}` : ': not this time')] : null, ['Near misses', me.near || 0], me.st.drift > .7 ? ['Longest drift', me.st.drift.toFixed(1) + ' s'] : null, ['Top speed', `${speed(me.top)} ${unit()}`]].filter(Boolean) };
  (medal ? sfx.win : sfx.lose)?.(); ending = end; setTimeout(() => { if (mode !== 'end') return; show('hud', 0); UI.show('end', end); if (pay?.pay) sfx.cash?.(); }, 2200); say(title, '', 2.4);
}
function step(dt) {
  const racing = mode === 'race'; if (racing) time += dt;
  if (mode === 'count') { const a = Math.ceil(count); count -= dt; const b = Math.ceil(count); if (b !== a && b < 4) { if (b > 0) { say(b, '', .8); sfx.beep(0); } else { const perfect = press < .4; say(perfect ? 'PERFECT START' : 'GO', '', .9); sfx.beep(1); mode = 'race'; if (rivals.length > 1) { const r = rivals[Math.random() * rivals.length | 0]; if (r.habit) feed(`${r.name} ${r.habit}`); } if (perfect) { me.st.start = 1; launch = 1.3; nos = Math.min(1, nos + .2); } } } const i = readInput(dt); me.rpm += ((i.thr ? .82 + Math.random() * .1 : .13) - me.rpm) * dt * 6; me.thr = i.thr; return; }
  if (mode === 'end') autopilot(me, path, dt, LANE[0], me.s > path.length - 260 ? 0 : 32); else stepCar(me, readInput(dt), path, dt);
  me.top = Math.max(me.top || 0, me.v);
  launch -= dt; { let q = 0; for (const o of [...rivals, ...traffic]) { const g = o.s - me.s; if (!o.dead && !o.out && o.dir !== -1 && me.v > 35 && g > 4 && g < 32 && Math.abs(o.d - me.d) < 1.3) q = 1; } tow += (q - tow) * dt * (q ? 1.2 : 1); /* the tow outlasts the pull-out: that is the slingshot */ if (racing && q) me.st.tow += dt; }
  for (const r of rivals) if (!r.out) driveRival(r, grid, dt);
  for (const t of traffic) { drive(t, dt); near(t, racing); }
  if (racing) rules(dt); if (ghost && mode !== 'count') replay(ghost.ghost, ghost, path, time, dt);
  if (racing && Math.abs(me.slip) > .2 && me.v > 14) nos = Math.min(1, nos + dt * .08);
  // contacts
  const live = all.filter(o => !o.dead && !o.ghost && !o.out);
  for (const a of [me, ...rivals]) for (const o of live) if (o !== a && Math.abs(o.s - a.s) < 9 && !(a.far && o.dir) && !(a.crash > 0 && o !== me)) { const hit = collide(a, o); if (hit > 0 && dbg && (a === me || o === me)) dbg.hit(a, o, hit); if (hit > 0 && a === me) o.bump = time; if (hit > 1.5) for (const e of [a, o]) if (e !== me) e.dent = Math.min(1, (e.dent || 0) + hit / 170); if (hit > 6 && racing && (a === me ? o : a).s < me.s - 2 && (a === me || o === me)) feedT = 0, feed(`${(a === me ? o : a).name || 'Someone'} hit you from behind`); if (hit > 1.5 && (a === me || o === me)) { hurt(hit); sfx.hit(hit); shake = Math.max(shake, Math.min(1, hit / 25)); sparks(me, hit); } }
  if (racing && me.s > path.finish) finish();
}
const grid = { get me() { return me; }, get all() { return all; }, get rivals() { return rivals; }, get path() { return path; }, get time() { return time; }, get racing() { return mode === 'race'; }, feed }; // what a rival can see
let dbg; if (/debug/.test(location.search)) import('./debug.js').then(m => dbg = m.default({ scene, cam, G: { get me() { return me; }, get all() { return all; }, get path() { return path; }, get world() { return world; }, get rule() { return rule; }, get mode() { return mode; }, get dmg() { return dmg; }, opt } }));
function hurt(p) { if (p > 3 && !(time - hitT < .6)) { me.st.clean++; hitT = time; } dmg = Math.min(1, dmg + p / 260); me.vis.damage?.(dmg); rumble(p / 22, 90 + p * 8); }
function rules(dt) { // what each kind of event adds to a plain race
  const y = rule.type, G = goal;
  if (y === 'trial') { record(rec, me, path, time, burn); const t = K.targets({ need: 0, ...rule }), i = [2, 1, 0].find(i => time < t[i]); G.textContent = i === undefined ? 'Past bronze time' : `${['Bronze', 'Silver', 'Gold'][i]} ${fmt(t[i])}`; if (ghost) { const b = behind(ghost.ghost, me.s, time); G.textContent += `\n${b > 0 ? '+' : '-'}${Math.abs(b).toFixed(2)} to your best`; } }
  if (y === 'speed') { const s = path.finish * (K.GATES[gate] ?? 9), sum = () => gates.reduce((a, b) => a + b, 0); if (me.s > s) { gates.push(me.v); gate++; sfx.medal?.(); say(`${speed(me.v)} ${unit()}`, `Gate ${gate} of ${K.GATES.length}`, 1.4); } G.textContent = (gate < K.GATES.length ? `Gate ${gate + 1} in ${Math.max(0, path.finish * K.GATES[gate] - me.s) | 0} m` : 'All gates done') + `\n${speed(sum())} ${unit()} in all`; }
  if (path.lap && rivals.length + (y === 'trial') && me.s > path.line + (laps.length + 1) * path.lap && laps.length < path.laps) { const l = time - lapT; lapT = time; laps.push(l); if (laps.length < path.laps) say(laps.length === path.laps - 1 ? 'FINAL LAP' : `LAP ${laps.length + 1}`, fmt(l) + (laps.length > 1 && l <= Math.min(...laps) ? ', your fastest' : ''), 1.8); }
  if (y === 'knockout') { const n = rivals.length + 1, mark = path.finish * (out + 1) / (n - .6), left = rivals.filter(r => !r.out); G.textContent = !left.length ? '' : `Last car out in ${Math.max(0, mark - Math.max(me.s, ...left.map(r => r.s))) | 0} m`; if (left.length && Math.max(me.s, ...left.map(r => r.s)) > mark) { out++; const last = left.reduce((a, b) => a.s < b.s ? a : b); if (last.s > me.s) return finish('out'); last.out = time; last.vis.g.visible = false; say(left.length === 1 ? 'LAST ONE STANDING' : `${last.name.toUpperCase()} IS OUT`, '', 1.5); sfx.medal?.(); } }
  if (y === 'style') { const sl = Math.abs(me.slip); if (sl > .17 && me.v > 12 && !me.crash && !me.air) { chain.p += dt * me.v * sl * 26; chain.m = Math.min(4, chain.m + dt * .3); chain.t = 2.6; } else if ((chain.t -= dt) < 0) bank(); if (me.crash) { if (chain.p > 60) say('CHAIN LOST', '', .9); chain = { p: 0, m: 1, t: 0 }; } else if (me.scrape) bank(); const left = K.PAR[stI] * 1.3 - time; if (left < 0) return finish(); G.textContent = `${fmt(left).slice(0, -3)} left\n${score.toLocaleString('en')} points` + (chain.p > 5 ? `\n+${chain.p | 0} x${chain.m.toFixed(1)}` : ''); }
}
function near(t, racing) { // squeezing past traffic charges the nitro
  const g = t.dead ? null : t.s - me.s, was = t.pg; t.pg = g; if (!racing || g === null || was == null || was * g > 0 || Math.abs(g) > 8) return;
  if (Math.abs(t.d - me.d) - (t.W + 1.9) / 2 < 1.15 && Math.abs(me.v - vs(t)) > 14 && !me.crash && !(time - t.bump < 1)) { nos = Math.min(1, nos + .16); if (rule.type === 'style') { chain.p += 180; chain.m = Math.min(4, chain.m + .5); chain.t = 3.2; } me.near = (me.near || 0) + 1; panel.pop(`NEAR MISS x${me.near}`); sfx.whoosh(); }
}
const other = t => Math.sign(t.lane) * (LANE[0] + LANE[1]) - t.lane;
function clear(t, d) { // nobody beside, just ahead, or coming up fast behind in that lane
  for (const o of all) if (o !== t && !o.dead && !o.ghost && !o.out && Math.abs(o.d - d) < 2.3) { const g = (o.s - t.s) * t.dir; if (g < 26 && g > -12 - Math.max(0, vs(o) * t.dir - t.v) * 3.5) return false; } return true;
}
function drive(t, dt) {
  if (t.dead || t.s < me.s - 160 || t.s > me.s + 1500) { spawn(t, 620 + Math.random() * 500); return; }
  if (t.wreck > 0) { t.wreck -= dt; t.v = Math.max(0, t.v - 9 * dt); t.yaw += t.spin * dt * Math.min(1, t.v / 12); t.d = clamp(t.d + Math.sin(t.yaw) * t.v * dt * .3, -8.6, 8.6); }
  else {
    const free = Math.min(t.cruise, curveSpeed(path, t.s, t.v, 7)); let v = free; for (const o of all) if (o !== t && !o.dead && !o.ghost && !o.out) { const g = (o.s - t.s) * t.dir; if (g > 0 && g < 130 && Math.abs(o.d - t.d) < 1.9) v = Math.min(v, follow(g - (o.L + t.L) / 2, Math.max(0, vs(o) * t.dir))); }
    if (!t.sig && v < free - 3 && Math.random() < dt * .8 && clear(t, other(t))) { t.to = other(t); t.sig = 1.5; } // stuck behind someone: indicate, look again, then pull out
    if (t.sig > 0) { t.sig -= dt; if (t.sig <= 0) { if (clear(t, t.to)) t.lane = t.to; t.sig = 0; } }
    const v0 = t.v; t.v += clamp(v - t.v, -9 * dt, 3 * dt); t.along = (t.v - v0) / dt; t.brk = t.along < -1.2 || t.v < 1; t.d += clamp(t.lane - t.d, -1.6 * dt, 1.6 * dt); t.yaw *= 1 - dt * 3;
  }
  t.s += t.v * t.dir * dt;
}
const pick = a => a[Math.random() * a.length | 0], side = d => d > 0 ? 'right' : 'left';
// ---- rewind: three times a race, the last seconds run backwards for as long as the key is held ----
const holding = () => keys.KeyZ || pad()?.buttons[14]?.value > .5;
function keep() { past.push({ cars: all.map(still), n: [time, nos, burn, launch, tow, dmg, score, gate, lapT, out, held, airT, placeWas, hitT, reel.now], chain: { ...chain }, gates: gates.length, laps: laps.length }); if (past.length > 480) past.shift(); }
function wind() { if (mode !== 'race' || rew || past.length < 60 || rule.type === 'trial') return; if (!spare) { feedT = 0; return feed('No rewinds left'); } spare--; rew = { t: 0, from: time }; clearSmoke(); shake = 0; post.U.film.value.z *= .3; post.U.tint.value.multiply(tmp.set(.9, 1, 1.12)); say('REWIND', spare ? `${spare} left` : 'The last one', 1.2); sfx.whoosh(); }
function unwind(dt) {
  rew.t += dt; const to = rew.from - rew.t * 3; while (past.length > 1 && past.at(-1).n[0] > to) past.pop(); const q = past.at(-1); all.forEach((e, i) => { put(e, q.cars[i]); e.vis.g.visible = !e.dead && !e.out; });
  [time, nos, burn, launch, tow, dmg, score, gate, lapT, out, held, airT, placeWas, hitT, reel.now] = q.n; chain = { ...q.chain }; gates.length = q.gates; laps.length = q.laps; if (past.length > 1 && (rew.t < 1 || holding())) return;
  rew = null; calm = 1; cut(reel, reel.now, all.filter(e => !e.ghost)); me.vis.damage?.(dmg); for (const e of all) e.sk1 = e['sk-1'] = null; grade(); sfx.whoosh(); // and a moment of slow motion to find the wheel again
}
function tally(dt) { // once a frame: skill rewards, places, side goals
  if (me.drift && Math.abs(me.slip) > .15 && !me.crash) { held += dt; me.st.drift = Math.max(me.st.drift, held); if (held > .5) { panel.pop(`DRIFT ${Math.abs(me.slip) * 57.3 | 0}°  ${held.toFixed(1)} s`); } }
  else if (held) { if (held > .7 && !me.scrape && !me.crash) { const q = Math.min(1, held / 2.6); nos = Math.min(1, nos + q * .35); launch = Math.max(launch, q * .9); panel.pop(`DRIFT ${held.toFixed(1)} s  +NITRO`); sfx.whoosh(); } held = 0; }
  if (burn > .3) me.st.nitro += dt; if (me.air && !me.crash) me.st.air = Math.max(me.st.air, airT);
  if (me.air) airT += dt; else { if (airT > .55 && !me.crash) { nos = Math.min(1, nos + airT * .2); panel.pop(`AIR ${airT.toFixed(1)} s`); } airT = 0; }
  if (rivals.length) { const pl = place6(); if (!pl) me.st.lead += dt; if (placeWas >= 0 && pl !== placeWas && time > 6) { if (!pl) feed('You take the lead'); else if (pl > placeWas) { let r = null; for (const o of rivals) if (!o.out && o.s > me.s && (!r || o.s < r.s)) r = o; if (r) feed(`${r.name} is past you`); } } placeWas = pl; }
  me.st.near = me.near || 0; if (rule.id && rule.goal[0] !== 'clean' && !me.goal && !career.goals[rule.id] && K.goalMet(rule, me.st)) { me.goal = 1; feedT = 0; feed('Bonus goal done'); sfx.medal?.(); }
}
function sparks(c, hit) { sample(path, c.s, c.d, Q); for (let i = 0; i < Math.min(26, 5 + hit); i++) puff(Q.x + Math.cos(Q.h) * Math.sign(c.d) * .9 + (Math.random() - .5) * .5, c.y + .3 + Math.random() * .5, Q.z + Math.sin(Q.h) * Math.sign(c.d) * .9 + (Math.random() - .5) * .5, [Math.sin(Q.h) * c.v * (.55 + Math.random() * .4) + (Math.random() - .5) * 7, .5 + Math.random() * 4.5, -Math.cos(Q.h) * c.v * (.55 + Math.random() * .4) + (Math.random() - .5) * 7], .25 + Math.random() * .6, .012, 0, [16, 7.5, 2.2], 1, 9.8); }

// ---- visuals ----
function spring(q, i, to, w, z, dt) { q[i + 1] += ((to - q[i]) * w * w - 2 * z * w * q[i + 1]) * dt; q[i] += q[i + 1] * dt; } // q[i] position, q[i + 1] speed
const ROLL = [[.98, .12], [1, .85], [.72, 1.32]]; // sill, shoulder and roof edge: a rolling car rests on whichever is lowest
function place(e, dt) {
  const v = e.vis, t = !!e.dir; if (e.dead || e.out) return; if (mode !== 'menu') v.g.visible = !!path.lap /* the far side of a circuit is close by */ || Math.abs(e.s - me.s) < 1300; if (!v.g.visible) return;
  if (t || e.y === null) e.y = height(path, e.s, e.d); const lift = t ? 0 : Math.max(0, e.y - height(path, e.s, e.d)); if (t) e.gy = e.y;
  // A knock can turn the car's heading in one step; the body takes a moment to follow.
  const aim = t ? (e.dir < 0 ? Math.PI : 0) + e.yaw : e.psi, turn = e.was === undefined ? 0 : aim - e.was, most = 3.5 * dt; e.was = aim; e.lagY = dt > 0 && Math.abs(turn) < 2 ? ((e.lagY || 0) - (turn - clamp(turn, -most, most))) * Math.exp(-9 * dt) : 0;
  const yaw = aim + e.lagY, S = v.shell, zF = S.axles[0], zR = S.axles[1], tw = S.tw[0], P = e.pose ||= { g: [0, 0, 0, 0], w: [0, 0, 0, 0], tip: 1 };
  const over = Math.max(0, Math.abs(e.d) + Math.abs(Math.cos(yaw)) * v.W / 2 + Math.abs(Math.sin(yaw)) * v.L / 2 - (path.wall || WALL) + .05), d = e.d - Math.sign(e.d) * over; // a car turned sideways is longer than it is wide: its corners stop at the rail too
  sample(path, e.s, d, Q); stand(path, e.s, d, yaw, zF, zR, tw, P); P.tip += ((lift > .06 ? .4 : 1) - P.tip) * Math.min(1, dt * 7);
  v.g.position.set(Q.x, P.y + lift, Q.z); v.g.rotation.set(P.pitch * P.tip, -(Q.h + yaw), P.roll); v.blob.visible = !e.ghost; v.under = { x: Q.x, y: P.y, z: Q.z, yaw: Q.h + yaw, pitch: P.pitch, roll: P.roll, s: e.s, d, c: Math.cos(yaw), n: Math.sin(yaw) };
  for (const [i, w] of v.wheels.entries()) { const z = i < 2 ? zF : zR, x = i % 2 ? tw : -tw; w.hub.position.y = .341 /* 4 mm of squash: a tyre stands on a patch, not on a line */ + clamp(P.w[i] - (P.y + lift - z * Math.tan(P.pitch * P.tip) + x * Math.tan(P.roll)), -.06, .08); } // each wheel follows its own bit of road
  const b = v.body; if (dt > 0) { // the body rides on springs: leans, dives, squats, floats over crests and settles after a landing
    const q = e.sus ||= new Float32Array(7), av = Math.abs(e.v), up = t ? 0 : (e.vy - q[6]) / dt; q[6] = e.vy || 0;
    const soft = e.spec?.shift || 1, rough = e.air ? 0 : (noise(e.s * (e.off ? .9 : .22), 3) - .5) * Math.min(1, av / 30) * (e.off ? .05 : .012);
    spring(q, 0, clamp((t ? 0 : e.alat) * .0027 * soft, -.045, .045) + (e.off ? rough * .5 : 0), 11, .6, dt); spring(q, 2, clamp((e.along || 0) * .0018 * soft, -.03, .022), 10, .5, dt); spring(q, 4, e.air ? .045 : clamp(up * -.0022, -.03, .03) + rough, 14, .4, dt);
    q[4] = clamp(q[4], -.045, .06); const k = Math.min(1, .06 / Math.max(.001, Math.abs(q[0]) * .9 + Math.abs(q[2]) * 2 - q[4])); // bump stops: no corner drops more than 6 cm, so the sills stay off the road
    b.rotation.z = q[0] * k; b.rotation.x = q[2] * k; b.position.y = q[4] < 0 ? q[4] * k : q[4];
  } else if (e.sus) { e.sus.fill(0); b.rotation.set(0, 0, 0); b.position.y = 0; }
  if (t) { // indicators, and all of them at once after a crash
    const to = e.sig > 0 ? e.to : e.lane, way = e.v > 1 && e.wreck <= 0 && (e.sig > 0 || Math.abs(to - e.d) > .3) ? Math.sign(to - e.d) * e.dir : 0, lit = (clock * 1.5 + e.cruise) % 1 < .52;
    v.blink.forEach((o, i) => { const s = i * 2 - 1; if (o.visible = lit && (e.wreck > 0 || way === s)) for (const end of [-1, 1]) BLINK.at(tmp.set(s * (v.W / 2 - .14), .8, end * v.L / 2).applyEuler(v.g.rotation).add(v.g.position)); });
  }
  if (e.crash > 0) { e.roll = (e.roll || 0) + e.spin * dt * (e.air ? 1 : .35); if (e.crash < .6) e.roll *= 1 - dt * 6; v.g.rotation.z += e.roll; v.g.rotation.y += e.roll * .35; const sn = Math.abs(Math.sin(e.roll)), cs = Math.cos(e.roll); v.g.position.y += Math.max(0, ...ROLL.map(([x, y]) => x * sn - y * cs)); } else e.roll = 0;
  e.sw = (e.sw || 0) + (dt > 0 ? clamp(-(e.delta || 0) - (e.sw || 0), -6 * dt, 6 * dt) : 0); // the wheels you see turn no faster than hands can turn them
  const fast = Math.abs(e.v) > 13; for (const w of v.wheels) { w.spokes.visible = !fast; w.blur.visible = fast; w.spin.rotation.x -= e.v * dt * (rew ? -3 : 1) / .345; if (w.front) w.hub.rotation.y = e.sw; } if (v.turn) { v.turn[0].visible = !fast; v.turn[1].visible = fast; }
  v.mats.tail.emissiveIntensity = (t ? e.brk : e.brk > .05) ? 4.5 : world.T.night ? 1.5 : .8;
  if (!t) { if (e.shift && !e.shot && e.thr > .7 && e.v > 14 && Math.random() < .6) e.pop = 1; e.shot = e.shift; if (e === me && bang.v) e.pop = bang.v; bang.v = e === me ? 0 : bang.v; e.pop = Math.max(0, (e.pop || 0) - dt / .11); v.flame.burn(e === me ? burn : Math.min(1, e.burn || 0), e.pop); } // unburnt fuel goes off in the pipe on a gear change, and when you lift
  if (dt && mode !== 'menu' && !rew) tyres(e, v, t, dt);
}
const DUST = { pass: [.86, .9, .96], mesa: [.6, .33, .2], canyon: [.6, .36, .23], salt: [.82, .8, .74], timber: [.3, .24, .17], city: [.4, .39, .37] };
function tyres(e, v, t, dt) { // what the tyres throw up: smoke when they slide, the road's own dust beside it, spray in the wet. Q is where the car is
  const S = v.shell, burnout = !t && (mode === 'count' ? e === me && e.thr > .5 : e.v < 15 && e.thr > .9 && e.gear === 1 && !e.off), slide = Math.abs(e.slip || 0), stop = e.lock || e.abs > .5, sl = !t && !e.air && !e.off && (burnout || Math.abs(e.v) > 7 && (e.skid > .6 || stop || slide > .16 || (e.hand && e.v > 9))); // burnout: wheels spinning up off the line
  const hard = burnout ? clamp(1.15 - e.v / 16, .25, 1) : clamp(Math.max(e.skid * .5 || 0, slide * 2.2, e.hand ? .7 : 0), .2, 1), h = Q.h + (t ? v.under.yaw - Q.h : e.psi), go = Q.h + (e.phi || 0) + (e.dir < 0 ? Math.PI : 0), c = Math.cos(h), n = Math.sin(h), gx = Math.sin(go) * e.v, gz = -Math.cos(go) * e.v, rnd = a => (Math.random() - .5) * a, near = Math.abs(e.s - (play ? play.s : me.s));
  if (burnout) for (const w of v.wheels) if (!w.front) w.spin.rotation.x -= dt * 55 * hard;
  const from = (name, rate, f) => { e[name] = Math.min(6, (e[name] || 0) + rate * dt); while (e[name] > 1) { e[name]--; const s = Math.random() < .5 ? -1 : 1, z = S.axles[name === 'fume' && stop && slide < .16 && !burnout ? 0 : 1], ago = Math.random() * dt, x = s * S.tw[0] + rnd(.16), y = e.y - Q.slope * z * Math.cos(h - Q.h); f(s, Q.x + c * x - n * z - gx * ago, y, Q.z + n * x + c * z - gz * ago, ago); } };
  if (!t) for (const s of [-1, 1]) if (sl && e.v > 1 && !e.ghost) skid(e, s, Q.x + c * s * S.tw[0] - n * S.axles[1], e.pose.g[s < 0 ? 2 : 3] + .012, Q.z + n * s * S.tw[0] + c * S.axles[1], h); else e['sk' + s] = null;
  if (sl) from('fume', (e === me ? mode === 'count' ? 15 : 44 + e.v * 1.3 : e.ghost ? 8 : 15 + e.v * .3) * hard, (s, x, y, z, ago) => { const back = burnout ? 1 + Math.random() * 2.2 : 1.5 + Math.random() * 2, out = s * (.3 + Math.random() * (burnout ? 2.2 : 1.3)), k = burnout ? 0 : .16 + Math.random() * .2; puff(x, y + .1, z, [gx * k - n * back + c * out + rnd(.8), .1 + Math.random() * .5, gz * k + c * back + n * out + rnd(.8)], 1.3 + Math.random() * (.7 + hard), .24 + e.v * .006, 1.35 + hard * .75 + Math.random() * .4, [.84, .85, .87], (.16 + .4 * hard) * (mode === 'count' ? .75 : 1 / (1 + e.v * .012)), 0, ago); });
  if (e.off && e.v > 6 && !e.air) from('dust', (e === me ? 60 : 24) * Math.min(1.3, e.v / 25), (s, x, y, z, ago) => puff(x, y + .1, z, [gx * .25 + rnd(2.4), .5 + Math.random() * 1.1, gz * .25 + rnd(2.4)], .9 + Math.random() * 1.3, .4, 2 + Math.random() * 1.4, DUST[STAGES[stI].look || STAGES[stI].id] || [.5, .4, .28], .17, 0, ago));
  if (carRain.value.x > .4 && e.v > 9 && near < 170 && !e.air && !e.ghost) from('mist', (e === me ? 34 : near < 60 ? 20 : 9) * Math.min(1.3, e.v / 45), (s, x, y, z, ago) => puff(x, y + .12, z, [gx * .5 + rnd(1.6), .6 + Math.random() * 1.6 * Math.min(1, e.v / 40), gz * .5 + rnd(1.6)], .5 + Math.random() * .6, .4, 2.6 + Math.random() * 1.2, [.66, .7, .75], .105 * Math.min(1.4, e.v / 40), 0, ago));
  if (e.scrape && !e.ghost && Math.random() < .7) sparks(e, 1);
}
function events() { for (const [k, v] of me.ev) { dbg?.ev(k, v); reel.ev.push([reel.now, k, v]); if (k === 'wall') { hurt(v); sfx.hit(v); shake = Math.max(shake, Math.min(1, v / 14)); sparks(me, v); } if (k === 'crash') { hurt(60); sfx.hit(26); shake = 1; sparks(me, 26); say('WRECKED', me.why || '', 2.4); if (spare && rule.type !== 'trial') { feedT = 0; feed(pad() ? 'Hold D-pad left to rewind' : 'Hold Z to rewind', 2.6); } store.wrecks = [...(store.wrecks || []).slice(-39), { at: new Date().toISOString(), road: STAGES[rule.st].name, mood: moodI, m: me.s | 0, side: +me.d.toFixed(1), force: +v.toFixed(1), why: me.why }]; save(); /* a log to look at when someone says they hit nothing */ } if (k === 'land') { me.crash ? sfx.tumble(v) : sfx.land(v); if (me.sus) me.sus[5] -= v * .16; shake = Math.max(shake, v / 18); rumble(v / 9, 120); } } for (const e of [me, ...rivals]) e.ev.length = 0; }
const NOBOB = new Float32Array(7); let chat;
function feel(dt) { // what the tyres say, through the gamepad
  if ((buzz -= dt) > 0 || mode !== 'race' || !set.rumble || me.air || me.crash) return; const v = Math.abs(me.v), a = me.scrape ? .5 : me.off ? .22 + v * .005 : me.abs > .3 && v > 5 ? (chat = !chat) ? .1 + me.abs * .25 : .04 : me.shift && me.thr > .6 ? .16 : Math.min(.4, smooth(.85, 1.02, me.use) * .1 + me.skid * .22 + Math.max(0, Math.abs(me.slip) - .12) * .9) * smooth(5, 15, v) || burn * .12; if (a > .05) { buzz = .09; rumble(a, 110); }
}
function camera(dt) {
  if (mode === 'end' && !play) endCam += dt / slo; const intro = mode === 'count' ? smooth(1.1, 3.6, count) : 0; // the camera walks round the grid before the lights
  const v = Math.abs(me.v), g = me.vis.g, orbit = !play && (mode === 'menu' || mode === 'end'); const bob = me.sus || NOBOB; let fov = 58; ease(camR, pull(me), 3.5, dt); /* never raw acceleration: that steps with the key */ sample(path, me.s, me.d, Q); const h = Q.h, first = (play || view === 1) && !orbit && !me.crash && !look && !intro;
  cockpit.g.visible = first; me.vis.body.visible = !first; for (const w of me.vis.wheels) w.hub.visible = !first; g.updateMatrixWorld(); cam.up.set(0, 1, 0);
  if (finC && endCam < 2.1 && !play) { cam.position.copy(finC); cam.lookAt(g.position.x, g.position.y + .6, g.position.z); fov = clamp(800 / cam.position.distanceTo(g.position), 15, 50); }
  else if (orbit) { const a = mode === 'menu' ? h + 2.62 + orbitA + Math.sin(clock * .13) * .55 : h + .6 + endCam * .22, r = mode === 'menu' ? 6.9 : 7.5; cam.position.set(g.position.x + Math.sin(a) * -r, 0, g.position.z + Math.cos(a) * r); sample(path, me.s, me.d, Q); cam.position.y = Math.max(g.position.y + (mode === 'menu' ? 1.25 : 1.9), .6); tmp.set(Math.cos(a), 0, Math.sin(a)); cam.lookAt(g.position.x - tmp.x * (mode === 'menu' ? .75 : 0), g.position.y + (mode === 'menu' ? .42 : .7), g.position.z - tmp.z * (mode === 'menu' ? .75 : 0)); fov = 46; }
  else if (first) { cam.position.set(...me.vis.shell.eye).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); cam.rotateY(-clamp(me.steer * .035 - me.slip * .5, -.35, .35)); cam.rotateX(-.035 + bob[2] * .5); cam.rotateZ(bob[0] * .4); cam.position.y += bob[4] * .5; fov = 66; }
  else if (view === 2 && !me.crash && !look && !intro) { cam.position.set(0, .82, -me.L / 2 + .3).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); cam.rotateX(bob[2] * .8); cam.rotateZ(bob[0] * .8); cam.position.y += bob[4]; fov = 70; }
  else {
    const want = h + lerp(me.phi, me.psi, me.drift ? .1 : .35); camH += (want - camH) * Math.min(1, dt * 7); const a = look ? want + Math.PI : camH - intro * 2.5, r = 5.45 + camR.x + intro * 2.2;
    const sl = look ? -Q.slope : Q.slope, high = Math.max(0, me.y - Q.y), lag = ease(camA, high, 5, dt) - high; /* over a crest the car lifts away from the camera, which follows a beat later */ cam.position.set(g.position.x - Math.sin(a) * r, g.position.y + lag * .8 + 1.62 - intro * .7 - sl * r * .75 * (1 - intro), g.position.z + Math.cos(a) * r);
    const dd = me.d - Math.sin(a - h) * r; const rail = (path.wall || WALL) - .5; if (Math.abs(dd) > rail) { const ex = dd - Math.sign(dd) * rail; cam.position.x -= Math.cos(h) * ex; cam.position.z -= Math.sin(h) * ex; }
    cam.lookAt(g.position.x + Math.sin(a) * 6, g.position.y + lag * .5 + .95 + sl * 6, g.position.z - Math.cos(a) * 6); cam.rotateZ(-me.yaw * .05); cam.rotateX(clamp(me.wt, -16, 0) * .0007); /* nods under braking, never with the throttle */ fov = 58;
  }
  shake = Math.max(0, shake - dt * 2.2); const q = set.shake / 10 * shake * .16 + (orbit ? 0 : set.shake / 10 * (v / 95) ** 3 * .012 + (me.off && !me.air ? v * .0009 : 0)); cam.position.y += (Math.random() - .5) * q; cam.rotateZ((Math.random() - .5) * q * .3);
  fov += orbit ? 0 : (v / 90) ** 1.6 * 17 + burn * 8; cam.fov = ease(camF, fov, 5, dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const u = post.U; u.sp.value = orbit || first ? 0 : Math.max(0, v - 8) * .0072 * (1 + burn * .5 + tow * .12); if (u.sp.value) { u.inv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); u.eye.value.copy(cam.position); const dir = h + me.phi; tmp.copy(cam.position); tmp.x += Math.sin(dir) * 900; tmp.z -= Math.cos(dir) * 900; tmp.y += Q.slope * 900; tmp.project(cam); u.vp.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5);
    boxes(me.s, v); } u.seed.value = clock % 10; u.nos.value = play ? 0 : burn; flare();
}
function boxes(s, v) { // tells the blur where the nearest cars are
  const u = post.U, near = all.filter(c => c.vis.g.visible && Math.abs(c.s - s) < 90).sort((a, b) => Math.abs(a.s - s) - Math.abs(b.s - s)); for (let i = 0; i < post.N; i++) { const c = near[i], p = c?.vis.g; if (!c) { u.size.value[i].set(0, 0, 1); continue; } u.cars.value[i].set(p.position.x, p.position.y, p.position.z, -p.rotation.y); u.up.value[i].set(0, 1, 0).applyQuaternion(p.quaternion); /* hills tilt the road under it */ u.size.value[i].set(c.W / 2 + .25, c.L / 2 + .3, play ? c === play.dir.who ? .2 : 1 : c === me ? 0 : clamp(Math.abs(v - c.v) / Math.max(v, 1), 0, 1)); if (c.wasAt) u.vel.value[i].subVectors(p.position, c.wasAt); }
}
function thunder(dt, T) { // a strike every 9 to 25 seconds, most of them ahead of you; two soft pulses at most, and the sound comes when it has crossed the distance
  const q = STORM.storm.value, b = STORM.bolt.value, o = storm; o.t += dt; if (o.t > o.next) { cam.getWorldDirection(tmp); const a = Math.atan2(tmp.z, tmp.x) + (Math.random() - .5) * (o.sure ? .5 : Math.random() < .75 ? 1.3 : 6), show = o.sure || Math.random() < .65; /* sure: on cue, for filming */ o.at = o.t; o.next = o.t + 9 + Math.random() * 16; o.km = .8 + 3.4 * Math.random() ** 1.4; o.boom = o.t + o.km / .343; o.twice = .16 + Math.random() * .12; q.set(Math.cos(a), Math.sin(a), 0, 0); b.set(Math.min(.5, Math.sin(Math.atan(1.15 / o.km))), 0, Math.random() * 90); o.show = +show; }
  const a = o.t - o.at, p = (t, d) => t < 0 ? 0 : Math.min(1, t * 40) * Math.exp(-t / d), f = (.55 * p(a, .07) + p(a - o.twice, .16)) * (1.25 - o.km * .2); q.z = f < .004 ? 0 : f; b.y = o.show * Math.min(1, f * 1.3) * (a < o.twice + .22 ? 1 : 0); if (o.boom && o.t > o.boom) { o.boom = 0; sfx.thunder(o.km, 1 - tunnelMix * .6); }
  scene.fog.color.set(T.fog).multiplyScalar(1 + q.z * (T.night ? 2.5 : .55)); sunL.intensity = T.sunI * (1 + q.z * .8); return q.z;
}
function flare() { // is the sun in the picture
  const u = post.U; tmp.copy(cam.position).addScaledVector(world.sun, 1000).project(cam); const vis = tmp.z < 1 ? smooth(1.5, .8, Math.max(Math.abs(tmp.x), Math.abs(tmp.y))) : 0; u.sun.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5, vis * (1 - tunnelMix * .7));
}
// ---- replay: the race again, through a director's cameras ----
const eyeWas = new THREE.Matrix4();
function watch() { play = { dir: director(reel, path, reel.cars, { tunnel: world.tunnelAt }), t: reel.t[0], slow: 1, s: me.s, ev: 0, keep: reel.cars.map(e => ({ ...e })), burn, near: cam.near, ratio }; ratio = Math.min(ratio, cap() * .85); resize(); /* long lenses fill the picture with cars, and it is all in motion */ if (ghost) { ghost.out = 1; ghost.vis.g.visible = false; } jump(reel.cars); clearSmoke(); UI.show('replay'); }
function unwatch() { if (!play) return; reel.cars.forEach((e, i) => { Object.assign(e, play.keep[i]); delete e.wasAt; }); if (ghost) ghost.out = 0; burn = play.burn; cam.near = play.near; ratio = play.ratio; resize(); play = null; jump(reel.cars); clearSmoke(); for (const e of reel.cars) if (e.out || e.dead) e.vis.g.visible = false; post.U.shut.value = post.U.lens.value.y = 0; me.vis.damage(dmg); UI.show('end', ending); }
function seek(d) { play.t = clamp(play.t + d, reel.t[0], play.dir.end - 1); play.ev = reel.ev.findIndex(e => e[0] > play.t); if (play.ev < 0) play.ev = reel.ev.length; jump(reel.cars); clearSmoke(); play.dir.cut(play.t, d ? undefined : ''); }
function played(dt) { // in place of driving: everyone where they were
  play.t += dt; if (play.t > play.dir.end - .1) return unwatch(); me.vis.damage(rewind(reel, play.t, reel.cars, path)); burn = me.burn; for (const e of reel.cars) if (e.dead || e.out) e.vis.g.visible = false;
  for (let q; (q = reel.ev[play.ev]) && q[0] <= play.t; play.ev++) { const [, k, v] = q; if (k === 'wall' || k === 'crash') { const hit = k === 'crash' ? 26 : v; sfx.hit(hit); sparks(me, hit); } if (k === 'land') me.crash > 0 ? sfx.tumble(v) : sfx.land(v); }
}
function direct(dt, real) {
  const c = play.dir.frame(play.t, dt), who = play.dir.who, g = who.vis.g, u = post.U, was = play.s; eyeWas.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); play.slow = c.slow; play.s = c.s; play.back = c.back; cam.near = c.inside || c.mount ? .12 : .8;
  if (c.inside) { if (c.cut) { camF.x = 70; camF.v = 0; } camera(dt); } else {
    cockpit.g.visible = false; me.vis.body.visible = true; for (const w of me.vis.wheels) w.hub.visible = true; cam.up.set(0, 1, 0); if (c.mount) { g.updateMatrixWorld(); cam.position.set(...c.eye).applyMatrix4(g.matrixWorld); tmp.set(...c.to).applyMatrix4(g.matrixWorld); cam.up.applyQuaternion(g.quaternion); cam.lookAt(tmp); cam.position.y += (Math.random() - .5) * Math.abs(who.v) * .00012; } else { cam.position.set(...c.eye); cam.lookAt(...c.to); }
    cam.fov = c.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); flare();
  }
  if (c.cut) eyeWas.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); // nothing to streak from after a cut
  u.sp.value = 0; u.nos.value = 0; u.seed.value = clock % 10; u.was.value.copy(eyeWas); u.inv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); u.eye.value.copy(cam.position); u.shut.value = clamp(1 / 48 / Math.max(real, .004), .3, 1.6); u.lens.value.set(c.focus || 8, c.blur, .08); boxes(play.s, who.v); for (const e of reel.cars) (e.wasAt ||= new THREE.Vector3()).copy(e.vis.g.position);
  const D = cam.position.distanceTo(me.vis.g.position), rate = c.cut || !(dt > 0) ? 0 : (D - play.D) / dt; play.D = D; play.on = c.inside || c.mount && who === me; play.cv = c.cut || !(dt > 0) ? 0 : (c.s - was) / dt; play.hear = play.on ? 1 : Math.min(1, 1.5 / (1 + (D / 13) ** 1.6)); play.pitch = lerp(.6, 1, c.slow) * (play.on ? 1 : clamp(343 / (343 + rate), .72, 1.4));
  UI.tv(play.t - reel.t[0], play.dir.end - reel.t[0], who, `${speed(who.v)} ${unit()}`, real);
}
let boardAt = 0; function hud() {
  const racers = [...rivals.filter(r => !r.out), me].sort((a, b) => b.s - a.s), i = racers.indexOf(me), o = racers[i ? i - 1 : 1], hot = mode === 'race' && !opt.brake && !me.crash && me.v > 20 && tooFast(me, path) > 3; let q = 0; if (hot) for (let s = 0; s < 160; s += 10) { const k = at(path.k, me.s + s); if (Math.abs(k) > Math.abs(q)) q = k; }
  panel.draw({ place: place6() + 1, of: racers.length, gap: o ? { name: o.name, m: Math.abs(o.s - me.s) | 0, ahead: i > 0 } : null, time, best: store[bestKey()], lap: path.lap ? Math.floor((me.s - path.line) / path.lap) + 1 : 0, laps: path.laps || 0, goal: goal.textContent, speed: speed(me.v), unit: unit(), gear: me.v < -.3 ? 'R' : me.gear, manual: !me.auto, rpm: me.rpm, nos, burn, shift: me.shift > 0, tow, bend: Math.sign(q), inside: cockpit.g.visible || !!(finC && endCam < 2.1), path, at, me, others: rivals });
  if (world.order && Math.abs(clock - boardAt) > 1.5) { boardAt = clock; const lap = clamp(Math.floor((me.s - path.line) / path.lap) + 1, 1, path.laps); world.order(racers.map((r, j) => [r === me ? 'YOU' : r.name.toUpperCase(), j ? '+' + ((racers[0].s - r.s) / Math.max(racers[0].v, 20)).toFixed(1) : 'LEADER', r === me]), `LAP ${lap}/${path.laps}`); }
}
// ---- the garage: the home and garage screens ----
const garage = await makeGarage(R), camG = { x: .75, v: 0 }; let inside = false;
function indoors(dt) {
  const v = me.vis, g = v.g, U = post.U; if (!inside) { inside = true; garage.enter(); resetReflect(); carMats.lamp.emissiveIntensity = 2.6; carSun.value = carDisc.value = 1; carRain.value.x = 0; }
  if (g.parent !== garage.scene) { // a car just driven in: parked straight, front wheels turned to the camera
    garage.scene.add(g); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0); v.body.position.set(0, 0, 0); v.body.rotation.set(0, 0, 0); v.body.visible = true; v.blob.visible = true; v.flame.visible = cockpit.g.visible = false; v.dirt(0); v.damage(0); v.mats.tail.emissiveIntensity = .5;
    for (const w of v.wheels) { w.hub.visible = w.spokes.visible = true; w.blur.visible = false; w.hub.position.y = .341; w.hub.rotation.y = w.front ? .36 : 0; }
    garage.park(career.own.map(K.carById).filter(i => i !== carI).map(i => ({ id: CARS[i].id, color: store['paint' + i] ?? CARS[i].color, finish: store.finish })));
  }
  clock += dt; const a = 2.62 + orbitA + Math.sin(clock * .13) * .55, r = 6.9, o = ease(camG, UI.screen === 'garage' ? -.28 : .75, 4, dt); cam.up.set(0, 1, 0); cam.position.set(-Math.sin(a) * r, 1.05, Math.cos(a) * r); cam.lookAt(-Math.cos(a) * o, .52, -Math.sin(a) * o); cam.fov = 46; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  U.sp.value = U.sun.value.z = U.rays.value = U.leaf.value = U.nos.value = 0; U.bloom.value = .09; U.tint.value.set(1, 1, 1); U.film.value.set(.55, .42, 1.06, 0); U.lens.value.set(r, 1.5, .34); U.seed.value = clock % 10; R.toneMappingExposure = 1.35;
  garage.frame(dt, v, k => sfx[k]()); garage.shade(v, cam.position); garage.mirror(cam, post.rt.width, post.rt.height); post.render(garage.scene, cam);
}
// ---- shadows ----
const sunny = fineSun(sunL), lightE = { hemi: new THREE.Color(), sun: new THREE.Color() }; scene.onAfterRender = sunny.done;
function shadows() {
  const T = world.T, who = play?.dir.who ?? me, near = all.filter(e => e.vis.g.visible && !e.dead && !e.out && !e.ghost && e.vis.under && e.vis.g.position.distanceToSquared(cam.position) < 40000); sunny.follow(who.vis, near.map(e => e.vis), world.root);
  lightE.sky = scene.environment; lightE.env = Math.PI * scene.environmentIntensity; lightE.hemi.copy(hemi.color).multiplyScalar(hemi.intensity); lightE.sun.copy(sunL.color).multiplyScalar(world.floodlit ? 0 : sunL.intensity); lightE.dir = world.sun; lightE.moon = +!sunL.castShadow; lightE.night = Math.max(T.night ? 1 : 0, tunnelMix); lightE.head = head.intensity; lightE.flood = !!world.floodlit; lightE.lamps = world.lamps;
  shade(R, near.map(e => ({ vis: e.vis, sun: Math.max(0, world.sunAt(e.s, e.vis.g.position.x, e.vis.g.position.z)), burn: e === me ? burn : e.burn, brk: e.brk, head: e === who })), cam.position, lightE, path);
}
// ---- loop ----
let last = performance.now(), late = 0, frames = 0;
function frame(now, forced, skip) {
  if (muted !== away) audio.suspend(muted = away);
  if (away && forced === undefined && mode !== 'race' && ++frames % 20) return; // in the background: idle, so the fanless Mac stays cool
  if (play?.hold) { last = now; UI.pad(pad(), 0); driveAudio(me, false, {}); return post.render(scene, cam); }
  slo = play ? play.slow : mode === 'end' && finC ? lerp(.32, 1, smooth(1.2, 1.9, endCam)) : 1 - .65 * calm; const gap = (now - last) / 1000, dt = (forced ?? clamp(gap, 0, .05)) * slo; last = now; UI.pad(pad(), dt);
  if (mode === 'menu' && !photo && (UI.screen === 'home' || UI.screen === 'garage')) { indoors(dt); musicTick({ track: 'menu', heat: 0 }); return driveAudio(me, false, { hall: garage.lit.x }); }
  if (inside) { inside = false; garage.leave(); grade(); resetReflect(); scene.add(me.vis.g); }
  if (photo) { orbitA += (K1('ArrowRight') - K1('ArrowLeft')) * dt * 1.3; photo.p = clamp(photo.p + (K1('ArrowUp') - K1('ArrowDown')) * dt, -.05, 1.2); const g = me.vis.g.position, r = photo.r, c = Math.cos(photo.p); cam.up.set(0, 1, 0); cam.position.set(g.x - Math.sin(orbitA) * r * c, g.y + .35 + Math.sin(photo.p) * r, g.z + Math.cos(orbitA) * r * c); cam.lookAt(g.x, g.y + .6, g.z); cam.fov = 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cockpit.g.visible = false; me.vis.body.visible = true; for (const w of me.vis.wheels) w.hub.visible = true; post.U.sp.value = 0; post.U.sun.value.z = 0; world.update(clock, cam.position, me.s, 0); return post.render(scene, cam); }
  if (mode !== 'pause') {
    clock += dt; calm = Math.max(0, calm - dt / slo / .8); if (play) played(dt); else if (rew) unwind(dt); else if (mode !== 'menu') { const n = Math.max(1, Math.round(dt / HZ)); for (let i = 0; i < n; i++) step(dt / n); if (mode === 'race') tally(dt); events(); if (mode === 'race') keep(); /* whole steps every frame: a fixed step would beat against 60 Hz and judder */ if (mode === 'race' || mode === 'end' && endCam < 3.4) { me.burn = burn; reel.now = (reel.now || 0) + dt; film(reel, reel.now, reel.cars ||= all.filter(e => !e.ghost), path, dmg); } }
    BLINK.clear(); for (const e of all) place(e, dt); play ? direct(dt, dt / slo) : camera(dt); dbg?.frame(dt); feel(dt); musicTick({ track: mode === 'menu' ? 'menu' : STAGES[stI].id, heat: clamp(me.v / 80, 0, 1) });
    panel.tick(dt); feedT -= dt;
    const g = (play?.dir.who ?? me).vis.g; sunL.target.position.copy(g.position); tmp.set(Math.sin(camH), 0, -Math.cos(camH)).multiplyScalar(mode === 'menu' || play ? 0 : 26); sunL.target.position.add(tmp); sunL.target.position.set(...sunL.target.position.toArray().map(v => Math.round(v * 4) / 4)); sunL.position.copy(sunL.target.position).addScaledVector(world.sun, 200);
    tunnelMix += ((world.tunnelAt(play ? play.s : me.s) ? 1 : 0) - tunnelMix) * Math.min(1, dt * 4); const T = world.T, bolt = stormy(T) ? thunder(dt, T) * (1 - tunnelMix) : 0; hemi.intensity = T.hemi[2] * (1 - tunnelMix * .72) * (1 + bolt * (T.night ? 2.2 : .9)); scene.environmentIntensity = T.env * (1 - tunnelMix * .8); { let q = 1; for (const o of all) { const g = o.s - me.s; if (o !== me && !o.dead && !o.out && !o.ghost && g > 0 && g < 30 && Math.abs(o.d - me.d) < 3.5) q = Math.min(q, (g / 30) ** 1.3); } headK += (Math.max(q, .05) - headK) * Math.min(1, dt * 6); head.intensity = (T.night ? 420 : tunnelMix * 110) * headK; } /* dipped beam: a white van 6 m ahead must not turn into a lamp */
    head.position.set(0, .62, -me.L / 2 - .15).applyMatrix4(g.matrixWorld); head.target.position.set(0, -.6, -30).applyMatrix4(g.matrixWorld);
    { const wet = T.rain && !T.snow; carRain.value.set(wet && mode !== 'menu' ? 1 - tunnelMix * .5 : 0, clock); const muck = (T.snow ? .5 : wet ? .55 : STAGES[stI].id === 'mesa' ? .8 : STAGES[stI].id === 'city' ? .3 : .45), soil = T.snow ? 0x9a9c9e : STAGES[stI].id === 'mesa' ? 0xa06a48 : wet ? 0x5a5044 : 0x7a6a56; for (const e of [me, ...rivals]) e.vis.dirt(mode === 'menu' ? 0 : muck * clamp(e.s / path.finish, 0, 1) ** .6, soil); for (const e of rivals) e.vis.damage((e.dent || 0) * (play ? play.t / play.dir.end : 1)); } // the further, the dirtier; and every knock leaves its mark
    PASS.value.set(g.position.x, g.position.z, 0, clamp(Math.abs(me.v) / 60, 0, 1.2)); world.update(clock, cam.position, play ? play.s : me.s, dt, play?.back); carSun.value += (world.sunAt(me.s, g.position.x, g.position.z) - carSun.value) * Math.min(1, dt * 7 || 1); R.toneMappingExposure = T.exposure * (1 + Math.max(tunnelMix * .7, (1 - carSun.value) * .5)); { const u = smokeU, g = me.vis.g, S = me.vis.shell; u.now.value += dt; u.sun.value.copy(world.sun); u.sunC.value.copy(sunL.color).multiplyScalar(sunL.intensity * .23 * (1 - tunnelMix)); u.amb.value.copy(hemi.color).multiplyScalar(hemi.intensity * (T.night ? .5 : .3)); u.lampP.value = me.vis.lamps.P.value; u.lampC.value = me.vis.lamps.C.value; tmp.set(0, .7, S.tail).applyMatrix4(g.matrixWorld); u.tail.value.set(tmp.x, tmp.y, tmp.z, 0); const lit = T.night ? 1 : .3; u.tailC.value.setRGB(burn * .12 * lit, burn * .4 * lit, burn * 2 * lit); }
    if (mode !== 'menu' && !play && (frames & 1 || forced)) hud(); if (cockpit.g.visible) { cockpit.wheel.rotation.z = -me.steer * 1.5; cockpit.update(me, cam, world, set.kmh, path, rivals, STAGES[stI].name, frames); if (frames % 2 && !skip) { mirrorCam.position.copy(cam.position); mirrorCam.quaternion.copy(g.quaternion); mirrorCam.rotateY(Math.PI); mirrorCam.translateZ(-2.4); const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(mirrorRT); R.render(scene, mirrorCam); R.setRenderTarget(null); R.toneMapping = tm; R.shadowMap.autoUpdate = sh; } }
  }
  if (mode === 'pause') musicTick({ track: STAGES[stI].id, heat: 0 }); // muffled, and the engines stop: menu clicks stay audible
  driveAudio(me, mode === 'race' || mode === 'count' || mode === 'end', { tunnel: tunnelMix, echo: STAGES[stI].id === 'city' ? 1 : 0, rain: world.T.snow ? 0 : world.T.rain ?? 0, wet: world.T.wet, cab: view === 1 && !play && mode !== 'menu' && mode !== 'end' ? 1 : 0, wipe: clock, burn, hear: play?.hear, pitch: play?.pitch, others: play ? all.filter(o => o !== me && !o.dead && !o.out && !o.ghost && Math.abs(o.s - play.s) < 130).map(o => ({ gap: o.s - play.s, dv: (play.cv - vs(o)) * Math.sign(o.s - play.s), side: tmp.subVectors(o.vis.g.position, cam.position).normalize().dot(tmp2.setFromMatrixColumn(cam.matrixWorld, 0)) * Math.hypot(o.s - play.s, 3.2) * .12, rpm: o.rpm ?? .4, voice: o.spec?.voice ?? 0 })) : mode === 'menu' ? [] : all.filter(o => o !== me && !o.dead && !o.out && !o.ghost && Math.abs(o.s - me.s) < 70).map(o => ({ gap: o.s - me.s, dv: (me.v - vs(o)) * Math.sign(o.s - me.s), side: Math.sign(o.d - me.d), rpm: o.rpm ?? .4, voice: o.spec?.voice ?? 0 })) });
  if (mode !== 'pause' && !skip) { const lens = Math.tan(cam.fov * Math.PI / 360) / .554; for (const e of all) e.vis.lod(e.vis.g.position.distanceTo(cam.position) * lens); shadows(); if (me.vis.body.visible) { const far = all.filter(e => e.vis.g.visible && e.vis.g.position.distanceToSquared(me.vis.g.position) > 2500).map(e => e.vis.g); smoke.visible = false; world.close(1); for (const g of far) g.visible = false; reflect(R, scene, me.vis); for (const g of far) g.visible = true; world.close(0); smoke.visible = true; } if (mode === 'count') warmUp(); post.render(scene, cam); }
  // Drop internal resolution a notch if this Mac can't hold 60.
  frames++; if (!forced && (mode === 'race' || mode === 'count' && count < 2.3 || play) && gap < .1) { late = lerp(late, +(gap > .022), .008); if (late > .02 && ratio > .7 && frames > (mode === 'count' ? 40 : 150)) { ratio = Math.max(.7, ratio * (late > .3 ? .85 : .94)); frames = late = 0; if (!play) (store.fit ||= {})[fit()] = Math.min(1, (ratio / cap(1)) ** 2); resize(); } } // more than one frame in fifty is late: draw fewer pixels. Settled during the count-down, while nothing moves
}

// ---- menu ----
function setOpt(k, d = 1) { opt[k] = (opt[k] + d + OPTS[k][1].length) % OPTS[k][1].length; store.opt = opt; save(); reload(stI); }
function reload(i, m = moodI) { rule = { ...quick(), st: i, mood: m, type: 'race' }; $('load').innerHTML = ''; $('load').style.opacity = 1; setTimeout(() => { loadStage(i, m); setup(); UI.draw(); $('load').style.opacity = 0; }, 60); }
function pickCar(i, p) { carI = i; paint = p ?? store['paint' + i] ?? CARS[i].color; if (p !== undefined) store['paint' + i] = p; store.car = i; store.paint = paint; save(); setup(); UI.draw(); }
function pickStage(i, m = 0) { store.st = i; store.mood = m; save(); reload(i, m); }
const UI = menus({ $, store, save, career, set, volumes, opt, OPTS, COLORS, STAGES, CARS, K, fmt, moods, sfx, setOpt, pickCar, pickStage, drive: drive1, resume: pause, restart: () => rule.id ? drive1(rule) : drive1(), toMenu, snap, snapEnd, savePhoto, watch, unwatch, seek, follow: d => { play.dir.follow(d); seek(0); }, hold: () => { play.hold = !play.hold; }, get canWatch() { return reel.n > 60; }, resize: () => { ratio = cap(); resize(); }, get car() { return carI; }, get paint() { return paint; }, get stage() { return stI; }, get mood() { return moodI; }, get mode() { return mode; }, get rule() { return rule; }, get miles() { return (path.finish / (set.kmh ? 1000 : 1609)).toFixed(1) + (set.kmh ? ' km' : ' mi'); }, best: () => { rule = quick(); return store[bestKey()]; } });

addEventListener('pointerdown', initAudio); if (!moods(stI)[moodI]) moodI = 0; rule = quick(); loadStage(stI, moodI); setup(); UI.show('home'); initAudio(); $('load').style.opacity = 0;
R.setAnimationLoop(t => window.__hold || frame(t));
// Hook for automated play-tests.
window.__g = { get play() { return play; }, get reel() { return reel; }, watch, unwatch, seek, garage, opt, career, store, UI, drive: drive1, finish, snap, get rule() { return rule; }, get score() { return score; }, get tow() { return tow; }, get ghost() { return ghost; }, get dmg() { return dmg; }, set count(v) { count = v; }, post, scene, storm, STORM, world: () => world, res(r) { ratio = r; resize(); }, get rivals() { return rivals; }, get nos() { return nos; }, get burn() { return burn; }, set nos(v) { nos = v; }, frame, start, toMenu, pickCar, loadStage, setup, keys, get me() { return me; }, get traffic() { return traffic; }, get mode() { return mode; }, get path() { return path; }, get ratio() { return ratio; }, info: () => R.info.render, mem: () => R.info.memory, set view(v) { view = v; } };
