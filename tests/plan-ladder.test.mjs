// The plan ladder (founder, 2026-12-12): a shop that does not renew goes
// active -> ending -> grace (7 days) -> limited (to day 30) -> paused. The free
// plan and shops with no end date are left alone. One rule (shared/plan-stage.mjs)
// for the dashboard, the shop page, the API routes and the edge functions; the
// database draws the same lines (supabase/plan-ladder-forward.sql).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  planStage, planWorks, planLimited, planPaused, marketingAllowed, paidFeatureAllowed,
  shopOffers, shopCoupons, ENDING_DAYS, GRACE_DAYS, PAUSE_AFTER_DAYS, LADDER_FROM,
} from '../shared/plan-stage.mjs';
import { bannerFor, popupDue, last30, onAutopay, dayLabel, LIMITED_LOCKED_TABS, PAUSED_OPEN_TABS } from '../src/utils/planLadder.js';
import { effectivePlan } from '../src/utils/planLimits.js';
import { pickShopOffer, suggestProducts } from '../src/utils/trackingExtras.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const DAY = 86400000;
const END = Date.parse('2027-03-01T00:00:00.000Z');
const shop = (extra = {}) => ({ plan: 'premium', planExpiresAt: new Date(END).toISOString(), ...extra });
const at = (days) => END + days * DAY;

test('the numbers the founder chose', () => {
  assert.deepEqual([ENDING_DAYS, GRACE_DAYS, PAUSE_AFTER_DAYS], [7, 7, 30]);
  assert.equal(new Date(LADDER_FROM).toISOString(), '2026-12-14T18:30:00.000Z', '15 Dec 2026, midnight IST');
});

test('stages along the way', () => {
  assert.equal(planStage(shop(), at(-30)).stage, 'active');
  assert.deepEqual([planStage(shop(), at(-7)).stage, planStage(shop(), at(-7)).daysLeft], ['ending', 7]);
  assert.equal(planStage(shop(), at(-1) + 1).daysLeft, 1);
  assert.deepEqual([planStage(shop(), END).stage, planStage(shop(), END).daysOver], ['grace', 1]);
  assert.equal(planStage(shop(), at(7) - 1).stage, 'grace');
  assert.equal(planStage(shop(), at(7)).stage, 'limited');
  assert.equal(planStage(shop(), at(30) - 1).stage, 'limited');
  assert.equal(planStage(shop(), at(30)).stage, 'paused');
  const s = planStage(shop(), at(10));
  assert.deepEqual([s.endsAt, s.limitedFrom, s.pausedFrom], [END, at(7), at(30)]);
});

test('left alone: the free plan, no end date, a date that is not one', () => {
  for (const c of [{ plan: 'free', planExpiresAt: '2020-01-01T00:00:00Z' }, { plan: 'premium' }, { plan: 'premium', planExpiresAt: 'soon' }, {}, null]) {
    assert.equal(planStage(c, at(400)).stage, 'none', JSON.stringify(c));
    assert.equal(planLimited(c, at(400)), false);
    assert.equal(planPaused(c, at(400)), false);
    assert.equal(marketingAllowed(c, at(400)), true);
  }
});

test('nobody closes overnight: a plan that ended before launch closes 30 days after launch', () => {
  const old = shop({ planExpiresAt: '2026-06-01T00:00:00.000Z' });
  const s = planStage(old, Date.parse('2026-12-20T00:00:00Z'));
  assert.equal(s.stage, 'limited', 'limited as usual: its own end + 7 days is long past');
  assert.equal(s.pausedFrom, LADDER_FROM + 30 * DAY);
  assert.equal(planPaused(old, LADDER_FROM + 30 * DAY - 1), false);
  assert.equal(planPaused(old, LADDER_FROM + 30 * DAY), true);
  assert.equal(new Date(LADDER_FROM + 30 * DAY).toISOString(), '2027-01-13T18:30:00.000Z');
});

test('what each stage allows', () => {
  for (const [d, works, limited, paused] of [[-30, true, false, false], [-3, true, false, false], [3, true, false, false], [10, false, true, false], [40, false, true, true]]) {
    assert.equal(planWorks(shop(), at(d)), works, `works ${d}`);
    assert.equal(planLimited(shop(), at(d)), limited, `limited ${d}`);
    assert.equal(planPaused(shop(), at(d)), paused, `paused ${d}`);
    assert.equal(marketingAllowed(shop(), at(d)), !limited, `marketing ${d}`);
    assert.equal(paidFeatureAllowed(shop(), at(d)), works, `paid feature ${d}`);
  }
  assert.equal(paidFeatureAllowed({ plan: 'free' }), false);
  assert.equal(paidFeatureAllowed({ plan: 'premium' }), false, 'no end date: not a paid plan to count on');
});

test('offers and coupons stop while limited, and come back on renewal (nothing deleted)', () => {
  const offers = [{ id: 'o1', name: 'Diwali', discountType: 'percent', discountValue: 10 }];
  const coupons = [{ code: 'SAVE', discountType: 'flat', discountValue: 50, showOnOrderPage: true }];
  const c = shop({ offers, coupons });
  assert.deepEqual(shopOffers(c, at(3)), offers);
  assert.deepEqual(shopCoupons(c, at(3)), coupons);
  assert.deepEqual(shopOffers(c, at(8)), []);
  assert.deepEqual(shopCoupons(c, new Date(at(8))), [], 'a Date works as well as ms');
  assert.deepEqual(shopOffers({ plan: 'free', offers }), offers, 'free shops keep theirs');
  assert.deepEqual(c.offers, offers, 'the saved list is untouched');
  // The order page reads the same rule.
  assert.equal(pickShopOffer(c, new Date(at(8))), null);
  assert.equal(pickShopOffer(c, new Date(at(3)))?.kind, 'sale');
  assert.equal(pickShopOffer(shop({ coupons }), new Date(at(3)))?.code, 'SAVE');
  assert.equal(pickShopOffer(shop({ coupons }), new Date(at(8))), null);
  assert.equal(suggestProducts({ ...c, products: [] }, [], null, { now: new Date(at(8)) }).length, 0);
});

test('paid features end after the grace week, not on the last day', () => {
  assert.equal(effectivePlan(shop()), 'premium');
  const ended3 = shop({ planExpiresAt: new Date(Date.now() - 3 * DAY).toISOString() });
  const ended9 = shop({ planExpiresAt: new Date(Date.now() - 9 * DAY).toISOString() });
  assert.equal(effectivePlan(ended3), 'premium', 'grace: everything works');
  assert.equal(effectivePlan(ended9), 'free');
  assert.equal(effectivePlan({ plan: 'free' }), 'free');
});

test('the dashboard strip says what happens next, with dates', () => {
  assert.equal(bannerFor(shop(), at(-30)), null);
  const ending = bannerFor(shop(), at(-5));
  assert.equal(ending.tone, 'amber');
  assert.ok(ending.text.includes(`ends in 5 days, on ${dayLabel(END)}.`), ending.text);
  const auto = shop({ razorpaySubscriptionId: 'sub_1' });
  assert.equal(onAutopay(auto), true);
  assert.equal(bannerFor(auto, at(-5)), null, 'auto-pay: quiet until the last 3 days');
  assert.match(bannerFor(auto, at(-2)).text, /renewal payment hasn't come through/);
  assert.equal(onAutopay({ razorpaySubscriptionId: 'sub_1', autopayStopped: { sub: 'sub_1' } }), false);
  const grace = bannerFor(shop(), at(2));
  assert.equal(grace.tone, 'red');
  assert.ok(grace.text.includes(`Everything works until ${dayLabel(at(7) - 1)}.`), grace.text);
  const limited = bannerFor(shop(), at(10));
  assert.equal(limited.tone, 'orange');
  assert.ok(limited.text.includes('New orders still come in') && limited.text.includes(`On ${dayLabel(at(30))} your shop stops taking orders`), limited.text);
  assert.ok(bannerFor(shop(), at(31)).text.includes(`closed for customers since ${dayLabel(at(30))}`));
  assert.equal(bannerFor({ plan: 'free' }, at(31)), null);
});

test('the renew pop-up: grace and limited, once a day', () => {
  assert.equal(popupDue(shop(), null, at(-3)), false, 'not before the end');
  assert.equal(popupDue(shop(), null, at(2)), true);
  assert.equal(popupDue(shop(), new Date(at(2)).toISOString().slice(0, 10), at(2)), false, 'seen today');
  assert.equal(popupDue(shop(), new Date(at(1)).toISOString().slice(0, 10), at(2)), true, 'seen yesterday');
  assert.equal(popupDue(shop(), null, at(10)), true);
  assert.equal(popupDue(shop(), null, at(40)), false, 'paused: the whole dashboard says it');
  const now = at(0);
  const facts = [
    { created_at: new Date(now - 2 * DAY).toISOString(), status: 'new', total: 500 },
    { created_at: new Date(now - 3 * DAY).toISOString(), status: 'delivered', total: 249.6 },
    { created_at: new Date(now - 4 * DAY).toISOString(), status: 'cancelled', total: 900 },
    { created_at: new Date(now - 5 * DAY).toISOString(), status: 'abandoned', total: 900 },
    { created_at: new Date(now - 40 * DAY).toISOString(), status: 'new', total: 900 },
  ];
  assert.deepEqual(last30(facts, now), { orders: 2, value: 750 });
});

test('locked and open tabs', () => {
  assert.deepEqual([...LIMITED_LOCKED_TABS], ['analytics', 'insights', 'ads', 'offers', 'abandoned', 'assistant']);
  assert.deepEqual([...PAUSED_OPEN_TABS], ['orders', 'delivery', 'payments', 'bookings', 'calendar', 'quotes', 'desk', 'rooms', 'roomcal', 'guests', 'house', 'spa', 'act']);
  assert.ok(!LIMITED_LOCKED_TABS.includes('orders') && !LIMITED_LOCKED_TABS.includes('delivery'), 'orders still ship');
});

test('wiring: dashboard, shop page, table page, checkout extras', () => {
  const manage = read('src/pages/ManageStore.jsx');
  assert.match(manage, /<PlanBanner config=\{config\} \/>/);
  assert.match(manage, /\{renewOpen && <RenewPopup /);
  assert.match(manage, /stageNow === 'paused' && !PAUSED_OPEN_TABS\.includes\(tab\)/);
  assert.match(manage, /stageNow === 'limited' && LIMITED_LOCKED_TABS\.includes\(tab\)/);
  assert.match(manage, /\{tab === 'more' \? null : gateScreen \? \(/);
  assert.match(manage, /locked=\{planLimited\(config\)\}/);
  assert.equal((manage.match(/    if \(locked\) return;/g) || []).length, 3, 'add, edit and delete wait; stock does not');
  const app = read('src/App.jsx');
  assert.match(app, /if \(config\?\.adminStatus === 'paused' \|\| planPaused\(config\)\) return <ShopClosed config=\{config\} \/>;/);
  assert.match(app, /Closed for now/);
  assert.match(app, /Chat on WhatsApp/);
  assert.match(read('src/pages/TablePage.jsx'), /config\.adminStatus === 'deleted' \|\| planPaused\(config\) \|\| data === null/);
  assert.match(read('src/pages/Home.jsx'), /const offers {7}= shopOffers\(config\);/);
  assert.match(read('src/components/form/CustomerDetailsForm.jsx'), /const coupons {8}= shopCoupons\(config\);/);
  assert.equal(/^import\s/m.test(read('shared/pricing.mjs')), false, 'the pricing engine is not touched');
  const banner = read('src/components/manage/PlanBanner.jsx');
  assert.match(banner, /\/checkout\/premium\?period=\$\{chosen\.key\}/);
  assert.match(banner, /Remind me tomorrow/);
});

test('API routes count the grace week the same way', () => {
  for (const [f, rel] of [['api/ai-chat.js', '../shared'], ['api/ai-insights.js', '../shared'], ['api/bill-read.js', '../shared'],
    ['api/product-ai.js', '../shared'], ['api/meta/campaign-preview.js', '../../shared']]) {
    const src = read(f);
    assert.ok(src.includes(`import { planWorks } from '${rel}/plan-stage.mjs';`), f);
    assert.match(src, /return exp \? planWorks\(config\)/, f);
    assert.ok(!src.includes('new Date(exp).getTime() > Date.now()'), `${f}: no own date check left`);
  }
});

test('edge functions: owner-sent marketing stops when limited; confirmations untouched', () => {
  for (const f of ['cart-reminders-now', 'review-asks-now', 'send-offer']) {
    const src = read(`supabase/functions/${f}/index.ts`);
    assert.ok(src.includes("import { marketingAllowed } from '../../../shared/plan-stage.mjs';"), f);
    const pin = src.indexOf("if (pinOk !== true) return json({ error: 'Unauthorized.' }, 403);");
    const gate = src.indexOf('if (!marketingAllowed(shopPlan))');
    const claim = src.search(/rpc\('(cart_reminder_claim|review_ask_claim|offer_claim)'/);
    assert.ok(pin > 0 && gate > pin && claim > gate, `${f}: PIN, then the plan, then any send`);
    assert.match(src, /select\('plan:config->>plan, planExpiresAt:config->>planExpiresAt'\)\.eq\('slug', slug\)\.maybeSingle\(\)/);
  }
  for (const f of ['order-notify-template', 'shipping-updates', 'send-otp']) {
    let src = '';
    try { src = read(`supabase/functions/${f}/index.ts`); } catch { continue; }
    assert.ok(!src.includes('marketingAllowed'), `${f} is not a marketing message`);
  }
});

test('the database: same rule, same launch day, guard and rollback', () => {
  const fwd = read('supabase/plan-ladder-forward.sql');
  const rb = read('supabase/plan-ladder-ROLLBACK.sql');
  const ver = read('supabase/plan-ladder-verify.sql');
  assert.ok(fwd.includes("greatest(v_end, timestamptz '2026-12-15 00:00:00+05:30') + interval '30 days'"), 'paused: the same launch day as LADDER_FROM');
  assert.equal(Date.parse('2026-12-15T00:00:00+05:30'), LADDER_FROM);
  assert.ok(fwd.includes("return v_end + interval '7 days' <= coalesce(p_now, now());"), 'limited after the 7-day grace');
  assert.match(fwd, /create trigger orders_plan_paused_guard\n  before insert on public\.orders/);
  assert.ok(!/orders_insert_guard\(\)/.test(fwd.replace(/--.*$/gm, '')), 'orders_insert_guard is not replaced');
  assert.match(fwd, /join public\.stores st on st\.slug = x\.store_slug and not public\.store_plan_limited\(st\.config, p_now\)/);
  assert.match(fwd, /and not public\.store_plan_limited\(st\.config, p_now\)\n {5}and public\.review_ask_fresh/);
  assert.match(fwd, /when v_len > interval '200 days' then 14999\n\s+when v_len > interval '120 days' then 7499\n\s+when v_len > interval '60 days' then 3999\n\s+else 1499 end;/);
  // Preflight checks each replaced function; the ROLLBACK restores the originals.
  assert.equal((fwd.match(/raise exception '\w+ is not the expected version/g) || []).length, 3);
  for (const [file, head] of [['messages-v2-forward.sql', 'create or replace function public.cart_reminders_due('],
    ['review-asks-auto-forward.sql', 'create or replace function public.review_asks_due('],
    ['sales-crm-part5-forward.sql', 'create or replace function public.sales_win_from_payment(']]) {
    const src = read(`supabase/${file}`);
    const a = src.indexOf(head);
    const close = head.includes('sales_win') ? '$fn$;' : '$function$;';
    assert.ok(rb.includes(src.slice(a, src.indexOf(close, a) + close.length)), `ROLLBACK restores ${head.slice(35)} word for word`);
  }
  assert.match(rb, /drop trigger if exists orders_plan_paused_guard on public\.orders;/);
  for (const k of ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8']) assert.ok(ver.includes(`'${k}`), k);
});
