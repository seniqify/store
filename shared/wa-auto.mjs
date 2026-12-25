/**
 * shared/wa-auto.mjs - an automatic message (order, shipping, cart, review) from
 * the shop's own number. The database decided that when the message was claimed
 * (wa_auto_cover: no Coins taken) and remembers it by the message's reference.
 *
 *   const own = await autoSend(deps, { ref, auto, lang, receiver, values });
 *   own === null   not from the shop's number: send it as before
 *   own.sent       true / false, with own.status and own.error
 */
import { AUTO, autoShown } from './wa-text.mjs';
import { autoMessage, addressed } from './wa-template.mjs';
import { GRAPH_VERSION, isTokenDead, makeGraph, openToken } from './wa-graph.mjs';

export async function autoSend({ rpc, graph, env }, { ref, auto, lang = 'en', receiver, values }) {
  if (!AUTO[auto]) return null;
  const shown = { en: { ...autoShown(auto, 'en', values), auto }, ...(AUTO[auto].mr ? { mr: { ...autoShown(auto, 'mr', values), auto } } : {}) };
  let open;
  try {
    open = await rpc('wa_auto_open', { p_ref: ref, p_auto: auto, p_lang: lang, p_receiver: String(receiver || ''), p_body: shown, p_text: AUTO[auto].name });
  } catch (e) {
    // The part is not in the database (or cannot be reached): as before.
    console.error('own number: could not open', ref, e?.message);
    return null;
  }
  if (!open) return null;
  if (!open.ok) return { sent: false, status: null, error: `own number: ${open.reason}` };
  const close = (id, code, error) => rpc('wa_send_close', { p_slug: open.store_slug, p_id: open.id, p_wamid: id, p_code: code, p_error: error });
  try {
    const token = await openToken(open.token, env.tokenKey, open.store_slug);
    const r = await graph.post(`${open.phone_number_id}/messages`, { token, body: addressed(autoMessage(auto, open.lang, open.template, values), open) });
    await close(String(r?.messages?.[0]?.id || ''), null, null);
    return { sent: true, status: 200, error: '' };
  } catch (e) {
    await close(null, Number(e?.code) || 0, String(e?.message || 'failed').slice(0, 300)).catch(() => {});
    if (isTokenDead(e)) await rpc('wa_account_set', { p_slug: open.store_slug, p_x: { status_reason: 'token' } }).catch(() => {});
    return { sent: false, status: Number(e?.status) || null, error: `own number: ${e?.code || ''} ${e?.message || 'failed'}`.slice(0, 300) };
  }
}

/**
 * For the functions that already send these messages (send-otp, ship-updates,
 * cart-reminders, review-asks): one question before they call the provider.
 *
 *   const own = await fromOwn({ ref, auto, lang, receiver, values });
 *   if (own) use own.sent / own.status / own.error, else send as before.
 *
 * Until the secret is set nothing is asked at all. Never throws.
 */
export function ownSender(client, env, { fetch: f = fetch } = {}) {
  const tokenKey = env('WA_TOKEN_KEY') || '';
  if (!tokenKey) return async () => null;
  const rpc = async (name, args) => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data;
  };
  const deps = { rpc, graph: makeGraph({ fetch: f, version: env('WA_GRAPH_VERSION') || GRAPH_VERSION }), env: { tokenKey } };
  return async (m) => {
    try { return await autoSend(deps, m); } catch (e) { return { sent: false, status: null, error: `own number: ${e?.message || 'failed'}`.slice(0, 300) }; }
  };
}
