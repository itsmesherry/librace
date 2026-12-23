// The ghost must land where the real car was, slide when it slid, and an old save must still play.
import assert from 'node:assert';
import { CARS, STAGES, buildPath, newCar, stepCar, steerTo, assist, at } from '../src/sim.js';
import { recorder, record, pack, unpack, replay, behind } from '../src/ghost.js';
const p = buildPath(STAGES[0]), c = newCar(CARS[0], 60, 1.8), rec = recorder(), log = []; let t = 0;
while (t < 60) { const e = (1.8 - c.d) * .02 - c.phi + at(p.k, c.s + c.v * .5) * c.v * .45, hand = t % 9 > 7.5 && t % 9 < 7.9; steerTo(c, t % 9 > 7.5 && t % 9 < 8.6 ? 1 : e > .035 ? 1 : e < -.035 ? -1 : 0, 1 / 120); stepCar(c, assist(c, { thr: 1, brk: 0, hand }, p, 1 / 120), p, 1 / 120); c.ev.length = 0; record(rec, c, p, t, t % 5 < 1 ? 1 : 0); log.push([t, c.s, c.d, c.psi, c.slip, c.hand]); t += 1 / 120; }
const g = unpack(JSON.parse(JSON.stringify(pack(rec)))), e = newCar(CARS[0], 60, 1.8); let far = 0, turn = 0, slid = 0, real = 0, nitro = 0;
for (const [t, s, d, psi, slip] of log) { if (t > 59) break; replay(g, e, p, t, 1 / 120); far = Math.max(far, Math.abs(e.s - s), Math.abs(e.d - d)); turn = Math.max(turn, Math.abs(e.psi - psi)); slid = Math.max(slid, Math.abs(e.slip)); real = Math.max(real, Math.abs(slip)); nitro += e.burn; }
console.log('ghost: off by at most', far.toFixed(2), 'm,', (turn * 57).toFixed(1), 'deg; slides', (slid * 57).toFixed(0), 'of', (real * 57).toFixed(0), 'deg;', (pack(rec).length / 1024).toFixed(0), 'KB a minute');
assert(far < 1 && turn < .12 && slid > real * .8 && real > .3 && nitro > 1000); assert(Math.abs(behind(g, log[3000][1], log[3000][0])) < .12);
const old = unpack([60, 1.8, 70, 1.9, 82, 2]); replay(old, e, p, .3, 1 / 120); assert(e.s > 70 && e.s < 82 && Number.isFinite(e.psi + e.y + e.slip));
