import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { crypto }       from 'https://deno.land/std@0.168.0/crypto/mod.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { razorpayAccounts } from '../../../shared/razorpay-accounts.mjs';
import { planDescription } from '../../../shared/invoice.mjs';

const GRACE_MS = 3 * 86400 * 1000; // 3-day cushion so a slightly-late charge never downgrades a store

// Reverse of create-razorpay-subscription's PLAN_IDS: plan_id -> plan + period.
//
// A subscription created through PocketLink's checkout carries notes
// {plan, period, phone}. One created by hand in the Razorpay dashboard (a
// renewal link sent to a customer, say) carries NO notes at all — which used to
// make this webhook exit silently and drop a real payment on the floor. The
// plan_id is always present on the subscription entity, so it can stand in.
//
// Keep in sync with create-razorpay-subscription/index.ts.
const PLAN_BY_ID: Record<string, { plan: string; period: string }> = {
  // PocketLink's own Razorpay account (2026-12-13): 3 / 6 / 12 months
  plan_UBUKhu4HPAg2CM: { plan: 'premium', period: 'quarterly'  },
  plan_UBULcaARmzp9sm: { plan: 'premium', period: 'halfyearly' },
  plan_UBUMMXzlqgZtgZ: { plan: 'premium', period: 'yearly'  },
  // The first account:
  // Current plan — ₹1,499/mo · ₹14,999/yr (2026-11-10)
  plan_TyU4ENXi9KxW9n: { plan: 'premium', period: 'monthly' },
  plan_TyU4sh6IHQeujG: { plan: 'premium', period: 'yearly'  },
  // 3-month ₹3,999 and 6-month ₹7,499 packages (2026-12-13)
  plan_UBM8TdqtYJuPgm: { plan: 'premium', period: 'quarterly'  },
  plan_UBMBCdQkOBaTol: { plan: 'premium', period: 'halfyearly' },
  // ₹1,099/mo · ₹9,999/yr (2026-09-01 to 2026-11-10)
  plan_TX4Yj0ktnJ9Ic3: { plan: 'premium', period: 'monthly' },
  plan_TX4a4orxglrlrC: { plan: 'premium', period: 'yearly'  },
  // Retired but permanent — existing mandates keep renewing on these.
  plan_T534Tj7pKAPhOP: { plan: 'starter',  period: 'monthly' },
  plan_T534TvGMXAl18M: { plan: 'starter',  period: 'yearly'  },
  plan_Szqmme5MgX3kcg: { plan: 'pro',      period: 'monthly' },
  plan_SzqmmuDV66K4lm: { plan: 'pro',      period: 'yearly'  },
  plan_T8tUVJDyKVHUqA: { plan: 'business', period: 'monthly' },
  plan_T8tUVTmHtEauYl: { plan: 'business', period: 'yearly'  },
  plan_T8tUVd3OJkD8m8: { plan: 'premium',  period: 'monthly' },
  plan_T8tUVnFLUkTGYl: { plan: 'premium',  period: 'yearly'  },
  // premium_plus is recorded as 'premium' — only the debited amount differed.
  plan_SzqmnPq8JoWcSc: { plan: 'premium',  period: 'monthly' },
  plan_SzqmnZ9M5keufj: { plan: 'premium',  period: 'yearly'  },
};

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(sig)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Constant-time comparison of two hex strings.
function timingSafeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  try {
    const raw       = await req.text();
    const signature = req.headers.get('x-razorpay-signature') ?? '';
    // Both of PocketLink's Razorpay accounts send here (shared/razorpay-accounts.mjs):
    // the new one for new subscriptions, the first one for the mandates already on it.
    const hooks     = razorpayAccounts((n) => Deno.env.get(n)).webhooks;
    if (hooks.length === 0) throw new Error('Webhook secret not configured');

    // Verify the webhook came from Razorpay (from either account), and note
    // which account it was: only PocketLink's own account is invoiced.
    let account = '';
    for (const hook of hooks) {
      if (timingSafeEqual(await hmacHex(hook.secret, raw), signature)) { account = hook.name; break; }
    }
    if (!account) return new Response('Invalid signature', { status: 401 });

    const event = JSON.parse(raw);
    const type  = event.event as string;
    const sub   = event.payload?.subscription?.entity;
    const pay   = event.payload?.payment?.entity;
    if (!sub) {
      console.log(`razorpay-webhook: ignored ${type} (no subscription entity)`);
      return new Response('ok', { status: 200 });
    }

    // ── Identify the customer ────────────────────────────────────────────────
    // Prefer the notes our own checkout writes; fall back to the phone on the
    // payment entity, which Razorpay includes on subscription.charged. Without
    // this fallback a dashboard-created subscription is unattributable.
    const phone = sub.notes?.phone ?? pay?.contact ?? null;
    const fromNotes = Boolean(sub.notes?.phone);

    // Same idea for the plan: notes first, then the plan_id it is billing on.
    const mapped     = PLAN_BY_ID[String(sub.plan_id ?? '')] ?? null;
    const plan       = sub.notes?.plan ?? mapped?.plan ?? null;
    const period     = sub.notes?.period ?? mapped?.period ?? 'monthly';
    const currentEnd = sub.current_end ? sub.current_end * 1000 : Date.now();

    if (!phone) {
      // Nothing to match on. Log loudly — a real payment may have just been
      // dropped, and silence here is how that goes unnoticed for weeks.
      console.error(
        `razorpay-webhook: UNATTRIBUTABLE ${type} sub=${sub.id} plan_id=${sub.plan_id} ` +
        `— no notes.phone and no payment.contact. Payment may need manual provisioning.`,
      );
      return new Response('ok', { status: 200 });
    }

    // Decide the new expiry based on the event
    const CYCLE_DAYS: Record<string, number> = { monthly: 33, quarterly: 95, halfyearly: 186, yearly: 368 };
    const fallbackMs = (CYCLE_DAYS[period] ?? 33) * 86400000;
    let planExpiresAt: string | null = null;
    let active = false; // true for paid/active events (vs. a stop event)
    if (type === 'subscription.charged' || type === 'subscription.activated') {
      // Paid / now active → entitled until the next charge (+grace). On a fresh
      // activation current_end may not be set yet, so fall back to one cycle.
      const baseEnd = sub.current_end ? sub.current_end * 1000 : (Date.now() + fallbackMs);
      planExpiresAt = new Date(baseEnd + GRACE_MS).toISOString();
      active = true;
    } else if (
      type === 'subscription.cancelled' ||
      type === 'subscription.completed' ||
      type === 'subscription.halted' ||
      type === 'subscription.paused'
    ) {
      // Stops renewing → stays active until the end of the cycle already paid for
      planExpiresAt = new Date(currentEnd).toISOString();
    } else {
      console.log(`razorpay-webhook: no-op event ${type} sub=${sub.id}`);
      return new Response('ok', { status: 200 }); // authenticated/pending — nothing to do
    }

    // Update the store for this phone number (service-role bypasses RLS)
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const last10 = String(phone).replace(/\D/g, '').slice(-10);

    // Find the store. The subscription id it already records is the reliable
    // key: the phone the owner paid with is often not the shop's WhatsApp
    // number, and then a renewal matched nothing and was dropped. The phone is
    // the fallback for a first payment, before any store records the id.
    const { data: bySub, error: subErr } = await supabase
      .from('stores')
      .select('slug, config')
      .eq('config->>razorpaySubscriptionId', sub.id)
      .limit(1);
    if (subErr) {
      console.error(`razorpay-webhook: store lookup failed for ${type} sub=${sub.id}: ${subErr.message}`);
      return new Response('db_error', { status: 500 }); // Razorpay retries
    }
    let store = bySub?.[0] ?? null;
    let matchedBy = 'subscription';
    if (!store) {
      const { data: rows, error: phoneErr } = await supabase
        .from('stores')
        .select('slug, config')
        .filter('config->>whatsappNumber', 'ilike', `%${last10}`)
        // A shop deleted in PocketLink Admin is not the owner's shop any more:
        // they may have signed up again with this number (2026-12-12).
        .or('admin_status.is.null,admin_status.neq.deleted')
        .limit(1);
      if (phoneErr) {
        console.error(`razorpay-webhook: store lookup failed for ${type} sub=${sub.id}: ${phoneErr.message}`);
        return new Response('db_error', { status: 500 });
      }
      store = rows?.[0] ?? null;
      matchedBy = 'phone';
    }

    // Every charge is a payment to PocketLink: record it for its GST invoice
    // (supabase/invoices-forward.sql). Idempotent by payment id, so Razorpay's
    // retries and the other events of the same charge never make a second one.
    async function recordInvoice(db: ReturnType<typeof createClient>, slug: string | null): Promise<boolean> {
      if (type !== 'subscription.charged' || !pay?.id || pay?.status !== 'captured') return true;
      const day = (sec: unknown) => (Number(sec) > 0 ? new Date(Number(sec) * 1000 + 330 * 60000).toISOString().slice(0, 10) : null);
      const { error } = await db.rpc('pl_invoice_record', {
        p_payment_id: pay.id, p_account: account, p_slug: slug, p_kind: 'plan',
        p_description: planDescription(period), p_amount_paise: Number(pay.amount),
        p_paid_at: pay.created_at ? new Date(Number(pay.created_at) * 1000).toISOString() : new Date().toISOString(),
        p_method: pay.method ?? null, p_ref: sub.id, p_period_from: day(sub.current_start), p_period_to: day(sub.current_end),
        p_buyer_phone: last10,
      });
      if (error) {
        console.error(`razorpay-webhook: invoice record failed for ${pay.id}: ${error.message}`);
        return false;   // 500: Razorpay retries; everything above is safe to redo
      }
      return true;
    }

    if (store) {
      // A paid event never shortens what the store already has: events can
      // arrive out of order, and the daily subscription-sync may already have
      // moved the date forward.
      const prevMs = new Date(store.config?.planExpiresAt ?? '').getTime();
      if (active && Number.isFinite(prevMs) && planExpiresAt && prevMs > new Date(planExpiresAt).getTime()) {
        planExpiresAt = store.config.planExpiresAt;
      }
      const newConfig = {
        ...store.config,
        plan:                  plan ?? store.config.plan,
        planExpiresAt,
        razorpaySubscriptionId: sub.id,
      };
      const { error: updErr } = await supabase
        .from('stores')
        .update({ config: newConfig, updated_at: new Date().toISOString() })
        .eq('slug', store.slug);
      if (updErr) {
        console.error(`razorpay-webhook: could not save ${type} for ${store.slug}: ${updErr.message}`);
        return new Response('db_error', { status: 500 }); // Razorpay retries
      }
      console.log(
        `razorpay-webhook: ${type} → ${store.slug} plan=${plan} until=${planExpiresAt} ` +
        `(matched by ${matchedBy}; phone from ${fromNotes ? 'notes' : 'payment.contact'})`,
      );
      if (!(await recordInvoice(supabase, store.slug))) return new Response('db_error', { status: 500 });
    } else if (active && plan) {
      // No store yet → a first-time subscriber who paid but hasn't built their
      // store (or whose browser failed after paying). Record the paid plan by
      // phone so onboarding applies it automatically — no double payment, no
      // manual coupon needed. Mirrors the client's savePendingSignup.
      await supabase
        .from('pending_signups')
        .upsert(
          { phone: last10, plan, plan_expires_at: planExpiresAt, subscription_id: sub.id },
          { onConflict: 'phone' },
        );
      console.log(`razorpay-webhook: ${type} → no store for ${last10}, parked in pending_signups`);
      if (!(await recordInvoice(supabase, null))) return new Response('db_error', { status: 500 });
    } else {
      console.error(
        `razorpay-webhook: ${type} sub=${sub.id} phone=${last10} matched NO store and ` +
        `could not be parked (active=${active} plan=${plan}). Needs manual provisioning.`,
      );
    }

    return new Response('ok', { status: 200 });
  } catch (err) {
    // Always 200 so Razorpay doesn't hammer retries on our parsing bugs; log for debugging
    console.error('razorpay-webhook error:', (err as Error).message);
    return new Response('ok', { status: 200 });
  }
});
