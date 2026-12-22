// Everything you hear is synthesised here: no samples.
import { clamp } from './sim.js';
let ac, master, eng, wind, tyre, siren, musicBus, noiseBuf;
export const audio = { music: true };
function loopNoise(type, f, q) {
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
  s.connect(fl).connect(g).connect(master); s.start(); return { f: fl.frequency, g: g.gain };
}
export function initAudio() {
  if (ac) { ac.resume(); return; }
  ac = new AudioContext(); master = ac.createGain(); master.gain.value = .55;
  const comp = ac.createDynamicsCompressor(); master.connect(comp).connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const shape = ac.createWaveShaper(), curve = new Float32Array(512); for (let i = 0; i < 512; i++) curve[i] = Math.tanh((i / 256 - 1) * 2.6); shape.curve = curve;
  const lp = ac.createBiquadFilter(), g = ac.createGain(); lp.type = 'lowpass'; lp.Q.value = 1.5; g.gain.value = 0; shape.connect(lp).connect(g).connect(master);
  const oscs = [[.5, 'sawtooth', .5], [1, 'sawtooth', .45], [1.007, 'square', .18], [2, 'sawtooth', .2], [.25, 'triangle', .5]].map(([m, type, a]) => {
    const o = ac.createOscillator(), og = ac.createGain(); o.type = type; og.gain.value = a; o.connect(og).connect(shape); o.start(); return { m, f: o.frequency };
  });
  eng = { oscs, lp: lp.frequency, g: g.gain };
  wind = loopNoise('bandpass', 500, .4); tyre = loopNoise('bandpass', 1050, 7);
  const so = ac.createOscillator(), sf = ac.createBiquadFilter(), sg = ac.createGain(); so.type = 'square'; sf.type = 'bandpass'; sf.frequency.value = 1300; sg.gain.value = 0; so.connect(sf).connect(sg).connect(master); so.start(); siren = { f: so.frequency, g: sg.gain };
  musicBus = ac.createGain(); musicBus.gain.value = .3; musicBus.connect(master); next = ac.currentTime + .1;
}
const set = (p, v, t = .03) => p.setTargetAtTime(v, ac.currentTime, t);
export function driveAudio(c, sirenNear, live) {
  if (!ac) return;
  const f = (c.rpm * 7800 + 150) / 60 * c.spec.voice / 2;
  for (const o of eng.oscs) set(o.f, f * o.m, .015);
  set(eng.lp, 350 + c.rpm * 1700 + c.thr * 2600); set(eng.g, live ? (.1 + c.thr * .13) * (c.shift ? .45 : 1) : 0);
  const v = Math.abs(c.v); set(wind.g, live ? clamp(v / 90, 0, 1) ** 2 * .3 + (c.off ? clamp(v / 30, 0, .3) : 0) : 0); set(wind.f, c.off ? 220 : 400 + v * 9);
  set(tyre.g, live && !c.air && v > 8 ? clamp(c.skid * .35 + Math.max(0, Math.abs(c.slip) - .12) * 1.2, 0, .5) + (c.brk > .8 ? .1 : 0) : 0); set(tyre.f, 900 + v * 4);
  set(siren.f, 900 + 500 * Math.sin(ac.currentTime * 2.6), .02); set(siren.g, live ? sirenNear * .13 : 0, .1);
}
function env(node, t, a, len, out = master) { const g = ac.createGain(); g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); node.connect(g).connect(out); node.start(t); node.stop(t + len); }
function tone(type, f, t, a, len, out, f2) { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + len); env(o, t, a, len, out); }
function burst(t, a, len, type, f, out) { const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; fl.type = type; fl.frequency.value = f; g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(fl).connect(g).connect(out || master); s.start(t, Math.random()); s.stop(t + len); }
export const sfx = {
  hit(p) { if (ac) { const t = ac.currentTime, a = clamp(p / 25, .08, 1); burst(t, a, .15 + a * .5, 'lowpass', 900 + a * 2500); tone('sine', 110, t, a, .3, master, 35); } },
  beep(hi) { if (ac) tone('square', hi ? 1046 : 523, ac.currentTime, .16, hi ? .7 : .22); },
  click() { if (ac) tone('triangle', 720, ac.currentTime, .15, .06); },
  horn() { if (ac) for (const f of [392, 494]) tone('sawtooth', f, ac.currentTime, .12, .45); },
  whoosh() { if (ac) burst(ac.currentTime, .3, .45, 'bandpass', 700); },
};
// Original 16-bar loop, generated from chord roots.
let step = 0, next = 0; const ROOT = [40, 40, 43, 38, 40, 40, 45, 47], ARP = [0, 7, 12, 15, 19, 15, 12, 7], hz = m => 440 * 2 ** ((m - 69) / 12);
export function musicTick() {
  if (!ac) return; set(musicBus.gain, audio.music ? .3 : 0, .1);
  if (next < ac.currentTime - .5) next = ac.currentTime + .05;
  while (next < ac.currentTime + .15) {
    const b = step >> 4, s = step & 15, r = ROOT[b & 7], t = next, full = b % 16 >= 4;
    if (s % 4 === 0) tone('sine', 150, t, .9, .22, musicBus, 42);
    if (s % 8 === 4 && full) burst(t, .5, .17, 'highpass', 1500, musicBus);
    if (s % 2) burst(t, s % 4 === 2 ? .2 : .11, .04, 'highpass', 7500, musicBus);
    if (s % 4) tone('sawtooth', hz(r - 12 + (s === 14 ? 12 : 0)), t, .3, .13, musicBus);
    if (full || s % 2 === 0) tone('square', hz(r + 24 + ARP[(s + b * 3) & 7]), t, .055, .16, musicBus);
    if (s === 0) for (const n of [0, 7, r === 43 || r === 38 ? 16 : 15]) tone('sawtooth', hz(r + 12 + n), t, .06, 1.7, musicBus);
    step++; next += 60 / 126 / 4;
  }
}
