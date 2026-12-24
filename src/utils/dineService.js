import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';

/**
 * PocketLink Restaurant: calls to the dine_* database functions
 * (supabase/restaurant-forward.sql).
 *   Guests:  the table code from the card link is the key.
 *   Owner:   the dashboard PIN (raw here, hashed before it leaves the browser).
 *   Kitchen: the kitchen PIN's hash (kept on the kitchen device) or the owner PIN.
 *   Waiter:  the waiter's own PIN's hash (kept on their phone) or the owner PIN.
 * Every error comes back as an Error whose message can be shown as is.
 */

const FRIENDLY = {
  '42501': 'That PIN did not match.',
};

async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const msg = FRIENDLY[error.code] || error.message || 'Something went wrong. Please try again.';
    const e = new Error(msg);
    e.code = error.code;
    throw e;
  }
  return data;
}

// ── Guests ───────────────────────────────────────────────────────────────────
export const dineTable   = (slug, code) => call('dine_table', { p_slug: slug, p_code: code });
export const dineOrder   = (slug, code, items, note, name, phone) =>
  call('dine_order', { p_slug: slug, p_code: code, p_items: items, p_note: note || null, p_name: name || null, p_phone: phone || null });
export const dineCall    = (slug, code, kind) => call('dine_call', { p_slug: slug, p_code: code, p_kind: kind });
export const dinePayStart = (slug, code, tip) => call('dine_pay_start', { p_slug: slug, p_code: code, p_tip: tip ?? 0 });
/** Before the kitchen has it: 'edit' | 'keep' | 'save' (items is the whole new order) | 'cancel'. */
export const dineGuestRound = (slug, code, roundId, action, items = null, note = null) =>
  call('dine_guest_round', { p_slug: slug, p_code: code, p_round_id: roundId, p_action: action, p_items: items, p_note: note });
/** After that: ask for fewer of a dish, or none (qty 0). */
export const dineAsk     = (slug, code, roundId, lid, qty) => call('dine_ask', { p_slug: slug, p_code: code, p_round_id: roundId, p_lid: lid, p_qty: qty });
/** Dish ids sold out for today, for the shop's main page. Never throws: the menu shows without it. */
export const dineOff     = (slug) => call('dine_off', { p_slug: slug }).then((d) => (Array.isArray(d) ? d : []), () => []);
export const dineBill    = (token) => call('dine_bill', { p_token: token });

// ── Owner (dashboard PIN) ────────────────────────────────────────────────────
const owner = async (fn, slug, pin, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: await hashPin(pin), ...args });

export const dineBoard       = (slug, pin) => owner('dine_board', slug, pin);
/** Calls, bills, orders to OK, the kitchen's progress: small, for every screen of Manage. */
export const dineAlerts      = (slug, pin) => owner('dine_alerts', slug, pin);
export const dineTablesSave  = (slug, pin, tables) => owner('dine_tables_save', slug, pin, { p_tables: tables });
export const dineTableCard   = (slug, pin, tableId, action) => owner('dine_table_card', slug, pin, { p_table_id: tableId, p_action: action });
export const dinePaid        = (slug, pin, sessionId, method, tip) => owner('dine_paid', slug, pin, { p_session_id: sessionId, p_method: method, p_tip: tip ?? null });
/** Correct a counter payment: 'cash' | 'upi' | 'card' | 'unpaid'; or 'cancel' an unsettled bill. */
export const dineBillFix     = (slug, pin, sessionId, action) => owner('dine_bill_fix', slug, pin, { p_session_id: sessionId, p_action: action });
export const dinePrint       = (slug, pin, sessionId) => owner('dine_print', slug, pin, { p_session_id: sessionId });
export const dineClear       = (slug, pin, tableId, cancel = false) => owner('dine_clear', slug, pin, { p_table_id: tableId, p_cancel: cancel });
export const dineMove        = (slug, pin, sessionId, tableId) => owner('dine_move', slug, pin, { p_session_id: sessionId, p_table_id: tableId });
export const dineRoundSetOwner = (slug, pin, roundId, status) => owner('dine_round_set', slug, pin, { p_round_id: roundId, p_status: status });

/** settings: the fields to change. kitchenPin: a new 4-digit kitchen PIN ('' keeps it, null removes it). */
export async function dineSettingsSave(slug, pin, settings, kitchenPin) {
  const extra = {};
  if (kitchenPin === null) extra.kitchenPinClear = true;
  else if (kitchenPin) extra.kitchenPinHash = await hashPin(kitchenPin);
  return owner('dine_settings_save', slug, pin, { p_settings: { ...settings, ...extra } });
}

/** Waiters: action 'add' | 'set' | 'remove'. The answer is the new settings. */
export async function dineStaffSave(slug, pin, action, { id = null, name = null, pin: waiterPin = '', active = null } = {}) {
  return owner('dine_staff_save', slug, pin, { p_action: action, p_id: id, p_name: name, p_pin_hash: waiterPin ? await hashPin(waiterPin) : null, p_active: active });
}
/** Who changed what in the last 30 days, newest first. */
export const dineLogList     = (slug, pin) => owner('dine_log_list', slug, pin);

// ── The floor: a waiter (their hash) or the owner (their PIN) ────────────────
/** `key` gives the PIN's hash. Every answer but serve's is the floor as it is now. */
export function floorApi(slug, key) {
  const go = async (fn, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: await key(), ...args });
  return {
    floor:  () => go('dine_floor'),
    check:  (roundId, rev, lines, note) => go('dine_check', { p_round_id: roundId, p_rev: rev, p_lines: lines, p_note: note || null }),
    cancel: (roundId, why) => go('dine_round_cancel', { p_round_id: roundId, p_why: why }),
    serve:  (roundId, lid, status = 'served') => go('dine_line_set', { p_round_id: roundId, p_lid: lid, p_status: status }),
    stop:   (roundId, lid, why) => go('dine_line_stop', { p_round_id: roundId, p_lid: lid, p_why: why, p_from: 'floor' }),
    answer: (roundId, lid, yes, why = null) => go('dine_answer', { p_round_id: roundId, p_lid: lid, p_yes: yes, p_why: why }),
    told:   (roundId, lid) => go('dine_gone_ok', { p_round_id: roundId, p_lid: lid, p_what: 'told' }),
    done:   (tableId, kind) => go('dine_alert_done', { p_table_id: tableId, p_kind: kind }),
    order:  (tableId, items, note, name, phone) => go('dine_staff_order', { p_table_id: tableId, p_items: items, p_note: note || null, p_name: name || null, p_phone: phone || null }),
    paid:   (sessionId, method) => go('dine_paid', { p_session_id: sessionId, p_method: method, p_tip: null }),
    clear:  (tableId) => go('dine_clear', { p_table_id: tableId, p_cancel: false }),
    push:   (sub, on) => go('dine_waiter_push', { p_endpoint: sub?.endpoint || null, p_p256dh: on ? sub?.p256dh || null : null, p_auth: on ? sub?.auth || null : null, p_on: on }),
  };
}

// ── Kitchen (hash of the kitchen PIN, or of the owner PIN) ───────────────────
export const kitchenHash       = (pin) => hashPin(pin);
export const dineKitchen       = (slug, hash) => call('dine_kitchen', { p_slug: slug, p_hashed_pin: hash });
export const dineLineSet       = (slug, hash, roundId, lid, status) => call('dine_line_set', { p_slug: slug, p_hashed_pin: hash, p_round_id: roundId, p_lid: lid, p_status: status });
/** The kitchen can't make it: 'kitchen' this order only, 'soldout' off the menu until tomorrow. */
export const dineCantMake      = (slug, hash, roundId, lid, from) => call('dine_line_stop', { p_slug: slug, p_hashed_pin: hash, p_round_id: roundId, p_lid: lid, p_why: null, p_from: from });
export const dineStopSeen      = (slug, hash, roundId, lid) => call('dine_gone_ok', { p_slug: slug, p_hashed_pin: hash, p_round_id: roundId, p_lid: lid, p_what: 'seen' });
export const dineKitchenLine   = (slug, hash, orderId, n, status) => call('dine_kitchen_line', { p_slug: slug, p_hashed_pin: hash, p_order_id: orderId, p_n: n, p_status: status });
export const dineOffSet        = (slug, hash, productId, off) => call('dine_off_set', { p_slug: slug, p_hashed_pin: hash, p_product_id: String(productId), p_off: off });
