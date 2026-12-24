// The order a guest is putting together on the table page. PURE.
import { resolveSelection } from './variants.js';
import { lineKey } from './dine.js';
import { cleanAsks } from './menuText.js';
import { cartFromRound } from './dineFlow.js';

/** Adds a dish with its options and asks; the same dish asked the same way is one line. */
export function addLine(cart, p, { variant = '', extras = [], asks = [], qty = 1 } = {}) {
  const { price } = resolveSelection(p, variant || undefined, extras);
  const wish = cleanAsks(asks);
  const key = lineKey(p.id, variant, extras, wish);
  if (cart.some((l) => l.key === key)) return cart.map((l) => (l.key === key ? { ...l, qty: Math.min(50, l.qty + qty) } : l));
  return [...cart, { key, id: p.id, name: p.name, price, qty, variant, extras, asks: wish, foodType: p.foodType || '' }];
}

/** One less of a dish, from the line added last. */
export function dropLast(cart, id) {
  const last = cart.filter((l) => String(l.id) === String(id)).pop();
  if (!last) return cart;
  return last.qty > 1 ? cart.map((l) => (l.key === last.key ? { ...l, qty: l.qty - 1 } : l)) : cart.filter((l) => l.key !== last.key);
}

/** A sent order back in the cart, to change it. The same dish asked the same way is one line. */
export function roundCart(round, products) {
  const out = [];
  for (const l of cartFromRound(round, products)) {
    const key = lineKey(l.id, l.variant, l.extras, l.asks);
    const hit = out.find((x) => x.key === key);
    if (hit) hit.qty = Math.min(50, hit.qty + l.qty); else out.push({ key, ...l });
  }
  return out;
}

/** Is this order still one the guest can change? */
export const stillHeld = (data, roundId) => data?.session?.status === 'open' && data.session.rounds.some((r) => r.id === roundId && r.status === 'held');

/** The table's order to put in front on the status page: the latest still being made, else the latest. */
export function frontRound(rounds = []) {
  const back = [...rounds].reverse();
  return back.find((r) => r.status !== 'served' && r.status !== 'cancelled') || back.find((r) => r.status === 'served') || back[0] || null;
}

const channel = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/**
 * The shop's colour, darkened only as far as white text on it needs (4.5 to 1).
 * The sent page is this colour from edge to edge, so a yellow shop must not
 * show white on yellow.
 */
export function safeBrand(hex) {
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));
  if (![r, g, b].every(Number.isFinite)) return '#9a3412';
  const contrast = () => 1.05 / (0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b) + 0.05);
  for (let i = 0; i < 40 && contrast() < 4.5; i += 1) [r, g, b] = [r, g, b].map((v) => v * 0.94);
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}
