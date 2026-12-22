// Debug recorder, loaded only when the app is started with --recorder. Draws an outline round everything the car can hit and logs every contact.
// Lines starting "DBG " go to the console; main.js writes them to a file and takes a picture for each { shot }.
import * as THREE from 'three';
import { sample, height, WALL, STAGES } from './sim.js';

export default function recorder({ scene, cam, G }) {
  const log = o => console.log('DBG ' + JSON.stringify(o)), n = x => Number.isFinite(x) ? +x.toFixed(2) : null, Q = {}, V = new THREE.Vector3(), tail = [], due = []; let t = 0, tick = 0, shotT = -9, id = 0, last = null, touched = -9, wasWall = false, race = '';
  const panel = document.body.appendChild(document.createElement('div')); panel.style.cssText = 'position:fixed;right:1.2rem;top:6.5rem;z-index:9;width:25rem;padding:.8rem 1rem;border-radius:1rem;background:rgba(10,14,20,.78);color:#fff;font:500 1rem/1.45 ui-monospace,Menlo,monospace;pointer-events:none;white-space:pre-wrap';
  const lines = []; const show = s => { lines.unshift(s); lines.length = Math.min(lines.length, 6); };
  const edge = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), mat = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true, toneMapped: false }), SEEN = mat(0x30ff60), HID = mat(0xff2020), boxes = Array.from({ length: 24 }, () => { const b = new THREE.LineSegments(edge, SEEN); b.renderOrder = 50; b.visible = false; scene.add(b); return b; });
  const N = 60, walls = [-1, 1].map(s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); const l = new THREE.Line(g, mat(0xffd020)); l.frustumCulled = false; l.renderOrder = 50; l.side = s; scene.add(l); return l; });
  const solid = o => !o.dead && !o.out && !o.ghost, name = o => o === G.me ? 'YOU' : o.name || o.type;
  const drawn = o => { const g = o.vis.g, p = g.position, q = g.rotation; return g.visible && o.vis.body.visible && [p.x, p.y, p.z, q.x, q.y, q.z].every(Number.isFinite); }; // a broken position is as good as invisible
  const about = o => { const v = o.vis.g; V.copy(v.position); sample(G.path, o.s, o.d, Q); const off = Math.hypot(V.x - Q.x, V.z - Q.z); V.y += .7; V.project(cam); return { who: name(o), type: o.type, state: o.state, ahead: n(o.s - G.me.s), side: n(o.d - G.me.d), s: n(o.s), d: n(o.d), mph: n(Math.abs(o.v) * 2.237), size: [n(o.L), n(o.W)], drawn: drawn(o), onScreen: V.z < 1 && Math.abs(V.x) < 1 && Math.abs(V.y) < 1, drawnOffBy: n(off), solid: solid(o), ...(o.dead && { dead: 1 }), ...(o.out && { out: 1 }), ...(o.crash > 0 && { crash: n(o.crash) }), ...(o.wreck > 0 && { wreck: n(o.wreck) }) }; };
  const you = () => { const m = G.me; return { s: n(m.s), d: n(m.d), mph: n(m.v * 2.237), heading: n(m.phi), slip: n(m.slip), up: n(m.y - height(G.path, m.s, m.d)), air: !!m.air, steer: n(m.steer), thr: n(m.thr), brk: n(m.brk), hand: !!m.hand, tunnel: !!G.world.tunnelAt(m.s), dmg: n(G.dmg) }; };
  const event = (kind, text, extra = {}, shot = true) => {
    const o = { kind, id: ++id, t: n(t), at: new Date().toISOString(), text, you: you(), ...extra, cars: G.all.filter(c => c !== G.me && Math.abs(c.s - G.me.s) < 150).map(about), before: tail.slice(-20) }; if (shot && t - shotT > .7) { o.shot = shotT = t; o.shot = id; } log(o); show(`${Math.round(G.me.s)} m  ${text}`);
  };
  addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat) event('MARK', 'You pressed F: it happened here'); });
  // Film of the game's own picture (nothing else on the screen), in 20 second files. Off until main.js or the V key says so; stops by itself after 15 minutes.
  let rec = null, on = false, films = 0;
  const film = () => { const stream = document.getElementById('c').captureStream(30), type = ['video/mp4;codecs=avc1.640033', 'video/mp4', 'video/webm'].find(q => MediaRecorder.isTypeSupported(q)), r = rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 7e6 }), parts = [], from = n(t), k = ++films; log({ kind: 'FILM', film: k, t: from });
    r.ondataavailable = e => parts.push(e.data); r.onstop = () => { stream.getTracks().forEach(q => q.stop()); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type })); a.download = `film-${String(k).padStart(2, '0')}-from-${from}s.${/mp4/.test(type) ? 'mp4' : 'webm'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); if (on && k < 45) film(); else on = false; };
    r.start(); setTimeout(() => r.state !== 'inactive' && r.stop(), 20000); };
  window.__record = want => { if (want === on) return; on = want; log({ kind: on ? 'RECORDING' : 'RECORDING PAUSED', t: n(t), at: new Date().toISOString() }); if (on) film(); else if (rec?.state !== 'inactive') rec.stop(); };
  addEventListener('keydown', e => { if (e.code === 'KeyV' && !e.repeat) window.__record(!on); });
  return {
    hit(a, o, force) { const c = a === G.me ? o : a; touched = t; if (t - (c.dbgT ?? -9) < .5) return; c.dbgT = t; due.push(() => { const i = about(c); event('CAR', `Hit ${i.who}${i.drawn ? '' : ' (INVISIBLE!)'}${i.ahead < -2 ? ' from behind' : ''}, force ${force.toFixed(0)}`, { force: n(force), with: i }); }); }, // written once the cars have been drawn where the hit left them
    ev(k, v) { if (k === 'reset' || k === 'land' && v < 3) return; touched = t; due.push(() => event(k.toUpperCase(), { wall: `Hit the ${G.me.d > 0 ? 'right' : 'left'} rail, force ${v?.toFixed(0)}`, land: `Hard landing, force ${v?.toFixed(0)}`, crash: `WRECKED: ${G.me.why || '?'}`, spikes: 'Spike strip' }[k] || k, { force: n(v) })); },
    frame(dt) {
      const m = G.me, run = G.mode === 'race' || G.mode === 'count'; t += dt; panel.style.display = run ? '' : 'none'; for (const b of boxes) b.visible = false; for (const w of walls) w.visible = run; if (!run) { last = null; due.length = 0; return; } while (due.length) due.shift()();
      const key = [G.rule.id || 'quick', G.rule.st, G.rule.mood, G.rule.type, m.type].join(); if (key !== race || m.s < (last?.s ?? 0) - 200) { race = key; log({ kind: 'RACE', at: new Date().toISOString(), road: STAGES[G.rule.st].name, rule: G.rule, opt: G.opt, car: m.spec }); }
      let k = 0; for (const c of G.all) if (c !== m && solid(c) && Math.abs(c.s - m.s) < 160 && k < 24) { const b = boxes[k++]; sample(G.path, c.s, c.d, Q); b.position.set(Q.x, Q.y, Q.z); b.rotation.y = -Q.h; b.scale.set(c.W, 1.4, c.L); b.material = drawn(c) ? SEEN : HID; b.visible = true; }
      for (const w of walls) { const p = w.geometry.attributes.position; for (let i = 0; i < N; i++) { sample(G.path, m.s - 10 + i * 3, w.side * WALL, Q); p.setXYZ(i, Q.x, Q.y + .5, Q.z); } p.needsUpdate = true; }
      if (m.scrape && !wasWall) { touched = t; event('RAIL', `Touching the ${m.d > 0 ? 'right' : 'left'} rail${G.world.tunnelAt(m.s) ? ' in a tunnel' : ''}`, {}, false); } wasWall = m.scrape; if (m.scrape) touched = t;
      if (last && dt > 0 && !m.crash) { const lost = (last.v - m.v) / dt; if (lost > 32 && t - touched > .3) { touched = t; event('UNEXPLAINED', `Lost ${((last.v - m.v) * 2.237).toFixed(0)} mph with no contact!`, { lost: n(lost) }); } if (Math.abs(m.d - last.d) > Math.abs(m.v) * dt + .25 && t - touched > .3) { touched = t; event('UNEXPLAINED', 'Pushed sideways with no contact!'); } }
      last = { v: m.v, d: m.d, s: m.s }; if ((tick += dt) > .1) { tick = 0; tail.push([n(t), n(m.s), n(m.d), n(m.v * 2.237), n(m.phi), n(m.steer)]); if (tail.length > 40) tail.shift(); if (id && Math.round(t * 10) % 10 === 0 || !id && Math.round(t * 10) % 20 === 0) log({ kind: 'POS', t: n(t), you: you(), cars: G.all.filter(c => c !== m && solid(c) && Math.abs(c.s - m.s) < 80).map(c => [name(c), n(c.s - m.s), n(c.d), n(c.v * 2.237), drawn(c) ? 1 : 0]) }); }
      panel.textContent = `${on ? '● RECORDING' : '‖ RECORDING PAUSED (V starts it)'}\nDEBUG  ${STAGES[G.rule.st].name}  ${Math.round(m.s)} m\ngreen box: car   red box: INVISIBLE car\nyellow line: where the car stops\nPress F when you hit something odd\n\n` + (lines.join('\n') || 'nothing hit yet');
    },
  };
}
