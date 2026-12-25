import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';

/**
 * A shop's own WhatsApp number, the browser side. Reading and small settings go
 * straight to PIN-checked database functions (supabase/wa-own-number-forward.sql);
 * everything that talks to Meta goes through the wa-shop edge function.
 */

const TRY = 'It did not work. Check your internet and try again.';

/** Is this feature not in the database at all (yet, or any more)? */
const isMissing = (error) => error?.code === 'PGRST202' || error?.code === '42883';

/**
 * The PIN was changed on another device: ask nothing more with the old one. These
 * screens ask every few seconds, each try counts as a wrong PIN, and ten of them
 * would lock the shop's address out for 15 minutes.
 */
const refused = new Set();
const signIn = () => Object.assign(new Error('Your PIN was changed. Lock Manage and sign in again.'), { refused: true });

async function read(name, slug, pin, args = {}) {
  const hashed = await hashPin(pin);
  if (refused.has(slug + hashed)) throw signIn();
  const { data, error } = await supabase.rpc(name, { p_slug: slug, p_hashed_pin: hashed, ...args });
  if (error) throw Object.assign(new Error(TRY), { missing: isMissing(error) });
  if (data === null) { refused.add(slug + hashed); throw signIn(); }
  return data;
}

/** Everything the page and the side menu need: see wa_state. { available: false } when it is not open for this shop. */
export async function waState(slug, pin) {
  try { return await read('wa_state', slug, pin); } catch (e) { return { available: false, failed: !e.missing && !e.refused }; }
}
export const waChats = (slug, pin, { q = '', filter = 'all', before = null, limit = 40 } = {}) => read('wa_chat_list', slug, pin, { p_q: q, p_filter: filter, p_before: before, p_limit: limit });
export const waChat = (slug, pin, id, before = null) => read('wa_chat_get', slug, pin, { p_chat: id, p_before: before });
export const waTemplates = (slug, pin) => read('wa_template_list', slug, pin);
export const waCampaigns = (slug, pin) => read('wa_campaign_list', slug, pin);
export const waCampaign = (slug, pin, id) => read('wa_campaign_get', slug, pin, { p_id: id });
export const waCampaignStop = (slug, pin, id) => read('wa_campaign_stop', slug, pin, { p_id: id });
export const waGroups = (slug, pin) => read('wa_groups', slug, pin);
export const waSetQuick = (slug, pin, list) => read('wa_set_quick', slug, pin, { p_list: list });
export const waSetAuto = (slug, pin, { own = null, confirm = null }) => read('wa_set_auto', slug, pin, { p_own: own, p_confirm: confirm });

/** Do something through the server. Resolves its answer, or throws with a sentence for the shop. */
export async function waDo(slug, pin, action, body = {}) {
  const hashed = await hashPin(pin);
  if (refused.has(slug + hashed)) throw signIn();
  const { data, error } = await supabase.functions.invoke('wa-shop', { body: { slug, hashed_pin: hashed, action, ...body } });
  if (error || !data) throw new Error(TRY);
  if (data.reason === 'pin') { refused.add(slug + hashed); throw signIn(); }
  if (data.error) throw Object.assign(new Error(data.error), { reason: data.reason || null });
  return data;
}

/** The customer sees two blue ticks and the unread number goes. Never throws. */
export async function waSeen(slug, pin, chat) {
  try { await read('wa_mark_read', slug, pin, { p_chat: chat }); await waDo(slug, pin, 'seen', { chat }); } catch { /* the next open does it */ }
}

/** Which shop a campaign's link opens, or null. Public. */
export async function waOpenLink(token) {
  try { const { data, error } = await supabase.rpc('wa_open_link', { p_token: String(token || '') }); return error || !data?.store_slug ? null : data; } catch { return null; }
}
export const isWaLink = (token) => /^w_[0-9a-f]{32}$/.test(String(token || ''));
