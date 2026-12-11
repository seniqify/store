import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';

/**
 * PocketLink Restaurant: calls to the dine_* database functions
 * (supabase/restaurant-forward.sql).
 *   Guests:  the table code from the card link is the key.
 *   Owner:   the dashboard PIN (raw here, hashed before it leaves the browser).
 *   Kitchen: the kitchen PIN's hash (kept on the kitchen device) or the owner PIN.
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
export const dineBill    = (token) => call('dine_bill', { p_token: token });
// Hotels / restaurants: the guest picks a table or room on the main page (2026-12-11).
export const dinePlaces     = (slug) => call('dine_places', { p_slug: slug });
export const dineOrderPick  = (slug, tableId, items, note, name, phone) =>
  call('dine_order_pick', { p_slug: slug, p_table_id: tableId, p_items: items, p_note: note || null, p_name: name, p_phone: phone });
export const dinePickStatus = (slug, token) => call('dine_pick_status', { p_slug: slug, p_token: token });

// ── Owner (dashboard PIN) ────────────────────────────────────────────────────
const owner = async (fn, slug, pin, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: await hashPin(pin), ...args });

export const dineBoard       = (slug, pin) => owner('dine_board', slug, pin);
export const dineTablesSave  = (slug, pin, tables) => owner('dine_tables_save', slug, pin, { p_tables: tables });
export const dineTableCard   = (slug, pin, tableId, action) => owner('dine_table_card', slug, pin, { p_table_id: tableId, p_action: action });
export const dineStaffOrder  = (slug, pin, tableId, items, note, name, phone) =>
  owner('dine_staff_order', slug, pin, { p_table_id: tableId, p_items: items, p_note: note || null, p_name: name || null, p_phone: phone || null });
export const dinePaid        = (slug, pin, sessionId, method, tip) => owner('dine_paid', slug, pin, { p_session_id: sessionId, p_method: method, p_tip: tip ?? null });
export const dinePrint       = (slug, pin, sessionId) => owner('dine_print', slug, pin, { p_session_id: sessionId });
export const dineClear       = (slug, pin, tableId, cancel = false) => owner('dine_clear', slug, pin, { p_table_id: tableId, p_cancel: cancel });
export const dineAlertDone   = (slug, pin, tableId, kind) => owner('dine_alert_done', slug, pin, { p_table_id: tableId, p_kind: kind });
export const dineMove        = (slug, pin, sessionId, tableId) => owner('dine_move', slug, pin, { p_session_id: sessionId, p_table_id: tableId });
export const dineRoundSetOwner = (slug, pin, roundId, status) => owner('dine_round_set', slug, pin, { p_round_id: roundId, p_status: status });

/** settings: the fields to change. kitchenPin: a new 4-digit kitchen PIN ('' keeps it, null removes it). */
export async function dineSettingsSave(slug, pin, settings, kitchenPin) {
  const extra = {};
  if (kitchenPin === null) extra.kitchenPinClear = true;
  else if (kitchenPin) extra.kitchenPinHash = await hashPin(kitchenPin);
  return owner('dine_settings_save', slug, pin, { p_settings: { ...settings, ...extra } });
}

// ── Kitchen (hash of the kitchen PIN, or of the owner PIN) ───────────────────
export const kitchenHash       = (pin) => hashPin(pin);
export const dineKitchen       = (slug, hash) => call('dine_kitchen', { p_slug: slug, p_hashed_pin: hash });
export const dineRoundSet      = (slug, hash, roundId, status) => call('dine_round_set', { p_slug: slug, p_hashed_pin: hash, p_round_id: roundId, p_status: status });
export const dineKitchenOrder  = (slug, hash, orderId, status) => call('dine_kitchen_order', { p_slug: slug, p_hashed_pin: hash, p_order_id: orderId, p_status: status });
