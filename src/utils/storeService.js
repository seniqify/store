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
 */
export async function updateStore(slug, config, pin) {
  const hashed = await hashPin(pin);
  // eslint-disable-next-line no-unused-vars
  const { adminStatus: _adminStatus, ...clean } = config || {};
  const { data, error } = await supabase.rpc('update_store_config', {
    p_slug: slug, p_hashed_pin: hashed, p_config: clean,
  });
  if (error) throw new Error(error.message);
  if (data === false) throw new Error('Could not save — please re-enter your PIN and try again.');
}

/**
 * Upgrade / renew an existing store's plan (after a paid purchase or coupon).
 * Merges the new plan + optional trial expiry into the stored config — used so
 * renewals upgrade the existing page instead of creating a new one.
 * Pass `subscriptionId` to record the Razorpay auto-debit subscription.
 */
export async function upgradePlan(slug, plan, planExpiresAt = null, subscriptionId = null) {
  // Touches only plan/billing fields server-side (upgrade_store_plan RPC) — it
  // can't overwrite the rest of the store, even without a PIN.
  const { error } = await supabase.rpc('upgrade_store_plan', {
    p_slug: slug, p_plan: plan, p_expires: planExpiresAt, p_sub_id: subscriptionId,
  });
  if (error) throw new Error(error.message);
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
 * Permanently delete a store after PIN is verified.
 * Caller must verify PIN first via verifyPin(); this just does the DELETE.
 */
export async function deleteStore(slug) {
  const { error } = await supabase
    .from('stores')
    .delete()
    .eq('slug', slug);

  if (error) throw new Error(error.message);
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

// ── Pending signups ────────────────────────────────────────────────────────
// A customer can pay BEFORE building their store (pay → onboarding). If they
// leave mid-onboarding, the payment must not be lost: we record it by phone so
// a returning, OTP-verified user resumes onboarding instead of paying again.

/** Record a paid-but-not-yet-built signup, keyed by phone (last 10 digits). */
export async function savePendingSignup(phone, plan, planExpiresAt = null, subscriptionId = null) {
  const last10 = String(phone).replace(/\D/g, '').slice(-10);
  if (!last10) return;
  await supabase.from('pending_signups').upsert(
    { phone: last10, plan, plan_expires_at: planExpiresAt, subscription_id: subscriptionId },
    { onConflict: 'phone' },
  );
}

/**
 * Look up a pending paid signup. Returns { plan, planExpiresAt, subscriptionId } or null.
 * A plan whose term has already ended counts as none: resuming onto it would
 * launch a store that is expired on day one (a free month claimed in August,
 * finished in October), so the caller sends them to pick a plan instead.
 */
export async function getPendingSignup(phone) {
  const last10 = String(phone).replace(/\D/g, '').slice(-10);
  if (!last10) return null;
  const { data } = await supabase
    .from('pending_signups')
    .select('plan, plan_expires_at, subscription_id')
    .eq('phone', last10)
    .maybeSingle();
  if (!data) return null;
  if (planTermEnded(data.plan_expires_at)) return null;
  return { plan: data.plan, planExpiresAt: data.plan_expires_at, subscriptionId: data.subscription_id };
}

/** Clear a pending signup once the store is actually created. */
export async function clearPendingSignup(phone) {
  const last10 = String(phone).replace(/\D/g, '').slice(-10);
  if (!last10) return;
  await supabase.from('pending_signups').delete().eq('phone', last10);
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
