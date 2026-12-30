// What the dashboard says at each plan stage (shared/plan-stage.mjs), and the
// numbers the renew pop-up shows. Pure.
import { planStage } from '../../shared/plan-stage.mjs';

const DAY = 86400000;
export const dayLabel = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** Does this shop pay by Razorpay auto-pay (that was not stopped in Admin)? */
export function onAutopay(config) {
  const sub = config?.razorpaySubscriptionId;
  return Boolean(sub) && config?.autopayStopped?.sub !== sub;
}

/**
 * The strip across the dashboard, or null. A shop on auto-pay is only warned in
 * its last 3 days (the renewal charge has not come through); others from 7 days.
 *   { tone: 'amber'|'red'|'orange'|'dark', text, cta }
 */
export function bannerFor(config, now = Date.now()) {
  const s = planStage(config, now);
  if (s.stage === 'ending') {
    if (onAutopay(config) && s.daysLeft > 3) return null;
    const days = s.daysLeft === 1 ? '1 day' : `${s.daysLeft} days`;
    return { tone: 'amber', cta: 'Renew now',
      text: onAutopay(config)
        ? `Your plan's renewal payment hasn't come through. It ends in ${days}, on ${dayLabel(s.endsAt)}.`
        : `Your PocketLink plan ends in ${days}, on ${dayLabel(s.endsAt)}. Renew so nothing stops.` };
  }
  if (s.stage === 'grace') {
    const ago = s.daysOver === 1 ? 'today' : `${s.daysOver - 1} ${s.daysOver - 1 === 1 ? 'day' : 'days'} ago`;
    return { tone: 'red', cta: 'Renew now',
      text: `Your plan ended ${ago}. Everything works until ${dayLabel(s.limitedFrom - 1)}. After that, products, offers, marketing messages and Stats lock.` };
  }
  if (s.stage === 'limited') {
    return { tone: 'orange', cta: 'Renew now',
      text: `Your shop is limited. New orders still come in and you can ship them. Renew to unlock products, offers, marketing messages and Stats. On ${dayLabel(s.pausedFrom)} your shop stops taking orders.` };
  }
  if (s.stage === 'paused') {
    return { tone: 'dark', cta: 'Renew now',
      text: `Your shop is closed for customers since ${dayLabel(s.pausedFrom)}. Renew and it opens again at once, with everything you had.` };
  }
  return null;
}

/** Show the renew pop-up today? Grace and limited, once a day per device. */
export function popupDue(config, seenOn, now = Date.now()) {
  const { stage } = planStage(config, now);
  if (stage !== 'grace' && stage !== 'limited') return false;
  return seenOn !== new Date(now).toISOString().slice(0, 10);
}

/** Orders in the last 30 days and what they were worth (cancelled and abandoned left out). */
export function last30(facts, now = Date.now()) {
  const from = now - 30 * DAY;
  let orders = 0;
  let value = 0;
  for (const f of facts || []) {
    const t = Date.parse(f?.created_at || '');
    if (!Number.isFinite(t) || t < from || t > now) continue;
    if (f.status === 'cancelled' || f.status === 'abandoned') continue;
    orders += 1;
    value += Number(f.total) || 0;
  }
  return { orders, value: Math.round(value) };
}

/** Tabs a limited shop cannot open (the rest open as usual). */
export const LIMITED_LOCKED_TABS = Object.freeze(['analytics', 'insights', 'ads', 'offers', 'abandoned', 'assistant']);
/** Tabs a paused shop can still open: its orders or bookings, their delivery and the money. */
export const PAUSED_OPEN_TABS = Object.freeze(['orders', 'delivery', 'payments', 'bookings', 'calendar', 'quotes',
  'desk', 'rooms', 'roomcal', 'guests', 'house', 'spa', 'act']);

/** Checkout knows the shop by its WhatsApp number, as on every renew link. */
export function rememberPhone(config) {
  try { sessionStorage.setItem('pocketlink_verified_phone', String(config?.whatsappNumber || '').replace(/\D/g, '')); } catch { /* blocked */ }
}
