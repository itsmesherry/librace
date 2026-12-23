// Career rules: events, medals, money, upgrades. Pure logic, no DOM, so test.js can play it.
import { CARS } from './sim.js';
export const PAR = [125, 129, 120, 127, 117, 120, 106, 114, 128, 150, 131, 140, 124, 129, 120, 127, 117, 121, 105, 114, 127, 150, 130, 140, 249, 255]; // seconds: clean run of each road in a stock IBEX, of each circuit in the formula car, checked by test.js
export const PRICE = { corvid: 0, ibex: 16000, solenne: 26000, halcyon: 38000, aurelian: 110000 }; // the formula car is lent, never sold
export const PARTS = { engine: ['Engine', 'Acceleration and top speed'], tyres: ['Tyres', 'Cornering grip'], brakes: ['Brakes', 'Shorter stops'], nitro: ['Nitro', 'Stronger, lasts longer'] };
export const MAXUP = 5;
const TIER = { corvid: 0, ibex: 1, solenne: 1.3, halcyon: 1.7, aurelian: 3, formula: 6 };
export const upCost = (id, lvl) => Math.round((1500 + (PRICE[id] || 0) * .06) * (lvl + 1) / 100) * 100;
export function tuned(spec, up = {}, grip = 1) {
  const e = up.engine || 0; return { ...spec, accel: spec.accel * (1 + e * .05), vmax: spec.vmax * (1 + e * .018), gears: spec.gears.map(g => g * (1 + e * .018)), grip: spec.grip * (1 + (up.tyres || 0) * .03) * grip, brake: spec.brake * (1 + (up.brakes || 0) * .06) * (.5 + grip / 2), wet: grip, nitro: up.nitro || 0 };
}
export const rating = (id, up = {}) => TIER[id] + Object.values(up).reduce((a, b) => a + b, 0) / 9; // 0 stock CORVID .. 5.2 maxed AURELIAN

// type, road, mood, name, level (0 fair .. 2 brutal), need = car rating the field is built for, pay, side goal, options.
// traffic: 0 one way, 1 two way, 2 none. Roads 12 and up are roads 0 to 11 driven the other way. n: rivals.
const FIELD = { race: 5, knockout: 5, hunt: 5, cup: 5, duel: 1 };
const E = (type, st, mood, name, level, need, pay, goal, o = {}) => ({ type, st, mood, name, level, need, pay, goal: [goal.split(' ')[0], +goal.split(' ')[1]], traffic: type === 'trial' || type === 'speed' ? 2 : 0, n: FIELD[type] || 0, ...o });
const boss = (name, car) => ({ boss: name, car }), CUP = (...rounds) => ({ rounds }), GP = { formula: 1, traffic: 2 }; // everyone drives the open-wheel car
export const CHAPTERS = [
  { name: 'SALT AND SUN', stars: 0, events: [
    E('race', 0, 0, 'First Light', 0, 0, 3000, 'start 1'), E('trial', 4, 0, 'Lantern Run', 0, 0, 2500, 'drift 1.5'), E('style', 0, 0, 'Show Off', 0, 0, 2500, 'near 4'), E('race', 4, 1, 'Cliff Hangers', .3, .2, 3500, 'tow 8'), E('duel', 0, 1, 'Marlo Vane', .4, .4, 5000, 'lead 30', boss('Marlo Vane', 'ibex'))] },
  { name: 'THIN AIR', stars: 6, events: [
    E('race', 1, 0, 'Switchback Sprint', .4, .5, 4500, 'drift 2'), E('knockout', 5, 0, 'Last Out', .4, .6, 5000, 'clean 6'), E('trial', 1, 1, 'Against the Mountain', 0, .8, 4500, 'clean 3'), E('race', 5, 2, 'Whiteout', .5, .8, 5500, 'near 5'), E('duel', 1, 0, 'Ines Kestrel', .6, 1, 8000, 'tow 6', boss('Ines Kestrel', 'corvid'))] },
  { name: 'AFTER MIDNIGHT', stars: 14, events: [
    E('race', 2, 0, 'Wet Neon', .6, 1.1, 6500, 'near 6'), E('hunt', 6, 0, 'Tail Lights', .5, 1.1, 7000, 'nitro 10'), E('style', 2, 1, 'City Slide', 0, 1.2, 6000, 'drift 3', { k: 1.3 }), E('knockout', 6, 1, 'Dockside Cull', .7, 1.3, 7500, 'lead 40'), E('duel', 2, 0, 'The Night Clerk', .8, 1.5, 12000, 'clean 5', boss('The Night Clerk', 'solenne'))] },
  { name: 'OPEN DESERT', stars: 24, events: [
    E('race', 3, 0, 'Heat Haze', .7, 1.6, 9000, 'tow 15'), E('trial', 7, 0, 'Gorge Against the Clock', 0, 1.7, 8000, 'drift 2.5'), E('speed', 3, 1, 'Two States Over', 0, 1.8, 10000, 'nitro 14'), E('race', 7, 1, 'Blind Crests', .8, 1.9, 10000, 'near 8', { traffic: 1 }), E('duel', 3, 0, 'Dust Magda', .84, 2.1, 16000, 'lead 45', boss('Dust Magda', 'halcyon'))] },
  { name: 'THE LONG WAY HOME', stars: 36, events: [
    E('knockout', 0, 2, 'Storm Front', .8, 2.3, 12000, 'clean 5'), E('style', 1, 1, 'Snow Business', 0, 2.3, 12000, 'near 6', { k: 1.5 }), E('hunt', 2, 2, 'Every Second', .57, 2.5, 15000, 'nitro 14'), E('race', 5, 1, 'Against the Grain', .51, 2.6, 15000, 'near 7', { traffic: 1 }), E('duel', 4, 1, 'The Coastbreaker', .62, 2.9, 40000, 'drift 3', boss('The Coastbreaker', 'aurelian'))] },
  { name: 'TALL TIMBER', stars: 48, events: [
    E('race', 8, 0, 'Under the Firs', .53, 3.1, 16000, 'lead 30'), E('trial', 8, 1, 'Sawmill Mile', 0, 3.1, 14000, 'drift 3'), E('hunt', 13, 4, 'Moss and Rain', .59, 3.2, 17000, 'near 6'), E('style', 20, 0, 'Loose Ends', 0, 3.2, 15000, 'air 1', { k: 1.7 }), E('cup', 8, 2, 'Woodland Cup', .49, 3.3, 34000, 'start 1', CUP([8, 2], [1, 4], [20, 1])), E('duel', 8, 3, 'Hollis Fenn', .65, 3.4, 26000, 'clean 4', boss('Hollis Fenn', 'ibex'))] },
  { name: 'WHITE NOISE', stars: 60, events: [
    E('speed', 9, 0, 'Flat Out', 0, 3.4, 18000, 'nitro 16'), E('race', 9, 1, 'No Horizon', .54, 3.5, 19000, 'tow 20'), E('knockout', 15, 2, 'Grit', .54, 3.6, 20000, 'lead 40'), E('trial', 21, 0, 'Mirage', 0, 3.6, 18000, 'drift 2'), E('cup', 9, 2, 'Basin Cup', .51, 3.7, 40000, 'clean 6', CUP([9, 2], [19, 1], [3, 3])), E('duel', 21, 3, 'Sefa Lune', .66, 3.8, 32000, 'tow 10', boss('Sefa Lune', 'halcyon'))] },
  { name: 'VERTICAL CITY', stars: 72, events: [
    E('race', 10, 0, 'Stacked', .55, 3.9, 22000, 'near 8'), E('hunt', 14, 1, 'Red Shift', .61, 3.9, 23000, 'nitro 16'), E('style', 22, 1, 'Concrete Ballet', 0, 4, 21000, 'drift 3.5', { k: 2 }), E('knockout', 18, 3, 'Last Tram', .56, 4.1, 24000, 'clean 4'), E('cup', 10, 2, 'Skyline Cup', .52, 4.2, 48000, 'lead 60', CUP([10, 2], [6, 1], [22, 0])), E('duel', 10, 1, 'Vesper Quill', .68, 4.2, 38000, 'start 1', boss('Vesper Quill', 'solenne'))] },
  { name: 'THE CORNICHE', stars: 84, events: [
    E('race', 11, 0, 'Terraces', .56, 4.3, 26000, 'lead 45'), E('trial', 11, 1, 'Postcard', 0, 4.3, 24000, 'clean 2'), E('race', 23, 2, 'Rockfall', .57, 4.4, 28000, 'near 8', { traffic: 1 }), E('speed', 12, 1, 'Sea Level', 0, 4.4, 26000, 'nitro 18'), E('cup', 11, 1, 'Riviera Cup', .43, 4.5, 56000, 'drift 3.5', CUP([11, 1], [16, 0], [23, 0])), E('duel', 23, 3, 'Aurelio Sant', .48, 4.6, 46000, 'tow 8', boss('Aurelio Sant', 'aurelian'))] },
  { name: 'EVERY ROAD AT ONCE', stars: 96, events: [
    E('hunt', 17, 1, 'Cold Start', .54, 4.7, 32000, 'near 8'), E('knockout', 20, 3, 'Night Shift', .48, 4.8, 34000, 'lead 45'), E('style', 23, 1, 'Encore', 0, 4.8, 32000, 'drift 4', { k: 2.4 }), E('race', 19, 0, 'The Hard Way', .48, 4.9, 38000, 'clean 3', { traffic: 1 }), E('cup', 0, 0, 'Grand Tour', .28, 5, 90000, 'start 1', CUP([0, 0], [8, 0], [10, 0], [9, 1], [11, 0])), E('duel', 16, 2, 'The Cartographer', .5, 5.1, 120000, 'lead 60', boss('The Cartographer', 'aurelian'))] },
  { name: 'GRAND PRIX', stars: 30, events: [
    E('race', 24, 0, 'Rookie Test', .3, 6, 14000, 'clean 6', GP), E('trial', 24, 1, 'Qualifying', 0, 6, 16000, 'clean 2', GP), E('race', 25, 0, 'Reverse Grid', .6, 6, 20000, 'lead 60', GP), E('race', 24, 2, 'Floodlights', .8, 6, 26000, 'start 1', GP), E('knockout', 25, 1, 'Elimination', .87, 6, 30000, 'tow 15', GP), E('cup', 24, 0, 'The Meridian Title', .94, 6, 80000, 'lead 90', { ...GP, ...CUP([24, 0], [25, 1], [24, 2]) })] },
];
CHAPTERS.forEach((c, i) => c.events.forEach((e, j) => e.id = `${i}.${j}`)); // saves are keyed by these: add chapters at the end, never reorder
export const EVENTS = CHAPTERS.flatMap(c => c.events), STARS = EVENTS.length * 3;
// One side goal per event, paid once: a reason to drive a known road differently. Measured in the game as me.st.
export const goalText = ({ goal: [k, v] }) => ({ start: 'Get a perfect start', drift: `Hold one drift for ${v} seconds`, near: `Squeeze past ${v} cars`, tow: `Slipstream for ${v} seconds`, lead: `Lead for ${v} seconds`, clean: `Take ${v} knocks at most`, nitro: `Burn nitro for ${v} seconds`, air: `Fly for ${v} second${v > 1 ? 's' : ''} in one jump` })[k];
export const goalMet = ({ goal: [k, v] }, st) => k === 'clean' ? st.clean <= v : st[k] >= v;
export const TYPES = {
  race: ['Race', 'Beat the pack to the finish. Top three earn a medal.'], trial: ['Time trial', 'Empty road, just you and the clock. Your best run drives beside you as a ghost.'],
  knockout: ['Knockout', 'At every checkpoint the last car is out. The last three standing earn a medal.'], duel: ['Duel', 'One rival. One road. First across the line.'],
  style: ['Style run', 'Slides and near misses build a chain before time runs out. Bank it by driving straight, lose it in a wreck.'],
  hunt: ['Hunt', 'The pack leaves ten seconds before you do. Catch as many as you can.'], speed: ['Speed gates', 'Five gates measure your speed. The total is what counts.'],
  cup: ['Cup', 'Several roads, one table. Points for every finish, and the total takes the cup.'],
};
export const STYLE = [6000, 14000, 25000], POINTS = [10, 7, 5, 3, 2, 1], GATES = [.16, .34, .52, .72, .93]; // gates: how far along the road
// What a medal needs: seconds for trials, points for style, summed m/s for speed gates, places otherwise. Index 0 bronze .. 2 gold.
export function targets(ev) {
  if (ev.type === 'trial') return [1.03, .96, .915].map(k => Math.round(PAR[ev.st] * k * (ev.formula ? .92 : 1 - ev.need * .035)));
  if (ev.type === 'style') return STYLE.map(v => Math.round(v * (ev.k || 1) / 500) * 500);
  if (ev.type === 'speed') return [.9, .955, 1].map(k => Math.round((78 + ev.need * 4.6) * GATES.length * k)); // of a field car's top speed
  return ev.type === 'duel' ? [0, 0, 1] : [3, 2, 1];
}
export function judge(ev, r) { // r: { place, time, score, gates, out } -> 0 none .. 3 gold. A cup is judged on its final table.
  if (r.out && ev.type !== 'knockout') return 0; const t = targets(ev), v = { trial: r.time, style: r.score, speed: r.gates }[ev.type] ?? r.place, more = ev.type === 'style' || ev.type === 'speed';
  for (let m = 3; m > 0; m--) if (more ? v >= t[m - 1] : v <= t[m - 1]) return m; return 0;
}
// A cup in progress: { id, round, points: { name: total } }. Order in, table out, best first; the player wins ties.
export const cupStart = ev => ({ id: ev.id, round: 0, points: {} });
export function cupScore(cup, order) { order.forEach((o, i) => cup.points[o.name] = (cup.points[o.name] || 0) + (o.out ? 0 : POINTS[i] || 0)); cup.round++; return cupTable(cup); }
export const cupTable = cup => Object.entries(cup.points).map(([name, points]) => ({ name, points })).sort((a, b) => b.points - a.points || (b.name === 'You') - (a.name === 'You'));
export const fresh = () => ({ cash: 2000, own: ['corvid'], up: {}, medals: {}, goals: {} });
export const stars = c => Object.values(c.medals).reduce((a, b) => a + b, 0);
export const open = (c, i) => stars(c) >= CHAPTERS[i].stars;
export function award(c, ev, medal, goal) { // pays in full for a better medal, a quarter for a repeat, and 30% once for the side goal
  const had = c.medals[ev.id] || 0, k = [.12, .55, .75, 1], pay = Math.round(ev.pay * k[medal] * (medal > had || !medal ? 1 : .25) / 50) * 50;
  const extra = goal && !c.goals[ev.id] ? Math.round(ev.pay * .3 / 50) * 50 : 0; if (extra) c.goals[ev.id] = 1;
  c.cash += pay + extra; const shut = CHAPTERS.filter((_, i) => !open(c, i)); c.medals[ev.id] = Math.max(had, medal); return { pay: pay + extra, extra, better: medal > had, opened: shut.find(q => open(c, CHAPTERS.indexOf(q))) || null };
}
export function buy(c, id) { if (c.own.includes(id) || c.cash < PRICE[id]) return false; c.cash -= PRICE[id]; c.own.push(id); return true; }
export function upgrade(c, id, part) { const u = c.up[id] ||= {}, l = u[part] || 0, p = upCost(id, l); if (!c.own.includes(id) || l >= MAXUP || c.cash < p) return false; c.cash -= p; u[part] = l + 1; return true; }
export const nextEvent = c => { for (let i = 0; i < CHAPTERS.length; i++) if (open(c, i)) for (const e of CHAPTERS[i].events) if (!c.medals[e.id]) return e; return null; };
export const carById = id => CARS.findIndex(q => q.id === id);
