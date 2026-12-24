// Phase 3C PR 3: the browser paid-activation path moves onto plan-activate.
//
// src/utils/planActivation.js is pure enough to drive directly with a stubbed
// fetch, so the outcome contract, the retry behaviour and "exactly three
// identifiers" are exercised for real rather than pinned. Checkout.jsx is a
// React page, so its wiring is read the way a reviewer has to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  activatePaidPlan, isSettled, logActivation, classifyResponse,
  ACTIVATION_OUTCOMES, ACTIVATE_ATTEMPTS, RESPONSE_CONTRACT,
} from '../src/utils/planActivation.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

const CHECKOUT = read('src/pages/Checkout.jsx');
const ACTIVATION = read('src/utils/planActivation.js');
const FN = read('supabase/functions/plan-activate/index.ts');
const WEBHOOK = read('supabase/functions/razorpay-webhook/index.ts');
const STORESVC = read('src/utils/storeService.js');
const ACT_FWD = read('supabase/plan-activation-forward.sql');

const IDS = { paymentId: 'pay_Abc123', subscriptionId: 'sub_Xyz789', signature: 'a'.repeat(64) };
const OPTS = { endpoint: 'https://example.test/functions/v1/plan-activate', delayMs: 0 };

/** A fetch stub that records every call and replays scripted responses. */
function stubFetch(script) {
  const calls = [];
  const queue = Array.isArray(script) ? [...script] : [script];
  const impl = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (typeof next === 'function') return next();
    return {
      ok: next.status >= 200 && next.status < 300,
      status: next.status,
      json: async () => next.body,
    };
  };
  return { impl, calls };
}

const ok = (body) => ({ status: 200, body });
const refused = { status: 400, body: { ok: false, status: 'refused', error: 'invalid_request' } };
const unavailable = { status: 503, body: { ok: false, status: 'retry', error: 'temporarily_unavailable' } };

// ── A. exactly three identifiers, and nothing else ───────────────────────────

test('a successful callback sends exactly the three identifiers', async () => {
  const { impl, calls } = stubFetch(ok({ ok: true, activated: true, status: 'activated' }));
  const outcome = await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl });
  assert.equal(outcome, 'activated');
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0].body).sort(), [
    'razorpay_payment_id', 'razorpay_signature', 'razorpay_subscription_id',
  ]);
  assert.deepEqual(calls[0].body, {
    razorpay_payment_id: 'pay_Abc123',
    razorpay_subscription_id: 'sub_Xyz789',
    razorpay_signature: 'a'.repeat(64),
  });
});

test('the browser sends no plan, expiry, amount, store or verified_at', async () => {
  const { impl, calls } = stubFetch(ok({ ok: true, activated: true, status: 'activated' }));
  // Even when the caller's object carries extras, they cannot reach the wire:
  // the body is rebuilt from named arguments.
  await activatePaidPlan(
    { ...IDS, plan: 'premium', expires: '2099-01-01', amount: 1, store_slug: 'showme',
      verified_at: 'now', razorpay_plan_id: 'plan_x' },
    { ...OPTS, fetchImpl: impl },
  );
  const sent = JSON.stringify(calls[0].body);
  for (const forbidden of ['plan', 'expire', 'amount', 'store', 'slug', 'verified']) {
    assert.equal(new RegExp(forbidden, 'i').test(sent.replace(/razorpay_(payment|subscription)_id/g, '')), false,
      `${forbidden} must never be sent`);
  }
});

test('the body is built from named arguments, not spread from the caller', () => {
  assert.match(ACTIVATION, /razorpay_payment_id: String\(paymentId\)/);
  assert.match(ACTIVATION, /razorpay_subscription_id: String\(subscriptionId\)/);
  assert.match(ACTIVATION, /razorpay_signature: String\(signature\)/);
  assert.equal(/\.\.\.\w+/.test(ACTIVATION.slice(ACTIVATION.indexOf('const body = {'),
                                                 ACTIVATION.indexOf('let outcome'))), false,
    'nothing may be spread into the request body');
});

test('the server refuses an unexpected field, so a future edit fails loudly', () => {
  assert.match(FN, /const extra = Object\.keys\(body\)\.filter\(\(k\) => !ALLOWED_FIELDS\.includes\(k\)\)/);
  assert.match(FN, /if \(extra\.length > 0\)/);
});

// ── B. the outcome contract ──────────────────────────────────────────────────

test('every documented outcome is produced from the matching response', async () => {
  const cases = [
    [ok({ ok: true, activated: true, status: 'activated' }), 'activated'],
    [ok({ ok: true, activated: true, status: 'already_active' }), 'already_active'],
    [ok({ ok: true, activated: false, status: 'no_store_yet' }), 'no_store_yet'],
    [refused, 'refused'],
  ];
  for (const [res, want] of cases) {
    const { impl } = stubFetch(res);
    assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), want);
  }
  for (const o of ACTIVATION_OUTCOMES) assert.ok(typeof o === 'string');
});

// ── B2. the parser trusts the contract, not the status code ──────────────────
//
// `refused` is the one outcome that is not asked again, and a 400 can come from a CDN, a proxy or a misrouted request as easily as from
// plan-activate. So nothing is inferred from the HTTP code alone.

test('each of the five exact contracts maps to its outcome', () => {
  assert.equal(classifyResponse(200, { ok: true, status: 'activated', activated: true }), 'activated');
  assert.equal(classifyResponse(200, { ok: true, status: 'already_active', activated: true }), 'already_active');
  assert.equal(classifyResponse(200, { ok: true, status: 'no_store_yet', activated: false }), 'no_store_yet');
  assert.equal(classifyResponse(400, { ok: false, status: 'refused' }), 'refused');
  assert.equal(classifyResponse(503, { ok: false, status: 'retry' }), 'retry');
});

test('the contract table covers exactly the five outcomes', () => {
  assert.deepEqual(Object.keys(RESPONSE_CONTRACT).sort(), [...ACTIVATION_OUTCOMES].sort());
});

test('a status/activated mismatch is never promoted to a business outcome', () => {
  const mismatches = [
    [200, { ok: true, status: 'no_store_yet', activated: true }],
    [200, { ok: true, status: 'activated', activated: false }],
    [200, { ok: true, status: 'already_active', activated: false }],
    [200, { ok: true, status: 'activated' }],                       // activated absent
    [200, { ok: true, status: 'no_store_yet' }],
    [400, { ok: false, status: 'refused', activated: true }],       // contradicts itself
    [503, { ok: false, status: 'retry', activated: false }],
  ];
  for (const [http, body] of mismatches) {
    assert.equal(classifyResponse(http, body), 'retry', JSON.stringify(body));
  }
});

test('a status on the WRONG http code is not honoured', () => {
  assert.equal(classifyResponse(200, { ok: false, status: 'refused' }), 'retry');
  assert.equal(classifyResponse(400, { ok: false, status: 'retry' }), 'retry');
  assert.equal(classifyResponse(503, { ok: false, status: 'refused' }), 'retry');
  assert.equal(classifyResponse(400, { ok: true, status: 'activated', activated: true }), 'retry');
  assert.equal(classifyResponse(201, { ok: true, status: 'activated', activated: true }), 'retry');
});

test('a wrong ok flag is not honoured', () => {
  assert.equal(classifyResponse(200, { ok: false, status: 'activated', activated: true }), 'retry');
  assert.equal(classifyResponse(400, { ok: true, status: 'refused' }), 'retry');
  assert.equal(classifyResponse(200, { status: 'activated', activated: true }), 'retry');
});

test('an unknown or non-string status is retry', () => {
  for (const status of ['granted', 'ACTIVATED', 'ok', '', 'no_store', 42, null, undefined, {}, ['activated']]) {
    assert.equal(classifyResponse(200, { ok: true, status, activated: true }), 'retry', String(status));
  }
});

test('a prototype-polluting status cannot resolve', () => {
  for (const status of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.equal(classifyResponse(400, { ok: false, status }), 'retry', status);
  }
});

test('a non-object body is retry', () => {
  for (const body of [null, undefined, 'refused', 42, true, ['refused'], []]) {
    assert.equal(classifyResponse(400, body), 'retry', JSON.stringify(body) ?? 'undefined');
  }
});

test('an OLD PR2-style success body is retry, not a business outcome', () => {
  // An answer without a `status` is never guessed at.
  assert.equal(classifyResponse(200, { ok: true, activated: true }), 'retry');
  assert.equal(classifyResponse(200, { ok: true, activated: false }), 'retry');
  assert.equal(classifyResponse(400, { ok: false, error: 'invalid_request' }), 'retry');
  assert.equal(classifyResponse(503, { ok: false, error: 'temporarily_unavailable' }), 'retry');
});

test('ONLY the exact refused contract ends the asking', async () => {
  // Everything that merely looks like a refusal is asked again.
  const notRefusals = [
    { status: 400, body: null },                                   // non-JSON 400
    { status: 400, body: { ok: false } },                          // no status
    { status: 400, body: { ok: false, status: 'retry' } },
    { status: 400, body: { ok: false, status: 'nope' } },
    { status: 400, body: { ok: true, status: 'refused' } },
    { status: 403, body: { ok: false, status: 'refused' } },
    { status: 404, body: {} },
    { status: 401, body: { message: 'Invalid JWT' } },
    { status: 500, body: { garbage: true } },
    { status: 502, body: null },
  ];
  for (const res of notRefusals) {
    const { impl } = stubFetch(res);
    const outcome = await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl });
    assert.equal(outcome, 'retry', JSON.stringify(res));
  }
  // ...and the real thing is not.
  const { impl } = stubFetch(refused);
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'refused');
});

test('a non-JSON body at any status is retry', async () => {
  for (const status of [200, 400, 403, 404, 500, 503]) {
    const impl = async () => ({
      ok: status < 300, status,
      json: async () => { throw new SyntaxError('Unexpected token < in JSON'); },
    });
    assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'retry', String(status));
  }
});

test('the body is parsed before anything is classified', () => {
  const attempt = ACTIVATION.slice(ACTIVATION.indexOf('async function attempt'),
                                   ACTIVATION.indexOf('export async function activatePaidPlan'));
  assert.ok(attempt.indexOf('await res.json()') < attempt.indexOf('classifyResponse'),
    'parse first, then classify');
  assert.equal(/res\.status === 400/.test(attempt), false,
    'the http code alone must decide nothing');
  assert.equal(/if \(!res\.ok\) return/.test(attempt), false);
});

test('a definitive refusal is returned immediately and is never retried', async () => {
  const { impl, calls } = stubFetch(refused);
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'refused');
  assert.equal(calls.length, 1, 'a refusal must not be retried');
});

test('isSettled marks exactly the final answers', () => {
  assert.equal(isSettled('activated'), true);
  assert.equal(isSettled('already_active'), true);
  assert.equal(isSettled('refused'), true);
  assert.equal(isSettled('retry'), false);
  assert.equal(isSettled('no_store_yet'), false);
});

// ── C. retries and the timeout-after-commit case ─────────────────────────────

test('a transient outcome is retried with the SAME identifiers', async () => {
  const { impl, calls } = stubFetch([unavailable, unavailable, ok({ ok: true, activated: true, status: 'activated' })]);
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'activated');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].body, calls[1].body);
  assert.deepEqual(calls[1].body, calls[2].body);
});

test('a timeout AFTER the server committed is recoverable by retrying', async () => {
  // First attempt aborts (the commit landed, the response was lost). The retry
  // sends the identical identifiers and the server recognises the cycle.
  let n = 0;
  const impl = async () => {
    n += 1;
    if (n === 1) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
    return { ok: true, status: 200, json: async () => ({ ok: true, activated: true, status: 'already_active' }) };
  };
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'already_active');
  assert.equal(n, 2);
});

test('an exact replay reports already_active, never a second grant', async () => {
  const { impl } = stubFetch(ok({ ok: true, activated: true, status: 'already_active' }));
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'already_active');
  // The server-side contract that makes this true is PR 2's, unchanged here.
  assert.match(ACT_FWD, /on conflict \(idempotency_key\) do nothing/);
});

test('retries are bounded and end in retry, not in a throw', async () => {
  const { impl, calls } = stubFetch(unavailable);
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'retry');
  assert.equal(calls.length, ACTIVATE_ATTEMPTS);
});

test('a network failure, an offline browser and a 404 are all transient', async () => {
  for (const res of [() => { throw new Error('offline'); }, { status: 404, body: {} }, { status: 500, body: {} }]) {
    const { impl } = stubFetch(res);
    assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'retry');
  }
});

test('a missing endpoint or missing identifiers never throws', async () => {
  assert.equal(await activatePaidPlan(IDS, { ...OPTS, endpoint: '' }), 'retry');
  assert.equal(await activatePaidPlan({ ...IDS, signature: '' }, OPTS), 'refused');
});

test('a malformed success body is treated as transient, not as success', async () => {
  for (const body of [{ ok: true }, { ok: false }, null, { activated: true }]) {
    const { impl } = stubFetch(ok(body));
    assert.equal(await activatePaidPlan(IDS, { ...OPTS, fetchImpl: impl }), 'retry');
  }
});

// ── D. Checkout wiring: the server decides every plan ────────────────────────

const PROVISION = CHECKOUT.slice(CHECKOUT.indexOf('async function provisionPaidPlan'), CHECKOUT.indexOf('function startShop'));
const CLAIM = CHECKOUT.slice(CHECKOUT.indexOf('async function handleClaim'), CHECKOUT.indexOf('const pack '));

test('every payment goes to plan-activate, with a shop or without one', () => {
  assert.match(PROVISION, /const outcome = await activatePaidPlan\(\{ paymentId, subscriptionId, signature \}\)/);
  assert.ok(PROVISION.indexOf('activatePaidPlan(') < PROVISION.indexOf('if ('), 'asked before anything is decided');
});

test('the browser has no way of its own to write a plan', () => {
  for (const gone of ['upgradePlan', 'savePendingSignup', 'clearPendingSignup', 'legacyUpgrade', 'upgrade_store_plan', 'verify-razorpay-payment']) {
    assert.equal(CHECKOUT.includes(gone), false, `Checkout: ${gone}`);
    assert.equal(STORESVC.includes(gone), false, `storeService: ${gone}`);
  }
  assert.equal(/from\('pending_signups'\)/.test(STORESVC), false, 'the waiting plans are the server\'s');
});

/** The real provisionPaidPlan, with everything around it replaced: where does this customer end up? */
async function landing(existing, outcome, foundAfter = null) {
  const out = {};
  let looked = 0;
  const body = PROVISION.slice(0, PROVISION.lastIndexOf('// On to building the shop.')).trim();
  const run = new Function('retry', 'findStoreByPhone', 'phone', 'activatePaidPlan', 'logActivation', 'navigate', 'startShop',
    'storePlan', 'termExpiry', 'period', 'setPaying', 'setPayError', 'PAID_BUT_PENDING', `${body}\nreturn provisionPaidPlan;`)(
    (fn) => fn(), async () => (looked++ ? foundAfter : existing), '9800000000', async () => outcome, () => {}, (to) => { out.to = to; },
    (plan, until) => { out.start = [plan, until]; }, 'premium', (p) => `end of ${p}`, 'yearly', (v) => { out.paying = v; }, (m) => { out.error = m; }, 'PENDING');
  await run({ subscriptionId: 's', paymentId: 'p', signature: 'x' });
  return out;
}

test('a shop that paid opens its dashboard', async () => {
  for (const outcome of ['activated', 'already_active']) assert.deepEqual(await landing('myshop', outcome), { to: '/myshop/manage' });
  assert.deepEqual(await landing(null, 'activated', 'newshop'), { to: '/newshop/manage' }, 'the shop was made in another tab meanwhile');
});

test('a shop whose payment is not confirmed yet is reassured, never told it failed', async () => {
  for (const outcome of ['refused', 'retry']) assert.deepEqual(await landing('myshop', outcome), { paying: false, error: 'PENDING' }, outcome);
});

test('paid before building the shop: on to building it, whatever the server could say just now', async () => {
  for (const outcome of ['no_store_yet', 'retry', 'refused', 'already_active']) {
    assert.deepEqual(await landing(null, outcome), { start: ['premium', 'end of yearly'] }, outcome);
  }
});

test('the outcome is logged for every branch, with no secret', () => {
  assert.match(PROVISION, /logActivation\(outcome, subscriptionId\)/);
  assert.match(ACTIVATION, /plan-activate: \$\{outcome\} sub=\$\{subscriptionId/);
  for (const leak of ['signature', 'paymentId', 'razorpay_signature', 'body']) {
    assert.equal(ACTIVATION.slice(ACTIVATION.indexOf('export function logActivation'))
      .includes('${' + leak + '}'), false, `logActivation leaks ${leak}`);
  }
  logActivation('activated', 'sub_X');   // must not throw
});

// ── E. paid, or a code used, before the shop exists ──────────────────────────

test('plan-activate keeps the plan for the number, unless a shop already has that subscription', () => {
  const branch = FN.slice(FN.indexOf('if (!data.activated)'), FN.indexOf("status: 'no_store_yet' })"));
  assert.ok(branch.indexOf(".eq('config->>razorpaySubscriptionId', resolved.subscriptionId)") < branch.indexOf("from('pending_signups').upsert("));
  assert.match(branch, /plan: resolved\.plan, plan_expires_at: resolved\.expiresAt, subscription_id: resolved\.subscriptionId/, 'only what Razorpay says was bought');
  assert.match(branch, /if \(keepErr\) \{[\s\S]{0,160}return unavailable\(\);/, 'not kept: asked again');
});

test('a free-plan code is checked and used on the server only', () => {
  assert.match(CLAIM, /await claimPlanCode\(coupon, phone\)/);
  assert.match(STORESVC, /rpc\('plan_code_check', \{ p_code: /);
  assert.match(STORESVC, /rpc\('plan_code_claim', \{ p_code: /);
  assert.equal(/activatePaidPlan/.test(CLAIM), false, 'there is no payment to verify');
  for (const reason of ['used', 'running', 'phone']) assert.match(CLAIM, new RegExp(`r\\.reason === '${reason}'`), reason);
});

// ── G. scope guards ──────────────────────────────────────────────────────────

test('the PR 2 writer and its grants are unchanged', () => {
  assert.match(ACT_FWD, /security invoker/);
  assert.match(ACT_FWD, /set search_path = public, pg_temp/);
  assert.match(ACT_FWD, /revoke all on function public\.apply_plan_entitlement/);
  assert.match(ACT_FWD, /grant execute on function public\.apply_plan_entitlement[\s\S]{0,200}to service_role/);
});

test('the webhook is unchanged', () => {
  assert.equal(/plan-activate|apply_plan_entitlement|planActivation/.test(WEBHOOK), false);
});

test('phase 2 and the order path are untouched by this PR', () => {
  for (const forbidden of ['create_order_secure', 'order_pricing_shadow', 'orderShadow',
                           'orders_insert_guard']) {
    assert.equal(ACTIVATION.includes(forbidden), false, `${forbidden} must not appear`);
  }
});

// ── H. the server contract this client depends on ────────────────────────────

test('the function classifies definitively vs transiently, and says so', () => {
  assert.match(FN, /const refuse = \(\) => json\(\{ ok: false, status: 'refused', error: 'invalid_request' \}, 400\)/);
  assert.match(FN, /const unavailable = \(\) => json\(\{ ok: false, status: 'retry', error: 'temporarily_unavailable' \}, 503\)/);
});

test('a writer refusal is DEFINITIVE, not transient', () => {
  // idempotency_conflict and owner_ambiguous: asking again changes nothing.
  const branch = FN.slice(FN.indexOf('if (!data?.ok)'), FN.indexOf('if (!data.activated)'));
  assert.match(branch, /return refuse\(\)/);
  assert.equal(/unavailable\(\)/.test(branch), false);
});

test('an unresolved plan is DEFINITIVE', () => {
  const branch = FN.slice(FN.indexOf('const resolved = resolveActivation(sub)'),
                          FN.indexOf('// -- [3]'));
  assert.match(branch, /return refuse\(\)/);
  assert.equal(/unavailable\(\)/.test(branch), false);
});

test('a Razorpay 4xx is definitive and a 5xx is transient', () => {
  assert.match(FN, /return res\.status >= 500 \|\| res\.status === 429 \? unavailable\(\) : refuse\(\)/);
});

test('no_store_yet is reported as success with activated=false', () => {
  assert.match(FN, /return json\(\{ ok: true, activated: false, status: 'no_store_yet' \}\)/);
});

test('the success response still reveals no store', () => {
  assert.match(FN, /return json\(\{ ok: true, activated: true, status \}\)/);
  assert.equal(/store_slug: data|data\.store_slug/.test(FN), false);
});
