import { onlyTrying } from './tryOn.js';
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
export const stayBook    = async (slug, p) => { onlyTrying(); return call('stay_book', { p_slug: slug, p }); };
export const stayBooking = (token) => call('stay_booking', { p_token: token });
/** 'cancel' {why} | 'eta' {eta} | 'ask' {t} or {id} | 'unask' {k} | 'spa' {item, day, s, sex} | 'act' {item, day, s, n} | 'unbook' {id} | 'leave' {t} | 'said' {amt, bill} | 'review' {stars, words} */
export const stayChange  = (token, action, p = {}) => call('stay_change', { p_token: token, p_action: action, p });

/** The times of a treatment [{ s, any, f, m }] or an activity [{ s, left, stop }] on one day. */
export const stayFree    = (token, kind, item, day) => call('stay_free', { p_token: token, p_kind: kind, p_item: item, p_day: day });

// ── The front desk: every answer is the whole board ──────────────────────────
// `pin` is the dashboard PIN, or the hash a staff phone keeps (64 letters and digits, never a PIN).
const owner = async (fn, slug, pin, args = {}) => call(fn, { p_slug: slug, p_hashed_pin: /^[0-9a-f]{64}$/.test(pin) ? pin : await hashPin(pin), ...args });
export const stayBoard    = (slug, pin) => owner('stay_board', slug, pin);
export const stayAlerts   = (slug, pin) => owner('stay_alerts', slug, pin);
export const staySet      = (slug, pin, id, action, p = {}) => owner('stay_set', slug, pin, { p_id: id, p_action: action, p });
export const stayAdd      = (slug, pin, p) => owner('stay_add', slug, pin, { p });
/** 'clean' | 'dirty' | 'shut' {why, till} | 'open' */
export const stayRoom     = (slug, pin, room, action, p = {}) => owner('stay_room', slug, pin, { p_room: room, p_action: action, p });
export const stayRegister = (slug, pin, from, to) => owner('stay_register', slug, pin, { p_from: from, p_to: to });
/** A menu card for every room, in Kitchen and tables: { made } */
export const stayCards    = (slug, pin) => owner('stay_cards', slug, pin);

// ── Lodges and resorts (supabase/resort-forward.sql) ─────────────────────────
/** Housekeeping, spa and activities, as much of it as this PIN may see. */
export const stayTeam     = (slug, pin) => owner('stay_team', slug, pin);
/** 'house.add|give|start|back|done|no', 'spa.book|done|undone|no|paid', 'act.book|done|undone|no|paid|stop|open' */
export const stayTeamDo   = (slug, pin, action, p = {}) => owner('stay_team_do', slug, pin, { p_action: action, p });
/** The staff of the hotel, only for the owner: 'list' | 'add' {name, role, sex, pin} | 'set' {id, …} | 'remove' {id} */
export const stayStaff    = async (slug, pin, action = 'list', { pin: own = '', ...p } = {}) => owner('stay_staff', slug, pin, { p_action: action, p: { ...p, ...(own ? { pin: await hashPin(own) } : {}) } });
/** Who stays here now, for a table that puts its bill on a room: [{ id, rooms, name }] */
export const stayGuests   = (slug, pin) => owner('stay_guests', slug, pin);
/** A table's bill on the bill of a room; booking null takes it back. The answer is the floor. */
export const stayTableBill = (slug, pin, sessionId, booking) => owner('stay_table_bill', slug, pin, { p_session_id: sessionId, p_booking: booking });
