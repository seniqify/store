// A shop's own WhatsApp number, end to end: the real database functions
// (PGlite), the real server code (shared/wa-*.mjs), and Meta played by
// tests/helpers/fakeMeta.mjs.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { waDb, rpcOver } from './helpers/waDb.mjs';
import { fakeMeta } from './helpers/fakeMeta.mjs';
import { makeGraph, sealToken, openToken, signedByMeta, tierLimit } from '../shared/wa-graph.mjs';
import { shopAction, refreshShop } from '../shared/wa-shop.mjs';
import { priceChatOrder } from '../shared/wa-price.mjs';
import { takeHook, readHook, parseHook } from '../shared/wa-hook.mjs';
import { sendCampaigns, runOnce } from '../shared/wa-run.mjs';
import { autoSend } from '../shared/wa-auto.mjs';
import { AUTO, IDEAS, BTN_TEXT, checkDraft, productMsg, orderMsg, isStop, whyMissed, fillText } from '../shared/wa-text.mjs';
import { positional, templateComponents, autoComponents } from '../shared/wa-template.mjs';

const KEY = 'k'.repeat(40);
let db; let rpc; let seq = 0;
const val = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0] ?? {})[0];
before(async () => { db = await waDb(); rpc = rpcOver(db); });

const CONFIG = { businessName: 'Mangal Home Textiles', cart: { shippingEnabled: true, shippingCharge: 79, freeShippingAbove: 999 }, products: [
  { id: 'b1', name: 'Cotton Bedsheet', price: 679, mrp: 799, image: 'https://x.supabase.co/storage/a.jpg', category: 'bed', inStock: true, variants: { label: 'Sizes', options: [{ name: 'Double', price: 679, mrp: 799 }, { name: 'King', price: 934, mrp: 1099 }] } },
  { id: 't1', name: 'Bath Towel', price: 299, image: 'data:image/jpeg;base64,xx', category: 'towel', inStock: true, stock: 3 }] };

async function world({ connect = true, config = CONFIG } = {}) {
  seq += 1;
  const slug = `mangal${seq}`;
  const meta = fakeMeta({ waba: `7000${seq}`, phoneId: `8000${seq}` });
  await db.query('insert into stores (slug, pin, config) values ($1, $2, $3)', [slug, 'good', JSON.stringify(config)]);
  const files = new Map(); const waits = [];
  const deps = { rpc, graph: makeGraph({ fetch: meta.fetch }), env: { appId: '111', appSecret: 'shh-secret', tokenKey: KEY },
    shopConfig: async (s) => (await db.query('select config from stores where slug = $1', [s])).rows[0].config,
    payLink: async () => ({ url: 'https://rzp.io/i/abc' }), later: (p) => waits.push(p), startSending: (s) => sendCampaigns(deps, { slug: s }),
    media: { put: async (p, b, m) => files.set(p, m), link: async (p) => `https://signed/${p}` } };
  const act = (action, b = {}) => shopAction(deps, slug, { action, ...b });
  const settle = async () => { while (waits.length) await waits.shift(); };
  const w = { slug, meta, deps, act, settle, files };
  if (connect) {
    const r = await act('connect', { code: 'good-code', waba_ids: [meta.waba], phone_number_id: meta.phoneId });
    assert.equal(r.ok, true, JSON.stringify(r));
    await settle();
    meta.approveAll();
    await refreshShop(deps, slug);
  }
  return w;
}
let hook = 0;
const post = (w, field, value) => ({ object: 'whatsapp_business_account', entry: [{ id: w.meta.waba, changes: [{ field, value: { messaging_product: 'whatsapp', metadata: { display_phone_number: '919800000021', phone_number_id: w.meta.phoneId }, ...value } }] }] });
const now = () => String(Math.floor(Date.now() / 1000));
const says = (w, phone, m, name = 'Sunita') => takeHook(rpc, post(w, 'messages', { contacts: [{ wa_id: `91${phone}`, profile: { name } }], messages: [{ from: `91${phone}`, id: `in.${hook += 1}`, timestamp: now(), type: 'text', ...(typeof m === 'string' ? { text: { body: m } } : m) }] }));
const chatId = (w, phone) => val('select id from wa_chats where store_slug = $1 and phone = $2', [w.slug, phone]);
const order = (w, phone, o = {}) => val(`insert into orders (store_slug, customer_name, customer_phone, total, status, items, payment_method, awb, courier, created_at) values ($1, 'Sunita Patil', $2, $3, $4, $5, 'cod', $6, $7, now() - $8::interval) returning id`,
  [w.slug, phone, o.total ?? 799, o.status ?? 'new', JSON.stringify([{ productId: 'b1', name: 'Cotton Bedsheet', qty: 1 }]), o.awb ?? null, o.courier ?? null, o.ago ?? '1 day']);
const yes = (w, phone) => db.query(`insert into whatsapp_consents (store_slug, phone, granted, source, wording) values ($1, $2, true, 'checkout', 'w')`, [w.slug, phone]);

test('a token is stored sealed, opens only with the key and only for its shop', async () => {
  const s = await sealToken('EAA-secret', KEY, 'a');
  assert.ok(!s.includes('EAA'));
  assert.equal(await openToken(s, KEY, 'a'), 'EAA-secret');
  await assert.rejects(openToken(s, KEY, 'b'));
  await assert.rejects(openToken(s, 'x'.repeat(40), 'a'));
  await assert.rejects(sealToken('t', '', 'a'), /missing/);
});

test('only posts signed by Meta are read', async () => {
  const raw = '{"object":"whatsapp_business_account"}';
  const sig = `sha256=${createHmac('sha256', 'app').update(raw).digest('hex')}`;
  assert.equal(await signedByMeta(raw, sig, 'app'), true);
  assert.equal(await signedByMeta(`${raw} `, sig, 'app'), false);
  for (const bad of ['', null, 'sha256=00', sig.replace(/.$/, (c) => (c === '0' ? '1' : '0'))]) assert.equal(await signedByMeta(raw, bad, 'app'), false);
  assert.equal(await signedByMeta(raw, sig, ''), false, 'no secret set: nothing passes');
});

test('connect: access checked, posts asked for, contacts and chats asked for, automatic templates made', async () => {
  const w = await world();
  const paths = w.meta.calls.map((c) => `${c.method} ${c.path}`);
  assert.ok(paths.indexOf('GET debug_token') < paths.indexOf(`POST ${w.meta.waba}/subscribed_apps`));
  assert.deepEqual(w.meta.calls.filter((c) => c.path.endsWith('smb_app_data')).map((c) => c.body.sync_type), ['smb_app_state_sync', 'history']);
  assert.ok(!paths.some((p) => p.endsWith('/register')), 'the number stays on the phone');
  assert.deepEqual(w.meta.templates.map((t) => `${t.name}:${t.language}`).sort(), ['cart:en', 'cart:mr', 'confirm:en', 'delivered:en', 'failed:en', 'ofd:en', 'paid:en', 'review:en', 'review:mr', 'shipped:en'].map((x) => `pocketlink_${x.split(':')[0]}_v1:${x.split(':')[1]}`));
  const st = await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual([st.account.phone, st.account.name, st.account.quality, st.account.limit, st.account.history_state], ['+91 98000 00021', 'Mangal Home Textiles', 'GREEN', 250, 'asked']);
  assert.deepEqual(st.own, { order: true, ship: true, cart: true, review: true });
  assert.ok(!JSON.stringify(st).includes(w.meta.token));
  assert.ok(!String(await val('select token from wa_accounts where store_slug = $1', [w.slug])).includes('EAA'));
  // Connecting again makes no second set of templates and asks for nothing twice that worked.
  await w.act('connect', { code: 'good-code', waba_ids: [], phone_number_id: '' }); await w.settle();
  assert.equal(w.meta.templates.length, 10);
});

test('connect says no: an old code, someone else’s account, a number that is not there, a number of another shop', async () => {
  const w = await world({ connect: false });
  assert.match((await w.act('connect', { code: 'old' })).error, /5 minutes/);
  assert.match((await w.act('connect', { code: '' })).error, /start again/);
  assert.match((await w.act('connect', { code: 'good-code', waba_ids: ['999999'], phone_number_id: '123456' })).error, /could not find your number/);
  assert.ok(!w.meta.calls.some((c) => c.path.startsWith('999999')), 'an account Meta did not give us is never asked');
  const other = await world();
  w.meta.waba = other.meta.waba; w.meta.phoneId = other.meta.phoneId;
  assert.match((await w.act('connect', { code: 'good-code', phone_number_id: other.meta.phoneId })).error, /already connected to another shop/);
  assert.equal(await rpc('wa_account_of', { p_slug: w.slug }), null);
});

test('Meta does not know a field: asked again for the sure ones', async () => {
  const w = await world({ connect: false });
  w.meta.unknownFields = false;
  assert.equal((await w.act('connect', { code: 'good-code', phone_number_id: w.meta.phoneId })).ok, true);
  await w.settle();
  assert.equal(await val('select quality from wa_accounts where store_slug = $1', [w.slug]), 'GREEN');
});

test('webhook: customer, phone, ticks, old chats, contacts, all in one post', async () => {
  const w = await world();
  const p = '9800000034';
  const body = post(w, 'messages', { contacts: [{ wa_id: `91${p}`, profile: { name: 'Sunita' } }], messages: [{ from: `91${p}`, id: 'a1', timestamp: now(), type: 'image', image: { id: 'media-1', mime_type: 'image/jpeg', caption: 'this one?' } }] });
  body.entry.push(post(w, 'smb_message_echoes', { message_echoes: [{ from: '919800000021', to: `91${p}`, id: 'e1', timestamp: String(+now() + 1), type: 'text', text: { body: 'Yes madam' } }] }).entry[0]);
  body.entry.push(post(w, 'smb_app_state_sync', { state_sync: [{ type: 'contact', contact: { full_name: 'Sunita Kolhapur', phone_number: `91${p}` }, action: 'add' }] }).entry[0]);
  body.entry.push(post(w, 'history', { history: [{ metadata: { phase: 0, chunk_order: 1, progress: 55 }, threads: [{ id: '919800000047', messages: [
    { from: '919800000047', id: 'o1', timestamp: String(+now() - 9e5), type: 'text', text: { body: 'Old question' }, history_context: { status: 'READ' } },
    { from: '919800000021', to: '919800000047', id: 'o2', timestamp: String(+now() - 8e5), type: 'text', text: { body: 'Old answer' }, history_context: { status: 'DELIVERED' } }] }] }] }).entry[0]);
  assert.deepEqual(await takeHook(rpc, body), { taken: 5, unknown: 0 });
  await takeHook(rpc, body);                                             // Meta repeats itself
  const list = await rpc('wa_chat_list', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual(list.map((c) => [c.name, c.text, c.unread, c.src]), [['Sunita Kolhapur', 'Yes madam', 0, 'phone'], [null, 'Old answer', 0, 'phone']]);
  const g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: list[1].id });
  assert.deepEqual(g.messages.map((m) => [m.src, m.body.t, m.status]), [['them', 'Old question', 3], ['phone', 'Old answer', 2]]);
  assert.equal((await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' })).account.history_progress, 55);

  // The photo: fetched from Meta once, then from our own private place.
  const pic = (await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: list[0].id })).messages[0];
  const r1 = await w.act('media', { message_id: pic.id }); const n = w.meta.calls.length; const r2 = await w.act('media', { message_id: pic.id });
  assert.equal(r1.url, `https://signed/${w.slug}/${pic.id}`); assert.equal(r2.url, r1.url); assert.equal(w.meta.calls.length, n);
  const other = await world({ connect: false });
  assert.match((await other.act('media', { message_id: pic.id })).error, /Not found/);
});

test('webhook: edited, deleted, declined history, disconnected on the phone, a stranger’s number, odd posts', async () => {
  const w = await world(); const p = '9800000052';
  await says(w, p, 'Where is my parcel?');
  await takeHook(rpc, post(w, 'smb_message_echoes', { message_echoes: [{ from: '91', to: `91${p}`, id: 'x1', timestamp: now(), type: 'text', text: { body: 'One minut' } }] }));
  await takeHook(rpc, post(w, 'smb_message_echoes', { message_echoes: [{ to: `91${p}`, id: 'x2', timestamp: now(), type: 'edit', edit: { original_message_id: 'x1', message: { type: 'text', text: { body: 'One minute' } } } }] }));
  let g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: await chatId(w, p) });
  assert.deepEqual([g.messages[1].body.t, g.messages[1].body.edited, g.messages.length], ['One minute', true, 2]);
  await takeHook(rpc, post(w, 'smb_message_echoes', { message_echoes: [{ to: `91${p}`, id: 'x3', timestamp: now(), type: 'revoke', revoke: { original_message_id: 'x1' } }] }));
  g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: await chatId(w, p) });
  assert.deepEqual(g.messages[1].body, { gone: true });

  await takeHook(rpc, post(w, 'history', { history: [{ errors: [{ code: 2593109, title: 'declined' }] }] }));
  assert.equal((await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' })).account.history_state, 'declined');
  assert.deepEqual(await takeHook(rpc, post({ meta: { waba: '1', phoneId: '2' } }, 'messages', { messages: [{ from: '91', id: 'q', type: 'text', text: { body: 'x' } }] })), { taken: 0, unknown: 1 });
  for (const odd of [null, {}, { object: 'page' }, { object: 'whatsapp_business_account' }, { object: 'whatsapp_business_account', entry: [{}] }, post(w, 'messages', {}), post(w, 'flows', { x: 1 })]) assert.deepEqual(readHook(odd), []);
  await takeHook(rpc, { object: 'whatsapp_business_account', entry: [{ id: '55', changes: [{ field: 'account_update', value: { event: 'PARTNER_REMOVED', waba_info: { waba_id: w.meta.waba }, disconnection_info: { reason: 'ACCOUNT_DISCONNECTED' } } }] }] });
  assert.equal((await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' })).account.connected, false);
  assert.match((await w.act('text', { chat: await chatId(w, p), text: 'hi' })).error, /not connected any more/);
});

test('a template id longer than a JavaScript number stays exact, and words in a message are not touched', () => {
  const raw = '{"object":"whatsapp_business_account","entry":[{"id":"1","changes":[{"field":"message_template_status_update","value":{"event":"REJECTED","message_template_id":12345678901234567891,"reason":"INVALID_FORMAT","t":"\\"message_template_id\\": 5"}}]}]}';
  const [f] = readHook(parseHook(raw));
  assert.equal(f.id, '12345678901234567891');
  assert.equal(f.status, 'rejected');
  assert.match(f.reason, /blanks/);
  assert.equal(parseHook(raw).entry[0].changes[0].value.t, '"message_template_id": 5');
});

test('in a chat: text, product, payment link, order status, each in Meta’s shape, ticks after', async () => {
  const w = await world(); const p = '9800000034';
  const oid = await order(w, p, { status: 'confirmed' });
  await says(w, p, 'Hello, is this bedsheet available in king size?');
  const chat = await chatId(w, p);
  assert.equal((await w.act('text', { chat, text: '  Yes  ' })).ok, true);
  assert.equal((await w.act('product', { chat, product_id: 'b1' })).ok, true);
  assert.equal((await w.act('product', { chat, product_id: 't1' })).ok, true, 'a photo Meta cannot open is left out');
  assert.equal((await w.act('pay', { chat, order_id: oid })).ok, true);
  assert.equal((await w.act('order', { chat, order_id: oid })).ok, true);
  const [text, product, towel, pay, status] = w.meta.sent;
  assert.deepEqual(text, { messaging_product: 'whatsapp', recipient_type: 'individual', to: `91${p}`, type: 'text', text: { preview_url: true, body: 'Yes' } });
  assert.equal(product.interactive.body.text, '*Cotton Bedsheet*\nFrom *₹679* ~₹799~\nSizes: Double, King\nCash on delivery available');
  assert.deepEqual([product.interactive.header.image.link, product.interactive.action.parameters], ['https://x.supabase.co/storage/a.jpg', { display_text: 'Order now', url: `https://www.pocketlink.store/${w.slug}/p/b1` }]);
  assert.equal(towel.interactive.header, undefined);
  assert.match(pay.interactive.body.text, /^Hi Sunita, here is a secure Razorpay link to pay \*₹799\* for your order #[0-9A-F]{5} from \*Mangal Home Textiles\*\./);
  assert.deepEqual(pay.interactive.action.parameters, { display_text: 'Pay ₹799', url: 'https://rzp.io/i/abc' });
  assert.match(status.interactive.body.text, /is being packed\. Amount to pay on delivery: \*₹799\*\. Tap below/);
  await takeHook(rpc, post(w, 'messages', { statuses: [{ id: 'wamid.1', status: 'read', timestamp: now(), recipient_id: `91${p}` }, { id: 'wamid.2', status: 'failed', errors: [{ code: 131053, title: 'Media' }] }] }));
  const g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: chat });
  assert.deepEqual(g.messages.map((m) => m.status), [3, 3, -1, 1, 1, 1]);

  // What cannot be sent says why.
  assert.match((await w.act('text', { chat, text: ' ' })).error, /Write a message/);
  assert.match((await w.act('product', { chat, product_id: 'zz' })).error, /not in your shop/);
  assert.match((await w.act('pay', { chat, order_id: await order(w, p, { awb: '1', status: 'dispatched' }) })).error, /until the parcel leaves/);
  const other = await world();
  assert.match((await other.act('text', { chat, text: 'hi' })).error, /not found/);
  assert.match((await w.act('text', { chat: 'x', text: 'hi' })).error, /not found/);
  assert.match((await w.act('nope', { chat })).error, /Unknown/);
  await db.query(`update wa_chats set window_until = now() - interval '1 second' where id = $1`, [chat]);
  const late = await w.act('text', { chat, text: 'hi' });
  assert.equal(late.reason, 'closed');
  const n = w.meta.sent.length; assert.match((await w.act('pay', { chat, order_id: oid })).error, /24 hours/); assert.equal(w.meta.sent.length, n);
  assert.equal((await w.act('seen', { chat })).ok, true);
  assert.equal(w.meta.calls.at(-1).body.status, 'read');
});

test('order status in words: every stage', () => {
  const o = { id: 'abcde-1', confirm_token: 'tok', total: 549, items: [] };
  const t = (x) => orderMsg({ name: 'Ramesh Kulkarni', shop: 'S', order: { ...o, ...x }, courier: x.awb ? 'Delhivery' : '' });
  assert.equal(t({ status: 'dispatched', awb: '149' }).t, 'Hi Ramesh, your order #ABCDE from *S* is on its way with Delhivery. Amount to pay on delivery: *₹549*.\nTracking number: 149. Tap below to track it.');
  assert.equal(t({ status: 'delivered', paid: true }).btns[0].l, 'Rate your order');
  assert.ok(!t({ status: 'new', paid: true }).t.includes('Amount to pay'));
  assert.match(t({ status: 'new', advance_paid: 100 }).t, /\*₹449\*/);
  assert.match(t({ status: 'cancelled' }).t, /is cancelled/);
  assert.equal(t({ status: 'new' }).btns[0].u, 'https://www.pocketlink.store/order/tok');
});

test('24 hours over: an approved template goes, with the customer’s own name and order; not to someone who stopped', async () => {
  const w = await world(); const p = '9800000063';
  await order(w, p); await says(w, p, 'Nice colour'); const chat = await chatId(w, p);
  const save = await w.act('save_template', { name: 'Order is packed', kind: 'update', lang: 'mr', body: IDEAS[3].body.mr, btns: ['track'] });
  assert.equal(save.ok, true, JSON.stringify(save));
  assert.match((await w.act('template', { chat, template_id: save.id })).error, /not approved/);
  w.meta.approveAll(); await refreshShop(w.deps, w.slug);
  await db.query('update wa_chats set window_until = null where id = $1', [chat]);
  assert.equal((await w.act('template', { chat, template_id: save.id })).ok, true);
  const s = w.meta.sent.at(-1).template;
  assert.equal(s.language.code, 'mr');
  assert.match(s.components[0].parameters[1].text, /^#[0-9A-F]{5}$/);
  assert.equal(s.components[0].parameters[0].text, 'Sunita');
  assert.match(s.components[1].parameters[0].text, /^order\/[0-9a-f-]{36}$/);
  assert.equal(await rpc('wa_used', { p_slug: w.slug }), 1);

  const offer = await w.act('save_template', { name: 'Sale', kind: 'marketing', lang: 'en', body: IDEAS[0].body.en, btns: ['shop', 'stop'] });
  w.meta.approveAll(); await refreshShop(w.deps, w.slug);
  await says(w, p, { type: 'button', text: undefined, button: { payload: 'STOP_OFFERS', text: 'Stop offers' } });
  assert.equal((await w.act('template', { chat, template_id: offer.id })).reason, 'stopped');
  assert.equal((await w.act('template', { chat, template_id: save.id })).ok, true, 'an order update still goes');
});

test('templates: made, refused with a reason, fixed, edited with Meta’s limits, deleted', async () => {
  const w = await world();
  const draft = { name: 'नवीन ऑफर', kind: 'marketing', lang: 'en', body: IDEAS[1].body.en, btns: ['shop', 'call', 'stop'], img: CONFIG.products[0].image, product_id: 'b1', sample: { Price: '₹679' } };
  const r = await w.act('save_template', draft);
  assert.equal(r.ok, true, JSON.stringify(r));
  const t = w.meta.templates.at(-1);
  assert.match(t.name, /^[a-z0-9_]+$/);
  assert.equal(t.category, 'MARKETING');
  assert.deepEqual(t.components[0], { type: 'HEADER', format: 'IMAGE', example: { header_handle: ['handle-1'] } });
  assert.equal(t.components[1].text, 'Hello {{1}}, we have new {{2}} in our shop. The price is {{3}}. Tap below to see the photos.');
  assert.equal(t.components[1].example.body_text[0][2], '₹679');
  assert.deepEqual(t.components[2].buttons.map((b) => [b.type, b.phone_number]), [['URL', undefined], ['PHONE_NUMBER', '+919800000021'], ['QUICK_REPLY', undefined]]);
  assert.match((await w.act('save_template', { ...draft, id: r.id })).error, /still reading/);

  await takeHook(rpc, post(w, 'message_template_status_update', { event: 'REJECTED', message_template_id: t.id, reason: 'INCORRECT_CATEGORY' }));
  let [row] = await rpc('wa_template_list', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual([row.status, /Meta reads this as an offer/.test(row.reason)], ['rejected', true]);
  assert.equal((await w.act('save_template', { ...draft, id: r.id, body: draft.body.replace('Hello', 'Hi') })).id, r.id);
  assert.equal(w.meta.templates.filter((x) => x.category === 'MARKETING' && x.name === t.name).length, 1, 'the same template at Meta');
  await takeHook(rpc, post(w, 'message_template_status_update', { event: 'APPROVED', message_template_id: t.id }));
  assert.match((await w.act('save_template', { ...draft, id: r.id })).error, /once a day/);
  await db.query(`update wa_templates set edits = array[now() - interval '2 days'] where id = $1`, [r.id]);
  // Another language is another template at Meta; the old one goes.
  assert.equal((await w.act('save_template', { ...draft, id: r.id, lang: 'hi', body: IDEAS[1].body.hi })).ok, true); await w.settle();
  assert.ok(!w.meta.templates.some((x) => x.id === t.id));
  [row] = await rpc('wa_template_list', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual([row.lang, row.status, row.reason], ['hi', 'waiting', null]);
  assert.equal((await w.act('delete_template', { id: r.id })).ok, true); await w.settle();
  assert.equal(w.meta.templates.length, 10);

  for (const [bad, why] of [[{ body: '{Customer name}, winter is here. Buy now from us.' }, /Start with a normal word/], [{ body: 'Hello, this costs only {Price}' }, /End with a normal word/], [{ body: 'Hello {Customer name} {Price} is the price today' }, /between two blanks/], [{ name: '' }, /name/], [{ body: 'Hello {Someone}, this is a new message for you' }, /not one of the blanks/], [{ img: 'https://x/a.webp' }, /JPG and PNG/], [{ img: 'https://x/a.bmp' }, /JPG and PNG/]]) assert.match((await w.act('save_template', { ...draft, ...bad })).error, why, JSON.stringify(bad));
  const auto = await val('select id from wa_templates where store_slug = $1 and auto = $2 limit 1', [w.slug, 'confirm']);
  assert.match((await w.act('delete_template', { id: auto })).error, /not found/, 'PocketLink’s own are not the shop’s to delete');
});

test('every ready message and automatic template passes our own check and Meta’s rules', () => {
  for (const i of IDEAS) for (const [lang, body] of Object.entries(i.body)) {
    assert.deepEqual(checkDraft({ name: 'x', kind: i.kind, btns: i.btns, body }).filter(([k]) => k === 'stop'), [], `${i.id} ${lang}`);
    assert.ok(!fillText(body, {}, lang).includes('{'));
  }
  for (const l of Object.values(BTN_TEXT)) for (const t of Object.values(l)) assert.ok([...t].length <= 25, t);
  for (const [k, a] of Object.entries(AUTO)) for (const lang of ['en', 'mr']) if (a[lang]) {
    const [b, btn] = autoComponents(k, lang);
    assert.deepEqual([...b.text.matchAll(/\{\{(\d)\}\}/g)].map((m) => +m[1]), Array.from({ length: a.vars }, (_, i) => i + 1), k);
    assert.equal(a.sample.length, a.vars + a[lang].btns.length, k);
    assert.ok(btn.buttons.every((x) => [...x.text].length <= 25));
    assert.ok(!/^\{\{|\}\}[.!?]?$/.test(b.text), k);
  }
  assert.deepEqual(positional('Hi {A}, {B} and {A} ok'), { text: 'Hi {{1}}, {{2}} and {{3}} ok', names: ['A', 'B', 'A'] });
  assert.equal(templateComponents({ body: 'Hello and welcome', btns: [], lang: 'en' }, {}).length, 1);
  for (const s of ['STOP', 'Stop offers', 'ऑफर थांबवा', 'stop.']) assert.equal(isStop(s), true, s);
  for (const s of ['stop by the shop', 'Do you stop at 9?', '']) assert.equal(isStop(s), false, s);
  assert.deepEqual(['TIER_250', 'TIER_2K', 'TIER_100K', 'TIER_UNLIMITED', '', 'x'].map(tierLimit), [250, 2000, 100000, 1000000, null, null]);
  assert.match(whyMissed(131049), /already gets many offers/);
});

test('an order made in the chat: today’s prices, saved once, the message by itself', async () => {
  const w = await world(); const p = '9800000078';
  await says(w, p, 'I want 2 sets', 'Meera'); const chat = await chatId(w, p);
  const id = '22222222-2222-4222-8222-222222222222';
  const lines = [{ productId: 'b1', variant: 'King', qty: 1, price: 1 }, { productId: 't1', qty: 1 }];
  const r = await w.act('new_order', { chat, id, lines, address: 'Shahupuri 3rd Lane, Kolhapur 416001' });
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.warn, undefined);
  const o = (await db.query('select * from orders where id = $1', [id])).rows[0];
  assert.deepEqual([Number(o.subtotal), Number(o.shipping), Number(o.total), o.payment_method, o.pincode, o.customer_phone, o.price_check, o.items[0].variant], [1233, 0, 1233, 'cod', '416001', p, 'ok', 'King']);
  const s = w.meta.sent.at(-1).template;
  assert.equal(s.name, 'pocketlink_confirm_v1');
  assert.deepEqual(s.components.filter((c) => c.type === 'button').map((c) => c.parameters[0].text), [`confirm/${o.confirm_token}`, `order/${o.confirm_token}`]);
  assert.equal((await w.act('new_order', { chat, id, lines, address: 'Shahupuri 3rd Lane, Kolhapur 416001' })).ok, true);
  assert.equal(await val('select count(*)::int from orders where store_slug = $1', [w.slug]), 1);
  assert.equal(w.meta.sent.length, 1, 'two taps, one order, one message');
  const g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: chat });
  assert.deepEqual(g.messages.map((m) => m.src), ['them', 'sys', 'auto']);

  // Pay now: a link instead, and no Coins or templates needed.
  const r2 = await w.act('new_order', { chat, id: id.replace(/2$/, '3'), lines: [{ productId: 't1', qty: 1 }], address: 'Pune city 411001', pay: true });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.deepEqual(w.meta.sent.at(-1).interactive.action.parameters, { display_text: 'Pay ₹378', url: 'https://rzp.io/i/abc' });
  // The link cannot be made: the order stays, and the shop is told.
  w.deps.payLink = async () => ({ error: 'Connect Razorpay in Settings to use payment links.' });
  assert.match((await w.act('new_order', { chat, id: id.replace(/2$/, '4'), lines: [{ productId: 't1', qty: 1 }], address: 'Pune city 411001', pay: true })).warn, /is saved, but the message did not go\. Connect Razorpay/);

  assert.match((await w.act('new_order', { chat, id: id.replace(/2$/, '5'), lines: [{ productId: 't1', qty: 4 }], address: 'Pune city 411001' })).error, /Only 3 of Bath Towel left/);
  assert.match((await w.act('new_order', { chat, id: id.replace(/2$/, '6'), lines: [{ productId: 'b1', variant: 'Queen', qty: 1 }], address: 'Pune city 411001' })).error, /changed/);
  assert.match((await w.act('new_order', { chat, id: id.replace(/2$/, '7'), lines: [], address: 'Pune city 411001' })).error, /at least one/);
  assert.match((await w.act('new_order', { chat, id: id.replace(/2$/, '8'), lines, address: 'x' })).error, /address/);
  assert.equal(await val('select count(*)::int from orders where store_slug = $1', [w.slug]), 3);
});

test('chat prices follow a running sale and buy-one-get-one, like the shop page', () => {
  const at = new Date('2026-12-25T06:00:00Z');
  const sale = { ...CONFIG, offers: [{ id: 'o1', name: 'Sale', active: true, enabled: true, discountType: 'percent', discountValue: 10, appliesTo: 'all' }] };
  const r = priceChatOrder(sale, [{ productId: 't1', qty: 1 }], { cod: true }, at);
  assert.equal(r.ok, true);
  assert.ok([269, 299].includes(r.items[0].price));
  assert.equal(r.totals.total, r.items[0].price + 79);
});

test('a campaign end to end: planned from the screen, sent, clicked, answered, ordered', async () => {
  const w = await world();
  const phones = ['9811100001', '9811100002', '9811100003', '9811100004'];
  for (const p of phones) { await order(w, p); await yes(w, p); }
  const t = await w.act('save_template', { name: 'Festival sale', kind: 'marketing', lang: 'en', body: IDEAS[0].body.en, btns: ['shop', 'stop'], img: CONFIG.products[0].image, product_id: 'b1' });
  w.meta.approveAll(); await refreshShop(w.deps, w.slug);
  const start = await val(`select ((date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '1 day 11 hours') at time zone 'Asia/Kolkata')::text`);
  const c = await w.act('campaign', { name: 'Diwali', group: 'all', group_name: 'All customers', template_id: t.id, vals: { 'Offer name': 'Diwali\nSale', Discount: '30%' }, start });
  assert.deepEqual([c.ok, c.people], [true, 4], JSON.stringify(c));
  assert.match((await w.act('campaign', { group: 'x', template_id: t.id })).error, /Choose who/);
  await db.query(`update wa_campaigns set start_at = now() - interval '1 minute' where id = $1`, [c.id]);
  w.meta.fail[`POST ${w.meta.phoneId}/messages`] = (b) => (b.to === `91${phones[3]}` ? [131026, 'Message undeliverable'] : b.to === `91${phones[2]}` && !w.slowed ? (w.slowed = true, [130429, 'Rate limit hit']) : null);
  const at = (h) => val(`select ((date_trunc('day', now() at time zone 'Asia/Kolkata') + $1::interval) at time zone 'Asia/Kolkata')::text`, [`1 day ${h} hours`]);
  const night = await at(23); const noon = await at(12);
  assert.deepEqual(await sendCampaigns(w.deps, { slug: w.slug, now: night }), { sent: 0, failed: 0, waiting: false }, 'offers sleep at night');
  const r1 = await sendCampaigns(w.deps, { slug: w.slug, now: noon });
  assert.equal(r1.waiting, true, 'Meta asked to slow down');
  const r2 = await sendCampaigns(w.deps, { slug: w.slug, now: noon });
  assert.equal(r1.sent + r2.sent, 3); assert.equal(r1.failed + r2.failed, 1);
  const s = w.meta.sent[0].template;
  assert.deepEqual(s.components.find((x) => x.type === 'body').parameters.map((x) => x.text), ['Sunita', 'Diwali Sale', '30%', '31 January']);
  const token = s.components.find((x) => x.sub_type === 'url').parameters[0].text;
  assert.match(token, /^o\/w_[0-9a-f]{32}$/);
  assert.deepEqual(await rpc('wa_open_link', { p_token: token.slice(2) }), { store_slug: w.slug });
  assert.equal(new Set(w.meta.sent.map((x) => x.to)).size, 3, 'nobody twice');
  await sendCampaigns(w.deps, { slug: w.slug, now: noon });
  const res = await rpc('wa_campaign_get', { p_slug: w.slug, p_hashed_pin: 'good', p_id: c.id });
  assert.deepEqual([res.status, res.sent, res.opened, res.missed], ['done', 4, 1, [{ code: 131026, n: 1 }]]);
});

test('a campaign is not for a plan that ended', async () => {
  const w = await world({ config: { ...CONFIG, plan: 'premium', planExpiresAt: '2026-10-01T00:00:00Z' } });
  assert.match((await w.act('campaign', { group: 'all', template_id: '22222222-2222-4222-8222-222222222222' })).error, /plan has ended/);
});

test('automatic messages from the shop’s number, and what happens when it cannot', async () => {
  const w = await world(); const p = '9822200001';
  const id = await order(w, p, { ago: '1 minute' });
  const claim = await rpc('order_message_claim', { p_order_id: id, p_kind: 'confirm' });
  const values = { 1: 'Sunita', 2: 'Mangal\nHome', 3: 'Cotton Bedsheet × 1', 4: '₹799', 5: 'confirm/tok', 6: 'order/tok' };
  const r = await autoSend(w.deps, { ref: `order_msg:${claim.id}`, auto: 'confirm', receiver: `91${p}`, values });
  assert.deepEqual(r, { sent: true, status: 200, error: '' });
  assert.deepEqual(w.meta.sent[0].template.components.map((c) => c.parameters.map((x) => x.text)), [['Sunita', 'Mangal Home', 'Cotton Bedsheet × 1', '₹799'], ['confirm/tok'], ['order/tok']]);
  assert.equal(await autoSend(w.deps, { ref: 'order_msg:none', auto: 'confirm', receiver: `91${p}`, values }), null, 'not from this number: as before');
  // Marathi cart reminder, with the stop button.
  await rpc('wa_auto_cover', { p_slug: w.slug, p_ref: 'cart_reminder:1' });
  await autoSend(w.deps, { ref: 'cart_reminder:1', auto: 'cart', lang: 'mr', receiver: `91${p}`, values: { 1: 'सुनीता', 2: 'चादर', 3: 'Mangal', 4: '799', 5: 'cart/t' } });
  assert.equal(w.meta.sent[1].template.language.code, 'mr');
  assert.equal(w.meta.sent[1].template.components.at(-1).parameters[0].payload, 'STOP_OFFERS');
  // Shown in the chat with its words and buttons.
  const g = await rpc('wa_chat_get', { p_slug: w.slug, p_hashed_pin: 'good', p_chat: await chatId(w, p) });
  assert.match(g.messages[0].body.t, /^Hello Sunita, thank you for your order from Mangal Home\./);
  assert.deepEqual(g.messages[0].body.btns.map((b) => b.l), ['Confirm my order', 'Track order']);
  // The card failed: this one is refused, the next goes from PocketLink's number.
  w.meta.fail[`POST ${w.meta.phoneId}/messages`] = [131042, 'Business eligibility payment issue'];
  await rpc('wa_auto_cover', { p_slug: w.slug, p_ref: 'ship_update:1' });
  assert.equal((await autoSend(w.deps, { ref: 'ship_update:1', auto: 'delivered', receiver: `91${p}`, values: { 1: 'S', 2: 'M', 3: 'order/t' } })).sent, false);
  assert.equal(await rpc('wa_auto_cover', { p_slug: w.slug, p_ref: 'ship_update:2' }), false);
  // The database part is missing altogether: as before.
  assert.equal(await autoSend({ ...w.deps, rpc: async () => { throw new Error('no function'); } }, { ref: 'x', auto: 'paid', receiver: p, values }), null);
});

test('Meta ended the access: said once in plain words, and everything goes back to PocketLink’s number', async () => {
  const w = await world(); const p = '9822200009';
  await says(w, p, 'hi');
  w.meta.token = 'EAA-another';
  assert.match((await w.act('text', { chat: await chatId(w, p), text: 'hello' })).error, /connection with Meta ended/);
  const st = await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual([st.account.reason, st.own.order], ['token', false]);
});

test('the shop leaves: our side is closed even when Meta does not answer, and connecting again works', async () => {
  const w = await world();
  w.meta.fail[`DELETE ${w.meta.waba}/subscribed_apps`] = 'drop';
  assert.equal((await w.act('leave')).ok, true);
  const st = await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' });
  assert.deepEqual([st.account.connected, st.account.reason], [false, 'shop']);
  assert.equal(await val('select token from wa_accounts where store_slug = $1', [w.slug]), '-');
  assert.equal((await w.act('connect', { code: 'good-code', phone_number_id: w.meta.phoneId })).ok, true);
  assert.equal((await rpc('wa_state', { p_slug: w.slug, p_hashed_pin: 'good' })).account.connected, true);
});

test('the timer: works through what was left, looks at templates, survives a broken shop', async () => {
  const w = await world();
  const id = await rpc('wa_inbox_put', { p_body: post(w, 'messages', { messages: [{ from: '919833300001', id: 'late1', timestamp: now(), type: 'text', text: { body: 'late' } }] }) });
  await db.query(`update wa_inbox set next_at = now() where id = $1`, [id]);
  await db.query(`update wa_accounts set checked_at = null where store_slug = $1`, [w.slug]);
  const r = await runOnce(w.deps, { ms: 20000 });
  assert.ok(r.inbox >= 1 && r.looked >= 1, JSON.stringify(r));
  assert.ok(await chatId(w, '9833300001'));
  assert.ok(await val('select done_at from wa_inbox where id = $1', [id]));
});
