/**
 * dataVersion - a counter that goes up whenever this browser tab asks the
 * server to change something. Cached owner reads (sessionCache) are only reused
 * while it is unchanged, so after any action the next read is a real one.
 *
 * Deliberately broad: a call is treated as a READ only when it is on the lists
 * below. Anything else, including a function added later and never listed,
 * counts as a change. A missed read only costs speed; a missed change would
 * show stale orders, so the default is "change".
 */
let version = 0;

export function dataVersion() {
  return version;
}

export function noteDataChange() {
  version += 1;
}

// Database functions that only read. Names starting get_ or list_ are reads by
// this codebase's convention (checked in tests/manage-speed.test.mjs).
const READ_RPCS = new Set([
  'new_orders_since',
  'verify_store_pin',
  'platform_flags',
  'cart_reminder_statuses',
  'cart_reminder_preview',
  'offer_audience',
  'push_owner_devices',
  'store_primary_host',
  'dine_off',
  'dine_log_list',
  // The WhatsApp page asks these every few seconds while it is open.
  'wa_state',
  'wa_chat_list',
  'wa_chat_get',
  'wa_mark_read',
  'wa_template_list',
  'wa_campaign_list',
  'wa_campaign_get',
  'wa_groups',
]);

export function isReadRpc(name) {
  const n = String(name || '');
  return n.startsWith('get_') || n.startsWith('list_') || READ_RPCS.has(n);
}

// Edge functions that only read.
const READ_FUNCTIONS = new Set(['shipping-rate']);

export function isReadFunction(name) {
  return READ_FUNCTIONS.has(String(name || ''));
}

/** Does this Supabase request (URL + HTTP method) ask the server to change
 *  anything? Database functions and edge functions go by name (both are POST
 *  even when they only read); everything else by method. */
export function isChangeRequest(url, method = 'GET') {
  const u = String(url || '');
  const rpc = u.match(/\/rest\/v1\/rpc\/([A-Za-z0-9_]+)/);
  if (rpc) return !isReadRpc(rpc[1]);
  const fn = u.match(/\/functions\/v1\/([A-Za-z0-9_-]+)/);
  if (fn) return !isReadFunction(fn[1]);
  const m = String(method || 'GET').toUpperCase();
  return !(m === 'GET' || m === 'HEAD' || m === 'OPTIONS');
}

/** A fetch for the Supabase client that bumps the version when a change is
 *  sent and again when it finishes, so a read that overlapped it is not kept. */
export function trackChanges(baseFetch) {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input?.url;
    const method = init?.method || (typeof input === 'object' ? input?.method : undefined);
    const change = isChangeRequest(url, method);
    if (change) noteDataChange();
    const res = baseFetch(input, init);
    if (change) Promise.resolve(res).then(noteDataChange, noteDataChange);
    return res;
  };
}
