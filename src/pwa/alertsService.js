/**
 * Order alerts: the database calls (supabase/push-alerts-forward.sql).
 * Owner calls carry the shop PIN, hashed as every Manage call is; a customer's
 * carries the order's secret link token. Every call resolves, never throws.
 */
import { supabase } from '../lib/supabase';
import { hashPin } from '../utils/pinHash';
import { deviceLabel } from './pwa.js';

const fail = (reason = 'network') => ({ ok: false, reason });

/** This device rings for the shop's alerts. */
export async function addOwnerDevice(slug, pin, sub) {
  try {
    const { data, error } = await supabase.rpc('push_owner_subscribe', {
      p_slug: slug, p_hashed_pin: await hashPin(pin),
      p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth, p_label: deviceLabel(),
    });
    return error ? fail() : (data || fail());
  } catch {
    return fail();
  }
}

/** The shop's devices: [{ id, label, created_at, last_sent_at, working }]. */
export async function listOwnerDevices(slug, pin) {
  try {
    const { data, error } = await supabase.rpc('push_owner_devices', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
    return error || !data?.ok ? fail(data?.reason) : { ok: true, devices: data.devices || [] };
  } catch {
    return fail();
  }
}

export async function removeOwnerDevice(slug, pin, { id = null, endpoint = null } = {}) {
  try {
    const { data, error } = await supabase.rpc('push_owner_remove', {
      p_slug: slug, p_hashed_pin: await hashPin(pin), p_id: id, p_endpoint: endpoint,
    });
    return error ? fail() : (data || fail());
  } catch {
    return fail();
  }
}

/** A test alert to every device of the shop. { ok } or { ok: false, reason: 'no_devices' | 'too_soon' | ... } */
export async function sendTestAlert(slug, pin) {
  try {
    const { data, error } = await supabase.rpc('push_owner_test', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
    return error ? fail() : (data || fail());
  } catch {
    return fail();
  }
}

/** A customer's device gets this one order's updates. */
export async function addCustomerDevice(token, sub) {
  try {
    const { data, error } = await supabase.rpc('push_customer_subscribe', {
      p_token: token, p_endpoint: sub.endpoint, p_p256dh: sub.p256dh, p_auth: sub.auth,
    });
    return error ? fail() : (data || fail());
  } catch {
    return fail();
  }
}

export { ALERT_KINDS, alertKindsFor, alertSettings } from './alertSettings.js';
