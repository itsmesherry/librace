// The other drivers: who they are, what they drive and how they race. Pure logic, no DOM or three.js, so tests can run whole races.
// They play by the player's rules: a car from the same garage, the same steering help, one nitro tank filled the same ways, the same tow. Level only sets how close to the car's limit they get.
import { CARS, LANE, STEP, AERO, free, clamp, lerp, smooth, ease, rng, at, newCar, autopilot, vs } from './sim.js';
import * as K from './career.js';
const START = 60, EDGE = 6.6, COLORS = [0x1450b8, 0xf2b705, 0x0c7a4a, 0xe4e6e8, 0x18a0a8, 0x8a1fb0, 0xd8601a, 0x5c646e, 0x7a1220, 0x9ab81e];
// def: how readily they cover a pass, risk: how often they get a bend wrong, nos: tank level at which they press it, apex: metres later (+) or earlier (-) they turn in, stop: how hard they brake, tail: how much they like sitting in a tow, off: seconds to react to the lights, late: pace held back for the last third
const who = (name, habit, def, risk, nos, apex, stop, tail, off, late = 0) => ({ name, habit, def, risk, nos, apex, stop, tail, off, late });
const WHO = [who('Reyes', 'shuts the door', 1, .8, .5, 4, 1, 1, .3), who('Okafor', 'rarely slips', .4, .2, .45, 0, .95, 1, .35), who('Lindqvist', 'brakes too late', .3, 2.4, .5, 10, 1.12, 1, .25), who('Tanaka', 'loves nitro', .2, 1, .16, -4, 1, .6, .15), who('Moreau', 'sits on your bumper', .4, .8, .5, 2, 1, 3, .4), who('Bishop', 'saves it for the end', .6, .4, .92, 0, .95, 1.4, .5, .05),
  who('Calloway', 'flies off the line', .5, 1.2, .35, -8, .95, .7, .05), who('Varga', 'dives down the inside', .7, 1.6, .4, 8, 1.08, 1.2, .3), who('Sorel', 'never wastes a metre', .2, .3, .6, 0, .9, 1, .4)];
const BOSS = { 'Marlo Vane': 0, 'Ines Kestrel': 8, 'The Night Clerk': 5, 'Dust Magda': 3, 'The Coastbreaker': 7, 'Hollis Fenn': 1, 'Sefa Lune': 4, 'Vesper Quill': 7, 'Aurelio Sant': 0, 'The Cartographer': 8 }; // whose manners they share

// The racing line: as straight as the road's width allows, found by relaxing a string between the edges, long waves first. Kept per road.
const lines = new WeakMap();
export function raceLine(p) {
  if (lines.has(p)) return lines.get(p); const n = p.n, d = new Float64Array(n), w = 5.9;
  for (const h of [16, 8, 4, 2, 1]) {
    const m = Math.ceil(n / h) + 1, q = new Float64Array(m), c = new Float64Array(m), H = h * STEP;
    for (let i = 0; i < m; i++) { q[i] = d[Math.min(n - 1, i * h)]; let a = 0; for (let j = -(h >> 1); j < Math.max(1, h >> 1); j++) a += p.k[clamp(i * h + j, 0, n - 1)]; c[i] = a / Math.max(1, (h >> 1) * 2) * H * H; }
    const r = i => c[i] + q[i - 1] - 2 * q[i] + q[i + 1]; for (let t = 0; t < 70; t++) for (let i = 2; i < m - 2; i++) q[i] = clamp(q[i] - (r(i - 1) - 2 * r(i) + r(i + 1)) / 6 * 1.4, -w, w);
    for (let i = 0; i < n; i++) { const f = i / h, j = f | 0; d[i] = lerp(q[j], q[Math.min(m - 1, j + 1)], f - j); }
  }
  lines.set(p, d); return d;
}
// One driver's version of it, with the speed he dares at every row: corner by corner from grip, then back from each corner as far as his brakes need.
function study(p, r, sk) {
  const base = raceLine(p), n = p.n, g = () => new Float64Array(n), d = g(), phi = g(), k = g(), v = g(), side = g(), G = r.spec.grip * (.68 + .28 * sk), stop = r.spec.brake * r.stop * (.55 + .37 * sk), cut = clamp(.55 + .45 * sk, .5, 1), aero = r.spec.aero || AERO;
  for (let i = 0; i < n; i++) d[i] = at(base, i * STEP - r.apex) * cut;
  for (let i = 1; i < n - 1; i++) phi[i] = (d[i + 1] - d[i - 1]) / (2 * STEP); for (let i = 2; i < n - 2; i++) k[i] = p.k[i] + (phi[i + 1] - phi[i - 1]) / (2 * STEP);
  const top = (c, road) => { let lo = 4, hi = 200; for (let i = 0; i < 12; i++) { const u = (lo + hi) / 2; if (Math.abs(c - (r.help ? free(r.spec, road, u) : 0) * road) * u * u < G * (1 + u * u * aero)) lo = u; else hi = u; } return hi > 199 ? 200 : lo; }; // the fastest the tyres can hold; the help thins out as the bend gets harder, so it is closed in on from both sides
  for (let i = n - 1; i >= 0; i--) for (const [o, c] of [[v, k[i]], [side, p.k[i]]]) o[i] = Math.min(top(c, p.k[i]), i < n - 1 ? Math.sqrt(o[i + 1] ** 2 + 2 * stop * STEP) : 200);
  return { d, phi, k, v, side };
}
// The nearest honest car to a rating: stock cars below it, brought up with parts.
function carTo(spec, want) { const id = spec.id, up = {}, names = Object.keys(K.PARTS), n = clamp(Math.round((want - K.rating(id)) * 9), 0, names.length * K.MAXUP); for (let i = 0; i < n; i++) up[names[i % 4]] = (up[names[i % 4]] || 0) + 1; return up; }
// ctx: { car: index of the player's car, up: its upgrades, wet: grip of the road 0..1, paint, path, seed: same field every time (optional), raw: 1 without steering help }. Returns cars ready to be placed on the grid.
export function field(rule, ctx) {
  const rand = rng(ctx.seed ?? Math.random() * 1e9 | 0), mine = K.rating(CARS[ctx.car].id, ctx.up), quick = rule.need === undefined, want = quick ? mine : rule.need + clamp(mine - rule.need, 0, 2) * .35; // turn up overdressed and the field answers with a third of it
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rand() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }, form = shuffle(Array.from({ length: rule.n }, (_, i) => i)); // who is quick today
  const cars = CARS.filter(c => !c.mine && K.rating(c.id) <= want + .5 && K.rating(c.id) + 20 / 9 >= want - .3), turn = rule.id ? parseInt(rule.id) * 5 : rule.st || 0; // each chapter and each road has its regulars; every round of a cup the same ones
  return Array.from({ length: rule.n }, (_, i) => {
    const me = (i + turn) % WHO.length, cast = rule.boss ? { ...WHO[BOSS[rule.boss] ?? 0], name: rule.boss, habit: undefined } : WHO[me], color = COLORS[me] === ctx.paint ? COLORS[9] : COLORS[me], sp = rule.car ? CARS[K.carById(rule.car)] : cars[(i + turn) % cars.length] || CARS[ctx.car], up = carTo(sp, want), r = newCar(K.tuned(sp, up, ctx.wet), START + 9 * (i + 1), i % 2 ? LANE[0] : -LANE[0]);
    Object.assign(r, cast, { color: rule.car ? 0x17181c : color, up, rank: form[i], aim: r.d, help: !ctx.raw, rand: rng(rand() * 1e9 | 0), hold: 0, burn: 0, tow: 0, err: 0, cool: 0, cover: 0, free: 0, jam: 0, back: 0, think: rand() * .2, tank: .5, mix: { x: 0, v: 0 }, lat: { x: r.d, v: 0 }, seen: new Map() });
    const lack = clamp(want - K.rating(sp.id, up), -1.2, .6); // a boss who loves an old car, or one too good for this chapter, makes up the difference at the wheel
    r.sk = skillOf(rule) - (rule.n > 1 ? form[i] / (rule.n - 1) * .16 : 0) + lack * .12; r.off += rand() * .25 + (1 - clamp(r.sk, 0, 1)) * .4; r.launch = rand() < .25 + r.sk * .5 ? 1.3 : 0; r.duel = rule.n === 1; r.two = rule.traffic === 1; r.ease = rule.type === 'hunt' ? 0 : 1; r.sk = clamp(r.sk, -.6, 1.15); r.wits = clamp(r.sk - .2, -.6, 1); /* how well they read traffic: behind how well they drive */ r.ln = study(ctx.path, r, r.sk); return r;
  });
}
const skillOf = rule => ({ hunt: -.3, duel: .2, cup: -.06 }[rule.type] ?? 0) + (rule.st >= 24 ? rule.level * .33 - .42 : rule.level * .25 - .18); // no traffic to hide behind on the circuit, so the level counts for more

const LANES = [null, -EDGE, -5.3, -3.6, -1.8, 0, 1.8, 3.6, 5.3, EDGE], wide = (a, b) => (a.W + b.W) / 2 + .25;
const hold = (gap, lead, brake) => Math.max(0, gap < 3 ? lead - 1 : lead + Math.sqrt(2 * brake * (gap - 3))); // the most speed that can still be matched to the car in front
// Where to be: every lane, and the racing line, judged by how far down the road it gets this car in the next few seconds.
function plan(r, w) {
  const T = 2.6 + 1.9 * r.wits, ln = r.ln, v = Math.max(r.v, 8), want = Math.min(at(ln.v, r.s + v * .8), Math.max(r.free, v + 1, 20) + r.tow * 5 + r.burn * 5), near = [], home = at(ln.d, r.s + v * .5), bend = Math.abs(at(w.path.k, r.s + v * .8));
  for (const o of w.all) { if (o === r || o.dead || o.out || o.ghost || r.far && o.dir) continue; const g = o.s - r.s; if (o.dir) { const was = r.seen.get(o); r.seen.set(o, g); if (was > 0 && g <= 0 && g > -20 && Math.abs(o.d - r.d) - (o.W + r.W) / 2 < 1.15 && Math.abs(r.v - vs(o)) > 14 && !r.crash) r.tank = Math.min(1, r.tank + .16); } if (g > -30 && g < (o.dir < 0 ? 700 : 400)) near.push([o, g, vs(o), o.dir ? o.sig > 0 ? o.to : o.d : o.d + clamp(o.v * Math.sin(o.phi || 0) * .5, -1.5, 1.5)]); }
  let best = null, bs = -1e9; for (const D of LANES) {
    const x = D ?? home; let far = want * T, extra = 0;
    for (const [o, g, ov, od] of near) { const len = (o.L + r.L) / 2, W = wide(o, r), gap = g - len, meet = D === null && gap > 0 ? at(ln.d, r.s + clamp(gap * want / Math.max(want - ov, 4), 0, 220)) : x;
      if (Math.abs(g) < len + 1.5 && (Math.abs(od - x) < W || (o.d - r.d) * (o.d - x) < 0)) far = Math.min(far, -40); // somebody is there, or in between
      else if (gap > 0 && Math.abs(od - meet) > W && (Math.abs(od - r.d) < W ? gap < (r.v - ov) * ((W - Math.abs(od - r.d)) / 4 + .4) : (od - r.d) * (od - x) < 0 && gap < (r.v - ov) * ((Math.abs(od - r.d) + W) / 4.5 + .4))) far = Math.min(far, gap + ov * T); // no time to get across before reaching them
      else if (gap > 0 && Math.abs(od - meet) < W) { const meets = gap / Math.max(r.v - ov, 1); far = Math.min(far, ov < -2 ? (meets < 6 ? want * T * (meets / 6 - .5) : far) : gap + ov * T); /* oncoming: never plan to still be there in six seconds */ if (!o.dir && gap < 34 && gap > 3 && bend < .003 && Math.abs(od - x) < 1.2 && r.tow < .8) extra = 5 * r.tail; }
      else if (!o.dir && g < 0 && ov > r.v + .5 && g + (ov - r.v) * 2 > -len && Math.abs(od - x) < W && Math.abs(od - r.d) > W) extra -= 14; } // never cut across somebody already coming past
    const sc = far - Math.abs(x - r.d) * 1.1 - Math.abs(x - home) * .7 - (D === null ? 0 : 1.5) - (r.two && x < 1 ? 5 + 2 * (1 - x) : 0) + extra + (D === r.lane ? 3 : 0) + (r.cover > 0 && D !== null ? 16 - Math.abs(x - r.coverD) * 6 : 0); if (sc > bs) { bs = sc; best = D; }
  }
  if (best !== r.lane) { if (r.lane == null && r.mix.x < .1) { r.lat.x = r.d; r.lat.v = 0; } r.lane = best; } r.near = near;
}
// One step for one rival. w: { me, all, rivals, path, time, racing, feed(text) }
export function driveRival(r, w, dt) {
  const { me, path, time, racing, feed } = w, ln = r.ln, v = Math.max(r.v, 5), to = r.s - me.s, prog = r.s / path.finish, bend = at(path.k, r.s + v * .8), close = Math.abs(to) < 70, say = t => { if (racing && close && !me.out) feed(t); };
  r.far = to < -130; r.free = Math.max(r.v, r.free - dt * 1.2); r.cover -= dt; r.cool -= dt; r.launch -= time > r.off ? dt : 0;
  if ((r.think -= dt) < 0) { r.think += .32 - .2 * r.wits; plan(r, w);
    // pressure and defence: somebody close behind, on a straight, gets one covering move
    let hunter = null, tow = 0; for (const [o, g, ov] of r.near) if (!o.dir) { if (g < -4 && g > -30 && (!hunter || g > hunter.s - r.s)) hunter = o; } for (const [o, g, ov, od] of r.near) if (r.v > 35 && g > 4 && g < 32 && o.dir !== -1 && Math.abs(o.d - r.d) < 1.3) tow = 1; r.draft = tow; r.hunter = hunter;
    if (Math.abs(bend) > .004) r.shut = false; else if (hunter && !r.shut && r.cool < 0 && Math.abs(bend) < .002 && r.v > 35 && hunter.v > r.v - 1 && r.s - hunter.s > 7) { r.shut = true; if (r.rand() < r.def && Math.abs(hunter.d - r.d) > .8) { r.cover = 2.2; r.cool = 5; r.coverD = clamp(hunter.d, -5.4, 5.4); if (hunter === me) say(`${r.name} covers your side`); } }
    if (r.tail > 2 && to < -7 && to > -26 && r.draft && r.told !== (time / 25 | 0)) { r.told = time / 25 | 0; say(`${r.name} is on your bumper`); }
    // a bend that needs the brakes is a chance to get it wrong, more so with someone in the mirrors
    const need = at(ln.v, r.s + v * 1.6) < v - 3; if (need && !r.braking && !(r.err > 0) && racing && r.rand() < r.risk * (.05 + .05 * (1 - clamp(r.sk, 0, 1))) * (hunter ? 2.4 : 1)) { r.err = 2.6; r.miss = .05 + r.rand() * .07; say(hunter === me ? `${r.name} cracks and runs wide` : `${r.name} runs wide`); } r.braking = need;
  }
  r.tow += (r.draft - r.tow || 0) * dt * (r.draft ? 1.2 : 1); r.err = Math.max(0, r.err - dt);
  // sideways: the racing line, or the lane the plan picked, and always room for whoever is alongside
  const off = r.lane != null; ease(r.mix, off ? 1 : 0, 3, dt); if (off) ease(r.lat, r.lane, 2.6 + r.wits, dt);
  const own = at(ln.d, r.s), mix = r.mix.x; let aim = lerp(own, r.lat.x, mix), slow = 200; if (r.err > 0) aim -= Math.sign(at(path.k, r.s + 20)) * r.miss * 28 * Math.min(1, r.err);
  aim = clamp(aim, -7, 7); for (const q of r.near || []) { const o = q[0], g = o.s - r.s; if (g > 190 || g < -12 || o.out || o.dead) continue; const len = (o.L + r.L) / 2, W = wide(o, r) + .15, lat = o.d - r.d;
    if (Math.abs(g) < len + 1) { if (Math.abs(lat) > .9 || g < 0) aim = lat > 0 ? Math.min(aim, o.d - W) : Math.max(aim, o.d + W); if (Math.abs(aim) > 7.2 && g > -1) slow = Math.min(slow, Math.max(0, vs(o)) - 2); }
    if (g > 0 && Math.abs(lat) < W) { const gap = g - len, cl = r.v - vs(o), gone = Math.abs(o.d - (off ? r.lane : own)) < W ? 99 : (W - Math.abs(lat)) / 4 + .8 - .4 * r.wits; if (gap < cl * gone + 1.5) slow = Math.min(slow, hold(gap, vs(o), r.spec.brake * (.45 + .35 * r.wits))); } }
  r.aim = clamp(aim, -7.3, 7.3); r.hold = slow < r.v ? 1 : 0;
  // speed: what the road allows here. The one concession: whoever is well clear of the player looks after the car (a duellist more, so it stays a duel; out of sight more too, there is no traffic up there) until the last tenth, and whoever is behind pushes, by a hundredth at most.
  const clearBy = r.duel ? smooth(20, 120, to) * .09 : smooth(90, 350, to) * .03 + smooth(500, 1000, to) * .05, push = (to > 0 ? -clearBy * (1 - smooth(.82, .92, prog)) * r.ease : clamp(-to / 250, 0, 1) * .01) - r.late * (1 - smooth(.6, .7, prog)) * .5; let vt = lerp(at(ln.v, r.s + v * .06), at(ln.side, r.s + v * .06), clamp(mix, 0, 1)) * (1 + push) * (r.err > 1.4 ? 1 + r.miss : r.err ? .94 : 1);
  // nitro: after a bend, with road ahead to use it on
  const last = prog > .88, on = r.nx, free = Math.min(vt, slow) - v, room = free > (on ? 1 : 5) && at(ln.v, r.s + v * (on ? 1 : 2)) > v + (on ? 1 : 5) && Math.abs(bend) < (on ? .007 : .0045) && v > 18, foe = r.near?.some(q => !q[0].dir && Math.abs(q[1]) < 30);
  const from = last ? .08 : r.nos > .9 && prog < .68 ? .97 : r.nos - (foe ? .12 : 0) + (1 - clamp(r.sk, 0, 1)) * .25, go = r.nx = racing && room && r.tank > (on ? .01 : from) && !r.crash && !r.done && time > 4;
  if (go && !on && time - (r.lit ?? -99) > (Math.abs(to) < 35 ? 22 : 60)) { r.lit = time; say(last ? `${r.name} goes for it` : `${r.name} is on the nitro`); } r.burn = go ? Math.min(1, r.burn + dt * 6) : Math.max(0, r.burn - dt * 4); r.tank = clamp(r.tank + (go ? -.24 / (1 + (r.spec.nitro || 0) * .15) : .018 + r.tow * .05) * dt, 0, 1); r.boost = 1 + r.burn * (.95 + (r.spec.nitro || 0) * .1) + r.tow * .2 + (r.launch > 0 && time > r.off ? .5 : 0);
  if (r.done) { vt = r.s > path.length - 120 - r.rank * 9 ? 0 : Math.min(vt, 30); } else if (time < r.off) vt = 0; else r.off = -1; /* a hunt runs the clock twice: they leave once */
  // nose to nose with something that will not move: back up, then go round
  r.jam = r.v < 3 && slow < 6 && time > 5 && !r.crash && !r.done ? r.jam + dt : 0; if (r.jam > .7) r.back = 1.7; if ((r.back -= dt) > 0) { slow = -9; r.jam = 0; }
  autopilot(r, path, dt, slow < 0 ? r.d : r.aim, Math.min(vt, slow), 1, { k: at(path.k, r.s + v * .22) + (at(ln.k, r.s + v * .22) - at(path.k, r.s + v * .22)) * (1 - mix), phi: at(ln.phi, r.s + v * .1) * (1 - mix) + (r.mix.v * (r.lat.x - own) + (off ? r.lat.v * mix : 0)) / v, pow: clamp(.92 + .08 * r.sk + (r.burn ? .2 : 0) + push * 2, .7, 1), help: r.help });
  r.lock = r.err > 1.2 && r.brk > .5 && r.v > 15; r.slide = r.miss > .09 && r.err > 1.7 && r.err < 2 && r.v > 20;
  if (!r.done && r.s > path.finish) r.done = time;
}
