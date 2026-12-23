// The race display. Plates come in from the edges of the screen like road signs; the two moving pictures (course map, dash) are canvases, the rest is text written only when it changes.
// Ids used: hud, pos, of, gap, goal, lap, time, best, map, dash, bend, msg, feed, pop, tow. (#hint belongs to menu.js.)
const INK = '#15171b', PAPER = '#f4ead6', HOT = '#ff6a2b', RED = '#e8321e';
const clock = t => `${t / 60 | 0}:${(t % 60).toFixed(2).padStart(5, '0')}`;
export function makeHud({ $ }) {
  const el = {}, was = {}; for (const k of ['pos', 'of', 'gap', 'goal', 'lap', 'time', 'best', 'map', 'dash', 'bend', 'msg', 'feed', 'pop', 'tow']) el[k] = $(k);
  const text = (k, v) => { if (was[k] !== v) { was[k] = v; el[k].textContent = v; } }, prop = (k, name, v) => { const id = k + name; if (was[id] !== v) { was[id] = v; el[k].style.setProperty(name, v); } }, cls = (k, v) => { const id = k + '.'; if (was[id] !== v) { was[id] = v; el[k].className = v; } };
  const left = { msg: 0, feed: 0, pop: 0 }, up = (k, s) => { left[k] = s; cls(k, (k === 'msg' ? was.kind + ' ' : '') + 'on'); };
  // ---- canvases: sharp at any screen size, everything that stands still is drawn once ----
  const pen = {}; let px = 0, course = null, face = null;
  const paper = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const fit = () => { px = Math.min(devicePixelRatio, 2) * parseFloat(getComputedStyle(document.documentElement).fontSize) / 16; course = face = null; }; addEventListener('resize', fit); fit();
  const size = (k, w, h) => { const c = el[k]; c.width = Math.round(w * px); c.height = Math.round(h * px); c.style.width = w / 16 + 'rem'; c.style.height = h / 16 + 'rem'; const g = pen[k] = c.getContext('2d'); g.scale(px, px); return g; };

  function map(path, at, me, others) {
    if (course?.path !== path) {
      const end = path.lap || path.finish; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i * 5 <= end; i++) { x0 = Math.min(x0, path.x[i]); x1 = Math.max(x1, path.x[i]); z0 = Math.min(z0, path.z[i]); z1 = Math.max(z1, path.z[i]); }
      const [W, H] = path.lap ? [200, 176] : [132, 264], pad = 15, k = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (z1 - z0)), f = s => [pad + (at(path.x, s) - x0) * k, H - pad - (z1 - at(path.z, s)) * k];
      size('map', W, H); const c = paper(el.map.width, el.map.height), g = c.getContext('2d'); g.scale(px, px); g.lineJoin = g.lineCap = 'round'; course = { path, f, c, W, H };
      const line = (w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let s = 0; s <= end; s += 20) g.lineTo(...f(s)); if (path.lap) g.closePath(); g.stroke(); }; line(10, 'rgba(21,23,27,.82)'); line(4, PAPER);
      const [x, y] = f(path.lap ? path.line : path.finish), a = at(path.h, path.lap ? path.line : path.finish); g.translate(x, y); g.rotate(a); for (let i = 0; i < 8; i++) { g.fillStyle = (i + (i > 3)) % 2 ? INK : '#fff'; g.fillRect(-8 + i % 4 * 4, i > 3 ? 0 : -4, 4, 4); }
    }
    const g = pen.map; g.clearRect(0, 0, course.W, course.H); g.drawImage(course.c, 0, 0, course.W, course.H); g.strokeStyle = INK; g.lineWidth = 2;
    const dot = (o, col, r) => { const p = course.f(Math.min(o.s, path.finish)); g.fillStyle = col; g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fill(); g.stroke(); }; for (const o of others) if (!o.out) dot(o, '#fff', 4.6); dot(me, HOT, 7);
  }

  // dash: revs climb to the right, speed under them, gear in the box, nitro along the bottom edge
  const W = 352, H = 168, N = 30, bar = (g, i) => { const x = 30 + i * 10.2, h = 9 + 25 * (i / N) ** 1.7; g.beginPath(); g.moveTo(x, 46); g.lineTo(x + 7.4, 46); g.lineTo(x + 7.4 + h * .22, 46 - h); g.lineTo(x + h * .22, 46 - h); g.fill(); };
  function dash(s) {
    const g = pen.dash && face ? pen.dash : size('dash', W, H);
    if (!face) { face = paper(el.dash.width, el.dash.height); const q = face.getContext('2d'); q.scale(px, px); q.fillStyle = 'rgba(21,23,27,.9)'; q.beginPath(); q.moveTo(26, 0); q.lineTo(W, 0); q.lineTo(W, H); q.lineTo(0, H); q.fill(); for (let i = 0; i < N; i++) { q.fillStyle = i > N * .88 ? 'rgba(232,50,30,.55)' : 'rgba(244,234,214,.2)'; bar(q, i); } q.fillStyle = 'rgba(244,234,214,.2)'; q.fillRect(23, 146, W - 23 - 24, 8); }
    g.clearRect(0, 0, W, H); g.drawImage(face, 0, 0, W, H); const lit = Math.round(Math.min(1, Math.max(0, s.rpm)) * N), hot = s.rpm > .9; for (let i = 0; i < lit; i++) { g.fillStyle = hot || i > N * .88 ? RED : PAPER; bar(g, i); }
    g.fillStyle = s.shift ? HOT : PAPER; g.fillRect(30, 62, 50, 70); g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = `700 ${s.manual ? 52 : 64}px "DIN Condensed"`; g.fillText(s.gear, 55, s.manual ? 125 : 121); if (s.manual) { g.font = '700 13px "DIN Condensed"'; g.fillText('MANUAL', 55, 77); }
    g.fillStyle = '#fff'; g.textAlign = 'right'; g.font = 'italic 900 88px "Avenir Next Condensed"'; g.fillText(s.speed, 268, 130); g.textAlign = 'left'; g.fillStyle = PAPER; g.font = '700 24px "DIN Condensed"'; g.fillText(s.unit, 281, 130);
    if (s.nos > .005) { g.fillStyle = s.burn > .05 ? '#fff' : HOT; g.fillRect(23, 146, (W - 47) * s.nos, 8); }
  }

  return {
    draw(s) {
      text('pos', s.of > 1 ? s.place : ''); text('of', s.of > 1 ? 'of ' + s.of : ''); text('gap', s.gap ? `${s.gap.name}\n${s.gap.m} m ${s.gap.ahead ? 'ahead' : 'behind'}` : ''); text('goal', s.goal || '');
      text('lap', s.laps ? `Lap ${Math.min(s.laps, Math.max(1, s.lap))} of ${s.laps}` : ''); text('time', clock(s.time)); text('best', s.best ? 'Best ' + clock(s.best) : '');
      cls('bend', s.bend ? s.bend > 0 ? 'on rt' : 'on lt' : ''); prop('tow', 'opacity', s.tow > .08 ? 1 : 0); prop('tow', '--v', Math.round(s.tow * 20) * 5 + '%');
      prop('dash', 'opacity', s.inside ? 0 : 1); if (!s.inside) dash(s); map(s.path, s.at, s.me, s.others);
    },
    say(title, sub = '', seconds = 1.6, warn = false) { title = String(title); el.msg.innerHTML = '<b></b><small></small>'; el.msg.firstChild.textContent = title; el.msg.lastChild.textContent = sub; was.kind = /^\d$/.test(title) ? 'num' : warn ? 'warn' : 'word'; was['msg.'] = ''; el.msg.className = ''; void el.msg.offsetWidth; up('msg', seconds); }, // the forced layout restarts the entrance; a few times a race, never per frame
    feed(t, seconds = 3) { text('feed', t); up('feed', seconds); },
    pop(t) { text('pop', t); up('pop', 1.4); },
    tick(dt) { for (const k in left) if (left[k] > 0 && (left[k] -= dt) <= 0) cls(k, k === 'msg' ? was.kind : ''); },
    clear() { for (const k in left) { left[k] = 0; cls(k, k === 'msg' ? was.kind || '' : ''); } text('goal', ''); },
  };
}
