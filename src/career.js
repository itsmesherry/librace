// Career rules: events, medals, money, upgrades. Pure logic, no DOM, so test.js can play it.
import { CARS } from './sim.js';
export const PAR = [125, 129, 120, 127, 117, 120, 106, 114]; // seconds: clean run of each road in a stock IBEX, checked by test.js
export const PRICE = { corvid: 0, ibex: 16000, solenne: 26000, halcyon: 38000, aurelian: 110000 };
export const PARTS = { engine: ['Engine', 'Acceleration and top speed'], tyres: ['Tyres', 'Cornering grip'], brakes: ['Brakes', 'Shorter stops'], nitro: ['Nitro', 'Stronger, lasts longer'] };
export const MAXUP = 3;
const TIER = { corvid: 0, ibex: 1, solenne: 1.3, halcyon: 1.7, aurelian: 3 };
export const upCost = (id, lvl) => Math.round((1500 + PRICE[id] * .06) * (lvl + 1) / 100) * 100;
export function tuned(spec, up = {}, grip = 1) {
  const e = up.engine || 0; return { ...spec, accel: spec.accel * (1 + e * .05), vmax: spec.vmax * (1 + e * .018), gears: spec.gears.map(g => g * (1 + e * .018)), grip: spec.grip * (1 + (up.tyres || 0) * .03) * grip, brake: spec.brake * (1 + (up.brakes || 0) * .06) * (.5 + grip / 2), wet: grip, nitro: up.nitro || 0 };
}
export const rating = (id, up = {}) => TIER[id] + Object.values(up).reduce((a, b) => a + b, 0) / 9; // 0 stock CORVID .. 4.3 maxed AURELIAN

// type, road, mood, name, level 0..2, need = car rating the field is built for, traffic 0 one way 1 two way 2 none
const E = (type, st, mood, name, level, need, pay, o = {}) => ({ type, st, mood, name, level, need, pay, traffic: type === 'trial' ? 2 : 0, police: 1, n: { race: 5, knockout: 5, duel: 1 }[type] || 0, ...o });
export const CHAPTERS = [
  { name: 'SALT AND SUN', stars: 0, events: [
    E('race', 0, 0, 'First Light', -.3, 0, 3000), E('trial', 4, 0, 'Lantern Run', 0, 0, 2500), E('style', 0, 0, 'Show Off', 0, 0, 2500), E('race', 4, 1, 'Cliff Hangers', .5, .2, 3500), E('duel', 0, 1, 'Marlo Vane', .4, .4, 5000, { boss: 'Marlo Vane', car: 'ibex' })] },
  { name: 'THIN AIR', stars: 6, events: [
    E('race', 1, 0, 'Switchback Sprint', .6, .5, 4500), E('knockout', 5, 0, 'Last Out', .2, .6, 5000), E('trial', 1, 1, 'Against the Mountain', 0, .8, 4500), E('race', 5, 2, 'Whiteout', .45, .8, 5500), E('duel', 1, 0, 'Ines Kestrel', .6, 1, 8000, { boss: 'Ines Kestrel', car: 'corvid' })] },
  { name: 'AFTER MIDNIGHT', stars: 14, events: [
    E('race', 2, 0, 'Wet Neon', .55, 1.1, 6500), E('escape', 6, 0, 'Blue Lights', 0, 1.1, 7000, { police: 0 }), E('style', 2, 1, 'City Slide', 0, 1.2, 6000, { k: 1.3 }), E('knockout', 6, 1, 'Dockside Cull', .9, 1.3, 7500), E('duel', 2, 0, 'The Night Clerk', .8, 1.5, 12000, { boss: 'The Night Clerk', car: 'solenne' })] },
  { name: 'OPEN DESERT', stars: 24, events: [
    E('race', 3, 0, 'Heat Haze', .75, 1.6, 9000), E('trial', 7, 0, 'Gorge Against the Clock', 0, 1.7, 8000), E('escape', 3, 1, 'Two States Over', 0, 1.8, 10000, { police: 0 }), E('race', 7, 1, 'Blind Crests', 1.1, 1.9, 10000, { traffic: 1 }), E('duel', 3, 0, 'Dust Magda', 1, 2.1, 16000, { boss: 'Dust Magda', car: 'halcyon' })] },
  { name: 'THE LONG WAY HOME', stars: 36, events: [
    E('knockout', 0, 2, 'Storm Front', .95, 2.3, 12000), E('style', 1, 1, 'Snow Business', 0, 2.3, 12000, { k: 1.5 }), E('escape', 2, 2, 'Every Unit', 0, 2.5, 15000, { police: 0 }), E('race', 5, 1, 'Against the Grain', 1.4, 2.6, 15000, { traffic: 1 }), E('duel', 4, 1, 'The Coastbreaker', 1.3, 2.9, 40000, { boss: 'The Coastbreaker', car: 'aurelian' })] },
];
// One side goal per event, paid once: a reason to drive a known road differently. Measured in the game as me.st.
const GOAL = [['start 1', 'drift 1.5', 'near 4', 'tow 8', 'lead 30'], ['drift 2', 'clean 6', 'clean 3', 'near 5', 'tow 6'], ['near 6', 'lost 2', 'drift 3', 'lead 40', 'clean 5'], ['tow 15', 'drift 2.5', 'lost 2', 'near 8', 'lead 45'], ['clean 5', 'near 6', 'lost 3', 'near 7', 'drift 3']];
CHAPTERS.forEach((c, i) => c.events.forEach((e, j) => { e.id = `${i}.${j}`; const [k, v] = GOAL[i][j].split(' '); e.goal = [k, +v]; }));
export const goalText = ({ goal: [k, v] }) => ({ start: 'Get a perfect start', drift: `Hold one drift for ${v} seconds`, near: `Squeeze past ${v} cars`, tow: `Slipstream for ${v} seconds`, lead: `Lead for ${v} seconds`, clean: `Take ${v} knocks at most`, lost: `Shake off ${v} pursuits` })[k];
export const goalMet = ({ goal: [k, v] }, st) => k === 'clean' ? st.clean <= v : st[k] >= v;
export const TYPES = {
  race: ['Race', 'Beat the pack to the finish. Top three earn a medal.'], trial: ['Time trial', 'Empty grid, just you and the clock. Your best run drives beside you as a ghost.'],
  knockout: ['Knockout', 'At every checkpoint the last car is out. The last three standing earn a medal.'], duel: ['Duel', 'One rival. One road. First across the line.'],
  style: ['Style run', 'Slides and near misses build a chain before time runs out. Bank it by driving straight, lose it in a wreck.'], escape: ['Escape', 'Patrols and roadblocks all the way. Three tickets and it is over.'],
};
export const STYLE = [6000, 14000, 25000];
// What a medal needs: seconds for trials, points for style, tickets for escapes, places otherwise. Index 0 bronze .. 2 gold.
export function targets(ev) {
  if (ev.type === 'trial') { const s = 1.03 - ev.need * .02; return [1.22, 1.1, s].map(k => Math.round(PAR[ev.st] * k)); }
  if (ev.type === 'style') return STYLE.map(v => Math.round(v * (ev.k || 1) / 500) * 500);
  if (ev.type === 'escape') return [2, 1, 0];
  return ev.type === 'duel' ? [0, 0, 1] : [3, 2, 1];
}
export function judge(ev, r) { // r: { place, time, score, tickets, out } -> 0 none .. 3 gold
  if (r.out && ev.type !== 'knockout') return 0; const t = targets(ev), v = { trial: r.time, style: r.score, escape: r.tickets }[ev.type] ?? r.place;
  for (let m = 3; m > 0; m--) if (ev.type === 'style' ? v >= t[m - 1] : v <= t[m - 1]) return m; return 0;
}
export const fresh = () => ({ cash: 2000, own: ['corvid'], up: {}, medals: {}, goals: {} });
export const stars = c => Object.values(c.medals).reduce((a, b) => a + b, 0);
export const open = (c, i) => stars(c) >= CHAPTERS[i].stars;
export function award(c, ev, medal, goal) { // pays in full for a better medal, a quarter for a repeat, and 30% once for the side goal
  const had = c.medals[ev.id] || 0, k = [.12, .55, .75, 1], pay = Math.round(ev.pay * k[medal] * (medal > had || !medal ? 1 : .25) / 50) * 50;
  const extra = goal && !c.goals[ev.id] ? Math.round(ev.pay * .3 / 50) * 50 : 0; if (extra) c.goals[ev.id] = 1;
  c.cash += pay + extra; const before = CHAPTERS.filter((_, i) => open(c, i)).length; c.medals[ev.id] = Math.max(had, medal); return { pay: pay + extra, extra, better: medal > had, opened: CHAPTERS[before] && open(c, before) ? CHAPTERS[before] : null };
}
export function buy(c, id) { if (c.own.includes(id) || c.cash < PRICE[id]) return false; c.cash -= PRICE[id]; c.own.push(id); return true; }
export function upgrade(c, id, part) { const u = c.up[id] ||= {}, l = u[part] || 0, p = upCost(id, l); if (!c.own.includes(id) || l >= MAXUP || c.cash < p) return false; c.cash -= p; u[part] = l + 1; return true; }
export const nextEvent = c => { for (let i = 0; i < CHAPTERS.length; i++) if (open(c, i)) for (const e of CHAPTERS[i].events) if (!c.medals[e.id]) return e; return null; };
export const carById = id => CARS.findIndex(q => q.id === id);
