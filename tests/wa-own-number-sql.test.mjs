// A shop's own WhatsApp number: the database (supabase/wa-own-number-*.sql), in
// a real Postgres on top of the live versions of the functions it changes.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { waDb, patchedMd5, rpcOver, read, PATCHED } from './helpers/waDb.mjs';

const FORWARD = read('supabase/wa-own-number-forward.sql');
const PIN = 'good';
const NOON = `(date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '12 hours') at time zone 'Asia/Kolkata'`;
let db; let rpc;
const val = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0] ?? {})[0];
const rows = async (sql, params = []) => (await db.query(sql, params)).rows;
let n = 0;

/** A shop with a connected number, the auto templates approved, and one approved offer. */
async function shop({ card = 'added', limit = 250, autos = true, config = {} } = {}) {
  n += 1;
  const slug = `shop${n}`;
  await db.query('insert into stores (slug, pin, config) values ($1, $2, $3)', [slug, PIN, JSON.stringify({ businessName: `Shop ${n}`, products: [{ id: 'p1', name: 'Rose', category: 'agar' }, { id: 'p2', name: 'Dhoop', category: 'dhoop' }], ...config })]);
  const r = await rpc('wa_connect', { p_slug: slug, p_a: { waba_id: `10000${n}`, phone_number_id: `20000${n}`, display_phone: '+91 98200 00000', verified_name: `Shop ${n}`, token: 'sealed' } });
  assert.equal(r.ok, true);
  await db.query('update wa_accounts set card = $2, day_limit = $3 where store_slug = $1', [slug, card, limit]);
  if (autos) {
    for (const auto of ['confirm', 'paid', 'shipped', 'ofd', 'failed', 'delivered', 'cart', 'review']) {
      await rpc('wa_template_put', { p_slug: slug, p_t: { auto, lang: 'en', kind: 'update', name: auto, meta_name: `pl_${auto}`, meta_id: `m_${slug}_${auto}`, body: 'x', status: 'approved', btns: [] } });
    }
  }
  const tpl = await rpc('wa_template_put', { p_slug: slug, p_t: { lang: 'en', kind: 'marketing', name: 'Festival sale', meta_name: 'festival', meta_id: `m_${slug}_f`, body: 'Hi {Customer name}', btns: ['open', 'stop'], status: 'approved' } });
  return { slug, tpl };
}
const order = (slug, phone, o = {}) => val(`insert into orders (store_slug, customer_name, customer_phone, total, status, items, created_at)
  values ($1, $2, $3, $4, $5, $6, now() - $7::interval) returning id`, [slug, o.name ?? 'Asha Patil', phone, o.total ?? 500, o.status ?? 'new', JSON.stringify(o.items ?? [{ productId: 'p1', name: 'Rose', qty: 1 }]), o.ago ?? '1 day']);
const consent = (slug, phone, granted = true, source = 'checkout') => db.query(`insert into whatsapp_consents (store_slug, phone, granted, source, wording) values ($1, $2, $3, $4, 'w')`, [slug, phone, granted, source]);
const phoneOf = (i) => `98${String(10000000 + i)}`;
const campaign = (s, group = 'all', start = null, extra = {}) => rpc('wa_campaign_make', { p_slug: s.slug, p_name: 'Sale', p_group: group, p_group_name: 'All customers', p_template: s.tpl, p_vals: {}, p_start: start, ...extra });
/** Making one is only allowed from 9 to 9, so the tests write "now" ones directly. */
async function campaignNow(s, group = 'all') {
  const at = await val(`select case when now() < ${NOON} then ${NOON} else ${NOON} + interval '1 day' end`);
  const c = await campaign(s, group, at);
  if (c.ok) await db.query('update wa_campaigns set start_at = least(now(), ' + NOON + ') - interval \'1 hour\', status = \'sending\', created_at = now() - interval \'2 hours\' where id = $1', [c.id]);
  return c;
}
const take = (s, limit = 40, at = NOON) => val(`select wa_campaign_take($1, $2, ${at})`, [limit, s.slug]);
const incoming = (slug, phone, id, text = 'Hello', extra = {}) => rpc('wa_take_messages', { p_slug: slug, p_items: [{ key: `91${phone}`, name: 'Asha', id, src: 'them', kind: 'text', body: { t: text }, text, at: Math.floor(Date.now() / 1000), ...extra }] });
const chatOf = (slug, phone) => val('select id from wa_chats where store_slug = $1 and phone = $2', [slug, phone]);

before(async () => { db = await waDb(); rpc = rpcOver(db); });

test('runs twice without a change, and the undo puts the five functions back exactly', async () => {
  const d = await waDb({ forward: false });
  const was = await patchedMd5(d);
  assert.deepEqual(Object.keys(was).sort(), [...PATCHED].sort());
  await d.exec(FORWARD);
  const once = await patchedMd5(d);
  for (const f of PATCHED) assert.notEqual(once[f], was[f], f);
  await d.exec(FORWARD);
  assert.deepEqual(await patchedMd5(d), once);
  await d.exec(read('supabase/wa-own-number-ROLLBACK.sql'));
  assert.deepEqual(await patchedMd5(d), was);
  assert.equal((await d.query(`select has_function_privilege('anon', 'public.wa_state(text,text)', 'execute') as x`)).rows[0].x, false);
});

test('a live function that is not the reviewed one stops everything', async () => {
  const d = await waDb({ forward: false });
  await d.exec(`create or replace function public.ship_updates_due(p_limit integer default 200, p_now timestamptz default now())
    returns table (order_id uuid, event text) language sql stable as $$ select null::uuid, null::text $$`);
  await assert.rejects(d.exec(FORWARD), /ship_updates_due is not the reviewed version/);
  await d.exec('rollback');
  assert.equal((await d.query(`select to_regclass('public.wa_accounts') as x`)).rows[0].x, null);
});

test('the check file says PASS on every line', async () => {
  const out = await rows(read('supabase/wa-own-number-verify.sql'));
  assert.deepEqual(out.filter((r) => r.result !== 'PASS'), []);
  assert.equal(out.length, 8);
});

test('private: the browser cannot read a table or call a server function; a wrong PIN gets nothing', async () => {
  const s = await shop();
  await db.exec('set role anon');
  try {
    for (const t of ['wa_accounts', 'wa_messages', 'wa_chats', 'wa_inbox', 'wa_config']) await assert.rejects(db.query(`select * from ${t}`), /permission denied/, t);
    await assert.rejects(db.query(`select wa_account_of('${s.slug}')`), /permission denied/);
    await assert.rejects(db.query(`select wa_people('${s.slug}')`), /permission denied/);
    assert.equal(await rpc('wa_state', { p_slug: s.slug, p_hashed_pin: 'bad' }), null);
    const st = await rpc('wa_state', { p_slug: s.slug, p_hashed_pin: PIN });
    assert.equal(st.account.connected, true);
    assert.ok(!JSON.stringify(st).includes('sealed'), 'the token never leaves');
  } finally { await db.exec('reset role'); }
});

test('hidden until the shop is opened and Meta ids are set', async () => {
  await db.query(`insert into stores (slug, pin) values ('later', $1)`, [PIN]);
  const st = () => rpc('wa_state', { p_slug: 'later', p_hashed_pin: PIN });
  assert.equal((await st()).available, false);
  await db.query(`update wa_config set open_to = '{later}'`);
  assert.equal((await st()).available, false, 'no app id yet');
  await db.query(`update wa_config set app_id = '1', config_id = '2'`);
  assert.equal((await st()).available, true);
  await db.query(`update wa_config set open_to = '{}'`);
  assert.equal((await st()).available, false);
});

test('one number, one shop; the same shop may connect again', async () => {
  const s = await shop();
  await db.query(`insert into stores (slug, pin) values ('thief', $1)`, [PIN]);
  const a = { waba_id: '999991', phone_number_id: (await rpc('wa_account_of', { p_slug: s.slug })).phone_number_id, token: 't' };
  assert.deepEqual(await rpc('wa_connect', { p_slug: 'thief', p_a: a }), { ok: false, reason: 'number_taken' });
  assert.equal((await rpc('wa_connect', { p_slug: s.slug, p_a: a })).ok, true);
  assert.equal(await val('select card from wa_accounts where store_slug = $1', [s.slug]), 'unknown', 'another WhatsApp account: the card is asked again');
  await rpc('wa_disconnect', { p_slug: s.slug, p_reason: 'PRIMARY_INACTIVITY' });
  assert.equal((await rpc('wa_connect', { p_slug: 'thief', p_a: a })).ok, true, 'free again after it was disconnected');
});

test('a customer writes: chat, unread, 24 hours open; Meta repeating itself changes nothing', async () => {
  const s = await shop();
  await order(s.slug, phoneOf(1), { name: 'Asha Patil' });
  await incoming(s.slug, phoneOf(1), 'wamid.A');
  await incoming(s.slug, phoneOf(1), 'wamid.A');
  await incoming(s.slug, phoneOf(1), 'wamid.B', 'Rose available?');
  const list = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].name, list[0].unread, list[0].text, list[0].phone], ['Asha Patil', 2, 'Rose available?', `91${phoneOf(1)}`]);
  assert.ok(new Date(list[0].open_until) > Date.now() + 23 * 3600e3);
  const st = await rpc('wa_state', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual([st.unread, st.chats, st.talked], [1, 1, 1]);
  assert.equal(await rpc('wa_mark_read', { p_slug: s.slug, p_hashed_pin: PIN, p_chat: list[0].id }), true);
  const got = await rpc('wa_chat_get', { p_slug: s.slug, p_hashed_pin: PIN, p_chat: list[0].id });
  assert.deepEqual([got.unread, got.messages.length, got.orders.length, got.offers], [0, 2, 1, null]);
  // Another shop cannot open it.
  const other = await shop();
  assert.deepEqual(await rpc('wa_chat_get', { p_slug: other.slug, p_hashed_pin: PIN, p_chat: list[0].id }), { missing: true });
});

test('typed on the phone: shows as sent from the phone, no unread, and the old chats come in quietly', async () => {
  const s = await shop();
  await incoming(s.slug, phoneOf(2), 'w1');
  await rpc('wa_take_messages', { p_slug: s.slug, p_items: [{ key: `91${phoneOf(2)}`, id: 'w2', src: 'phone', kind: 'text', body: { t: 'Yes' }, text: 'Yes', at: Math.floor(Date.now() / 1000) + 1 }] });
  let [c] = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual([c.unread, c.src, c.text], [0, 'phone', 'Yes'], 'answered on the phone = read');
  assert.ok(await val('select phone_seen_at from wa_accounts where store_slug = $1', [s.slug]));
  await rpc('wa_take_messages', { p_slug: s.slug, p_items: [
    { key: `91${phoneOf(3)}`, id: 'h1', src: 'them', kind: 'text', body: { t: 'old' }, text: 'old', at: Math.floor(Date.now() / 1000) - 40 * 86400, old: true },
    { key: `91${phoneOf(2)}`, id: 'h2', src: 'them', kind: 'text', body: { t: 'older' }, text: 'older', at: Math.floor(Date.now() / 1000) - 50 * 86400, old: true }] });
  const list = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual(list.map((x) => [x.text, x.unread]), [['Yes', 0], ['old', 0]], 'an old message never moves a chat up or marks it unread');
  assert.equal(list[1].open_until, null);
});

test('free text only while the 24 hours run; a template any time', async () => {
  const s = await shop();
  await incoming(s.slug, phoneOf(4), 'x1');
  const chat = await chatOf(s.slug, phoneOf(4));
  const open = (src, kind) => rpc('wa_send_open', { p_slug: s.slug, p_chat: chat, p_src: src, p_kind: kind, p_body: { t: 'hi' }, p_text: 'hi' });
  assert.equal((await open('shop', 'text')).ok, true);
  assert.equal(await val('select count(*)::int from wa_messages where chat_id = $1 and outside', [chat]), 0);
  await db.query(`update wa_chats set window_until = now() - interval '1 minute' where id = $1`, [chat]);
  assert.deepEqual(await open('shop', 'text'), { ok: false, reason: 'closed' });
  assert.equal((await open('tpl', 'template')).ok, true);
  assert.equal(await rpc('wa_used', { p_slug: s.slug }), 1, 'this one started a chat');
  await db.query('update wa_accounts set day_limit = 1 where store_slug = $1', [s.slug]);
  assert.deepEqual(await open('tpl', 'template'), { ok: false, reason: 'day_limit' });
});

test('ticks: never backwards, a report that overtakes the answer is kept, and failures say why', async () => {
  const s = await shop();
  await incoming(s.slug, phoneOf(5), 'y1');
  const chat = await chatOf(s.slug, phoneOf(5));
  const o = await rpc('wa_send_open', { p_slug: s.slug, p_chat: chat, p_src: 'shop', p_kind: 'text', p_body: { t: 'hi' }, p_text: 'hi' });
  await rpc('wa_take_statuses', { p_slug: s.slug, p_items: [{ id: 'out1', status: 2 }] });      // before we know its id
  await rpc('wa_send_close', { p_slug: s.slug, p_id: o.id, p_wamid: 'out1' });
  const status = () => val('select status from wa_messages where id = $1', [o.id]);
  assert.equal(await status(), 2);
  await rpc('wa_take_statuses', { p_slug: s.slug, p_items: [{ id: 'out1', status: 3 }, { id: 'out1', status: 1 }] });
  assert.equal(await status(), 3);
  await rpc('wa_take_statuses', { p_slug: s.slug, p_items: [{ id: 'out1', status: -1, code: 131000 }] });
  assert.equal(await status(), 3, 'read, so it did arrive');
  assert.equal((await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN }))[0].status, 3);
  assert.equal(await val('select count(*)::int from wa_late'), 0);

  const p = await rpc('wa_send_open', { p_slug: s.slug, p_chat: chat, p_src: 'tpl', p_kind: 'template', p_body: {}, p_text: 'x' });
  await rpc('wa_send_close', { p_slug: s.slug, p_id: p.id, p_wamid: null, p_code: 131042, p_error: 'payment' });
  assert.equal(await val('select card from wa_accounts where store_slug = $1', [s.slug]), 'missing');
  assert.equal(await rpc('wa_own_ready', { p_slug: s.slug, p_group: 'order' }), false, 'automatic messages go back to PocketLink');
});

test('groups: counts, and only a yes at checkout counts', async () => {
  const s = await shop();
  const P = (i) => phoneOf(100 + i);
  await order(s.slug, P(1)); await consent(s.slug, P(1));                                                     // new, yes
  await order(s.slug, P(2)); await order(s.slug, P(2), { ago: '40 days' }); await consent(s.slug, P(2));      // repeat, yes
  await order(s.slug, P(3), { ago: '45 days', items: [{ productId: 'p2', name: 'Dhoop' }] }); await consent(s.slug, P(3)); // quiet
  await order(s.slug, P(4), { total: 3500 });                                                                 // big, never asked
  await order(s.slug, P(5)); await consent(s.slug, P(5)); await consent(s.slug, P(5), false, 'customer_stop'); // stopped
  await order(s.slug, P(6)); await consent(s.slug, P(6), false, 'checkout');                                  // left the box empty
  await order(s.slug, P(7), { status: 'abandoned', ago: '2 hours' }); await consent(s.slug, P(7));            // cart
  await order(s.slug, P(8), { status: 'cancelled' }); await consent(s.slug, P(8));                            // cancelled only: not a customer
  const g = Object.fromEntries((await rpc('wa_groups', { p_slug: s.slug, p_hashed_pin: PIN })).map((x) => [x.key, x]));
  assert.deepEqual([g.all.total, g.all.no, g.all.stop, g.all.off], [6, 2, 1, 0]);
  assert.deepEqual([g.repeat.total, g.quiet.total, g.big.total, g.big.no, g.cart.total], [1, 1, 1, 1, 1]);
  assert.deepEqual([g['cat:agar'].total, g['cat:dhoop'].total], [5, 1]);
  assert.equal(await rpc('wa_groups', { p_slug: s.slug, p_hashed_pin: 'bad' }), null);
  const c = await campaignNow(s, 'all');
  assert.equal(c.people, 3);
  assert.deepEqual((await campaignNow(s, 'big')).reason, 'nobody');
});

test('a campaign: hours, daily limit, last-minute stops, results, orders', async () => {
  const s = await shop({ limit: 3 });
  for (let i = 1; i <= 5; i += 1) { await order(s.slug, phoneOf(200 + i), { name: `Cust ${i} X`, ago: `${i} days` }); await consent(s.slug, phoneOf(200 + i)); }
  const c = await campaignNow(s);
  assert.equal(c.people, 5);
  assert.deepEqual(await take(s, 40, `${NOON} + interval '9 hours'`), [], '9 pm: closed');
  assert.deepEqual(await take(s, 40, `${NOON} - interval '3 hours 1 minute'`), [], '8:59 am: closed');
  await consent(s.slug, phoneOf(202), false, 'customer_stop');                 // stopped after the campaign was made
  const first = await take(s);
  assert.deepEqual(first.map((x) => x.to), [201, 203, 204].map((i) => `91${phoneOf(i)}`), 'three a day, the one who stopped is left out');
  assert.match(first[0].token, /^w_[0-9a-f]{32}$/);
  assert.deepEqual(await take(s), [], 'today is full');
  for (const [i, m] of first.entries()) await rpc('wa_send_close', { p_slug: s.slug, p_id: m.id, p_wamid: `c${i}` });
  await rpc('wa_take_statuses', { p_slug: s.slug, p_items: [{ id: 'c0', status: 3 }, { id: 'c1', status: 2 }, { id: 'c2', status: -1, code: 131026 }] });

  // The button: the first tap counts, a wrong link opens nothing, and an order within 3 days is the campaign's.
  assert.deepEqual(await rpc('wa_open_link', { p_token: first[0].token }), { store_slug: s.slug });
  assert.equal(await rpc('wa_open_link', { p_token: 'w_00000000000000000000000000000000' }), null);
  assert.equal(await rpc('wa_open_link', { p_token: "w_'; drop table orders" }), null);
  await db.query(`update wa_campaign_people set clicked_at = now() - interval '1 hour' where token = $1`, [first[0].token]);
  await order(s.slug, phoneOf(201), { total: 749, ago: '5 minutes' });
  let r = await rpc('wa_campaign_get', { p_slug: s.slug, p_hashed_pin: PIN, p_id: c.id });
  assert.deepEqual([r.sent, r.delivered, r.read, r.opened, r.orders, Number(r.sales), r.waiting, r.left], [3, 2, 1, 1, 1, 749, 1, 1]);
  assert.deepEqual(r.missed, [{ code: 131026, n: 1 }]);
  assert.equal(r.who[0].item, 'Rose');

  // The next day the rest go, then it is done. Someone not on WhatsApp is not asked again.
  await db.query(`update wa_messages set created_at = created_at - interval '25 hours' where store_slug = $1`, [s.slug]);
  const second = await take(s);
  assert.deepEqual(second.map((x) => x.to), [`91${phoneOf(205)}`]);
  await rpc('wa_send_close', { p_slug: s.slug, p_id: second[0].id, p_wamid: 'c9' });
  await take(s);
  r = await rpc('wa_campaign_get', { p_slug: s.slug, p_hashed_pin: PIN, p_id: c.id });
  assert.deepEqual([r.status, r.sent, r.waiting], ['done', 4, 0]);
  const g = (await rpc('wa_groups', { p_slug: s.slug, p_hashed_pin: PIN })).find((x) => x.key === 'all');
  assert.deepEqual([g.total, g.stop, g.off], [5, 1, 1]);

  // Only campaign messages so far: no empty-looking chats in the list, but a search finds them.
  assert.deepEqual(await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN }), []);
  assert.equal((await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN, p_q: 'cust 3' })).length, 1);
  await incoming(s.slug, phoneOf(203), 'ans', 'Is it available?', { re: 'c1' });
  const [chat] = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN, p_filter: 'offer' });
  assert.equal(chat.campaign, 'Sale');

  // To those who opened and did not buy.
  await db.query(`update wa_campaign_people set clicked_at = now() where token = $1`, [first[1].token]);
  assert.equal((await campaignNow(s, `opened:${c.id}`)).people, 1);
});

test('a campaign is refused when it should be', async () => {
  const s = await shop();
  await order(s.slug, phoneOf(300)); await consent(s.slug, phoneOf(300));
  const at = (h) => val(`select (date_trunc('day', now() at time zone 'Asia/Kolkata') + interval '1 day' + $1::interval) at time zone 'Asia/Kolkata'`, [h]);
  assert.equal((await campaign(s, 'all', await at('8 hours 30 minutes'))).reason, 'hours');
  assert.equal((await campaign(s, 'all', await at('21 hours'))).reason, 'hours');
  assert.equal((await campaign(s, 'all', new Date(Date.now() - 86400e3).toISOString())).reason, 'past');
  const ok = await campaign(s, 'all', await at('10 hours'));
  assert.equal(ok.ok, true);
  assert.equal((await campaign(s, 'all', await at('10 hours'))).reason, 'double', 'two taps, one campaign');
  assert.deepEqual(await take(s), [], 'not before its time');
  assert.equal(await rpc('wa_template_drop', { p_slug: s.slug, p_id: s.tpl }), false, 'its template is in use');
  assert.equal(await rpc('wa_campaign_stop', { p_slug: s.slug, p_hashed_pin: PIN, p_id: ok.id }), true);
  assert.deepEqual(await rpc('wa_campaign_list', { p_slug: s.slug, p_hashed_pin: PIN }), [], 'cancelled before it started = gone');
  assert.equal(await rpc('wa_template_drop', { p_slug: s.slug, p_id: s.tpl }), true);
  assert.equal((await campaign(s, 'all', await at('11 hours'))).reason, 'template');
  await db.query(`update wa_accounts set card = 'missing' where store_slug = $1`, [s.slug]);
  assert.equal((await campaign(s, 'all', await at('11 hours'))).reason, 'card');
  const other = await shop();
  assert.equal((await rpc('wa_campaign_make', { p_slug: s.slug, p_name: 'x', p_group: 'all', p_group_name: 'x', p_template: other.tpl, p_vals: {}, p_start: await at('11 hours') })).ok, false);
});

test('stopping halfway, a slow-down from Meta, a sender that died, a plan that ended', async () => {
  const s = await shop();
  for (let i = 1; i <= 6; i += 1) { await order(s.slug, phoneOf(400 + i), { ago: `${i} hours` }); await consent(s.slug, phoneOf(400 + i)); }
  const c = await campaignNow(s);
  const [a, b] = await take(s, 2);
  await rpc('wa_campaign_again', { p_slug: s.slug, p_message: a.id });
  assert.equal(await val('select count(*)::int from wa_messages where id = $1', [a.id]), 0, 'back in the line, no trace in the chat');
  assert.equal((await take(s, 1))[0].to, a.to);
  await db.query(`update wa_campaign_people set claimed_at = now() - interval '20 minutes' where message_id = $1`, [b.id]);
  await take(s, 1);
  assert.equal(await val('select status from wa_campaign_people where message_id = $1', [b.id]), 'failed', 'may have gone: never sent twice');
  assert.equal(await rpc('wa_campaign_stop', { p_slug: s.slug, p_hashed_pin: PIN, p_id: c.id }), true);
  assert.deepEqual(await take(s), []);
  const r = await rpc('wa_campaign_get', { p_slug: s.slug, p_hashed_pin: PIN, p_id: c.id });
  assert.deepEqual([r.status, r.left], ['stopped', 3]);

  const old = await shop({ config: { plan: 'premium', planExpiresAt: '2026-10-01T00:00:00Z' } });
  await order(old.slug, phoneOf(450)); await consent(old.slug, phoneOf(450));
  const oc = await campaignNow(old);
  assert.deepEqual(await take(old), []);
  assert.equal(await val('select stop_reason from wa_campaigns where id = $1', [oc.id]), 'plan');
});

test('Stop offers: written down once, order messages go on, and only WhatsApp can undo a WhatsApp stop', async () => {
  const s = await shop();
  await order(s.slug, phoneOf(500)); await consent(s.slug, phoneOf(500));
  await incoming(s.slug, phoneOf(500), 's1', 'Stop offers', { stop: true });
  await incoming(s.slug, phoneOf(500), 's2', 'STOP', { stop: true });
  assert.equal(await rpc('whatsapp_consent_granted', { p_slug: s.slug, p_phone: phoneOf(500) }), false);
  assert.equal(await val(`select count(*)::int from whatsapp_consents where store_slug = $1 and source = 'customer_stop'`, [s.slug]), 1);
  const g = await rpc('wa_chat_get', { p_slug: s.slug, p_hashed_pin: PIN, p_chat: await chatOf(s.slug, phoneOf(500)) });
  assert.equal(g.offers, 'stop');
  assert.equal(g.messages.filter((m) => m.src === 'sys').length, 1);
  assert.equal(await rpc('wa_own_ready', { p_slug: s.slug, p_group: 'order' }), true);
  const choice = (want, i) => rpc('wa_take_choices', { p_slug: s.slug, p_items: [{ key: `91${phoneOf(i)}`, want }] });
  await choice('resume', 500);
  assert.equal(await rpc('whatsapp_consent_granted', { p_slug: s.slug, p_phone: phoneOf(500) }), true);
  await choice('resume', 501);
  assert.equal(await rpc('whatsapp_consent_granted', { p_slug: s.slug, p_phone: phoneOf(501) }), false, 'never said yes: a resume is not a first yes');
});

test('automatic messages from the own number cost no Coins; without it everything is as before', async () => {
  const s = await shop();
  const o = await order(s.slug, phoneOf(600), { ago: '1 minute' });
  const claim = await rpc('order_message_claim', { p_order_id: o, p_kind: 'confirm' });
  assert.deepEqual([claim.ok, claim.own, claim.charged], [true, true, false]);
  assert.equal((await rpc('order_message_claim', { p_order_id: o, p_kind: 'confirm' })).reason, 'already');
  const ref = `order_msg:${claim.id}`;
  const sent = await rpc('wa_auto_open', { p_ref: ref, p_auto: 'confirm', p_lang: 'mr', p_receiver: `+91 ${phoneOf(600)}`, p_body: { k: 'x' }, p_text: 'Order confirmation' });
  assert.deepEqual([sent.ok, sent.template, sent.lang, sent.to], [true, 'pl_confirm', 'en', `91${phoneOf(600)}`], 'no Marathi one: the English one goes');
  assert.equal((await rpc('wa_auto_open', { p_ref: ref, p_auto: 'confirm', p_lang: 'en', p_receiver: phoneOf(600), p_body: {}, p_text: '' })).reason, 'already');
  // A failure gives nothing back, because nothing was taken.
  await rpc('order_message_finish', { p_id: claim.id, p_sent: false, p_error: 'x' });
  assert.equal(await val('select balance_paise::int from store_wallets where store_slug = $1', [s.slug]), 0);
  assert.equal(await rpc('wa_auto_open', { p_ref: 'cart_reminder:nope', p_auto: 'cart', p_lang: 'en', p_receiver: phoneOf(600), p_body: {}, p_text: '' }), null, 'not ours: PocketLink sends');

  // An empty wallet no longer stops this shop's cart reminders and shipping updates.
  await db.query(`insert into store_message_settings (store_slug, cart_reminders, ship_updates, ship_updates_since) values ($1, true, true, now() - interval '3 days')`, [s.slug]);
  await db.query(`insert into orders (store_slug, customer_name, customer_phone, total, status, items, created_at) values ($1, 'A', $2, 10, 'abandoned', '[]', ${NOON} - interval '2 hours')`, [s.slug, phoneOf(601)]);
  const due = (await rows(`select * from cart_reminders_due(50, ${NOON}) d join orders o on o.id = d.abandoned_order_id where o.store_slug = $1`, [s.slug]));
  assert.equal(due.length, 1);
  await db.query('update wa_accounts set own_auto = false where store_slug = $1', [s.slug]);
  assert.equal((await rows(`select * from cart_reminders_due(50, ${NOON}) d join orders o on o.id = d.abandoned_order_id where o.store_slug = $1`, [s.slug])).length, 0, 'switched back to PocketLink: Coins again');

  // Order messages switched off by the shop.
  await rpc('wa_set_auto', { p_slug: s.slug, p_hashed_pin: PIN, p_own: true, p_confirm: false });
  assert.equal((await rpc('order_message_claim', { p_order_id: await order(s.slug, phoneOf(602), { ago: '1 minute' }), p_kind: 'confirm' })).reason, 'off');

  // One template of the group not approved: the whole group stays with PocketLink.
  const t = await shop();
  await rpc('wa_take_template', { p_meta_id: `m_${t.slug}_paid`, p_status: 'paused', p_reason: 'QUALITY' });
  const c2 = await rpc('order_message_claim', { p_order_id: await order(t.slug, phoneOf(603), { ago: '1 minute' }), p_kind: 'confirm' });
  assert.deepEqual([c2.ok, c2.own, c2.free_left], [true, undefined, 499]);
  assert.equal(await rpc('wa_own_ready', { p_slug: t.slug, p_group: 'ship' }), true);
  // A shop with no number at all.
  await db.query(`insert into stores (slug, pin) values ('plain', $1)`, [PIN]);
  assert.equal((await rpc('wallet_debit', { p_slug: 'plain', p_amount_paise: 50, p_ref: 'cart_reminder:1', p_note: 'x' })).reason, 'insufficient');
});

test('an order made in the chat: once, with every rule of a normal order', async () => {
  const s = await shop();
  await incoming(s.slug, phoneOf(700), 'n1');
  const chat = await chatOf(s.slug, phoneOf(700));
  const id = '11111111-1111-4111-8111-111111111111';
  const o = { id, customer_name: 'Asha', destination: 'Pune', pincode: '411001', items: [{ productId: 'p1', name: 'Rose', price: 100, qty: 2 }], item_count: 2, subtotal: 200, tax: 0, shipping: 40, packaging: 0, cod_fee: 0, total: 240 };
  const r = await rpc('wa_order_add', { p_slug: s.slug, p_chat: chat, p_o: o });
  assert.deepEqual([r.ok, r.order.customer_phone, r.order.status, r.order.price_check, Number(r.order.total)], [true, phoneOf(700), 'new', 'ok', 240]);
  const again = await rpc('wa_order_add', { p_slug: s.slug, p_chat: chat, p_o: o });
  assert.deepEqual([again.ok, again.again], [true, true]);
  assert.equal(await val('select count(*)::int from orders where store_slug = $1', [s.slug]), 1);
  const other = await shop();
  assert.equal((await rpc('wa_order_add', { p_slug: other.slug, p_chat: chat, p_o: { ...o, id: '11111111-1111-4111-8111-111111111112' } })).ok, false);
});

test('Meta hides a number: the chat is kept by id and joins the number when it is known', async () => {
  const s = await shop();
  await rpc('wa_take_messages', { p_slug: s.slug, p_items: [{ key: null, user: 'IN.55', name: 'asha_p', id: 'u1', src: 'them', kind: 'text', body: { t: 'hi' }, text: 'hi', at: 1 + Math.floor(Date.now() / 1000) }] });
  let [c] = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual([c.phone, c.name], [null, 'asha_p']);
  await incoming(s.slug, phoneOf(800), 'u2', 'again', { user: 'IN.55' });
  const list = await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual(list.map((x) => [x.phone, x.unread]), [[`91${phoneOf(800)}`, 2]]);
});

test('the timer calls the sender only when there is work, with its secret', async () => {
  await db.exec('delete from net.calls; update wa_accounts set checked_at = now(); delete from wa_campaigns; update wa_templates set status = \'approved\'');
  await rpc('wa_kick');
  assert.equal(await val('select count(*)::int from net.calls'), 0);
  await rpc('wa_inbox_put', { p_body: { entry: [] } });
  await rpc('wa_kick');
  assert.equal(await val('select count(*)::int from net.calls'), 0, 'the webhook works on it first');
  await db.exec(`update wa_inbox set next_at = now() - interval '1 second'`);
  await rpc('wa_kick');
  const [call] = await rows('select * from net.calls');
  assert.equal(call.headers['x-sweep-secret'], await val(`select secret from automation_secrets where name = 'wa-runner'`));
  const [job] = await rpc('wa_inbox_next', {});
  assert.deepEqual(await rpc('wa_inbox_next', {}), [], 'one worker at a time');
  await rpc('wa_inbox_done', { p_id: job.id });
  assert.deepEqual(await val('select body from wa_inbox where id = $1', [job.id]), {}, 'no second copy of messages');
});

test('disconnected: campaigns stop, automatic messages go back, chats stay readable', async () => {
  const s = await shop();
  await order(s.slug, phoneOf(900)); await consent(s.slug, phoneOf(900)); await incoming(s.slug, phoneOf(900), 'd1');
  const c = await campaignNow(s);
  await rpc('wa_disconnect', { p_slug: s.slug, p_reason: 'ACCOUNT_DISCONNECTED' });
  assert.equal(await val('select status from wa_campaigns where id = $1', [c.id]), 'stopped');
  assert.equal(await rpc('wa_own_ready', { p_slug: s.slug, p_group: 'order' }), false);
  assert.equal(await rpc('wa_account_of', { p_slug: s.slug }), null);
  const st = await rpc('wa_state', { p_slug: s.slug, p_hashed_pin: PIN });
  assert.deepEqual([st.account.connected, st.account.reason], [false, 'ACCOUNT_DISCONNECTED']);
  assert.equal((await rpc('wa_chat_list', { p_slug: s.slug, p_hashed_pin: PIN })).length, 1);
  assert.equal(await val('select token from wa_accounts where store_slug = $1', [s.slug]), '-', 'the token is thrown away');
});

test('a shop deleted for good: the number is free and the chats are gone', async () => {
  for (const how of ['moved', 'in place']) {
    const s = await shop();
    await order(s.slug, phoneOf(950)); await consent(s.slug, phoneOf(950)); await incoming(s.slug, phoneOf(950), 'g1'); await campaignNow(s);
    const number = await val('select phone_number_id from wa_accounts where store_slug = $1', [s.slug]);
    if (how === 'moved') for (const t of ['wa_accounts', 'wa_auto_sends', 'wa_campaigns', 'wa_chats', 'wa_late', 'wa_messages', 'wa_templates']) await db.query(`update ${t} set store_slug = 'removed-${s.slug}' where store_slug = $1`, [s.slug]);
    else await db.query(`update stores set config = '{"purgedAt":"2026-12-25"}' where slug = $1`, [s.slug]);
    for (const t of ['wa_chats', 'wa_messages', 'wa_templates', 'wa_campaigns']) assert.equal(await val(`select count(*)::int from ${t} where store_slug in ($1, 'removed-' || $1)`, [s.slug]), 0, `${how}: ${t}`);
    await db.query('insert into stores (slug, pin) values ($1, $2)', [`new-${s.slug}`, PIN]);
    assert.equal((await rpc('wa_connect', { p_slug: `new-${s.slug}`, p_a: { waba_id: '777771', phone_number_id: number, token: 't' } })).ok, true, how);
  }
});

test('Meta ended our access: nothing more is tried from this number until it is connected again', async () => {
  const s = await shop();
  await order(s.slug, phoneOf(960)); await consent(s.slug, phoneOf(960)); await campaignNow(s);
  await rpc('wa_account_set', { p_slug: s.slug, p_x: { status_reason: 'token' } });
  assert.equal(await rpc('wa_own_ready', { p_slug: s.slug, p_group: 'order' }), false);
  assert.deepEqual(await take(s), []);
  const a = await rpc('wa_account_of', { p_slug: s.slug });
  await rpc('wa_connect', { p_slug: s.slug, p_a: { waba_id: a.waba_id, phone_number_id: a.phone_number_id, token: 'new' } });
  assert.equal((await take(s)).length, 1);
});
