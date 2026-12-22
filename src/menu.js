// Every screen outside the race. One rule for keyboard and gamepad alike: arrows move to the nearest button that way, Enter presses it, Esc goes back.
export function menus(G) {
  const { $, K, career: C, set, opt, OPTS, STAGES, CARS, sfx } = G, ui = $('ui'); let scr = null, data, chap = 0, sel = 0, car = null, held = 0;
  const n = v => Math.round(v).toLocaleString('en'), hex = q => '#' + q.toString(16).padStart(6, '0'), WORD = ['No medal', 'Bronze', 'Silver', 'Gold'];
  const medal = m => `<i class="md" role="img" aria-label="${WORD[m]}">${[1, 2, 3].map(i => `<s${i <= m ? ' class="f"' : ''}></s>`).join('')}</i>`, purse = (more = '') => `<div class="glass top R purse"><div class="cash">${n(C.cash)} CR</div>${more}</div>`, tally = () => `<div>${K.stars(C)} of 75 stars</div>`;
  const b = (act, html, cls = '') => `<button data-a="${act}" class="${cls}">${html}</button>`, kb = s => s.split(' ').map(k => `<kbd>${k}</kbd>`).join(''), leg = (...a) => `<div class="leg">${a.map(([k, t]) => `<span>${kb(k)}${t}</span>`).join('')}</div>`;
  const vals = (i, up) => { const c = K.tuned(CARS[i], up); return [(c.vmax - 70) / 35, (c.accel - 7) / 6, (c.grip - 15.5) / 7.5, (c.brake - 13) / 10].map(v => Math.max(4, Math.min(1, v) * 100) + '%'); };
  const stats = (i, up) => vals(i, up).map((v, k) => `<div class="st"><span>${['Top speed', 'Acceleration', 'Grip', 'Brakes'][k]}</span><i style="--v:${v}"></i></div>`).join('');
  const nice = s => s.toLowerCase().replace(/\b[a-z]/g, q => q.toUpperCase()); const free = id => C.own.includes(id) || ['halcyon', 'solenne', 'ibex'].includes(id); // quick races lend you the first three cars
  const goal = (ev, m) => { const v = K.targets(ev)[m - 1]; return { trial: () => 'under ' + G.fmt(v), style: () => n(v) + ' points', escape: () => v ? `${v} ticket${v > 1 ? 's' : ''} or fewer` : 'no tickets' }[ev.type]?.() || (ev.type === 'duel' ? 'win' : m === 3 ? 'win' : `${['3rd', '2nd'][m - 1]} or better`); };
  const goals = ev => (ev.type === 'duel' ? [3] : [3, 2, 1]).map(m => `<tr><td>${medal(m)}</td><td>${WORD[m]}: ${goal(ev, m)}</td></tr>`).join('');
  const head = (t, r = purse()) => `<div class="glass top"><h2>${t}</h2></div>${r}`, foot = (a = '', c = '') => `<div class="row W"><div>${b('back', 'Back', 'sub')}${a}</div><div>${c}</div></div>`;
  const KEYS = [['Accelerate', '↑ W', 'RT'], ['Brake, reverse', '↓ S', 'LT'], ['Steer', '← → A D', 'Stick'], ['Nitro', 'Shift', 'X'], ['Handbrake', 'Space', 'A'], ['Camera', 'C', 'Y'], ['Look back', 'B', 'B'], ['Horn', 'H', 'LS'], ['Back on the road', 'R', 'View'], ['Manual gears', 'T', ''], ['Gear down, up', 'Q E', 'LB RB'], ['Music', 'M', ''], ['Pause', 'Esc', 'Menu']];
  const keys = () => `<div class="glass calm pan keys R"><h3>Controls</h3><table><tr><th></th><th>Keyboard</th><th>Gamepad</th></tr>${KEYS.map(([t, k, g]) => `<tr><td>${t}</td><td>${kb(k)}</td><td>${g && kb(g)}</td></tr>`).join('')}</table><p>To drift, tap the handbrake while steering into a bend, then hold the throttle and steer to keep it going.</p></div>`;
  const best = () => { const v = [...C.own].sort((x, y) => K.rating(y, C.up[y]) - K.rating(x, C.up[x]))[0]; return v; };
  const V = {
    home() { const e = K.nextEvent(C), s = K.stars(C); return `<div class="top logo"><h1>COAST<b>BREAKER</b></h1></div>${purse(tally())}<div class="glass pick main">${b('career', `Career<small>${e ? `${s ? 'Next' : 'Start here'}: ${e.name}` : s < 75 ? 'Every event driven. Go for gold.' : 'All gold. Nothing left to prove.'}</small>`)}${b('quick', 'Quick race<small>Any road, any weather, your rules</small>')}${b('garage', 'Garage<small>Cars, paint and upgrades</small>')}${b('settings', 'Settings<small>Sound, picture and controls</small>')}${b('quit', 'Quit')}</div><div class="R">${leg(['↑ ↓', 'Choose'], ['Enter', 'Open'])}</div>`; },
    career() {
      const c = K.CHAPTERS[chap], ok = K.open(C, chap), e = c.events[sel], id = car || best(), r = K.rating(id, C.up[id]), gap = r - e.need, own = CARS[K.carById(id)];
      return head('Career', purse(tally())) + `<div class="glass route W">${K.CHAPTERS.map((q, i) => b('chap:' + i, `<i>${i + 1}</i><span>${q.name}<small>${K.open(C, i) ? q.events.reduce((a, x) => a + (C.medals[x.id] || 0), 0) + ' of 15 stars' : `Opens at ${q.stars} stars`}</small></span>`, (i === chap ? 'on' : '') + (K.open(C, i) ? '' : ' no'))).join('')}</div>
      <div class="glass calm pick evs">${c.events.map((x, i) => b('ev:' + i, `${medal(C.medals[x.id] || 0)}<span>${x.name}<small>${nice(STAGES[x.st].name)}</small></span><em>${K.TYPES[x.type][0]}</em>`, 'ev ' + (i === sel ? 'on' : '') + (ok ? '' : ' no'))).join('')}</div>
      <div class="glass calm pan R"><h3>${e.name}</h3><p>${K.TYPES[e.type][1]}</p><table>${goals(e)}</table><p>Bonus: ${K.goalText(e).toLowerCase()}${C.goals?.[e.id] ? ' (won)' : `, +${n(Math.round(e.pay * .3 / 50) * 50)} CR`}</p><p>${nice(STAGES[e.st].name)}, ${(G.moods(e.st)[e.mood] || G.moods(e.st)[0]).name.toLowerCase()}.<br>Gold pays ${n(e.pay)} CR.</p>${b('car', `<span>Car: ${own.name}</span>${C.own.length > 1 ? '<span class="o">Change</span>' : ''}`, 'sub')}${['race', 'duel', 'knockout'].includes(e.type) ? `<p>${gap > .4 ? 'Your car is faster than this field.' : gap > -.4 ? 'Your car suits this field.' : 'Your car is slower than this field. Upgrade it in the garage.'}</p>` : ''}</div>` + foot(b('garage', 'Garage', 'sub'), ok ? b('go', 'DRIVE', 'go') : `<div class="note">Earn ${K.CHAPTERS[chap].stars - K.stars(C)} more stars to open this chapter</div>`);
    },
    garage() {
      const c = CARS[G.car], id = c.id, own = C.own.includes(id), up = C.up[id] || {}, short = K.PRICE[id] - C.cash;
      return head('Garage') + `<div class="glass calm pick menu">${CARS.map((q, i) => b('pick:' + i, `${q.name}<small>${C.own.includes(q.id) ? `Yours, rating ${(K.rating(q.id, C.up[q.id]) * 10 + 10).toFixed(0)}` : `For sale, ${n(K.PRICE[q.id])} CR`}</small>`, i === G.car ? 'on' : '')).join('')}</div>
      <div class="glass calm pan R"><h3>${c.name}</h3><p>${c.tag}</p><div>${stats(G.car, up)}</div><div class="sw">${G.COLORS.map((q, i) => `<button data-a="paint:${q}" aria-label="${['Red', 'Yellow', 'Blue', 'Green', 'White', 'Black', 'Purple'][i] || hex(q)} paint" class="${q === G.paint ? 'on' : ''}" style="--c:${hex(q)}"></button>`).join('')}</div>${b('finish', `<span>Paint finish</span><span class="o">${nice(G.store.finish || 'gloss')}</span>`, 'sub')}
      ${own ? `<div class="pick ups">${Object.entries(K.PARTS).map(([k, [name, what]]) => { const l = up[k] || 0, p = K.upCost(id, l); return b('up:' + k, `<span>${name}</span><span class="pip" role="img" aria-label="Level ${l} of ${K.MAXUP}">${[0, 1, 2].map(i => `<u${i < l ? ' class="f"' : ''}></u>`).join('')}</span><em>${l < K.MAXUP ? n(p) + ' CR' : 'Full'}</em><small>${what}</small>`, 'up ' + (l < K.MAXUP && C.cash >= p ? '' : 'no')); }).join('')}</div>` : b('buy', short > 0 ? `<span>Costs ${n(K.PRICE[id])} CR</span><span>${n(short)} short</span>` : `<span>Buy this car</span><span class="o">${n(K.PRICE[id])} CR</span>`, 'sub' + (short > 0 ? ' no' : ''))}</div>` + foot('', '<div class="leg">Drag to turn the car</div>');
    },
    quick() {
      const m = G.moods(G.stage), s = STAGES[G.stage], c = CARS[G.car], rec = G.best(), lock = !free(c.id);
      return head('Quick race') + `<div class="glass calm menu"><div class="cap">${kb('↑ ↓')} Road</div><div class="pick">${STAGES.map((q, i) => b('road:' + i, q.name, i === G.stage ? 'on' : '')).join('')}</div></div>
      <div class="glass calm pan R"><div class="cap" style="padding:0">${kb('← →')} Car</div><div class="pick ups">${CARS.map((q, i) => b('pick:' + i, q.name + (free(q.id) ? '' : '<small>Not yours yet</small>'), (i === G.car ? 'on' : '') + (free(q.id) ? '' : ' no'))).join('')}</div><div>${stats(G.car, C.up[c.id])}</div><p>${s.tag}.<br>${G.miles}${rec ? ', your best ' + G.fmt(rec) : ', no time set yet'}</p></div>
      <div class="row W"><div>${b('back', 'Back', 'sub')}<div class="opts">${Object.entries(OPTS).map(([k, [name, v]], i) => b('opt:' + k, `<kbd>${i + 1}</kbd>${name}<b>${v[opt[k]]}</b>`)).join('')}${b('mood', `<kbd>7</kbd>Weather<b>${(m[G.mood] || m[0]).name}</b>`)}</div></div>${lock ? '<div class="note">Buy this car in the garage first</div>' : b('go', 'DRIVE', 'go')}</div>`;
    },
    settings() {
      const v = k => `<b><span class="bar" style="--v:${set[k] * 10}%"></span>${set[k] * 10}%</b>`, row = (k, name, val) => b('set:' + k, `<span>${name}</span>${val}`), pickv = (k, a) => `<b>${a[set[k]]}</b>`;
      return head('Settings', '') + `<div class="glass calm pick set">${row('master', 'Master volume', v('master'))}${row('music', 'Music', v('music'))}${row('sfx', 'Engine and effects', v('sfx'))}${row('shake', 'Camera shake', v('shake'))}${row('quality', 'Picture', pickv('quality', ['Smoother', 'Balanced', 'Sharper']))}${row('kmh', 'Speed in', pickv('kmh', ['mph', 'km/h']))}${row('flash', 'Police flash on screen', pickv('flash', ['Off', 'On']))}${row('rumble', 'Gamepad rumble', pickv('rumble', ['Off', 'On']))}${b('opt:assist', `<span>${OPTS.assist[0]}</span><b>${OPTS.assist[1][opt.assist]}</b>`)}${b('opt:brake', `<span>${OPTS.brake[0]}</span><b>${OPTS.brake[1][opt.brake]}</b>`)}</div>${keys()}` + foot('', leg(['← →', 'Change'], ['Esc', 'Back']));
    },
    pause: () => head('Paused', '') + `<div class="glass pick menu">${b('resume', 'Resume')}${b('restart', 'Restart')}${b('photo', 'Photo mode')}${b('settings', 'Settings')}${b('leave', G.rule.id ? 'Back to career' : 'Main menu')}${b('quit', 'Quit game')}</div>${keys()}`,
    end() {
      const e = data.ev, p = data.pay, m = data.medal, up = K.nextEvent(C);
      return `<div class="glass top"><h2>${data.title}</h2></div>${p ? `<div class="glass top R purse"><div class="cash o">+${n(p.pay)} CR</div><div>${n(C.cash)} CR in all</div></div>` : ''}
      <div class="glass pick menu">${m || e ? `<div class="cap">${medal(m)}<div>${m ? WORD[m] : 'No medal'}${e && m < 3 ? `. ${WORD[e.type === 'duel' ? 3 : m + 1]}: ${goal(e, e.type === 'duel' ? 3 : m + 1)}` : ''}</div>${p?.opened ? `<h3 class="o" style="margin-top:.5rem">${p.opened.name} is open</h3>` : ''}</div>` : ''}${e && m && up ? b('next', `Next: ${up.name}`) : ''}${b('restart', e ? 'Drive it again' : 'Race again')}${b('leave', e ? 'Back to career' : 'Main menu')}</div>
      <div class="glass calm pan R" style="width:auto">${data.order ? `<table class="res">${data.order.map((o, i) => `<tr class="${o.me ? 'me' : ''}"><td>${i + 1}</td><td>${o.name}</td><td>${o.car}</td><td>${o.out ? 'Out' : G.fmt(o.t)}</td></tr>`).join('')}</table>` : ''}<table class="res">${data.rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table></div>`;
    },
    photo: () => `<div class="row W">${leg(['← → ↑ ↓', 'or drag to move'], ['Scroll', 'to zoom'], ['Esc', 'Done'])}<div>${b('save', 'Save photo', 'sub')}${b('unsnap', 'Done', 'sub')}</div></div>`,
  };
  const carNow = () => { const i = K.carById(car || best()); if (i !== G.car) G.pickCar(i); };
  let born = [0, 0]; // where the control that opened this screen was: panels grow out of it
  // The pills glide: each remembers where it last was in its panel, and the new one starts from there.
  let spots = {}; const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function slide(fresh) {
    const next = {}; for (const e of ui.querySelectorAll('.pick>.on,.route .on,button:focus')) {
      const f = e === document.activeElement, q = e.closest('.route') ? e.querySelector('span') : e, box = e.parentElement, k = (f ? 'f' : 'o') + e.dataset.a.split(':')[0], p = box.getBoundingClientRect(), r = q.getBoundingClientRect(), n = next[f ? 'f' : k] = { box: box.className, x: r.x - p.x, y: r.y - p.y, w: r.width, h: r.height }, o = spots[f ? 'f' : k] || (f ? spots[k.replace('f', 'o')] : null);
      if (!fresh && !calm.matches && o?.box === n.box && (o.x !== n.x || o.y !== n.y) && /pick|route/.test(n.box)) q.animate([{ inset: 'auto', left: o.x - n.x + 'px', top: o.y - n.y + 'px', width: o.w + 'px', height: o.h + 'px' }, { inset: 'auto', left: 0, top: 0, width: n.w + 'px', height: n.h + 'px' }], { duration: 260, easing: 'cubic-bezier(.3,1.25,.5,1)', pseudoElement: '::before' });
    } spots = next;
  }
  // Liquid Glass: near its rim a pane bends the picture behind it like a lens. One displacement map per pane size, R and G hold how far to look inwards.
  const made = {}, lensSvg = document.body.appendChild(document.createElement('div')); lensSvg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  function lens() {
    for (const e of ui.querySelectorAll('.glass,.sub,.leg,.note,.opts button,.go')) {
      if (e.matches('.calm,.pan .sub')) continue; /* the big list panes cost the most and show it least */ const w = e.offsetWidth, h = e.offsetHeight, rad = Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, w / 2, h / 2), id = `lens${w}_${h}_${rad | 0}`; if (!w || !h) continue;
      if (!made[id]) {
        const c = document.createElement('canvas'), W = c.width = w >> 1, H = c.height = h >> 1, x = c.getContext('2d'), m = x.createImageData(W, H), rim = Math.min(26, h * .42), bend = Math.min(64, h * .8);
        for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { // distance and direction to the rounded edge
          const px = i * 2 + 1 - w / 2, py = j * 2 + 1 - h / 2, qx = Math.abs(px) - w / 2 + rad, qy = Math.abs(py) - h / 2 + rad, ax = Math.max(qx, 0), ay = Math.max(qy, 0), l = Math.hypot(ax, ay), d = rad - l - Math.min(Math.max(qx, qy), 0), k = Math.max(0, 1 - d / rim) ** 2.2, nx = l ? ax / l : qx > qy ? 1 : 0, ny = l ? ay / l : qx > qy ? 0 : 1, o = (j * W + i) * 4;
          m.data[o] = 128 - 127 * k * nx * Math.sign(px); m.data[o + 1] = 128 - 127 * k * ny * Math.sign(py); m.data[o + 2] = 128; m.data[o + 3] = 255;
        }
        x.putImageData(m, 0, 0); made[id] = 1; lensSvg.insertAdjacentHTML('beforeend', `<svg><filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" scale="${bend}" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`);
      }
      e.style.setProperty('--lens', `url(#${id})`);
    }
  }
  addEventListener('resize', lens);
  function draw(fresh) { if (!scr) return; const keep = document.activeElement?.dataset?.a; ui.innerHTML = `<div class="scr ${scr === 'photo' ? 'shot' : scr} ${fresh ? 'in' : ''}">${V[scr]()}</div>`; (keep && ui.querySelector(`[data-a="${keep}"]`) || ui.querySelector('.go') || ui.querySelector('.on') || ui.querySelector('button'))?.focus({ focusVisible: true }); slide(fresh); const l = STAGES[G.stage].id; document.body.classList.toggle('day', !!{ coast: [1], pass: [0, 1], mesa: [0] }[l]?.includes(G.mood)); if (fresh) for (const e of ui.firstChild.children) { const p = e.getBoundingClientRect(); e.style.transformOrigin = `${born[0] - p.x}px ${born[1] - p.y}px`; } lens(); }
  function show(s, d) { scr = s; data = d ?? (s === 'settings' ? data : undefined); if (!s) { ui.innerHTML = ''; return; } if (s === 'career') { const e = K.nextEvent(C); if (e && !d?.stay) { const [i, j] = e.id.split('.'); chap = +i; sel = +j; } carNow(); } const by = document.activeElement?.closest?.('#ui button')?.getBoundingClientRect(); born = by ? [by.x + by.width / 2, by.y + by.height / 2] : [innerWidth / 2, innerHeight / 2]; if (document.activeElement && ui.contains(document.activeElement)) document.activeElement.blur(); draw(1); }
  let from = 'home'; // where Settings and Garage return to
  const back = () => { if (scr === 'settings' || scr === 'garage') { const f = from; from = 'home'; if (scr === 'garage') { const id = CARS[G.car].id; if (C.own.includes(id)) car = id; } show(f); } else if (scr === 'pause') G.resume(); else if (scr === 'photo') G.snapEnd(); else if (scr === 'end') A.leave(); else if (scr !== 'home') show('home'); };
  const adjust = (k, d) => { const max = ['master', 'music', 'sfx', 'shake'].includes(k) ? 10 : k === 'quality' ? 2 : 1; set[k] = d ? Math.max(0, Math.min(max, set[k] + d)) : (set[k] + 1) % (max + 1); G.save(); G.volumes(); if (k === 'quality') G.resize(); };
  const A = {
    career: () => show('career'), quick: () => show('quick'), garage: () => { from = scr; show('garage'); }, settings: () => { from = scr; show('settings'); }, quit: () => window.close(), back,
    chap: i => { chap = +i; sel = 0; draw(); }, ev: i => { if (+i === sel) A.go(); else { sel = +i; draw(); } }, car: () => { const i = C.own.indexOf(car || best()); car = C.own[(i + 1) % C.own.length]; carNow(); draw(); },
    go: () => { if (scr === 'career') { if (K.open(C, chap)) { carNow(); G.drive(K.CHAPTERS[chap].events[sel]); } } else if (free(CARS[G.car].id)) { ui.firstChild.classList.remove('quick'); /* the loading plate may cover the menu now */ G.drive(); } },
    pick: i => G.pickCar(+i), paint: q => G.pickCar(G.car, +q), finish: () => { const f = ['gloss', 'metallic', 'pearl', 'matte']; G.store.finish = f[(f.indexOf(G.store.finish || 'gloss') + 1) % 4]; G.pickCar(G.car, G.paint); },
    buy: () => { if (K.buy(C, CARS[G.car].id)) { sfx.unlock?.(); G.save(); draw(); } }, up: k => { if (K.upgrade(C, CARS[G.car].id, k)) { sfx.cash?.(); G.save(); draw(); } },
    road: i => { if (+i !== G.stage) G.pickStage(+i); }, opt: k => { if (scr === 'settings') { opt[k] = +!opt[k]; G.store.opt = opt; G.save(); draw(); } else G.setOpt(k); }, mood: () => G.pickStage(G.stage, (G.mood + 1) % G.moods(G.stage).length), set: k => { adjust(k); draw(); },
    resume: () => G.resume(), restart: () => G.restart(), photo: () => G.snap(), save: () => G.savePhoto(), unsnap: () => G.snapEnd(), leave: () => { const id = G.rule.id; G.toMenu(id ? 'career' : 'home'); if (id && !C.medals[id]) { [chap, sel] = id.split('.').map(Number); draw(); } }, next: () => { const e = K.nextEvent(C); carNow(); G.drive(e); },
  };
  ui.addEventListener('focusin', e => { const k = e.target.dataset.a?.split(':'); if (scr !== 'garage') return; const id = CARS[G.car].id, up = C.up[id] || {}, w = k?.[0] === 'up' && (up[k[1]] || 0) < K.MAXUP ? vals(G.car, { ...up, [k[1]]: (up[k[1]] || 0) + 1 }) : []; ui.querySelectorAll('.st i').forEach((q, i) => q.style.setProperty('--w', w[i] || 0)); }); // the yellow end of a bar is what this upgrade adds
  document.addEventListener('click', e => { const a = e.target.closest?.('[data-a]')?.dataset.a; if (!a) return; const [k, v] = a.split(':'); sfx.click(); A[k](v); });
  function move(dx, dy) { // nearest button in that direction, sideways distance counting double
    const cur = document.activeElement, all = [...ui.querySelectorAll('button')]; if (!ui.contains(cur)) return all[0]?.focus({ focusVisible: true }); const k = cur.dataset.a.split(':'); if (dx && k[0] === 'set') { adjust(k[1], dx); sfx.click(); return draw(); }
    const q = cur.getBoundingClientRect(), cx = q.x + q.width / 2, cy = q.y + q.height / 2; let hit = null, bd = 1e9; for (const o of all) if (o !== cur) { const p = o.getBoundingClientRect(), x = Math.max(p.x - cx, 0, cx - p.right) * Math.sign(p.x + p.width / 2 - cx), y = Math.max(p.y - cy, 0, cy - p.bottom) * Math.sign(p.y + p.height / 2 - cy), f = dx ? x * dx : y * dy, s = Math.abs(dx ? y : x); if (f > 2 && f + s * 2 < bd) { bd = f + s * 2; hit = o; } }
    if (hit) { hit.focus({ focusVisible: true }); slide(); sfx.click(); }
  }
  function dir(dx, dy) { if (scr === 'quick') { if (dx) { let i = G.car; do i = (i + dx + CARS.length) % CARS.length; while (!free(CARS[i].id)); G.pickCar(i); } else G.pickStage((G.stage + dy + STAGES.length) % STAGES.length); sfx.click(); } else if (scr !== 'photo') move(dx, dy); }
  const D = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };
  let was = [];
  // First drives: one key at a time, each shown until it is used or has been up a while. store.taught counts the ones done.
  const TEACH = [[/ArrowUp|KeyW/, 7, [['↑', 'Go'], ['↓', 'Brake'], ['← →', 'Steer']], [['RT', 'Go'], ['LT', 'Brake'], ['Stick', 'Steer']]], [/Shift/, 2, [['Shift', 'Nitro. Near misses refill it']], [['X', 'Nitro. Near misses refill it']]], [/Space/, 0, [['Space', 'Handbrake. Tap it in a bend to slide']], [['A', 'Handbrake. Tap it in a bend to slide']]], [/KeyC/, 3, [['C', 'Change the camera']], [['Y', 'Change the camera']]], [/KeyR/, 8, [['R', 'Stuck? Back on the road']], [['View', 'Stuck? Back on the road']]]], hint = $('hint'); let used = '', age = -1, on = '';
  function teach(g, dt) {
    const i = G.store.taught ??= K.stars(C) ? TEACH.length : 0, t = TEACH[i], live = !scr && t && /count|race/.test(G.mode); let now = ''; if (live) {
      if (G.mode === 'race') age += dt; if ((used.match(t[0]) || g?.buttons[t[1]]?.value > .5) && (i || age > 3) || age > 10) { G.store.taught++; G.save(); age = -5; } else if (age >= 0 || !i) now = i + (g ? 'g' : 'k');
    } else if (!scr && !live) age = -1; used = ''; if (now !== on) { on = now; hint.innerHTML = now ? t[g ? 3 : 2].map(([k, s]) => `<span>${kb(k)}${s}</span>`).join('') : ''; }
  }
  addEventListener('keydown', e => { used = e.code; });
  return {
    show, draw, get screen() { return scr; },
    key(c, e) { if (!scr) return false; if (c === 'Escape' || c === 'KeyP' && scr === 'pause') back(); else if (D[c]) { e.preventDefault(); dir(...D[c]); } else if (scr === 'quick' && /^Digit[1-7]$/.test(c)) c === 'Digit7' ? A.mood() : A.opt(Object.keys(OPTS)[c[5] - 1]); else if (scr === 'quick' && c === 'Enter' && !document.activeElement?.dataset?.a?.match(/^(back|opt|mood)/)) { e.preventDefault(); A.go(); } return true; },
    pad(g, dt) { teach(g, dt); if (!g || !scr) { was = g ? g.buttons.map(q => q.value > .5) : []; return; } const now = g.buttons.map(q => q.value > .5), hit = i => now[i] && !was[i], x = Math.abs(g.axes[0]) > .6 ? Math.sign(g.axes[0]) : now[15] - now[14] || 0, y = Math.abs(g.axes[1]) > .6 ? Math.sign(g.axes[1]) : now[13] - now[12] || 0; held -= dt; if (!x && !y) held = 0; else if (held <= 0) { held = .24; dir(x, x ? 0 : y); } if (hit(0)) (scr === 'quick' ? A.go() : document.activeElement?.click()); if (hit(3) && scr === 'quick') A.mood(); if (hit(2) && scr === 'quick') A.opt('kind'); if (hit(1) || hit(9) && scr === 'pause') back(); was = now; },
  };
}

// ---- dials, painted by game.js every other frame. The faces never change, so they are drawn once and copied. No blur: tint, rim and highlight only. ----
const INK = '#10141c', HOT = '#ff5a3c', A = 2.35, Z = 4.7, plate = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c; }; let face;
export function gauge(x, rpm, nos, burn, speed, unit, gear, shift, manual) {
  const ring = (g, r, w, a, b, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(290, 290, r, A + Z * a, A + Z * b); g.stroke(); };
  face ||= plate(580, 580, g => {
    const disc = (cx, cy, r, fill, lit) => { g.fillStyle = fill; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); const s = g.createLinearGradient(0, cy - r, 0, cy + r); s.addColorStop(0, `rgba(255,255,255,${lit})`); s.addColorStop(.35, 'rgba(255,255,255,.2)'); s.addColorStop(.8, 'rgba(255,255,255,.14)'); s.addColorStop(1, 'rgba(255,255,255,.38)'); g.strokeStyle = s; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r - 2, 0, 7); g.stroke(); };
    disc(290, 290, 286, matchMedia('(prefers-reduced-transparency: reduce)').matches ? '#1b212c' : 'rgba(15,20,30,.62)', .8); const s = g.createLinearGradient(0, 8, 0, 150); s.addColorStop(0, 'rgba(255,255,255,.2)'); s.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = s; g.beginPath(); g.arc(290, 290, 282, 0, 7); g.fill();
    g.lineCap = 'round'; ring(g, 256, 16, 0, 1, 'rgba(255,255,255,.16)'); ring(g, 219, 12, .9, 1, HOT); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 30px system-ui';
    for (let i = 0; i <= 32; i++) { const a = A + Z * i / 32, c = Math.cos(a), n = Math.sin(a), big = i % 4 === 0; g.strokeStyle = big ? '#fff' : 'rgba(255,255,255,.5)'; g.fillStyle = '#fff'; g.lineWidth = big ? 6 : 3; g.beginPath(); g.moveTo(290 + c * 226, 290 + n * 226); g.lineTo(290 + c * (big ? 202 : 214), 290 + n * (big ? 202 : 214)); g.stroke(); if (big) g.fillText(i / 4, 290 + c * 173, 291 + n * 173); }
    disc(290, 482, 56, 'rgba(255,255,255,.16)', .7);
  });
  x.clearRect(0, 0, 580, 580); x.drawImage(face, 0, 0); x.lineCap = 'round'; if (nos > .005) ring(x, 256, 16, 0, nos, burn ? '#fff' : '#7fdcff');
  const a = A + Z * Math.min(1, Math.max(0, rpm)), c = Math.cos(a), s = Math.sin(a); x.strokeStyle = rpm > .9 ? HOT : '#ff7a3d'; x.lineWidth = 11; x.beginPath(); x.moveTo(290 + c * 138, 290 + s * 138); x.lineTo(290 + c * 224, 290 + s * 224); x.stroke();
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.font = '700 122px system-ui'; x.fillText(speed, 290, 288); x.font = '600 28px system-ui'; x.fillText(manual ? unit + ', manual' : unit, 290, 374); x.fillStyle = shift ? '#ff7a3d' : '#fff'; x.font = '700 62px system-ui'; x.fillText(gear, 290, 485);
}
let road;
export function strip(m, path, at, me, others, cop) { // others: rivals still in; cop: the patrol on your tail, or null
  if (road?.p !== path) {
    let a = 1e9, b = -1e9; for (const v of path.x) { a = Math.min(a, v); b = Math.max(b, v); } const sc = Math.min(456 / -path.z[path.n - 1], 220 / (b - a)), f = s => [150 + (at(path.x, s) - (a + b) / 2) * sc, 498 + at(path.z, s) * sc];
    road = { p: path, f, c: plate(300, 540, g => { g.lineJoin = g.lineCap = 'round'; for (const [w, col] of [[20, 'rgba(8,11,17,.6)'], [9, '#fff']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let s = 0; s <= path.finish; s += 40) g.lineTo(...f(s)); g.stroke(); } const [x, y] = f(path.finish); for (let i = 0; i < 8; i++) { g.fillStyle = (i + (i > 3)) % 2 ? INK : '#fff'; g.fillRect(x - 20 + i % 4 * 10, y - 10 + (i > 3) * 10, 10, 10); } }) };
  }
  m.clearRect(0, 0, 300, 540); m.drawImage(road.c, 0, 0); const dot = (e, col, r) => { const [x, y] = road.f(Math.min(e.s, path.finish)); m.fillStyle = col; m.beginPath(); m.arc(x, y, r, 0, 7); m.fill(); m.stroke(); }; m.strokeStyle = INK; m.lineWidth = 4;
  for (const q of others) if (!q.out) dot(q, '#ffd15c', 10); if (cop) dot(cop, '#58a6ff', 12); dot(me, '#ff6a2b', 15);
}
