// Every race is filmed as it is driven. Afterwards the same cars drive it again, and a director cuts between the trackside, the air, a camera car and the bodywork.
import { clamp, lerp, smooth, sample, height, at, WALL, ROAD } from './sim.js';

const HZ = 20, NUM = ['s', 'd', 'lift', 'turn', 'v', 'delta', 'steer', 'alat', 'along', 'slip', 'skid', 'use', 'burn', 'rpm', 'thr', 'vy', 'crash', 'spin', 'gear'], N = NUM.length + 1, GEAR = N - 2;
const BITS = ['brk', 'air', 'off', 'lock', 'hand', 'scrape', 'dead', 'out', 'shift', 'back']; // back: oncoming traffic

// ---- the tape ----
export const tape = () => ({ n: 0, t: [], dmg: [], ev: [] });
export function film(r, time, cars, path, dmg) { // once a frame; keeps twenty pictures a second
  if (r.n && time < r.t[r.n - 1] + .98 / HZ || r.n > 18000 /* a quarter of an hour */) return; r.t.push(time); r.dmg.push(dmg); r.n++;
  for (const e of cars) {
    const q = { ...e, lift: e.dir ? 0 : Math.max(0, (e.y ?? 0) - height(path, e.s, e.d)), turn: e.dir ? e.yaw : e.psi, brk: e.dir ? e.brk : e.brk > .05, lock: e.lock || e.abs > .5, back: e.dir < 0 }; let b = 0; for (const [i, k] of BITS.entries()) if (q[k] && (typeof q[k] !== 'number' || q[k] > 0)) b |= 1 << i;
    const a = e.reel ||= []; for (const k of NUM) a.push(q[k] || 0); a.push(b);
  }
}
export function cut(r, time, cars) { let n = r.n; while (n && r.t[n - 1] > time) n--; r.n = r.t.length = r.dmg.length = n; while (r.ev.length && r.ev.at(-1)[0] > time) r.ev.pop(); for (const e of cars) if (e.reel) e.reel.length = n * N; } // after a rewind: what never happened is not on the tape
const when = (r, t) => { let a = 0, b = r.n - 2; while (a < b) { const m = a + b + 1 >> 1; r.t[m] <= t ? a = m : b = m - 1; } return a + clamp((t - r.t[a]) / (r.t[a + 1] - r.t[a] || 1), 0, .9999); };
const far = (a, i) => Math.abs(a[i + N] - a[i]) > 15; // a traffic car sent on ahead: nothing lies between the two places
const get = (e, f, k) => { const i = Math.floor(f) * N, a = e.reel; return lerp(a[i + k], a[i + N + k], far(a, i) ? 0 : f % 1); };
export function show(r, time, cars, path) { // puts every car where it was at this moment
  const f = when(r, time), i = Math.floor(f) * N;
  for (const e of cars) {
    const a = e.reel, b = a[i + N - 1]; for (const [k, name] of NUM.entries()) e[name] = k === GEAR ? a[i + k] : get(e, f, k); if (Math.abs(a[i + N + 3] - a[i + 3]) > 3) e.turn = a[i + 3]; // a heading that wrapped round
    for (const [k, name] of BITS.entries()) e[name] = b >> k & 1; e.abs = e.lock * .6; if (e.dir) { e.dir = e.back ? -1 : 1; e.yaw = e.turn; e.sig = 0; e.lane = e.d; } else { e.psi = e.turn; e.phi = e.turn - e.slip; e.y = height(path, e.s, e.d) + e.lift; }
  }
  return r.dmg[Math.floor(f)];
}
export const jump = cars => { for (const e of cars) { e.was = undefined; e.lagY = 0; e.roll = 0; e.sk1 = e['sk-1'] = null; e.sus?.fill(0); } }; // after a skip nothing may remember where it stood

// ---- the director ----
const noise = (t, k) => Math.sin(t * 1.9 + k) * .5 + Math.sin(t * 3.7 + k * 2.3) * .3 + Math.sin(t * 7.1 + k * 4.1) * .2; // a person holding the camera
export function director(r, path, cars, o = {}) { // cars[0] is the player. o.tunnel(s): 0 to 1, o.random
  const rnd = o.random || Math.random, me = cars[0], wall = path.wall || WALL, racers = cars.filter(e => !e.dir), end = r.t[r.n - 1], T0 = r.t[0], q = {}, tunnel = o.tunnel || (() => 0);
  const S = (e, t) => get(e, when(r, t), 0), D = (e, t) => get(e, when(r, t), 1), spot = (s, d, up) => { sample(path, s, d, q); return [q.x, q.y + up, q.z]; };
  // Moments worth slowing down for: big jumps, crashes, long slides, the line.
  const big = []; { let up = 0, sl = 0, was = 0; const a = me.reel; for (let i = 0; i < r.n; i++) { const b = a[i * N + N - 1], crash = a[i * N + 16], air = b & 2 && !(crash > 0), slide = Math.abs(a[i * N + 9]) > .24 && a[i * N + 4] > 14; if (crash > 0 && !was) big.push({ t: r.t[i], kind: 'crash', len: 1.3 }); was = crash > 0; if (air) up++; else { if (up > HZ * .5) big.push({ t: r.t[i - up], kind: 'jump', len: up / HZ }); up = 0; } if (slide) sl++; else { if (sl > HZ * .8) big.push({ t: r.t[i - sl], kind: 'slide', len: sl / HZ }); sl = 0; } if (a[i * N] > path.finish) { big.push({ t: r.t[i], kind: 'finish', len: .9 }); break; } } big.sort((a, b) => a.t - b.t); }
  // Is the road between the camera and the car clear? Everything inside the rails is; hills and whatever stands behind the rails are not.
  const sees = (eye, s0, s, d) => { const p = spot(s, d, .7); for (let i = 1; i < 10; i++) { const f = i / 10, x = lerp(eye[0], p[0], f), y = lerp(eye[1], p[1], f), z = lerp(eye[2], p[2], f); sample(path, lerp(s0, s, f), 0, q); const lat = (x - q.x) * Math.cos(q.h) + (z - q.z) * Math.sin(q.h); if (Math.abs(lat) > wall + .8 || y < q.y - lat * q.bank + .25) return false; } return true; };
  const busy = (t, len, who, s, d, gap = 2.3) => { for (let k = t; k <= t + len; k += .07) { const f = when(r, k), a = s(k), b = d(k); for (const e of cars) if (e !== who && Math.abs(get(e, f, 0) - a) < 4.6 && Math.abs(get(e, f, 1) - b) < gap) return true; } return false; }; // somebody would drive through the camera
  const hidden = (t, e, eye, es, ed) => { const f = when(r, t), s = get(e, f, 0), d = get(e, f, 1); return cars.some(o => { if (o === e || !(o.L > 5.5)) return false; const a = get(o, f, 0), u = (a - es) / (s - es); return u > 0 && u < 1.02 && Math.abs(get(o, f, 1) - lerp(ed, d, u)) < 2.4; }); }; // a bus or lorry in the way
  const dark = (t, len, e) => [0, .5, 1].some(k => tunnel(S(e, t + len * k)) > 0), hold = (x, m) => clamp(x, -m, m);
  // Each way of filming answers with a shot, or nothing when this place does not suit it.
  const bank = path.lap ? ROAD + 3.4 : wall - .5; // where a cameraman can stand
  const stand = (t, e, T, up, slack = .5, after = 1, seen = [0, .35, .7]) => { // on the ground, the car due past in T seconds
    const s = S(e, t + T) + slack, k = at(path.k, s), first = Math.abs(k) > .0008 ? -Math.sign(k) : rnd() < .5 ? 1 : -1; if (s > path.length - 8) return null;
    for (const side of [first, -first]) { const d = side * bank, eye = spot(s, d, up); if (seen.every(f => sees(eye, s, S(e, t + T * f), D(e, t + T * f))) && ![.15, .4, .6, .8, .95].some(f => hidden(t + T * f, e, eye, s, d)) && !busy(t, T + after, null, () => s, () => d)) return { eye, s, d, side, len: T + after }; } return null;
  };
  const KIND = {
    tele(t, e) { for (const T of [3.6, 2.8, 2.1, 1.5]) { const a = stand(t, e, T, 1.5 + rnd() * 1.1); if (a) return { ...a, frame: 4 + rnd() * 1.3, hand: 1, lag: 22, long: 1 }; } },
    low(t, e) { for (const T of [1.9, 1.4]) { const a = stand(t, e, T, .34, 1, 1.2); if (a) return { ...a, fov: 40, hand: .7, lag: 9 }; } },
    crane(t, e) { const len = 4.6; if (dark(t, len, e)) return; const side = rnd() < .5 ? 1 : -1, r0 = 15 + rnd() * 3, up = 6.5 + rnd() * 3, w = .25 + rnd() * .5; return { len, fov: 36, side, at: (k, s, d) => { const a = side * (w + k / len * .5), rr = r0 - k * .5; return [s - Math.cos(a) * rr, hold(d * .5 + Math.sin(a) * rr, path.lap ? wall - 1 : 6.2), up - k * .35]; } }; },
    side(t, e) { const len = 4.4; for (const side of rnd() < .5 ? [1, -1] : [-1, 1]) { const off = 3.9 + rnd() * .5, s = k => S(e, k) + lerp(-2.4, 2.3, smooth(0, 1, (k - t) / len)), d = k => D(e, k) + side * off; if ([0, .25, .5, .75, 1].every(f => Math.abs(d(t + len * f)) < wall - .7) && !busy(t, len, e, s, d)) return { len, fov: 41, side, hand: .4, soft: .5, at: (k, s, d) => [s + lerp(-2.4, 2.3, smooth(0, 1, k / len)), d + side * off, .66] }; } },
    chase(t, e) { const len = 4; if (busy(t, len, e, k => S(e, k) - 5.2, k => D(e, k))) return; const side = rnd() < .5 ? 1 : -1; return { len, fov: 47, side, hand: .5, at: (k, s, d) => [s - 5.2 + k * .22, hold(d * .96 + side * .5, wall - .7), .58] }; },
    nose(t, e) { const len = 3.8; if (busy(t, len, e, k => S(e, k) + 6.8, k => D(e, k))) return; const side = rnd() < .5 ? 1 : -1; return { len, fov: 42, side, hand: .5, soft: .4, at: (k, s, d) => [s + 7 - k * .3, hold(d + side * (.6 + k * .35), wall - .7), .74] }; },
    wheel(t, e) { const len = 3.2, d0 = D(e, t), first = Math.abs(d0) > wall - 2.4 ? -Math.sign(d0) : rnd() < .5 ? 1 : -1, side = e.crash > 0 ? 0 : [first, -first].find(q => !busy(t, len, e, k => S(e, k), k => D(e, k) + q * 1.42, 1.5)); return side ? { len, fov: 60, side, mount: 1 } : null; }, // never inside the car alongside
    inside(t, e) { return e === me ? { len: 4.2, inside: 1 } : null; },
  };
  const ORDER = ['tele', 'side', 'low', 'crane', 'wheel', 'tele', 'nose', 'chase', 'tele', 'inside', 'low', 'side', 'crane', 'tele', 'chase', 'nose']; let turn = 0, shot = null, t0 = 0, who = me, held = 0, yaw = 0, pitch = 0, zoom = 40, fresh = true;
  function moment(t, m) { // a camera already waiting where it is going to happen
    const T = Math.max(.7, m.t - t + (m.kind === 'jump' ? m.len * .55 : m.kind === 'finish' ? .12 : .35)); for (const [up, slack] of m.kind === 'jump' ? [[.5, 3], [1.6, 6]] : m.kind === 'crash' ? [[1.3, 9], [2.2, 14]] : [[1.3, 4], [2.4, 8], [2.4, 1]]) { const f = (m.t - t) / T, a = stand(t, me, T, up, slack, 1.5, m.kind === 'jump' ? [f + (1 - f) * .25, f + (1 - f) * .7] : undefined); /* a car comes over a crest from nowhere */ if (a) return { ...a, from: m.kind === 'jump' ? m.t : 0, frame: 4.4, hand: .8, lag: 26, slow: [m.t - .15, m.t + m.len + .25, m.kind === 'slide' ? .55 : .34], kind: m.kind }; }
    return null;
  }
  function cut(t, kind) {
    const m = big.find(m => m.t > t + .3), wait = m ? m.t - t : 99; shot = null; t0 = t; fresh = true;
    if (kind === undefined && t < T0 + .4) { let T = 1; while (T < 5 && S(me, t + T) < S(me, t) + 13) T += .1; const a = stand(t, me, T, .42, 1, 1.1); if (a) { who = me; shot = { ...a, frame: 3.4, hand: .6, lag: 12, kind: 'grid' }; } } // away from the line
    if (!shot && kind === undefined && wait < 2.7 && (!held || who === me)) { who = me; shot = moment(t, m); if (!shot && wait < 1.4) big.splice(big.indexOf(m), 1); } // out of sight from here: one short shot, then try again from closer
    if (!shot && !held) { who = me; if (turn % 4 === 3) { const o = racers.filter(e => e !== me && Math.abs(S(e, t) - S(me, t)) < 60 && !(e.reel[Math.floor(when(r, t)) * N + N - 1] & 128)).sort((a, b) => Math.abs(S(a, t) - S(me, t)) - Math.abs(S(b, t) - S(me, t)))[0]; if (o) who = o; } }
    for (let i = 0; !shot && i < ORDER.length; i++) { const k = kind || ORDER[turn++ % ORDER.length], a = k && KIND[k](t, who); kind = undefined; if (a) shot = { kind: k, ...a }; }
    shot ||= { kind: 'crane', len: 3, fov: 40, side: 1, at: (k, s, d) => [s - 9, d * .6, 3.2] }; // behind and above always works
    if (!shot.slow && big.includes(m) && wait < shot.len + 2.4) shot.len = wait > 3.6 ? wait - 2.3 : Math.max(.9, wait - 1); shot.t0 = t;
  }
  return {
    end, big, get who() { return who; }, get kind() { return shot?.kind; }, get shot() { return shot; }, cut,
    follow(step) { held = 1; who = racers[(racers.indexOf(who) + step + racers.length) % racers.length]; },
    // Where the camera is, what it looks at and how: eye and to in the world, or local to the car when mounted.
    frame(t, dt) {
      if (!shot || t > t0 + shot.len || t < t0) cut(t); const k = t - t0, s = S(who, t), d = D(who, t), y = get(who, when(r, t), 2), c = { s, back: false, cut: fresh, slow: 1, blur: 0, inside: shot.inside, mount: shot.mount, roll: 0 };
      if (shot.slow) c.slow = lerp(1, shot.slow[2], smooth(shot.slow[0] - .3, shot.slow[0], t) * (1 - smooth(shot.slow[1] - .2, shot.slow[1] + .2, t)));
      if (shot.mount) { const sd = shot.side; c.eye = [sd * 1.42, .60 + noise(t * 6, 1) * .004, .30]; c.to = [sd * .70, .36, -2.5]; c.fov = shot.fov; }
      else if (!shot.inside) {
        let eye = shot.eye, es = shot.s; if (shot.at) { const [a, b, up] = shot.at(k, s, d); es = a; eye = spot(a, b, up); } const w = Math.max(t, shot.from || 0), to = shot.from > t ? spot(S(who, w), D(who, w), .56 + get(who, when(r, w), 2)) : spot(s, d, .56 + y), /* until it takes off, watch the crest */ h = shot.hand || 0, dx = to[0] - eye[0], dz = to[2] - eye[2], flat = Math.hypot(dx, dz), dist = Math.hypot(flat, to[1] - eye[1]);
        const wy = Math.atan2(dx, -dz), wp = Math.atan2(to[1] - eye[1], flat), go = fresh || !shot.lag ? 1 : 1 - Math.exp(-dt * shot.lag); let e = wy - yaw; e -= Math.round(e / 6.28319) * 6.28319; yaw += e * go; pitch += (wp - pitch) * go; // a pan has weight: up close the car outruns it for a moment
        const want = shot.frame ? clamp(114.6 * Math.atan(shot.frame / 2 / dist), 4.5, 46) : shot.fov; zoom = fresh ? want : zoom + (want - zoom) * (1 - Math.exp(-dt * 5)); const j = h * zoom / 40, a = yaw + noise(k, 1) * .011 * j, b = pitch + noise(k, 7) * .007 * j;
        c.eye = eye; c.to = [eye[0] + Math.sin(a) * Math.cos(b), eye[1] + Math.sin(b), eye[2] - Math.cos(a) * Math.cos(b)]; c.fov = zoom; c.s = es; c.focus = dist; c.blur = shot.long ? clamp(dist / 90, .15, 1) : shot.soft || 0; sample(path, es, 0, q); c.back = Math.cos(yaw - q.h) < 0; c.still = !shot.at;
      }
      fresh = false; return c;
    },
  };
}
