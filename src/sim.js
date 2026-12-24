// Pure simulation: road generation + driving physics. No rendering, so `node test.js` can drive it.
// Cars live in road space: s = metres along the road, d = metres right of the centre line.
// Handling model: front and rear axles each have a slip angle and a tyre curve that peaks at PEAK, then fades to ~80%.
// The driver steers a *front slip target*, not a wheel angle: full lock = peak grip at any speed, and with the
// wheel centred the fronts follow the direction of travel, so slides countersteer themselves.
export const PEAK = .085, AERO = 6e-5, FA = 1.25, RA = 1.3; // rad, downforce per (m/s)^2, axle distances
const tyre = a => Math.sin(1.4 * Math.atan(2.08 * a / PEAK));
const untyre = u => Math.tan(Math.asin(clamp(u, -.98, .98)) / 1.4) / 2.08;
export const STEP = 5, ROAD = 8.4, WALL = 9.9, LANE = [1.8, 5.3];
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// Critically damped follow, exact for any frame time: starts and stops gently, never overshoots. o is { x, v }.
export function ease(o, to, w, dt) { const e = Math.exp(-w * dt), q = (o.v + w * (o.x - to)) * dt; o.x = to + (o.x - to + q) * e; o.v = (o.v - w * q) * e; return o.x; }
export const pull = c => Math.abs(c.v) * .012 + clamp(c.along * .013, -.14, .1); // metres the chase camera sits further back: mostly speed, a little weight
export function rng(a) {
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export function noise(x, y = 0) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
export const fbm = (x, y, o = 4) => { let a = .5, r = 0; while (o--) { r += a * noise(x, y); x = x * 2.03 + 17; y = y * 2.03 + 31; a *= .5; } return r; };

export function buildPath(st) {
  if (st.points) return buildCircuit(st);
  const R = rng(st.seed), n = Math.ceil(st.length / STEP) + 1;
  const h = new Float64Array(n), k = new Float64Array(n), x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), bank = new Float64Array(n);
  let i = 1, cur = 0, straight = 200;
  const bend = (to, rad, after) => { for (let e = Math.min(n, i + Math.round(straight / STEP)); i < e; i++) h[i] = cur; const dh = to - cur, m = Math.max(4, Math.round(1.5 * Math.abs(dh) * rad / STEP)); for (let j = 1; j <= m && i < n; j++, i++) h[i] = cur + dh * smooth(0, 1, j / m); cur = to; straight = after; };
  if (st.plan) { for (const [deg, rad, after] of st.plan) bend(deg * Math.PI / 180, rad, after); while (i < n) h[i++] = cur; } // a road drawn by hand: [heading in degrees, 0 = north, tightest radius on the way there, straight after it]
  while (i < n) {
    for (let e = Math.min(n, i + Math.round(straight / STEP)); i < e; i++) h[i] = cur;
    // Heading stays within +-55 deg of north, so the road can never cross itself.
    const target = (cur > 0 ? -1 : 1) * R() * (R() < .3 ? -.5 : 1) * .95, dh = target - cur;
    const rad = lerp(st.R[0], st.R[1], R() ** 1.6), m = Math.max(4, Math.round(1.5 * Math.abs(dh) * rad / STEP));
    for (let j = 1; j <= m && i < n; j++, i++) h[i] = cur + dh * smooth(0, 1, j / m);
    cur = h[i - 1]; straight = lerp(st.straight[0], st.straight[1], R());
  }
  if (st.rev) h.reverse(); // the same bends met from the other end
  for (i = 0; i < n; i++) {
    const s = i * STEP, u = st.rev ? st.length - s : s;
    if (i) { const a = (h[i] + h[i - 1]) / 2; x[i] = x[i - 1] + Math.sin(a) * STEP; z[i] = z[i - 1] - Math.cos(a) * STEP; }
    k[i] = (h[Math.min(n - 1, i + 1)] - h[Math.max(0, i - 1)]) / (2 * STEP);
    if (st.rise) { let q = 1; while (q < st.rise.length - 1 && st.rise[q][0] < u) q++; const [s0, y0] = st.rise[q - 1], [s1, y1] = st.rise[q]; y[i] = lerp(y0, y1, smooth(s0, s1, u)) + st.hills[0] * (noise(u / 420, st.seed) - .5) * 2 + st.hills[1] * (noise(u / 130, st.seed + 9) - .5) * 2 * smooth(0, 300, u) * smooth(0, 300, st.length - u); } // heights by hand: [metres along, metres up]
    else y[i] = st.base + st.climb * Math.sin(Math.PI * s / st.length) ** 2 + st.hills[0] * (noise(u / 420, st.seed) - .5) * 2 + st.hills[1] * (noise(u / 130, st.seed + 9) - .5) * 2 * smooth(0, 300, s);
  }
  for (i = 0; i < n; i++) { let a = 0, c = 0; for (let j = -4; j <= 4; j++) if (k[i + j] !== undefined) { a += k[i + j]; c++; } bank[i] = clamp(a / c * 7, -.09, .09); }
  return { n, h, k, x, y, z, bank, length: (n - 1) * STEP, finish: (n - 1) * STEP - 350 };
}
// A closed track, laid down once per lap, so s simply keeps growing and every lap reads the same places. st.points: [x, z, corner radius, height] in metres, driven in order,
// joined by dead straight lines; the first lies on the start straight. p.lap = metres in one lap, p.line = where the start line is, p.wall = how far out the barrier stands,
// p.corners = [{ a, b, apex, dir }] in rows, p.tar[left, right] = how far out the tarmac reaches in each row (run-off included),
// p.race = the racing line, metres right of centre in each row of one lap.
export function buildCircuit(st) {
  const line = 160, S0 = st.points[0], S1 = st.points[1], back = 2 * line / Math.hypot(S1[0] - S0[0], S1[1] - S0[1]), P = st.rev ? [[lerp(S0[0], S1[0], back), lerp(S0[1], S1[1], back), 0, S0[3]] /* so the start line is the same paint both ways */, ...st.points.slice(1).reverse()] : st.points, m = P.length, raw = [[P[0][0], P[0][1]]], tall = [];
  for (let i = 0; i < m; i++) { // straight up to each corner, then its arc, about a metre at a time
    const [x, z, R = 0, y = 0] = P[i], a = P[(i + m - 1) % m], b = P[(i + 1) % m], la = Math.hypot(x - a[0], z - a[1]), lb = Math.hypot(b[0] - x, b[1] - z), u = [(x - a[0]) / la, (z - a[1]) / la], w = [(b[0] - x) / lb, (b[1] - z) / lb];
    const turn = Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1]), t = R * Math.tan(Math.abs(turn) / 2), sg = Math.sign(turn), p0 = [x - u[0] * t, z - u[1] * t], q = raw.at(-1), l = Math.hypot(p0[0] - q[0], p0[1] - q[1]);
    for (let j = 1; j <= l; j++) raw.push([lerp(q[0], p0[0], j / l), lerp(q[1], p0[1], j / l)]);
    const arc = Math.ceil(R * Math.abs(turn)); tall.push([raw.length + arc / 2, y]); for (let j = 1; j <= arc; j++) { const f = turn * j / arc, s = Math.sin(Math.abs(f)) * R, c = (1 - Math.cos(f)) * R * sg; raw.push([p0[0] + u[0] * s - u[1] * c, p0[1] + u[1] * s + u[0] * c]); }
    if (i === m - 1) { const q = raw.at(-1), e = raw[0], l = Math.hypot(e[0] - q[0], e[1] - q[1]); for (let j = 1; j < l; j++) raw.push([lerp(q[0], e[0], j / l), lerp(q[1], e[1], j / l)]); }
  }
  const M = raw.length, wr = i => (i % M + M) % M, soft = (A, r) => { let v = 0; for (let j = -r; j <= r; j++) v += A[wr(j)]; return A.map((_, i) => { const q = v / (2 * r + 1); v += A[wr(i + r + 1)] - A[wr(i - r)]; return q; }); }; // a car cannot jerk its wheel: bends tighten and open gradually
  const [rx, rz] = [0, 1].map(k => soft(soft(raw.map(q => q[k]), 9), 9)), ry = soft(soft(raw.map((_, i) => { let k = 0; while (k < m && tall[k][0] <= i) k++; const a = tall[(k + m - 1) % m], b = tall[k % m], a0 = a[0] - (k ? 0 : M), b0 = b[0] + (k < m ? 0 : M); return lerp(a[1], b[1], smooth(a0, b0, i)); }), 40), 40);
  const run = [0]; for (let i = 1; i <= M; i++) run.push(run[i - 1] + Math.hypot(rx[i % M] - rx[i - 1], rz[i % M] - rz[i - 1]));
  const N = Math.round(run[M] / STEP), sc = N * STEP / run[M], X = [], Z = [], Y = []; for (let i = 0, j = 0; i < N; i++) { const s = i * STEP / sc; while (run[j + 1] < s) j++; const f = (s - run[j]) / (run[j + 1] - run[j]), b = (j + 1) % M; X.push(lerp(rx[j], rx[b], f) * sc); Z.push(lerp(rz[j], rz[b], f) * sc); Y.push(st.base + lerp(ry[j], ry[b], f)); }
  const H = [], w = i => (i % N + N) % N; let turn = 0; for (let i = 0; i <= N; i++) { let a = Math.atan2(X[w(i + 1)] - X[w(i - 1)], -(Z[w(i + 1)] - Z[w(i - 1)])); if (i) { a += turn; while (a - H[i - 1] > Math.PI) { a -= 2 * Math.PI; turn -= 2 * Math.PI; } while (a - H[i - 1] < -Math.PI) { a += 2 * Math.PI; turn += 2 * Math.PI; } } H.push(a); }
  const K0 = X.map((_, i) => { let a = 0; for (let j = -2; j <= 2; j++) { const q = w(i + j); a += (H[q + 1] - H[q]) / STEP; } return a / 5; }), laps = st.laps || 3, n = N * laps + Math.ceil(700 / STEP), spin = H[N] - H[0], g = () => new Float64Array(n), h = g(), k = g(), x = g(), y = g(), z = g(), bank = g();
  for (let i = 0; i < n; i++) { const q = i % N; x[i] = X[q]; z[i] = Z[q]; h[i] = H[q] + spin * (i / N | 0); k[i] = K0[q]; y[i] = Y[q]; }
  for (let i = 0; i < n; i++) { let a = 0; for (let j = -4; j <= 4; j++) a += K0[w(i + j)]; bank[i] = clamp(a / 9 * (st.camber ?? 8), -.09, .09); }
  const corners = []; for (let i = 0; i < N; i++) if (Math.abs(K0[i]) > .0028) { const a = i, dir = Math.sign(K0[i]); let apex = i; while (i < N && K0[i] * dir > .0028) { if (Math.abs(K0[i]) > Math.abs(K0[apex])) apex = i; i++; } corners.push({ a, b: i - 1, apex: (apex + (a + i - 1) / 2) / 2 | 0, dir }); }
  const tar = [-1, 1].map(sd => { const o = new Float32Array(N).fill(ROAD + 1.4), put = (i, v) => o[w(i)] = Math.max(o[w(i)], v); for (const c of corners) if (c.dir !== sd) { const e = c.b + 16, tight = Math.abs(K0[c.apex]) > .0125, from = c.a - (tight ? 24 : 8); for (let i = from; i <= e; i++) put(i, ROAD + 1.4 + (tight ? 9 : 2) * smooth(from, from + 8, i) * smooth(e, c.b + 4, i)); } for (let i = -47; i <= 47; i++) put(i + line / STEP, 19.6); return o; });
  const race = new Float32Array(N), nx = i => Math.cos(H[i]), nz = i => Math.sin(H[i]), at2 = i => { i = w(i); return [X[i] + nx(i) * race[i], Z[i] + nz(i) * race[i]]; }; // the quickest way round: the offset that bends least, found coarse to fine
  for (const g of [24, 12, 6, 3, 1]) for (let t = 0; t < 60; t++) for (let i = 0; i < N; i++) { const [a, b, c, d] = [i - 2 * g, i - g, i + g, i + 2 * g].map(at2), q = [0, 1].map(j => (4 * (b[j] + c[j]) - a[j] - d[j]) / 6); race[i] = clamp(race[i] + .7 * ((q[0] - X[i]) * nx(i) + (q[1] - Z[i]) * nz(i) - race[i]), -6.2, 6.2); }

  return { n, h, k, x, y, z, bank, length: (n - 1) * STEP, finish: line + laps * N * STEP, lap: N * STEP, laps, line, wall: st.wall || WALL, corners, tar, race };
}
export function at(arr, s) { const f = clamp(s / STEP, 0, arr.length - 1.001), i = f | 0; return lerp(arr[i], arr[i + 1], f - i); }
// Catmull-Rom height: linear rows would make the car hop at every seam.
export function height(p, s, d) {
  const f = clamp(s / STEP, 1, p.n - 3), i = f | 0, t = f - i, y = p.y, a = y[i - 1], b = y[i], c = y[i + 1], e = y[i + 2];
  return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a))) - d * at(p.bank, s);
}
// The road surface exactly as world.js and circuit.js draw it: flat triangles between rows, split along the same diagonal.
const COLS = [-ROAD, -4, 0, 4, ROAD];
export function drawn(p, s, d) {
  if (Math.abs(d) >= ROAD) return VERGE(p, s, d) + at(p.y, s) - height(p, s, 0);
  const f = clamp(s / STEP, 0, p.n - 1.001), i = f | 0, v = f - i, j = d < -4 ? 0 : d < 0 ? 1 : d < 4 ? 2 : 3, a = COLS[j], b = COLS[j + 1], u = (d - a) / (b - a), z = (r, x) => p.y[r] - x * p.bank[r], A = z(i, b), B = z(i + 1, a);
  return u + v <= 1 ? z(i, a) * (1 - u - v) + A * u + B * v : z(i + 1, b) * (u + v - 1) + A * (1 - v) + B * (1 - u);
}
// How a car stands on the road as drawn: a plane under its four wheels, whichever way it points. zF, zR: axles behind the centre (front is negative), tw: half track.
const VERGE = (p, s, d) => height(p, s, d) - clamp((Math.abs(d) - ROAD) / 2, 0, 1) * .12;
export function stand(p, s, d, yaw, zF, zR, tw, o) {
  const c = Math.cos(yaw), n = Math.sin(yaw), q = 1 / (1 - d * at(p.k, s)), g = o.g, w = o.w; let i = 0;
  for (const z of [zF, zR]) for (const x of [-tw, tw]) { const a = s - (z * c + x * n) * q, e = d - z * n + x * c; g[i] = VERGE(p, a, e); if (w) w[i] = drawn(p, a, e); i++; } // g: the smooth road the body rides on, w: the surface the tyres are seen to touch
  const f = (g[0] + g[1]) / 2, b = (g[2] + g[3]) / 2; o.y = f + (b - f) * -zF / (zR - zF); o.pitch = Math.atan((f - b) / (zR - zF)); o.roll = Math.atan((g[1] + g[3] - g[0] - g[2]) / (4 * tw)); return o;
}
export function sample(p, s, d, o = {}) {
  const h = at(p.h, s); o.h = h; o.k = at(p.k, s); o.bank = at(p.bank, s);
  o.x = at(p.x, s) + Math.cos(h) * d; o.z = at(p.z, s) + Math.sin(h) * d; o.y = height(p, s, d);
  o.slope = (height(p, s + 1.5, 0) - height(p, s - 1.5, 0)) / 3; return o;
}
export function curveSpeed(p, s, v, grip, aero = AERO) {
  let best = 200;
  for (let q = 0, end = 30 + v * v / 15; q < end; q += STEP) { const k = Math.abs(at(p.k, s + q)); const q2 = k - grip * aero; if (q2 > 1e-5) best = Math.min(best, Math.sqrt(grip / q2 + 2 * 9 * q)); }
  return best;
}

export const IDLE = .13;
export function newCar(spec, s, d) {
  return { spec, s, d, v: 0, psi: 0, phi: 0, steer: 0, delta: 0, skid: 0, yaw: 0, gear: 1, rpm: IDLE, shift: 0, y: null, vy: 0, air: false, alat: 0, along: 0, slip: 0, crash: 0, spin: 0, auto: true, L: spec.L || 4.5, W: 1.9, ev: [], thr: 0, brk: 0, bp: 0, wt: 0, abs: 0, use: 0, drift: 0 };
}
export function crash(c, power, why) { if (c.crash > 0 || c.safe > 0) return; c.why = why; c.crash = 2.6; c.spin = (c.d > 0 ? 1 : -1) * (5 + power * .1); c.vy = 4 + power * .06; c.air = true; c.ev.push(['crash', power]); }
const foot = (x, to, dt) => x + clamp(to - x, -16 * dt, 9 * dt); // pedals have travel: a key is all or nothing, a foot takes a tenth of a second, so the weight moves instead of jumping
export function stepCar(c, inp, p, dt) {
  if (!(dt > 0)) return; // duplicate frame timestamps happen; acceleration divides by dt
  const sp = c.spec, k = at(p.k, c.s), g = sp.gears, off = Math.abs(c.d) > ROAD - .4, trap = p.wall > WALL ? smooth(ROAD + 1, ROAD + 4, Math.abs(c.d)) : 0; // a circuit's run-off: gravel that drags and slides
  const v0 = c.v;
  let thr = foot(c.thr, clamp(inp.thr, 0, 1), dt), brk = c.bp = foot(c.bp, clamp(inp.brk, 0, 1), dt); const hb = !!inp.hand;
  const wrecked = c.crash > 0;
  if (wrecked) {
    thr = 0; brk = 0; c.crash = Math.max(0, c.crash - dt); c.v *= Math.exp(-dt * (c.air ? .35 : 1.5)); c.phi *= Math.exp(-dt * 2);
    if (c.crash <= 0) { c.v = clamp(c.v, 0, 12); c.safe = 2.5; c.psi = c.phi = c.yaw = 0; c.d = clamp(c.d, -6, 6); c.gear = 1; c.ev.push(['reset']); }
  }
  // drivetrain
  const av = Math.abs(c.v);
  c.shift = Math.max(0, c.shift - dt); c.safe = Math.max(0, (c.safe || 0) - dt);
  if (c.auto && !c.shift && c.v > 0) {
    if (c.rpm > .965 && c.gear < g.length) { c.gear++; c.shift = .16; }
    else if (c.gear > 1 && av / g[c.gear - 2] < (thr > .8 ? .8 : .55)) { c.gear--; c.shift = .1; }
  }
  const want = Math.max(IDLE + (c.gear === 1 && c.v > -1 ? thr * .42 : 0) /* the clutch slips until the road catches up: no bogging off the line */, av / g[c.gear - 1]);
  c.rpm += (Math.min(want, 1.03) - c.rpm) * Math.min(1, dt * 14);
  const tq = av / g[c.gear - 1] > 1 ? 0 : 1 - ((c.rpm - .7) / .85) ** 2;
  const topA = sp.accel * g[0] / g[g.length - 1] * .88, cd = topA / sp.vmax ** 2;
  const G = sp.grip * (1 + av * av * (sp.aero || AERO)) * (off ? .92 - .3 * trap : 1), side = Math.min(1, Math.abs(c.alat) / G); // all the tyres can do, and how much of it the corner is already using
  let a = 0, drive = 0, stop = 0;
  const reverse = c.v < .5 && brk > 0 && !thr;
  if (!c.air) {
    if (!c.shift) a = Math.min(thr * sp.accel * tq * g[0] / g[c.gear - 1] * (c.boost || 1), 13.5 * (sp.wet ?? 1)); // what the tyres can put down
    drive = a / G; stop = reverse ? 0 : brk * sp.brake / G;
    if (reverse) a -= c.v > -8 ? 5 * brk : 0; else a -= Math.sign(c.v) * brk * sp.brake * Math.sqrt(1 - (.6 * side) ** 2); // a tyre that is cornering has less left for stopping
    if (hb) a -= Math.sign(c.v) * 4;
    a -= Math.sign(c.v) * (.25 + (thr ? 0 : 1.8 * c.rpm) + (off ? .5 + av * (.03 + .13 * trap) : 0));
    a -= 9.81 * (height(p, c.s + 1, c.d) - height(p, c.s - 1, c.d)) / 2 * .6;
  }
  a -= cd * c.v * av;
  const nv = c.v + a * dt;
  c.v = !thr && !reverse && Math.sign(nv) !== Math.sign(c.v) ? 0 : nv;
  c.use = c.air ? 0 : side; c.abs = c.air ? 0 : smooth(.8, 1.05, Math.hypot(stop, stop && side)); // how hard the anti-lock is working: heard, felt and seen, never steered by
  if (!wrecked) {
    const v = Math.abs(c.v), fwd = c.v < 0 ? -1 : 1, beta = c.psi - c.phi;
    const vx = Math.max(v * Math.cos(beta), 1), vy = -v * Math.sin(beta), front = Math.atan((vy + FA * c.yaw) / vx), rear = Math.atan((vy - RA * c.yaw) / vx);
    const slide = clamp(Math.abs(beta) * 2, 0, 1), counter = c.steer * beta < 0 ? 1 + slide : 1; // wider range when catching a slide
    const lock = clamp(front + c.steer * PEAK * counter + c.steer * clamp(1 - v / 14, 0, 1) * .5, -.62, .62);
    c.delta += (lock - c.delta) * Math.min(1, dt * 30);
    if (c.air) { c.alat = 0; c.skid = 0; c.psi += c.yaw * dt; }
    else {
      const af = c.delta - front, ar = -rear, rwd = sp.rear ?? 1; c.wt += (clamp(c.along, -18, 12) - c.wt) * Math.min(1, dt * 9); const load = c.wt * TUNE.load * (sp.shift || 1); // the weight goes to the nose under braking, to the tail under power, and takes a moment to get there
      // Each axle has one budget for turning, driving and stopping, and its share of the weight sets the size of it.
      const Ff = G * (1 - load) * Math.sqrt(1 - (.62 * Math.min(1, stop)) ** 2 - (Math.min(.75, drive) * (1 - rwd)) ** 2) * tyre(af) / 2, Fr = G * ((sp.tail || 1.09) + load) * (hb ? .6 : Math.sqrt(1 - (.45 * Math.min(1, stop)) ** 2 - (Math.min(.75, drive) * rwd) ** 2)) * tyre(ar) / 2, ay = Ff * Math.cos(c.delta) + Fr;
      let yawA = (FA * Ff - RA * Fr) / 1.35;
// Stability control: a spring on slide angle plus a damper on yaw. Spring alone snaps back into the opposite spin.
      const own = sp.slide || 1, free = hb ? .38 : (inp.help ? .1 : .2) * own, over = Math.max(0, Math.abs(beta) - free), sliding = smooth(.05, .25, Math.abs(beta));
      yawA -= Math.sign(beta) * over * (hb ? 45 : inp.help ? 20 : 9) + (c.yaw - ay / Math.max(v, 8)) * (sliding * (hb ? 4 : 13) + (hb ? 0 : (1 - sliding) * TUNE.damp * (1 - TUNE.loose * Math.abs(c.steer)) * smooth(15, 50, v))); // and at speed always a little: no fishtail when the wheel is let go
      // A held drift: the handbrake starts it, throttle and steering into it (or just the bend itself) keep it, letting go on a straight settles it, dabs of opposite lock trim it and holding that, or lifting off, ends it.
      if (hb && v > 13 && c.steer * beta > .02) c.drift = Math.sign(beta) * Math.max(Math.abs(c.drift), clamp(Math.abs(beta) * 6, .6, 1));
      else if (c.drift && !hb) { const sd = Math.sign(c.drift), q = c.steer * sd, m = Math.min(1, Math.abs(c.drift) + dt * (off || v < 11 ? -5 : thr < .3 ? -1.8 : q > .15 ? 4 : q < -.3 ? -2.6 : k * sd * v * v > G * .16 ? .75 - Math.abs(c.drift) : -1.7)); c.drift = m > 0 ? sd * m : 0; }
      if (c.drift) yawA = (c.drift * own * (.22 + .2 * thr + .14 * Math.max(0, c.steer * Math.sign(c.drift))) - beta) * 40 - (c.yaw - ay / v) * 11; // the pedal sets the angle: more throttle, more slide
      const roll = smooth(4, 11, v), kin = c.v * Math.tan(c.delta) / (FA + RA); // tyres stop making sense near standstill: roll without slip
      c.yaw = lerp(kin, c.yaw + yawA * dt, roll); c.psi += c.yaw * dt;
      if (v > 1) c.phi += (ay * Math.cos(beta)) / v * dt * roll;
      c.phi = lerp(c.psi, c.phi, smooth(3, 9, v)); c.v -= fwd * (Math.abs(Ff * Math.sin(c.delta)) * .5 + TUNE.plough * smooth(.75, 1, Math.abs(c.steer)) * smooth(.8, 1, side) /* asking for more than the front tyres have only scrubs speed off */ + Math.max(0, ay * Math.sin(beta)) * (c.drift ? sp.scrub || .42 : .55)) * dt * roll;
      c.alat = lerp(c.v * c.yaw, ay, roll); c.skid = roll * Math.max(0, Math.max(Math.abs(af), Math.abs(ar)) / PEAK - 1.12);
    }
    c.psi = c.phi + clamp(c.psi - c.phi, -.95, .95); c.slip = c.psi - c.phi;
  } else { c.skid = 0; c.yaw = 0; c.drift = 0; }
  // integrate in the curved road frame
  const ds = c.v * Math.cos(c.phi) / (1 - c.d * k) * dt;
  c.s = clamp(c.s + ds, 10, p.length - 20); c.d += c.v * Math.sin(c.phi) * dt;
  c.phi -= k * ds; c.psi -= k * ds;
  c.phi = clamp(c.phi, -1.35, 1.35); c.psi = clamp(c.psi, -1.6, 1.6);
  const lim = (p.wall || WALL) - .95; c.scrape = false;
  { const sd = Math.sign(c.d), away = -c.steer * sd; if (!wrecked && away > 0 && c.v > 5 && Math.abs(c.d) > lim - .15 && c.phi * sd > -away * .12 && !(p.wall > WALL && c.phi * sd > .1)) { const hit = p.wall > WALL ? 0 : c.v * Math.sin(c.phi) * sd; if (hit > 0) { c.scrape = true; if (hit > 2.5) c.ev.push(['wall', hit]); } c.v *= 1 - TUNE.rail * (c.phi * sd + away * .12) - (hit > 0 ? cost(hit) : 0); /* turned by the wall, slowed by the wall */ c.phi = -sd * away * .12; swing(c, sd, dt); c.drift = 0; } } // the rail pushes back even when a crest has the tyres off the ground
  if (Math.abs(c.d) > lim) {
    const sd = Math.sign(c.d), hit = c.v * Math.sin(c.phi) * sd; c.d = sd * lim;
    if (hit > 0) {
      c.scrape = true; c.drift = 0; if (hit > 2.5) c.ev.push(['wall', hit]);
      if (hit > (p.wall > WALL ? 20 : 45)) crash(c, hit, 'Hit the rail head-on'); // short of that a rail costs speed and paint, never the race: missing one bend tops out near 26. A circuit is less forgiving: missing the hairpin altogether is a wreck
      // Glance off: point along the rail, keep any rotation already heading away from it, and let steering away peel the nose off at once.
      const away = Math.max(0, -c.steer * sd); c.phi = -sd * Math.max(Math.min(.12, Math.abs(c.phi) * .25), away * .08);
      swing(c, sd, dt); if (c.yaw * sd > 0) c.yaw = 0;
      c.v *= 1 - cost(hit);
    }
    c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 5 * dt);
  }
  // vertical
  const gy = height(p, c.s, c.d); if (c.y === null) c.y = gy;
  c.vy -= 12 * dt; const ny = c.y + c.vy * dt;
  if (ny <= gy + .001) {
    const gv = clamp((gy - (c.gy ?? gy)) / dt, -30, 30), land = gv - c.vy;
    if (c.air && land > 1.5) c.ev.push(['land', land]);
    c.air = false; c.y = gy; c.vy = wrecked && land > 2 ? gv + land * .35 : gv;
  } else { c.y = ny; c.air = ny - gy > .06; }
  c.gy = gy; c.thr = thr; c.brk = reverse ? 0 : brk; c.hand = hb; c.along = (c.v - v0) / dt; c.off = off;
}
// Keyboard filter: keys ramp in more gently at speed, but always release and reverse quickly.
export const TUNE = { slow: 6.5, fast: 4.5, back: 11, centre: 1.4, follow: .35, fade: 1, damp: 50, loose: .35, load: .014, nudge: .3, rail: .45, plough: 1 }; // follow: share of a bend steered for you, fade: how much of that is gone at the limit of grip
const cost = hit => Math.min(.55, hit * .025); // share of its speed a car leaves on the rail: enough that using the rail instead of the brakes never pays
function swing(c, sd, dt) { const over = (c.psi - c.phi) * sd; if (over > 0) c.psi -= sd * Math.min(over, 4 * dt); } // the rail swings the nose round quickly, not in a single frame
export const free = (spec, k, v) => TUNE.follow * (1 - TUNE.fade * smooth(.7, 1.05, Math.abs(k) * v * v / (spec.grip * (1 + v * v * (spec.aero || AERO))))); // the help is generous in a sweeper and thin in a corner that asks for everything: there the driver has to brake
export function steerTo(c, x, dt) { const rate = Math.abs(x) < Math.abs(c.steer) || x * c.steer < 0 ? TUNE.back : lerp(TUNE.slow, TUNE.fast, smooth(20, 70, Math.abs(c.v))); c.steer += clamp(x - c.steer, -rate * dt, rate * dt); }

// One driver for the rivals, the finish-line autopilot and the tests. A rival passes on: { k: curvature of its own line here, phi: heading of that line, pow: throttle cap };
// vmax is then its speed for this very metre, and it gets the same steering help as the player.
export function autopilot(c, p, dt, targetD, vmax = 200, skill = 1, on) {
  const v = Math.max(c.v, 3), look = c.s + v * .22, grip = c.spec.grip, aero = c.spec.aero || AERO, kr = at(p.k, look);
  const kk = on ? on.k - kr * (on.help ? free(c.spec, kr, v) : 0) : kr, ag = grip * (1 + v * v * aero);
  const aim = clamp((targetD - c.d) * clamp(2.2 / v, .02, .12), -.2, .2) + (on ? on.phi : 0), rate = kk * v + (aim - c.phi) * 2.4;
  c.steer = clamp(untyre(rate * v / ag) + (rate - c.yaw) * 1.1, -1, 1);
  if (on && v < 9) c.steer = lerp(clamp((clamp((targetD - c.d) * .3, -.7, .7) - c.phi) * 3 * (c.v < 0 ? -1 : 1), -1, 1), c.steer, smooth(4, 9, v)); // walking pace: turn the wheel and go round
  const vt = on ? vmax : Math.min(vmax, curveSpeed(p, c.s, v, grip * .82 * skill, aero)), e = vt - c.v, inp = { thr: on ? vt < .5 ? 0 : clamp(e * .5 + .6, 0, on.pow) : e > 0 ? clamp(e * .5, .1, 1) : 0, brk: e < -1 ? clamp(-e * (on ? .3 : .15), 0, 1) : 0, hand: c.slide };
  stepCar(c, on?.help ? assist(c, inp, p, dt) : inp, p, dt);
}
// Steering help for keyboard players: follows part of the curve, settles on straights, nudges off the walls. Pedals are never touched unless autoBrake is on.
export const tooFast = (c, p) => c.v - curveSpeed(p, c.s, c.v, c.spec.grip * .82, c.spec.aero);
export function brakeHelp(c, inp, p) {
  if (c.v < 12 || c.crash > 0 || inp.hand) return inp;
  const over = tooFast(c, p);
  if (over > 0) { inp.thr *= clamp(1 - over * .3, 0, 1); inp.brk = Math.max(inp.brk, clamp((over - 1) * .14, 0, .9)); }
  return inp;
}
export function assist(c, inp, p, dt, autoBrake) {
  if (autoBrake) brakeHelp(c, inp, p);
  if (c.v < 12 || c.crash > 0 || inp.hand) return inp;
  const e = c.air ? 0 : clamp(TUNE.centre * dt, 0, 1); if (Math.abs(c.steer) < .15) { c.phi -= c.phi * e; c.psi -= c.psi * e; }
  const edge = Math.abs(c.d) - 6, out = c.phi * Math.sign(c.d); if (edge > 0 && out > 0 && !c.air) { const f = Math.sign(c.d) * Math.min(out, Math.min(edge * 1.1, TUNE.nudge * c.spec.grip / c.v) * dt) /* a hand on the wheel, not a rail: unlimited, it took hairpins flat out */; c.phi -= f; c.psi -= f; }
  if (!c.air) { inp.help = true; const k = at(p.k, c.s), f = free(c.spec, k, c.v) * k * c.v * dt; c.phi += f; c.psi += f; }
  return inp;
}
// Racing line: wide on the way in, across the apex, wide on the way out.
export const line = (p, s) => clamp(at(p.k, s + 15) * 1100 - (at(p.k, s + 110) + at(p.k, s - 70)) * 450, -3.4, 3.4);
// Speed at which a car with this gap in front can still slow to the leader's speed without drama.
export const follow = (gap, lead, brake = 5.5) => gap < 3 ? lead * .8 : Math.sqrt(lead * lead + 2 * brake * (gap - 3));
export const vs = o => o.dir ? o.v * o.dir : o.v * Math.cos(o.phi || 0);
function addV(o, x) { o.v = o.dir ? Math.max(0, (vs(o) + x) * o.dir) : o.v + x; }
export function collide(a, b) {
  const ds = b.s - a.s, dd = b.d - a.d, lon = (a.L + b.L) / 2 - Math.abs(ds), lat = (a.W + b.W) / 2 - Math.abs(dd);
  if (lon <= 0 || lat <= 0 || Math.abs((a.y ?? b.y) - (b.y ?? a.y)) > 1.4) return 0;
  const sd = dd >= 0 ? 1 : -1, sl = ds >= 0 ? 1 : -1, rel = (vs(a) - vs(b)) * sl, ma = a.mass || 1, mb = b.mass || 1, fa = mb / (ma + mb), fb = 1 - fa;
  if (lat < .75 && lat < lon) { // side swipe
    a.d -= sd * lat * fa; b.d += sd * lat * fb;
    const push = Math.max(0, (a.v * Math.sin(a.phi || 0) - (b.dir ? 0 : b.v * Math.sin(b.phi || 0))) * sd);
    if (!a.dir) a.phi -= sd * (.02 + push / Math.max(a.v, 10) * fa * 1.2); if (!b.dir) b.phi += sd * (.02 + push / Math.max(b.v, 10) * fb * 1.2);
    if (rel > 30) { addV(a, -sl * rel * .12); return rel * .4; }
    return 1 + push;
  }
  a.s -= sl * lon * fa; b.s += sl * lon * fb;
  if (rel <= 0) return .5;
  addV(a, -sl * rel * 1.15 * fa); addV(b, sl * rel * 1.15 * fb);
  // Only whoever drove into the other can be wrecked, or both when they meet head-on: a car struck from behind is shoved along, never flipped by something its driver could not see.
  const front = sl > 0 ? b : a, headOn = vs(front) < -3; if (rel > 30 && lat > .9) for (const o of [a, b]) if (o.dir) { o.wreck = 8; o.spin = (Math.random() - .5) * 8; } else if (headOn || o !== front) { const x = o === a ? b : a; crash(o, rel, headOn ? 'Head-on collision' : 'Ran into ' + (x.name || 'traffic')); }
  return rel;
}

const G = (...a) => a;
// How each one behaves: tail = rear grip compared with the front, rear = share of the drive that goes there, shift = how much its weight moves, slide = how far it likes to hang out, scrub = speed a slide costs.
export const CARS = [
  { id: 'halcyon', name: 'HALCYON V10', tag: 'Mid-engine wedge. Fastest flat out.', accel: 9.4, vmax: 93, grip: 15.8, brake: 15.8, tail: 1.07, shift: 1.2, gears: G(23, 36, 50, 65, 80, 97), color: 0xd81e12, hp: 590, voice: 5 },
  { id: 'solenne', name: 'SOLENNE GT', tag: 'Front-engine grand tourer. Huge torque, wide slides.', accel: 10.4, vmax: 88, grip: 15, brake: 15, tail: 1.04, slide: 1.2, scrub: .36, gears: G(24, 38, 53, 69, 93), color: 0x0f3f8f, hp: 540, voice: 4 },
  { id: 'ibex', name: 'IBEX SIX', tag: 'Short, light and planted. Owns the mountains.', accel: 9.0, vmax: 84, grip: 17.2, brake: 17.2, tail: 1.13, shift: .8, slide: .9, gears: G(20, 32, 45, 58, 72, 88), color: 0xf2b705, hp: 410, voice: 3 },
  { id: 'corvid', name: 'CORVID R', tag: 'Boxy little rally coupe. Slowest here, and the easiest to love.', accel: 8.4, vmax: 78, grip: 16.2, brake: 16.2, tail: 1.09, rear: .5, slide: 1.05, scrub: .34, gears: G(19, 30, 42, 54, 67, 82), color: 0xe4e6e8, hp: 300, voice: 2 },
  { id: 'aurelian', name: 'AURELIAN LM', tag: 'Long-tail hypercar. Everything, all at once.', accel: 11.2, vmax: 98, grip: 16.6, brake: 17.4, tail: 1.12, aero: 9.5e-5, slide: .85, gears: G(26, 40, 55, 71, 87, 103), color: 0x0c5b3c, hp: 820, voice: 6 },
];
export const STAGES = [
  { id: 'coast', name: 'SALTWIND COAST', tag: 'Cliffside highway at golden hour', seed: 41, length: 8600, R: [165, 460], straight: [50, 280], base: 42, climb: 26, hills: [13, 4.5] },
  { id: 'pass', name: 'KESTREL PASS', tag: 'Alpine switchbacks, tunnels and snow', seed: 77, length: 7600, R: [105, 320], straight: [30, 190], base: 60, climb: 170, hills: [12, 5] },
  { id: 'city', name: 'NEON BASIN', tag: 'Rain-slick expressway after midnight', seed: 230, length: 8800, R: [230, 640], straight: [80, 380], base: 20, climb: 0, hills: [8, 4] },
  { id: 'mesa', name: 'REDSTONE MESA', view: .85, tag: 'Desert straights between red rock walls', seed: 118, length: 9400, R: [240, 700], straight: [140, 520], base: 60, climb: 40, hills: [11, 5] },
  { id: 'coast', name: 'LANTERN POINT', tag: 'The tight old cliff road past the lighthouse', seed: 612, length: 7000, R: [120, 330], straight: [30, 200], base: 38, climb: 34, hills: [12, 5] },
  { id: 'pass', name: 'GLASSWATER DESCENT', tag: 'Fast valley sweepers under the glacier', seed: 905, length: 8400, R: [190, 520], straight: [60, 320], base: 60, climb: 120, hills: [13, 5], snowline: 260 },
  { id: 'city', name: 'HARBOR LOOP', tag: 'Tight ramps and dockside lights', seed: 377, length: 7200, R: [150, 420], straight: [50, 260], base: 20, climb: 0, hills: [9, 5] },
  { id: 'mesa', name: 'SUNFALL CANYON', view: .358, tag: 'Blind crests through a narrow gorge', seed: 541, length: 7400, R: [140, 380], straight: [40, 240], base: 60, climb: 70, hills: [15, 6] },
  // The next four are drawn by hand. id = the family (sound, dirt, weather rules), look = the place. plan, rise: see buildPath.
  { /* the crest at 2130 m throws a car into the air for 1 to 1.5 s, both ways: event 5.3 asks for it */ id: 'pass', look: 'timber', name: 'TIMBERLINE', tag: 'Fast logging road under giant firs', seed: 1203, length: 8200, base: 60, climb: 0, hills: [5, 3],
    plan: [[34, 460, 40], [-26, 380, 60], [6, 260, 10], [-22, 150, 0], [14, 140, 0], [-20, 140, 0], [8, 170, 300], [46, 320, 40], [-42, 400, 140], [-4, 240, 300], [-32, 200, 0], [22, 135, 20], [-14, 150, 0], [20, 150, 120], [-46, 440, 60], [18, 220, 30], [-6, 170, 0], [26, 150, 260], [-40, 190, 40], [20, 330, 420]],
    rise: [[0, 62], [900, 92], [1700, 82], [2020, 100], [2130, 97], [2200, 88], [2500, 112], [3350, 98], [4300, 128], [5300, 98], [6200, 120], [7100, 92], [8200, 98]] },
  { id: 'mesa', look: 'salt', name: 'WHITE BASIN', tag: 'Flat out across the salt', seed: 88, length: 11000, base: 40, climb: 0, hills: [1.2, .5],
    plan: [[14, 1000, 520], [-10, 800, 320], [28, 650, 240], [-48, 250, 700], [-20, 700, 240], [8, 380, 60], [-20, 230, 20], [10, 220, 680], [32, 600, 200], [-24, 700, 560], [50, 235, 460], [24, 600, 700]],
    rise: [[0, 40], [2600, 40], [3000, 44.5], [3400, 40], [7000, 40], [7400, 46], [7800, 40], [11000, 40]] },
  { id: 'city', look: 'via', name: 'VIADUCT NINE', tag: 'Stacked expressway above the old town', seed: 1471, length: 8000, base: 30, climb: 0, hills: [1.5, 1],
    plan: [[-28, 300, 90], [32, 260, 40], [-10, 180, 220], [44, 150, 60], [-40, 145, 120], [-12, 240, 60], [-36, 160, 0], [10, 130, 0], [-24, 150, 440], [-6, 500, 460], [46, 190, 80], [-20, 200, 40], [28, 130, 0], [-14, 140, 0], [16, 160, 280], [-46, 340, 60], [20, 130, 140], [-30, 260, 40], [14, 150, 220], [-18, 200, 30], [30, 170, 60], [6, 220, 560]],
    rise: [[0, 34], [700, 46], [1250, 31], [1850, 52], [2450, 37], [3100, 58], [3900, 60], [4500, 35], [5100, 50], [5700, 40], [6300, 57], [7000, 36], [8000, 42]] },
  { id: 'coast', look: 'corniche', name: 'THE CORNICHE', tag: 'Terraced bends high over the bay', seed: 2077, length: 7800, base: 60, climb: 0, hills: [3, 2],
    plan: [[-30, 220, 70], [36, 150, 40], [-20, 120, 60], [44, 170, 150], [-52, 108, 90], [-14, 160, 0], [-40, 140, 60], [26, 260, 200], [-8, 120, 20], [40, 115, 60], [-30, 180, 120], [52, 105, 110], [10, 170, 30], [36, 120, 20], [-44, 230, 80], [16, 110, 160], [-26, 130, 0], [12, 125, 0], [-34, 150, 60], [48, 190, 90], [-10, 140, 120], [-48, 130, 40], [20, 160, 80], [-16, 115, 30], [28, 150, 460]],
    rise: [[0, 46], [800, 70], [1500, 58], [2400, 96], [3300, 84], [4200, 118], [5100, 92], [5900, 104], [6900, 60], [7800, 52]] },
];
STAGES.push(...STAGES.map(s => ({ ...s, rev: true }))); // 12 to 23: the same roads driven the other way
// 24 on: closed circuits, then the same ones the other way. points: the shape, first point on the start straight, driven in order.
const CIRCUITS = [
  { id: 'ring', name: 'MERIDIAN RING', tag: 'Grandstands, kerbs and three laps to settle it', seed: 311, laps: 3, wall: 20, base: 30, points: [
    [0, 0, 0, 0], [0, -570, 46, -1], [185, -655, 105, 5], [335, -545, 105, 11], [490, -650, 115, 17], [770, -585, 150, 24], [915, -330, 200, 19], [885, 120, 27, 0], [815, 105, 27, 0], [690, -300, 52, 10],
    [465, -345, 72, 14], [360, -50, 120, 8], [480, 150, 42, 2], [420, 250, 42, 1], [245, 215, 34, 1], [205, 315, 34, 0], [0, 345, 66, 0]] },
];
export const RING = STAGES.length; STAGES.push(...CIRCUITS, ...CIRCUITS.map(s => ({ ...s, rev: true })));
