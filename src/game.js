import * as THREE from 'three';
import { makePost } from './post.js';
import { CARS, COP, STAGES, LANE, WALL, clamp, lerp, smooth, buildPath, sample, height, at, newCar, stepCar, steerTo, assist, tooFast, brakeHelp, autopilot, collide, curveSpeed, crash, vs } from './sim.js';
import { buildWorld, THEMES } from './world.js';
import { makeCar, makeCockpit, SHELL_LEN, carMats, reflect, resetReflect } from './cars.js';
import { initAudio, driveAudio, musicTick, sfx, audio } from './audio.js';

const $ = id => document.getElementById(id), MPH = 2.237, START = 60, HZ = 1 / 120;
const show = (id, on) => $(id).classList.toggle('hide', !on);
const fmt = t => `${t / 60 | 0}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const store = JSON.parse(localStorage.cb || '{}'), save = () => localStorage.cb = JSON.stringify(store);
const COLORS = [0xd81e12, 0xf2b705, 0x0f3f8f, 0x0c5b3c, 0xe4e6e8, 0x17181c, 0x5a1670];

// ---- renderer ----
const R = new THREE.WebGLRenderer({ canvas: $('c'), powerPreference: 'high-performance' });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .12, 5000), pmrem = new THREE.PMREMGenerator(R);
const sunL = new THREE.DirectionalLight(0xffffff, 3), hemi = new THREE.HemisphereLight(); scene.add(sunL, sunL.target, hemi);
sunL.castShadow = true; sunL.shadow.mapSize.set(2048, 2048); Object.assign(sunL.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 420 }); sunL.shadow.bias = -.0004; sunL.shadow.normalBias = .05;
const head = new THREE.SpotLight(0xfff0d0, 0, 130, .5, .6, 1.2); scene.add(head, head.target);
const post = makePost(R);
let budget = 2.25e6; // pixels drawn; an M1 Air holds 60 with this
const cap = () => Math.min(devicePixelRatio, 1.5, Math.sqrt(budget / (innerWidth * innerHeight))); let ratio = cap();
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
      vec2 n=(T.gb-.5)*1.5*R; gl_FragColor=vec4(lit+hot*(n.x*sun.x+n.y*sun.y+sun.z*.6)+lit*n.y*.25,a); }` })); pts.frustumCulled = false; scene.add(pts);
function puff(x, y, z, v, life, size, grow, col, a, g = 0) { const i = pi = (pi + 1) % PN; pp.set([x, y, z], i * 3); pc.set([...col, 0], i * 4); ps[i] = size; pk[i * 2] = Math.random(); pk[i * 2 + 1] = g ? -1 : 0; pv[i] = { l: life, L: life, v, grow, a, g }; } // g > 0 falls: a spark
function particles(dt) { for (let i = 0; i < PN; i++) { const q = pv[i]; if (q.l <= 0) { pc[i * 4 + 3] = 0; continue; } q.l -= dt; q.v[1] -= q.g * dt; const u = Math.min(1, 1 - q.l / q.L); /* past 1 the fade below is NaN, and one NaN pixel spreads through bloom and reflections */ if (!q.g) { const d = Math.exp(-dt * 1.7); q.v[0] = q.v[0] * d + .5 * dt; q.v[2] *= d; pk[i * 2 + 1] = u; } for (let k = 0; k < 3; k++) pp[i * 3 + k] += q.v[k] * dt; ps[i] += q.grow * dt * (q.g ? 1 : 1.5 - u); pc[i * 4 + 3] = Math.max(0, q.a * (q.g ? 1 - u : Math.min(1, u * 9) * (1 - u) ** 1.2)); } for (const k in pg.attributes) pg.attributes[k].needsUpdate = true; }
const SN = 700, sp = new Float32Array(SN * 12), sg = new THREE.BufferGeometry(); let si = 0; { const ix = []; for (let i = 0; i < SN; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); sg.setIndex(ix); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); }
const skids = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); skids.frustumCulled = false; scene.add(skids);
function skid(e, side, x, y, z, h) { const w = .09, a = [x - Math.cos(h) * w, y, z - Math.sin(h) * w, x + Math.cos(h) * w, y, z + Math.sin(h) * w], k = 'sk' + side; if (e[k]) { sp.set([...e[k], ...a], si * 12); si = (si + 1) % SN; sg.attributes.position.needsUpdate = true; } e[k] = a; }

// ---- options ----
const OPTS = { traffic: ['Traffic', ['One way', 'Two way', 'None']], level: ['Rivals', ['Easy', 'Normal', 'Hard']], police: ['Police', ['On', 'Off']], assist: ['Steering help', ['On', 'Off']], brake: ['Auto braking', ['Off', 'On']] };
const opt = Object.assign({ traffic: 0, level: 1, police: 0, assist: 0, brake: 0 }, store.opt), oneWay = () => opt.traffic !== 1;
// ---- state ----
let stI = store.st ?? 0, carI = store.car ?? 0, paint = store.paint ?? CARS[carI].color, rivals = [], nos = .5, burn = 0, pops = 0, mode = 'menu', world, path, me, cops = [], traffic = [], all = [];
let time = 0, clock = 0, count = 0, tickets = 0, view = 0, msgT = 0, chase = null, shake = 0, tunnelMix = 0, stopT = 0, lostT = 0, endCam = 0, look = 0, wrong = 0;
const camP = new THREE.Vector3(), tmp = new THREE.Vector3(), Q = {}, keys = {};
let camH = 0;
function say(t, sub = '', s = 1.6) { $('msg').innerHTML = `${t}<small>${sub}</small>`; $('msg').style.opacity = 1; msgT = s; }

function loadStage(i) {
  stI = i; const st = STAGES[i];
  budget = st.id === 'pass' ? 1.85e6 : 2.25e6; ratio = cap(); resize(); resetReflect(); if (world) { scene.remove(world.root); world.dispose(); scene.environment?.dispose(); }
  path = buildPath(st); world = buildWorld(st, path, oneWay()); scene.add(world.root); const T = world.T;
  scene.fog = new THREE.FogExp2(T.fog, T.fogD); sunL.color.set(T.sun); sunL.intensity = T.sunI; sunL.castShadow = !T.night; hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2]; R.toneMappingExposure = T.exposure;
  const es = new THREE.Scene(), fl = new THREE.Mesh(new THREE.SphereGeometry(3400, 16, 8, 0, 7, Math.PI / 2, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.hemi[1]).multiplyScalar(T.night ? .4 : .7), side: THREE.BackSide })); es.add(world.dome, fl);
  if (T.night) for (let q = 0; q < 14; q++) { const b = new THREE.Mesh(new THREE.BoxGeometry(260, 90, 260), new THREE.MeshBasicMaterial({ color: new THREE.Color([0xffb060, 0x30a0ff, 0xff3080][q % 3]).multiplyScalar(3) })); b.position.set(Math.cos(q * .45) * 1800, 260 + q % 4 * 200, Math.sin(q * .45) * 1800); es.add(b); }
  world.dome.position.set(0, 0, 0); scene.environment = pmrem.fromScene(es, 0, 1, 6000, { size: 512 }).texture; world.root.add(world.dome); scene.environmentIntensity = T.env;
  head.intensity = T.night ? 420 : 0; carMats.lamp.emissiveIntensity = T.night ? 5 : .9; post.U.bloom.value = T.night ? .16 : .07; post.U.rays.value = T.night ? 0 : stI ? .55 : 1; post.U.tint.value.set(...(T.tint || [1, 1, 1]));
  sp.fill(0); sg.attributes.position.needsUpdate = true;
}
const RC = [0x1450b8, 0xf2b705, 0x0c7a4a, 0xe4e6e8, 0x18a0a8, 0x8a1fb0];
function drop(e) { scene.remove(e.vis.g); e.vis.dispose(); }
function add(e, type, color, light) { e.vis = makeCar(type, color, light); e.L = e.vis.L; e.W = type === 'truck' ? 2.4 : 1.9; e.type = type; scene.add(e.vis.g); all.push(e); return e; }
const TC = [0x8b1e1e, 0x1f3d66, 0xd9dad5, 0x3b3f44, 0x6b7c5a, 0xb9a06a, 0x101216, 0x7c8894];
function setup() { // place everything for the menu or a race
  if (me) me.vis.g.remove(cockpit.g); all.forEach(drop); all = []; cops = []; traffic = [];
  me = add(newCar(CARS[carI], START, LANE[0]), CARS[carI].id, paint); me.vis.g.add(cockpit.g); cockpit.g.position.set(...me.vis.shell.eye);
  rivals = []; if (mode !== 'menu') RC.filter(c => c !== paint).slice(0, 5).forEach((col, i) => { const sp = CARS[(carI + 1 + i) % 3], r = add(newCar(sp, START + 9 * (i + 1), i % 2 ? LANE[0] : -LANE[0]), sp.id, col, true); r.aim = r.d; r.rank = i; rivals.push(r); });
  if (mode !== 'menu') {
    for (let i = 0; i < [14, 20, 0][opt.traffic]; i++) { const type = i % 5 === 4 ? 'truck' : i % 2 ? 'hatch' : 'sedan', e = add({ v: 24, s: 0, d: 0, dir: 1, y: null, gy: 0, wreck: 0, yaw: 0, mass: type === 'truck' ? 3 : 1 }, type, TC[i % 8], true); traffic.push(e); spawn(e, 330 + i * 60); }
    if (!opt.police) for (let s = 1300; s < path.finish - 500; s += 1500) { const q = s + Math.random() * 400; const c = add(newCar(COP, q, 8.75), 'cop', COP.color); c.state = 'wait'; cops.push(c); }
  }
  time = tickets = stopT = lostT = burn = 0; nos = .5; me.top = 0; chase = null; count = 3.6; me.dist = 0; camH = at(path.h, me.s); camP.set(0, 0, 0); shake = 0; $('msg').style.opacity = 0;
  document.querySelector('#tick').textContent = ''; for (const e of all) place(e, 0);
}
function spawn(e, ahead) {
  for (let i = 0; i < 8; i++) { e.s = me.s + ahead + i * 45; e.dir = oneWay() || Math.random() < .5 ? 1 : -1; e.d = (oneWay() && Math.random() < .5 ? -1 : e.dir) * LANE[Math.random() * 2 | 0]; e.pg = null; if (!traffic.some(o => o !== e && Math.abs(o.s - e.s) < 28 && Math.abs(o.d - e.d) < 3)) break; }
  e.lane = e.d; e.cruise = (oneWay() ? 27 : 21) + Math.random() * 8 - (e.type === 'truck' ? 3 : 0); e.v = e.cruise; e.wreck = 0; e.yaw = 0; e.vis.g.visible = e.s < path.length - 60; e.dead = !e.vis.g.visible;
}

// ---- input ----
const pad = () => navigator.getGamepads?.().find(Boolean); let padWas = [];
const K = (...k) => k.some(q => keys[q]) ? 1 : 0;
addEventListener('keydown', e => {
  if (e.metaKey) return; if (/Arrow|Space|Tab/.test(e.code) && mode !== 'pause' && mode !== 'end') e.preventDefault(); if (e.repeat) return; keys[e.code] = 1; initAudio();
  const c = e.code;
  if (c === 'KeyM') { audio.music = !audio.music; if (mode !== 'menu') say(audio.music ? 'MUSIC ON' : 'MUSIC OFF', '', .8); }
  if (mode === 'menu') { const d = { ArrowRight: 1, ArrowLeft: -1, KeyD: 1, KeyA: -1 }[c], v = { ArrowDown: 1, ArrowUp: -1, KeyS: 1, KeyW: -1 }[c]; if (d) pickCar((carI + d + 3) % 3); if (v) pickStage((stI + v + 3) % 3); const o = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(c); if (o >= 0) setOpt(Object.keys(OPTS)[o]); if (c === 'Enter') { e.preventDefault(); start(); } return; }
  if (c === 'Escape' || c === 'KeyP') return pause();
  if (mode === 'pause' || mode === 'end') { const b = [...document.querySelectorAll(`#${mode} button`)], i = b.indexOf(document.activeElement); if (c === 'ArrowDown') b[(i + 1) % b.length].focus(); if (c === 'ArrowUp') b[(i - 1 + b.length) % b.length].focus(); return; }
  act(c);
});
addEventListener('keyup', e => delete keys[e.code]); addEventListener('blur', () => { for (const k in keys) delete keys[k]; if (mode === 'race') pause(); });
function act(c) {
  if (c === 'KeyC') view = (view + 1) % 3; if (c === 'KeyH') { sfx.horn(); for (const t of traffic) if (t.dir > 0 && t.s > me.s && t.s < me.s + 60 && Math.abs(t.d - me.d) < 2) t.lane = LANE[1] + LANE[0] - t.lane; }
  if (c === 'KeyT') { me.auto = !me.auto; say(me.auto ? 'AUTOMATIC' : 'MANUAL', me.auto ? '' : 'E up, Q down', 1); }
  if (!me.auto && mode === 'race') { if (c === 'KeyE' && me.gear < me.spec.gears.length) { me.gear++; me.shift = .13; } if (c === 'KeyQ' && me.gear > 1 && me.v / me.spec.gears[me.gear - 2] < 1.02) { me.gear--; me.shift = .08; } }
  if (c === 'KeyR' && mode === 'race' && !me.crash) { me.v = 0; me.psi = me.phi = me.yaw = me.steer = 0; me.d = LANE[0]; me.gear = 1; me.y = null; me.vy = 0; me.gy = undefined; }
}
function readInput(dt) {
  let st = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'), thr = K('ArrowUp', 'KeyW'), brk = K('ArrowDown', 'KeyS'), hand = K('Space'), nx = K('ShiftLeft', 'ShiftRight'); look = K('KeyB'); const g = pad();
  if (g) {
    const b = i => g.buttons[i]?.value || 0, ax = g.axes[0]; if (Math.abs(ax) > .1) st = Math.sign(ax) * ((Math.abs(ax) - .1) / .9) ** 1.5; thr = Math.max(thr, b(7)); brk = Math.max(brk, b(6)); hand ||= b(0); nx ||= b(2); look ||= b(1);
    [[3, 'KeyC'], [5, 'KeyE'], [4, 'KeyQ'], [10, 'KeyH'], [8, 'KeyR']].forEach(([i, k]) => { if (b(i) > .5 && !padWas[i]) act(k); }); if (b(9) > .5 && !padWas[9]) pause(); padWas = g.buttons.map(q => q.value > .5);
  }
  steerTo(me, st, dt); const go = nx && nos > .01 && !me.crash && mode === 'race'; if (go && !burn) sfx.whoosh(); burn = go ? Math.min(1, burn + dt * 6) : Math.max(0, burn - dt * 4); nos = clamp(nos + (go ? -.24 : .018) * dt, 0, 1); me.boost = 1 + burn * .95; if (go) thr = 1;
  const i = { thr, brk, hand }; if (opt.assist) return opt.brake ? brakeHelp(me, i, path) : i; return assist(me, i, path, dt, !!opt.brake);
}

// ---- race ----
function start() { store.st = stI; store.car = carI; store.paint = paint; save(); mode = 'count'; show('menu', 0); show('end', 0); show('pause', 0); show('hud', 1); setup(); $('best').textContent = store[bestKey()] ? 'Best ' + fmt(store[bestKey()]) : ''; document.activeElement?.blur(); }
function toMenu() { mode = 'menu'; show('hud', 0); show('end', 0); show('pause', 0); show('menu', 1); setup(); }
let was; function pause() { if (mode === 'race' || mode === 'count') { was = mode; mode = 'pause'; show('pause', 1); $('resume').focus(); } else if (mode === 'pause') { mode = was; show('pause', 0); document.activeElement.blur(); } }
const NTH = ['WINNER', '2ND PLACE', '3RD PLACE', '4TH PLACE', '5TH PLACE', '6TH PLACE'], bestKey = () => `best-${stI}-${opt.traffic}`;
const place6 = () => { const t = time + tickets * 10; return rivals.filter(r => mode === 'end' ? r.done && r.done < t : r.s > me.s).length; };
function finish(jail) {
  const pen = tickets * 10, t = time + pen, k = bestKey(); mode = 'end'; endCam = 0; const pl = place6(), rec = !jail && (!store[k] || t < store[k]), title = jail ? 'ARRESTED' : NTH[pl]; if (rec) store[k] = t; if (!jail) { store.wins = (store.wins || 0) + !pl; } save();
  setTimeout(() => { if (mode !== 'end') return; $('endT').textContent = title; $('endB').innerHTML = (jail ? [['Tickets', tickets], ['Distance', ((me.s - START) / 1609).toFixed(1) + ' mi']] : [['Your time', fmt(time)], ['Tickets', `${tickets} (+${pen}s)`], ['Total', fmt(t) + (rec ? ' (new record)' : '')], ['Near misses', me.near || 0], ['Top speed', (me.top * MPH | 0) + ' mph'], ['Career wins', store.wins]]).map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join(''); show('hud', 0); show('end', 1); $('again').focus(); }, jail ? 1500 : 2200);
  say(title, '', 2.4);
}
function dodge(c, want) { // steer an AI driver round slower cars
  let block = null, near = 1e9; for (const o of [...traffic, me, ...rivals]) { if (o === c || o.dead) continue; const g = o.s - c.s, cl = c.v - vs(o); if (g > -3 && g < 12 + cl * 2.4 && cl > 1 && g < near && Math.abs(o.d - (c.aim ?? c.d)) < 2.4) { near = g; block = o; } }
  if (!block) { if (!(c.hold > 0)) c.aim = want; return; }
  let best = c.aim ?? c.d, bs = -1e9; for (const d of [-LANE[1], -LANE[0], LANE[0], LANE[1]]) { let sc = -Math.abs(d - c.d) * 3 - Math.abs(d - want); for (const o of [...traffic, me, ...rivals]) { const g = o.s - c.s; if (o !== c && !o.dead && g > -6 && g < 25 + (c.v - vs(o)) * 2.6 && Math.abs(o.d - d) < 2.3) sc -= 200 - g; } if (sc > bs) { bs = sc; best = d; } } c.aim = best; c.hold = .8;
}
function step(dt) {
  const racing = mode === 'race'; if (racing) time += dt;
  if (mode === 'count') { const a = Math.ceil(count); count -= dt; const b = Math.ceil(count); if (b !== a && b < 4) { if (b > 0) { say(b, '', .8); sfx.beep(0); } else { say('GO', '', .8); sfx.beep(1); mode = 'race'; } } const i = readInput(dt); me.rpm += ((i.thr ? .82 + Math.random() * .1 : .13) - me.rpm) * dt * 6; me.thr = i.thr; return; }
  if (mode === 'end') autopilot(me, path, dt, LANE[0], chase || me.s > path.length - 260 ? 0 : 32); else stepCar(me, readInput(dt), path, dt);
  me.top = Math.max(me.top || 0, me.v);
  // Rivals: each aims for its own gap to the player, so the pack stays racing instead of stretching out.
  const lv = opt.level - 1; me.pace = lerp(me.pace ?? 55, Math.max(me.v, 30), dt / 7); for (const r of rivals) {
    const gap = r.s - me.s - (r.rank * 42 - 125 + lv * 75) * smooth(0, 900, me.s); dodge(r, clamp(-at(path.k, r.s + 30) * -500, -3.4, 3.4) + (r.rank % 2 ? 1 : -1)); r.hold -= dt; r.boost = clamp(1 - gap / 700, .7, 1.3);
    autopilot(r, path, dt, clamp(r.aim ?? r.d, -6.4, 6.4), r.done ? (r.s > path.length - 120 - r.rank * 9 ? 0 : 30) : clamp(lerp(me.pace, r.spec.vmax * .88, .2 + opt.level * .1) + lv * 3 - gap * .16, 34, 96), clamp(.81 + lv * .06 - gap / 2200, .62, 1));
    if (!r.done && r.s > path.finish) r.done = time;
  }
  for (const c of cops) cop(c, dt, racing);
  for (const t of traffic) { drive(t, dt); near(t, racing); }
  if (racing && Math.abs(me.slip) > .2 && me.v > 14) nos = Math.min(1, nos + dt * .16);
  // contacts
  const live = all.filter(o => !o.dead);
  for (const a of [me, ...rivals, ...cops.filter(c => c.state !== 'wait' && !c.dead)]) for (const o of live) if (o !== a && Math.abs(o.s - a.s) < 9 && !(a.crash > 0 && o !== me)) { const hit = collide(a, o); if (hit > 0 && a === me) o.bump = time; if (hit > 1.5 && (a === me || o === me)) { sfx.hit(hit); shake = Math.max(shake, Math.min(1, hit / 25)); sparks(me, hit); } }
  if (racing && me.s > path.finish) finish();
}
function near(t, racing) { // squeezing past traffic charges the nitro
  const g = t.dead ? null : t.s - me.s, was = t.pg; t.pg = g; if (!racing || g === null || was == null || was * g > 0 || Math.abs(g) > 8) return;
  if (Math.abs(t.d - me.d) - (t.W + 1.9) / 2 < 1.15 && Math.abs(me.v - vs(t)) > 14 && !me.crash && !(time - t.bump < 1)) { nos = Math.min(1, nos + .16); me.near = (me.near || 0) + 1; pops = 1; $('pop').textContent = `NEAR MISS x${me.near}`; sfx.whoosh(); }
}
function drive(t, dt) {
  if (t.dead || t.s < me.s - 160 || t.s > me.s + 1500) { spawn(t, 620 + Math.random() * 500); return; }
  if (t.wreck > 0) { t.wreck -= dt; t.v = Math.max(0, t.v - 9 * dt); t.yaw += t.spin * dt * Math.min(1, t.v / 12); t.d = clamp(t.d + Math.sin(t.yaw) * t.v * dt * .3, -8.6, 8.6); }
  else {
    let v = Math.min(t.cruise, curveSpeed(path, t.s, t.v, 7)); for (const o of all) if (o !== t && !o.dead) { const g = (o.s - t.s) * t.dir; if (g > 0 && g < 26 && Math.abs(o.d - t.d) < 1.9) v = Math.min(v, Math.max(0, vs(o) * t.dir) * (g < 12 ? .8 : 1)); }
    if (t.v < 3 && v < 3 && Math.random() < dt) if (Math.random() < .1 || t.v < 3) t.lane = Math.sign(t.lane) * (LANE[0] + LANE[1]) - t.lane; t.brk = v < t.v - 1.5; t.v += clamp(v - t.v, -9 * dt, 3 * dt); t.d += clamp(t.lane - t.d, -1.6 * dt, 1.6 * dt); t.yaw *= 1 - dt * 3;
  }
  t.s += t.v * t.dir * dt;
}
function cop(c, dt, racing) {
  const g = c.s - me.s; if (c.dead) return;
  if (c.state === 'wait') { if (racing && !chase && Math.abs(g) < 45 && me.v * MPH > 85) { c.state = 'hunt'; chase = c; lostT = stopT = 0; say('PURSUIT', `Clocked at ${me.v * MPH | 0} in a 55`, 2); } return; }
  if (c.state === 'done') { autopilot(c, path, dt, 8.3, c.d < 7.6 ? 12 : 0); return; }
  // Hunt: close in, pull alongside, then slow in front of the player.
  const near = Math.abs(g) < 45, want = g > -9 && near ? clamp(me.d, -7, 7) : clamp(me.d + (g < -9 && g > -22 ? (me.d > 0 ? -2.6 : 2.6) : 0), -7, 7);
  dodge(c, want); c.hold -= dt; if (near) c.aim = want; c.boost = g < -80 ? 1.35 : 1.1;
  const v = g > 5 ? Math.max(0, Math.min(me.v - (g < 30 ? 7 : 22), g > 14 ? 30 : 99)) : g > -9 ? me.v + 6 : me.v + clamp(-g * .22, 5, 26);
  autopilot(c, path, dt, c.aim, v, 1.02);
  stopT = racing && me.v < 6 && Math.abs(g) < 260 && !me.crash ? stopT + dt : 0; lostT = Math.abs(g) > 260 ? lostT + dt : 0;
  if (stopT > 1.4) { tickets++; c.state = 'done'; chase = null; $('tick').textContent = `${tickets} of 3 tickets`; if (tickets >= 3) { chase = c; finish(true); } else say('BUSTED', 'Ticket: +10 seconds. Three and you are done.', 2.6); }
  else if (lostT > 2.5 || me.s > path.finish) { c.state = 'gone'; c.dead = true; c.vis.g.visible = false; chase = null; if (racing) say('ESCAPED', '', 1.4); }
}
function sparks(c, hit) { sample(path, c.s, c.d, Q); for (let i = 0; i < Math.min(26, 5 + hit); i++) puff(Q.x + (Math.random() - .5) * 2, c.y + .5, Q.z + (Math.random() - .5) * 2, [Math.sin(Q.h) * c.v * .7 + (Math.random() - .5) * 9, 1 + Math.random() * 5, -Math.cos(Q.h) * c.v * .7 + (Math.random() - .5) * 9], .5, .07, 0, [5, 2.6, .8], 1, 12); }

// ---- visuals ----
function place(e, dt) {
  const v = e.vis, t = !!e.dir; if (e.dead) return; if (mode !== 'menu') v.g.visible = Math.abs(e.s - me.s) < 1300; if (!v.g.visible) return;
  sample(path, e.s, e.d, Q); if (t || e.y === null || e.state === 'wait') e.y = Q.y; if (t) e.gy = Q.y;
  v.g.position.set(Q.x, e.y, Q.z); const yaw = t ? (e.dir < 0 ? Math.PI : 0) + e.yaw : e.psi, flat = e.air ? .4 : 1;
  v.g.rotation.set(Math.atan(Q.slope) * Math.cos(yaw) * flat, -(Q.h + yaw), -Math.atan(Q.bank) * Math.cos(yaw)); v.blob.visible = !e.air;
  const b = v.body, lat = t ? 0 : e.alat, k = Math.min(1, dt * 9 || 1); b.rotation.z += (clamp(lat * .0042, -.07, .07) - b.rotation.z) * k; b.rotation.x += (clamp((e.along || 0) * .0026, -.035, .025) - b.rotation.x) * k;
  if (e.crash > 0) { e.roll = (e.roll || 0) + e.spin * dt * (e.air ? 1 : .35); if (e.crash < .6) e.roll *= 1 - dt * 6; v.g.rotation.z += e.roll; v.g.rotation.y += e.roll * .35; v.g.position.y += Math.abs(Math.sin(e.roll)) * .9; } else e.roll = 0;
  const fast = Math.abs(e.v) > 13; for (const w of v.wheels) { w.spokes.visible = !fast; w.blur.visible = fast; w.spin.rotation.x -= e.v * dt / .345; if (w.front) w.hub.rotation.y = t ? 0 : -e.delta; }
  v.mats.tail.emissiveIntensity = (t ? e.brk : e.brk > .05) ? 4.5 : world.T.night ? 1.5 : .35;
  if (e === me) { v.flame.visible = burn > .05; v.flame.scale.set(1, 1, burn * (.7 + Math.random() * .7)); }
  if (e.spec === COP) { const on = e.state === 'hunt', f = clock * 7 % 1 < .5; v.mats.red.emissiveIntensity = on && f ? 14 : 0; v.mats.blue.emissiveIntensity = on && !f ? 16 : 0; }
  if (!t && dt && mode !== 'menu') { // smoke, dust, skids
    const burnout = mode === 'count' ? e === me && e.thr > .5 : e.v < 15 && e.thr > .9 && e.gear === 1 && !e.off; // wheels spinning up off the line
    const sl = !e.air && (burnout || Math.abs(e.v) > 7 && (e.skid > .6 || Math.abs(e.slip) > .16 || (e.hand && e.v > 9))), hard = burnout ? clamp(1.15 - e.v / 16, .25, 1) : clamp(Math.max(e.skid * .5, Math.abs(e.slip) * 2.2, e.hand ? .7 : 0), .2, 1); const h = Q.h + e.psi, px = Q.x, pz = Q.z, fx = Math.sin(h), fz = -Math.cos(h), rnd = a => (Math.random() - .5) * a;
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
function events() { for (const [k, v] of me.ev) { if (k === 'wall') { sfx.hit(v); shake = Math.max(shake, Math.min(1, v / 14)); sparks(me, v); } if (k === 'crash') { sfx.hit(26); shake = 1; sparks(me, 26); say('WRECKED', '', 1.6); } if (k === 'land') { sfx.hit(v * 1.1); shake = Math.max(shake, v / 14); } } for (const e of [me, ...rivals, ...cops]) e.ev.length = 0; }
function camera(dt) {
  const v = Math.abs(me.v), g = me.vis.g, orbit = mode === 'menu' || (mode === 'end'); let fov = 58; sample(path, me.s, me.d, Q); const h = Q.h, first = view === 1 && !orbit && !me.crash && !look;
  cockpit.g.visible = first; me.vis.body.visible = !first; for (const w of me.vis.wheels) w.hub.visible = !first; $('gauge').style.opacity = first ? 0 : 1; g.updateMatrixWorld(); cam.up.set(0, 1, 0);
  if (orbit) { const a = mode === 'menu' ? h + 2.62 + Math.sin(clock * .13) * .55 : h + .6 + endCam * .22, r = mode === 'menu' ? 6.9 : 7.5; endCam += dt; cam.position.set(g.position.x + Math.sin(a) * -r, 0, g.position.z + Math.cos(a) * r); sample(path, me.s, me.d, Q); cam.position.y = Math.max(g.position.y + (mode === 'menu' ? 1.25 : 1.9), .6); tmp.set(Math.cos(a), 0, Math.sin(a)); cam.lookAt(g.position.x - tmp.x * (mode === 'menu' ? .75 : 0), g.position.y + (mode === 'menu' ? .42 : .7), g.position.z - tmp.z * (mode === 'menu' ? .75 : 0)); fov = 46; }
  else if (first) { cam.position.set(...me.vis.shell.eye).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); cam.rotateY(-clamp(me.steer * .035 - me.slip * .5, -.35, .35)); cam.rotateX(-.035); fov = 66; }
  else if (view === 2 && !me.crash && !look) { cam.position.set(0, .82, -me.L / 2 + .3).applyMatrix4(g.matrixWorld); cam.quaternion.copy(g.quaternion); fov = 70; }
  else {
    const want = h + lerp(me.phi, me.psi, .35); camH += (want - camH) * Math.min(1, dt * 7); const a = look ? want + Math.PI : camH, r = 5.9 + v * .012 + clamp(me.along * .05, -.5, .5);
    const sl = look ? -Q.slope : Q.slope; cam.position.set(g.position.x - Math.sin(a) * r, g.position.y + 1.85 - sl * r * .75, g.position.z + Math.cos(a) * r);
    const dd = me.d - Math.sin(a - h) * r; if (Math.abs(dd) > WALL - .5) { const ex = dd - Math.sign(dd) * (WALL - .5); cam.position.x -= Math.cos(h) * ex; cam.position.z -= Math.sin(h) * ex; }
    cam.lookAt(g.position.x + Math.sin(a) * 6, g.position.y + .95 + sl * 6, g.position.z - Math.cos(a) * 6); cam.rotateZ(-me.yaw * .05); fov = 58;
  }
  shake = Math.max(0, shake - dt * 2.2); const q = shake * .16 + (orbit ? 0 : (v / 95) ** 3 * .012 + (me.off && !me.air ? v * .0009 : 0)); cam.position.y += (Math.random() - .5) * q; cam.rotateZ((Math.random() - .5) * q * .3);
  fov += orbit ? 0 : (v / 90) ** 1.6 * 17 + burn * 9; cam.fov += (fov - cam.fov) * Math.min(1, dt * 5 || 1); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const u = post.U; u.sp.value = orbit || first ? 0 : clamp((v - 28) / 55, 0, 1) + burn * .5; u.seed.value = clock % 10; u.nos.value = burn;
  tmp.copy(cam.position).addScaledVector(world.sun, 1000).project(cam); const vis = tmp.z < 1 ? smooth(1.5, .8, Math.max(Math.abs(tmp.x), Math.abs(tmp.y))) : 0; u.sun.value.set(tmp.x * .5 + .5, tmp.y * .5 + .5, vis * (1 - tunnelMix * .7));
}
const gx = $('gauge').getContext('2d'), mxc = $('map').getContext('2d'); let mapPts;
$('scan').innerHTML = [10, 15, 20, 26, 34].map(h => `<i style="height:${h}px"></i>`).join('');
function hud() {
  const pl = place6(), racers = [...rivals, me].sort((a, b) => b.s - a.s), i = racers.indexOf(me), o = racers[i ? i - 1 : 1]; $('pos').innerHTML = `${pl + 1}<small>/6</small>`; $('gap').textContent = `${i ? 'Next car' : 'Lead'} ${Math.abs(o.s - me.s) | 0} m`; $('time').textContent = fmt(time); $('pop').style.opacity = pops = Math.max(0, pops - .012); $('scan').style.display = cops.length ? '' : 'none';
  const hot = mode === 'race' && !opt.brake && !me.crash && me.v > 20 ? tooFast(me, path) : 0; $('bend').style.opacity = hot > 3 ? 1 : 0; if (hot > 3) { let q = 0; for (let s = 0; s < 160; s += 10) { const k = at(path.k, me.s + s); if (Math.abs(k) > Math.abs(q)) q = k; } $('bend').textContent = q > 0 ? 'BRAKE  >>>' : '<<<  BRAKE'; }
  let near = 1e9; for (const c of cops) if (c.state === 'wait' && c.s > me.s) near = Math.min(near, c.s - me.s); const n = chase ? (clock * 6 % 2 | 0) * 5 : Math.ceil(clamp(1 - near / 700, 0, 1) * 5);[...$('scan').children].forEach((e, i) => e.className = i < n ? 'on' : ''); $('flash').style.opacity = chase ? .5 + .5 * Math.sin(clock * 12) : 0;
  const x = gx; x.clearRect(0, 0, 580, 580); x.lineCap = 'butt'; const A = 2.35, Z = 4.7, cx = 290, cy = 290; x.fillStyle = '#0a0c11a8'; x.beginPath(); x.arc(cx, cy, 268, 0, 7); x.fill();
  const arc = (a, b, col, w, r) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, r, A + Z * a, A + Z * b); x.stroke(); }; arc(0, 1, '#ffffff26', 26, 232); arc(0, 1, '#ffffff1c', 12, 257); arc(0, nos, burn ? '#c8f4ff' : '#38b6ff', 12, 257); arc(.9, 1, '#ff3b3080', 26, 232); arc(0, clamp(me.rpm, 0, 1), me.rpm > .9 ? '#ff3b30' : '#ff6a2b', 26, 232);
  x.fillStyle = x.strokeStyle = '#f6efe2'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 30px "Avenir Next"'; for (let i = 0; i <= 8; i++) { const a = A + Z * i / 8; x.lineWidth = 5; x.beginPath(); x.moveTo(cx + Math.cos(a) * 245, cy + Math.sin(a) * 245); x.lineTo(cx + Math.cos(a) * 216, cy + Math.sin(a) * 216); x.stroke(); x.fillText(i, cx + Math.cos(a) * 184, cy + Math.sin(a) * 184); }
  x.font = 'italic 900 168px "Avenir Next Condensed"'; x.fillText(Math.abs(me.v * MPH) | 0, cx - 8, cy + 6); x.font = '600 30px "Avenir Next"'; x.fillText('mph', cx, cy + 96); x.fillStyle = me.shift ? '#ff6a2b' : '#f6efe2'; x.font = 'italic 900 92px "Avenir Next Condensed"'; x.fillText(me.v < -.3 ? 'R' : me.gear, cx, cy + 192); if (!me.auto) { x.font = '700 24px "Avenir Next"'; x.fillText('MANUAL', cx, cy - 92); }
  const m = mxc; m.clearRect(0, 0, 300, 540); if (mapPts?.p !== path) { let a = 1e9, b = -1e9; for (const v of path.x) { a = Math.min(a, v); b = Math.max(b, v); } const zl = -path.z[path.n - 1], sc = Math.min(490 / zl, 250 / (b - a)); mapPts = { p: path, f: s => [150 + (at(path.x, s) - (a + b) / 2) * sc, 515 + at(path.z, s) * sc] }; }
  m.lineJoin = 'round'; for (const [w, c] of [[14, '#0a0c11b0'], [6, '#f6efe2']]) { m.strokeStyle = c; m.lineWidth = w; m.beginPath(); for (let s = 0; s <= path.finish; s += 40) m.lineTo(...mapPts.f(s)); m.stroke(); }
  const dot = (e, c, r) => { m.fillStyle = c; m.strokeStyle = '#0a0c11'; m.lineWidth = 4; m.beginPath(); m.arc(...mapPts.f(Math.min(e.s, path.finish)), r, 0, 7); m.fill(); m.stroke(); }; if (chase) dot(chase, '#3b7bff', 10); for (const q of rivals) dot(q, '#ffd23b', 8); dot(me, '#ff6a2b', 13);
}
// ---- loop ----
let last = performance.now(), slow = 0, frames = 0;
function frame(now, forced, skip) {
  const dt = forced ?? clamp((now - last) / 1000, 0, .05); last = now;
  if (mode !== 'pause') {
    clock += dt; if (mode !== 'menu') { const n = Math.max(1, Math.round(dt / HZ)); for (let i = 0; i < n; i++) step(dt / n); events(); /* whole steps every frame: a fixed step would beat against 60 Hz and judder */ }
    for (const e of all) place(e, dt); particles(dt); camera(dt); musicTick();
    if ((msgT -= dt) < 0) $('msg').style.opacity = 0;
    const g = me.vis.g; sunL.target.position.copy(g.position); tmp.set(Math.sin(camH), 0, -Math.cos(camH)).multiplyScalar(mode === 'menu' ? 0 : 26); sunL.target.position.add(tmp); sunL.target.position.set(...sunL.target.position.toArray().map(v => Math.round(v * 4) / 4)); sunL.position.copy(sunL.target.position).addScaledVector(world.sun, 200);
    tunnelMix += ((world.tunnelAt(me.s) ? 1 : 0) - tunnelMix) * Math.min(1, dt * 4); const T = world.T; hemi.intensity = T.hemi[2] * (1 - tunnelMix * .72); scene.environmentIntensity = T.env * (1 - tunnelMix * .8); if (!T.night) { head.intensity = tunnelMix * 110; }
    head.position.set(0, .62, -me.L / 2 - .15).applyMatrix4(g.matrixWorld); head.target.position.set(0, -.6, -30).applyMatrix4(g.matrixWorld);
    world.update(clock, cam.position, me.s, dt); pts.material.uniforms.h.value = innerHeight * ratio * .9; { const u = pts.material.uniforms; u.sun.value.copy(world.sun).transformDirection(cam.matrixWorldInverse); u.sunC.value.copy(sunL.color).multiplyScalar(sunL.intensity * .23 * (1 - tunnelMix)); u.amb.value.copy(hemi.color).multiplyScalar(hemi.intensity * (T.night ? .5 : .3)); }
    if (mode !== 'menu' && (frames & 1 || forced)) hud(); if (cockpit.g.visible) { cockpit.wheel.rotation.z = -me.steer * 1.5; cockpit.update(me); if (frames % 2 && !skip) { mirrorCam.position.copy(cam.position); mirrorCam.quaternion.copy(g.quaternion); mirrorCam.rotateY(Math.PI); mirrorCam.translateZ(-2.4); const sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; R.setRenderTarget(mirrorRT); R.render(scene, mirrorCam); R.setRenderTarget(null); R.toneMapping = tm; R.shadowMap.autoUpdate = sh; } }
  }
  driveAudio(me, chase && mode !== 'end' ? clamp(1 - Math.abs(chase.s - me.s) / 220, .1, 1) : 0, mode === 'race' || mode === 'count' || mode === 'end');
  if (mode !== 'pause' && !skip) { if (me.vis.body.visible) { pts.visible = false; reflect(R, scene, me.vis); pts.visible = true; } post.render(scene, cam); }
  // Drop internal resolution a notch if this Mac can't hold 60.
  frames++; if (!forced && mode === 'race' && dt < .045) { slow = lerp(slow, dt, .015); if (slow > .0182 && ratio > .7 && frames > 150) { ratio = Math.max(.7, ratio * .92); frames = 0; slow = .0165; resize(); } }
}

// ---- menu ----
function menu() {
  $('opts').innerHTML = Object.entries(OPTS).map(([k, [n, v]], i) => `<button data-o="${k}"><kbd>${i + 1}</kbd>${n}<b>${v[opt[k]]}</b></button>`).join('');
  $('stages').innerHTML = STAGES.map((s, i) => `<button class="${i === stI ? 'on' : ''}" data-s="${i}">${s.name}</button>`).join(''); $('cars').innerHTML = CARS.map((s, i) => `<button class="${i === carI ? 'on' : ''}" data-c="${i}">${s.name}</button>`).join('');
  const c = CARS[carI], b = (n, v) => `<div class="st"><span>${n}</span><i style="--v:${clamp(v, .05, 1) * 100}%"></i></div>`, s = STAGES[stI];
  $('stats').innerHTML = `<h2>${c.name}</h2><p>${c.tag}</p>${b('Top speed', (c.vmax - 70) / 25)}${b('Accel', (c.accel - 7.5) / 3.2)}${b('Grip', (c.grip - 15.5) / 5.4)}${b('Brakes', (c.brake - 13) / 6)}<div class="sw">${COLORS.map(q => `<button aria-label="Paint colour" class="${q === paint ? 'on' : ''}" data-p="${q}" style="background:#${q.toString(16).padStart(6, '0')}"></button>`).join('')}</div><p style="margin:14px 0 0;min-height:0">${s.tag}. ${(path.finish / 1609).toFixed(1)} mi${store[bestKey()] ? ', best ' + fmt(store[bestKey()]) : ''}</p>`;
}
function setOpt(k) { const was = oneWay(); opt[k] = (opt[k] + 1) % OPTS[k][1].length; store.opt = opt; save(); sfx.click(); menu(); if (oneWay() !== was) reload(stI); }
function reload(i) { $('load').style.opacity = 1; setTimeout(() => { loadStage(i); setup(); menu(); $('load').style.opacity = 0; }, 60); }
function pickCar(i) { carI = i; paint = CARS[i].color; sfx.click(); setup(); menu(); }
function pickStage(i) { if (i === stI) return; sfx.whoosh(); stI = i; reload(i); }
document.addEventListener('click', e => { initAudio(); const d = (e.target.closest('button') || e.target).dataset; if (d.o) setOpt(d.o); if (d.s) pickStage(+d.s); if (d.c) pickCar(+d.c); if (d.p) { paint = +d.p; setup(); menu(); } });
$('go').onclick = start; $('resume').onclick = pause; $('restart').onclick = $('again').onclick = start; $('quit').onclick = $('back').onclick = toMenu; $('exit').onclick = () => window.close();

loadStage(stI); setup(); menu(); initAudio(); $('load').style.opacity = 0;
R.setAnimationLoop(t => window.__hold || frame(t));
// Hook for automated play-tests.
window.__g = { opt, post, scene, world: () => world, res(r) { ratio = r; resize(); }, get rivals() { return rivals; }, get nos() { return nos; }, get burn() { return burn; }, set nos(v) { nos = v; }, frame, start, toMenu, pickCar, loadStage, setup, keys, get me() { return me; }, get cops() { return cops; }, get traffic() { return traffic; }, get mode() { return mode; }, get path() { return path; }, get ratio() { return ratio; }, info: () => R.info.render, set view(v) { view = v; } };
