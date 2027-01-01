// PocketLink Studio's data layer. Every call is a database function that asks who
// is signed in, with the 2-step code (supabase/studio-1-forward.sql); nothing
// here is trusted.
import { supabase } from '../lib/supabase';

const rpc = async (name, args) => {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw Object.assign(new Error(/fetch|network/i.test(error.message || '') ? 'No connection. Check your internet.' : error.message || 'Something went wrong'), { offline: /fetch|network/i.test(error.message || '') });
  return data;
};

/** { user_id, name, mfa, sell, people } or null for an account that may not open Studio. */
export const studioMe = () => rpc('studio_me');
export const studioHome = async () => (await rpc('studio_home'))?.themes || [];
export const studioOpen = (id) => rpc('studio_open', { p_id: id });
/** { ok: true, rev } or { ok: false, why: 'other' | 'gone', by, at }: somebody else saved since this was opened. */
export const studioSave = (id, rev, data) => rpc('studio_save', { p_id: id, p_rev: rev, p_data: data });
export const studioKeep = (id, label) => rpc('studio_keep', { p_id: id, p_label: label });
export const studioTest = (id, slug, on) => rpc('studio_test', { p_id: id, p_slug: slug, p_on: on });
export const studioSell = (id, rev, rupees, reason) => rpc('studio_sell', { p_id: id, p_rev: rev, p_price_paise: Math.round(rupees * 100), p_reason: reason || null });
export const studioOff = (id, reason) => rpc('studio_off', { p_id: id, p_reason: reason || null });
export const studioDelete = (id) => rpc('studio_delete', { p_id: id });
export const studioPeople = () => rpc('studio_people_list');
export const studioPerson = (user, on) => rpc('studio_people_set', { p_user: user, p_on: on });
