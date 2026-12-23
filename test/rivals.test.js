// Whole races without a screen: a modelled keyboard player against the rivals, with traffic, contacts, nitro and tow as in game.js.
import assert from 'node:assert';
import { pathToFileURL } from 'node:url';
import { CARS, STAGES, LANE, clamp, lerp, rng, at, buildPath, curveSpeed, follow, steerTo, assist, newCar, stepCar, collide, vs } from '../src/sim.js';
import * as K from '../src/career.js';
import * as R from '../src/rivals.js';
const DT = 1 / 120, START = 60, paths = {}, pathOf = i => paths[i] ||= buildPath(STAGES[i]);
// Grip by weather, from MOODS in world.js.
export const wetOf = (st, mood) => ({ coast: [1, 1, .9, 1], pass: [1, 1, .88, 1, .9], city: [.95, 1, .97, .92], mesa: [1, 1, .95, 1] }[STAGES[st].id] || [1, 1, 1])[mood] ?? 1;
// q: how much of the corner speed they dare to use, err: how badly they judge a bend, cut: how much of the racing line they find, nos: tank level at which they press it, go: chance of a perfect start, eye: seconds they look ahead for traffic
export const SKILL = { casual: { q: .92, err: .16, cut: 0, nos: .7, go: .1, eye: 2.2, lag: 3, tow: 0 }, good: { q: 1.05, err: .08, cut: .45, nos: .4, go: .5, eye: 3.4, lag: 2, tow: 1 }, expert: { q: 1.15, err: .035, cut: .8, nos: .2, go: .9, eye: 4.2, lag: 2, tow: 1 } };
const ideal = (p, s) => at(R.raceLine(p), s);

export function race(rule, { car = 'corvid', up = {}, skill = 'good', seed = 1, mod = R, log, noTraffic } = {}) {
  const keep = Math.random, rand = Math.random = rng(seed * 7919 + 13); // traffic, contacts and the old rivals all draw from this
  try {
    const path = pathOf(rule.st), wet = wetOf(rule.st, rule.mood || 0), ci = K.carById(car), h = SKILL[skill], oneWay = rule.traffic !== 1;
    const me = Object.assign(newCar(K.tuned(CARS[ci], up, wet), START, LANE[0]), { name: 'You' });
    const rivals = mod.field(rule, { car: ci, up, wet, paint: 1, path, seed }), racers = [me, ...rivals], all = [...racers], traffic = [], said = [];
    let time = 0, nos = .5, burn = 0, tow = 0, launch = rand() < h.go ? (nos = .7, 1.3) : 0, out = 0, leadWas = null;
    const st = { place: 0, time: 0, bump: 0, wall: 0, wreck: 0, rr: 0, passes: 0, close: 0, leads: 0, near: 0, tow: 0, nos: 0, rivals: [], said }, w = { me, all, rivals, path, get time() { return time; }, racing: true, feed: t => said.push(`${time.toFixed(0)} ${t}`) };
    for (const r of rivals) st.rivals.push({ name: r.name, r, wall: 0, hard: 0, wreck: 0, stuck: 0, off: 0 });
    const spawn = (e, ahead) => { for (let i = 0; i < 8; i++) { e.s = me.s + ahead + i * 45; e.dir = oneWay || rand() < .5 ? 1 : -1; e.d = (oneWay && rand() < .5 ? -1 : e.dir) * LANE[rand() * 2 | 0]; e.pg = null; if (!all.some(o => o !== e && !o.out && Math.abs(o.s - e.s) < (o.dir ? 28 : 150) && (!o.dir || Math.abs(o.d - e.d) < 3))) break; } e.lane = e.to = e.d; e.sig = 0; e.cruise = (oneWay ? 27 : 21) + rand() * 8 - (e.mass === 3 ? 3 : 0); e.v = e.cruise; e.wreck = 0; e.dead = e.s >= path.length - 60; };
    for (let i = 0; i < (noTraffic ? 0 : [14, 20, 0][rule.traffic]); i++) { const big = i % 7 === 4 || i % 7 === 6, e = { s: 0, d: 0, y: null, L: big ? 8 : 4.4, W: big ? 2.4 : 1.9, mass: big ? 3 : 1 }; traffic.push(e); all.push(e); spawn(e, 330 + i * 60); }
    const clear = (t, d) => !all.some(o => { if (o === t || o.dead || o.out || Math.abs(o.d - d) >= 2.3) return false; const g = (o.s - t.s) * t.dir; return g < 26 && g > -12 - Math.max(0, vs(o) * t.dir - t.v) * 3.5; }), other = t => Math.sign(t.lane) * (LANE[0] + LANE[1]) - t.lane;
    const drive = t => { // traffic, as game.js drives it
      if (t.dead || t.s < me.s - 160 || t.s > me.s + 1500) return spawn(t, 620 + rand() * 500);
      if (t.wreck > 0) { t.wreck -= DT; t.v = Math.max(0, t.v - 9 * DT); } else {
        if (!((t.n = (t.n || 0) + 1) % 12) || !t.cs) t.cs = curveSpeed(path, t.s, t.v, 7); const free = Math.min(t.cruise, t.cs); /* looked up ten times a second to keep this quick */ let v = free; for (const o of all) { const g = (o.s - t.s) * t.dir; if (g > 0 && g < 130 && !o.dead && !o.out && Math.abs(o.d - t.d) < 1.9) v = Math.min(v, follow(g - (o.L + t.L) / 2, Math.max(0, vs(o) * t.dir))); }
        if (!t.sig && v < free - 3 && rand() < DT * .8 && clear(t, other(t))) { t.to = other(t); t.sig = 1.5; } if (t.sig > 0) { t.sig -= DT; if (t.sig <= 0) { if (clear(t, t.to)) t.lane = t.to; t.sig = 0; } }
        t.v += clamp(v - t.v, -9 * DT, 3 * DT); t.d += clamp(t.lane - t.d, -1.6 * DT, 1.6 * DT);
      } t.s += t.v * t.dir * DT; const g = t.s - me.s, was = t.pg; t.pg = g; if (was != null && was * g <= 0 && Math.abs(g) < 8 && Math.abs(t.d - me.d) - (t.W + 1.9) / 2 < 1.15 && Math.abs(me.v - vs(t)) > 14 && !me.crash && !(time - t.bump < 1)) { nos = Math.min(1, nos + .16); st.near++; } };
    // The player: looks up ten times a second, acts 0.2 s late, has only keys.
    const keys = Array.from({ length: h.lag }, () => [0, 1, 0, 0]); let now = keys[0], next = 0, lane = LANE[0], nerve = 1, nerveT = 0, tap = 0, jam = 0, back = 0; const passed = new Map();
    const think = () => {
      if ((nerveT -= .1) < 0) { nerveT = 1.5 + rand() * 3; nerve = 1 + (rand() + rand() + rand() - 1.5) * 1.6 * h.err; }
      const vt = curveSpeed(path, me.s, me.v, me.spec.grip * h.q * nerve), bend = Math.abs(at(path.k, me.s + me.v * 1.2)); let want = (oneWay ? 0 : 2) + lerp(LANE[0], ideal(path, me.s + me.v * .3), h.cut), hold = 200, mark = null;
      const pace = Math.min(vt, me.v + 10), blocks = (o, d) => Math.abs(o.d - d) < (o.W + 1.9) / 2 + .2, block = d => { let far = pace * h.eye; for (const o of all) if (o !== me && !o.dead && !o.out) { const g = o.s - me.s - 5; if (g > -9 && (blocks(o, d) || g > 0 && blocks(o, me.d) && g < (me.v - vs(o)) * (((o.W + 1.9) / 2 + .2 - Math.abs(o.d - me.d)) / 4 + h.lag * .1 + .3) || g < Math.max(1, (me.v - vs(o)) * (Math.abs(o.d - me.d) / 4.5 + .8)) && (o.d - d) * (o.d - me.d) < 0)) far = Math.min(far, o.dir < 0 ? (g < (me.v - vs(o)) * 5 ? -20 : far) : Math.max(0, g) + vs(o) * h.eye); } return pace * h.eye - far + (oneWay ? 0 : Math.max(0, 1 - d) * 3); }; // metres lost behind whoever is in that lane
      if (h.tow && bend < .003) for (const o of rivals) { const g = o.s - me.s; if (!o.out && g > 10 + (me.v - o.v) * 1.2 && g < 60 && (!mark || g < mark.s - me.s)) mark = o; } if (mark) want = mark.d;
      if (mark ? traffic.some(o => !o.dead && o.s > me.s && o.s < mark.s && blocks(o, want)) : block(want) > 2) { let b = -1e9; for (const d of [-5.3, -1.8, 1.8, 5.3, 0, -3.5, 3.5, -7, 7]) { const sc = -block(d) - Math.abs(d - me.d) * 2 - Math.abs(d - lane); if (sc > b) { b = sc; want = d; } } } lane = want;
      for (const o of all) if (o !== me && !o.dead && !o.out && o.s > me.s) { const g = o.s - me.s - 5, cl = me.v - vs(o), clearT = blocks(o, lane) ? 99 : ((o.W + 1.9) / 2 + .2 - Math.abs(o.d - me.d)) / 4 + h.lag * .1 + .3; if (blocks(o, me.d) && g < cl * clearT) hold = Math.min(hold, Math.max(0, g < 3 ? vs(o) - 3 : vs(o) + Math.sqrt(24 * Math.max(0, g - 3 - cl * h.lag * .1)))); }
      // Where the hands want the wheel, given what the car will have done by the time they move, tapped out on a key that is only ever down or up.
      const v = Math.max(me.v, 5), late = h.lag * .1, k = at(path.k, me.s + v * (late + .1)), phi = me.phi + (me.v * at(path.k, me.s) * -.65 + me.yaw) * late * .5, rate = k * v * .65 + (clamp((lane - me.d) * clamp(2.6 / v, .02, .12), -.16, .16) - phi) * 2.6;
      tap = clamp(tap, -.6, .6) + clamp(Math.tan(Math.asin(clamp(rate * v / (me.spec.grip * (1 + v * v * 6e-5)), -.98, .98)) / 1.4) / 2.08 * 1.15 + (rand() - .5) * h.err, -1, 1); let key = Math.abs(tap) > .5 ? Math.sign(tap) : 0; tap -= key; if (v < 8) key = Math.abs(lane - me.d) > .4 && Math.abs(me.phi) < .6 ? Math.sign(lane - me.d) : -Math.sign(Math.round(me.phi * 4));
      const lim = Math.min(vt, hold), over = me.v - lim;
      if (me.v < 2 && time > 6 && hold < 8 && !me.crash) { if (++jam > 7) { back = 16; jam = 0; } } else jam = 0; if (--back > 0) return [0, 0, 1, 0]; // nose to nose with somebody: back up and go round
      return [key, over < .5 ? 1 : 0, over > 2.5 ? 1 : 0, nos > (burn ? .02 : h.nos) && bend < .004 && lim > me.v + 7 && me.v > 18 ? 1 : 0]; };
    const held = rule.type === 'hunt' ? 10 : 0, knock = rivals.length + 1;
    for (let i = 0; time < 420; i++) {
      time += DT; if (time >= next) { next += .1; keys.push(think()); now = keys.shift(); }
      if (time > held) { launch -= DT; const [sx, thr, brk, nx] = now, go = nx && nos > .01 && !me.crash; steerTo(me, sx, DT); burn = go ? Math.min(1, burn + DT * 6) : Math.max(0, burn - DT * 4); nos = clamp(nos + (go ? -.24 / (1 + (me.spec.nitro || 0) * .15) : .018 + tow * .05) * DT, 0, 1); if (go) st.nos += DT; me.boost = 1 + burn * (.95 + (me.spec.nitro || 0) * .1) + tow * .2 + (launch > 0 ? .5 : 0); stepCar(me, assist(me, { thr: go ? 1 : thr, brk }, path, DT), path, DT); }
      let q = 0; for (const o of all) { const g = o.s - me.s; if (g < 32 && g > 4 && o !== me && !o.dead && !o.out && o.dir !== -1 && me.v > 35 && g > 4 && g < 32 && Math.abs(o.d - me.d) < 1.3) q = 1; } tow += (q - tow) * DT * (q ? 1.2 : 1); st.tow += q * DT;
      for (const r of rivals) if (!r.out) mod.driveRival(r, w, DT); for (const t of traffic) drive(t);
      for (const a of racers) if (!a.out) for (const o of all) if (o.s - a.s < 9 && a.s - o.s < 9 && o !== a && !o.dead && !o.out && !(a.far && o.dir) && !(a.crash > 0 && o !== me)) { const hit = collide(a, o); if (hit > 0) { if (a === me) o.bump = time; if (hit > 1.5) { if (a === me) { if (time - (o.hitT ?? -9) > .6) st.bump++; o.hitT = time; } else if (!o.dir && o !== me) { if (time - (a.hitT ?? -9) > .6) st.rr++; a.hitT = time; } } } }
      for (const e of me.ev) e[0] === 'wall' ? st.wall++ : e[0] === 'crash' && st.wreck++; me.ev.length = 0;
      for (const q of st.rivals) { const r = q.r; for (const e of r.ev) if (e[0] === 'wall') { q.wall++; if (e[1] > 6) q.hard++; } else if (e[0] === 'crash') q.wreck++; r.ev.length = 0; if (!r.done && !r.out && time > 6 && r.v < 12 && !r.crash) q.stuck += DT; if (r.off) q.off += DT; }
      if (rule.type === 'knockout') { const left = rivals.filter(r => !r.out), top = Math.max(me.s, ...left.map(r => r.s)); if (left.length && top > path.finish * (out + 1) / (knock - .6)) { out++; const last = left.reduce((a, b) => a.s < b.s ? a : b); if (last.s > me.s) { st.place = left.length + 1; st.time = time; break; } last.out = time; } }
      if (!(i % 12)) { let c = 0; const f = [me, ...rivals].filter(r => !r.out).reduce((a, b) => a.s > b.s ? a : b); if (leadWas && f !== leadWas) st.leads++; leadWas = f; for (const r of rivals) if (!r.out) { const g = r.s - me.s, was = passed.get(r); if (Math.abs(g) < 40) c = 1; if (was && was * g < 0) st.passes++; passed.set(r, g || 1); } st.close += c * .1; }
      log?.(time, me, rivals, { nos, burn, tow, lane, traffic });
      if (me.s > path.finish) { st.time = time; st.place = 1 + rivals.filter(r => !r.out && r.done).length; break; }
    }
    const t0 = time; st.gaps = rivals.map(r => r.out ? NaN : r.done ? r.done - t0 : (path.finish - r.s) / Math.max(r.v, 30)); st.first = Math.min(99, ...st.gaps.filter(g => g === g)); st.closeP = st.close / time; if (!st.place) st.place = 99; return st;
  } finally { Math.random = keep; }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mean = (a, f) => a.reduce((s, x) => s + f(x), 0) / a.length, quick = (st, level, o) => ({ type: 'race', st, mood: 0, level, traffic: st >= 24 ? 2 : 0, n: 5, ...o }), GAR = ['corvid', 'ibex', 'solenne', 'halcyon'], all = [];
  const show = (name, rs) => { all.push(...rs); console.log(name.padEnd(26), 'places', rs.map(r => r.place).join(' '), '| winner ahead by', rs.map(r => (-r.first).toFixed(1)).join(' '), 's | within 40 m of a rival', (mean(rs, r => r.closeP) * 100 | 0) + '%'); return rs; };
  { // the garage is honest: every rival's car is one the player could own, tuned with the player's own parts, and about as good as the event asks
    for (const e of K.EVENTS) if (e.n) { const mine = 'aurelian', f = R.field(e, { car: K.carById(mine), up: {}, wet: .9, paint: 1, path: pathOf(e.st), seed: 5 }); assert.equal(f.length, e.n); assert.equal(new Set(f.map(r => r.name)).size, e.n);
      for (const r of f) { assert.deepEqual(r.spec, K.tuned(CARS[K.carById(r.spec.id)], r.up, .9)); assert(Object.values(r.up).every(l => l <= K.MAXUP)); const q = K.rating(r.spec.id, r.up), want = e.need + Math.max(0, K.rating(mine) - e.need) * .35; if (!e.boss) assert(Math.abs(q - want) < .8, `${e.name}: ${r.name} brings ${q.toFixed(1)} for ${want.toFixed(1)}`); } }
    const a = race(quick(4, 1), { seed: 9 }), b = race(quick(4, 1), { seed: 9 }); assert(a.time === b.time && a.gaps.join() === b.gaps.join(), 'the same seed must give the same race'); }
  const easy = show('beginner, easy', [0, 4, 5, 2, 7, 8, 1, 3].map((st, i) => race(quick(st, 0), { skill: 'casual', car: GAR[i % 4], seed: i + 1 })));
  const normal = show('good driver, normal', [0, 1, 3, 4, 7, 11].map((st, i) => race(quick(st, 1), { skill: 'good', car: GAR[i % 4], seed: i + 1 })));
  const hard = show('good driver, hard', [1, 4].map((st, i) => race(quick(st, 2), { skill: 'good', car: GAR[i], seed: i + 1 })));
  const ring = show('circuit, good', [24].map(st => race(quick(st, .8), { skill: 'good', seed: 1 }))), sloppy = show('circuit, sloppy, nine cars', [race(quick(25, 1, { n: 9 }), { skill: 'casual', seed: 2 })]);
  const two = show('oncoming traffic', [race({ ...quick(7, .8), traffic: 1 }, { skill: 'good', car: 'ibex', seed: 1 })]), duel = show('duel', [race(K.CHAPTERS[1].events[4], { skill: 'expert', car: 'ibex', seed: 1 })]);
  assert(mean(easy, r => r.place) < 4 && easy.some(r => r.place > 1), 'easy: a beginner belongs on the podium, but not for free'); const m = mean(normal, r => r.place); assert(m > 2.2 && m < 4.8 && normal.filter(r => r.place === 1).length <= 2, 'normal: a good driver should land mid-pack, not ' + m); assert(mean(hard, r => r.place) >= 3, 'hard is not hard'); assert(sloppy[0].place > 5, 'a sloppy lap must cost places');
  { // holding the throttle down all the way round must not pay on the circuit
    const p = pathOf(24), lap = (id, q) => { const c = newCar(CARS[K.carById(id)], START, LANE[0]); let t = 0; while (c.s < p.finish && t < 400) { const e = (LANE[0] - c.d) * .03 - c.phi + at(p.k, c.s + c.v * .3) * c.v * .45, over = q ? c.v - curveSpeed(p, c.s, c.v, c.spec.grip * q) : -1; steerTo(c, e > .03 ? 1 : e < -.03 ? -1 : 0, DT); stepCar(c, assist(c, { thr: over > 0 ? 0 : 1, brk: over > 1.5 ? 1 : 0 }, p, DT), p, DT); c.ev.length = 0; t += DT; } return t; };
    for (const { id } of CARS) { const flat = lap(id), braked = lap(id, 2.2); assert(flat > braked + 3, `${id}: flat out ${flat.toFixed(0)} s, braking ${braked.toFixed(0)} s`); } }
  const spread = mean(normal, r => Math.max(...r.gaps) - Math.min(...r.gaps)); assert(spread > 2 && spread < 30, 'the field finishes together or falls apart: ' + spread);
  const unlucky = [];
  for (const r of all) for (const q of r.rivals) { assert(!q.hard && q.wall < 3, `${q.name} pounds the rail`); assert(q.stuck < (r === two[0] ? 25 : 12), `${q.name} stuck for ${q.stuck.toFixed(0)} s`); if (q.wreck > 2 || q.off > 6 /* running wide is one of their mistakes: 4.7 s on the kerb was the worst of 378 on the circuit */) { const why = `race ${all.indexOf(r)}: ${q.name} cannot stay on the road, ${q.wreck} wrecks, ${q.off.toFixed(1)} s off it`; assert(!ring.includes(r) && !sloppy.includes(r), why); unlucky.push(why); } assert(q.r.boost <= 1 + .95 + .1 * (q.r.spec.nitro || 0) + .7 + 1e-9 && q.r.tank >= 0 && q.r.tank <= 1, 'more power than the player can have'); }
  // In traffic about 1 rival in 50 has a race that bad (8 of 435 simulated), and which one hangs on the machine's last decimal: judge the field, not the unlucky one.
  const field = all.flatMap(r => r.rivals); if (unlucky.length) console.log(unlucky.join('\n')); assert(unlucky.length <= field.length * .06 && mean(field, q => q.wreck) < .6, 'the field cannot cope with traffic: ' + unlucky.join('; '));
  assert(mean(all, r => r.rr) < 6 && mean(all, r => r.closeP) > .3, 'pile-ups, or nobody to race'); const said = all.flatMap(r => r.said).join(); for (const t of ['covers your side', 'runs wide', 'on the nitro', 'on your bumper', 'goes for it']) assert(said.includes(t), 'nobody ever ' + t); console.log('ok');
}
