// The screens of a shop's own WhatsApp number: the words and numbers they show,
// Meta's sign-in window, and who gets to see them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canGet, chatName, clockOf, dayOf, dayWord, fullTime, groupWords, hourNow, leftText, listTime, momentOf, phoneText, splitDays, waParts } from '../src/utils/waView.js';
import { fromMeta, openSignup, readSignup, whyNot } from '../src/utils/waSignup.js';
import { isChangeRequest } from '../src/utils/dataVersion.js';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const at = (s) => Date.parse(`${s}+05:30`);

test('times are the shop’s, in India, on any computer', () => {
  const now = at('2026-12-25T00:20:00');                        // still 24 December in London
  assert.equal(dayOf(now), '2026-12-25');
  assert.equal(clockOf(now), '12:20 am');
  assert.equal(hourNow(now), 0);
  assert.equal(listTime(at('2026-12-25T00:05:00'), now), '12:05 am');
  assert.equal(listTime(at('2026-12-24T23:50:00'), now), 'Yesterday');
  assert.equal(dayWord(at('2026-12-21T10:00:00'), now), 'Monday');
  assert.equal(dayWord(at('2026-12-01T10:00:00'), now), '1 Dec');
  assert.match(dayWord(at('2025-12-01T10:00:00'), now), /1 Dec,? 2025/);
  assert.equal(fullTime(at('2026-12-26T11:30:00'), now), 'Tomorrow, 11:30 am');
  assert.equal(momentOf('2026-12-26', '11:30').toISOString(), '2026-12-26T06:00:00.000Z');
  assert.equal(listTime(null, now), '');
});

test('how long the shop can still write freely', () => {
  const now = at('2026-12-25T12:00:00'); const after = (min) => new Date(now + min * 60000);
  assert.deepEqual([24 * 60, 119, 90, 89, 60, 59, 1, 0, -5].map((m) => leftText(after(m), now)), ['for 24 hours', 'for 2 hours', 'for 2 hours', 'for 1 hour', 'for 1 hour', 'for 59 minutes', 'for 1 minute', '', '']);
  assert.equal(leftText(null, now), '');
});

test('a customer without a name, or with a hidden number, still has a line in the list', () => {
  assert.equal(phoneText('919800000021'), '+91 98000 00021');
  assert.equal(phoneText('9800000021'), '+91 98000 00021');
  assert.equal(phoneText('14155550100'), '+14155550100');
  assert.equal(phoneText(null), '');
  assert.equal(chatName({ phone: '919800000021' }), '+91 98000 00021');
  assert.equal(chatName({ phone: null }), 'Customer');
});

test('who gets a campaign, and over how many days', () => {
  assert.equal(canGet({ total: 64, no: 11, stop: 1, off: 0 }), 52);
  assert.equal(canGet({ total: 2, no: 3 }), 0);
  assert.deepEqual(splitDays(612, 238, 250), { today: 238, later: 374, days: 2 });
  assert.deepEqual(splitDays(40, 238, 250), { today: 40, later: 0, days: 0 });
  assert.deepEqual(splitDays(40, -3, 250), { today: 0, later: 40, days: 1 });
  assert.equal(groupWords('cat:bed', [{ id: 'bed', label: 'Bedsheets' }]).name, 'Bought from Bedsheets');
  assert.equal(groupWords('cat:gone', undefined).name, 'Bought from gone');
});

test('*bold* and ~struck~ as WhatsApp shows them, never as HTML', () => {
  assert.deepEqual(waParts('*Bedsheet*\nFrom *₹679* ~₹799~ 2 * 3'), [{ t: 'Bedsheet', b: true }, { t: '\nFrom ' }, { t: '₹679', b: true }, { t: ' ' }, { t: '₹799', s: true }, { t: ' 2 * 3' }]);
  assert.deepEqual(waParts('<b>x</b>'), [{ t: '<b>x</b>' }]);
  for (const f of ['WaChats', 'waUi', 'WaTemplates', 'WaCampaigns', 'WaOverview']) assert.ok(!read(`src/components/manage/wa/${f}.jsx`).includes('dangerouslySetInnerHTML'));
});

test('Meta’s window: only Facebook is believed', () => {
  for (const o of ['https://www.facebook.com', 'https://business.facebook.com', 'https://facebook.com']) assert.equal(fromMeta(o), true, o);
  for (const o of ['http://www.facebook.com', 'https://facebook.com.evil.in', 'https://evilfacebook.com', 'null', '', undefined]) assert.equal(fromMeta(o), false, String(o));
  assert.deepEqual(readSignup(JSON.stringify({ type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING', data: { waba_id: '7', phone_number_id: 8, business_id: 9 } })), { done: true, waba_ids: ['7'], phone_number_id: '8', business_id: '9' });
  assert.equal(readSignup({ type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'X' } }).cancelled, true);
  assert.equal(readSignup({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'No' } }).error, 'Meta said: No');
  for (const x of ['not json', '{"type":"other"}', null, 5]) assert.equal(readSignup(x), null);
});

function fakeWindow() {
  const l = new Set();
  return { addEventListener: (_, f) => l.add(f), removeEventListener: (_, f) => l.delete(f), listeners: l, say: (data, origin = 'https://www.facebook.com') => [...l].forEach((f) => f({ origin, data })), FB: { login(cb, o) { this.cb = cb; this.o = o; } } };
}
const FINISH = { type: 'WA_EMBEDDED_SIGNUP', event: 'FINISH', data: { waba_id: '7', phone_number_id: '8' } };

test('Meta’s window answers twice, in any order; closed means a plain sentence', async () => {
  for (const first of ['message', 'code']) {
    const w = fakeWindow(); const p = openSignup({ configId: '222' }, w);
    assert.equal(w.FB.o.config_id, '222'); assert.equal(w.FB.o.response_type, 'code');
    w.say({ ...FINISH, data: { waba_id: '666' } }, 'https://evil.in');
    if (first === 'message') w.say(FINISH);
    w.FB.cb({ authResponse: { code: 'c1' } });
    if (first === 'code') w.say(FINISH);
    assert.deepEqual(await p, { code: 'c1', waba_ids: ['7'], phone_number_id: '8', business_id: '' });
    assert.equal(w.listeners.size, 0);
  }
  const w = fakeWindow(); const p = openSignup({ configId: '222' }, w); w.FB.cb({ authResponse: null });
  await assert.rejects(p, /closed before the end/);
});

test('why Meta said no: in plain words, also when the window is closed after it', async () => {
  const ERR = (code) => ({ type: 'WA_EMBEDDED_SIGNUP', event: 'ERROR', data: { error_message: 'x', error_code: code, session_id: 's' } });
  assert.match(readSignup(ERR(3441077)).error, /not ready yet/);
  assert.match(readSignup(ERR('3441107')).error, /not opened this for PocketLink yet/);
  assert.equal(readSignup(ERR(1)).error, 'Meta said: x');
  assert.equal(whyNot(undefined), '');
  const w = fakeWindow(); const p = openSignup({ configId: '222' }, w);
  w.say(ERR(3441049)); w.say({ type: 'WA_EMBEDDED_SIGNUP', event: 'CANCEL', data: { current_step: 'PHONE_NUMBER_SETUP' } }); w.FB.cb({});
  await assert.rejects(p, /connected to another service/);
});

test('the steps before Meta’s window are the ones Meta shows today', () => {
  const s = read('src/components/manage/wa/WaConnect.jsx');
  assert.doesNotMatch(s, /Connect your existing WhatsApp Business app/, 'Meta has no such choice any more');
  assert.match(s, /Type your WhatsApp Business number, with \+91/);
  assert.match(s, /code by SMS or phone call, close the window/);
});

test('looking at chats does not make the dashboard load everything again', () => {
  for (const f of ['wa_state', 'wa_chat_list', 'wa_chat_get', 'wa_template_list', 'wa_campaign_list', 'wa_campaign_get', 'wa_groups']) assert.equal(isChangeRequest(`https://x.supabase.co/rest/v1/rpc/${f}`, 'POST'), false, f);
});

test('only a shop it is open for gets the new page; every other shop keeps today’s', () => {
  const m = read('src/pages/ManageStore.jsx');
  assert.match(m, /const ownWhatsApp = wa\.state\?\.available === true;/);
  assert.match(m, /tab === 'whatsapp' && ownWhatsApp \? \([\s\S]{0,700}<WaSection [\s\S]{0,700}\) : tab === 'whatsapp' \? \(\s*<div className="animate-pl-fade-up">\s*<WhatsAppTab /);
  assert.match(m, /const WaSection = lazy\(/, 'loaded only when it is needed');
  const svc = read('src/utils/waService.js');
  assert.match(svc, /PGRST202/, 'the page works before the database has the functions');
  const hook = read('src/hooks/useWaState.js');
  assert.match(hook, /state\?\.available && \(near \|\| state\.account\?\.connected\)/, 'other shops are asked about once');
});

test('a changed PIN is tried once, not every few seconds', () => {
  const svc = read('src/utils/waService.js');
  assert.equal(svc.split('if (refused.has(slug + hashed)) throw signIn();').length - 1, 2, 'both ways to the server');
  assert.match(svc, /if \(data === null\) \{ refused\.add\(slug \+ hashed\); throw signIn\(\); \}/);
  assert.match(read('supabase/functions/wa-shop/index.ts'), /reason: 'pin'/);
});
