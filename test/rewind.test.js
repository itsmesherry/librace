// Rewind: a race put back four seconds and driven again with the same luck must come out exactly the same, or a snapshot is missing something.
import assert from 'node:assert';
import { CARS, STAGES, LANE, rng, buildPath, newCar, stepCar, collide, curveSpeed, assist, steerTo, clamp } from '../src/sim.js';
import { field, driveRival } from '../src/rivals.js';
import { still, put } from '../src/rewind.js';
import { tape, film, cut } from '../src/replay.js';
const DT = 1 / 120, real = Math.random;
for (const st of [0, 5, 24]) {
  Math.random = rng(st + 5); const path = buildPath(STAGES[st]), me = Object.assign(newCar(CARS[0], 60, LANE[0]), { name: 'You', st: { clean: 0 } }), rivals = field({ type: 'race', st, mood: 0, level: 1, traffic: 2, n: 5 }, { car: 0, up: {}, wet: 1, paint: 1, path, seed: 4 }), all = [me, ...rivals];
  let time = 0; const w = { me, all, rivals, path, get time() { return time; }, racing: true, feed() { } };
  const run = s => { for (let i = 0; i < s / DT; i++) { time += DT; steerTo(me, clamp((LANE[0] - me.d) * .12 - me.psi * 2, -1, 1), DT); stepCar(me, assist(me, { thr: me.v < curveSpeed(path, me.s, me.v, 8) ? 1 : 0, brk: 0, hand: 0 }, path, DT, true), path, DT); for (const r of rivals) if (!r.out) driveRival(r, w, DT); for (const a of all) for (const o of all) if (o !== a && Math.abs(o.s - a.s) < 9) collide(a, o); for (const e of all) e.ev.length = 0; } };
  const look = () => JSON.stringify(all.map(e => Object.entries(e).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean').sort()));
  run(14); const t = time, q = all.map(still); const luck = () => { Math.random = rng(99); rivals.forEach((r, i) => r.rand = rng(i)); }; luck(); run(4); const once = look(); assert(all.every((e, i) => e.s > q[i].s + 20), 'everybody has driven on');
  me.oops = 1; all.forEach((e, i) => put(e, q[i])); time = t; assert(!('oops' in me)); luck(); run(4); assert(look() === once, `${STAGES[st].name}: not the same the second time`);
  const r = tape(); for (let i = 0; i < 600; i++) { run(1 / 60); film(r, i / 60, all, path, 0); if (i % 100 === 50) r.ev.push([i / 60, 'x', 1]); } const n = r.n; cut(r, 6, all); assert(r.n < n * .7 && r.t.at(-1) <= 6 && r.ev.at(-1)[0] <= 6 && r.dmg.length === r.n); film(r, 6.1, all, path, 0); assert.equal(me.reel.length / r.n % 1, 0); assert.equal(r.t.length, r.n);
}
Math.random = real; console.log('rewind ok');
