import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';

/**
 * Hotel rooms: calls to the stay_* database functions
 * (supabase/hotel-rooms-forward.sql). Guests: the shop's name to book, then the
 * booking's own token. The front desk: the dashboard PIN (raw here, hashed
 * before it leaves the browser). Every error can be shown as is; `why` says what
 * happened: 'taken' (somebody was faster), 'price', 'due', 'food'.
 */
async function call(fn, args) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    const ours = error.code === 'P0001' || error.code === 'P0002';
    const text = error.code === '42501' ? 'That PIN did not match.' : ours ? error.message : 'Something went wrong. Check your internet and try again.';
    throw Object.assign(new Error(text), { code: error.code, why: error.details || '' });
  }
  return data;
}

// ── Guests ───────────────────────────────────────────────────────────────────
export const stayShop    = (slug) => call('stay_shop', { p_slug: slug });
/** p: { from, to, guests, rooms | types: [{ id, n }], bf, pick, eta, name, phone, city, note, pay: 'part'|'all'|'desk', total } */
export const stayBook    = (slug, p) => call('stay_book', { p_slug: slug, p });
export const stayBooking = (token) => call('stay_booking', { p_token: token });
/** 'cancel' {why} | 'eta' {eta} | 'ask' {t} | 'unask' {k} | 'leave' {t} | 'said' {amt} | 'review' {stars, words} */
export const stayChange  = (token, action, p = {}) => call('stay_change', { p_token: token, p_action: action, p });

// ── The front desk: every answer is the whole board ──────────────────────────
const owner = async (fn, slug, pin, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: await hashPin(pin), ...args });
export const stayBoard    = (slug, pin) => owner('stay_board', slug, pin);
export const stayAlerts   = (slug, pin) => owner('stay_alerts', slug, pin);
export const staySet      = (slug, pin, id, action, p = {}) => owner('stay_set', slug, pin, { p_id: id, p_action: action, p });
export const stayAdd      = (slug, pin, p) => owner('stay_add', slug, pin, { p });
/** 'clean' | 'dirty' | 'shut' {why, till} | 'open' */
export const stayRoom     = (slug, pin, room, action, p = {}) => owner('stay_room', slug, pin, { p_room: room, p_action: action, p });
export const stayRegister = (slug, pin, from, to) => owner('stay_register', slug, pin, { p_from: from, p_to: to });
/** A menu card for every room, in Kitchen and tables: { made } */
export const stayCards    = (slug, pin) => owner('stay_cards', slug, pin);
