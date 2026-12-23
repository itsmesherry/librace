// The other drivers: who they are, what they drive and how they race. Pure logic, no DOM or three.js, so tests can run whole races.
import { CARS, LANE, clamp, smooth, line, follow, effort, at, newCar, autopilot, vs } from './sim.js';
import * as K from './career.js';
const START = 60, COLORS = [0x1450b8, 0xf2b705, 0x0c7a4a, 0xe4e6e8, 0x18a0a8, 0x8a1fb0];
// name, how hard they defend, how often they get it wrong, how much nitro they use, how close they sit behind you
const WHO = [['Reyes', 1, .8, .3, .4], ['Okafor', .3, .4, .5, .3], ['Lindqvist', .2, 2.4, .5, .5], ['Tanaka', .2, 1, 1.4, .5], ['Moreau', .5, .8, .5, 1], ['Bishop', .7, .3, .8, .6]], HABIT = { Reyes: 'shuts the door', Okafor: 'rarely slips', Lindqvist: 'brakes too late', Tanaka: 'loves nitro', Moreau: 'sits on your bumper', Bishop: 'saves it for the end' };
// ctx: { car: index of the player's car, up: its upgrades, wet: grip of the road 0..1, paint, path }. Returns cars ready to be placed on the grid.
export function field(rule, ctx) {
  const id = CARS[ctx.car].id, lv = clamp(rule.level - (rule.need === undefined ? 1 : .5) - (rule.need === undefined ? 0 : (K.rating(id, ctx.up) - rule.need) * .5), -1.2, 1.5);
  const form = Array.from({ length: rule.n }, (_, i) => [Math.random(), i]).sort((a, b) => a[0] - b[0]).map(q => q[1]); // who is quick today
  return COLORS.filter(c => c !== ctx.paint).slice(0, rule.n).map((color, i) => {
    const sp = rule.car ? CARS[K.carById(rule.car)] : CARS[(ctx.car + 1 + i) % 4], r = newCar({ ...sp, grip: sp.grip * ctx.wet, wet: ctx.wet }, START + 9 * (i + 1), i % 2 ? LANE[0] : -LANE[0]);
    [r.name, r.def, r.risk, r.att, r.press] = rule.boss ? [rule.boss, .9, .6, 1, .8] : WHO[i];
    return Object.assign(r, { color: rule.car ? 0x17181c : color, habit: HABIT[r.name], aim: r.d, rank: rule.n === 1 ? 2.2 : form[i], mood: Math.random() * 6, slipT: (12 + Math.random() * 40) / r.risk, lv: lv + (rule.car ? 0 : clamp((K.rating(id) - K.rating(sp.id)) * .4, -.7, .5)), form: .9 + lv * .08, grip: r.spec.grip, nosT: 9 + Math.random() * 14, cool: 0, guard: 0, burn: 0 });
  });
}
function dodge(c, w, want) { // steer an AI driver round slower cars
  let block = null, near = 1e9; const pace = Math.max(c.v, c.go || 0); /* the speed it wants, so matching a slow car still counts as being held up */ for (const o of w.all) { if (o === c || o.dead || o.out || o.ghost || c.far && o.dir) continue; const g = o.s - c.s, cl = pace - vs(o); if (g > -3 && g < 12 + cl * 2.4 && cl > 1 && g < near && Math.abs(o.d - (c.aim ?? c.d)) < 2.4) { near = g; block = o; } }
  if (!block) { if (!(c.hold > 0)) c.aim = want; return; }
  let best = c.aim ?? c.d, bs = -1e9; for (const d of [-LANE[1], -LANE[0], LANE[0], LANE[1]]) { let sc = -Math.abs(d - c.d) * 3 - Math.abs(d - want); for (const o of w.all) { const g = o.s - c.s; if (o !== c && !o.dead && !o.out && !o.ghost && !(c.far && o.dir) && g > -6 && g < 25 + (pace - vs(o)) * 2.6 && Math.abs(o.d - d) < 2.3) sc -= 200 - g; } if (sc > bs) { bs = sc; best = d; } } c.aim = best; c.hold = .8;
}
function room(c, w) { let v = 200; for (const o of w.all) if (o !== c && !o.dead && !o.out && !o.ghost && !(c.far && o.dir) && Math.abs(o.d - c.d) < 1.95) { const g = o.s - c.s; if (g > 0 && g < 160) v = Math.min(v, follow(g - (c.L + o.L) / 2, Math.max(0, vs(o)), 14)); } return v; } // rivals brake for what they cannot get round
// One step for one rival. w: { me, all, rivals, path, time, racing, feed(text) }
export function driveRival(r, w, dt) {
  const { me, path, time, racing, feed } = w;
    const to = r.s - me.s, prog = r.s / path.finish, gap = to - (r.rank * 24 - 68 + r.lv * (r.lv < 0 ? 95 : 55) + Math.sin(time * .11 + r.mood) * 22) * smooth(0, 700, me.s), bend = at(path.k, r.s + 40), hunted = to > 5 && to < 32 && me.v > r.v - 2, calm = racing && Math.abs(bend) < .0026 && !(r.hold > 0) && !r.crash;
    r.slipT -= dt * (hunted && to < 16 ? 1 + 4 * r.risk : 1); if (r.slipT < 0 && Math.abs(bend) > .0028 && r.v > 28 && racing && !(r.hold > 0)) { r.slipT = (25 + Math.random() * 45) / r.risk; r.err = 1.8; if (Math.abs(to) < 90) feed(hunted ? `${r.name} cracks and runs wide` : `${r.name} runs wide`); } r.err = Math.max(0, (r.err || 0) - dt); // brakes too late: locks up, slides wide, gathers it in. Sooner with you in the mirrors
    dodge(r, w, line(path, r.s) + (r.rank % 2 ? .8 : -.8)); if (r.err && !(r.hold > 0)) r.aim = clamp(-Math.sign(bend) * 5.6, -6, 6); r.hold -= dt;
    r.cool -= dt; r.guard -= dt; if (calm && hunted && to > 8 && r.cool < 0 && r.def > .1) { r.cool = 9 - 5 * r.def; if (Math.random() < r.def && Math.abs(me.d - r.d) > 1) { r.guard = 2.4; r.cover = clamp(me.d, -5.4, 5.4); feed(`${r.name} covers your side`); } } if (r.guard > 0 && calm) r.aim = r.cover; // one move to cover, then it is committed: go the other way
    if (r.press > .7 && calm && to < -7 && to > -26 && !(r.guard > 0)) { r.aim = clamp(me.d, -5.4, 5.4); if (r.told !== (time / 25 | 0)) { r.told = time / 25 | 0; feed(`${r.name} is on your bumper`); } }
    r.nosT -= dt * r.att; const last = prog > .86 && !r.last && r.lv > -.6; /* everybody keeps one for the run to the line */ if ((r.nosT < 0 || last) && calm && to < 25 && to > -160 && time > 12) { r.burn = last ? 3.4 : 2.6; r.last = last; r.nosT = 16; if (to > -50) feed(last ? `${r.name} goes for it` : `${r.name} is on the nitro`); } r.burn = Math.max(0, r.burn - dt);
    r.far = to < -130; r.spec.grip = r.grip * (1 + .3 * smooth(60, 200, -to) * smooth(.75, .6, prog)); // out of sight behind, early on, they thread the traffic and corner harder to stay in the race
    const e = effort(r, gap, prog, r.lv, dt) + (r.burn ? .15 : 0); r.boost = clamp(.55 + e * .7, .7, 1.5) + (r.burn ? .5 : 0); r.go = clamp(r.spec.vmax * (.5 + .46 * e + Math.min(0, r.lv) * .11), 30, 100);
    autopilot(r, path, dt, clamp(r.aim ?? r.d, -6.4, 6.4), r.done ? (r.s > path.length - 120 - r.rank * 9 ? 0 : 30) : Math.min(room(r, w), r.go), clamp(.34 + .66 * e, .5, 1.14) * (r.err > 1 ? 1.12 : r.err ? .86 : 1)); r.lock = r.err > .7 && r.err < 1.5 && r.v > 15; r.slide = r.err > 1.1 && r.err < 1.4;
    if (!r.done && r.s > path.finish) r.done = time;
}
