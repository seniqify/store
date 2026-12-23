/**
 * orderPages — read EVERY order of a store, a page at a time.
 *
 * get_store_orders returns the newest DETAILED_ORDER_CAP real orders (plus the
 * newest ABANDONED_ORDER_CAP abandoned checkouts). When that page is full,
 * get_store_orders_before (supabase/orders-history-forward.sql) reads the older
 * real orders, 500 at a time, until the store's first order.
 *
 * Pure apart from the `rpc(fn, args)` it is handed (supabase.rpc in the app),
 * so the paging can be tested against a real database.
 */
import { DETAILED_ORDER_CAP } from './ordersView.js';

// Safety stop: 400 pages is 200,000 orders. Past it the list says it is partial.
export const MAX_ORDER_PAGES = 400;

const isAbandonedRow = (o) => String(o?.status ?? '').toLowerCase() === 'abandoned';

// The oldest real order in get_store_orders' page (it is newest first), or null
// when the page is not full - then the store has no older orders to read.
function firstPageBoundary(first) {
  const real = first.filter((o) => !isAbandonedRow(o));
  return real.length >= DETAILED_ORDER_CAP ? real[real.length - 1] : null;
}

/**
 * Every order, newest page first. Resolves null when the first page cannot be
 * read (the caller shows nothing rather than a misleading empty list).
 *
 * `reuse`: rows a previous read of this store returned. The first page is
 * re-read and the older orders are taken from `reuse` instead of being paged
 * again - for silent polling. Ignored when `reuse` was itself partial.
 *
 * The result carries `partial: true` when an older page failed: the newest
 * orders are all there, some older ones are not.
 *
 * `onFirst(rows)`: called with the newest page as soon as it arrives, so a
 * screen can show it while the older pages are still being read.
 *
 * A full read also asks get_store_orders_all (supabase/orders-one-call-
 * forward.sql) for the whole list in ONE request, at the same time as the
 * newest page. Each request waits 0.3-1.7 s for the server from India, so
 * paging a big shop (8 requests in a row) took 4-8 s. When that function is
 * missing or answers oddly, the pages are read as before.
 */
export async function readAllOrders(rpc, slug, hashed, { reuse = null, onFirst } = {}) {
  const args = { p_slug: slug, p_hashed_pin: hashed };
  const incremental = Array.isArray(reuse) && !reuse.partial;
  const wholeList = incremental ? null : Promise.resolve()
    .then(() => rpc('get_store_orders_all', args))
    .catch(() => null);
  const { data, error } = await rpc('get_store_orders', args);
  if (error) return null;
  const first = data || [];
  if (onFirst) { try { onFirst(first); } catch { /* a screen's problem never stops the read */ } }
  if (wholeList) {
    const whole = await wholeList;
    const all = whole && !whole.error ? expandRows(whole.data) : null;
    if (all && all.length >= first.length) return mergeNewest(all, first);
  }
  const older = incremental
    ? keepOlder(first, reuse)
    : await pageOlder(rpc, slug, hashed, first);
  const rows = [...first, ...older.rows];
  if (older.partial) rows.partial = true;
  return rows;
}

/** The one-request functions send { columns, rows } and leave empty fields out
 *  of each row. Put every column back (null when it was left out) so each order
 *  has exactly the shape the screens always got. Null when the answer is not
 *  that shape (the caller then falls back). */
export function expandRows(payload) {
  if (!payload || !Array.isArray(payload.columns) || !Array.isArray(payload.rows)) return null;
  const cols = payload.columns;
  return payload.rows.map((r) => {
    const o = {};
    for (const c of cols) o[c] = r[c] ?? null;
    for (const k of Object.keys(r)) if (!(k in o)) o[k] = r[k];
    return o;
  });
}

/** The store's recent orders in ONE request (get_store_orders_recent): the last
 *  `days` days, never fewer than the newest 500 (founder, 2026-12-24: older
 *  orders stay in the database and the sales statement). The list carries
 *  `window: { days, older }`. Null when the function is missing or the answer
 *  is odd, so the caller can read the pages instead. */
export async function readRecentOrders(rpc, slug, hashed, days = 30) {
  try {
    const { data, error } = await rpc('get_store_orders_recent', { p_slug: slug, p_hashed_pin: hashed, p_days: days });
    if (error) return null;
    const rows = expandRows(data);
    if (!rows) return null;
    rows.window = { days: Number(data.days) || days, older: Math.max(0, Number(data.older) || 0) };
    return rows;
  } catch {
    return null;
  }
}

/** The whole list plus any order the newest page has that it does not (one
 *  placed between the two requests), newest first, each order once. */
function mergeNewest(all, first) {
  const seen = new Set(all.map((o) => o.id));
  const extra = first.filter((o) => !seen.has(o.id));
  if (!extra.length) return all;
  const at = (o) => Date.parse(o.created_at) || 0;
  return [...extra, ...all].sort((a, b) => at(b) - at(a));
}

/** Page back from get_store_orders' oldest real order to the store's first. */
async function pageOlder(rpc, slug, hashed, first) {
  const boundary = firstPageBoundary(first);
  if (!boundary) return { rows: [], partial: false };
  const seen = new Set(first.map((o) => o.id));
  const rows = [];
  // The first step is inclusive of the boundary timestamp (get_store_orders
  // breaks ties arbitrarily), so pass no id; duplicates are dropped by id.
  let cursor = { at: boundary.created_at, id: null };
  for (let page = 0; page < MAX_ORDER_PAGES; page++) {
    let res;
    try {
      res = await rpc('get_store_orders_before', {
        p_slug: slug, p_hashed_pin: hashed, p_before_at: cursor.at, p_before_id: cursor.id,
      });
    } catch {
      return { rows, partial: true };
    }
    const { data, error } = res || {};
    if (error || !Array.isArray(data)) return { rows, partial: true };
    let added = 0;
    for (const o of data) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      rows.push(o);
      added++;
    }
    if (data.length < DETAILED_ORDER_CAP) return { rows, partial: false };
    if (!added) return { rows, partial: true };   // the cursor did not move
    const last = data[data.length - 1];
    cursor = { at: last.created_at, id: last.id };
  }
  return { rows, partial: true };
}

/** The older orders of a previous read, past the fresh first page. */
function keepOlder(first, reuse) {
  const boundary = firstPageBoundary(first);
  if (!boundary) return { rows: [], partial: false };
  const seen = new Set(first.map((o) => o.id));
  const at = new Date(boundary.created_at).getTime();
  return {
    rows: reuse.filter((o) => !seen.has(o.id) && !isAbandonedRow(o)
      && new Date(o.created_at).getTime() <= at),
    partial: false,
  };
}
