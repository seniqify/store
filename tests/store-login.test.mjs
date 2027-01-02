// The browser's side of pin-login: what leaves the page is the PIN once, to
// store_login, and afterwards only the token. The database side is
// tests/pin-login.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { hashPin } from '../src/utils/pinHash.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const LOGIN = read('src/utils/storeLogin.js');
// storeLogin.js needs the Supabase client, which needs Vite: run it with a stand-in.
let answer; const calls = [];
globalThis.loginClient = { rpc: async (fn, args) => { calls.push([fn, args]); if (answer instanceof Error) throw answer; return answer; } };
const { storeLogin, storeLogout, loginWords } = await import(`data:text/javascript,${encodeURIComponent(LOGIN.replace(/import \{ supabase \}.*\n/, 'const supabase = globalThis.loginClient;\n'))}`);
const TOKEN = `5e5510${'ab'.repeat(29)}`;

test('a token is sent as it is; a new PIN is hashed', async () => {
  assert.equal(await hashPin(TOKEN), TOKEN);
  const old = createHash('sha256').update('snq1_1234').digest('hex');
  assert.equal(await hashPin('1234'), old);
  assert.notEqual(await hashPin(old), old, 'an old hash typed or pasted is not a token');
});

test('signing in: the PIN once, and every answer is one the page can show', async () => {
  answer = { data: { ok: true, token: TOKEN, role: 'owner', seconds: 43200 }, error: null };
  assert.equal((await storeLogin('shop', '1234')).token, TOKEN);
  assert.deepEqual(calls.at(-1), ['store_login', { p_slug: 'shop', p_pin: '1234', p_staff: false }]);
  answer = { data: { ok: false, reason: 'wrong', left: 2 }, error: null };
  assert.equal(loginWords(await storeLogin('shop', '1')), 'That PIN did not match. 2 tries left, then PIN entry pauses for 15 minutes.');
  answer = { data: { ok: false, reason: 'locked', wait: 841 }, error: null };
  assert.equal(loginWords(await storeLogin('shop', '1')), 'Too many wrong PINs. Please wait 15 minutes.');
  for (const a of [{ data: null, error: { message: 'x' } }, new Error('no internet')]) {
    answer = a; const r = await storeLogin('shop', '1');
    assert.equal(r.ok, false); assert.match(loginWords(r), /Check your internet/, 'a failed check is not a wrong PIN');
  }
  answer = { data: null, error: null }; assert.equal((await storeLogin('shop', '1')).ok, false, 'no answer lets nobody in');
  answer = new Error('no internet'); await storeLogout('shop', TOKEN);
});

test('every page that asks for a PIN signs in with it, and locking ends the session', () => {
  for (const p of ['Waiter', 'Team', 'Kitchen']) {
    const s = read(`src/pages/${p}Page.jsx`);
    assert.match(s, /await storeLogin\(slug, pin, true\)/, p); assert.match(s, /storeLogout\(slug, /, p);
    assert.doesNotMatch(s, /hashPin|kitchenHash/, p);
  }
  const m = read('src/pages/ManageStore.jsx');
  assert.match(m, /const lock {6}= \(\) => \{[^\n]* storeLogout\(businessSlug, storePin\);/);
  assert.match(m, /if \(!pinVerified \|\| !storePin \|\| signedAgain\.current\) return undefined;/, 'signing in again keeps what was typed');
  assert.match(read('src/utils/storeService.js'), /const login = await storeLogin\(slug, pin\);\n {2}if \(!login\.ok\) throw/, 'deleting a shop asks the PIN again');
});

test('the browser never asks verify_store_pin with a PIN it was typed', () => {
  const files = readdirSync(new URL('src/', root), { recursive: true }).filter((f) => /\.(js|jsx)$/.test(f));
  assert.deepEqual(files.filter((f) => /rpc\('verify_store_pin'/.test(read(`src/${f}`))), []);
});
