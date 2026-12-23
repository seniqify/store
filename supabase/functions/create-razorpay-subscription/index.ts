import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { razorpayAccounts, accountForPlan, basicAuth } from '../../../shared/razorpay-accounts.mjs';
import { couponFor } from '../../../shared/plan-coupons.mjs';

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Razorpay Plan IDs. account -> plan -> period -> plan_id.
//
// A plan_id belongs to ONE Razorpay account. 2026-12-13: PocketLink's own
// account ('pocketlink', shared/razorpay-accounts.mjs) takes new subscriptions
// once its keys are set AND its plan below is real; until then, or for a plan
// it does not have, the first account sells it as before.
//
// 2026-12 pricing: PocketLink is ONE plan with every feature, sold as three
// packages — 3 months ₹3,999, 6 months ₹7,499, 12 months ₹14,999 — and no
// monthly plan for new shops. (2026-11 was ₹1,499/mo · ₹14,999/yr.) It includes
// every feature (see src/utils/planLimits.js). The internal key stays
// 'premium' because that key is already recorded on stores and carried through
// the subscription notes + webhook, so collapsing the tiers needed no migration.
//
// IMPORTANT: changing a plan_id here only affects NEW subscriptions. Existing
// mandates keep charging the plan_id they were created with inside Razorpay, so
// grandfathered customers are untouched by this map.
//
// Retired but permanent (existing mandates keep renewing on them):
//   premium 1099 : plan_TX4Yj0ktnJ9Ic3 / plan_TX4a4orxglrlrC   (2026-09-01 to 2026-11-10)
//   starter  149 : plan_T534Tj7pKAPhOP / plan_T534TvGMXAl18M
//   pro      249 : plan_Szqmme5MgX3kcg / plan_SzqmmuDV66K4lm
//   business 199 : plan_T8tUVJDyKVHUqA / plan_T8tUVTmHtEauYl
//   premium  599 : plan_T8tUVd3OJkD8m8 / plan_T8tUVnFLUkTGYl
//   prem+   1000 : plan_SzqmnPq8JoWcSc / plan_SzqmnZ9M5keufj
const PLAN_IDS: Record<string, Record<string, Record<string, string>>> = {
  // PocketLink's own account (own name, current account, GST), 2026-12-13.
  // The founder created these three plans there; ids read from the account's
  // own API (live mode), not from a screenshot.
  pocketlink: {
    premium: {
      quarterly:  'plan_UBUKhu4HPAg2CM',   // every 3 months, ₹3,999
      halfyearly: 'plan_UBULcaARmzp9sm',   // every 6 months, ₹7,499
      yearly:     'plan_UBUMMXzlqgZtgZ',   // every year, ₹14,999
    },
  },

  // The first account: everything sold until the switch.
  first: {
    // THE plan — ₹1,499/mo · ₹14,999/yr (created by the founder 2026-11-10, GST-inclusive).
    // The amount debited is the plan_id's amount, NEVER the price shown in the UI:
    // if you change the displayed price, create new plans and swap these ids, and
    // always deploy this function BEFORE the front-end.
    //   quarterly  = every 3 months, ₹3,999   (created by the founder 2026-12-13)
    //   halfyearly = every 6 months, ₹7,499   (created by the founder 2026-12-13)
    //   yearly     = every 12 months, ₹14,999 (2026-11, unchanged)
    // The ₹1,499 monthly plan (plan_TyU4ENXi9KxW9n) is no longer sold; mandates
    // already on it keep renewing inside Razorpay.
    premium: {
      quarterly:  'plan_UBM8TdqtYJuPgm',
      halfyearly: 'plan_UBMBCdQkOBaTol',
      yearly:     'plan_TyU4sh6IHQeujG',
    },

    // Legacy keys kept so any in-flight/grandfathered checkout still resolves.
    starter:      { monthly: 'plan_T534Tj7pKAPhOP', yearly: 'plan_T534TvGMXAl18M' },
    pro:          { monthly: 'plan_Szqmme5MgX3kcg', yearly: 'plan_SzqmmuDV66K4lm' },
    business:     { monthly: 'plan_T8tUVJDyKVHUqA', yearly: 'plan_T8tUVTmHtEauYl' },
    premium_plus: { monthly: 'plan_SzqmnPq8JoWcSc', yearly: 'plan_SzqmnZ9M5keufj' },
  },
};

// Razorpay offers for promo codes (shared/plan-coupons.mjs). account -> code -> offer_id.
// An offer is made in that account's Razorpay dashboard and belongs to it alone;
// a code with no offer here is refused ("not ready yet"), never sold at full price.
const OFFER_IDS: Record<string, Record<string, string>> = {
  pocketlink: {
    SAVE1000: '',   // ₹1,000 off the yearly plan, first payment only (founder to create)
  },
};
const isRealOfferId = (id: string | undefined) => typeof id === 'string' && /^offer_[A-Za-z0-9]+$/.test(id);

// How many billing cycles the mandate runs for before it ends (≈10 years each).
const TOTAL_COUNT: Record<string, number> = { monthly: 120, quarterly: 40, halfyearly: 20, yearly: 10 };

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const { plan, period = 'halfyearly', phone, coupon } = await req.json();

    const known = Object.values(PLAN_IDS).some((byPlan) => byPlan[plan]?.[period]);
    if (!known) throw new Error('Invalid plan or billing period');

    const accounts = razorpayAccounts((n) => Deno.env.get(n));
    if (accounts.all.length === 0) throw new Error('Razorpay credentials not configured');
    // Fail loudly rather than silently charging a wrong/stale amount: only a
    // real plan_id on an account whose keys work (placeholders are refused).
    const pick = accountForPlan(accounts, PLAN_IDS, plan, period);
    if (!pick) {
      throw new Error('This package is not ready yet. Please pick another one or try again later.');
    }
    const { account, planId } = pick;

    // A promo code is checked here, never trusted from the browser: only the
    // package it is made for gets the offer, and the offer comes from our map.
    let offerId = '';
    if (coupon != null && String(coupon).trim() !== '') {
      const use = couponFor(coupon, plan, period, 0);
      if (!use.ok || use.def.kind !== 'discount') throw new Error(use.reason === 'period' ? 'This code works only on the 12-month package.' : 'That code isn’t valid.');
      offerId = OFFER_IDS[account.name]?.[use.def.code] ?? '';
      if (!isRealOfferId(offerId)) throw new Error('This code isn’t ready yet. Please try again later, or pay without it.');
    }

    // The ₹1,000 online tier (premium_plus) grants the same features as Pro, so
    // the store is recorded as 'premium' — only the debited amount differs. The
    // webhook + client read this from notes/echo when provisioning the store.
    const storePlan = plan === 'premium_plus' ? 'premium' : plan;

    const res = await fetch('https://api.razorpay.com/v1/subscriptions', {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': basicAuth(account),
      },
      body: JSON.stringify({
        plan_id:         planId,
        total_count:     TOTAL_COUNT[period] ?? 120,
        quantity:        1,
        customer_notify: 1,
        notes:           { plan: storePlan, period, phone: String(phone), account: account.name, ...(offerId ? { coupon: String(coupon).trim().toUpperCase() } : {}) },
        ...(offerId ? { offer_id: offerId } : {}),
      }),
    });

    const data = await res.json();

    if (!data.id) {
      throw new Error(data.error?.description ?? `Razorpay error: ${JSON.stringify(data)}`);
    }

    return new Response(
      JSON.stringify({ subscription_id: data.id, key_id: account.keyId, plan: storePlan, period }),
      { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } },
    );
  }
});
