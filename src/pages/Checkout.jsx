import { useState } from 'react';
import { Link, Navigate, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { validateCoupon, couponFor } from '../utils/coupons';
import { findStoreByPhone, upgradePlan, savePendingSignup, fetchStore } from '../utils/storeService';
import { activatePaidPlan, logActivation } from '../utils/planActivation';
import { PRICE, packageFor } from '../utils/planLimits';
import { tagEvent } from '../config/siteTags.js';

// Display names follow the pricing page: internal key 'business' = Growth,
// 'premium' = Pro. ('pro' key is the retired ₹249 tier — grandfathered only.)
const PLAN_INFO = {
  pro: {
    name:  'Pro (legacy)',
    color: '#10b981',
    features: ['50 products', '10 categories', 'Verified badge', 'Order history'],
  },
  business: {
    name:  'Growth',
    color: '#10b981',
    features: ['50 products', 'Verified badge', 'Variants & coupons', 'AI assistant + priority support'],
  },
  premium: {
    name:  'PocketLink',
    color: '#10b981',
    features: ['Unlimited products', 'Online payments + shipping', 'Facebook & Instagram ads', 'Profit tracking + AI insights'],
  },
  // ₹1,000 online tier — same Pro features, self-serve. Recorded as 'premium'.
  premium_plus: {
    name:  'Pro',
    color: '#8b5cf6',
    features: ['Unlimited products', 'Unlimited AI + insights', 'Advanced analytics', 'Auto updates + offers engine'],
  },
};

const PERIOD_LABEL = {
  monthly:    'Monthly',
  quarterly:  '3 months',
  halfyearly: '6 months',
  yearly:     '12 months',
};

// One paid term, in days, with a few days' cushion: the razorpay-webhook moves
// the end forward on each successful renewal (shared/razorpay-plans.mjs CYCLE_DAYS).
const TERM_DAYS = { monthly: 33, quarterly: 95, halfyearly: 186, yearly: 368 };

/** An ISO time `days` from now (outside the component: it reads the clock). */
function daysFromNow(days) {
  return new Date(Date.now() + days * 86400000).toISOString();
}

// Display only — the amount actually debited comes from the Razorpay plan_id on
// the backend (create-razorpay-subscription). These MUST match those plan_ids.
const CHARGES = {
  pro:          { monthly: 249,  yearly: 2490 },   // legacy, grandfathered
  business:     { monthly: 199,  yearly: 1999 },   // Growth — grandfathered renewals only
  // THE plan — PRICE in planLimits.js. No monthly for new shops (2026-12).
  premium:      { quarterly: PRICE.quarterly, halfyearly: PRICE.halfyearly, yearly: PRICE.yearly },
  premium_plus: { monthly: 1000, yearly: 10000 },  // retired tier — grandfathered links only
};

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (window.Razorpay) { resolve(true); return; }
    const script    = document.createElement('script');
    script.src      = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload   = () => resolve(true);
    script.onerror  = () => resolve(false);
    document.body.appendChild(script);
  });
}

// Retry a flaky async step (a transient DB/network blip shouldn't lose a paid plan).
async function retry(fn, tries = 3, delayMs = 700) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) { lastErr = e; if (i < tries - 1) await new Promise((r) => setTimeout(r, delayMs)); }
  }
  throw lastErr;
}

// Shown when the payment was (likely) captured but a follow-up step on our side
// hiccuped. The razorpay-webhook provisions the plan server-side regardless, so
// we reassure instead of telling a paying customer their payment "failed".
const PAID_BUT_PENDING =
  'If money was deducted, please do NOT pay again — your plan will activate within a few minutes. ' +
  'Message us on WhatsApp if it doesn’t.';

export default function Checkout() {
  const { plan: planKey }  = useParams();
  const [searchParams]     = useSearchParams();
  const navigate           = useNavigate();
  const period             = searchParams.get('period') || 'halfyearly';
  const plan               = PLAN_INFO[planKey];

  const [paying,   setPaying]   = useState(false);
  const [payError, setPayError] = useState('');
  // A shared promo link can carry the code: /checkout/premium?period=yearly&code=SAVE1000
  const [coupon,      setCoupon]      = useState(() => String(searchParams.get('code') || '').toUpperCase().slice(0, 20));
  const [applied,     setApplied]     = useState(null);   // coupon def once applied
  const [couponError, setCouponError] = useState('');

  const phone  = sessionStorage.getItem('pocketlink_verified_phone');
  const amount = CHARGES[planKey]?.[period];
  // A discount code takes rupees off the first payment (Razorpay applies it);
  // a free code skips payment altogether.
  const freeCode = applied?.kind === 'free';
  const offCode  = applied?.kind === 'discount';
  const payNow   = offCode ? Math.max(0, amount - applied.off) : amount;
  // The ₹1,000 online tier bills via the premium_plus plan_id but grants Pro —
  // so the store is provisioned as 'premium'. planKey stays for the Razorpay call.
  const storePlan = planKey === 'premium_plus' ? 'premium' : planKey;

  // An old or unknown link (e.g. ?period=monthly, no longer sold) goes to the
  // packages. <Navigate>, not navigate(): a navigate() during render is ignored.
  if (!plan || !amount) return <Navigate to="/plans" replace />;
  if (!phone)           return <Navigate to="/start" replace />;

  // How long a paid term stays active before the next auto-charge (+grace).
  // The razorpay-webhook pushes this forward on each successful renewal.
  function termExpiry(per) {
    return daysFromNow(TERM_DAYS[per] ?? 33);
  }

  async function handlePay() {
    setPaying(true);
    setPayError('');
    tagEvent('checkout', { value: payNow, plan: PERIOD_LABEL[period] });

    try {
      // 1. Load Razorpay JS
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Could not load payment SDK. Check your connection.');

      // 2. Create an auto-debit subscription on the backend
      const { data: subData } = await supabase.functions.invoke('create-razorpay-subscription', {
        body: { plan: planKey, period, phone, ...(offCode ? { coupon: applied.code } : {}) },
      });

      if (subData?.error || !subData?.subscription_id) {
        throw new Error(subData?.error ?? 'Could not start the subscription.');
      }

      // 3. Open Razorpay checkout for the mandate (amount comes from the plan)
      await new Promise((resolve, reject) => {
        const options = {
          key:             subData.key_id,
          subscription_id: subData.subscription_id,
          name:            'PocketLink',
          description:     `${plan.name} Plan · ${PERIOD_LABEL[period]} · auto-renews`,
          prefill:         { contact: phone.replace('91', '') },
          theme:           { color: plan.color },
          modal: {
            ondismiss: () => {
              setPaying(false);
              setPayError('Payment was cancelled. You can try again.');
              resolve(null);
            },
          },
          handler: async (response) => {
            // Razorpay has captured the payment by the time this fires. From here
            // on we NEVER tell the customer their payment "failed" — the webhook
            // provisions the plan server-side as a safety net, so any hiccup on
            // our side should reassure, not alarm.
            tagEvent('paid', { value: payNow, id: response.razorpay_payment_id, plan: PERIOD_LABEL[period] });
            try {
              // 4. Hand the three identifiers to provisioning. Which path runs
              //    depends on whether a store already exists — see below.
              await provisionPaidPlan({
                subscriptionId: subData.subscription_id,
                paymentId:      response.razorpay_payment_id,
                signature:      response.razorpay_signature,
              });
              resolve(true);
            } catch {
              // Payment almost certainly succeeded but a follow-up step failed.
              // The webhook will still provision the plan — reassure the customer.
              setPaying(false);
              setPayError(PAID_BUT_PENDING);
              resolve(null);
            }
          },
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', (resp) => {
          reject(new Error(resp.error?.description ?? 'Payment failed. Please try again.'));
        });
        rzp.open();
      });
    } catch (err) {
      setPayError(err.message ?? 'Something went wrong. Please try again.');
      setPaying(false);
    }
  }

  // Apply the just-paid plan.
  //
  // ── EXISTING STORE ── the path phase 3C migrates.
  //    plan-activate is asked to activate, using ONLY the three identifiers
  //    Razorpay returned. It verifies the signature, fetches the subscription
  //    itself, and derives the plan, the window, the store and the billing
  //    cycle server-side. Nothing here decides any of that any more.
  //
  //    On success we are done: upgradePlan() is NOT called, and no plan field
  //    is written from the browser.
  //
  //    On a DEFINITIVE refusal we stop and reassure. We do NOT fall back —
  //    falling back would launder a rejected activation into a browser-authored
  //    one, which is the hole this phase exists to close. The webhook still
  //    provisions, so the merchant gets their plan moments later.
  //
  //    On a TRANSIENT failure, after the retries inside activatePaidPlan have
  //    already been spent, we run the legacy path exactly as it was. This is a
  //    compatibility measure for the cutover only, and PR 4 removes it together
  //    with upgrade_store_plan.
  //
  // ── NO STORE YET ── deliberately unchanged.
  //    A paid signup with no store cannot be written to the ledger (an
  //    entitlement needs a store), so it still goes down the existing
  //    pending_signups route, verify-razorpay-payment and all. Closing that is
  //    its own phase; this PR must not half-close it.
  async function provisionPaidPlan({ subscriptionId, paymentId, signature }) {
    const existing = await retry(() => findStoreByPhone(phone));

    if (!existing) {
      await provisionPreStoreSignup({ subscriptionId, paymentId, signature });
      return;
    }

    const outcome = await activatePaidPlan({ paymentId, subscriptionId, signature });
    logActivation(outcome, subscriptionId);

    if (outcome === 'activated' || outcome === 'already_active') {
      navigate(`/${existing}/manage`);
      return;
    }

    if (outcome === 'refused') {
      setPaying(false);
      setPayError(PAID_BUT_PENDING);
      return;
    }

    if (outcome === 'no_store_yet') {
      // The store went away between the lookup and the call. Vanishingly
      // unlikely, but the paid customer must still land somewhere sensible.
      await provisionPreStoreSignup({ subscriptionId, paymentId, signature });
      return;
    }

    // outcome === 'retry' — transient, retries already exhausted.
    await legacyUpgrade(existing, subscriptionId, { paymentId, signature });
    navigate(`/${existing}/manage`);
  }

  // The pre-store route, byte-for-byte what it has always been: verify the
  // signature, record the paid signup by phone, carry it into onboarding.
  // The webhook records the same thing server-side.
  async function provisionPreStoreSignup({ subscriptionId, paymentId, signature }) {
    const expires = termExpiry(period);
    const verified = await verifySignature({ subscriptionId, paymentId, signature });
    if (!verified) {
      setPaying(false);
      setPayError(PAID_BUT_PENDING);
      return;
    }
    // Best-effort persist; the webhook also records this by phone.
    await retry(() => savePendingSignup(phone, storePlan, expires, subscriptionId)).catch(() => {});
    sessionStorage.setItem('pocketlink_plan', storePlan);
    sessionStorage.setItem('pocketlink_plan_expires', expires);
    sessionStorage.setItem('pocketlink_subscription_id', subscriptionId);
    navigate('/onboarding');
  }

  // COMPATIBILITY ONLY, for the cutover. Reached solely when plan-activate
  // could not be spoken to, never when it refused. Removed in PR 4 along with
  // upgrade_store_plan itself.
  async function legacyUpgrade(slug, subscriptionId, { paymentId, signature }) {
    const verified = await verifySignature({ subscriptionId, paymentId, signature });
    if (!verified) {
      setPaying(false);
      setPayError(PAID_BUT_PENDING);
      throw new Error('unverified');
    }
    const expires = termExpiry(period);
    await retry(() => upgradePlan(slug, storePlan, expires, subscriptionId));
  }

  // The legacy signature check. It is no longer the authority for an existing
  // store — plan-activate is — but it still gates the two paths that have not
  // been migrated yet.
  async function verifySignature({ subscriptionId, paymentId, signature }) {
    const { data } = await supabase.functions.invoke('verify-razorpay-payment', {
      body: {
        razorpay_payment_id:      paymentId,
        razorpay_subscription_id: subscriptionId,
        razorpay_signature:       signature,
      },
    });
    return Boolean(data?.verified);
  }

  function applyCoupon() {
    const def = validateCoupon(coupon);
    if (!def) { setCouponError('That code isn’t valid.'); setApplied(null); return; }
    const use = couponFor(def.code, planKey, period, amount);
    if (!use.ok) {
      setCouponError(use.reason === 'period'
        ? `${def.code} works only on the 12-month package. Pick 12 months to use it.`
        : 'That code can’t be used for this package.');
      setApplied(null);
      return;
    }
    setApplied(def);
    setCouponError('');
  }

  // Coupon path: grant the plan free with an expiry, skip payment.
  // Existing store → upgrade it (renewal); new signup → carry into onboarding.
  // NOTE: the store is matched by the VERIFIED phone — a claim from a number
  // that isn't the store's WhatsApp number starts a new signup instead.
  async function handleClaim() {
    setPaying(true);
    setPayError('');
    try {
      const expires = daysFromNow(applied.days);
      const existing = await findStoreByPhone(phone);
      // A free code never shortens a plan someone already has (it would cut a
      // paid year down to a week).
      if (existing) {
        const shop = await fetchStore(existing);
        const until = Date.parse(shop?.planExpiresAt || '');
        if (Number.isFinite(until) && until > Date.parse(expires)) {
          setPayError(`Your shop already has a plan until ${new Date(until).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}. This code is for new shops.`);
          setPaying(false);
          return;
        }
      }
      // A once-only code (TRY7) is claimed for this number first.
      if (applied.once) {
        const { data: claim, error } = await supabase.rpc('claim_plan_coupon', { p_code: applied.code, p_phone: phone });
        if (error || claim === 'bad') throw new Error('Could not apply the code just now. Please try again or message us on WhatsApp.');
        if (claim === 'used') {
          setPayError(`This number has already used ${applied.code}. Pick a package to keep every feature.`);
          setPaying(false);
          return;
        }
      }
      if (existing) {
        await retry(() => upgradePlan(existing, applied.plan, expires));
        navigate(`/${existing}/manage`);
      } else {
        await savePendingSignup(phone, applied.plan, expires, null);
        sessionStorage.setItem('pocketlink_plan', applied.plan);
        sessionStorage.setItem('pocketlink_plan_expires', expires);
        navigate('/onboarding');
      }
    } catch (err) {
      setPayError(err.message ?? 'Could not apply the coupon. Please try again or message us on WhatsApp.');
      setPaying(false);
    }
  }

  const pack        = planKey === 'premium' ? packageFor(period) : null;
  const billingNote = pack
    ? `₹${amount.toLocaleString('en-IN')} for ${pack.label} · ₹${Math.round(amount / pack.months).toLocaleString('en-IN')} a month`
    : `₹${amount.toLocaleString('en-IN')} billed ${period === 'yearly' ? 'yearly' : 'monthly'}`;

  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white/80 backdrop-blur-md border-b border-gray-100 sticky top-0 z-20">
        <div className="max-w-lg mx-auto px-4 h-16 flex items-center justify-between">
          <Link to="/">
            <img src="/pocketlink-logo.svg" alt="PocketLink" className="h-11 w-auto" />
          </Link>
          <Link to="/plans" className="text-xs text-gray-400 hover:text-gray-700 transition-colors">
            ← Change plan
          </Link>
        </div>
      </nav>

      <div className="max-w-lg mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 sm:p-8">

          {/* Plan summary */}
          <div className="mb-7 pb-6 border-b border-gray-100">
            <p className="text-xs font-medium text-gray-400 mb-1">Activating plan</p>
            <div className="flex items-baseline gap-2 flex-wrap">
              <h1 className="text-2xl font-extrabold text-gray-900">{plan.name}</h1>
              <span className="text-sm font-semibold px-2 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: plan.color }}>
                {PERIOD_LABEL[period]}
              </span>
            </div>
            <p className="text-sm text-gray-400 mt-1">{billingNote} · incl. GST</p>
            {offCode && (
              <p className="text-sm font-bold text-emerald-700 mt-1">
                First {pack?.label || 'term'}: <s className="text-gray-400 font-medium">₹{amount.toLocaleString('en-IN')}</s> ₹{payNow.toLocaleString('en-IN')} with {applied.code}
              </p>
            )}
            <div className="flex flex-wrap gap-2 mt-3">
              {plan.features.map((f) => (
                <span key={f} className="text-[11px] bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                  {f}
                </span>
              ))}
            </div>
          </div>

          {/* What happens — only relevant when paying */}
          {!freeCode && (
            <div className="bg-gray-50 rounded-xl p-4 mb-5 space-y-3">
              <p className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">What happens</p>
              {[
                { n: '1', title: 'Pay securely',             desc: 'UPI · Cards · Net Banking · Wallets' },
                { n: '2', title: 'Plan activates instantly', desc: 'No manual confirmation needed'        },
                { n: '3', title: 'Create your page',         desc: 'Jump straight into onboarding'        },
              ].map(({ n, title, desc }) => (
                <div key={n} className="flex items-start gap-3">
                  <span className="w-5 h-5 rounded-full text-[11px] font-bold flex items-center
                                   justify-center text-white flex-shrink-0 mt-0.5"
                        style={{ backgroundColor: plan.color }}>{n}</span>
                  <div>
                    <p className="text-sm font-semibold text-gray-800 leading-tight">{title}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Coupon */}
          {applied ? (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-700">🎁 {applied.label}</p>
                <p className="text-[11px] text-emerald-600 mt-0.5">
                  {freeCode
                    ? `No payment now · after ${applied.days} days, pick a package to keep every feature`
                    : `₹${applied.off.toLocaleString('en-IN')} off your first payment · renews at ₹${amount.toLocaleString('en-IN')} by auto-pay`}
                </p>
              </div>
              <button type="button" onClick={() => { setApplied(null); setCoupon(''); }}
                className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 flex-shrink-0">Remove</button>
            </div>
          ) : (
            <div className="mb-4">
              <div className="flex gap-2">
                <input value={coupon}
                  onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setCouponError(''); }}
                  placeholder="Have a coupon? Enter code"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-mono tracking-wide
                             text-gray-900 placeholder:font-sans placeholder:tracking-normal placeholder-gray-400
                             focus:outline-none focus:ring-2 focus:ring-gray-300" />
                <button type="button" onClick={applyCoupon} disabled={!coupon.trim()}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold text-gray-700
                             hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                  Apply
                </button>
              </div>
              {couponError && <p className="mt-1.5 text-xs text-red-500">{couponError}</p>}
            </div>
          )}

          {/* Claim (free) or Pay */}
          {freeCode ? (
            <>
              <button type="button" onClick={handleClaim} disabled={paying}
                className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl text-sm font-bold text-white
                           transition-all hover:opacity-90 active:scale-[0.98] shadow-lg
                           disabled:opacity-60 disabled:cursor-not-allowed"
                style={{ backgroundColor: '#16a34a', boxShadow: '0 10px 30px rgba(22,163,74,0.35)' }}>
                {paying ? 'Applying…' : `🎁 Claim ${applied.days >= 28 ? 'your free month' : `${applied.days} days free`} →`}
              </button>
              <p className="text-center text-[11px] text-gray-400 mt-3">
                Applies to the store registered with +91 {phone.replace(/\D/g, '').slice(-10)}
              </p>
            </>
          ) : (
            <button onClick={handlePay} disabled={paying}
              className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl
                         text-sm font-bold text-white transition-all hover:opacity-90
                         active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed"
              style={{ backgroundColor: plan.color }}>
              {paying ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Opening payment…
                </>
              ) : (
                `Pay ₹${payNow.toLocaleString('en-IN')} — Activate ${plan.name}`
              )}
            </button>
          )}

          {payError && (
            <p className="mt-3 text-xs text-red-500 text-center leading-relaxed">{payError}</p>
          )}

          {!freeCode && (
            <p className="text-center text-[11px] text-gray-400 mt-4">
              Secured by Razorpay · 0% commission · Renews every {(PERIOD_LABEL[period] || 'month').toLowerCase()} by auto-pay · Stop any time
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
