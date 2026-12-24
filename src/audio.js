// Everything you hear is synthesised here: no samples. Engines are real firing orders rendered into loops at four rpms and crossfaded.
import { clamp, lerp, smooth, rng } from './sim.js';
export const audio = { music: true, volMaster: 1, volMusic: 1, volSfx: 1, suspend(on) { held = !!on; if (ac?.close) held ? ac.suspend() : ac.resume(); } };
const LEVEL = { master: .9, music: .5, sfx: 1 }; // the mix, tuned by measurement: change these if music or cars sit wrong by ear
let ac, held = false, sr, out, sfxB, musB, wet, hall, engine, amb, slots, boom, skin, wall, wipeWas = 0, buf = {}, scene = { track: 'coast', heat: .5 }, decks = [];
const on = () => ac && !held, R = rng(7);
const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
const F = (type, f, q, to) => { const b = ac.createBiquadFilter(); b.type = type; for (const k of ['frequency', 'Q', 'gain', 'detune']) b[k].automationRate = 'k-rate'; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; };
const P = to => { const p = ac.createStereoPanner(); p.pan.automationRate = 'k-rate'; p.connect(to); return p; };
const set = (p, v, t = .03) => { if (Math.abs(v - (p.last ?? 1e9)) <= 1e-4 + Math.abs(v) * 1e-3) return; p.last = v; p.setTargetAtTime(v, ac.currentTime, t); };

// Silent branches are unplugged, so they cost nothing. gate(g, v) sets gain node g (which feeds g.to) and plugs it in only while audible.
const gate = (g, v, t) => { const now = ac.currentTime; if (v > 1e-4) { g.quiet = now; if (!g.live) { g.live = true; g.connect(g.to); } } else if (g.live && now - g.quiet > .8) { g.live = false; g.disconnect(); } set(g.gain, v, t); };
const gated = (to) => { const g = G(0); g.to = to; return g; };

// ---- rendering kit: plain arrays, filtered as rings so every loop is seamless ----
const secs = (s, f) => { const a = new Float32Array(s * sr | 0); for (let i = 0; i < a.length; i++) a[i] = f(i / sr, i); return a; };
const noise = s => secs(s, () => R() * 2 - 1);
function bq(x, type, f, q, ring = true) {
  const w = 2 * Math.PI * Math.min(f, sr * .45) / sr, c = Math.cos(w), a = Math.sin(w) / 2 / q, k = 1 + a, b = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'hp' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [a, 0, -a], y = new Float32Array(x.length), [b0, b1, b2] = b.map(v => v / k), a1 = -2 * c / k, a2 = (1 - a) / k;
  let p = 0, r = 0, u = 0, v = 0; for (let n = ring ? Math.max(0, x.length - sr * .2 | 0) - x.length : 0; n < x.length; n++) { const i = n < 0 ? n + x.length : n, o = b0 * x[i] + b1 * p + b2 * r - a1 * u - a2 * v; r = p; p = x[i]; v = u; u = o; if (n >= 0) y[n] = o; } return y;
}
const mixA = (...l) => { const y = new Float32Array(l[0][0].length); for (const [x, g] of l) for (let i = 0; i < y.length; i++) y[i] += x[i] * g; return y; };
const level = (x, rms) => { let s = 0; for (const v of x) s += v * v; const g = rms / Math.sqrt(s / x.length + 1e-12); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g); return x; };
const peak = (x, p) => { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] *= p / m; return x; };
const toBuf = (...ch) => { const b = ac.createBuffer(ch.length, ch[0].length, sr); ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
function loop(b, to, rate = 1) { const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(ac.currentTime); return s; }
function hitB(b, g, { rate = 1, to = sfxB, t = ac.currentTime } = {}) { const s = ac.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(G(g, to)); s.start(t); }

// ---- engines ----
// bank: which exhaust pipe each firing leaves by (a cross-plane V8 alternates unevenly: that is its burble). pipe: resonances in Hz.
const ENG = {
  2: { bank: '0000', pipe: [98, 98], form: [230, 720, 1900], rough: .10, bite: .75, idle: 950, red: 7800 },
  3: { bank: '010101', pipe: [122, 131], form: [340, 980, 2500], rough: .08, bite: .85, idle: 950, red: 8400 },
  4: { bank: '01101001', pipe: [74, 88], form: [150, 480, 1500], rough: .14, bite: .65, idle: 800, red: 7000 },
  5: { bank: '0101010101', pipe: [140, 149], form: [420, 1250, 3100], rough: .06, bite: 1, idle: 1050, red: 8900 },
  6: { bank: '010101010101', pipe: [165, 172], form: [520, 1500, 3700], rough: .035, bite: 1, idle: 1100, red: 9300 },
};
const BANDS = [1500, 3000, 5000, 7600], engines = {};
export const engineRpm = (voice, r) => { const e = ENG[voice] || ENG[4]; return lerp(e.idle, e.red, clamp((r - .13) / .87, 0, 1.03)); };
function engineLoop(E, rpm, load) {
  const N = Math.round(.75 * rpm / 120), L = Math.round(N * 120 / rpm * sr), cyc = L / N, n = E.bank.length, r = rng(n * 31), y = new Float32Array(L), cyl = Array.from({ length: n }, () => [1 + (r() - .5) * 2 * E.rough, (r() - .5) * .03 / n]);
  for (const b of [0, 1]) {
    const x = new Float32Array(L), tau = (load ? .0011 : .0021) * sr, rise = (load ? .00022 : .0006) * sr, len = tau * 6 | 0; let any = false;
    for (let c = 0; c < N; c++) for (let i = 0; i < n; i++) if (+E.bank[i] === b) { any = true;
      const at = (c + i / n + cyl[i][1]) * cyc + (r() - .5) * .0001 * sr, a = cyl[i][0] * (1 + (r() - .5) * (load ? .1 : .3)), i0 = Math.ceil(at);
      for (let j = 0; j < len; j++) { const t = j + i0 - at, e = (1 - Math.exp(-t / rise)) * Math.exp(-t / tau); x[(i0 + j + L) % L] += a * e * (1 + (r() - .5) * (load ? .7 : .35)); }
    }
    if (!any) continue;
    const D = Math.round(sr / E.pipe[b] / 2), z = new Float32Array(L); let lp = 0; for (let q = -L; q < L; q++) { const i = q < 0 ? q + L : q, back = z[(i - D + L * 2) % L]; lp += (back - lp) * .45; z[i] = x[i] - lp * (load ? .5 : .62); }
    for (let i = 0; i < L; i++) y[i] += z[i] * (b ? .85 : 1);
  }
  const f = E.form, body = mixA([bq(y, 'lp', f[0] * 1.6, .7), .8], [bq(y, 'bp', f[1], 1.1), load ? 1.1 : .7], [bq(y, 'bp', f[2], .9), (load ? 1 : .25) * E.bite], [bq(y, 'hp', 4200, .7), load ? .3 * E.bite : .05]);
  const fire = rpm / 60 * n / 2, low = bq(bq(body, 'hp', Math.max(38, fire * .5), .7), 'hp', Math.max(38, fire * .3), .7); // uneven cylinders leave a rumble under the note: keep some, or high rpm drones instead of howling
  const o = level(mixA([low, 1], [bq(body, 'hp', 38, .7), n === 8 ? .35 : .14]), load ? .42 : .3); return { b: toBuf(o), rpm: N * 120 * sr / L };
}
const engineOf = v => engines[v] ||= { E: ENG[v] || ENG[4], on: [], off: [] };
const band = (v, i, load) => { const e = engineOf(v), l = load ? e.on : e.off; return l[i] ||= engineLoop(e.E, BANDS[i], load); };
function startEngine(v) {
  const o = G(0, wall), lp = F('lowpass', 4000, .5, o), cut = G(1, lp), src = [];
  for (const load of [1, 0]) BANDS.forEach((_, i) => { const l = band(v, i, load), g = G(0, cut); src.push({ s: loop(l.b, g, engineRpm(v, .13) / l.rpm), g: g.gain, ref: l.rpm, i, load }); });
  return { v, o, lp, cut, src, rpm: engineRpm(v, .13) };
}
function stopEngine(e) { e.o.gain.cancelScheduledValues(ac.currentTime); e.o.gain.setTargetAtTime(0, ac.currentTime, .05); for (const s of e.src) s.s.stop(ac.currentTime + .4); }

function bake() {
  const N = noise(3), tick = (s, rate, dec, hz) => { const x = new Float32Array(s * sr | 0); for (let k = 0; k < rate * s; k++) { const at = R() * x.length | 0, a = R() ** 3, h = hz * (.5 + R()); for (let j = 0; j < dec * sr * 5; j++) x[(at + j) % x.length] += a * Math.exp(-j / dec / sr) * Math.sin(6.283 * h * j / sr); } return x; };
  buf.white = toBuf(level(N.slice(), .3));
  buf.wind = toBuf(level(mixA([bq(N, 'lp', 320, .7), 2.4], [bq(N, 'bp', 900, .5), .5]), .3), level(mixA([bq(noise(3), 'lp', 320, .7), 2.4], [bq(noise(3), 'bp', 1000, .5), .5]), .3));
  // Rubber squeal: stick-slip tone that wanders a little, with its overtones and some scrub.
  { const L = 2 * sr, x = new Float32Array(L), f = 780; let a = 0; const w = 2 * Math.PI / L, amp = bq(noise(2), 'lp', 22, .7), m = peak(amp, 1); for (let i = 0; i < L; i++) { a = 2 * Math.PI * f * i / sr + 9 * Math.sin(w * i * 3) + 4 * Math.sin(w * i * 11 + 1) + .5 * Math.sin(w * i * 61); x[i] = (Math.sin(a) + .55 * Math.sin(a * 2 + 1) + .3 * Math.sin(a * 3) + .5 * Math.sin(a * 1.5)) * (.6 + .6 * m[i]); } buf.squeal = toBuf(level(mixA([x, .7], [bq(noise(2), 'bp', 1400, .8), 1]), .25)); }
  buf.hiss = toBuf(level(bq(N, 'bp', 3200, .4), .25)); buf.gravel = toBuf(level(mixA([tick(2, 420, .0016, 1500), 1.4], [bq(noise(2), 'lp', 260, .8), .9]), .28));
  { const n = noise(2), am = bq(noise(2), 'lp', 45, .7); peak(am, 1); const x = mixA(...[1130, 1870, 2740, 4210, 6100].map((f, i) => [bq(n, 'bp', f, 14), 1.6 / (1 + i * .3)]), [bq(n, 'hp', 2500, .7), .12]); for (let i = 0; i < x.length; i++) x[i] *= .7 + .6 * am[i]; buf.scrape = toBuf(level(x, .26)); }
  buf.rain = toBuf(...[0, 1].map(() => level(mixA([bq(noise(3), 'hp', 1800, .6), .32], [bq(noise(3), 'bp', 700, .5), .25], [tick(3, 260, .0022, 2600), .9]), .22)));
  buf.drum = toBuf(...[0, 1].map(() => level(mixA([tick(3, 420, .005, 520), 1], [tick(3, 130, .011, 240), .9], [bq(noise(3), 'bp', 480, .6), .3]), .22))); buf.wipe = toBuf(level(mixA([bq(noise(2), 'bp', 850, 1.1), 1], [bq(noise(2), 'bp', 2600, 1.4), .35]), .2)); // from the driver's seat: rain on the roof, and the wiper's rubber
  { const n = bq(noise(2), 'bp', 2400, 1.2); buf.hum = toBuf(level(secs(2, (t, i) => [[100, 1], [200, .55], [300, .5], [400, .16], [500, .2], [700, .1], [1100, .05]].reduce((a, [f, g]) => a + g * Math.sin(6.2832 * f * t + f), 0) * (1 + .12 * Math.sin(6.2832 * 1.5 * t)) + n[i] * .5), .2)); }
  buf.jet = toBuf(level(mixA([bq(N, 'bp', 420, .8), 1.5], [bq(N, 'hp', 3000, .7), .45]), .3));
  buf.whistle = toBuf(secs(1, t => .6 * Math.sin(6.2832 * 3000 * t) + .16 * Math.sin(6.2832 * 6001 * t)));
  // Thunder: the sound of every bend of the bolt arriving in turn, a crack first when it is near.
  { const hz = sr / 4, side = () => { const x = mixA([bq(noise(2), 'lp', 280, .6, false), 5], [bq(noise(2), 'lp', 960, .5, false), 2.6], [bq(noise(2), 'bp', 4400, .4, false), .36]), e = new Float32Array(x.length); for (let k = 0; k < 13; k++) { const at = k ? 5.2 * R() ** 1.5 : 0, a = k ? (.25 + .75 * R()) * (1 - at / 6.5) : 1, d = .22 + R() * .7; for (let i = at * hz | 0; i < e.length; i++) { const t = i / hz - at; e[i] += a * Math.min(1, t * 45) * Math.exp(-t / d); } } for (let i = 0; i < x.length; i++) x[i] *= e[i] * Math.min(1, (x.length - i) / hz); return peak(x, .95); }; // all of it is low, so a quarter of the samples will do: eight seconds
    buf.thunder = ac.createBuffer(2, 2 * sr | 0, hz); buf.thunder.copyToChannel(side(), 0); buf.thunder.copyToChannel(side(), 1); }
  const dec = (x, d) => { for (let i = 0; i < x.length; i++) x[i] *= Math.exp(-i / sr / d); return x; }, fin = (x, p = .9) => { const e = Math.min(x.length, .02 * sr | 0); for (let i = 0; i < e; i++) x[x.length - 1 - i] *= i / e; return toBuf(peak(x, p)); };
  buf.pop = [0, 1, 2, 3].map(i => fin(dec(mixA([bq(noise(.16), 'bp', 380 + i * 160, .7, false), 1.6], [bq(noise(.16), 'hp', 2200, .7, false), .3], [secs(.16, t => Math.sin(6.283 * (95 + i * 12) * t)), .5]), .022 + i * .006)));
  buf.flutter = fin((() => { const x = bq(noise(.6), 'bp', 1900, 1.4, false); let a = 0; for (let i = 0; i < x.length; i++) { const t = i / sr; a += (34 - 22 * t) / sr; x[i] *= Math.exp(-t / .22) * Math.max(0, Math.sin(6.283 * a)) ** .6 * Math.min(1, t * 200); } return x; })());
  buf.shift = fin(mixA([dec(bq(noise(.12), 'bp', 1500, 1.2, false), .009), 1], [dec(secs(.12, t => Math.sin(6.283 * 170 * t)), .025), .7]));
  buf.crunch = [0, 1].map(k => fin(mixA([dec(bq(noise(1.1), 'lp', 900, .7, false), .09), 1.5], [dec(tick(1.1, 260, .004, 1900), .22), 1], [dec(secs(1.1, t => [523, 811, 1370, 2210].reduce((a, f, i) => a + Math.sin(6.283 * f * (1 + k * .13) * t) * Math.exp(-t * (6 + i * 5)), 0)), .3), .22], [dec(secs(1.1, t => Math.sin(6.283 * (48 * t + 5 * (1 - Math.exp(-t * 18))))), .16), 1.3])));
  buf.glass = [0, 1].map(k => fin(mixA([dec(tick(.9, 90, .012, 4200 + k * 900), .2), 1], [dec(bq(noise(.9), 'hp', 5200, .7, false), .05), .5]))); // broken lamps and trim, falling
  buf.thud = fin(mixA([dec(secs(.35, t => Math.sin(6.283 * (62 * t + 3 * (1 - Math.exp(-t * 26))))), .07), 1.2], [dec(bq(noise(.35), 'bp', 420, .8, false), .035), 1])); // hollow bodywork
  // drums
  buf.kick = fin(dec(secs(.4, t => Math.sin(6.283 * (47 * t + 4.2 * (1 - Math.exp(-t * 32)))) + (t < .004 ? R() - .5 : 0)), .13));
  buf.snare = fin(mixA([dec(bq(noise(.3), 'hp', 1300, .7, false), .065), .9], [dec(secs(.3, t => Math.sin(6.283 * (185 * t + 1.2 * (1 - Math.exp(-t * 50))))), .06), .9]));
  buf.clap = fin((() => { const x = bq(noise(.35), 'bp', 1350, .9, false); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] *= t < .03 ? Math.exp(-(t % .01) * 260) : Math.exp(-(t - .03) / .07); } return x; })());
  buf.hat = fin(dec(bq(noise(.08), 'hp', 7600, .8, false), .016)); buf.open = fin(dec(bq(noise(.4), 'hp', 6800, .8, false), .09)); buf.shaker = fin(secs(.09, t => (R() - .5) * Math.sin(Math.PI * Math.min(1, t / .07)) ** 2)); buf.shaker = fin(bq(buf.shaker.getChannelData(0), 'hp', 5200, .7, false));
  buf.tom = fin(dec(secs(.45, t => Math.sin(6.283 * (92 * t + 1.6 * (1 - Math.exp(-t * 20))))), .14)); buf.crash = fin(dec(mixA([bq(noise(1.9), 'hp', 4200, .7, false), 1], [bq(noise(1.9), 'bp', 6100, 5, false), .7]), .5)); buf.swell = fin(secs(1.6, t => (R() - .5) * (t / 1.6) ** 3)); buf.swell = fin(bq(buf.swell.getChannelData(0), 'hp', 3000, .7, false));
  const ir = (s, d, lp, early) => toBuf(...[0, 1].map(k => { const x = bq(noise(s), 'lp', lp, .6, false); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] *= Math.exp(-t / d) * Math.min(1, t * 80); } for (let e = 1; early && e < 9; e++) x[(e * .021 + k * .004) * sr | 0] += .7 * .72 ** e * (e & 1 ? 1 : -1); return level(x, .1); }));
  buf.tunnel = ir(1.5, .34, 3600, 1); buf.hall = ir(1.1, .3, 5200, 0);
}

export function initAudio(ctx) { // ctx: an OfflineAudioContext, for tests
  if (ac) { if (!held && ac.state === 'suspended' && ac.close) ac.resume(); return; }
  ac = ctx || new AudioContext(); sr = ac.sampleRate; bake();
  const clip = ac.createWaveShaper(), cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < .7 ? a : .7 + .26 * Math.tanh((a - .7) / .26)); } clip.curve = cv; clip.connect(ac.destination);
  const lim = ac.createDynamicsCompressor(); for (const [k, v] of [['threshold', -9], ['knee', 6], ['ratio', 12], ['attack', .003], ['release', .16]]) lim[k].value = v; lim.connect(clip);
  out = G(0, lim); sfxB = G(0, out); musB = G(0, out);
  const conv = b => { const c = ac.createConvolver(); c.normalize = true; c.buffer = b; return c; };
  const tc = conv(buf.tunnel); wet = gated(tc); tc.connect(G(1.5, out)); sfxB.connect(wet); const hc = conv(buf.hall); hall = G(1, hc); hc.connect(G(.9, musB));
  boom = F('peaking', 92, .8, sfxB); skin = F('highshelf', 1300, .7, boom); wall = F('highshelf', 2600, .7, boom); // a cabin: its skin keeps out the hiss of the world, its bulkhead the edge of the engine, and it booms
  const bed = (b, f = 20000, to = skin) => { const g = gated(to), l = F('lowpass', f, .5, g), s = loop(b, l); return { g, f: l.frequency, r: s.playbackRate }; };
  amb = { wind: bed(buf.wind, 900), squeal: bed(buf.squeal), hiss: bed(buf.hiss), gravel: bed(buf.gravel), scrape: bed(buf.scrape), rain: bed(buf.rain), jet: bed(buf.jet), whistle: bed(buf.whistle), hum: bed(buf.hum, 2600), drum: bed(buf.drum, 5000, sfxB), wipe: bed(buf.wipe, 1500, sfxB), road: bed(buf.white, 240) };
  slots = [0, 1, 2, 3].map(() => { const out = gated(skin), p = P(out), l = F('lowpass', 3000, .5, p), eg = G(0, l), ng = G(0, l); loop(buf.wind, ng, 1.5); return { out, p: p.pan, l: l.frequency, eg, e: eg.gain, n: ng.gain, v: 0, gap: 1e9, idle: 1 }; });
  mixer();
}
function mixer() { set(out.gain, audio.volMaster * LEVEL.master, .02); set(sfxB.gain, audio.volSfx * LEVEL.sfx, .02); set(musB.gain, audio.music ? audio.volMusic * LEVEL.music : 0, .06); }

let spool = 0, lift = 0, thrWas = 0, shiftWas = 0;
export function driveAudio(c, live, env = {}) {
  if (!on()) return; mixer();
  const now = ac.currentTime, voice = ENG[c.spec.voice] ? c.spec.voice : 4, { tunnel = 0, rain = 0, wet: damp = rain, burn = 0, others = [], echo = 0, hall: lamps = -1, hear = 1, pitch = 1, cab = 0, wipe = 0 } = env, v = Math.abs(c.v), L = live ? hear : 0; // hear, pitch: how loud and how high the own car sounds from beside the road
  if (live && engine?.v !== voice) { if (engine) stopEngine(engine); engine = startEngine(voice); }
  const e = engine, E = ENG[voice], thr = clamp(c.thr || 0, 0, 1);
  if (e) {
    const rpm = engineRpm(voice, c.rpm), k = clamp(c.rpm, 0, 1), lim = c.rpm > .985 && thr > .5 && now * 24 % 1 < .5;
    let b = 0; while (b < BANDS.length - 2 && rpm > BANDS[b + 1]) b++; const x = clamp((rpm - BANDS[b]) / (BANDS[b + 1] - BANDS[b]), 0, 1), on = Math.sqrt(thr), off = Math.sqrt(1 - thr) * (.55 + .45 * (1 - k));
    for (const s of e.src) { set(s.g, (s.i === b ? Math.cos(x * 1.5708) : s.i === b + 1 ? Math.sin(x * 1.5708) : 0) * (s.load ? on : off), .025); s.s.playbackRate.setTargetAtTime(rpm / s.ref * pitch, now, .018); }
    set(e.lp.frequency, 900 + k * 3800 + thr * (3500 + 7000 * k), .04); set(e.o.gain, L * (.2 + .2 * k + .1 * thr), .05); set(e.cut.gain, c.shift ? .25 : lim ? .3 : 1, .01);
    if (live) {
      if (c.shift && !shiftWas) { hitB(buf.shift, .16); if (thr > .7 && k > .7) pop(.32); } shiftWas = c.shift;
      if (thr < .15 && thrWas > .5 && k > .5) { lift = k; if (voice === 2 && spool > .45) hitB(buf.flutter, .5 * spool, { rate: .95 + R() * .1 }); }
      lift = thr > .3 ? 0 : Math.max(0, lift - .011); if (lift > .15 && k > .3 && R() < lift * (voice === 6 ? .1 : .2)) pop(.12 + R() * .22 * lift);
      thrWas += (thr - thrWas) * .25; spool += ((voice === 2 ? thr * smooth(.25, .75, k) : 0) - spool) * (thr > .5 ? .03 : .12);
    }
    gate(amb.whistle.g, L * spool * .028); set(amb.whistle.r, .8 + spool * 1.5);
  }
  const sl = live && !c.air && v > 6 && !c.off ? clamp((c.skid || 0) * .5 + Math.max(0, Math.abs(c.slip || 0) - .1) * 1.8 + smooth(.8, 1.02, c.use || 0) * smooth(14, 26, v) * .2 /* the tyres sing before they let go */ + (c.abs || 0) * (.16 + .24 * (now * 11 % 1 < .5)) /* anti-lock chatter */, 0, 1) * hear : 0, q = clamp(damp, 0, 1);
  gate(amb.squeal.g, sl * (1 - q * .85) * .3, .05); set(amb.squeal.r, .86 + sl * .22 + v * .0016, .08); gate(amb.hiss.g, (sl * .45 * q + L * q * clamp(v / 60, 0, 1) * .22), .06);
  { const flap = c.flat && !c.air ? clamp(v / 20, 0, 1) * (.2 + .5 * (now * v * .46 % 1 < .4)) : 0; gate(amb.gravel.g, L * Math.max(flap, c.off && !c.air ? clamp(v / 25, 0, 1) * .5 : 0), flap ? .012 : .04); } set(amb.gravel.r, c.flat ? .45 : .7 + v * .012);
  gate(amb.scrape.g, L * (c.scrape && v > 2 ? .2 + clamp(v / 60, 0, 1) * .25 : 0), .03); set(amb.scrape.r, .8 + v * .006); // loose verge or a flat tyre slapping round; metal along the rail
  gate(amb.wind.g, L * clamp(v / 85, 0, 1.15) ** 2 * .32 * (1 - tunnel * .4)); set(amb.wind.f, 350 + v * 26); gate(amb.road.g, L * (c.air ? 0 : clamp(v / 60, 0, 1) * .3)); set(amb.road.f, 140 + v * 3);
  { set(skin.gain, -15 * cab, .1); set(wall.gain, -6 * cab, .1); set(boom.gain, 4 * cab, .1); const wet = cab * rain, w = wet ? Math.sin(wipe * 3.1) : 0; // the wiper as cars.js moves it: fastest in mid-screen, a knock where it turns
    gate(amb.drum.g, wet * (1 - tunnel) * (.24 + .14 * clamp(v / 60, 0, 1)), .15); gate(amb.wipe.g, wet * Math.abs(w) ** 1.5 * .055, .03); set(amb.wipe.f, 700 + 1300 * Math.abs(w)); if (w * wipeWas < 0) hitB(buf.thud, .06, { rate: 1.9 }); wipeWas = w; }
  gate(amb.rain.g, rain * (1 - tunnel) * .3, .15); gate(amb.jet.g, L * burn * .4, .06); gate(amb.hum.g, Math.max(lamps, 0) * .03, .2); gate(wet, lamps < 0 ? L * (tunnel * .55 + (1 - tunnel) * echo * .13) : .5, .12); // buildings throw a little of it back; the garage's lamps hum and its concrete answers every sound
  // passing cars: nearest four, each kept on the same voice from frame to frame
  const near = live ? others.filter(o => Math.abs(o.gap) < 130).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap)).slice(0, slots.length) : []; for (const s of slots) s.o = null;
  for (const o of near) { let best = null, bd = 14; for (const s of slots) if (!s.o && s.v === (o.voice || 0)) { const d = Math.abs(s.gap - o.gap); if (d < bd) { bd = d; best = s; } } o.slot = best; if (best) best.o = o; }
  for (const o of near) if (!o.slot) { const s = slots.find(s => !s.o && s.idle); if (s) { s.o = o; o.slot = s; if (s.v !== (o.voice || 0)) { s.src?.stop(now + .05); s.v = o.voice || 0; s.src = null; if (s.v) { const l = band(s.v, 2, 1); s.src = loop(l.b, s.eg, .5); s.ref = l.rpm; } } } }
  for (const s of slots) { const o = s.o; gate(s.out, o ? 1 : 0, .06); if (!o) { s.gap = 1e9; set(s.e, 0, .06); set(s.n, 0, .06); s.quiet = (s.quiet || 0) + 1; s.idle = s.quiet > 15; continue; } s.quiet = 0; s.idle = 0; s.gap = o.gap;
    const d = Math.hypot(o.gap, 3.2), a = 1 / (1 + (d / 11) ** 1.7), dop = clamp(343 / (343 - clamp(o.dv || 0, -110, 110)), .7, 1.5); if (s.src) s.src.playbackRate.setTargetAtTime(engineRpm(s.v, o.rpm ?? .6) / s.ref * dop, now, .03);
    set(s.e, s.v ? a * .5 : 0, .04); set(s.n, a * clamp((Math.abs(o.dv || 0) + v * .3) / 45, 0, 1) * .6, .03); set(s.l, 500 + 9000 * a * (o.gap < -4 ? .6 : 1), .04); set(s.p, clamp((o.side || 0) * 3.2 / d * 2.2, -.9, .9), .04); }
}

// ---- effects ----
function tone(type, f, t, a, len, to = sfxB, f2, att = .004) { const o = ac.createOscillator(), g = G(0, to); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + att); g.gain.setTargetAtTime(0, t + att, len / 4); o.connect(g); o.start(t); o.stop(t + len * 1.6 + att); return o; }
const bell = (f, t, a, len) => { tone('sine', f, t, a, len); tone('sine', f * 2.01, t, a * .35, len * .6); tone('triangle', f * 3.99, t, a * .12, len * .3); };
export const bang = { v: 0 }; // how hard your exhaust just popped: the flame you see is the one you hear
const pop = g => { bang.v = Math.min(1, .35 + g * 1.6); hitB(buf.pop[R() * 4 | 0], g, { rate: .8 + R() * .5 }); }, hz = m => 440 * 2 ** ((m - 69) / 12), run = (notes, gap, a, len) => notes.forEach((n, i) => bell(hz(n), ac.currentTime + i * gap, a, len));
const FX = {
  hit(p) { const a = clamp(p / 25, .06, 1), t = ac.currentTime; hitB(buf.crunch[R() * 2 | 0], .12 + a * .78, { rate: 1.25 - a * .35 + R() * .1 }); if (p > 4) hitB(buf.thud, a * .5, { rate: 1.3 - a * .5 + R() * .15 }); if (p > 12) hitB(buf.glass[R() * 2 | 0], a * .34, { t: t + .04, rate: .85 + R() * .3 }); },
  tumble(p) { const a = clamp(p / 12, .2, 1); hitB(buf.thud, a * .7, { rate: .6 + R() * .3 }); hitB(buf.crunch[R() * 2 | 0], a * .4, { rate: .75 + R() * .5 }); if (R() < .6) hitB(buf.glass[R() * 2 | 0], a * .2, { rate: .8 + R() * .5 }); },
  
  land(v) { const a = clamp(v / 9, .1, 1); hitB(buf.kick, .14 + a * .4, { rate: .8 - a * .2 }); hitB(buf.shift, a * .3, { rate: .6 }); if (v > 6) hitB(buf.crunch[0], a * .22, { rate: .7 }); }, // tyres and springs, not bodywork
  beep(hi) { const t = ac.currentTime; tone('triangle', hi ? 1174.7 : 587.3, t, .34, hi ? .8 : .24); tone('square', hi ? 1174.7 : 587.3, t, .05, hi ? .6 : .18); if (hi) tone('triangle', 1760, t, .16, .8); },
  click() { const t = ac.currentTime; tone('sine', 1250, t, .16, .05, sfxB, 900); hitB(buf.hat, .06); },
  horn() { const t = ac.currentTime; for (const f of [370, 466]) { tone('sawtooth', f, t, .11, .6, sfxB, 0, .015); tone('square', f * 1.003, t, .05, .6, sfxB, 0, .015); } },
  thunder(km, a = 1) { hitB(buf.thunder, a * clamp(1.15 - km * .22, .25, 1), { to: F('lowpass', 3800 / km ** 2 + 130, .4, sfxB), rate: .85 + R() * .3 }); }, // distance takes the treble first
  whoosh() { const t = ac.currentTime, s = ac.createBufferSource(), g = G(0, sfxB), b = F('bandpass', 400, .9, g); s.buffer = buf.white; s.connect(b); b.frequency.setValueAtTime(350, t); b.frequency.exponentialRampToValueAtTime(1900, t + .2); b.frequency.exponentialRampToValueAtTime(300, t + .6); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.75, t + .16); g.gain.setTargetAtTime(0, t + .18, .1); s.start(t, R()); s.stop(t + .8); },
  relay() { const t = ac.currentTime; hitB(buf.shift, .5, { rate: .55 }); hitB(buf.thud, .30, { rate: 1.7 }); hitB(buf.shift, .22, { rate: 1.1, t: t + .045 }); }, // the contactor for a row of lamps
  tink() { hitB(buf.hat, .10 + R() * .10, { rate: .30 + R() * .25 }); tone('sine', 2300 + R() * 1900, ac.currentTime, .012 + R() * .016, .09); }, // one tube catching
  drip() { const t = ac.currentTime; tone('sine', 620, t, .10, .07, sfxB, 1750, .002); tone('sine', 980, t + .055, .05, .05, sfxB, 2300, .002); },
  shift() { hitB(buf.shift, .3); }, backfire() { pop(.8); if (R() < .6) hitB(buf.pop[0], .45, { t: ac.currentTime + .05 + R() * .05 }); },
  cash() { run([88, 95], .07, .2, .5); hitB(buf.shift, .12); }, medal() { run([76, 83, 88], .09, .22, .9); }, unlock() { run([64, 71, 76, 80, 83, 88], .06, .18, 1.1); hitB(buf.swell, .1, { rate: 2.4 }); },
  win() { const t = ac.currentTime; run([67, 71, 74, 79], .13, .2, .6); for (const n of [55, 67, 71, 74, 79, 86]) tone('sawtooth', hz(n), t + .54, .05, 1.8, hall, 0, .03); run([91], 0, 0.0001, .1); bell(hz(91), t + .54, .2, 1.6); hitB(buf.crash, .25, { t: t + .54 }); },
  lose() { const t = ac.currentTime; [67, 65, 62].forEach((n, i) => tone('triangle', hz(n), t + i * .2, .24, .5)); for (const n of [43, 55, 58, 62]) tone('sawtooth', hz(n), t + .6, .05, 1.6, hall, 0, .05); },
};
export const sfx = Object.fromEntries(Object.entries(FX).map(([k, f]) => [k, (...a) => { if (on()) { mixer(); f(...a); } }]));

// ---- music ----
// Original tunes. Patterns are 16 steps a bar. Digits are scale degrees (bass and arp count from the chord), '.' rests. Layers: k s h o t drums, b bass, p pad, c chord stabs, a arp, l lead.
const SC = { maj: [0, 2, 4, 5, 7, 9, 11], mix: [0, 2, 4, 5, 7, 9, 10], min: [0, 2, 3, 5, 7, 8, 10], dor: [0, 2, 3, 5, 7, 9, 10], phr: [0, 1, 3, 5, 7, 8, 10] };
const SONGS = {
  menu: { vol: .55, bpm: 82, root: 50, scale: 'maj', prog: [0, 5, 3, 4, 0, 2, 3, 3], k: 'x.........x.....', s: '........x.......', h: '..x...x...x...x.', o: '................', bass: '0.......4...0...', arp: '0.2.4.7.4.2.4...', stab: '................', lead: ['7...6...4.......', '........2.4.6...', '5...4...2.......', '................'], tone: ['sine', 'triangle', 'sine'], swing: .1, soft: 1,
    form: [[8, 'pa'], [16, 'pabh'], [16, 'pabhkl'], [8, 'pl']] },
  coast: { bpm: 112, root: 45, scale: 'mix', prog: [0, 6, 3, 0, 0, 6, 3, 4], k: 'x...x...x...x..x', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', o: '..x...x...x...x.', bass: '0..0..7.0.0.4.6.', arp: '0.4.2.7.4.2.4.7.', stab: '..x..x....x..x..', lead: ['4..5..7...5.4...', '2..4..5.......2.', '4..5..7...9.7...', '5..4..2.........', '7..9..b...9.7...', '5..7..9.....7...', '7.5.4.5...4.2...', '4...............'], tone: ['sawtooth', 'triangle', 'square'], swing: .12,
    form: [[4, 'pah'], [4, 'pahk'], [16, 'kshbca'], [8, 'kshobcpl'], [16, 'kshobcal'], [8, 'pal'], [4, 'ksbh'], [16, 'kshobcpal']] },
  pass: { bpm: 172, root: 38, scale: 'min', prog: [0, 0, 5, 5, 2, 2, 6, 6], k: 'x.........x.....', s: '....x.......x..o', h: 'x.x.x.x.x.x.x.x.', o: '..............x.', bass: '0.....0...0..4..', arp: '7.4.2.4.9.4.2.4.', stab: '................', lead: ['7.......9.......', '8...7...........', '4.......7.......', '5...4.......2...', '7.......b.......', '9...8...7.......', '6.......8.......', '9...............'], tone: ['sawtooth', 'sawtooth', 'triangle'], swing: 0, reese: 1,
    form: [[8, 'pa'], [8, 'pahk'], [32, 'kshbpa'], [16, 'kshobpal'], [16, 'pl'], [8, 'psa'], [32, 'kshobpal']] },
  city: { vol: 1.3, bpm: 124, root: 42, scale: 'phr', prog: [0, 0, 1, 0, 0, 0, 5, 6], k: 'x...x...x...x...', s: '....c.......c...', h: 'xx.xxx.xxx.xxx.x', o: '..x...x...x...x.', bass: '0.07.0.10.07.041', arp: '0..4..7..4..2.4.', stab: 'x..x......x.....', lead: ['7.....8.7...5...', '4...............', '7.....8.b...9...', '8...7...........'], tone: ['sawtooth', 'square', 'sawtooth'], swing: 0, acid: 1,
    form: [[8, 'kh'], [8, 'khb'], [16, 'kshoba'], [8, 'kshobcp'], [16, 'kshobcal'], [8, 'pal'], [8, 'psbh'], [16, 'kshobcpal']] },
  ring: { bpm: 138, root: 45, scale: 'min', prog: [0, 0, 5, 6, 0, 0, 3, 4], k: 'x...x...x...x.x.', s: '....x.......x...', h: 'xxx.xxx.xxx.xxxx', o: '..x...x...x...x.', bass: '0.00.0.70.00.4.7', arp: '0.7.4.7.9.7.4.2.', stab: 'x.....x.....x...', lead: ['0...4...7.......', '9..8..7...4.....', '5...7...9.......', '8...6...4.......', '7...9...b.......', 'b..9..7...9.....', 'a...9...7...5...', '7...........4.5.'], tone: ['sawtooth', 'sawtooth', 'square'], swing: 0,
    form: [[4, 'pak'], [4, 'pakh'], [16, 'kshba'], [8, 'kshobcp'], [16, 'kshobcal'], [4, 'pa'], [4, 'pksh'], [16, 'kshobcpal']] },
  mesa: { bpm: 98, root: 40, scale: 'dor', prog: [0, 0, 3, 0, 0, 6, 3, 0], k: 'x.....x.x.......', s: '....x.......x...', h: 'x..xx..xx..xx..x', o: '................', t: '..........x..xx.', bass: '0..0..2.3..2..6.', arp: '0...4..6....4...', stab: 'x.....x...x.....', lead: ['4..6..7.....6...', '4..3..2.........', '7..9..a.....9...', '7..6..4.........', '4..6..7..9......', 'b...9...7.6.....', '4..3..2..3..4...', '0...............'], tone: ['sawtooth', 'triangle', 'sawtooth'], swing: .3, fuzz: 1,
    form: [[4, 'ta'], [4, 'kta'], [16, 'kshbta'], [8, 'kshbcp'], [16, 'kshbctl'], [8, 'pal'], [4, 'tkb'], [16, 'kshbctpl']] },
};
const LV = { kick: .62, snare: .56, clap: .5, hat: .3, open: .3, tom: .42, bass: .2, pad: .075, stab: .13, arp: .17, lead: .19 };
function deck(id) {
  const S = SONGS[id], g = G(0, musB), tone = F('lowpass', 9000, .4, g), pump = G(1, tone), room = G(S.soft ? .5 : .3, hall), dl = ac.createDelay(1), fb = G(.36, dl), d = 60 / S.bpm / 4; dl.delayTime.value = d * 3; dl.connect(fb); dl.connect(G(.45, pump)); pump.connect(room);
  const bus = v => { const b = G(v, pump); return b; }, heatB = bus(.5), leadB = bus(1), stabB = bus(1), pf = F('lowpass', S.soft ? 1800 : 3400, .5, pump), bf = F('lowpass', S.reese ? 520 : 1100, .7, pump); leadB.connect(G(.5, dl)); heatB.connect(G(.35, dl));
  let stab = stabB; if (S.fuzz) { const w = ac.createWaveShaper(); w.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 9) * .13); const c = F('lowpass', 2600, .8, stabB); w.connect(c); stab = w; }
  g.gain.setTargetAtTime(S.vol || 1, ac.currentTime, .5); const bars = S.form.reduce((a, f) => a + f[0], 0); return { id, S, g, tone, pump, heatB, leadB, stab, pf, bf, dl, step: 0, next: ac.currentTime + .08, d, bars, dead: 0 };
}
const dig = c => c === '.' || c === undefined ? null : parseInt(c, 16);
function syn(type, f, t, len, a, to, { det = 0, att = .006, rel = .06, lp, lp2, q = 1 } = {}) {
  const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + att); g.gain.setTargetAtTime(a * .6, t + att, len * .5); g.gain.setTargetAtTime(0, Math.max(t + att, t + len), rel); let n = g; g.connect(to);
  if (lp) { n = F('lowpass', lp, q, g); n.frequency.setValueAtTime(lp, t); n.frequency.exponentialRampToValueAtTime(lp2, t + len); }
  for (const c of det ? [-det, det] : [0]) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = c; o.connect(n); o.start(t); o.stop(t + len + rel * 6); }
}
function playStep(D, heat) {
  const S = D.S, b = (D.step >> 4) % D.bars, s = D.step & 15, sw = s & 1 ? S.swing * D.d : 0, t = D.next + sw, d = D.d; let at = 0, sec = 0; while (b >= at + S.form[sec][0]) at += S.form[sec++][0];
  const inB = b - at, last = inB === S.form[sec][0] - 1, lay = S.form[sec][1], has = c => lay.includes(c), root = S.prog[b % S.prog.length], sc = SC[S.scale], deg = (q, o = 0) => hz(S.root + o * 12 + sc[(q % 7 + 7) % 7] + 12 * Math.floor(q / 7)), m = D.pump, drum = (n, g, r = 1) => hitB(buf[n], g * (S.soft ? .5 : 1), { to: m, t, rate: r });
  if (!s && !inB && D.step && has('k')) drum('crash', .16); if (last && s === 0 && b < D.bars - 1) hitB(buf.swell, .12, { to: D.tone, t: t, rate: 1.6 / Math.max(1, 16 * d) });
  const fill = last && s >= 12 && has('s') && !S.soft;
  if (has('k') && S.k[s] === 'x') { drum('kick', LV.kick); if (!S.soft) { const p = D.pump.gain; p.setTargetAtTime(.72, t, .008); p.setTargetAtTime(1, t + .05, .07); } }
  if (has('s')) { if (fill) drum('snare', .22 + (s - 12) * .07, 1 + (s - 12) * .06); else if (S.s[s] === 'x') drum('snare', LV.snare); else if (S.s[s] === 'c') drum('clap', LV.clap); else if (S.s[s] === 'o') drum('snare', LV.snare * .3); }
  if (has('h') && S.h[s] === 'x') drum(S.fuzz || S.soft ? 'shaker' : 'hat', LV.hat * (s % 4 ? .65 : 1) * (.9 + R() * .2)); if (has('o') && S.o[s] === 'x' && heat > .25) drum('open', LV.open * heat * 1.3); if (has('t') && S.t?.[s] === 'x') drum('tom', LV.tom, .85 + (s % 3) * .16);
  const q = has('b') ? dig(S.bass[s]) : null; if (q !== null) { let l = 1; while (l < 6 && S.bass[s + l] === '.') l++; const f = deg(root + q, 0), len = d * l * .85; if (S.acid) syn('sawtooth', f, t, len, LV.bass * .75, m, { lp: 700 + heat * 1900, lp2: 180, q: 8 }); else if (S.reese) { syn('sawtooth', f, t, len, LV.bass * .55, D.bf, { det: 14, rel: .05 }); syn('sine', f, t, len, LV.bass * .8, m); } else { syn(S.soft ? 'triangle' : 'sawtooth', f, t, len, LV.bass * (S.soft ? .7 : .8), D.bf); syn('sine', f, t, len, LV.bass * .5, m); } }
  if (has('p') && !s) for (const n of [0, 2, 4, 8]) syn(S.tone[0], deg(root + n, 2 - (S.root > 44)), t, 15.5 * d, LV.pad * (S.tone[0] === 'sine' ? 2.2 : 1), D.pf, { det: 9, att: .25, rel: .25 });
  if (has('c') && S.stab[s] === 'x') for (const n of S.fuzz ? [0, 4, 7] : [0, 2, 4, 6]) syn(S.fuzz ? 'sawtooth' : 'square', deg(root + n, S.fuzz ? 0 : 1), t, d * (S.fuzz ? 3.2 : .9), LV.stab * (S.fuzz ? 1.4 : .8), D.stab, S.fuzz ? { rel: .04 } : { lp: 3200, lp2: 500, q: 1.5 });
  const ar = has('a') ? dig(S.arp[s]) : null; if (ar !== null) { syn(S.tone[1], deg(root + ar, 2), t, d * 1.6, LV.arp * (S.tone[1] === 'triangle' ? 1.7 : .7), D.heatB, { rel: .09, lp: 1500 + heat * 4000, lp2: 700 }); if (S.soft) syn('sine', deg(root + ar, 3), t, d, LV.arp * .4, D.heatB, { rel: .15 }); }
  const le = has('l') ? dig(S.lead[b % S.lead.length][s]) : null; if (le !== null) { const row = S.lead[b % S.lead.length]; let l = 1; while (s + l < 16 && l < 8 && row[s + l] === '.') l++; syn(S.tone[2], deg(le, 2), t, d * l * .92, LV.lead * (S.tone[2] === 'square' ? .55 : S.tone[2] === 'sawtooth' ? .6 : 1.4), D.leadB, { det: 6, att: .015, rel: .1, lp: 6500, lp2: 3000 }); }
}
export function musicTick(sc) {
  if (sc) scene = sc; if (!on()) return; mixer(); const now = ac.currentTime, id = SONGS[scene.track] ? scene.track : 'coast', heat = clamp(scene.heat ?? .5, 0, 1);
  if (decks.at(-1)?.id !== id) { for (const D of decks) if (!D.dead) { D.dead = now + 2; D.g.gain.cancelScheduledValues(now); D.g.gain.setTargetAtTime(0, now, .4); } decks.push(deck(id)); }
  for (const D of decks) {
    if (D.dead) { if (now > D.dead + 1) { D.g.disconnect(); D.dl.disconnect(); D.pump.disconnect(); } if (now > D.dead) continue; } else { set(D.tone.frequency, D.S.soft ? 7000 : 3200 + heat * 12000, .4); set(D.heatB.gain, .45 + heat * .75, .5); set(D.leadB.gain, .75 + heat * .4, .5); }
    if (D.next < now - .3) D.next = now + .05; while (D.next < now + .22) { if (audio.music && audio.volMusic > 0) playStep(D, heat); D.step++; D.next += D.d; }
  }
  if (decks[0].dead && now > decks[0].dead + 1) decks.shift();
}
// For the offline checks: what each engine should sound at.
export const firing = (voice, r) => engineRpm(voice, r) / 60 * ENG[voice].bank.length / 2;
