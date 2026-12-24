// Whole races filmed and watched back: the tape must put every car where it was, and every shot must show its car.
import assert from 'node:assert';
import { race } from './rivals.test.js';
import { STAGES, buildPath, sample, height, rng, WALL } from '../src/sim.js';
import { tape, film, show, director } from '../src/replay.js';
for (const [st, seed] of [[0, 3], [5, 8], [24, 2]]) {
  const path = buildPath(STAGES[st]), r = tape(), log = [], wall = path.wall || WALL, q = {}; let cars;
  race({ type: 'race', st, mood: 0, level: 1, traffic: st === 24 ? 2 : 0, n: 5 }, { seed, log(time, me, rivals, { burn, traffic }) { cars ||= [me, ...rivals, ...traffic]; me.burn = burn; film(r, time, cars, path, time / 999); if (log.length % 7 === 3 || !(log.length % 2)) log.push([time, me.s, me.d, me.y, rivals[0].s, me.psi]); else log.push(null); } });
  for (let i = 0, t = r.t[r.n - 1]; i < 180; i++) { for (const e of cars) { e.s += e.v * (e.dir || 1) / 60; e.y = height(path, e.s, e.d); } film(r, t += 1 / 60, cars, path, 0); } // the game drives on past the line
  const me = cars[0]; let worst = 0; for (const l of log) if (l && l[0] < r.t[r.n - 1] - 3.1) { const dmg = show(r, l[0], cars, path); worst = Math.max(worst, Math.abs(me.s - l[1]), Math.abs(me.d - l[2]), Math.abs(me.y - l[3]), Math.abs(cars[1].s - l[4])); assert(Math.abs(dmg - l[0] / 999) < 1e-3); }
  assert(worst < .35, `the tape is off by ${worst} m`); // a hard hit between two pictures
  const dir = director(r, path, cars, { random: rng(seed) }), seen = {}; let t = r.t[0], n = 0, lost = 0, blind = 0, near = 99, low = 99, shots = 0, run = 0, slow = 0, wasT = t; const lens = [];
  while (t < dir.end - .1) {
    const c = dir.frame(t, 1 / 60 * slow || 1 / 60), k = dir.kind; if (c.cut) { if (shots++) lens.push(run); run = 0; (seen[k] ||= []).push(t); } run += 1 / 60; n++; slow = c.slow; show(r, t, cars, path);
    if (!c.inside) { assert([...c.eye, ...c.to, c.fov].every(Number.isFinite), `${k} at ${t}`); assert(c.fov > 3 && c.fov < 75); }
    if (c.eye && !c.mount) {
      sample(path, c.s, 0, q); const lat = (c.eye[0] - q.x) * Math.cos(q.h) + (c.eye[2] - q.z) * Math.sin(q.h); assert(Math.abs(lat) < wall + .3, `${k}: the camera left the road at ${t}`); low = Math.min(low, c.eye[1] - height(path, c.s, lat));
      const w = dir.who, p = sample(path, w.s, w.d); p.y += .56; const a = [p.x - c.eye[0], p.y - c.eye[1], p.z - c.eye[2]], D = Math.hypot(...a), v = c.to.map((x, i) => x - c.eye[i]), V = Math.hypot(...v), ang = Math.acos(Math.min(1, (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) / D / V)) * 57.3; if (ang > c.fov * .5 * 1.6 + 114.6 * Math.atan(2 / D) * .5) lost++;
      for (const e of cars) if (!e.dead && !e.out) { const z = sample(path, e.s, e.d); near = Math.min(near, Math.hypot(z.x - c.eye[0], Math.max(0, c.eye[1] - z.y - (e.L > 5.5 ? 3.3 : 1.3)), z.z - c.eye[2])); }
      for (let i = 1; i < 8; i++) { const f = i / 8; sample(path, c.s + (w.s - c.s) * f, 0, q); if (c.eye[1] + (p.y - c.eye[1]) * f < q.y - .1) { blind++; break; } } // a crest in the way
    }
    t += 1 / 60 * c.slow;
  }
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length; console.log(STAGES[st].name.padEnd(18), `${(dir.end - r.t[0]).toFixed(0)} s filmed, off by ${(worst * 100).toFixed(1)} cm at most |`, shots, 'shots,', mean.toFixed(1), 's each | car out of frame', (lost / n * 100).toFixed(1) + '%', '| behind a crest', (blind / n * 100).toFixed(1) + '%', '| nearest car', near.toFixed(1), 'm | lowest', low.toFixed(2), 'm |', Object.entries(seen).map(([k, v]) => `${k} ${v.length}`).join(', '), '|', dir.big.map(m => `${m.kind} ${m.t.toFixed(0)}`).join(', '));
  assert(lost / n < .06, 'the car must stay in the picture'); assert(blind / n < .03); assert(near > 1.8, 'no camera inside a car'); assert(low > .2); assert(mean > 2 && mean < 6); assert(Math.max(...lens) < 14); assert(Object.keys(seen).length >= 6, 'a mix of shots'); assert(seen.finish, 'the finish is always shown');
}
console.log('replay ok');
