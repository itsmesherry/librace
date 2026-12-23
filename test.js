// Every car must be able to drive every stage cleanly, and hard hits must register.
import assert from 'node:assert';
import { CARS, STAGES, ease, pull, line, follow, effort, clamp, buildPath, stand, height, at, steerTo, assist, newCar, autopilot, stepCar, collide } from './src/sim.js';
import * as K from './src/career.js';
const GT = CARS.filter(c => !c.ring), fits = st => st.points ? CARS : GT;
for (const st of STAGES) {
  const p = buildPath(st);
  if (!p.lap) for (let i = 1; i < p.n; i++) assert(p.z[i] < p.z[i - 1], 'road doubled back');
  for (const spec of fits(st)) {
    const c = newCar(spec, 60, 1.8); let t = 0, walls = 0, top = 0, air = 0;
    while (c.s < p.finish && t < 600) { autopilot(c, p, 1 / 120, 1.8); t += 1 / 120; walls += c.ev.filter(e => e[0] !== 'land').length; c.ev.length = 0; top = Math.max(top, c.v); air += c.air; assert(Number.isFinite(c.s + c.d + c.v + c.y)); }
    console.log(st.name.padEnd(19), spec.id.padEnd(8), t.toFixed(1) + 's', 'top', (top * 2.237 | 0) + 'mph', 'walls', walls, 'air', (air / 120).toFixed(1));
    assert(t < 400, 'did not finish'); assert.equal(walls, 0);
  }
}
{ // a circuit closes on itself and every lap reads the same places
  for (const st of STAGES) if (st.points) { const p = buildPath(st); for (const s of [0, 333, 1700]) for (const k of ['x', 'y', 'z', 'k']) assert(Math.abs(at(p[k], s) - at(p[k], s + p.lap)) < .02, 'lap seam ' + k); assert(p.finish + 200 < p.length); } }
{ // the career: par times are honest, silver everywhere opens every chapter, money keeps pace with the field, nothing can be bought twice
  assert.equal(K.PAR.length, STAGES.length); STAGES.forEach((st, i) => { const p = buildPath(st), c = newCar(CARS[st.points ? 5 : 2], 60, 1.8); let t = 0; while (c.s < p.finish) { autopilot(c, p, 1 / 120, 1.8); t += 1 / 120; } assert(Math.abs(t - K.PAR[i]) < 2, `par for ${st.name} should be ${t.toFixed(0)}`); });
  for (const medal of [2, 3]) { const c = K.fresh(); let ev; while (ev = K.nextEvent(c)) { if (ev.formula) { K.award(c, ev, medal); continue; } let id = [...c.own].sort((a, b) => K.rating(b, c.up[b]) - K.rating(a, c.up[a]))[0];
    for (const w of ['aurelian', 'halcyon', 'ibex']) if (K.rating(w) > K.rating(id, c.up[id]) + .2 && K.buy(c, w)) id = w; for (const q of ['engine', 'tyres', 'brakes', 'nitro']) if (K.rating(id, c.up[id]) < ev.need) K.upgrade(c, id, q);
    const gap = ev.need - K.rating(id, c.up[id]); assert(gap < 1, `${ev.name}: car ${gap.toFixed(1)} behind the field`); K.award(c, ev, medal); }
    assert.equal(Object.keys(c.medals).length, K.EVENTS.length); console.log('career on medal', medal, 'ends with', c.cash, 'credits and', c.own.join(' ')); }
  const c = K.fresh(); assert(!K.buy(c, 'aurelian') && !K.buy(c, 'corvid') && c.cash === 2000); const e = K.CHAPTERS[0].events[0]; const a = K.award(c, e, 3), b = K.award(c, e, 1); assert(a.pay > b.pay && c.medals[e.id] === 3, 'a worse rerun must not cost the medal');
  assert.equal(K.judge(e, { place: 2 }), 2); assert.equal(K.judge(e, { place: 4 }), 0); { const cup = K.cupStart(K.EVENTS.find(e => e.type === 'cup')); K.cupScore(cup, [{ name: 'You' }, { name: 'A' }]); const q = K.cupScore(cup, [{ name: 'A' }, { name: 'You' }]); assert(q[0].name === 'You' && q[0].points === 17 && cup.round === 2, 'the player wins a tied cup'); } for (const e of K.EVENTS) { const st = STAGES[e.st]; assert(st && (e.type !== 'cup' || e.rounds.every(q => STAGES[q[0]])) && !!e.formula === !!st.points, e.name); const q = K.targets(e); assert(e.type === 'trial' ? q[0] > q[2] : ['style', 'speed'].includes(e.type) ? q[0] < q[2] : true); } assert.equal(K.judge(K.CHAPTERS[0].events[4], { place: 2 }), 0); assert.equal(K.judge({ type: 'knockout' }, { place: 3, out: true }), 1); assert.equal(K.judge(e, { place: 1, out: true }), 0);
}
const human = [];
// A "human": throttle always held, digital left/right, 0.2 s late, decides 10x a second. With assist on this must be playable.
for (const st of STAGES) for (const spec of fits(st)) {
  const p = buildPath(st), c = newCar(spec, 60, 1.8), q = [0, 0]; let t = 0, st8 = 0, next = 0, walls = 0, top = 0, out = 0;
  while (c.s < p.finish && t < 400) {
    if (t >= next) { next += .1; const e = (1.8 - c.d) * .02 - c.phi + at(p.k, c.s + c.v * .5) * c.v * .45; /* aims half a second up the road, like eyes do */ q.push(e > .035 ? 1 : e < -.035 ? -1 : 0); st8 = q.shift(); }
    steerTo(c, st8, 1 / 120); stepCar(c, assist(c, { thr: 1, brk: 0 }, p, 1 / 120, true), p, 1 / 120); t += 1 / 120; top = Math.max(top, c.v); out = Math.max(out, Math.abs(c.d - 1.8)); walls += c.ev.filter(e => e[0] === 'wall').length; c.ev.length = 0;
  }
  console.log('human', st.name.padEnd(19), spec.id.padEnd(8), t.toFixed(0) + 's top', top * 2.237 | 0, 'walls', walls, 'worst drift', out.toFixed(1) + 'm'); human.push(walls);
}
assert(Math.max(...human) <= 1, 'human driver keeps hitting walls ' + human);
const p = buildPath(STAGES[0]);
// Handbrake slide on a flat straight: must rotate, stay catchable, and settle without snapping the other way.
{ const z = () => new Float64Array(2000), f = { n: 2000, h: z(), k: z(), x: z(), y: z(), z: z(), bank: z(), length: 9995, finish: 9000 };
  for (const spec of CARS) { const c = newCar(spec, 100, 0); c.v = 35; c.gear = 3; let hi = 0, lo = 0; for (let i = 0; i < 360; i++) { const on = i < 96; steerTo(c, on ? 1 : 0, 1 / 120); stepCar(c, { thr: .6, brk: 0, hand: on }, f, 1 / 120); c.d = 0; hi = Math.max(hi, c.slip); lo = Math.min(lo, c.slip); }
    console.log(spec.id, 'slide', hi * 57 | 0, 'deg, snap-back', -lo * 57 | 0, 'deg, keeps', c.v / 35 * 100 | 0, '% speed'); assert(hi > .3 && hi < .8 && lo > -.2 && Math.abs(c.slip) < .05); } }
{ // A drift is held by steering into it, ends when the key is let go, never starts without the handbrake.
  const z = () => new Float64Array(2000), f = { n: 2000, h: z(), k: z(), x: z(), y: z(), z: z(), bank: z(), length: 9995, finish: 9000 };
  const run = (spec, v, hand, hold) => { const c = newCar(spec, 100, 0), o = { min: 9, end: 0 }; c.v = v; c.gear = 3; for (let i = 0; i < 480; i++) { const t = i / 120; steerTo(c, t < hold ? 1 : 0, 1 / 120); stepCar(c, assist(c, { thr: 1, brk: 0, hand: hand && t < .4 }, f, 1 / 120), f, 1 / 120); c.d = 0; if (Math.abs(c.phi) > 1) { c.psi -= c.phi; c.phi = 0; } if (t > 1 && t < hold) o.min = Math.min(o.min, c.slip); if (t > hold + .9) o.end = Math.max(o.end, Math.abs(c.slip)); } return { ...o, v: c.v, drift: c.drift }; };
  for (const spec of CARS) for (const v of [30, 42, 55]) { const a = run(spec, v, 1, 3), b = run(spec, v, 0, 3); assert(a.min > .35 && a.end < .06 && a.v > v * .55 && !a.drift, `${spec.id} drift at ${v}: ${a.min.toFixed(2)} ${a.end.toFixed(2)} ${a.v.toFixed(0)}`); assert(b.min < .15 && !b.drift, 'drifted without the handbrake'); } }
{ // Rivals: early on the gap steers their pace, late it hardly does, and the level caps the finish.
  const e = (gap, done, lv = 1, form = .9) => effort({ form }, gap, done, lv, 0); assert(e(-150, .3) - e(150, .3) > .6 && e(-150, .9) - e(150, .9) < .15, 'rubber band in the last third'); assert(e(0, .9, -1, 1.2) < e(0, .9, 0, 1.2) && e(0, .9, 0, 1.2) < e(0, .9, 1, 1.2) && e(0, .9, 1, .6) < .85); }
{ const c = Object.assign(K.fresh(), { cash: 0, medals: {} }), e = K.CHAPTERS[0].events[1]; for (const ch of K.CHAPTERS) for (const ev of ch.events) assert(K.goalText(ev).length > 9 && !K.goalMet(ev, { start: 0, drift: 0, near: 0, tow: 0, lead: 0, nitro: 0, air: 0, clean: 99 }) && K.goalMet(ev, { start: 1, drift: 9, near: 9, tow: 99, lead: 99, nitro: 99, air: 9, clean: 0 })); const a = K.award(c, e, 3, true), b = K.award(c, e, 3, true); assert(a.extra === 750 && b.extra === 0 && c.cash === a.pay + b.pay, 'the side goal pays once'); }
for (const spec of CARS) { const c = newCar(spec, 60, 0); let t = 0; while (c.v < 26.8 && t < 20) { stepCar(c, { thr: 1, brk: 0 }, p, 1 / 120); t += 1 / 120; } console.log(spec.id, '0-60', t.toFixed(2)); assert(t < 6); }
for (const hz of [30, 60, 120]) for (const mph of [0, 80, 150]) { // the chase camera must not zoom with the throttle key: tap it, hold it, let go, brake
  const c = newCar(CARS[0], 200, 0), o = { x: 0, v: 0 }; c.v = mph / 2.237; o.x = pull(c); let far = 0; for (let i = 0; i < hz * 6; i++) { const t = i / hz, w = o.x; stepCar(c, { thr: t < 2 ? t * 4 % 1 < .5 : t < 4, brk: t > 5 }, p, 1 / hz); far = Math.max(far, Math.abs(ease(o, pull(c), 3.5, 1 / hz) - w) * hz); } assert(far < .7, 'camera zooms with the pedals: ' + far.toFixed(2) + ' m/s'); }
{ // a wreck always has a cause the driver could see
  const pair = (va, vb, d = 0) => { const a = newCar(CARS[0], 100, 0), b = newCar(CARS[1], 104, d); a.v = va; b.v = vb; a.name = 'A'; b.name = 'B'; collide(a, b); return [a, b]; };
  let [x, y] = pair(70, 5); assert(x.crash > 0 && y.crash === 0 && /B/.test(x.why) && y.v > 20, 'hit from behind: shoved, not wrecked'); [x, y] = pair(50, 30); assert(!x.crash && !y.crash, 'a bump is only a bump');
  const p = buildPath(STAGES[1]); let worst = 0; for (let i = 60; i < p.n - 90; i += 9) for (const v of [40, 62, 85]) { const c = newCar(CARS[4], i * 5, 0); c.v = v; c.gear = 5; for (let t = 0; t < 4; t += 1 / 120) { stepCar(c, { thr: 1, brk: 0 }, p, 1 / 120); worst = Math.max(worst, ...c.ev.filter(e => e[0] === 'wall').map(e => e[1])); c.ev.length = 0; assert(!c.crash, `wrecked by missing a bend at ${i * 5}`); } } console.log('hardest rail hit from not steering at all', worst.toFixed(1));
}
const a = newCar(CARS[0], 100, 2), b = { s: 103, d: 2, v: 25, dir: -1, L: 4.5, W: 1.9, y: null }; a.v = 60; collide(a, b); assert(a.crash > 0 && b.wreck > 0, 'head-on must wreck both');
for (let i = 0; i < 600; i++) stepCar(a, { thr: 0, brk: 0 }, p, 1 / 120); assert.equal(a.crash, 0, 'crash timer must end at exactly 0, it is used as a flag');
{ const c = newCar(CARS[0], 100, 0); c.v = 30; stepCar(c, { thr: 1, brk: 0 }, p, 0); stepCar(c, { thr: 1, brk: 0 }, p, 1 / 120); assert(Number.isFinite(c.v + c.psi + c.rpm), 'zero-length frame must not poison the car'); }
{ const p2 = buildPath(STAGES[1]), c = newCar(CARS[0], 100, 0); c.v = 80; for (let s = 100; s < 7000; s += 50) { c.s = s; const i = assist(c, { thr: 1, brk: 0 }, p2, 1 / 120); assert(i.thr === 1 && i.brk === 0, 'steering help must never touch the pedals'); } }
{ // Leaning on the rail must not trap the car: from any bend and speed, steering away gets it off quickly and without spearing the other side.
  let worst = 0, far = 0, sum = 0, n = 0, kept = 0; for (const st of STAGES) { const p = buildPath(st), rail = (p.wall || 9.9) - 1; for (const spec of fits(st)) for (const v of [15, 30, 45, 60]) for (const sd of [-1, 1]) for (let s = 300; s < p.finish - 400; s += 370) {
    if (v > 16 && v > 1.02 * Math.sqrt(spec.grip / Math.max(1e-4, Math.max(...(p.lap ? [0, .5, 1, 1.5, 2] : [0]).map(q => Math.abs(at(p.k, s + v * q))))))) continue; // faster than the bend (or, on a circuit, the braking zone's corner just ahead) allows: nothing can turn there
    const c = newCar(spec, s, sd * rail); c.v = v; c.gear = 3; c.y = c.gy = height(p, s, sd * rail); c.vy = (c.y - height(p, s - v / 120, sd * rail)) * 120; /* already following the slope, not dropped onto it */ c.phi = c.psi = sd * .12; let t = 0; for (; t < .4; t += 1 / 120) { steerTo(c, sd, 1 / 120); stepCar(c, assist(c, { thr: .5, brk: 0 }, p, 1 / 120), p, 1 / 120); }
    for (t = 0; t < 4 && c.d * sd > rail - 1.9; t += 1 / 120) { steerTo(c, -sd, 1 / 120); stepCar(c, assist(c, { thr: .5, brk: 0 }, p, 1 / 120), p, 1 / 120); } worst = Math.max(worst, t); if (v >= 30) far = Math.max(far, Math.abs(c.phi)); sum += t; kept += c.v / v; n++; } }
  console.log('off the rail: worst', worst.toFixed(2) + 's, average', (sum / n).toFixed(2) + 's, steepest exit', far * 57 | 0, 'deg, keeps', kept / n * 100 | 0, '% speed'); assert(worst < .9 && far < .5, 'rail holds the car'); }
{ // the racing line cuts bends without leaving the road, and traffic that follows the gap rule stops short of a parked car
  for (const st of STAGES) { const p = buildPath(st), run = f => { const c = newCar(CARS[0], 60, 1.8); let t = 0; while (c.s < p.finish) { autopilot(c, p, 1 / 120, f(c.s)); t += 1 / 120; assert(Math.abs(c.d) < 7.5 && !c.ev.some(e => e[0] === 'wall')); c.ev.length = 0; } return t; }; assert(run(s => line(p, s)) < run(() => 1.8) + .3, 'racing line is slower on ' + st.name); }
  let g = 125, v = 31, hard = 0; for (let t = 0; t < 30; t += 1 / 60) { const a = clamp(follow(g, 0) - v, -9 / 60, 3 / 60); hard = Math.min(hard, a * 60); v += a; g -= v / 60; } assert(g > 1 && v < .5 && hard > -8.9, `traffic stops ${g.toFixed(1)} m short, braking ${-hard.toFixed(1)}`); }
{ // all four tyres meet the road, whichever way the car points
  const p = buildPath(STAGES[1]), o = { g: [] }; let worst = 0;
  for (let s = 300; s < p.finish; s += 37) for (const d of [-7, 0, 6]) for (const yaw of [0, .4, -.9, 3.1]) { stand(p, s, d, yaw, -1.3, 1.35, .8, o); [[-.8, -1.3], [.8, -1.3], [-.8, 1.35], [.8, 1.35]].forEach(([x, z], i) => worst = Math.max(worst, Math.abs(o.y - z * Math.tan(o.pitch) + x * Math.tan(o.roll) - o.g[i]))); }
  assert(worst < .06, 'wheel travel needed ' + worst);
}
console.log('ok');
