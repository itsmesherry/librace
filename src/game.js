import * as THREE from 'three';
import { makePost } from './post.js';
import { CARS, COP, STAGES, LANE, WALL, clamp, lerp, noise, smooth, ease, pull, line, follow, buildPath, sample, height, at, newCar, stepCar, steerTo, assist, tooFast, brakeHelp, autopilot, collide, curveSpeed, crash, vs } from './sim.js';
import { buildWorld, MOODS } from './world.js';
import * as K from './career.js';
import { menus } from './menu.js';
import { makeCar, makeCockpit, SHELL_LEN, carMats, carSun, reflect, resetReflect } from './cars.js';
import { initAudio, driveAudio, musicTick, sfx, audio } from './audio.js';

const $ = id => document.getElementById(id), MPH = 2.237, START = 60, HZ = 1 / 120;
const show = (id, on) => $(id).classList.toggle('hide', !on);
const fmt = t => `${t / 60 | 0}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let store = {}; try { store = JSON.parse(localStorage.cb || '{}') || {}; } catch { } /* a damaged save must not stop the game */ const save = () => localStorage.cb = JSON.stringify(store);
const COLORS = [0xd81e12, 0xf2b705, 0x0f3f8f, 0x0c5b3c, 0xe4e6e8, 0x17181c, 0x5a1670];

const career = Object.assign(K.fresh(), store.career), set = Object.assign({ master: 8, music: 6, sfx: 10, kmh: 0, shake: 10, quality: 1, flash: 1, rumble: 1 }, store.set); store.career = career; store.set = set;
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
let budget = 2.25e6; // pixels drawn; an M1 Air holds 60 with this
const cap = () => Math.min(devicePixelRatio, set.quality > 1 ? 2 : 1.5, Math.sqrt(budget * [.7, 1, 1.45][set.quality] / (innerWidth * innerHeight))); let ratio = cap();
function resize() { R.setPixelRatio(ratio); R.setSize(innerWidth, innerHeight, false); post.setSize(innerWidth * ratio | 0, innerHeight * ratio | 0); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', () => { ratio = cap(); resize(); }); resize();
const mirrorRT = new THREE.WebGLRenderTarget(512, 144, { type: THREE.HalfFloatType }), mirrorCam = new THREE.PerspectiveCamera(17, 512 / 144, .5, 900);
const cockpit = makeCockpit(mirrorRT); cockpit.g.visible = false;

// ---- particles + skids ----
const PN = 720, pp = new Float32Array(PN * 3).fill(-999), pc = new Float32Array(PN * 4), ps = new Float32Array(PN), pk = new Float32Array(PN * 2), pv = Array.from({ length: PN }, () => ({ l: 0, v: [0, 0, 0] })); let pi = 0;
const pg = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pp, 3], ['col', pc, 4], ['size', ps, 1], ['kind', pk, 2]]) pg.setAttribute(k, new THREE.BufferAttribute(a, n));
const smokeT = new THREE.TextureLoader().load(new URL('../models/smoke.png', import.meta.url).href);
// Sparks are glowing dots (age -1). Smoke is a baked billow, spun per puff, lit by the sun, that thins into wisps as it ages.
const pts = new THREE.Points(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 900 }, t: { value: smokeT }, sun: { value: new THREE.Vector3() }, sunC: { value: new THREE.Color() }, amb: { value: new THREE.Color() } },
  vertexShader: `attribute vec4 col; attribute float size; attribute vec2 kind; varying vec4 c; varying vec4 rot; varying vec3 lit, hot; varying vec2 cell; uniform float h; uniform vec3 sun,sunC,amb;
    void main(){ c=col; vec4 m=modelViewMatrix*vec4(position,1.); float A=kind.x*40.+kind.y*(fract(kind.x*7.)-.5)*1.6; rot=vec4(sin(A),cos(A),kind.y,0.); cell=vec2(floor(fract(kind.x*3.)*2.),floor(fract(kind.x*5.)*2.));
      float f=pow(max(0.,dot(normalize(m.xyz),sun)),5.); lit=col.rgb*(amb*.8+sunC*(.4+f*1.6)); hot=col.rgb*sunC*.6; c.a*=smoothstep(1.8,4.8,-m.z); gl_Position=projectionMatrix*m; vec4 q=projectionMatrix*(m+vec4(0.,0.,min(size*.7,-m.z*.5),0.)); gl_Position.z=q.z/q.w*gl_Position.w; gl_PointSize=min(size*h/-m.z,380.); }`,
  fragmentShader: `varying vec4 c; varying vec4 rot; varying vec3 lit, hot; varying vec2 cell; uniform sampler2D t; uniform vec3 sun;
    void main(){ vec2 p=gl_PointCoord-.5; float r=dot(p,p)*4.; if(r>.92) discard; if(rot.z<0.){ gl_FragColor=vec4(c.rgb,c.a*(1.-r)*(1.-r)); return; }
      p.y=-p.y; mat2 R=mat2(rot.y,rot.x,-rot.x,rot.y); vec3 T=texture2D(t,(R*p*.98+.5+cell)*.5,2.6).rgb; float a=c.a*smoothstep(rot.z*.5,rot.z*.5+.9,T.r)*(1.-r*1.087); if(a<.006) discard;
      vec2 n=(T.gb-.5)*1.5*R; gl_FragColor=vec4(lit+hot*(n.x*sun.x+n.y*sun.y+sun.z*.6)+lit*n.y*.25,a); }` })); pts.frustumCulled = false; pts.renderOrder = 20; /* after every other see-through thing: the car's ground shadow used to darken smoke over the road but not over the bodywork */ scene.add(pts);
function puff(x, y, z, v, life, size, grow, col, a, g = 0) { const i = pi = (pi + 1) % PN; pp.set([x, y, z], i * 3); pc.set([...col, 0], i * 4); ps[i] = size; pk[i * 2] = Math.random(); pk[i * 2 + 1] = g ? -1 : 0; pv[i] = { l: life, L: life, v, grow, a, g }; } // g > 0 falls: a spark
function particles(dt) { for (let i = 0; i < PN; i++) { const q = pv[i]; if (q.l <= 0) { pc[i * 4 + 3] = 0; continue; } q.l -= dt; q.v[1] -= q.g * dt; const u = Math.min(1, 1 - q.l / q.L); /* past 1 the fade below is NaN, and one NaN pixel spreads through bloom and reflections */ if (!q.g) { const d = Math.exp(-dt * 1.7); q.v[0] = q.v[0] * d + .5 * dt; q.v[2] *= d; pk[i * 2 + 1] = u; } for (let k = 0; k < 3; k++) pp[i * 3 + k] += q.v[k] * dt; ps[i] += q.grow * dt * (q.g ? 1 : 1.5 - u); pc[i * 4 + 3] = Math.max(0, q.a * (q.g ? 1 - u : Math.min(1, u * 9) * (1 - u) ** 1.2)); } for (const k in pg.attributes) pg.attributes[k].needsUpdate = true; }
const SN = 700, sp = new Float32Array(SN * 12), sg = new THREE.BufferGeometry(); let si = 0; { const ix = []; for (let i = 0; i < SN; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); sg.setIndex(ix); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); }
const skids = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); skids.frustumCulled = false; scene.add(skids);
function skid(e, side, x, y, z, h) { const w = .09, a = [x - Math.cos(h) * w, y, z - Math.sin(h) * w, x + Math.cos(h) * w, y, z + Math.sin(h) * w], k = 'sk' + side; if (e[k]) { sp.set([...e[k], ...a], si * 12); si = (si + 1) % SN; sg.attributes.position.needsUpdate = true; } e[k] = a; }

// ---- options ----
const OPTS = { traffic: ['Traffic', ['One way', 'Two way', 'None']], level: ['Rivals', ['Easy', 'Normal', 'Hard']], police: ['Police', ['On', 'Off']], assist: ['Steering help', ['On', 'Off']], brake: ['Auto braking', ['Off', 'On']], kind: ['Event', ['Race', 'Time trial', 'Knockout', 'Style run', 'Escape']] };
const opt = Object.assign({ traffic: 0, level: 1, police: 0, assist: 0, brake: 0, kind: 0 }, store.opt);
// The rules of the event being driven: a quick race built from the options, or a career event.
let rule; const quick = () => { const type = ['race', 'trial', 'knockout', 'style', 'escape'][opt.kind]; return { type, st: stI, mood: moodI, level: opt.level, traffic: type === 'trial' ? 2 : type === 'style' && opt.traffic === 2 ? 0 : opt.traffic, police: type === 'escape' ? 0 : type === 'race' ? opt.police : 1, n: type === 'race' || type === 'knockout' ? 5 : 0 }; }, oneWay = () => rule.traffic !== 1;
// ---- state ----
let stI = STAGES[store.st] ? store.st : 0, moodI = store.mood ?? 0, carI = CARS[store.car] ? store.car : 0, paint = store.paint ?? CARS[carI].color, rivals = [], nos = .5, burn = 0, pops = 0, mode = 'menu', world, path, buzz = 0, me, cops = [], traffic = [], all = [];
let time = 0, clock = 0, count = 0, tickets = 0, view = store.view || 0, msgT = 0, chase = null, shake = 0, tunnelMix = 0, stopT = 0, lostT = 0, endCam = 0, muted = false, look = 0, wrong = 0;
const camP = new THREE.Vector3(), tmp = new THREE.Vector3(), Q = {}, keys = {};
const camR = { x: 0, v: 0 }, camA = { x: 0, v: 0 }, camF = { x: 58, v: 0 }; let camH = 0, lv = 0, tow = 0, launch = 0, press = 9, out = 0, chain = { p: 0, m: 1, t: 0 }, score = 0, rec = [], ghost = null, away = false, orbitA = 0, photo = null, dmg = 0, headK = 1;
const moods = i => MOODS[STAGES[i].id], NAMES = ['Reyes', 'Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Bishop'];
rule = quick();
function say(t, sub = '', s = 1.6) { $('msg').innerHTML = `${t}<small>${sub}</small>`; $('msg').style.opacity = 1; msgT = s; }

let loaded = '', envRT; function loadStage(i, mood = 0) {
  const key = [i, mood, oneWay()].join(); stI = i; moodI = mood; if (key === loaded) return; loaded = key; const st = STAGES[i];
  budget = st.id === 'pass' ? 1.85e6 : 2.25e6; ratio = cap(); resize(); resetReflect(); if (world) { scene.remove(world.root); world.dispose(); }
  path = buildPath(st); world = buildWorld(st, path, oneWay(), mood); scene.add(world.root); const T = world.T;
  scene.fog = new THREE.FogExp2(T.fog, T.fogD); sunL.color.set(T.sun); sunL.intensity = T.sunI; sunL.castShadow = !T.night; hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2]; R.toneMappingExposure = T.exposure;
  const es = new THREE.Scene(), fl = new THREE.Mesh(new THREE.SphereGeometry(3400, 16, 8, 0, 7, Math.PI / 2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.hemi[1]).multiplyScalar(T.night ? .4 : .7), side: THREE.BackSide })); es.add(world.dome, fl);
  if (T.night) for (let q = 0; q < 14; q++) { const b = new THREE.Mesh(new THREE.BoxGeometry(260, 90, 260), new THREE.MeshBasicMaterial({ color: new THREE.Color([0xffb060, 0x30a0ff, 0xff3080][q % 3]).multiplyScalar(3) })); b.position.set(Math.cos(q * .45) * 1800, 260 + q % 4 * 200, Math.sin(q * .45) * 1800); es.add(b); }
  world.dome.position.set(0, 0, 0); envRT?.dispose(); envRT = pmrem.fromScene(es, 0, 1, 6000, { size: 512 }); scene.environment = envRT.texture; world.root.add(world.dome); es.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); scene.environmentIntensity = T.env;
  head.intensity = T.night ? 420 : 0; carMats.lamp.emissiveIntensity = T.night ? 5 : .9; post.U.bloom.value = T.night ? .16 : .07; post.U.rays.value = T.rays; post.U.tint.value.set(...(T.tint || [1, 1, 1]));
  sp.fill(0); sg.attributes.position.needsUpdate = true;
}
const RC = [0x1450b8, 0xf2b705, 0x0c7a4a, 0xe4e6e8, 0x18a0a8, 0x8a1fb0];
function drop(e) { scene.remove(e.vis.g); e.vis.dispose(); }
function add(e, type, color, light, finish) { e.vis = makeCar(type, color, light, finish); e.L = e.vis.L; e.W = e.vis.W ?? (type === 'truck' ? 2.4 : 1.9); e.type = type; scene.add(e.vis.g); all.push(e); return e; }
const TC = [0x8b1e1e, 0x1f3d66, 0xd9dad5, 0x3b3f44, 0x6b7c5a, 0xb9a06a, 0x101216, 0x7c8894];
const TT = ['sedan', 'hatch', 'van', 'sedan', 'truck', 'hatch', 'bus'], ghostM = new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: .16, depthWrite: false });
function setup() { // place everything for the menu or a race
  ghost = null; rec = []; score = tow = launch = out = dmg = 0; press = 9; chain = { p: 0, m: 1, t: 0 }; if (me) me.vis.g.remove(cockpit.g); all.forEach(drop); all = []; cops = []; traffic = [];
  const id = CARS[carI].id, wet = world.T.grip, race = mode !== 'menu', sp0 = q => ({ ...q, grip: q.grip * wet });
  me = add(newCar(K.tuned(CARS[carI], career.up[id], wet), START, LANE[0]), id, paint, false, store.finish); me.name = 'You'; me.auto = !store.manual; me.vis.g.add(cockpit.g); cockpit.g.position.set(...me.vis.shell.eye);
  lv = clamp(rule.level - 1 - (rule.need === undefined ? 0 : (K.rating(id, career.up[id]) - rule.need) * .5), -1.2, 1.5); // a better car than the field makes the event easier
  rivals = []; const form = Array.from({ length: rule.n }, (_, i) => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map(q => q[1]); /* who is quick today */ if (race) RC.filter(c => c !== paint).slice(0, rule.n).forEach((col, i) => { const sp = rule.car ? CARS[K.carById(rule.car)] : CARS[(carI + 1 + i) % 4], r = add(newCar(sp0(sp), START + 9 * (i + 1), i % 2 ? LANE[0] : -LANE[0]), sp.id, rule.car ? 0x17181c : col, true); r.aim = r.d; r.rank = rule.n === 1 ? 3.3 : form[i]; r.mood = Math.random() * 6; r.slipT = 12 + Math.random() * 40; r.name = rule.boss || NAMES[i]; rivals.push(r); });
  if (race) {
    for (let i = 0; i < [14, 20, 0][rule.traffic]; i++) { const type = TT[i % TT.length], e = add({ v: 24, s: 0, d: 0, dir: 1, y: null, gy: 0, wreck: 0, yaw: 0, mass: type === 'truck' || type === 'bus' ? 3 : type === 'van' ? 1.5 : 1 }, type, TC[i % 8], true); traffic.push(e); spawn(e, 330 + i * 60); }
    const esc = rule.type === 'escape', cop1 = (s, d) => { const c = add(newCar(sp0(COP), s, d), 'cop', COP.color); c.state = 'wait'; cops.push(c); return c; };
    if (!rule.police) for (let s = esc ? 500 : 1300; s < path.finish - 500; s += esc ? 1000 : 1500) cop1(s + Math.random() * 400, 8.75);
    if (esc) for (let s = 1900; s < path.finish - 700; s += 1500) { const side = Math.random() < .5 ? -1 : 1; for (const d of [-6, -1.2]) { const c = cop1(s, d * side); c.state = 'block'; c.side = side; c.psi = side * 1.45; c.L = 2.2; c.W = 4.6; } }
    if (rule.type === 'trial' && store.ghosts?.[bestKey()]) { const g = store.ghosts[bestKey()]; ghost = add({ ...newCar(CARS[g.car] || CARS[0], START, LANE[0]), ghost: g.r }, (CARS[g.car] || CARS[0]).id, 0xffffff, true); ghost.vis.g.traverse(o => { if (o.isMesh) { o.material = ghostM; o.castShadow = false; } }); }
  }
  time = tickets = stopT = lostT = burn = 0; nos = .5; me.top = me.near = 0; chase = null; count = 3.6; me.dist = 0; camH = at(path.h, me.s); camP.set(0, 0, 0); shake = 0; $('msg').style.opacity = 0;
  document.querySelector('#tick').textContent = ''; for (const e of all) place(e, 0);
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
  if (c === 'KeyR' && mode === 'race' && !me.crash) { me.v = 0; me.psi = me.phi = me.yaw = me.steer = 0; me.d = LANE[0]; me.gear = 1; me.y = null; me.vy = 0; me.gy = undefined; }
}
function readInput(dt) {
  let st = KD('ArrowRight', 'KeyD') - KD('ArrowLeft', 'KeyA'), thr = KD('ArrowUp', 'KeyW'), brk = KD('ArrowDown', 'KeyS'), hand = KD('Space'), nx = KD('ShiftLeft', 'ShiftRight'); look = KD('KeyB'); const g = pad();
  if (g) {
    const b = i => g.buttons[i]?.value || 0, ax = g.axes[0]; if (Math.abs(ax) > .1) st = Math.sign(ax) * ((Math.abs(ax) - .1) / .9) ** 1.5; thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6)); hand ||= b(0); nx ||= b(2); look ||= b(1);
    if (mode === 'count' && b(7) > .5 && !padWas[7]) press = count; [[3, 'KeyC'], [5, 'KeyE'], [4, 'KeyQ'], [10, 'KeyH'], [8, 'KeyR']].forEach(([i, k]) => { if (b(i) > .5 && !padWas[i]) act(k); }); if (b(9) > .5 && !padWas[9]) pause(); padWas = g.buttons.map(q => q.value > .5);
  }
  steerTo(me, st, dt); const go = nx && nos > .01 && !me.crash && mode === 'race'; if (go && !burn) sfx.whoosh(); burn = go ? Math.min(1, burn + dt * 6) : Math.max(0, burn - dt * 4); nos = clamp(nos + (go ? -.24 / (1 + (me.spec.nitro || 0) * .15) : .018 + tow * .05) * dt, 0, 1); me.boost = 1 + burn * (.95 + (me.spec.nitro || 0) * .1) + tow * .16 + (launch > 0 ? .5 : 0); if (go) thr = 1;
  const i = { thr, brk, hand }; if (opt.assist) return opt.brake ? brakeHelp(me, i, path) : i; return assist(me, i, path, dt, !!opt.brake);
}

// ---- race ----
function start() { if (!rule.id) { rule = quick(); store.st = stI; store.mood = moodI; } store.car = carI; store.paint = paint; save(); loadStage(rule.st, rule.mood); mode = 'count'; UI.show(null); show('hud', 1); setup(); $('best').textContent = store[bestKey()] ? 'Best ' + fmt(store[bestKey()]) : ''; $('goal').textContent = ''; document.activeElement?.blur(); }
function drive1(ev) { rule = ev || quick(); $('load').innerHTML = ev ? `${ev.name}<small>${K.TYPES[ev.type][1]}</small>` : 'COASTBREAKER'; $('load').style.opacity = 1; setTimeout(() => { start(); count = 4.1; let n = 4; const lift = () => n-- ? requestAnimationFrame(lift) : $('load').style.opacity = 0; lift(); /* first frames compile and upload behind the curtain */ }, 80); }
function toMenu(scr) { mode = 'menu'; photo = null; show('hud', 0); rule = { ...quick(), type: 'race' }; setup(); UI.show(typeof scr === 'string' ? scr : 'home'); }
let was; function pause() { if (mode === 'race' || mode === 'count') { was = mode; mode = 'pause'; UI.show('pause'); } else if (mode === 'pause') { if (photo) return snapEnd(); mode = was; UI.show(null); document.activeElement?.blur(); } }
function snap() { photo = { p: .22, r: 6.2 }; orbitA = camH + .7; UI.show('photo'); show('hud', 0); }
function snapEnd() { photo = null; UI.show('pause'); show('hud', 1); }
function savePhoto() { post.render(scene, cam); $('c').toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `coastbreaker-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }); }
const NTH = ['WINNER', '2ND PLACE', '3RD PLACE', '4TH PLACE', '5TH PLACE', '6TH PLACE'], bestKey = () => `best-${stI}-${rule.traffic}${moodI ? '-m' + moodI : ''}${rule.type === 'trial' ? '-t' : ''}`;
const place6 = () => rivals.filter(r => !r.out && (r.done || r.s > me.s)).length;
function table(lost) { // final order, with ticket penalties; cars still driving are timed at their current pace
  const t = time + tickets * 10; return [...rivals.map(r => ({ name: r.name, car: r.spec.name, out: r.out, t: r.out ? 1e6 - r.out : r.done || time + Math.max(0, path.finish - r.s) / Math.max(r.v, 30) })), { name: 'You', me: 1, car: me.spec.name, out: lost, t: lost ? 1e6 - time : t }].sort((a, b) => a.t - b.t);
}
function bank() { if (chain.p) { score += chain.p * chain.m | 0; $('pop').textContent = `+${(chain.p * chain.m | 0).toLocaleString('en')}`; pops = 1; } chain = { p: 0, m: 1, t: 0 }; }
function finish(why) { // why: jail, out (knocked out), or nothing for a clean finish
  if (mode === 'end') return; bank(); const jail = why === 'jail', t = time + tickets * 10, k = bestKey(), order = table(why === 'out'), pl = order.findIndex(o => o.me), done = !why; mode = 'end'; endCam = 0;
  const best = done && rule.type !== 'style' && (!store[k] || t < store[k]), hi = `score-${stI}-${moodI}`, bestS = done && rule.type === 'style' && score > (store[hi] || 0); if (best) { store[k] = t; if (rule.type === 'trial') (store.ghosts ||= {})[k] = { car: carI, r: rec }; } if (bestS) store[hi] = score;
  const res = { place: pl + 1, time: t, score, tickets, out: !!why }, medal = rule.id || rule.type !== 'race' ? K.judge(rule.id ? rule : { ...rule, need: 0, id: '' }, res) : done ? Math.max(0, 3 - pl) : 0, pay = rule.id ? K.award(career, rule, medal) : null; if (done && pl === 0 && rivals.length) store.wins = (store.wins || 0) + 1; save();
  const title = jail ? 'ARRESTED' : why === 'out' ? 'KNOCKED OUT' : rivals.length ? NTH[pl] : ['FINISHED', 'BRONZE', 'SILVER', 'GOLD'][medal], end = { title, medal, pay, order: rivals.length ? order : null, ev: rule.id ? rule : null, rows: [rule.type === 'style' ? ['Score', score.toLocaleString('en') + (bestS ? ' (new best)' : '')] : null, done ? ['Time', fmt(t) + (tickets ? ` with ${tickets * 10} s of tickets` : '') + (best ? ' (new record)' : '')] : ['Distance', ((me.s - START) / (set.kmh ? 1000 : 1609)).toFixed(1) + (set.kmh ? ' km' : ' mi')], ['Near misses', me.near || 0], ['Top speed', `${speed(me.top)} ${unit()}`]].filter(Boolean) };
  (medal ? sfx.win : sfx.lose)?.(); setTimeout(() => { if (mode !== 'end') return; show('hud', 0); UI.show('end', end); if (pay?.pay) sfx.cash?.(); }, jail ? 1500 : 2200); say(title, '', 2.4);
}
function dodge(c, want) { // steer an AI driver round slower cars
  let block = null, near = 1e9; const pace = Math.max(c.v, c.go || 0); /* the speed it wants, so matching a slow car still counts as being held up */ for (const o of all) { if (o === c || o.dead || o.out || o.ghost) continue; const g = o.s - c.s, cl = pace - vs(o); if (g > -3 && g < 12 + cl * 2.4 && cl > 1 && g < near && Math.abs(o.d - (c.aim ?? c.d)) < 2.4) { near = g; block = o; } }
  if (!block) { if (!(c.hold > 0)) c.aim = want; return; }
  let best = c.aim ?? c.d, bs = -1e9; for (const d of [-LANE[1], -LANE[0], LANE[0], LANE[1]]) { let sc = -Math.abs(d - c.d) * 3 - Math.abs(d - want); for (const o of all) { const g = o.s - c.s; if (o !== c && !o.dead && !o.out && !o.ghost && g > -6 && g < 25 + (pace - vs(o)) * 2.6 && Math.abs(o.d - d) < 2.3) sc -= 200 - g; } if (sc > bs) { bs = sc; best = d; } } c.aim = best; c.hold = .8;
}
function room(c) { let v = 200; for (const o of all) if (o !== c && !o.dead && !o.out && !o.ghost && Math.abs(o.d - c.d) < 1.95) { const g = o.s - c.s; if (g > 0 && g < 160) v = Math.min(v, follow(g - (c.L + o.L) / 2, Math.max(0, vs(o)), 14)); } return v; } // rivals brake for what they cannot get round
function step(dt) {
  const racing = mode === 'race'; if (racing) time += dt;
  if (mode === 'count') { const a = Math.ceil(count); count -= dt; const b = Math.ceil(count); if (b !== a && b < 4) { if (b > 0) { say(b, '', .8); sfx.beep(0); } else { const perfect = press < .4; say(perfect ? 'PERFECT START' : 'GO', '', .9); sfx.beep(1); mode = 'race'; if (perfect) { launch = 1.3; nos = Math.min(1, nos + .2); } } } const i = readInput(dt); me.rpm += ((i.thr ? .82 + Math.random() * .1 : .13) - me.rpm) * dt * 6; me.thr = i.thr; return; }
  if (mode === 'end') autopilot(me, path, dt, LANE[0], chase || me.s > path.length - 260 ? 0 : 32); else stepCar(me, readInput(dt), path, dt);
  me.top = Math.max(me.top || 0, me.v);
  // Rivals: each aims for its own gap to the player, so the pack stays racing instead of stretching out.
  launch -= dt; { let q = 0; for (const o of [...rivals, ...traffic]) { const g = o.s - me.s; if (!o.dead && !o.out && o.dir !== -1 && me.v > 35 && g > 4 && g < 32 && Math.abs(o.d - me.d) < 1.3) q = 1; } tow += (q - tow) * dt * (q ? 1.2 : 3); }
  me.pace = lerp(me.pace ?? 55, Math.max(me.v, 30), dt / 7); for (const r of rivals) {
    if (r.out) continue; const gap = r.s - me.s - (r.rank * 42 - 95 + lv * 95 + Math.sin(time * .06 + r.mood) * 16) * smooth(0, 900, me.s), bend = at(path.k, r.s + 40);
    if ((r.slipT -= dt) < 0 && Math.abs(bend) > .0028 && r.v > 28 && racing && !(r.hold > 0)) { r.slipT = 25 + Math.random() * 45; r.err = 1.8; } r.err = Math.max(0, (r.err || 0) - dt); // now and then one brakes too late: locks up, runs wide, gathers it in
    dodge(r, line(path, r.s) + (r.rank % 2 ? .8 : -.8)); if (r.err && !(r.hold > 0)) r.aim = clamp(-Math.sign(bend) * 5.6, -6, 6); r.hold -= dt; r.boost = clamp(1 - gap / 700, .7, 1.3);
    r.go = clamp(lerp(me.pace, r.spec.vmax * .88, clamp(.3 + lv * .1, .15, .5)) + lv * 3 - gap * .16, 34, 96);
    autopilot(r, path, dt, clamp(r.aim ?? r.d, -6.4, 6.4), r.done ? (r.s > path.length - 120 - r.rank * 9 ? 0 : 30) : Math.min(room(r), r.go), clamp(.81 + lv * .075 - gap / 2200, .62, 1) * (r.err > 1 ? 1.12 : r.err ? .86 : 1)); r.lock = r.err > .7 && r.err < 1.5 && r.v > 15;
    if (!r.done && r.s > path.finish) r.done = time;
  }
  for (const c of cops) cop(c, dt, racing);
  for (const t of traffic) { drive(t, dt); near(t, racing); }
  if (racing) rules(dt); if (ghost) haunt(ghost);
  if (racing && Math.abs(me.slip) > .2 && me.v > 14) nos = Math.min(1, nos + dt * .16);
  // contacts
  const live = all.filter(o => !o.dead && !o.ghost && !o.out);
  for (const a of [me, ...rivals, ...cops.filter(c => c.state !== 'wait' && !c.dead)]) for (const o of live) if (o !== a && Math.abs(o.s - a.s) < 9 && !(a.crash > 0 && o !== me)) { const hit = collide(a, o); if (hit > 0 && a === me) o.bump = time; if (hit > 1.5 && (a === me || o === me)) { hurt(hit); sfx.hit(hit); shake = Math.max(shake, Math.min(1, hit / 25)); sparks(me, hit); } }
  if (racing && me.s > path.finish) finish();
}
function hurt(p) { dmg = Math.min(1, dmg + p / 260); me.vis.damage?.(dmg); rumble(p / 22, 90 + p * 8); }
function rules(dt) { // what each kind of event adds to a plain race
  const y = rule.type, G = $('goal');
  if (y === 'trial') { if (time >= rec.length / 10) rec.push(+me.s.toFixed(1), +me.d.toFixed(2)); const t = K.targets({ need: 0, ...rule }), i = [2, 1, 0].find(i => time < t[i]); G.textContent = i === undefined ? 'Past bronze time' : `${['Bronze', 'Silver', 'Gold'][i]} ${fmt(t[i])}`; }
  if (y === 'escape') G.textContent = `Tickets ${tickets} of 3`;
  if (y === 'knockout') { const n = rivals.length + 1, mark = path.finish * (out + 1) / (n - .6), left = rivals.filter(r => !r.out); G.textContent = !left.length ? '' : `Last car out in ${Math.max(0, mark - Math.max(me.s, ...left.map(r => r.s))) | 0} m`; if (left.length && Math.max(me.s, ...left.map(r => r.s)) > mark) { out++; const last = left.reduce((a, b) => a.s < b.s ? a : b); if (last.s > me.s) return finish('out'); last.out = time; last.vis.g.visible = false; say(left.length === 1 ? 'LAST ONE STANDING' : `${last.name.toUpperCase()} IS OUT`, '', 1.5); sfx.medal?.(); } }
  if (y === 'style') { const sl = Math.abs(me.slip); if (sl > .17 && me.v > 12 && !me.crash && !me.air) { chain.p += dt * me.v * sl * 26; chain.m = Math.min(4, chain.m + dt * .15); chain.t = 1.7; } else if ((chain.t -= dt) < 0) bank(); if (me.crash) { if (chain.p > 60) say('CHAIN LOST', '', .9); chain = { p: 0, m: 1, t: 0 }; } else if (me.scrape) bank(); const left = K.PAR[stI] * 1.3 - time; if (left < 0) return finish(); G.textContent = `${fmt(left).slice(0, -3)} left   Score ${score.toLocaleString('en')}` + (chain.p > 5 ? `   +${chain.p | 0} x${chain.m.toFixed(1)}` : ''); }
}
function haunt(g) { const r = g.ghost, f = clamp(time * 5, 0, r.length / 2 - 1.001), i = f | 0, was = g.d; g.s = lerp(r[i * 2], r[i * 2 + 2], f - i); g.d = lerp(r[i * 2 + 1], r[i * 2 + 3], f - i); g.v = 40; g.y = null; g.psi = clamp((g.d - was) * 2, -.2, .2); }
function near(t, racing) { // squeezing past traffic charges the nitro
  const g = t.dead ? null : t.s - me.s, was = t.pg; t.pg = g; if (!racing || g === null || was == null || was * g > 0 || Math.abs(g) > 8) return;
  if (Math.abs(t.d - me.d) - (t.W + 1.9) / 2 < 1.15 && Math.abs(me.v - vs(t)) > 14 && !me.crash && !(time - t.bump < 1)) { nos = Math.min(1, nos + .16); if (rule.type === 'style') { chain.p += 180; chain.m = Math.min(4, chain.m + .5); chain.t = 3.2; } me.near = (me.near || 0) + 1; pops = 1; $('pop').textContent = `NEAR MISS x${me.near}`; sfx.whoosh(); }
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
function cop(c, dt, racing) {
  const g = c.s - me.s; if (c.dead) return;
  if (c.state === 'wait') { if (racing && !chase && Math.abs(g) < 45 && me.v * MPH > 85) { c.state = 'hunt'; chase = c; lostT = stopT = 0; say('PURSUIT', `Clocked at ${me.v * MPH | 0} in a 55`, 2); } return; }
  if (c.state === 'block') { if (c.crash > 0) stepCar(c, { thr: 0, brk: 1 }, path, dt); if (racing && !c.told && g > 0 && g < 420) { for (const o of cops) if (o.s === c.s) o.told = 1; say('ROADBLOCK', c.side > 0 ? '<<<  Keep left' : 'Keep right  >>>', 1.8); } return; }
  if (c.state === 'done') { autopilot(c, path, dt, 8.3, c.d < 7.6 ? 12 : 0); return; }
  // Hunt: close in, pull alongside, then slow in front of the player.
  const near = Math.abs(g) < 45, want = g > -9 && near ? clamp(me.d, -7, 7) : clamp(me.d + (g < -9 && g > -22 ? (me.d > 0 ? -2.6 : 2.6) : 0), -7, 7);
  dodge(c, want); c.hold -= dt; if (near) c.aim = want; c.boost = g < -80 ? 1.35 : 1.1;
  const v = g > 5 ? Math.max(0, Math.min(me.v - (g < 30 ? 7 : 22), g > 14 ? 30 : 99)) : g > -9 ? me.v + 6 : me.v + clamp(-g * .22, 5, 26);
  autopilot(c, path, dt, c.aim, v, 1.02);
  stopT = racing && me.v < 6 && Math.abs(g) < 70 && !me.crash ? stopT + dt : 0; lostT = Math.abs(g) > 260 ? lostT + dt : 0;
  if (stopT > 1.4) { tickets++; c.state = 'done'; chase = null; $('tick').textContent = `${tickets} of 3 tickets`; if (tickets >= 3) { chase = c; finish('jail'); } else say('BUSTED', 'Ticket: +10 seconds. Three and you are done.', 2.6); }
  else if (lostT > 2.5 || me.s > path.finish) { c.state = 'gone'; c.dead = true; c.vis.g.visible = false; chase = null; if (racing) say('ESCAPED', '', 1.4); }
}
function sparks(c, hit) { sample(path, c.s, c.d, Q); for (let i = 0; i < Math.min(26, 5 + hit); i++) puff(Q.x + (Math.random() - .5) * 2, c.y + .5, Q.z + (Math.random() - .5) * 2, [Math.sin(Q.h) * c.v * .7 + (Math.random() - .5) * 9, 1 + Math.random() * 5, -Math.cos(Q.h) * c.v * .7 + (Math.random() - .5) * 9], .5, .07, 0, [5, 2.6, .8], 1, 12); }

// ---- visuals ----
function spring(q, i, to, w, z, dt) { q[i + 1] += ((to - q[i]) * w * w - 2 * z * w * q[i + 1]) * dt; q[i] += q[i + 1] * dt; } // q[i] position, q[i + 1] speed
function place(e, dt) {
  const v = e.vis, t = !!e.dir; if (e.dead || e.out) return; if (mode !== 'menu') v.g.visible = Math.abs(e.s - me.s) < 1300; if (!v.g.visible) return;
  sample(path, e.s, e.d, Q); if (t || e.y === null || e.state === 'wait' || e.state === 'block' && !e.crash) e.y = Q.y; if (t) e.gy = Q.y;
  v.g.position.set(Q.x, e.y, Q.z); const yaw = t ? (e.dir < 0 ? Math.PI : 0) + e.yaw : e.psi, flat = e.air ? .4 : 1;
  v.g.rotation.set(Math.atan(Q.slope) * Math.cos(yaw) * flat, -(Q.h + yaw), -Math.atan(Q.bank) * Math.cos(yaw)); v.blob.visible = !e.air && !e.ghost;
  const b = v.body; if (dt > 0) { // the body rides on springs: leans, dives, squats, floats over crests and settles after a landing
    const q = e.sus ||= new Float32Array(7), av = Math.abs(e.v), up = t ? 0 : (e.vy - q[6]) / dt; q[6] = e.vy || 0;
    const rough = e.air ? 0 : (noise(e.s * (e.off ? .9 : .22), 3) - .5) * Math.min(1, av / 30) * (e.off ? .05 : .012);
    spring(q, 0, clamp((t ? 0 : e.alat) * .0042, -.07, .07) + (e.off ? rough * .5 : 0), 11, .55, dt); spring(q, 2, clamp((e.along || 0) * .003, -.046, .034), 10, .42, dt); spring(q, 4, e.air ? .045 : clamp(up * -.0022, -.03, .03) + rough, 14, .34, dt);
    b.rotation.z = q[0]; b.rotation.x = q[2]; b.position.y = q[4] = clamp(q[4], -.055, .06);
  } else if (e.sus) { e.sus.fill(0); b.rotation.set(0, 0, 0); b.position.y = 0; }
  if (t && e.v > 1 && mode !== 'menu' && (e.sig > 0 || Math.abs(e.lane - e.d) > .3 && e.wreck <= 0)) { const n = clock * 1.5 | 0; if (e.blink !== n && Math.abs(e.s - me.s) < 220) { e.blink = n; const h = Q.h + yaw, sd = Math.sign((e.sig > 0 ? e.to : e.lane) - e.d) * e.dir * (e.W / 2 - .16), fx = Math.sin(h), fz = -Math.cos(h), l = e.L / 2 + .06; puff(Q.x - fx * l - fz * sd, e.y + .82, Q.z - fz * l + fx * sd, [fx * e.v, Q.slope * e.v * e.dir, fz * e.v], .42, .34, 0, [6, 2.1, .1], 1, .01); } } // amber indicator
  if (e.crash > 0) { e.roll = (e.roll || 0) + e.spin * dt * (e.air ? 1 : .35); if (e.crash < .6) e.roll *= 1 - dt * 6; v.g.rotation.z += e.roll; v.g.rotation.y += e.roll * .35; v.g.position.y += Math.abs(Math.sin(e.roll)) * .9; } else e.roll = 0;
  const fast = Math.abs(e.v) > 13; for (const w of v.wheels) { w.spokes.visible = !fast; w.blur.visible = fast; w.spin.rotation.x -= e.v * dt / .345; if (w.front) w.hub.rotation.y = t ? 0 : -e.delta; }
  v.mats.tail.emissiveIntensity = (t ? e.brk : e.brk > .05) ? 4.5 : world.T.night ? 1.5 : .8;
  if (e === me) { v.flame.visible = burn > .05; v.flame.scale.set(1, 1, burn * (.7 + Math.random() * .7)); }
  if (e.type === 'cop') { const on = e.state === 'hunt' || e.state === 'block', f = clock * 7 % 1 < .5; v.mats.red.emissiveIntensity = on && f ? 14 : 0; v.mats.blue.emissiveIntensity = on && !f ? 16 : 0; }
  if (!t && !e.ghost && dt && mode !== 'menu') { // smoke, dust, skids
    const burnout = mode === 'count' ? e === me && e.thr > .5 : e.v < 15 && e.thr > .9 && e.gear === 1 && !e.off; // wheels spinning up off the line
    const sl = !e.air && (burnout || Math.abs(e.v) > 7 && (e.skid > .6 || e.lock || Math.abs(e.slip) > .16 || (e.hand && e.v > 9))), hard = burnout ? clamp(1.15 - e.v / 16, .25, 1) : clamp(Math.max(e.skid * .5, Math.abs(e.slip) * 2.2, e.hand ? .7 : 0), .2, 1); const h = Q.h + e.psi, px = Q.x, pz = Q.z, fx = Math.sin(h), fz = -Math.cos(h), rnd = a => (Math.random() - .5) * a;
    if (burnout) for (const w of v.wheels) if (!w.front) w.spin.rotation.x -= dt * 55 * hard;
    for (const s of [-1, 1]) {
      const rx = px + Math.cos(h) * s * .85 - fx * 1.35, rz = pz + Math.sin(h) * s * .85 - fz * 1.35, gy = e.y - Q.slope * 1.35;
      if (sl && !e.off) {
        if (e.v > 1) skid(e, s, rx, e.y + .02 - Q.slope * 1.3 - Q.bank * s * .8, rz, h);
        const back = burnout ? -4.5 * hard : e.v * .22; for (let q = e === me ? .55 * hard + .15 : .18 * hard; q > Math.random(); q--) puff(rx + rnd(.3) - fx * .2, gy + .16, rz + rnd(.3) - fz * .2, [fx * back + Math.cos(h) * s * (.5 + Math.random()) + rnd(1.4), .35 + Math.random() * .9, fz * back + Math.sin(h) * s * (.5 + Math.random()) + rnd(1.4)], 1 + Math.random() * (.5 + hard), .6, 1.7 + hard * .7, [.86, .86, .88], .42 + .55 * hard);
      } else e['sk' + s] = null;
      if (e.off && e.v > 12 && Math.random() < .5) puff(rx, gy + .2, rz, [fx * e.v * .3 + rnd(1), .9, fz * e.v * .3 + rnd(1)], 1.1, .6, 3.4, [.62, .48, .34], .35);
    }
    if (e.scrape && Math.random() < .7) sparks(e, 1);
  }
}
function events() { for (const [k, v] of me.ev) { if (k === 'wall') { hurt(v); sfx.hit(v); shake = Math.max(shake, Math.min(1, v / 14)); sparks(me, v); } if (k === 'crash') { hurt(60); sfx.hit(26); shake = 1; sparks(me, 26); say('WRECKED', '', 1.6); } if (k === 'land') { sfx.land(v); if (me.sus) me.sus[5] -= v * .16; shake = Math.max(shake, v / 18); rumble(v / 9, 120); } } for (const e of [me, ...rivals, ...cops]) e.ev.length = 0; }
const NOBOB = new Float32Array(7);
function feel(dt) { // what the tyres say, through the gamepad
  if ((buzz -= dt) > 0 || mode !== 'race' || !set.rumble || me.air || me.crash) return; const v = Math.abs(me.v), a = me.scrape ? .5 : me.off ? .22 + v * .005 : me.shift && me.thr > .6 ? .16 : Math.min(.4, me.skid * .22 + Math.max(0, Math.abs(me.slip) - .12) * .9) * smooth(5, 15, v) || burn * .12; if (a > .05) { buzz = .09; rumble(a, 110); }
}
function camera(dt) {
  const v = Math.abs(me.v), g = me.vis.g, orbit = mode === 'menu' || (mode === 'end'); const bob = me.sus || NOBOB; let fov = 58; ease(camR, pull(me), 3.5, dt); /* never raw acceleration: that steps with the key */ sample(path, me.s, me.d, Q); const h = Q.h, first = view === 1 && !orbit && !me.crash && !look;
  cockpit.g.visible = first; me.vis.body.visible = !first; for (const w of me.vis.wheels) w.hub.visible = !first; $('gauge').style.opacity = first ? 0 : 1; g.updateMatrixWorld(); cam.up.set(0, 1, 0);
  if (orbit) { const a = mode === 'menu' ? h + 2.62 + orbitA + Math.sin(clock * .13) * .55 : h + .6 + endCam * .22, r = mode === 'menu' ? 6.9 : 7.5; endCam += dt; cam.position.set(g.position.x + Math.sin(a) * -r, 0, g.position.z + Math.cos(a) * r); sample(path, me.s, me.d, Q); cam.position.y = Math.max(g.position.y + (mode === 'menu' ? 1.25 : 1.9), .6); tmp.set(Math.cos(a), 0, Math.sin(a)); cam.lookAt(g.position.x - tmp.x * (mode === 'menu' ? .75 : 0), g.position.y + (mode === 'menu' ? .42 : .7), g.position.z - tmp.z * (mode === 'menu' ? .75 : 0)); fov = 46; }
  else if (first) { cam.position.set(...me.vis.shell.eye).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); cam.rotateY(-clamp(me.steer * .035 - me.slip * .5, -.35, .35)); cam.rotateX(-.035 + bob[2] * .5); cam.rotateZ(bob[0] * .4); cam.position.y += bob[4] * .5; fov = 66; }
  else if (view === 2 && !me.crash && !look) { cam.position.set(0, .82, -me.L / 2 + .3).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); cam.rotateX(bob[2] * .8); cam.rotateZ(bob[0] * .8); cam.position.y += bob[4]; fov = 70; }
  else {
    const want = h + lerp(me.phi, me.psi, .35); camH += (want - camH) * Math.min(1, dt * 7); const a = look ? want + Math.PI : camH, r = 5.9 + camR.x;
    const sl = look ? -Q.slope : Q.slope, high = Math.max(0, me.y - Q.y), lag = ease(camA, high, 5, dt) - high; /* over a crest the car lifts away from the camera, which follows a beat later */ cam.position.set(g.position.x - Math.sin(a) * r, g.position.y + lag * .8 + 1.85 - sl * r * .75, g.position.z + Math.cos(a) * r);
    const dd = me.d - Math.sin(a - h) * r; if (Math.abs(dd) > WALL - .5) { const ex = dd - Math.sign(dd) * (WALL - .5); cam.position.x -= Math.cos(h) * ex; cam.position.z -= Math.sin(h) * ex; }
    cam.lookAt(g.position.x + Math.sin(a) * 6, g.position.y + lag * .5 + .95 + sl * 6, g.position.z - Math.cos(a) * 6); cam.rotateZ(-me.yaw * .05); fov = 58;
  }
  shake = Math.max(0, shake - dt * 2.2); const q = set.shake / 10 * shake * .16 + (orbit ? 0 : set.shake / 10 * (v / 95) ** 3 * .012 + (me.off && !me.air ? v * .0009 : 0)); cam.position.y += (Math.random() - .5) * q; cam.rotateZ((Math.random() - .5) * q * .3);
  fov += orbit ? 0 : (v / 90) ** 1.6 * 17 + burn * 8; cam.fov = ease(camF, fov, 5, dt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const u = post.U; u.sp.value = orbit || first ? 0 : clamp((v - 28) / 55, 0, 1) + burn * .5 + tow * .12; u.seed.value = clock % 10; u.nos.value = burn;
  tmp.copy(cam.position).addScaledVector(world.sun, 1000).project(cam); const vis = tmp.z < 1 ? smooth(1.5, .8, Math.max(Math.abs(tmp.x), Math.abs(tmp.y))) : 0; u.sun.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5, vis * (1 - tunnelMix * .7));
}
const gx = $('gauge').getContext('2d'), mxc = $('map').getContext('2d'); let mapPts;
$('scan').innerHTML = [10, 15, 20, 26, 34].map(h => `<i style="height:${h}px"></i>`).join('');
function hud() {
  const pl = place6(), racers = [...rivals.filter(r => !r.out), me].sort((a, b) => b.s - a.s), i = racers.indexOf(me), o = racers[i ? i - 1 : 1]; $('pos').innerHTML = rivals.length ? `${pl + 1}<small>/${rivals.filter(r => !r.out).length + 1}</small>` : ''; $('gap').textContent = o ? `${i ? 'Next car' : 'Lead'} ${Math.abs(o.s - me.s) | 0} m` : ''; $('time').textContent = fmt(time); $('pop').style.opacity = pops = Math.max(0, pops - .012); $('scan').style.display = cops.length ? '' : 'none'; $('tow').style.opacity = tow;
  const hot = mode === 'race' && !opt.brake && !me.crash && me.v > 20 ? tooFast(me, path) : 0; $('bend').style.opacity = hot > 3 ? 1 : 0; if (hot > 3) { let q = 0; for (let s = 0; s < 160; s += 10) { const k = at(path.k, me.s + s); if (Math.abs(k) > Math.abs(q)) q = k; } $('bend').textContent = q > 0 ? 'BRAKE  >>>' : '<<<  BRAKE'; }
  let near = 1e9; for (const c of cops) if (c.state === 'wait' && c.s > me.s) near = Math.min(near, c.s - me.s); const n = chase ? (clock * 6 % 2 | 0) * 5 : Math.ceil(clamp(1 - near / 700, 0, 1) * 5);[...$('scan').children].forEach((e, i) => e.className = i < n ? 'on' : ''); $('flash').style.opacity = chase && set.flash ? .5 + .5 * Math.sin(clock * 12) : 0;
  const x = gx; x.clearRect(0, 0, 580, 580); x.lineCap = 'butt'; const A = 2.35, Z = 4.7, cx = 290, cy = 290; x.fillStyle = '#0a0c11a8'; x.beginPath(); x.arc(cx, cy, 268, 0, 7); x.fill();
  const arc = (a, b, col, w, r) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, r, A + Z * a, A + Z * b); x.stroke(); }; arc(0, 1, '#ffffff26', 26, 232); arc(0, 1, '#ffffff1c', 12, 257); arc(0, nos, burn ? '#c8f4ff' : '#38b6ff', 12, 257); arc(.9, 1, '#ff3b3080', 26, 232); arc(0, clamp(me.rpm, 0, 1), me.rpm > .9 ? '#ff3b30' : '#ff6a2b', 26, 232);
  x.fillStyle = x.strokeStyle = '#f6efe2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 30px "Avenir Next"'; for (let i = 0; i <= 8; i++) { const a = A + Z * i / 8; x.lineWidth = 5; x.beginPath(); x.moveTo(cx + Math.cos(a) * 245, cy + Math.sin(a) * 245); x.lineTo(cx + Math.cos(a) * 216, cy + Math.sin(a) * 216); x.stroke(); x.fillText(i, cx + Math.cos(a) * 184, cy + Math.sin(a) * 184); }
  x.font = 'italic 900 168px "Avenir Next Condensed"'; x.fillText(speed(me.v), cx - 8, cy + 6); x.font = '600 30px "Avenir Next"'; x.fillText(unit(), cx, cy + 96); x.fillStyle = me.shift ? '#ff6a2b' : '#f6efe2'; x.font = 'italic 900 92px "Avenir Next Condensed"'; x.fillText(me.v < -.3 ? 'R' : me.gear, cx, cy + 192); if (!me.auto) { x.font = '700 24px "Avenir Next"'; x.fillText('MANUAL', cx, cy - 92); }
  const m = mxc; m.clearRect(0, 0, 300, 540); if (mapPts?.p !== path) { let a = 1e9, b = -1e9; for (const v of path.x) { a = Math.min(a, v); b = Math.max(b, v); } const zl = -path.z[path.n - 1], sc = Math.min(490 / zl, 250 / (b - a)); mapPts = { p: path, f: s => [150 + (at(path.x, s) - (a + b) / 2) * sc, 515 + at(path.z, s) * sc] }; }
  m.lineJoin = 'round'; for (const [w, c] of [[14, '#0a0c11b0'], [6, '#f6efe2']]) { m.strokeStyle = c; m.lineWidth = w; m.beginPath(); for (let s = 0; s <= path.finish; s += 40) m.lineTo(...mapPts.f(s)); m.stroke(); }
  const dot = (e, c, r) => { m.fillStyle = c; m.strokeStyle = '#0a0c11'; m.lineWidth = 4; m.beginPath(); m.arc(...mapPts.f(Math.min(e.s, path.finish)), r, 0, 7); m.fill(); m.stroke(); }; if (chase) dot(chase, '#3b7bff', 10); for (const q of rivals) if (!q.out) dot(q, '#ffd23b', 8); dot(me, '#ff6a2b', 13);
}
// ---- loop ----
let last = performance.now(), slow = 0, frames = 0;
function frame(now, forced, skip) {
  if (muted !== away) audio.suspend(muted = away);
  if (away && forced === undefined && mode !== 'race' && ++frames % 20) return; // in the background: idle, so the fanless Mac stays cool
  const dt = forced ?? clamp((now - last) / 1000, 0, .05); last = now; UI.pad(pad(), dt);
  if (photo) { orbitA += (K1('ArrowRight') - K1('ArrowLeft')) * dt * 1.3; photo.p = clamp(photo.p + (K1('ArrowUp') - K1('ArrowDown')) * dt, -.05, 1.2); const g = me.vis.g.position, r = photo.r, c = Math.cos(photo.p); cam.up.set(0, 1, 0); cam.position.set(g.x - Math.sin(orbitA) * r * c, g.y + .35 + Math.sin(photo.p) * r, g.z + Math.cos(orbitA) * r * c); cam.lookAt(g.x, g.y + .6, g.z); cam.fov = 40; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cockpit.g.visible = false; me.vis.body.visible = true; for (const w of me.vis.wheels) w.hub.visible = true; post.U.sp.value = 0; post.U.sun.value.z = 0; world.update(clock, cam.position, me.s, 0); return post.render(scene, cam); }
  if (mode !== 'pause') {
    clock += dt; if (mode !== 'menu') { const n = Math.max(1, Math.round(dt / HZ)); for (let i = 0; i < n; i++) step(dt / n); events(); /* whole steps every frame: a fixed step would beat against 60 Hz and judder */ }
    for (const e of all) place(e, dt); particles(dt); camera(dt); feel(dt); musicTick({ track: mode === 'menu' ? 'menu' : STAGES[stI].id, heat: chase ? 1 : clamp(me.v / 80, 0, .9) });
    if ((msgT -= dt) < 0) $('msg').style.opacity = 0;
    const g = me.vis.g; sunL.target.position.copy(g.position); tmp.set(Math.sin(camH), 0, -Math.cos(camH)).multiplyScalar(mode === 'menu' ? 0 : 26); sunL.target.position.add(tmp); sunL.target.position.set(...sunL.target.position.toArray().map(v => Math.round(v * 4) / 4)); sunL.position.copy(sunL.target.position).addScaledVector(world.sun, 200);
    tunnelMix += ((world.tunnelAt(me.s) ? 1 : 0) - tunnelMix) * Math.min(1, dt * 4); const T = world.T; hemi.intensity = T.hemi[2] * (1 - tunnelMix * .72); scene.environmentIntensity = T.env * (1 - tunnelMix * .8); { let q = 1; for (const o of all) { const g = o.s - me.s; if (o !== me && !o.dead && !o.out && !o.ghost && g > 0 && g < 30 && Math.abs(o.d - me.d) < 3.5) q = Math.min(q, (g / 30) ** 1.3); } headK += (Math.max(q, .05) - headK) * Math.min(1, dt * 6); head.intensity = (T.night ? 420 : tunnelMix * 110) * headK; } /* dipped beam: a white van 6 m ahead must not turn into a lamp */
    head.position.set(0, .62, -me.L / 2 - .15).applyMatrix4(g.matrixWorld); head.target.position.set(0, -.6, -30).applyMatrix4(g.matrixWorld);
    world.update(clock, cam.position, me.s, dt); carSun.value += (world.sunAt(me.s, g.position.x, g.position.z) - carSun.value) * Math.min(1, dt * 7 || 1); R.toneMappingExposure = T.exposure * (1 + Math.max(tunnelMix * .7, (1 - carSun.value) * .5)); pts.material.uniforms.h.value = innerHeight * ratio * .9; { const u = pts.material.uniforms; u.sun.value.copy(world.sun).transformDirection(cam.matrixWorldInverse); u.sunC.value.copy(sunL.color).multiplyScalar(sunL.intensity * .23 * (1 - tunnelMix)); u.amb.value.copy(hemi.color).multiplyScalar(hemi.intensity * (T.night ? .5 : .3)); }
    if (mode !== 'menu' && (frames & 1 || forced)) hud(); if (cockpit.g.visible) { cockpit.wheel.rotation.z = -me.steer * 1.5; cockpit.update(me); if (frames % 2 && !skip) { mirrorCam.position.copy(cam.position); mirrorCam.quaternion.copy(g.quaternion); mirrorCam.rotateY(Math.PI); mirrorCam.translateZ(-2.4); const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(mirrorRT); R.render(scene, mirrorCam); R.setRenderTarget(null); R.toneMapping = tm; R.shadowMap.autoUpdate = sh; } }
  }
  if (mode === 'pause') musicTick({ track: STAGES[stI].id, heat: 0 }); // muffled, and the engines stop: menu clicks stay audible
  driveAudio(me, chase && mode !== 'end' ? clamp(1 - Math.abs(chase.s - me.s) / 220, .1, 1) : 0, mode === 'race' || mode === 'count' || mode === 'end', { tunnel: tunnelMix, rain: world.T.rain ?? 0, wet: world.T.wet, burn, others: mode === 'menu' ? [] : all.filter(o => o !== me && !o.dead && !o.out && !o.ghost && Math.abs(o.s - me.s) < 70).map(o => ({ gap: o.s - me.s, dv: (me.v - vs(o)) * Math.sign(o.s - me.s), side: Math.sign(o.d - me.d), rpm: o.rpm ?? .4, voice: o.spec?.voice ?? 0 })) });
  if (mode !== 'pause' && !skip) { if (me.vis.body.visible) { pts.visible = false; reflect(R, scene, me.vis); pts.visible = true; } post.render(scene, cam); }
  // Drop internal resolution a notch if this Mac can't hold 60.
  frames++; if (!forced && mode === 'race' && dt < .045) { slow = lerp(slow, dt, .015); if (slow > .0182 && ratio > .7 && frames > 150) { ratio = Math.max(.7, ratio * .92); frames = 0; slow = .0165; resize(); } }
}

// ---- menu ----
function setOpt(k, d = 1) { opt[k] = (opt[k] + d + OPTS[k][1].length) % OPTS[k][1].length; store.opt = opt; save(); reload(stI); }
function reload(i, m = moodI) { rule = { ...quick(), st: i, mood: m, type: 'race' }; $('load').innerHTML = 'COASTBREAKER'; $('load').style.opacity = 1; setTimeout(() => { loadStage(i, m); setup(); UI.draw(); $('load').style.opacity = 0; }, 60); }
function pickCar(i, p) { carI = i; paint = p ?? store['paint' + i] ?? CARS[i].color; if (p !== undefined) store['paint' + i] = p; store.car = i; store.paint = paint; save(); setup(); UI.draw(); }
function pickStage(i, m = 0) { store.st = i; store.mood = m; save(); reload(i, m); }
const UI = menus({ $, store, save, career, set, volumes, opt, OPTS, COLORS, STAGES, CARS, K, fmt, moods, sfx, setOpt, pickCar, pickStage, drive: drive1, resume: pause, restart: () => rule.id ? drive1(rule) : drive1(), toMenu, snap, snapEnd, savePhoto, resize: () => { ratio = cap(); resize(); }, get car() { return carI; }, get paint() { return paint; }, get stage() { return stI; }, get mood() { return moodI; }, get mode() { return mode; }, get rule() { return rule; }, get miles() { return (path.finish / (set.kmh ? 1000 : 1609)).toFixed(1) + (set.kmh ? ' km' : ' mi'); }, best: () => { rule = quick(); return store[bestKey()]; } });

addEventListener('pointerdown', initAudio); if (!moods(stI)[moodI]) moodI = 0; rule = quick(); loadStage(stI, moodI); setup(); UI.show('home'); initAudio(); $('load').style.opacity = 0;
R.setAnimationLoop(t => window.__hold || frame(t));
// Hook for automated play-tests.
window.__g = { opt, career, store, UI, drive: drive1, finish, snap, get rule() { return rule; }, get score() { return score; }, get tow() { return tow; }, get ghost() { return ghost; }, get dmg() { return dmg; }, set count(v) { count = v; }, post, scene, world: () => world, res(r) { ratio = r; resize(); }, get rivals() { return rivals; }, get nos() { return nos; }, get burn() { return burn; }, set nos(v) { nos = v; }, frame, start, toMenu, pickCar, loadStage, setup, keys, get me() { return me; }, get cops() { return cops; }, get traffic() { return traffic; }, get mode() { return mode; }, get path() { return path; }, get ratio() { return ratio; }, info: () => R.info.render, mem: () => R.info.memory, set view(v) { view = v; } };
