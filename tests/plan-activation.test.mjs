// Phase 3C PR 2: the server-authoritative entitlement writer.
//
// shared/razorpay-plans.mjs is pure, so the derivation rules get real
// executable tests -- forged inputs go in, and what comes out is checked. The
// SQL writer and the edge function cannot run from here, so those are read the
// way a reviewer has to: what they do, in what order, with which privileges.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  PLAN_BY_ID, KNOWN_PLANS, GRACE_MS, CYCLE_DAYS, PAID_STATUSES, PERIODS,
  planFromSubscription, expiryFromSubscription, startFromSubscription,
  cycleIdempotencyKey, resolveActivation, phoneLast10,
  isSubscriptionId, isPaymentId, isSignature,
} from '../shared/razorpay-plans.mjs';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

const FWD = read('supabase/plan-activation-forward.sql');
const VERIFY = read('supabase/plan-activation-verify.sql');
const ROLLBACK = read('supabase/plan-activation-ROLLBACK.sql');
const FN = read('supabase/functions/plan-activate/index.ts');
const WEBHOOK = read('supabase/functions/razorpay-webhook/index.ts');
const LEDGER_FWD = read('supabase/plan-entitlements-forward.sql');

/** The edge function with its leading documentation block removed, so that
 *  ordering assertions measure the CODE and not the comment that describes it. */
const FN_CODE = FN.slice(FN.indexOf("import { serve }"));

/** Strip -- comments, $tag$ blocks and '...' literals: what actually executes. */
function stripToCode(sql) {
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const tag = sql.slice(i).match(/^\$[a-z_]*\$/);
    if (tag) {
      const end = sql.indexOf(tag[0], i + tag[0].length);
      i = end === -1 ? sql.length : end + tag[0].length - 1;
      out += ' $BLOCK$ ';
    } else if (sql[i] === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += '\n';
    } else if (sql[i] === "'") {
      const end = sql.indexOf("'", i + 1);
      i = end === -1 ? sql.length : end;
      out += " 'LITERAL' ";
    } else {
      out += sql[i];
    }
  }
  return out;
}

const WRITER = FWD.slice(FWD.indexOf('create or replace function public.apply_plan_entitlement'),
                         FWD.indexOf('$function$;'));

/** A realistic Razorpay subscription entity: premium monthly, one charge paid. */
const NOW = Date.UTC(2026, 8, 17, 6, 0, 0);
const sub = (over = {}) => ({
  id: 'sub_RealMandate123',
  entity: 'subscription',
  plan_id: 'plan_TX4Yj0ktnJ9Ic3',          // premium monthly
  status: 'active',
  current_start: Math.floor(NOW / 1000) - 86400,
  current_end: Math.floor(NOW / 1000) + 30 * 86400,
  paid_count: 1,
  total_count: 120,
  notes: { plan: 'premium', period: 'monthly', phone: '919175187668' },
  ...over,
});

// ── A. the browser is authoritative for nothing ──────────────────────────────

test('a forged plan in notes is ignored: the plan comes from plan_id alone', () => {
  // notes are written from the browser's request body by
  // create-razorpay-subscription, so they can never decide what was bought.
  const forged = sub({ plan_id: 'plan_T534Tj7pKAPhOP',      // starter monthly
                       notes: { plan: 'premium', period: 'yearly', phone: '919175187668' } });
  assert.equal(planFromSubscription(forged).plan, 'starter');
  assert.equal(resolveActivation(forged, NOW).plan, 'starter');
  // and the period likewise comes from the mapping, not from notes
  assert.equal(resolveActivation(forged, NOW).period, 'monthly');
});

test('an unknown plan_id is refused, never guessed', () => {
  // Guessing is how a retired price becomes a free upgrade.
  assert.equal(planFromSubscription(sub({ plan_id: 'plan_NotOurs' })), null);
  assert.equal(planFromSubscription(sub({ plan_id: '' })), null);
  assert.equal(planFromSubscription({}), null);
  const r = resolveActivation(sub({ plan_id: 'plan_NotOurs' }), NOW);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'plan_unresolved');
});

test('a prototype-polluting plan_id cannot resolve to a plan', () => {
  for (const evil of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
    assert.equal(planFromSubscription(sub({ plan_id: evil })), null, evil);
  }
});

test('a forged expiry is ignored: the expiry is derived from current_end', () => {
  const forged = sub({ current_end: Math.floor(NOW / 1000) + 10 * 86400 });
  const got = resolveActivation(forged, NOW).expiresAt;
  const want = new Date((Math.floor(NOW / 1000) + 10 * 86400) * 1000 + GRACE_MS).toISOString();
  assert.equal(got, want);
  // Nothing in the resolver reads a caller-supplied date.
  assert.equal(resolveActivation({ ...forged, expires_at: '2099-01-01T00:00:00Z' }, NOW).expiresAt, want);
});

test('a missing current_end falls back to one cycle from current_start, with no clock', () => {
  // The fallback must stay a pure function of the entity: apply_plan_entitlement
  // compares expires_at exactly on a replay, so a now()-based window would make
  // an ordinary retry look like a conflicting grant.
  const startSec = Math.floor(NOW / 1000) - 86400;
  const monthly = resolveActivation(sub({ current_end: undefined }));
  assert.equal(monthly.expiresAt,
    new Date(startSec * 1000 + CYCLE_DAYS.monthly * 86400000 + GRACE_MS).toISOString());
  const yearly = resolveActivation(sub({ current_end: 0, plan_id: 'plan_TX4a4orxglrlrC' }));
  assert.equal(yearly.expiresAt,
    new Date(startSec * 1000 + CYCLE_DAYS.yearly * 86400000 + GRACE_MS).toISOString());
});

test('with neither current_end nor current_start there is no window, so it refuses', () => {
  // Inventing a window from the clock is what the replay contract cannot allow.
  const r = resolveActivation(sub({ current_end: undefined, current_start: undefined }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'cycle_window_unresolved');
  assert.equal(expiryFromSubscription({ id: 'sub_x' }, 'monthly'), null);
});

test('resolving the same cycle twice, seconds apart, yields an IDENTICAL payload', () => {
  // This is the property the whole replay comparison rests on.
  const entity = sub();
  const a = resolveActivation(entity);
  const b = resolveActivation(entity);
  assert.deepEqual(a, b);
  // ...and it holds across a real interval, because no clock is consulted.
  const later = resolveActivation({ ...entity });
  assert.equal(later.expiresAt, a.expiresAt);
  assert.equal(later.startsAt, a.startsAt);
  assert.equal(later.idempotencyKey, a.idempotencyKey);
});

test('a forged subscription id cannot be substituted: shape is checked and the fetch is authoritative', () => {
  assert.equal(isSubscriptionId('sub_Real123'), true);
  for (const bad of ['sub_', 'pay_Real123', 'sub_ 123', "sub_'; drop", '', null, 42, {}]) {
    assert.equal(isSubscriptionId(bad), false, String(bad));
  }
  // The function re-checks the FETCHED entity's id against the submitted one,
  // so a signature replayed against a different subscription cannot land.
  assert.match(FN, /if \(sub\?\.id !== subscriptionId\)/);
});

test('the resolver reads only fields that come from the fetched entity', () => {
  const r = resolveActivation(sub(), NOW);
  assert.deepEqual(Object.keys(r).sort(), [
    'expiresAt', 'idempotencyKey', 'ok', 'ownerPhoneLast10', 'period',
    'plan', 'razorpayPlanId', 'startsAt', 'subscriptionId',
  ]);
  assert.equal(r.subscriptionId, 'sub_RealMandate123');
  assert.equal(r.razorpayPlanId, 'plan_TX4Yj0ktnJ9Ic3');
});

// ── B. payment proof ─────────────────────────────────────────────────────────

test('the edge function refuses any field beyond the three identifiers', () => {
  assert.match(FN, /const ALLOWED_FIELDS = \['razorpay_payment_id', 'razorpay_subscription_id', 'razorpay_signature'\]/);
  assert.match(FN, /const extra = Object\.keys\(body\)\.filter\(\(k\) => !ALLOWED_FIELDS\.includes\(k\)\)/);
  assert.match(FN, /if \(extra\.length > 0\)/);
  // Refused, not ignored -- nobody may send plan and get a success back.
  const guard = FN.slice(FN.indexOf('const extra ='), FN.indexOf('const paymentId'));
  assert.match(guard, /return refuse\(\)/);
});

test('the signature is verified before anything else happens', () => {
  const sig = FN_CODE.indexOf('timingSafeEqual(expected, signature');
  const fetchSub = FN_CODE.indexOf('api.razorpay.com/v1/subscriptions');
  const rpc = FN_CODE.indexOf("supabase.rpc('apply_plan_entitlement'");
  assert.ok(sig > -1 && fetchSub > sig, 'the fetch happens only after the signature matches');
  assert.ok(rpc > fetchSub, 'the write happens only after the authoritative fetch');
  // Each of PocketLink's accounts is tried; the one whose secret signed it is the one asked.
  assert.match(FN, /hmacHex\(account\.keySecret, `\$\{paymentId\}\|\$\{subscriptionId\}`\)/);
  assert.match(FN, /for \(const account of accounts\.all\)/);
});

test('signature comparison is constant time', () => {
  assert.match(FN, /function timingSafeEqual/);
  assert.match(FN, /diff \|= a\.charCodeAt\(i\) \^ b\.charCodeAt\(i\)/);
  assert.equal(/expected === signature|signature === expected/.test(FN), false);
});

test('an invalid payment proof is rejected and nothing is written', () => {
  // No account's secret matched: keySecret stays empty and the request is refused.
  const mismatch = FN_CODE.slice(FN_CODE.indexOf('if (!keySecret) {'),
                                 FN_CODE.indexOf('api.razorpay.com'));
  assert.match(mismatch, /return refuse\(\)/);
  assert.ok(FN_CODE.indexOf('if (!keySecret) {') > FN_CODE.indexOf('timingSafeEqual(expected, signature'));
  assert.ok(FN_CODE.indexOf('if (!keySecret) {')
            < FN_CODE.indexOf("supabase.rpc('apply_plan_entitlement'"));
});

test('only a paid subscription can grant anything', () => {
  assert.deepEqual([...PAID_STATUSES], ['active', 'completed']);
  for (const status of ['created', 'authenticated', 'pending', 'halted', 'cancelled', 'expired', 'paused']) {
    const r = resolveActivation(sub({ status }), NOW);
    assert.equal(r.ok, false, status);
    assert.equal(r.reason, 'subscription_not_paid');
  }
  assert.equal(resolveActivation(sub({ status: 'active' }), NOW).ok, true);
  assert.equal(resolveActivation(sub({ status: 'completed' }), NOW).ok, true);
});

test('a stale subscription with no successful charge cannot grant', () => {
  for (const paid_count of [0, -1, undefined, null, 1.5, '1']) {
    const r = resolveActivation(sub({ paid_count }), NOW);
    assert.equal(r.ok, false, String(paid_count));
    assert.equal(r.reason, 'cycle_unresolved');
  }
});

// ── C. idempotency identity ──────────────────────────────────────────────────

test('the identity is one grant per subscription per billing cycle', () => {
  assert.equal(cycleIdempotencyKey(sub()), 'razorpay_subscription:sub_RealMandate123:1');
  assert.equal(cycleIdempotencyKey(sub({ paid_count: 2 })), 'razorpay_subscription:sub_RealMandate123:2');
});

test('a retry of the same charge produces the SAME key', () => {
  // Same entity fetched twice -- browser retry, double click, reload.
  assert.equal(cycleIdempotencyKey(sub()), cycleIdempotencyKey(sub()));
  // Even when the clock moved and current_end was republished.
  assert.equal(cycleIdempotencyKey(sub({ current_end: 999 })), cycleIdempotencyKey(sub()));
});

test('a renewal produces a DIFFERENT key, so subscription_id alone must not be unique', () => {
  assert.notEqual(cycleIdempotencyKey(sub({ paid_count: 1 })), cycleIdempotencyKey(sub({ paid_count: 2 })));
  // ...which is exactly why PR 1 left razorpay_subscription_id non-unique, and
  // why this PR must not add such an index.
  assert.equal(/unique[^;]*razorpay_subscription_id/i.test(stripToCode(FWD)), false);
  assert.match(VERIFY, /L4 razorpay_subscription_id is still NOT unique/);
});

test('the key is derived from the subscription entity, so webhook and browser collapse to one row', () => {
  // A payment-id key could not do this: subscription.activated carries no
  // payment entity, so the webhook could not reproduce it.
  assert.equal(/payment_id/.test(cycleIdempotencyKey(sub())), false);
  assert.match(FN, /p_idempotency_key: resolved\.idempotencyKey/);
});

test('different subscriptions never share a key', () => {
  assert.notEqual(cycleIdempotencyKey(sub({ id: 'sub_A' })), cycleIdempotencyKey(sub({ id: 'sub_B' })));
});

test('a malformed subscription yields no key at all', () => {
  assert.equal(cycleIdempotencyKey(null), null);
  assert.equal(cycleIdempotencyKey({ id: 'nope', paid_count: 1 }), null);
});

// ── D. the SQL writer ────────────────────────────────────────────────────────

test('a valid activation writes exactly one verified entitlement', () => {
  assert.match(WRITER, /insert into public\.plan_entitlements \(/);
  assert.match(WRITER, /on conflict \(idempotency_key\) do nothing/);
  assert.match(FN, /p_source: 'razorpay_subscription'/);
  assert.match(FN, /p_verified_at: new Date\(\)\.toISOString\(\)/);
  // The ledger constraint from PR 1 forces verified_at to be present for this
  // source, so an unverified razorpay grant cannot be written at all.
  assert.match(LEDGER_FWD, /plan_entitlements_payment_sources_are_verified/);
});

test('verified_at is set by the server, never accepted from the browser', () => {
  assert.equal(/verified_at/.test(JSON.stringify(Object.keys(resolveActivation(sub(), NOW)))), false,
    'the resolver does not even carry a verified_at to be forged');
  assert.match(FN, /p_verified_at: new Date\(\)\.toISOString\(\)/);
});

test('the store is resolved inside the writer, so no caller can name one', () => {
  assert.equal(/p_store_slug/.test(stripToCode(FWD)), false, 'there is no store argument to forge');
  assert.match(WRITER, /right\(regexp_replace\(coalesce\(s\.config->>'whatsappNumber', ''\), '\\D', '', 'g'\), 10\)/);
  assert.equal(/store_slug/.test(FN_CODE), false, 'the edge function never mentions a store');
});

test('the store is locked before the ledger is touched, in one lock order', () => {
  const lock = WRITER.indexOf('for update');
  const insert = WRITER.indexOf('insert into public.plan_entitlements');
  const update = WRITER.indexOf('update public.stores s');
  assert.ok(lock > -1 && lock < insert, 'store locked before the ledger insert');
  assert.ok(insert < update, 'and the projection follows the claim');
});

test('an ambiguous owner is refused rather than resolved arbitrarily', () => {
  assert.match(WRITER, /if v_matches > 1 then/);
  assert.match(WRITER, /'owner_ambiguous'/);
});

test('no store yet is a benign no-op, not an error and not a write', () => {
  // The paid-before-building case still belongs to the existing
  // pending_signups path, which this PR does not touch.
  const branch = WRITER.slice(WRITER.indexOf('if v_matches = 0 then'), WRITER.indexOf('if v_matches > 1'));
  assert.match(branch, /'store_not_found'/);
  assert.match(branch, /'activated', false/);
  assert.equal(/insert into/.test(branch), false, 'nothing is written when there is no store');
});

// ── D2. the replay contract ──────────────────────────────────────────────────
//
// Every scenario below was executed against production inside a rolled-back
// transaction, calling the real function. Measured outcomes:
//
//   same key, different expires_at            CONFLICT on [expires_at], no projection
//   same key, different razorpay_plan_id      CONFLICT on [razorpay_plan_id]
//   same key, different subscription_id       CONFLICT on [razorpay_subscription_id]
//   same key, different starts_at             CONFLICT on [starts_at]
//   browser (with pay id) -> webhook (no pay) compatible, stored id KEPT
//   webhook (no pay) -> browser (with pay)    compatible, ENRICHED in place
//   same key, two different payment ids       CONFLICT on [razorpay_payment_id]
//   exact replay                              ok, created=false, one row

test('the replay comparison covers the WHOLE authoritative grant', () => {
  // Comparing only some fields would let a retry skip the insert and still
  // move stores.config to a different expiry -- which is what review caught.
  const cmp = WRITER.slice(WRITER.indexOf('v_conflict := array_remove'),
                           WRITER.indexOf('if array_length(v_conflict, 1) > 0'));
  for (const [field, expr] of [
    ['store_slug', /v_existing\.store_slug\s+is distinct from v_slug/],
    ['plan', /v_existing\.plan\s+is distinct from p_plan/],
    ['source', /v_existing\.source\s+is distinct from p_source/],
    ['razorpay_subscription_id', /v_existing\.razorpay_subscription_id is distinct from p_subscription_id/],
    ['razorpay_plan_id', /v_existing\.razorpay_plan_id\s+is distinct from p_razorpay_plan_id/],
    ['starts_at', /v_existing\.starts_at\s+is distinct from p_starts_at/],
    ['expires_at', /v_existing\.expires_at\s+is distinct from p_expires_at/],
  ]) {
    assert.match(cmp, expr, `${field} must be compared on a replay`);
  }
});

test('verified_at is deliberately NOT part of the comparison', () => {
  // It records when a server checked the proof, not what was granted, and it
  // legitimately differs between the first write and a later retry.
  const cmp = WRITER.slice(WRITER.indexOf('v_conflict := array_remove'),
                           WRITER.indexOf('if array_length(v_conflict, 1) > 0'));
  assert.equal(/verified_at/.test(cmp), false);
});

test('a conflict refuses BEFORE any projection and mutates nothing', () => {
  const conflictReturn = WRITER.indexOf("'reason', 'idempotency_conflict'");
  const enrich = WRITER.indexOf('set razorpay_payment_id = p_payment_id');
  const project = WRITER.indexOf('update public.stores s');
  assert.ok(conflictReturn > -1);
  assert.ok(conflictReturn < enrich, 'the conflict returns before any enrichment');
  assert.ok(conflictReturn < project, 'and before the projection');
  // The refusal branch itself: from the conflict test to the start of the
  // compatible-path enrichment.
  const block = WRITER.slice(WRITER.indexOf('if array_length(v_conflict, 1) > 0'),
                             WRITER.indexOf('if v_existing.razorpay_payment_id is null'));
  assert.match(block, /return jsonb_build_object\(/);
  assert.equal(/update public\./.test(block), false, 'nothing is written on a conflict');
  assert.equal(/insert into/.test(block), false);
});

test('the conflict result names which fields disagreed', () => {
  assert.match(WRITER, /'conflict_on', to_jsonb\(v_conflict\)/);
});

test('the payment-id compatibility rule is exactly NULL-tolerant, value-strict', () => {
  // X/X and X/NULL and NULL/X are compatible; X/Y is not.
  assert.match(WRITER, /v_existing\.razorpay_payment_id is not null and p_payment_id is not null\s*\n\s*and v_existing\.razorpay_payment_id <> p_payment_id/);
});

test('enrichment is strictly one-way, NULL to value, and never rewrites', () => {
  const enrich = WRITER.slice(WRITER.indexOf('if v_existing.razorpay_payment_id is null'),
                              WRITER.indexOf('-- -- 4.'));
  assert.match(enrich, /is null and p_payment_id is not null/);
  assert.match(enrich, /set razorpay_payment_id = p_payment_id/);
  // The UPDATE re-asserts the NULL in its WHERE, so two concurrent enrichments
  // converge and neither can overwrite a value that arrived first.
  assert.match(enrich, /where idempotency_key = p_idempotency_key\s*\n\s*and razorpay_payment_id is null/);
  // Nothing else about the stored grant may be touched.
  for (const col of ['plan', 'expires_at', 'starts_at', 'razorpay_plan_id',
                     'razorpay_subscription_id', 'store_slug', 'source', 'verified_at']) {
    assert.equal(new RegExp(`set[^;]*\\b${col}\\s*=`).test(enrich), false,
      `enrichment must not write ${col}`);
  }
});

test('the existing row is locked before it is compared', () => {
  const sel = WRITER.slice(WRITER.indexOf('select * into v_existing'),
                           WRITER.indexOf('v_conflict := array_remove'));
  assert.match(sel, /for update/);
  // Store first, then ledger -- one lock order for every caller.
  assert.ok(WRITER.indexOf('for update') < WRITER.indexOf('select * into v_existing'));
});

test('an exact replay reports created=false and enriched=false', () => {
  assert.match(WRITER, /'created',    v_created,/);
  assert.match(WRITER, /'enriched',   v_enriched,/);
  assert.match(WRITER, /v_enriched\s+boolean := false;/);
});

test('the projection never reduces an entitlement', () => {
  // An indefinite store stays indefinite; otherwise the expiry only moves
  // forward, so an out-of-order replay cannot shorten a paid term.
  assert.match(WRITER, /v_new_expiry := null;/);
  assert.match(WRITER, /greatest\(v_cur_expiry, p_expires_at\)/);
});

test('the projection is atomic with the ledger write', () => {
  const code = stripToCode(FWD);
  assert.match(code, /begin/);
  assert.match(code, /commit/);
  // One function, one transaction: there is no second RPC the caller could
  // half-complete.
  assert.equal((FN.match(/supabase\.rpc\(/g) ?? []).length, 1);
});

test('stores.config projection matches the entitlement it came from', () => {
  assert.match(WRITER, /'plan', to_jsonb\(p_plan\)/);
  assert.match(WRITER, /'razorpaySubscriptionId'/);
  // and it writes the same ISO shape the rest of the codebase stores
  assert.match(WRITER, /YYYY-MM-DD"T"HH24:MI:SS\.MS"Z"/);
});

// ── E. the browser cannot reach the writer ───────────────────────────────────

test('EXECUTE is revoked from the browser roles in the same transaction as the create', () => {
  // The schema default grants EXECUTE on every new function to anon and
  // authenticated -- that is exactly how upgrade_store_plan became callable.
  const code = stripToCode(FWD);
  const create = code.indexOf('create or replace function public.apply_plan_entitlement');
  const revoke = code.indexOf('revoke all on function public.apply_plan_entitlement');
  const grant = code.indexOf('grant execute on function public.apply_plan_entitlement');
  const commit = code.lastIndexOf('commit');
  assert.ok(create > -1 && revoke > create, 'revoked after it exists');
  assert.ok(revoke < grant, 'and before it is granted back');
  assert.ok(grant < commit, 'all inside the one transaction');
  assert.match(code, /from public, anon, authenticated/);
  assert.match(code, /to service_role/);
});

test('service_role is the only grantee', () => {
  const grants = stripToCode(FWD).match(/grant[^;]*;/g) ?? [];
  assert.ok(grants.length >= 1);
  for (const g of grants) {
    assert.equal(/\banon\b|\bauthenticated\b/.test(g), false, `browser grant: ${g.trim()}`);
    assert.match(g, /service_role/);
  }
});

test('the verifier fails if a browser role can ever execute the writer', () => {
  assert.match(VERIFY, /W4 anon and authenticated CANNOT execute the writer/);
  assert.match(VERIFY, /FAIL - a browser role can manufacture entitlements/);
  assert.match(VERIFY, /W6 no OTHER browser-callable function touches the ledger/);
});

test('the writer is SECURITY INVOKER with a pinned search_path', () => {
  assert.match(WRITER, /security invoker/);
  assert.match(WRITER, /set search_path = public, pg_temp/);
  assert.equal(/security definer/.test(WRITER), false);
  assert.match(VERIFY, /W2 it is SECURITY INVOKER, not DEFINER/);
});

// ── F. secrets and error hygiene ─────────────────────────────────────────────

test('no secret is ever returned or logged', () => {
  // The Razorpay keys come through shared/razorpay-accounts.mjs, read from Deno.env.
  assert.match(FN, /razorpayAccounts\(\(n\) => Deno\.env\.get\(n\)\)/, 'Razorpay keys are read server-side');
  assert.match(FN, /Deno\.env\.get\('SUPABASE_SERVICE_ROLE_KEY'\)/);
  // A secret leaks only when it is INTERPOLATED into the message. The word
  // "signature" appearing in prose is fine -- `${signature}` would not be.
  for (const log of FN_CODE.match(/console\.(log|error)\([^;]*\);/g) ?? []) {
    for (const leak of ['keySecret', 'serviceKey', 'keyId', 'signature', 'expected', 'body']) {
      assert.equal(log.includes('${' + leak + '}'), false, `log leaks ${leak}: ${log.trim()}`);
    }
  }
});

test('external errors are generic and never name the internal reason', () => {
  // PR 3 added a coarse `status` so a caller can tell "never" from "not yet".
  // It still carries no internal detail: a prober learns nothing from it that
  // any failure would not already have told them.
  assert.match(FN, /const refuse = \(\) => json\(\{ ok: false, status: 'refused', error: 'invalid_request' \}, 400\)/);
  assert.match(FN, /const unavailable = \(\) => json\(\{ ok: false, status: 'retry', error: 'temporarily_unavailable' \}, 503\)/);
  // Razorpay's own error body is never forwarded.
  assert.equal(/await res\.text\(\)|JSON\.stringify\(data\)/.test(FN), false);
  // The resolver's reason is logged, not returned.
  assert.match(FN, /console\.error\(`plan-activate: refused, \$\{resolved\.reason\}/);
  // No internal reason string ever reaches a response body.
  for (const body of FN.match(/json\(\{[^}]*\}[^)]*\)/g) ?? []) {
    for (const reason of ['plan_unresolved', 'subscription_not_paid', 'owner_unresolved',
                          'idempotency_conflict', 'owner_ambiguous', 'cycle_unresolved']) {
      assert.equal(body.includes(reason), false, `${reason} must not be returned: ${body}`);
    }
  }
});

test('missing configuration fails closed without naming what is missing', () => {
  assert.match(FN, /if \(accounts\.all\.length === 0 \|\| !supabaseUrl \|\| !serviceKey\)/);
  assert.match(FN, /plan-activate: required configuration is absent/);
});

test('the successful response reveals nothing about the store', () => {
  assert.match(FN, /return json\(\{ ok: true, activated: true, status \}\)/);
  assert.match(FN, /return json\(\{ ok: true, activated: false, status: 'no_store_yet' \}\)/);
  assert.equal(/store_slug: data|data\.store_slug/.test(FN), false);
  // `status` distinguishes a fresh grant from a replay, which the caller needs
  // for telemetry, and nothing else.
  assert.match(FN, /const status = data\.created \? 'activated' : 'already_active'/);
});

// ── G. one shared authority, no second implementation ────────────────────────

test('the plan mapping the webhook uses has not drifted from the shared module', () => {
  // PR 2 does not modify the webhook -- pointing it at this module changes
  // every renewal in production and belongs in its own PR. Until then this
  // test is what stops the two copies diverging.
  const block = WEBHOOK.slice(WEBHOOK.indexOf('const PLAN_BY_ID'), WEBHOOK.indexOf('};', WEBHOOK.indexOf('const PLAN_BY_ID')));
  const fromWebhook = {};
  for (const m of block.matchAll(/(plan_[A-Za-z0-9]+):\s*\{\s*plan:\s*'([a-z_]+)',\s*period:\s*'([a-z]+)'\s*\}/g)) {
    fromWebhook[m[1]] = { plan: m[2], period: m[3] };
  }
  assert.deepEqual(fromWebhook, JSON.parse(JSON.stringify(PLAN_BY_ID)),
    'the webhook map and shared/razorpay-plans.mjs must stay identical');
});

test('every mapped plan is a plan the ledger will accept', () => {
  for (const [id, v] of Object.entries(PLAN_BY_ID)) {
    assert.ok(KNOWN_PLANS.includes(v.plan), `${id} maps to an unknown plan`);
    assert.ok(PERIODS.includes(v.period) && CYCLE_DAYS[v.period] > 0, `${id} has a bad period`);
  }
  assert.match(LEDGER_FWD, /plan in \('free', 'starter', 'pro', 'business', 'premium', 'premium_plus'\)/);
});

test('this PR does not change the webhook', () => {
  assert.equal(/apply_plan_entitlement|plan_entitlements|razorpay-plans/.test(WEBHOOK), false,
    'the webhook must be byte-identical to main in this PR');
});

// ── H. scope: PR 2 closes nothing ────────────────────────────────────────────

test('upgrade_store_plan is not modified, not revoked, not mentioned in executable SQL', () => {
  assert.equal(/upgrade_store_plan/.test(stripToCode(FWD)), false);
  assert.equal(/upgrade_store_plan/.test(stripToCode(ROLLBACK)), false);
  // ...and the verifier FAILS if it ever stops being anon-executable here.
  assert.match(VERIFY, /G1 upgrade_store_plan UNCHANGED and STILL anon-executable/);
  assert.match(VERIFY, /FAIL - PR 2 must not modify or close the legacy path/);
});

test('pending_signups is untouched and protected by the verifier', () => {
  assert.equal(/pending_signups/.test(stripToCode(FWD)), false);
  assert.equal(/pending_signups/.test(stripToCode(ROLLBACK)), false);
  assert.match(VERIFY, /G2 pending_signups policies and grants unchanged/);
});

test('phase 2 and the search_path sweep are untouched', () => {
  const code = stripToCode(FWD);
  for (const forbidden of ['create_order_secure', 'order_integrity', 'order_pricing_shadow',
                           'orders_insert_guard', 'trg_decrement_stock', 'order_requests']) {
    assert.equal(code.includes(forbidden), false, `${forbidden} must not appear`);
  }
  assert.equal(/alter function/i.test(code), false, 'no search_path sweep');
  assert.match(VERIFY, /G3 phase 1 and phase 2 protections intact/);
});

test('the 36 imported rows are not rewritten, only extended with nullable columns', () => {
  const code = stripToCode(FWD);
  assert.equal(/update public\.plan_entitlements/i.test(code), false, 'no backfill row is rewritten');
  assert.equal(/delete from public\.plan_entitlements/i.test(code), false);
  assert.match(code, /add column if not exists razorpay_payment_id text/);
  assert.match(code, /add column if not exists razorpay_plan_id\s+text/);
  assert.equal(/not null/i.test(code.slice(code.indexOf('add column if not exists razorpay_payment_id'),
                                           code.indexOf('comment on column'))), false,
    'the new columns must be nullable or the 36 existing rows would fail');
  assert.match(VERIFY, /L1 the 36 imported rows are still 36, still imported, still unverified/);
});

test('the new constraint cannot reject an existing imported row', () => {
  // It only binds source='razorpay_subscription'; all 36 rows are
  // migration_backfill, so it is satisfied vacuously for every one of them.
  assert.match(FWD, /source <> 'razorpay_subscription'\s*\n\s*or \(razorpay_subscription_id is not null and razorpay_plan_id is not null\)/);
});

test('the migration writes no store', () => {
  const code = stripToCode(FWD);
  const outsideWriter = code.slice(0, code.indexOf('create or replace function'))
                      + code.slice(code.indexOf('$BLOCK$', code.indexOf('create or replace function')));
  assert.equal(/update public\.stores/i.test(outsideWriter), false,
    'stores may only be written from inside the writer, at call time');
  assert.match(VERIFY, /B1 stores plan fingerprint \(MUST be identical before\/after\)/);
});

// ── I. migration package shape ───────────────────────────────────────────────

test('the verifier is one read-only SELECT that survives the pre-install state', () => {
  const code = VERIFY.replace(/--.*$/gm, '').trim();
  assert.ok(/^select\b/i.test(code));
  assert.equal((code.match(/;/g) ?? []).length, 1);
  assert.match(VERIFY, /to_regprocedure\('public\.apply_plan_entitlement/);
  assert.equal(/from public\.apply_plan_entitlement/.test(code), false);
  const guards = VERIFY.match(/'N\/A - writer not installed'/g) ?? [];
  assert.ok(guards.length >= 8, `every row that reads the writer needs a guard, found ${guards.length}`);
});

test('the rollback refuses once the writer has granted anything', () => {
  assert.match(ROLLBACK, /source <> ''migration_backfill''/);
  assert.match(ROLLBACK, /REFUSED - the writer has granted %s entitlements/);
  assert.match(ROLLBACK, /razorpay_payment_id is not null or razorpay_plan_id is not null/);
  assert.match(ROLLBACK, /REFUSED - these functions call the writer/);
});

test('the rollback does not cascade and leaves the ledger and the legacy path alone', () => {
  const code = stripToCode(ROLLBACK);
  assert.equal(/cascade/i.test(code), false);
  assert.equal(/drop table/i.test(code), false, 'the ledger itself is PR 1 rollback');
  assert.match(code, /drop function if exists public\.apply_plan_entitlement/);
  assert.match(code, /drop column if exists razorpay_payment_id/);
  assert.match(code, /drop column if exists razorpay_plan_id/);
});

test('raise messages carry no semicolon, which would break a one-statement paste', () => {
  for (const [name, sql] of [['forward', FWD], ['rollback', ROLLBACK]]) {
    for (const m of sql.match(/message\s*=\s*format\([^)]*\)/g) ?? []) {
      assert.equal(m.includes(';'), false, `${name}: ${m}`);
    }
  }
});

// ── J. helpers ───────────────────────────────────────────────────────────────

test('phoneLast10 refuses anything shorter than ten digits', () => {
  assert.equal(phoneLast10('919175187668'), '9175187668');
  assert.equal(phoneLast10('+91 91751-87668'), '9175187668');
  assert.equal(phoneLast10('12345'), '');
  assert.equal(phoneLast10(null), '');
  assert.equal(phoneLast10(undefined), '');
});

test('a subscription with no usable owner phone cannot grant', () => {
  const r = resolveActivation(sub({ notes: { phone: '123' } }), NOW);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'owner_unresolved');
  assert.equal(resolveActivation(sub({ notes: {} }), NOW).reason, 'owner_unresolved');
});

test('identifier shape checks reject injection-flavoured input', () => {
  assert.equal(isPaymentId("pay_x'; drop table stores--"), false);
  assert.equal(isSignature('not-a-hex-digest'), false);
  assert.equal(isSignature('a'.repeat(64)), true);
  assert.equal(isSignature('a'.repeat(63)), false);
});

test('startsAt is null when Razorpay has not published the cycle start', () => {
  assert.equal(startFromSubscription(sub({ current_start: undefined })), null);
  assert.equal(startFromSubscription(sub({ current_start: 0 })), null);
  assert.equal(startFromSubscription(sub()),
    new Date((Math.floor(NOW / 1000) - 86400) * 1000).toISOString());
});

test('the derived window always satisfies the ledger window constraint', () => {
  const r = resolveActivation(sub(), NOW);
  assert.ok(new Date(r.expiresAt).getTime() > new Date(r.startsAt).getTime(),
    'expires_at > starts_at, or plan_entitlements_window_ordered would reject the row');
});
