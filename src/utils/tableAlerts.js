// What rings for a restaurant while the owner is on any screen of Manage:
// a table calling a waiter, asking for the bill, an order to check, a guest who
// wants to change a dish, a dish the kitchen can't make, and a new order from a
// table. While a waiter is signed in, the first four come here only when nobody
// answered for a few minutes. PURE helpers; the data is dine_alerts
// (supabase/waiter-check-forward.sql), read by src/hooks/useTableAlerts.js.
import { inr, placeName } from './dine.js';

/** Ring again this often while somebody is still waiting… */
export const RING_AGAIN_MS = 30000;
/** …but stop after this long: nobody is near this device. */
export const RING_UNTIL_SEC = 300;

export const EMPTY = Object.freeze({ waiting: Object.freeze([]), orders: Object.freeze([]), kitchen: Object.freeze({}), unsettled: 0 });

/** The database's answer with every field filled, whatever came back. */
export function cleanAlerts(d) {
  if (!d || typeof d !== 'object') return EMPTY;
  return {
    waiting: Array.isArray(d.waiting) ? d.waiting : [],
    orders: Array.isArray(d.orders) ? d.orders : [],
    kitchen: d.kitchen && typeof d.kitchen === 'object' ? d.kitchen : {},
    unsettled: Number(d.unsettled) || 0,
  };
}

const place = (a) => placeName({ label: a.label, kind: a.place });

/** { title, detail } for one alert: a waiting one, or a new order. */
export function alertWords(a) {
  if (a.kind === 'waiter') return { title: `${place(a)} is calling a waiter`, detail: waitedFor(a.sec) };
  if (a.kind === 'bill') return { title: `${place(a)} wants the bill`, detail: [a.total ? inr(a.total) : '', waitedFor(a.sec)].filter(Boolean).join(' · ') };
  if (a.kind === 'held') return { title: `${place(a)}: check the order`, detail: [a.items, waitedFor(a.sec)].filter(Boolean).join(' · ') };
  if (a.kind === 'ask') return { title: `${place(a)} wants to change a dish`, detail: a.items || '' };
  if (a.kind === 'cant') return { title: `${place(a)}: the kitchen can’t make a dish`, detail: a.items ? `${a.items}. Tell the guest.` : '' };
  return { title: `${place(a)} ordered${a.total ? ` · ${inr(a.total)}` : ''}`, detail: a.items || '' };
}

export function waitedFor(sec) {
  const m = Math.floor((Number(sec) || 0) / 60);
  return m < 1 ? 'just now' : `waiting ${m} min`;
}

/**
 * What is new since the last look. `seen` is a Set of keys, or null on the very
 * first look: then only people who are waiting now count, not past orders.
 */
export function freshAlerts(seen, d) {
  const waiting = d.waiting.filter((a) => !seen || !seen.has(a.key));
  const orders = seen ? d.orders.filter((a) => !seen.has(a.key)) : [];
  return [...waiting, ...orders];
}

/** Everything on this look, to remember for the next one. */
export const alertKeys = (d) => new Set([...d.waiting, ...d.orders].map((a) => a.key));

/** Should the sound repeat now? Somebody has been waiting, but not for ages. */
export function ringAgain(waiting, lastRing, now = Date.now()) {
  if (now - lastRing < RING_AGAIN_MS) return false;
  return waiting.some((a) => (Number(a.sec) || 0) < RING_UNTIL_SEC);
}
