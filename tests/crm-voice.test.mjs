// Phone calls in the Sales CRM (Agentive): shared/agentive.mjs, and how the
// screens, functions and SQL are wired to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  callRule, callStatus, resultFor, worthSaving, refusalText, matchMembers, missedWaiting,
  signedByAgentive, signLikeAgentive, CALL_FREELY, CALL_IF_ASKED,
} from '../shared/agentive.mjs';
import { SOURCES, CALL_OUTCOMES } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const lead = (o = {}) => ({ id: 'x', phone: '9812345678', source: 'website', stage: 'new', ...o });

test('no cold calls: only people who contacted us, or agreed', () => {
  for (const s of CALL_FREELY) assert.equal(callRule(lead({ source: s })), 'ok', s);
  for (const s of CALL_IF_ASKED) {
    assert.equal(callRule(lead({ source: s })), 'ask', s);
    assert.equal(callRule(lead({ source: s, call_ok_at: '2026-12-16T05:00:00Z' })), 'ok', `${s} ticked`);
  }
  for (const s of ['calling_list', 'import', 'hub', 'something_new', undefined]) {
    assert.equal(callRule(lead({ source: s })), 'no', String(s));
    assert.equal(callRule(lead({ source: s, call_ok_at: '2026-12-16T05:00:00Z' })), 'no', `${s}: a tick does not open a list`);
  }
  assert.equal(callRule(lead({ source: 'calling_list', signed_up: true })), 'ok', 'a shop that signed up is ours');
  assert.equal(callRule(lead({ source: 'import', stage: 'won' })), 'ok', 'a paid shop is a customer');
  for (const phone of ['', null, '12345', '1140001234', '98123456789']) assert.equal(callRule(lead({ phone })), 'no', String(phone));
  assert.equal(callRule(null), 'no');
});

test('every CRM lead source has a calling rule', () => {
  const known = new Set([...CALL_FREELY, ...CALL_IF_ASKED, 'calling_list', 'import', 'hub']);
  for (const s of Object.keys(SOURCES)) assert.ok(known.has(s), `decide callRule for source "${s}"`);
});

test('where a call is, in words', () => {
  assert.equal(callStatus({ state: 'ringing_us', direction: 'out' }).live, true);
  assert.match(callStatus({ state: 'ringing_us', direction: 'out' }).text, /Agentive app/);
  assert.equal(callStatus({ state: 'talking' }).tone, 'live');
  assert.equal(callStatus({ state: 'ended', outcome: 'completed' }).tone, 'ok');
  assert.equal(callStatus({ state: 'ended', outcome: 'missed', direction: 'in' }).text, 'Missed call');
  assert.equal(callStatus({ state: 'ended', outcome: 'new_thing' }).text, 'Call ended');
  for (const o of ['completed', 'transferred', 'member_no_answer', 'member_declined', 'customer_no_answer', 'customer_busy', 'customer_rejected', 'customer_unreachable', 'invalid_number', 'canceled', 'failed']) {
    assert.notEqual(callStatus({ state: 'ended', outcome: o }).text, 'Call ended', `words for ${o}`);
  }
});

test('the result is ticked only when the phone system already knows it', () => {
  const ended = (outcome) => ({ state: 'ended', outcome });
  for (const o of ['customer_no_answer', 'customer_busy', 'customer_rejected', 'customer_unreachable']) assert.equal(resultFor(ended(o)), 'no_answer');
  assert.equal(resultFor(ended('invalid_number')), 'wrong_number');
  assert.equal(resultFor(ended('completed')), null, 'they talked: the caller says how it went');
  assert.equal(resultFor({ state: 'talking' }), null);
  assert.equal(resultFor(null), null);
  const keys = CALL_OUTCOMES.map((x) => x.key);
  for (const k of ['no_answer', 'wrong_number']) assert.ok(keys.includes(k));
  assert.equal(worthSaving(ended('completed')), true);
  for (const o of ['member_no_answer', 'member_declined', 'canceled', 'failed']) assert.equal(worthSaving(ended(o)), false, `${o}: the lead was never reached`);
  assert.equal(worthSaving({ state: 'talking' }), false);
});

test('a refusal says what to do, in plain words', () => {
  for (const c of ['member_unavailable', 'member_on_call', 'member_not_found', 'member_cannot_call', 'member_cooldown', 'member_limit', 'number_flood', 'concurrency_limit',
    'network_busy', 'rate_limited', 'insufficient_balance', 'number_blocked', 'invalid_number', 'outbound_blocked', 'verification_required', 'feature_disabled', 'service_unavailable']) {
    const t = refusalText(c);
    assert.ok(t.length > 20 && !t.includes('_') && !/undefined|null/.test(t), c);
  }
  assert.match(refusalText('member_cooldown', '', 412), /7 minutes/);
  assert.match(refusalText('brand_new_code', 'Something odd.'), /Something odd/);
  assert.match(refusalText(undefined), /Try again/);
});

test('people are matched by email, a saved match wins, nobody is used twice', () => {
  const members = [{ id: 1, email: 'A@x.in' }, { id: 2, email: 'b@x.in' }, { id: 3, email: 'c@x.in' }];
  const staff = [{ user_id: 'ua', email: 'a@X.in ', voice_member_id: null }, { user_id: 'ub', email: 'b@x.in', voice_member_id: 3 }, { user_id: 'uc', email: 'z@x.in', voice_member_id: null }];
  const m = matchMembers(members, staff);
  assert.deepEqual(m.map((r) => [r.member.id, r.user_id, r.how]), [[1, 'ua', 'email'], [2, '', ''], [3, 'ub', 'saved']]);
  assert.deepEqual(matchMembers(undefined, undefined), []);
  assert.equal(matchMembers([{ id: 9, email: '' }], [{ user_id: 'u', email: '' }])[0].user_id, '', 'two empty emails are not a match');
});

test('who is waiting for a call back', () => {
  const c = (phone, at, o = {}) => ({ id: `${phone}${at}`, phone, started_at: `2026-12-16T${at}:00Z`, direction: 'in', outcome: 'missed', talk_sec: 0, ...o });
  const w = missedWaiting([c('1', '05:00'), c('1', '06:00'), c('2', '05:00'), c('2', '07:00', { direction: 'out', outcome: 'completed', talk_sec: 60 }),
    c('3', '04:00', { outcome: 'completed', talk_sec: 30 }), c('3', '08:00'), c('4', '05:00', { direction: 'out', outcome: 'customer_no_answer' }), c(null, '05:00')]);
  assert.deepEqual(w.map((x) => [x.phone, x.started_at.slice(11, 16)]), [['3', '08:00'], ['1', '06:00']], 'one line each, spoken-to people drop off, newest first');
  assert.deepEqual(missedWaiting(null), []);
});

test('only Agentive can hand in a call', async () => {
  const secret = 's'.repeat(40), raw = '{"id":"evt_1","data":{"object":"call"}}', now = 1780589528;
  const good = await signLikeAgentive(secret, raw, now);
  assert.equal(await signedByAgentive(secret, good, raw, now), true);
  assert.equal(await signedByAgentive(secret, good, raw, now + 299), true);
  assert.equal(await signedByAgentive(secret, good, raw, now + 301), false, 'too old');
  assert.equal(await signedByAgentive(secret, good, raw + ' ', now), false, 'changed body');
  assert.equal(await signedByAgentive('x'.repeat(40), good, raw, now), false, 'wrong secret');
  assert.equal(await signedByAgentive(secret, good.replace(`t=${now}`, `t=${now + 10}`), raw, now), false, 'changed time');
  assert.equal(await signedByAgentive(secret, '', raw, now), false, 'no signature');
  assert.equal(await signedByAgentive(secret, 't=abc,v2=00', raw, now), false);
  assert.equal(await signedByAgentive('', await signLikeAgentive('x', raw, now), raw, now), false, 'never with an empty secret');
  assert.equal(await signedByAgentive('short', await signLikeAgentive('short', raw, now), raw, now), false, 'nor a short one');
});

test('the keys stay on the server, and nothing is public by accident', () => {
  const call = read('supabase/functions/sales-call/index.ts'), hook = read('supabase/functions/agentive-webhook/index.ts');
  assert.match(call, /Deno\.env\.get\('AGENTIVE_KEY'\)/);
  for (const f of ['src/crm/crmService.js', 'src/crm/CrmVoiceCall.jsx', 'src/crm/CrmVoiceSettings.jsx', 'shared/agentive.mjs']) assert.doesNotMatch(read(f), /AGENTIVE_(KEY|SECRET)|x-api-secret|[ps]k_live_/, f);
  assert.match(call, /asUser\.from\('sales_leads'\)/, 'the lead is read as the person, so nobody calls a lead they cannot see');
  assert.match(call, /to: lead\.phone/, 'the number comes from the lead, never from the browser');
  assert.match(call, /me\.role !== 'manager' \|\| me\.department/, 'settings are for a manager of every department');
  assert.ok(hook.indexOf('signedByAgentive(') < hook.indexOf('JSON.parse('), 'checked before it is read');
});

test('the same sources in the SQL, the rules and the screens', () => {
  const sql = read('supabase/crm-voice-forward.sql');
  const list = sql.match(/sales_leads_source_check check \(source in \(([\s\S]*?)\)\)/)[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1)).sort();
  assert.deepEqual(list, Object.keys(SOURCES).sort());
  const ok = sql.match(/l\.source in \(('field'[^)]*)\) and l\.call_ok_at is null/)[1].match(/'(\w+)'/g).map((x) => x.slice(1, -1)).sort();
  assert.deepEqual(ok, [...CALL_IF_ASKED].sort());
});

test('the screens use it', () => {
  for (const f of ['src/crm/CrmQueue.jsx', 'src/crm/CrmLeads.jsx']) {
    const s = read(f);
    assert.match(s, /<CallButton /); assert.match(s, /<CallStrip /); assert.match(s, /linkCall\(vc\.done\.id, act\)/, f);
  }
  const app = read('src/crm/CrmApp.jsx');
  assert.match(app, /path="calls"/);
  assert.match(app, /x\[0\] !== 'calls' \|\| voice\?\.on/, 'Calls shows in the menu only when calling is on');
  assert.match(read('src/crm/CrmSettings.jsx'), /<CrmVoiceSettings \/>/);
});
