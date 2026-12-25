// Delete a shop for good, straight away (founder, 2026-12-12): erased, its
// link and number free, its records kept out of sight. The SQL runs for real in
// PGlite, against tables shaped like production's (the live triggers that can
// refuse a change are reproduced).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const SHOP = { businessName: 'Sagar Mart', whatsappNumber: '919822000020', ownerPhone: '919822000020', plan: 'premium', products: [{ id: 'p1' }, { id: 'p2' }] };

async function db() {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated; create role service_role;

    create table public.stores (id uuid default gen_random_uuid(), slug text not null unique, config jsonb not null, pin text not null default '1234',
      created_at timestamptz default now(), updated_at timestamptz default now(),
      public_config jsonb generated always as (config - 'ownerPhone') stored,
      admin_status text check (admin_status is null or admin_status in ('paused', 'deleted')), admin_status_at timestamptz);
    create table public.admin_log_rows (action text, target text, before jsonb, after jsonb, reason text);
    create function public.admin_require(p text) returns void language plpgsql as $$ begin
      if coalesce(current_setting('test.admin', true), 'yes') <> 'yes' then raise exception 'your role cannot do this' using errcode = '42501'; end if; end $$;
    create function public.admin_log(a text, k text, t text, b jsonb, af jsonb, r text) returns void language sql as $$ insert into public.admin_log_rows values (a, t, b, af, r) $$;
    ${read('supabase/admin-part2-forward.sql').match(/create or replace function public\.admin_autopay_on[\s\S]*?\$fn\$;/)[0]}
    create table public.orders (id uuid primary key default gen_random_uuid(), store_slug text, status text, paid boolean default false, total numeric);
    create table public.product_reviews (id serial primary key, store_slug text);
    create function public.review_rows_are_permanent() returns trigger language plpgsql as $$ begin
      raise exception '%: % is not allowed', tg_table_name, tg_op using errcode = '42501'; end $$;
    create trigger product_reviews_no_delete before delete on public.product_reviews for each row execute function public.review_rows_are_permanent();
    create table public.review_audit (id serial primary key, store_slug text);
    create trigger review_audit_append_only before update or delete on public.review_audit for each row execute function public.review_rows_are_permanent();
    create table public.shipment_attempts (id serial primary key, store_slug text, end_reason text);
    create function public.shipment_attempt_is_final() returns trigger language plpgsql as $$ begin
      if old.end_reason is not null then raise exception 'permanent' using errcode = '42501'; end if; return new; end $$;
    create trigger shipment_attempts_closed before update or delete on public.shipment_attempts for each row execute function public.shipment_attempt_is_final();
    create table public.plan_entitlements (id serial primary key, store_slug text not null references public.stores(slug) on delete restrict);
    create table public.store_expenses (id serial primary key, store_slug text not null references public.stores(slug) on delete cascade);
    create table public.sales_referrals (store_slug text primary key references public.stores(slug) on delete cascade);
    create table public.store_domains (id serial primary key, store_slug text not null references public.stores(slug) on delete restrict, status text);
    create table public.store_domain_events (id serial primary key, store_slug text not null references public.stores(slug) on delete restrict);
    create table public.store_domain_challenges (id serial primary key, store_slug text not null references public.stores(slug) on delete restrict);
    create table public.store_payment_accounts (store_slug text primary key, key_id text);
    create table public.store_wallets (store_slug text primary key, balance_paise int);
    create table public.whatsapp_consents (id serial primary key, store_slug text, phone text);
    create table public.pin_attempts (slug text, ip text);
    create table public.sales_leads (id serial primary key, phone text unique, store_slug text);
    create table public.some_future_table (id serial primary key, store_slug text);
    create view public.mobile_products as select slug as store_slug from public.stores;
  `);
  await pg.exec(read('supabase/delete-for-good-forward.sql'));
  return pg;
}
async function seed(pg, slug = 'sagarmart', config = SHOP, status = 'deleted') {
  await pg.query('insert into public.stores (slug, config, admin_status, admin_status_at) values ($1, $2, $3, now())', [slug, JSON.stringify(config), status]);
  await pg.exec(`
    insert into public.orders (store_slug, status, total) values ('${slug}', 'delivered', 240), ('${slug}', 'new', 90), ('othershop', 'new', 50);
    insert into public.product_reviews (store_slug) values ('${slug}');
    insert into public.review_audit (store_slug) values ('${slug}');
    insert into public.shipment_attempts (store_slug, end_reason) values ('${slug}', 'booked'), ('${slug}', null);
    insert into public.plan_entitlements (store_slug) values ('${slug}');
    insert into public.store_expenses (store_slug) values ('${slug}');
    insert into public.sales_referrals (store_slug) values ('${slug}');
    insert into public.store_payment_accounts values ('${slug}', 'rzp_live_x');
    insert into public.store_wallets values ('${slug}', 5000);
    insert into public.whatsapp_consents (store_slug, phone) values ('${slug}', '9822045118');
    insert into public.pin_attempts values ('${slug}', '1.2.3.4');
    insert into public.sales_leads (phone, store_slug) values ('9822000020', '${slug}');
    insert into public.some_future_table (store_slug) values ('${slug}');
  `);
}
const del = (pg, slug = 'sagarmart', confirm = slug, reason = 'Owner asked to start again') =>
  pg.query('select public.admin_delete_store_now($1, $2, $3) as r', [slug, confirm, reason]).then((x) => x.rows[0].r);
const count = async (pg, table, slug, col = 'store_slug') => Number((await pg.query(`select count(*) n from public.${table} where ${col} = $1`, [slug])).rows[0].n);

test('deleted for good: the link and number are free, a new shop starts empty, the records are kept out of sight', async () => {
  const pg = await db();
  await seed(pg);
  const r = await del(pg);
  assert.equal(r.link_freed, true);
  assert.match(r.kept_as, /^removed-[0-9a-f]{10}$/);
  const tomb = r.kept_as;
  assert.equal(await count(pg, 'stores', 'sagarmart', 'slug'), 0, 'the shop row is gone');
  const t = (await pg.query('select config, public_config, admin_status from public.stores where slug = $1', [tomb])).rows[0];
  assert.equal(t.admin_status, 'deleted');
  assert.deepEqual([t.config.businessName, t.config.formerSlug, t.config.formerName, t.config.whatsappNumber, t.config.products], ['Removed shop', 'sagarmart', 'Sagar Mart', undefined, undefined]);
  for (const table of ['orders', 'product_reviews', 'plan_entitlements', 'sales_referrals', 'store_wallets', 'whatsapp_consents', 'some_future_table']) {
    assert.equal(await count(pg, table, 'sagarmart'), 0, `${table}: nothing left on the old link`);
    assert.ok(await count(pg, table, tomb) > 0, `${table}: kept on the removed shop`);
  }
  assert.equal(await count(pg, 'orders', tomb), 2, 'its 2 orders, not the other shop\'s');
  assert.equal(await count(pg, 'orders', 'othershop'), 1);
  for (const table of ['store_payment_accounts', 'store_expenses']) assert.equal(await count(pg, table, 'sagarmart') + await count(pg, table, tomb), 0, `${table}: erased`);
  assert.equal(await count(pg, 'pin_attempts', 'sagarmart', 'slug'), 0, 'PIN tries erased');
  assert.equal(await count(pg, 'review_audit', 'sagarmart'), 1, 'the append-only review log is left as it is');
  assert.equal(await count(pg, 'shipment_attempts', 'sagarmart'), 2, 'the booking ledger is left as it is');
  assert.equal((await pg.query(`select store_slug from public.sales_leads where phone = '9822000020'`)).rows[0].store_slug, null, 'the CRM lead is unlinked');
  assert.deepEqual(r.moved.orders, 2); assert.deepEqual(r.removed.store_payment_accounts, 1);
  const log = (await pg.query('select action, target, after from public.admin_log_rows')).rows;
  assert.deepEqual([log.length, log[0].action, log[0].target, log[0].after.kept_as], [1, 'deleted_for_good', 'sagarmart', tomb]);

  // The owner signs up again: the same link and number, nothing old.
  await pg.query(`insert into public.stores (slug, config) values ('sagarmart', $1)`, [JSON.stringify({ businessName: 'Sagar Mart', whatsappNumber: '919822000020' })]);
  for (const table of ['orders', 'product_reviews', 'store_wallets', 'whatsapp_consents', 'store_payment_accounts']) assert.equal(await count(pg, table, 'sagarmart'), 0, `new shop: no old ${table}`);
  assert.deepEqual(await del(pg, tomb), { already: true }, 'a removed shop is not deleted twice');
});

test('a shop that ever had its own domain: erased in place, its number free, its link kept', async () => {
  const pg = await db();
  await seed(pg, 'domainshop', SHOP, null);
  await pg.exec(`insert into public.store_domains (store_slug, status) values ('domainshop', 'disconnected'); insert into public.store_domain_events (store_slug) values ('domainshop');`);
  const r = await del(pg, 'domainshop');
  assert.deepEqual([r.link_freed, r.kept_as], [false, null]);
  const s = (await pg.query(`select config, admin_status from public.stores where slug = 'domainshop'`)).rows[0];
  assert.equal(s.admin_status, 'deleted');
  assert.deepEqual([s.config.businessName, s.config.whatsappNumber, s.config.ownerPhone, s.config.products, Boolean(s.config.purgedAt)], ['Removed shop', undefined, undefined, undefined, true]);
  assert.equal(await count(pg, 'orders', 'domainshop'), 2, 'its records stay on its own (taken) link');
  assert.equal(await count(pg, 'store_payment_accounts', 'domainshop'), 0);
});

test('refused, with nothing changed: a live domain, auto-pay, a wrong confirmation, no reason, no right to delete', async () => {
  const pg = await db();
  await seed(pg, 'liveshop', SHOP, null);
  const snapshot = async () => JSON.stringify((await pg.query(`select (select count(*) from public.orders where store_slug = 'liveshop') o, (select count(*) from public.store_payment_accounts) p, (select count(*) from public.stores) s`)).rows);
  const before = await snapshot();
  await pg.exec(`insert into public.store_domains (store_slug, status) values ('liveshop', 'connected')`);
  await assert.rejects(del(pg, 'liveshop'), /own web address: disconnect it first/);
  await pg.exec(`delete from public.store_domains`);
  await pg.query(`update public.stores set config = config || $1 where slug = 'liveshop'`, [JSON.stringify({ razorpaySubscriptionId: 'sub_X', planExpiresAt: '2099-01-01T00:00:00Z' })]);
  await assert.rejects(del(pg, 'liveshop'), /auto-pay/);
  await pg.query(`update public.stores set config = config - 'razorpaySubscriptionId' where slug = 'liveshop'`);
  await assert.rejects(del(pg, 'liveshop', 'liveshop2'), /type the shop link/);
  await assert.rejects(del(pg, 'liveshop', 'liveshop', ' '), /write a reason/);
  await pg.exec(`set test.admin = 'no'`);
  await assert.rejects(del(pg, 'liveshop'), /your role cannot do this/);
  await pg.exec(`set test.admin = 'yes'`);
  await assert.rejects(del(pg, 'noshop'), /store not found/);
  assert.equal(await snapshot(), before);
});

test('a trigger that quietly keeps the old link: everything is undone, nothing is half-moved', async () => {
  const pg = await db();
  await seed(pg);
  await pg.exec(`create function public.keep_slug() returns trigger language plpgsql as $$ begin new.store_slug := old.store_slug; return new; end $$;
    create trigger keep_slug before update on public.whatsapp_consents for each row execute function public.keep_slug();`);
  await assert.rejects(del(pg), /could not move the kept records of sagarmart: whatsapp_consents/);
  assert.equal(await count(pg, 'stores', 'sagarmart', 'slug'), 1, 'the shop is still there');
  assert.equal(await count(pg, 'orders', 'sagarmart'), 2, 'its orders were not moved');
  assert.equal(await count(pg, 'store_payment_accounts', 'sagarmart'), 1, 'nothing was erased');
  assert.equal(Number((await pg.query(`select count(*) n from public.stores where slug like 'removed-%'`)).rows[0].n), 0);
});

test('verify passes; the rollback removes the function', async () => {
  const pg = await db();
  const v = (await pg.query(read('supabase/delete-for-good-verify.sql'))).rows;
  assert.deepEqual(v.filter((x) => !x.check_name.includes('(info)')).map((x) => x.result), ['PASS', 'PASS', 'PASS'], JSON.stringify(v));
  await pg.exec(read('supabase/delete-for-good-ROLLBACK.sql'));
  assert.equal((await pg.query(`select to_regprocedure('public.admin_delete_store_now(text, text, text)') as f`)).rows[0].f, null);
});

test('a deleted shop leaves no files: its photos and those of its WhatsApp chats, and one place that fails does not stop the other', async () => {
  const src = read('supabase/functions/admin-system/index.ts');
  const part = src.slice(src.indexOf('  // Every file in a shop'), src.indexOf("  if (body.action === 'delete'"));
  const run = async (files, broken) => {
    const createClient = () => ({ storage: { from: (b) => ({
      list: async (prefix) => {
        if (b === broken) return { data: null, error: { message: 'no such bucket' } };
        const here = files.filter((f) => f.startsWith(`${b}/${prefix}/`)).map((f) => f.slice(`${b}/${prefix}/`.length));
        return { data: [...new Set(here.map((f) => f.split('/')[0]))].map((name) => ({ name, id: here.includes(name) ? name : null })), error: null };
      },
      remove: async (paths) => { for (const p of paths) files.splice(files.indexOf(`${b}/${p}`), 1); return { data: paths, error: null }; },
    }) } });
    const body = stripTypeScriptTypes(`${/const BUCKETS = .*;/.exec(src)[0]}\n${part}\nreturn removePhotos;`.replace('return removePhotos;', 'globalThis.__rp = removePhotos;'));
    new Function('createClient', 'url', 'Deno', body)(createClient, 'u', { env: { get: () => 'k' } });
    return globalThis.__rp('oneshop');
  };
  const all = () => ['product-images/oneshop/a.jpg', 'product-images/oneshop/menu/b.jpg', 'wa-media/oneshop/m1', 'wa-media/oneshop/m2', 'wa-media/othershop/m3', 'product-images/oneshop2/c.jpg'];
  let files = all();
  assert.deepEqual(await run(files), { photos: 4, found: 4, photoError: '' });
  assert.deepEqual(files, ['wa-media/othershop/m3', 'product-images/oneshop2/c.jpg'], 'other shops keep theirs');
  files = all();
  const r = await run(files, 'product-images');
  assert.deepEqual([r.photos, /no such bucket/.test(r.photoError)], [2, true]);
  assert.ok(!files.some((f) => f.startsWith('wa-media/oneshop/')));
  delete globalThis.__rp;
});

test('Admin: one Delete for good, no restore and no 30-day wait; photos go with it', () => {
  const ui = read('src/admin/AdminStore.jsx');
  assert.doesNotMatch(ui, /Restore the shop|RemoveForGood|kept 30 days|restore it/);
  assert.match(ui, /deleteForGood\(s\.slug, typed, reason\)/);
  const fn = read('supabase/functions/admin-system/index.ts');
  const at = fn.indexOf("asUser.rpc('admin_delete_store_now'");
  assert.ok(at > 0 && fn.indexOf('await removePhotos(slug)', at) > at, 'photos removed after the database said yes');
  assert.match(fn, /if \(live && !\(live\.config && live\.config\.purgedAt\)\) return json\(\{ error: 'A shop uses this link now: its photos stay\.' \}, 409\);/);
});
