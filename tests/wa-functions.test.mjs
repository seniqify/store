// The three edge functions of a shop's own WhatsApp number, run as they are:
// the real files, with Deno, the server and supabase-js played by the test.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { waDb, rpcOver } from './helpers/waDb.mjs';
import { fakeMeta } from './helpers/fakeMeta.mjs';
import { ownSender } from '../shared/wa-auto.mjs';

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', WA_APP_ID: '111', WA_APP_SECRET: 'shh-secret', WA_VERIFY_TOKEN: 'verify-me', WA_TOKEN_KEY: 'k'.repeat(40) };
let db; let client; const meta = fakeMeta({ waba: '76001', phoneId: '86001' }); const links = [];
const val = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0] ?? {})[0];

/** The handler a function passes to serve(). */
async function handlerOf(name, env = ENV) {
  const src = readFileSync(new URL(`../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');
  const js = stripTypeScriptTypes(src).replace(/import \{[^}]*\}\s*from 'https:[^']*';/g, '').replace(/from '\.\.\/\.\.\/\.\.\/shared\//g, `from '${new URL('../shared/', import.meta.url).href}`);
  const key = `__wa_${name}_${Math.random()}`;
  globalThis[key] = { createClient: () => client, Deno: { env: { get: (k) => env[k] } } };
  let handler; globalThis[key].serve = (h) => { handler = h; };
  await import(`data:text/javascript,${encodeURIComponent(`const { serve, createClient, Deno } = globalThis[${JSON.stringify(key)}];\n${js}`)}`);
  return handler;
}
before(async () => {
  db = await waDb(); const rpc = rpcOver(db);
  client = {
    rpc: async (n, a) => { try { return { data: await rpc(n, a), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } },
    from: (t) => { const w = []; const q = { select: (c) => { q.c = c; return q; }, eq: (k, v) => { w.push([k, v]); return q; }, maybeSingle: async () => ({ data: (await db.query(`select ${q.c} from ${t} where ${w.map(([k], i) => `${k} = $${i + 1}`).join(' and ')}`, w.map((x) => x[1]))).rows[0] ?? null, error: null }) }; return q; },
    storage: { from: () => ({ upload: async () => ({ error: null }), createSignedUrl: async (p) => ({ data: { signedUrl: `https://signed/${p}` }, error: null }) }) },
  };
  const real = globalThis.fetch;
  globalThis.fetch = async (u, i) => { if (String(u).startsWith('https://db.test/')) { links.push([String(u), JSON.parse(i.body)]); return new Response(JSON.stringify({ url: 'https://rzp.io/i/x' })); } return String(u).startsWith('https://graph.facebook.com') ? meta.fetch(u, i) : real(u, i); };
  await db.query(`insert into stores (slug, pin, config) values ('fnshop', 'good', '{"businessName":"Fn Shop","products":[]}'), ('closed', 'good', '{}')`);
  await db.query(`update wa_config set app_id = '111', config_id = '222', open_to = array['fnshop']`);
});
const ask = async (h, body) => (await h(new Request('https://f/', { method: 'POST', body: JSON.stringify(body) }))).json();

test('wa-webhook: Meta’s check, the signature, saved first and then worked through', async () => {
  const h = await handlerOf('wa-webhook');
  const get = (t) => h(new Request(`https://f/?hub.mode=subscribe&hub.challenge=4242&hub.verify_token=${t}`));
  assert.equal(await (await get('verify-me')).text(), '4242');
  assert.equal((await get('verify-mE')).status, 403);
  assert.equal((await get('')).status, 403);
  assert.equal((await (await handlerOf('wa-webhook', { ...ENV, WA_VERIFY_TOKEN: '' }))(new Request('https://f/?hub.mode=subscribe&hub.challenge=1&hub.verify_token='))).status, 403, 'no token set: nobody gets in');

  const shop = await handlerOf('wa-shop');
  assert.equal((await ask(shop, { slug: 'fnshop', hashed_pin: 'good', action: 'connect', code: 'good-code', waba_ids: ['76001'], phone_number_id: '86001' })).ok, true);
  const raw = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '76001', changes: [{ field: 'messages', value: { metadata: { phone_number_id: '86001' }, contacts: [{ wa_id: '919844400001', profile: { name: 'Asha' } }], messages: [{ from: '919844400001', id: 'w1', timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'नमस्कार' } }] } }] }] });
  const post = (sig) => h(new Request('https://f/', { method: 'POST', body: raw, headers: sig ? { 'x-hub-signature-256': sig } : {} }));
  assert.equal((await post('')).status, 401);
  assert.equal((await post(`sha256=${createHmac('sha256', 'wrong').update(raw).digest('hex')}`)).status, 401);
  assert.equal(await val('select count(*)::int from wa_inbox'), 0, 'nothing unsigned is even saved');
  const good = `sha256=${createHmac('sha256', ENV.WA_APP_SECRET).update(raw).digest('hex')}`;
  assert.equal((await post(good)).status, 200);
  for (let i = 0; i < 100 && !(await val('select done_at from wa_inbox limit 1')); i += 1) await new Promise((r) => { setTimeout(r, 20); });
  assert.equal(await val(`select count(*)::int from wa_messages where wamid = 'w1'`), 1);
  // The database is down: Meta is told to come again.
  const rpc = client.rpc; client.rpc = async () => ({ data: null, error: { message: 'down' } });
  assert.equal((await post(good)).status, 500);
  client.rpc = rpc;
});

test('wa-shop: the PIN first, only shops it is open for, and never a secret in an answer', async () => {
  const h = await handlerOf('wa-shop');
  assert.equal((await h(new Request('https://f/', { method: 'OPTIONS' }))).headers.get('access-control-allow-origin'), '*');
  assert.match((await ask(h, { slug: 'fnshop', hashed_pin: 'bad', action: 'seen' })).error, /Wrong PIN/);
  assert.match((await ask(h, { slug: 'fnshop', action: 'seen' })).error, /sign in/);
  assert.match((await ask(h, { slug: 'closed', hashed_pin: 'good', action: 'connect', code: 'good-code' })).error, /not open for your shop/);
  assert.match((await ask(await handlerOf('wa-shop', { ...ENV, WA_TOKEN_KEY: '' }), { slug: 'fnshop', hashed_pin: 'good', action: 'text' })).error, /not set up/);
  for (const a of ['constructor', '__proto__', 'toString', undefined]) assert.match((await ask(h, { slug: 'fnshop', hashed_pin: 'good', action: a })).error, /Unknown/);
  const chat = await val(`select id from wa_chats where phone = '9844400001'`);
  const oid = await val(`insert into orders (store_slug, customer_name, customer_phone, total, status, items, payment_method) values ('fnshop', 'Asha', '9844400001', 500, 'new', '[]', 'cod') returning id`);
  assert.equal((await ask(h, { slug: 'fnshop', hashed_pin: 'good', action: 'pay', chat, order_id: oid })).ok, true);
  assert.deepEqual(links[0], ['https://db.test/functions/v1/payments-link', { action: 'create', slug: 'fnshop', hashed_pin: 'good', order_id: oid }]);
  meta.fail[`POST 86001/messages`] = 'drop';
  const r = await ask(h, { slug: 'fnshop', hashed_pin: 'good', action: 'text', chat, text: 'x' });
  assert.match(r.error, /did not answer|try again/i); assert.ok(!JSON.stringify(r).includes(meta.token));
  delete meta.fail['POST 86001/messages'];
});

test('wa-runner: only with the database’s secret', async () => {
  const h = await handlerOf('wa-runner');
  await db.query(`insert into automation_secrets (name, secret) values ('wa-runner', 's3cret') on conflict (name) do update set secret = 's3cret'`);
  const call = (s) => h(new Request('https://f/', { method: 'POST', headers: { 'x-sweep-secret': s } }));
  assert.equal((await call('nope')).status, 401);
  const r = await (await call('s3cret')).json();
  assert.equal(typeof r.inbox, 'number', JSON.stringify(r));
});

test('the older senders ask nothing until the key is set', async () => {
  let asked = 0;
  const own = ownSender({ rpc: async () => { asked += 1; return { data: null, error: null }; } }, () => '');
  assert.equal(await own({ ref: 'order_msg:1', auto: 'confirm', receiver: '91', values: {} }), null);
  assert.equal(asked, 0);
  for (const f of ['send-otp', 'ship-updates', 'cart-reminders', 'cart-reminders-now', 'review-asks', 'review-asks-now']) {
    const src = readFileSync(new URL(`../supabase/functions/${f}/index.ts`, import.meta.url), 'utf8');
    assert.doesNotThrow(() => stripTypeScriptTypes(src), f);
    const ref = { 'send-otp': 'order_msg:', 'ship-updates': 'ship_update:' }[f] || (f.startsWith('cart') ? 'cart_reminder:' : 'review_ask:');
    assert.ok(src.includes(`ref: \`${ref}\${`), `${f} asks with the wallet's reference`);
  }
});
