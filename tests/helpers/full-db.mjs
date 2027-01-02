// The WHOLE database, rebuilt in memory from the SQL files of this repo, with
// two shops in it: `shop-a` and `shop-b`. Every table gets rows for both, so a
// test can call anything as shop A and look for shop B in the answer.
//   full-db-boot.sql   what Supabase and the dashboard made (roles, auth, orders)
//   full-db-order.txt  the SQL files, in the order they were run
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';

const text = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, '');
export const ORDER = text('./full-db-order.txt').split('\n').filter((l) => l && !l.startsWith('#'));
export const db = new PGlite({ extensions: { pgcrypto } });
export const rows = async (sql, args) => (await db.query(sql, args)).rows;
export const one = async (sql, args) => (await rows(sql, args))[0];

/** Every row of shop B says so: in its text, its ids and its phone numbers. */
export const SHOPS = {
  a: { slug: 'shop-a', ids: 'aaaaaaaa', text: 'ASECRET', phone: '9111111111', pin: '481516' },
  b: { slug: 'shop-b', ids: 'bbbbbbbb', text: 'BSECRET', phone: '9222222222', pin: '234242' },
};

const clean = (file, sql) => {
  const s = sql.replace(/^create extension.*pg_(net|cron|trgm).*$/gim, '');
  // these three check the live source of functions this copy builds from other files
  return /(size-stock|stock-back|pin-answers)-forward/.test(file) ? s.replace(/do \$pre\$[\s\S]*?\$pre\$;/, '') : s;
};

export async function run(file) {
  try { await db.exec(clean(file, text(`../../${file}`))); }
  catch (e) { throw new Error(`${file}: ${e.message}`, { cause: e }); }
  await db.exec('reset role; set search_path = public, extensions');
}

/** `until`: stop before this file (to look at the database as it was). */
export async function build(until) {
  await db.exec(text('./full-db-boot.sql'));
  const owner = text('../../supabase/ads-tester-access.sql').match(/[\w.+-]+@[\w.-]+/)?.[0];
  await db.query('insert into auth.users(email) values ($1)', [owner]);
  await db.exec('set search_path = public, extensions');
  for (const file of ORDER) { if (until && file.endsWith(until)) break; await run(file); }
}

const CONFIG = (s) => ({
  slug: s.slug, businessName: `Shop ${s.slug}`, businessType: 'retail', plan: 'pro', city: 'Pune', whatsappNumber: s.phone,
  products: [{ id: 'p1', name: 'Thing', price: 100, stock: 50, mins: 30, cost: `${s.text}-cost` }],
  cart: { packagingCost: 7, deliveryCost: 8 }, delivery: { riders: [s.text] }, payments: { razorpay: true }, categories: [],
});

/** Columns, parents and allowed words of every table in public. */
async function tables() {
  const cols = await rows(`select c.relname t, a.attname c, format_type(a.atttypid, null) ty, a.attgenerated <> '' gen, a.attidentity <> '' ident,
      (select f.confrelid::regclass::text from pg_constraint f where f.conrelid = c.oid and f.contype = 'f' and f.conkey[1] = a.attnum and cardinality(f.conkey) = 1 limit 1) parent,
      (select string_agg(pg_get_constraintdef(k.oid), ' ') from pg_constraint k where k.conrelid = c.oid and k.contype = 'c' and k.conkey = array[a.attnum]) rule,
      exists (select 1 from pg_index i where i.indrelid = c.oid and i.indisprimary and a.attnum = any (i.indkey)) pk
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname, a.attnum`);
  const out = {};
  for (const c of cols) (out[c.t] ||= []).push(c);
  return out;
}

// Not a shop's: settings, the team, the plans.
const GLOBAL = /^(stores|store_auth_settings|store_sessions|pin_attempts|platform_settings|plan_codes|pl_seller|pl_invoice_counters|wa_config|meta_capi_config|automation_secrets|svc_message_templates|store_items|studio_.*|sales_(settings|private|exam_questions|quiz_questions|holidays)|payroll_settings|reviews_access_preserved|admin_team|crm_team|sales_staff)$/;
const hex = (n, len) => n.toString(16).padStart(len, '0');
// Words no CHECK rule lists.
const SAID = { 'orders.status': ['new', 'confirmed', 'dispatched', 'delivered', 'abandoned', 'cancelled'], 'orders.payment_method': ['cod', 'online'] };
const LISTS = /items|lines|extras|history|log|rooms|people/;

/** One value for a column: shop B's text says BSECRET, its ids start with bbbbbbbb. */
function value(c, { shop, t, n, words, idOf, names }) {
  if (c.c === 'store_slug' || c.c === 'slug') return shop.slug;
  if (words.length) return words[n % words.length];
  if (c.ty === 'uuid') {
    if (c.parent && c.parent !== t && names.includes(c.parent)) return idOf(c.parent, 0);
    return c.c === 'order_id' && !c.pk ? idOf('orders', 0) : idOf(t, n + (c.pk ? 0 : 1000));
  }
  if (/phone/.test(c.c) && c.ty === 'text') return t === 'orders' ? shop.phone.slice(0, 9) + n : shop.phone;
  if (c.ty === 'text' || /character/.test(c.ty)) return `${shop.text}-${t}-${c.c}-${n}`;
  if (/\[\]$/.test(c.ty)) return c.ty === 'text[]' ? [shop.text] : c.ty === 'uuid[]' ? [idOf(t, 0)] : [1];
  if (/json/.test(c.ty)) return JSON.stringify((LISTS.test(c.c) || /array/.test(c.rule || '')) ? [{ k: 'k1', lid: 1, name: shop.text, qty: 1, price: 100, id: 'p1' }] : { name: shop.text });
  if (/timestamp/.test(c.ty)) return new Date(Date.now() + (/(expires|until|end|next)/.test(c.c) ? 864e5 : -36e5));
  if (c.ty === 'date') return new Date(Date.now() + 19800e3).toISOString().slice(0, 10);
  if (/^(integer|bigint|smallint|numeric|double|real)/.test(c.ty)) return c.pk || c.ident ? names.indexOf(t) * 100 + n + (shop === SHOPS.b ? 50 : 0) : 7;
  return c.ty === 'boolean' ? true : undefined;
}

/** Rows for one shop in every table, one per status the table allows. Returns { table: [ids] }. */
async function fill(all, shop) {
  const names = Object.keys(all).filter((t) => !GLOBAL.test(t));
  const idOf = (t, n) => `${shop.ids}-0000-4000-8000-${hex(names.indexOf(t) + 1, 4)}${hex(n, 8)}`;
  const wordsOf = (t, c) => SAID[`${t}.${c.c}`] || (c.ty !== 'text' ? [] : [...(c.rule || '').matchAll(/'([^']*)'::text/g)].map((m) => m[1]).filter((w) => /^[a-z_ ]+$/i.test(w)));
  const ids = {};
  for (const t of names) {
    const many = Math.max(1, ...all[t].map((c) => wordsOf(t, c).length));
    for (let n = 0; n < many; n++) {
      const row = {};
      for (const c of all[t]) {
        const v = c.gen ? undefined : value(c, { shop, t, n, words: wordsOf(t, c), idOf, names });
        if (v !== undefined) row[c.c] = v;
      }
      const k = Object.keys(row);
      const r = await db.query(`insert into public.${t} (${k.map((x) => `"${x}"`)}) overriding system value values (${k.map((_, i) => `$${i + 1}`)}) on conflict do nothing`, k.map((x) => row[x]));
      if (r.affectedRows && typeof row.id === 'string') (ids[t] ||= []).push(row.id);
    }
  }
  return ids;
}

/** Both shops, full of rows. */
export async function seed() {
  const all = await tables();
  await db.exec('set session_replication_role = replica');
  for (const r of await rows("select conrelid::regclass::text t, conname n from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace and conrelid <> 0")) {
    await db.exec(`alter table ${r.t} drop constraint "${r.n}"`);
  }
  for (const s of Object.values(SHOPS)) {
    await db.query("insert into public.stores (slug, config, pin, owner_phone) values ($1, $2, encode(extensions.digest('snq1_' || $3::text, 'sha256'), 'hex'), $4)",
      [s.slug, JSON.stringify(CONFIG(s)), s.pin, s.phone]);
  }
  const ids = { a: await fill(all, SHOPS.a), b: await fill(all, SHOPS.b) };
  await db.exec('set session_replication_role = origin');
  // Notes every write that touches, or points at, a row of shop B.
  await db.exec(`create schema test; grant usage on schema test to public;
    create function test.hit() returns trigger language plpgsql as $$
    declare o text := case when tg_op <> 'INSERT' then to_jsonb(old)::text end; n text := case when tg_op <> 'DELETE' then to_jsonb(new)::text end;
    begin
      if concat(o, n) ~ 'bbbbbbbb-|"shop-b"|BSECRET' then perform set_config('test.hit', concat(current_setting('test.hit', true), lower(tg_op), ' ', tg_table_name, '; '), true); end if;
      return null;
    end $$;`);
  for (const t of Object.keys(all)) await db.exec(`create trigger zz_test_hit after insert or update or delete on public.${t} for each row execute function test.hit()`);
  return ids;
}

export const signIn = async (s) => (await one('select public.store_login($1, $2) r', [s.slug, s.pin])).r.token;

/** Runs one statement as a browser role, and takes it all back. */
export async function as(role, sql, args = [], user = '') {
  await db.exec(`begin; select set_config('test.hit', '', true), set_config('request.jwt.claim.sub', '${user}', true); set local role ${role}`);
  try {
    const r = await db.query(sql, args);
    const hit = (await one("select current_setting('test.hit', true) h")).h || '';
    return { out: JSON.stringify(r.rows), rows: r.rows, n: r.affectedRows, hit };
  } catch (e) { return { err: e.message, code: e.code, out: '', rows: [], hit: '' }; }
  finally { await db.exec('rollback'); }
}
