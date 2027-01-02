// Can one shop see or change another shop's data? The whole database is built
// from the SQL files (helpers/full-db.mjs) with rows of shop A and shop B in
// every table; then everything a browser can reach is tried as shop A, as
// nobody and as a signed-in stranger, looking for shop B in the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { build, seed, run, signIn, as, rows, one, db, ORDER, SHOPS } from './helpers/full-db.mjs';

const { a: A, b: B } = SHOPS;
const STRANGER = 'cccccccc-0000-4000-8000-000000000001';   // signed in with Supabase, in no team
const OF_B = /BSECRET|922222222\d|bbbbbbbb-/;
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let ids; let keyA; let keyB; let fns;

test.before(async () => {
  await build();
  await run('supabase/shop-isolation-forward.sql');   // twice: safe to run again
  ids = await seed();
  keyA = await signIn(A); keyB = await signIn(B);
  fns = await rows(`select p.oid, p.proname n, p.proargnames an, p.prosrc s, has_function_privilege('anon', p.oid, 'execute') anon,
      (select array_agg(format_type(x, null) order by o) from unnest(p.proargtypes::oid[]) with ordinality u(x, o)) at
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype
     and has_function_privilege('authenticated', p.oid, 'execute') order by p.proname`);
  for (const f of fns) { f.at ||= []; f.name = (i) => f.an?.[i] || ''; f.pin = f.at.findIndex((_, i) => /hashed_pin/.test(f.name(i))); }
});

// ── Calling anything ────────────────────────────────────────────────────────
const DAY = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
const PLAIN = { name: 'Some One', phone: '9876543210', guests: 1, n: 1, amount: 10, price: 10, how: 'cash', addr: '12 Long Road, Pune', d: DAY, m: 660, yes: true, stars: 5, mins: 30 };
const plain = (n, ty) => (/uuid/.test(ty) ? null : n === 'p_q' ? '' : n === 'p_filter' ? 'all' : /phone/.test(n) ? '9876543210' : ty === 'date' ? DAY : ty === 'boolean' ? true : /int|numeric/.test(ty) ? 1
  : /timestamp/.test(ty) ? new Date(Date.now() - (/since/.test(n) ? 9e7 : -9e7)) : ty === 'text[]' ? [] : /json/.test(ty) ? '{}' : 'x');
const PARENT = { p_order_id: 'orders', p_order_ids: 'orders', p_table_id: 'dine_tables', p_session_id: 'dine_sessions', p_round_id: 'dine_rounds', p_booking: 'stay_bookings', p_chat: 'wa_chats', p_template_id: 'message_templates', p_review_id: 'product_reviews' };
const WORDS = /p_(?:action|kind|status|what|state)\s*(?:=|in|not in|<>)\s*\(?((?:'[a-z_0-9]+'\s*,?\s*)+)/g;
const actions = (f) => { const w = [...new Set([...f.s.matchAll(WORDS)].flatMap((m) => [...m[1].matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1])))]; return w.length ? w : ['x']; };
const jsonKeys = (f) => [...new Set([...f.s.matchAll(/\bp\s*->>?\s*'(\w+)'/g)].map((m) => m[1]))];
const say = (args) => JSON.stringify(args).replaceAll(keyA, 'A-KEY').slice(0, 200);

/** Calls f and says what of shop B came back or was written. Ids we sent do not count. */
async function call(f, args) {
  const sql = `select * from public.${f.n}(${args.map((_, i) => `$${i + 1}::${f.at[i]}`)})`;
  const r = await as(f.anon ? 'anon' : 'authenticated', sql, args, f.anon ? '' : STRANGER);
  let out = r.out;
  for (const given of JSON.stringify(args).match(/bbbbbbbb-[0-9a-f-]+/g) || []) out = out.replaceAll(given, '');
  return { ...r, read: OF_B.test(out), out };
}
/** The arguments of f for a shop and a key; `over` by name. */
const argsOf = (f, slug, key, over = {}) => f.at.map((ty, i) => (f.name(i) in over ? over[f.name(i)] : f.name(i) === 'p_slug' ? slug : i === f.pin ? key : plain(f.name(i), ty)));
const actionArg = (f) => f.at.map((_, i) => f.name(i)).find((n) => /^p_(action|kind|status|what|state)$/.test(n));
const rowsFor = (n, of) => { const t = PARENT[n]; return t && of[t] ? of[t] : Object.values(of).map((l) => l[0]); };
const shaped = (ty, id) => (ty === 'uuid[]' ? [id] : id);

/** Every call worth making with one shop's name and key and rows of `of`. */
function* tries(f, slug, key, of, own) {
  const act = actionArg(f); const uuids = f.at.map((ty, i) => [f.name(i), ty]).filter(([, ty]) => /^uuid/.test(ty));
  const keys = jsonKeys(f); const json = f.an?.find((n) => n === 'p');
  const body = Object.fromEntries(keys.map((k) => [k, PLAIN[k] ?? 'x']));
  for (const a of actions(f)) {
    const base = { ...(act ? { [act]: a } : {}), ...(json ? { p: JSON.stringify(body) } : {}) };
    if (!uuids.length) yield argsOf(f, slug, key, base);
    for (const [n, ty] of uuids) {
      const mine = Object.fromEntries(uuids.filter(([x]) => x !== n).map(([x, t]) => [x, shaped(t, rowsFor(x, own)[0])]));
      for (const id of rowsFor(n, of)) yield argsOf(f, slug, key, { ...base, ...mine, [n]: shaped(ty, id) });
    }
    if (json) {
      const family = new RegExp(`^(${f.n.split('_')[0]}|orders|dine_tables)`);
      const inside = Object.entries(of).filter(([t]) => family.test(t)).map(([, l]) => l[0]);
      const first = Object.fromEntries(uuids.map(([n, ty]) => [n, shaped(ty, rowsFor(n, own).find((x) => x) || null)]));
      for (const k of keys) for (const id of inside) yield argsOf(f, slug, key, { ...base, ...first, p: JSON.stringify({ ...body, [k]: id }) });
    }
  }
}

// ── Functions ───────────────────────────────────────────────────────────────
// Written on purpose: a name or a skill may be any text, and a wrong try is counted.
const FREE_TEXT = new Set(['svc_team_save']);

test("shop A's key and a row of shop B: nothing is read, nothing is changed", async () => {
  const bad = []; let n = 0;
  for (const f of fns.filter((x) => x.pin >= 0)) {
    for (const args of tries(f, A.slug, keyA, ids.b, ids.a)) {
      n += 1; const r = await call(f, args);
      if (r.read || (r.hit && !FREE_TEXT.has(f.n))) bad.push(`${f.n} ${say(args)} -> ${r.hit || r.out.slice(0, 120)}`);
    }
  }
  assert.ok(n > 2000, `${n} calls`);
  assert.deepEqual(bad, []);
});

test("shop B's name with no key, a made-up key, or shop A's key: nothing", async () => {
  const bad = [];
  for (const f of fns.filter((x) => x.pin >= 0)) {
    for (const key of [null, '', 'x', '5e5510' + '0'.repeat(58), 'a'.repeat(64), keyA]) {
      for (const a of actions(f)) {
        const over = actionArg(f) ? { [actionArg(f)]: a } : {};
        for (const [i, ty] of f.at.entries()) if (/^uuid/.test(ty)) over[f.name(i)] = shaped(ty, rowsFor(f.name(i), ids.b)[0]);
        const r = await call(f, argsOf(f, B.slug, key, over));
        if (r.read || r.hit.replace(/insert pin_attempts; /g, '')) bad.push(`${f.n} ${say([key])} -> ${r.hit || r.out.slice(0, 120)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('the same calls do work for shop B itself (so the two tests above mean something)', async () => {
  const reached = new Set();
  for (const f of fns.filter((x) => x.pin >= 0)) {
    for (const args of tries(f, B.slug, keyB, ids.b, ids.b)) {
      const r = await call(f, args);
      if (r.read || r.hit) { reached.add(f.n); break; }
    }
  }
  assert.ok(reached.size >= 60, `${reached.size} functions reached: ${[...reached].join(' ')}`);
  for (const n of ['get_store_orders', 'get_store_orders_recent', 'get_store_abandoned_carts', 'get_owner_reviews', 'wa_chat_list', 'wa_chat_get', 'get_store_wallet', 'get_store_billing',
    'set_order_paid', 'update_order_status', 'dine_clear', 'wa_mark_read', 'get_store_ai_searches', 'get_store_hisaab', 'store_remove']) assert.ok(reached.has(n), n);
});

test('a function without a key gives nothing of shop B but what the shop page shows', async () => {
  const bad = [];
  for (const f of fns.filter((x) => x.pin < 0)) {
    for (const a of actions(f)) {
      const over = actionArg(f) ? { [actionArg(f)]: a } : {};
      const r = await call(f, argsOf(f, B.slug, null, over));
      if (r.read || r.hit) bad.push(`${f.n}: ${r.hit || r.out.slice(0, 120)}`);
    }
  }
  // placing things in a shop is what a shopper does; what they get back is theirs
  assert.deepEqual([...new Set(bad)], ['record_whatsapp_consent: insert whatsapp_consents; ', 'store_login: insert pin_attempts; ', 'reset_store_pin: insert pin_attempts; ']
    .filter((x) => bad.includes(x)));
});

test('every row id a browser sends is looked up together with the shop', () => {
  const bad = [];
  for (const f of fns.filter((x) => x.pin >= 0)) {
    const parts = f.s.replace(/--.*$/gm, '').replace(/\s+/g, ' ').split(';');
    f.at.forEach((ty, i) => {
      if (!/^uuid/.test(ty)) return;
      const first = parts.find((x) => x.includes(f.name(i)));
      if (!/slug\s*=\s*p_slug|\(p_slug,/.test(first || '')) bad.push(`${f.n}.${f.name(i)}: ${(first || '').trim().slice(0, 160)}`);
    });
  }
  assert.deepEqual(bad, [], 'the first use of an id must also say store_slug = p_slug');
});

// ── Tables, views, files ────────────────────────────────────────────────────
// What anybody may read: the shop page itself.
const PUBLIC = { stores: 'public_config', product_reviews: '*', marketplace_listing: '*' };

test('tables and views: nobody reads, changes or deletes a row of shop B', async () => {
  const all = await rows("select relname t, relkind k from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v', 'm', 'p') order by 1");
  assert.ok(all.length > 100);
  const bad = [];
  for (const { t, k } of all) {
    const open = k === 'r' ? (await one('select relrowsecurity r from pg_class where oid = $1::regclass', [`public.${t}`])).r : true;
    for (const [role, user] of [['anon', ''], ['authenticated', STRANGER]]) {
      if (!open && (await one("select has_any_column_privilege($1, $2, 'select, insert, update') p", [role, `public.${t}`])).p) bad.push(`${t}: no row level security`);
      const cols = (await rows("select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1 and has_column_privilege($2, $3, column_name, 'select')", [t, role, `public.${t}`])).map((x) => `"${x.c}"`);
      if (cols.length && !PUBLIC[t]) {
        const r = await as(role, `select ${cols} from public.${t}`, [], user);
        if (OF_B.test(r.out) || r.out.includes(B.slug)) bad.push(`${role} reads ${t}`);
      }
      const d = await as(role, `delete from public.${t}`, [], user);
      if (d.hit || d.n) bad.push(`${role} deletes ${t}`);
      const c = await one("select column_name c from information_schema.columns where table_schema = 'public' and table_name = $1 and has_column_privilege($2, $3, column_name, 'update') limit 1", [t, role, `public.${t}`]);
      if (c) { const u = await as(role, `update public.${t} set "${c.c}" = "${c.c}"`, [], user); if (u.hit || u.n) bad.push(`${role} updates ${t}`); }
    }
  }
  assert.deepEqual(bad, []);
});

test('the shop page shows no buying costs, riders, PIN or sign-in phone', async () => {
  const r = await as('anon', 'select id, slug, created_at, updated_at, public_config, admin_status from public.stores');
  assert.ok(r.out.includes(B.slug)); assert.doesNotMatch(r.out, /BSECRET|packagingCost|deliveryCost|riders/);
  for (const c of ['pin', 'config', 'owner_phone', 'plan']) assert.equal((await as('anon', `select ${c} from public.stores`)).code, '42501', c);
  const v = await as('anon', "select store_slug, body, display_name, status from public.product_reviews where store_slug = 'shop-b'");
  assert.ok(v.rows.length > 0 && v.rows.every((x) => x.status === 'published'), 'only published reviews');
  for (const c of ['order_id', 'customer_key']) assert.equal((await as('anon', `select ${c} from public.product_reviews`)).code, '42501', c);
});

test('a browser can add only what a shopper adds', async () => {
  const can = (await rows(`select r || ' ' || c.relname x from pg_class c, unnest(array['anon', 'authenticated']) r
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and has_any_column_privilege(r, c.oid, 'insert') and c.relname !~ '^(sales_|crm_)' order by 1`)).map((x) => x.x);
  assert.deepEqual(can, ['anon orders', 'anon store_views', 'anon stores', 'authenticated orders', 'authenticated store_views', 'authenticated stores']);
  const again = await as('anon', "insert into public.stores (slug, config, pin) values ('shop-b', '{\"businessName\":\"x\"}', repeat('a', 64))");
  assert.ok(again.err, 'a shop name can not be taken twice');
});

test('files: a browser can not read, change or remove a private file of shop B', async () => {
  const priv = ['sales-visits', 'sales-docs', 'sales-bills', 'invoices', 'wa-media'];
  assert.deepEqual((await rows('select id from storage.buckets where not public order by 1')).map((x) => x.id), [...priv].sort());
  await db.exec(`delete from storage.objects; insert into storage.objects (bucket_id, name) select b, 'shop-b/x.jpg' from unnest(array['${[...priv, 'product-images', 'booking-photos'].join("','")}']) b`);
  for (const [role, user] of [['anon', ''], ['authenticated', STRANGER]]) {
    const seen = (await as(role, 'select bucket_id from storage.objects', [], user)).rows.map((x) => x.bucket_id);
    assert.deepEqual(seen.filter((b) => priv.includes(b)), [], role);
    assert.ok(!(await as(role, "update storage.objects set name = 'shop-a/x.jpg'", [], user)).n, `${role} changes`);
    assert.ok(!(await as(role, 'delete from storage.objects', [], user)).n, `${role} removes`);
    for (const b of priv) assert.ok((await as(role, `insert into storage.objects (bucket_id, name) values ('${b}', 'shop-b/y.jpg')`, [], user)).err, `${role} adds to ${b}`);
  }
});

// ── What this step closed ───────────────────────────────────────────────────
const ORDER_ROW = { store_slug: B.slug, customer_name: 'Shopper', customer_phone: '9876543210', destination: '12 Long Road, Pune - 411001', pincode: '411001', payment_method: 'cod',
  items: JSON.stringify([{ name: 'Thing', price: 100, qty: 1 }]), item_count: 1, subtotal: 100, total: 100, status: 'new' };
/** Places an order as a browser does and gives back what was saved. */
async function place(extra = {}, role = 'anon') {
  const row = { ...ORDER_ROW, ...extra }; const k = Object.keys(row);
  await db.exec(`begin; set local role ${role}`);
  try {
    await db.query(`insert into public.orders (${k}) values (${k.map((_, i) => `$${i + 1}`)})`, Object.values(row));
    await db.exec('reset role');
    return await one("select * from public.orders where customer_phone = '9876543210'");
  } finally { await db.exec('rollback'); }
}

test('an order from a browser is a new, unpaid order, whatever it says', async () => {
  const now = new Date().toISOString();
  const LIES = { shipment_status: 'Delivered', shipment_outcome: 'delivered', awb: '1', courier: 'delhivery', shipment_id: '1', shipping_cost: 999, tracking_url: 'https://x.example', label_url: 'https://x.example',
    booked_at: now, delivered_at: now, returned_at: now, cod_remitted_at: now, customer_confirmed_at: now, confirm_msg: 'sent', delivery_choice: 'cancel', delivery_choice_at: now, delivery_choice_address: 'x',
    delivery_choice_sent_at: now, payment_link_id: 'x', payment_link_url: 'https://x.example', payment_link_created_at: now, paid: true, paid_at: now, paid_via: 'razorpay', payment_ref: 'x', payment_provider: 'x',
    advance_paid: 50, advance_paid_at: now, advance_ref: 'x', advance_refunded: 1, price_check: 'ok', price_expected: 1 };
  for (const role of ['anon', 'authenticated']) {
    const honest = await place({}, role); const lied = await place(LIES, role);
    assert.equal(lied.status, 'new'); assert.equal(lied.paid, false);
    for (const k of Object.keys(LIES)) assert.deepEqual(lied[k], honest[k], `${role}: ${k}`);
  }
  // and one column alone
  const one1 = await place({ shipment_status: 'Delivered' });
  assert.deepEqual([one1.status, one1.paid, one1.paid_via, one1.delivered_at], ['new', false, null, null]);
});

test('what a checkout does send is kept, and every other column is accounted for', async () => {
  const id = 'dddddddd-0000-4000-8000-000000000001'; const token = 'dddddddd-0000-4000-8000-000000000002';
  const o = await place({ id, confirm_token: token, notes: 'Ring twice', tax: 5, shipping: 40, packaging: 2, cod_fee: 3, prepay_discount: 1, fbp: 'f', fbc: 'c', client_ua: 'u' });
  assert.deepEqual([o.id, o.confirm_token, o.notes, Number(o.shipping), Number(o.cod_fee), o.fbp, o.client_ua, Number(o.total)], [id, token, 'Ring twice', 40, 3, 'f', 'u', 100]);
  assert.equal((await place({ status: 'abandoned' })).status, 'abandoned');
  const guards = (await rows("select prosrc s from pg_proc where proname in ('orders_browser_guard', 'orders_insert_guard', 'orders_advance_guard')")).map((x) => x.s).join(' ').toLowerCase();
  const sent = new Set((read('supabase/functions/send-otp/index.ts').match(/const ORDER_COLUMNS = \[([\s\S]*?)\]/)[1].match(/'(\w+)'/g)).map((x) => x.replaceAll("'", '')));
  const cols = (await rows("select attname c from pg_attribute where attrelid = 'public.orders'::regclass and attnum > 0 and not attisdropped")).map((x) => x.c);
  assert.deepEqual(cols.filter((c) => !sent.has(c) && !guards.includes(`"${c}"`) && !guards.includes(`new.${c} `)), [],
    'a new orders column: add it to orders_browser_guard, or to ORDER_COLUMNS if a checkout fills it');
});

test('orders the database or the server writes are not touched by the guard', async () => {
  const o = await place({ shipment_status: 'Delivered' }, 'service_role');
  assert.equal(o.status, 'delivered');
  await db.exec("begin; create function public.t_place() returns void language sql security definer as $$ insert into public.orders (store_slug, customer_phone, total, awb) values ('shop-b', '9876543210', 1, 'AWB1') $$; grant execute on function public.t_place() to anon; set local role anon");
  try { await db.query('select public.t_place()'); await db.exec('reset role'); assert.equal((await one("select awb from public.orders where customer_phone = '9876543210'")).awb, 'AWB1'); } finally { await db.exec('rollback'); }
});

test('visit numbers need the key of that shop', async () => {
  const ask = async (...a) => as('anon', `select * from public.get_store_view_stats(${a.map((_, i) => `$${i + 1}::text`)})`, a);
  assert.ok((await ask(B.slug, keyB)).rows[0].total >= 1);
  assert.equal((await ask(B.slug)).code, '42501');
  for (const k of [keyA, null, '', 'x']) assert.deepEqual((await ask(B.slug, k)).rows, []);
});

test('one address can not opt a whole customer list out', async () => {
  await db.exec(`begin; select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', true); set local role anon`);
  try {
    const say1 = async (i, slug = B.slug, yes = false) => (await one('select public.record_whatsapp_consent($1, $2, $3, $4) r', [slug, String(9300000000 + i), yes, 'x'])).r;
    for (let i = 0; i < 60; i += 1) assert.equal(await say1(i), true);
    assert.equal(await say1(60), false, 'the 61st');
    assert.equal(await say1(0), true, 'a choice already on record is still fine');
    assert.equal(await say1(60, A.slug), true, 'another shop');
    await db.exec(`select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.10"}', true)`);
    assert.equal(await say1(60), true, 'another address');
  } finally { await db.exec('rollback'); }
});

test('verify says PASS; the undo brings back what was there', async () => {
  const check = async () => Object.fromEntries((await rows(read('supabase/shop-isolation-verify.sql'))).map((r) => [r.id, r.result]));
  assert.deepEqual([...new Set(Object.values(await check()))], ['PASS']);
  await rows(read('supabase/shop-isolation-inspect.sql'));
  await run('supabase/shop-isolation-ROLLBACK.sql');
  assert.ok(Object.values(await check()).includes('FAIL'));
  assert.equal((await as('anon', "select * from public.get_store_view_stats('shop-b')")).rows.length, 1);
  await run('supabase/shop-isolation-forward.sql');
  assert.deepEqual([...new Set(Object.values(await check()))], ['PASS']);
});

// ── Files of the repo ───────────────────────────────────────────────────────
// Server functions use the service key, which skips row level security.
test('server functions: the key is checked before any data, and orders are read with the shop', () => {
  const bad = [];
  for (const d of readdirSync(new URL('../supabase/functions', import.meta.url), { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_')) continue;
    const src = read(`supabase/functions/${d.name}/index.ts`).replace(/^\s*\/\/.*$/gm, '');
    if (!/hashedPin/.test(src)) continue;
    const body = src.slice(src.search(/\bserve\(async|Deno\.serve\(/));
    const key = body.indexOf("'verify_store_pin'"); const data = body.search(/\.from\('(?!automation_secrets)/);
    if (key < 0) bad.push(`${d.name}: no key check`);
    // payments-link: `check` and `sweep` have their own key (order token, job secret)
    if (data >= 0 && data < key && d.name !== 'payments-link') bad.push(`${d.name}: reads before the key check`);
    for (const m of src.matchAll(/\.from\('orders'\)[\s\S]{0,420}?(?=;)/g)) {
      if (!/store_slug|confirm_token|\.eq\('advance_refund_ref', pending\)|\.eq\('id', ourId\)|\.in\('id'/.test(m[0])) bad.push(`${d.name}: ${m[0].replace(/\s+/g, ' ').slice(0, 140)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the dashboard sends its key for the visit numbers; the assistant log uses the server key', () => {
  const svc = read('src/utils/viewService.js');
  assert.match(svc, /rpc\('get_store_view_stats', \{ p_slug: slug, p_hashed_pin: await hashPin\(pin\) \}\)/);
  for (const f of ['OverviewTab', 'AnalyticsTab', 'ReachCard']) assert.match(read(`src/components/manage/${f}.jsx`), /fetchViewStats\(slug, pin\)/);
  assert.match(read('src/pages/ManageStore.jsx'), /<ReachCard slug=\{businessSlug\} pin=\{storePin\}/);
  assert.match(read('api/ai-chat.js'), /const key = process\.env\.SUPABASE_SERVICE_ROLE_KEY \|\| ANON;/);
});

test('every forward SQL file is in the copy of the database', () => {
  const NOT = /^(pin-login-close|sales-crm-(import|cutover|training-v2)|shipment-attempts-gap-repair|abandoned-private-forward-head)/;
  const have = new Set(ORDER.map((x) => x.replace(/^supabase\//, '')));
  const missing = readdirSync(new URL('../supabase', import.meta.url)).filter((f) => /-forward\.sql$/.test(f) && !have.has(f) && !NOT.test(f));
  assert.deepEqual(missing, [], 'add it at the end of tests/helpers/full-db-order.txt');
});
