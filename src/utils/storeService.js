import { supabase } from '../lib/supabase';
import { hashPin }  from './pinHash';
import { planTermEnded } from './planLimits';

/** Fetch a store config from DB by slug. Returns null if not found.
 *  Reads `public_config`: the stored config minus the owner's sign-up phone,
 *  which only the server uses. It is the only config the browser may read
 *  (every public read here and in api/ asks for `config:public_config`). */
export async function fetchStore(slug) {
  const { data, error } = await supabase
    .from('stores')
    .select('config:public_config, admin_status')
    .eq('slug', slug)
    .single();

  if (error || !data) return null;
  // plan is stored inside config JSONB; default to 'free' if absent.
  // adminStatus ('paused' | 'deleted', set in PocketLink Admin) lives in its own
  // column; it rides along for the page to show "closed", and updateStore
  // never writes it back into config.
  return { ...data.config, plan: data.config?.plan ?? 'free', adminStatus: data.admin_status || null };
}

/**
 * A shop deleted in PocketLink Admin no longer counts as the owner's shop: it
 * is kept 30 days so it can be restored, but its number is free to sign up
 * again (2026-12-12). A paused shop still counts. Applied to every lookup of a
 * shop by its WhatsApp number.
 */
export const NOT_DELETED = 'admin_status.is.null,admin_status.neq.deleted';

/** Save a brand-new store to DB. Hashes PIN before storing. Throws on error. */
export async function createStore(config, pin, ownerPhone = null) {
  // Block duplicate stores for the same WhatsApp number
  const last10 = String(config.whatsappNumber || '').replace(/\D/g, '').slice(-10);
  if (last10) {
    const { data: existing } = await supabase
      .from('stores')
      .select('slug')
      .filter('public_config->>whatsappNumber', 'ilike', `%${last10}`)
      .or(NOT_DELETED)
      .limit(1);
    if (existing?.length) {
      throw new Error(
        `A store already exists for this WhatsApp number. Visit /${existing[0].slug} to manage it.`
      );
    }
  }

  const hashedPin = await hashPin(pin);
  // Honour the chosen plan + trial expiry (was previously forced to 'free',
  // which dropped paid plans). Defaults keep brand-new free stores unchanged.
  const configToSave = {
    ...config,
    plan:          config.plan ?? 'free',
    planExpiresAt: config.planExpiresAt ?? null,
    ownerPhone,
  };
  const { error } = await supabase
    .from('stores')
    .insert({
      slug:   config.slug,
      config: configToSave,
      pin:    hashedPin,
    });

  if (error) throw new Error(error.message);
}

/**
 * Update an existing store's config. PIN-checked server-side via the
 * update_store_config RPC (the table no longer allows public UPDATE). The RPC
 * preserves the server-managed plan/billing fields, so this can't self-upgrade.
 * `privateKnown`: this page has read the private part of the shop (fetchPrivate),
 * so what is missing here is gone. Otherwise the server keeps the one it has.
 */
export async function updateStore(slug, config, pin, { privateKnown = false } = {}) {
  const hashed = await hashPin(pin);
  // eslint-disable-next-line no-unused-vars
  const { adminStatus: _adminStatus, ...clean } = config || {};
  const { data, error } = await supabase.rpc('update_store_config', {
    p_slug: slug, p_hashed_pin: hashed, p_config: privateKnown ? { ...clean, privateKnown: true } : clean,
  });
  if (error) throw new Error(error.message);
  if (data === false) throw new Error('Could not save — please re-enter your PIN and try again.');
}

/**
 * The private part of the shop, read with the PIN (shared/shop-private.mjs), or
 * null when it could not be read (then a save leaves the stored one alone).
 */
export async function fetchPrivate(slug, pin) {
  try {
    const { data, error } = await supabase.rpc('store_private', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
    return !error && data?.products ? data : null;
  } catch {
    return null;
  }
}

/**
 * Verify PIN via verify_store_pin — the one throttled check (10 wrong tries per
 * address per store per 15 minutes, 50 store-wide).
 *
 * There is deliberately no fallback. This used to read stores.pin and compare in
 * the browser when the RPC errored, which is a 4-digit guess with no limit and
 * no record; it survived only because anon cannot read that column. An RPC error
 * means "could not check", and that is not a reason to let somebody in.
 */
export async function verifyPin(slug, pin) {
  const hashedPin = await hashPin(pin);

  const { data, error } = await supabase.rpc('verify_store_pin', {
    p_slug:       slug,
    p_hashed_pin: hashedPin,
  });

  if (error) {
    console.error('verifyPin failed:', error.message);
    return false;
  }

  return Boolean(data);
}

/**
 * Reset PIN after proving control of the store's WhatsApp number via a one-time
 * OTP (sent through otpService). The RPC verifies, server-side, that the OTP is
 * valid + unexpired AND that the number matches the store — so knowing the
 * (public) number alone is no longer enough to take over a store.
 * Throws if the OTP/number is invalid.
 */
export async function resetPin(slug, newPin, whatsappNumber, code) {
  const hashedPin = await hashPin(newPin);
  const { data, error } = await supabase.rpc('reset_store_pin', {
    p_slug: slug, p_whatsapp: whatsappNumber, p_code: String(code || ''), p_new_hashed_pin: hashedPin,
  });
  if (error) throw new Error(error.message);
  if (data === false) throw new Error('Incorrect or expired OTP. Please try again.');
}

/**
 * The owner's "Delete this page": the shop closes at once and is kept 30 days
 * (PocketLink Admin can bring it back). Throws with a message to show.
 */
export async function removeStore(slug, pin) {
  const { data, error } = await supabase.rpc('store_remove', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
  if (error?.code === '42501') throw new Error('Incorrect PIN.');
  if (error) throw new Error('Delete failed. Please try again.');
  if (data?.result === 'autopay') {
    throw new Error('Your plan renews by auto-pay. Message PocketLink on WhatsApp: we stop the auto-pay first, then the page is deleted.');
  }
  if (data?.result !== 'removed') throw new Error('Delete failed. Please try again.');
}

/** Check if a store exists for a given phone number. Returns slug or null. */
export async function findStoreByPhone(phone) {
  const last10 = String(phone).replace(/\D/g, '').slice(-10);
  if (!last10) return null;
  const { data } = await supabase
    .from('stores')
    .select('slug')
    .filter('public_config->>whatsappNumber', 'ilike', `%${last10}`)
    .or(NOT_DELETED)
    .limit(1);
  return data?.[0]?.slug ?? null;
}

/**
 * Read-only: list all stores for the public marketplace/discovery page.
 * Returns an array of card-shaped config objects, each with its `slug`.
 * Selects ONLY the fields the marketplace card needs — never the heavy
 * `products` array — so the payload stays small as the store count grows.
 * Writes nothing — safe for anonymous/public use. Only named stores are returned.
 */
export async function listStores() {
  // Preferred source: the `marketplace_listing` view, which adds a `search_text`
  // column (store name + category + tagline + product names) so the marketplace
  // can match an item search — not just the store name. If the view isn't
  // present yet (migration not run), fall back to the base table so the
  // marketplace still works (just without product-level search).
  const viewCols =
    'slug, created_at, businessName, tagline, category, businessType, city, state, area, ' +
    'address, logo, logoEmoji, coverImage, whatsappNumber, theme, hours, search_text';
  const [viaView, closed] = await Promise.all([
    supabase.from('marketplace_listing').select(viewCols).limit(500),
    // Shops paused or deleted in PocketLink Admin are not listed.
    supabase.from('stores').select('slug').not('admin_status', 'is', null).limit(1000),
  ]);
  const hidden = new Set((closed.error ? [] : closed.data || []).map((r) => r.slug));
  if (!viaView.error && viaView.data) {
    return viaView.data.filter((c) => c && c.businessName && !hidden.has(c.slug));
  }

  const { data, error } = await supabase
    .from('stores')
    .select(`slug, created_at,
      businessName:public_config->>businessName, tagline:public_config->>tagline,
      category:public_config->>category, businessType:public_config->>businessType,
      city:public_config->>city, state:public_config->>state, area:public_config->>area,
      address:public_config->>address, logo:public_config->>logo, logoEmoji:public_config->>logoEmoji,
      coverImage:public_config->>coverImage, whatsappNumber:public_config->>whatsappNumber,
      theme:public_config->theme, hours:public_config->hours`)
    .limit(500);

  if (error || !data) return [];
  return data.filter((c) => c && c.businessName && !hidden.has(c.slug));
}

// ── A plan waiting for its shop ────────────────────────────────────────────
// A customer can pay, or use a free-plan code, BEFORE building their shop. The
// server keeps that plan for their number (plan-activate, razorpay-webhook,
// plan_code_claim), and the new shop gets it when it is saved (the database's
// stores_signup_plan rule). The browser only asks whether one is waiting.

/**
 * A plan waiting for this number: { plan, planExpiresAt } or null. One whose term
 * has already ended counts as none: resuming onto it would launch a store that is
 * expired on day one (a free month claimed in August, finished in October).
 */
export async function getPendingSignup(phone) {
  const last10 = String(phone).replace(/\D/g, '').slice(-10);
  if (!last10) return null;
  const { data } = await supabase.rpc('pending_signup_get', { p_phone: last10 });
  if (!data?.plan) return null;
  if (planTermEnded(data.planExpiresAt)) return null;
  return { plan: data.plan, planExpiresAt: data.planExpiresAt };
}

/** What a free-plan code gives: { plan, days, label }, or null when it is not one. Throws when it could not be asked. */
export async function checkPlanCode(code) {
  const { data, error } = await supabase.rpc('plan_code_check', { p_code: String(code || '') });
  if (error) throw new Error('Could not check the code. Please try again.');
  return data?.plan ? data : null;
}

/** Use a free-plan code for this number: { ok, shop, plan, until } or { ok: false, reason, until }. Throws when it could not be asked. */
export async function claimPlanCode(code, phone) {
  const { data, error } = await supabase.rpc('plan_code_claim', { p_code: String(code || ''), p_phone: String(phone || '') });
  if (error || !data) throw new Error('Could not apply the code. Please try again or message us on WhatsApp.');
  return data;
}

/** Check if a slug already exists in DB. */
export async function slugExists(slug) {
  const { data } = await supabase
    .from('stores')
    .select('slug')
    .eq('slug', slug)
    .maybeSingle();

  return Boolean(data);
}
