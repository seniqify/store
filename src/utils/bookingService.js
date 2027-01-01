import { onlyTrying } from './tryOn.js';
import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';
import { loadRazorpayScript } from './onlinePayment';

/**
 * Bookings for service businesses: calls to the svc_* database functions
 * (supabase/service-bookings-forward.sql).
 *   Customers: the shop's name to book, then the booking's own token.
 *   Owner:     the dashboard PIN (raw here, hashed before it leaves the browser).
 *   Team:      the secret key in each person's work link.
 * Every error comes back as an Error whose message can be shown as is; `taken`
 * is set when somebody else got the time first.
 */
async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  // P0001 / P0002 are our own sentences; anything else is not for a customer.
  if (error) {
    const ours = error.code === 'P0001' || error.code === 'P0002';
    const text = error.code === '42501' ? 'That PIN did not match.' : ours ? error.message : 'Something went wrong. Check your internet and try again.';
    throw Object.assign(new Error(text), { code: error.code, taken: error.details === 'taken' });
  }
  return data;
}

// ── Customers ────────────────────────────────────────────────────────────────
export const svcShop    = (slug) => call('svc_shop', { p_slug: slug });
export const svcSlots   = (slug, ids, { worker = null, from = null, days = 14, token = null } = {}) =>
  call('svc_slots', { p_slug: slug, p_ids: ids, p_worker: worker, p_from: from, p_days: days, p_token: token });
export const svcBook    = async (slug, p) => { onlyTrying(); return call('svc_book', { p_slug: slug, p }); };
export const svcBooking = (token) => call('svc_booking', { p_token: token });
/** 'move' {d,m} | 'cancel' {why} | 'extra' {k,yes} | 'said' {how} | 'saidadv' | 'review' {stars,words} */
export const svcChange  = (token, action, p = {}) => call('svc_change', { p_token: token, p_action: action, p });

// A price instead of a time (supabase/service-quotes-forward.sql).
/** Free dates: { from, left: [teams free, day by day] } */
export const svcDays   = (slug, { from = null, days = 70, service = null } = {}) =>
  call('svc_days', { p_slug: slug, p_from: from, p_days: days, p_service: service });
/** The request as the customer sees it, with its `token`. */
export const svcAsk    = async (slug, p) => { onlyTrying(); return call('svc_ask', { p_slug: slug, p }); };
/** `peek`: only look how far it is; the price does not count as read. */
export const svcQuote  = (token, peek = false) => call('svc_quote', { p_token: token, p_peek: peek });
/** 'yes' {total} | 'change' {text} */
export const svcQuoteAnswer = (token, action, p = {}) => call('svc_quote_answer', { p_token: token, p_action: action, p });

// ── Photos of a job (supabase/functions/booking-photo) ───────────────────────
export const photoUrl = (file) => supabase.storage.from('booking-photos').getPublicUrl(file).data.publicUrl;
async function photo(body) {
  const { data, error } = await supabase.functions.invoke('booking-photo', { body });
  if (error || data?.error) throw new Error(data?.error || 'The photo did not go through. Please try again.');
  return data;
}
/**
 * who: { by: 'booking' | 'quote', key: token } | { by: 'work', key, id } |
 *      { by: 'shop', key: slug, id, pin } (pin raw, hashed here)
 */
const keyOf = async (who) => (who.by === 'shop' ? { ...who, pin: await hashPin(who.pin) } : who);
export const addPhoto    = async (who, image, kind) => photo({ action: 'add', ...await keyOf(who), image, kind });
export const removePhoto = async (who, file) => photo({ action: 'remove', ...await keyOf(who), file });

// ── Owner ────────────────────────────────────────────────────────────────────
const owner = async (fn, slug, pin, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: await hashPin(pin), ...args });
export const svcBoard    = (slug, pin) => owner('svc_board', slug, pin);
export const svcAlerts   = (slug, pin) => owner('svc_alerts', slug, pin);
export const svcSet      = (slug, pin, id, action, p = {}) => owner('svc_set', slug, pin, { p_id: id, p_action: action, p });
/** 'booking' | 'break' | 'old' */
export const svcAdd      = (slug, pin, kind, p) => owner('svc_add', slug, pin, { p_kind: kind, p });
export const svcBreakOff = (slug, pin, id) => owner('svc_break_off', slug, pin, { p_id: id });
/** 'add' | 'set' | 'off' | 'remove' | 'newlink' */
export const svcTeamSave = (slug, pin, action, p) => owner('svc_team_save', slug, pin, { p_action: action, p });
export const svcDue      = (slug, pin) => owner('svc_due', slug, pin);
export const svcDueSent  = (slug, pin, phone, service) => owner('svc_due_sent', slug, pin, { p_phone: phone, p_service: service });
/** 'new' | 'save' | 'send' | 'nudge' | 'yes' | 'no' {why} | 'open' | 'seen' -> the board, with `opened` and `added` */
export const svcQuoteSet = (slug, pin, id, action, p = {}) => owner('svc_quote_set', slug, pin, { p_id: id, p_action: action, p });
export const svcAddEvent = (slug, pin, p) => owner('svc_add_event', slug, pin, { p });
/** { picks: [{ name, price, ask }], extras: [{ name, price }] } */
export const svcListsSave = (slug, pin, p) => owner('svc_lists_save', slug, pin, { p });
// Automatic WhatsApp (supabase/service-messages-forward.sql).
export const svcMsgInfo  = (slug, pin) => owner('svc_msg_info', slug, pin);
/** { ok, sent } or { ok: false, why: 'template' | 'nobody' | 'coins', need, have } */
export const svcDueSend  = (slug, pin, service) => owner('svc_due_send', slug, pin, { p_service: service });

// ── The person doing the work ────────────────────────────────────────────────
export const svcWork     = (key) => call('svc_work', { p_key: key });
export const svcWorkSet  = (key, id, action, p = {}) => call('svc_work_set', { p_key: key, p_id: id, p_action: action, p });

// ── Paying online (supabase/functions/booking-pay) ───────────────────────────
// `stay`: the token is a hotel stay's (utils/stayService.js), not a job's.
const pay = async (body) => {
  const { data, error } = await supabase.functions.invoke('booking-pay', { body });
  if (error) throw new Error('Could not start the payment. Check your internet and try again.');
  return data || {};
};
/** The page was closed while paying: ask Razorpay what happened. Never throws. */
export const checkBookingPaid = (token, stay = false) => pay({ action: 'check', token, stay }).then((d) => d.paid === true, () => false);

/**
 * Pay what is due on this booking now: the server says what and how much.
 * Resolves true once the money is in, false when the customer closed the sheet.
 */
export async function payBooking({ token, name, phone, shopName, color, stay = false }) {
  if (!await loadRazorpayScript()) throw new Error('Could not load the payment screen. Check your internet.');
  const o = await pay({ action: 'start', token, stay });
  if (o.paid) return true;
  if (!o.order_id) throw new Error(o.error || 'Could not start the payment.');
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay({
      key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency || 'INR',
      name: shopName || 'Your booking', description: o.kind === 'advance' ? 'Advance for your booking' : 'Your bill',
      prefill: { name: name || '', contact: phone || '' }, theme: { color: color || '#0d9488' },
      modal: { ondismiss: () => resolve(false) },
      // The money is taken by now: if our own check stumbles, the page asks again.
      handler: (r) => pay({ action: 'verify', token, stay, ...r }).then(() => resolve(true), () => resolve(true)),
    });
    rz.on('payment.failed', (r) => reject(new Error(r.error?.description || 'The payment did not go through. Please try again.')));
    rz.open();
  });
}
