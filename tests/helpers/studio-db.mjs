// The App store's database with the PocketLink team on it: an owner, an admin, a
// finance person, a viewer, a caller and somebody who left. Everything in memory.
import { db, one, setUp2, read } from './app-store-db.mjs';
import { fnOf } from './svc-db.mjs';

export const WHO = Object.fromEntries(['owner', 'admin', 'finance', 'viewer', 'caller', 'left', 'stranger'].map((k, i) => [k, `00000000-0000-4000-8000-00000000000${i + 1}`]));

export async function setUp3() {
  await setUp2();
  await db.exec(`create table auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table public.admin_team (user_id uuid primary key, name text, role text, active boolean default true);
create table public.sales_staff (user_id uuid primary key, name text, role text, active boolean default true);
create table public.admin_audit (id bigserial);`);
  for (const [k, id] of Object.entries(WHO)) await db.query('insert into auth.users values ($1, $2)', [id, `${k}@example.com`]);
  for (const k of ['owner', 'admin', 'finance', 'viewer']) await db.query('insert into public.admin_team values ($1, $2, $3)', [WHO[k], `The ${k}`, k]);
  await db.query('insert into public.sales_staff values ($1, $2, $3, true), ($4, $5, $3, false)', [WHO.caller, 'The caller', 'caller', WHO.left, 'Who left']);
  for (const f of ['admin_role', 'admin_mfa_ok']) await db.exec(fnOf('admin-part1-forward.sql', f));
  for (const s of ['showme', 'hotel-demo']) await db.query("insert into public.stores (slug, config, pin) select $1, config || jsonb_build_object('businessName', $1::text), pin from public.stores where slug = $2", [s, s === 'showme' ? 'jeweller' : 'rooms']);
  await db.exec(read('studio-1-forward.sql')); await db.exec(read('studio-1-forward.sql'));
}

/** Calls a function as one of the team, signed in with (or without) the 2-step code. */
export async function as(who, fn, args = {}, aal = 'aal2') {
  const k = Object.keys(args);
  await db.query("select set_config('test.uid', $1, false), set_config('request.jwt.claims', $2, false)", [WHO[who] || '', JSON.stringify({ aal })]);
  await db.exec(`set role ${who ? 'authenticated' : 'anon'}`);
  try { return (await one(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, k.map((x) => (args[x] && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x])))).r; }
  catch (e) { return { ERROR: e.message }; } finally { await db.exec("reset role; select set_config('test.uid', '', false), set_config('request.jwt.claims', '', false)"); }
}
