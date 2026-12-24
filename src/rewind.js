// Rewind: every car as it stood, kept whole for the last eight seconds, so that a mistake can be run backwards and driven again.
const INSIDE = ['st', 'lat', 'mix', 'seen', 'sus'], twin = v => v instanceof Map ? new Map(v) : ArrayBuffer.isView(v) ? v.slice() : { ...v }; // what a car keeps in boxes of its own; the rest are plain numbers, or things that never change
export const still = e => { const q = { ...e }; for (const k of INSIDE) if (q[k]) q[k] = twin(q[k]); return q; };
export function put(e, q) { for (const k in e) if (!(k in q)) delete e[k]; return Object.assign(e, still(q)); } // back to that moment, forgetting what was only learnt later
