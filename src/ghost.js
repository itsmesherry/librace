// Your best run, replayed as it was driven: line, slides, steering, braking, nitro, jumps and crashes. Ten samples a second, packed as 16-bit numbers.
import { lerp, height } from './sim.js';
const HZ = 10, FROM = 60, N = 7; // per sample: metres since the last one, d, slide angle, height off the road, front wheel angle, speed, switches
const q = (v, k) => Math.max(-32768, Math.min(32767, Math.round(v * k)));
export const recorder = () => ({ a: [], s: FROM }); // FROM: every run starts here;
export function record(rec, c, p, time, burn) {
  if (time < rec.a.length / N / HZ) return; const ds = q(c.s - rec.s, 1000); rec.s += ds / 1000; // from the rounded sum, so rounding never adds up
  rec.a.push(ds, q(c.d, 1000), q(c.psi, 10000), q(Math.max(0, c.y - height(p, c.s, c.d)), 1000), q(c.delta, 10000), q(c.v, 200), (burn > .3) | (c.brk > .05) << 1 | (c.hand ? 4 : 0) | (c.crash > 0 ? 8 : 0) | (c.spin < 0 ? 16 : 0) | (c.thr > .5 ? 32 : 0));
}
export const pack = rec => { const b = new Uint8Array(new Int16Array(rec.a).buffer); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
export function unpack(r, hz = HZ) { // -> { n, hz, s: absolute metres, a: the rest }. Saves from before this format are a plain list of s, d five times a second.
  if (Array.isArray(r)) { const n = r.length / 2 | 0, a = new Int16Array(n * N), s = new Float64Array(n); for (let i = 0; i < n; i++) { s[i] = r[i * 2]; a[i * N + 1] = q(r[i * 2 + 1], 1000); a[i * N + 5] = q(i ? (s[i] - s[i - 1]) * 5 : 0, 200); } return { n, hz: 5, s, a }; }
  const t = atob(r), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); const a = new Int16Array(b.buffer), n = a.length / N, s = new Float64Array(n); for (let i = 0, x = FROM; i < n; i++) s[i] = x += a[i * N] / 1000; return { n, hz, s, a };
}
export function replay(g, e, p, time, dt) { // put car e where it was at this moment
  const f = Math.max(0, Math.min(time * g.hz, g.n - 1.001)), i = f | 0, u = f - i, a = g.a, at = (k, m) => lerp(a[i * N + k], a[(i + 1) * N + k], u) / m, w = a[i * N + 6], v = e.v, h = e.psi;
  e.s = lerp(g.s[i], g.s[i + 1], u); e.d = at(1, 1000); e.psi = at(2, 10000); e.v = at(5, 200); e.y = height(p, e.s, e.d) + at(3, 1000); e.air = at(3, 1000) > .06; e.delta = at(4, 10000);
  const phi = Math.atan2(a[(i + 1) * N + 1] - a[i * N + 1], (g.s[i + 1] - g.s[i]) * 1000 || 1); e.phi = phi; e.slip = Math.abs(e.v) > 4 && g.hz === HZ ? e.psi - phi : 0; if (g.hz !== HZ) e.psi = phi;
  if (dt > 0) { e.along = (e.v - v) / dt; e.alat = Math.max(-25, Math.min(25, (e.psi - h) / dt * e.v)); }
  e.burn = w & 1; e.brk = w >> 1 & 1; e.hand = w & 4; e.crash = w & 8 ? 1 : 0; e.spin = w & 16 ? -7 : 7; e.thr = w >> 5 & 1; e.gear = e.v < 15 ? 1 : 3;
}
// Seconds you are behind (+) or ahead (-) of the ghost, from when it passed the place you are at now.
export function behind(g, s, time) { let i = g.i || 0; while (i < g.n - 2 && g.s[i + 1] < s) i++; while (i > 0 && g.s[i] > s) i--; g.i = i; return time - (i + Math.max(0, Math.min(1, (s - g.s[i]) / (g.s[i + 1] - g.s[i] || 1)))) / g.hz; }
