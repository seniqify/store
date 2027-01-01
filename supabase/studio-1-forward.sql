-- ===========================================================================
--  PocketLink Studio, part 1 (studio.pocketlink.store)  --  FORWARD
--  (founder, 2027-01-01: "build it on studio.pocketlink.store")
--  Run after app-store-2-forward.sql and the admin and CRM files.
--
--  The PocketLink team makes App store themes here. A theme is data (colours,
--  letters, which sections: src/looks/design.mjs), never code.
--
--   1. studio_people: who of the team may make themes. Owner and Admin always
--      may. Being on this list opens Studio and nothing else: it is not an
--      Admin role, so it gives no shop, no money and no salary.
--   2. studio_themes: the draft everybody works on, and the live version that
--      shops get. Two people cannot overwrite each other (rev).
--   3. studio_versions: what was kept on the way, and every version sold.
--   4. studio_tests: a draft worn by one of PocketLink's own shops. Taking it
--      off puts back what that shop wore before.
--   5. app_store gives Studio themes their design; app_store_look writes the
--      design into the shop's settings with its version number, so a later
--      change in Studio never changes a shop by itself.
--
--  Everything a person does here is in the Admin audit log.
--  Safe to run again. Check: studio-1-verify.sql. Undo: studio-1-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_missing text;
begin
  select string_agg(f, ', ') into v_missing
    from unnest(array['public.app_store(text,text)', 'public.app_store_look(text,text,jsonb)', 'public.app_store_sort(jsonb)', 'public.stores_look_guard()',
                      'public.admin_role()', 'public.admin_mfa_ok()', 'public.admin_log(text,text,text,jsonb,jsonb,text)',
                      'public.verify_store_pin(text,text)', 'public.dine_refused()']) f
   where to_regprocedure(f) is null;
  if v_missing is not null or to_regclass('public.sales_staff') is null or to_regclass('public.admin_team') is null or to_regclass('public.admin_audit') is null then
    raise exception 'preflight: missing % - nothing changed', coalesce(v_missing, 'the admin or CRM tables');
  end if;
end;
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Tables: closed to the browser, only the functions below touch them
-- ---------------------------------------------------------------------------
create table if not exists public.studio_people (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  added_by uuid
);

create table if not exists public.studio_themes (
  id         text primary key check (id ~ '^st-[a-z0-9]{6,20}$'),
  draft      jsonb not null check (jsonb_typeof(draft) = 'object' and length(draft::text) <= 20000),
  rev        integer not null default 1,
  draft_at   timestamptz not null default now(),
  draft_by   uuid,
  live       jsonb check (live is null or jsonb_typeof(live) = 'object'),
  version    integer not null default 0,
  live_at    timestamptz,
  live_by    uuid,
  created_at timestamptz not null default now(),
  created_by uuid
);

create table if not exists public.studio_versions (
  id       bigint generated always as identity primary key,
  theme_id text not null references public.studio_themes (id) on delete cascade,
  kind     text not null check (kind in ('kept', 'live')),
  version  integer,
  label    text not null default '' check (length(label) <= 80),
  data     jsonb not null,
  at       timestamptz not null default now(),
  by_user  uuid
);
create index if not exists studio_versions_theme on public.studio_versions (theme_id, id desc);

create table if not exists public.studio_tests (
  store_slug text primary key references public.stores (slug) on update cascade on delete cascade,
  theme_id   text not null references public.studio_themes (id),
  was        jsonb,
  since      timestamptz not null default now(),
  by_user    uuid
);

alter table public.studio_people enable row level security;
alter table public.studio_themes enable row level security;
alter table public.studio_versions enable row level security;
alter table public.studio_tests enable row level security;
revoke all on public.studio_people, public.studio_themes, public.studio_versions, public.studio_tests from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Who may do what: make themes, sell them, choose the people
-- ---------------------------------------------------------------------------
create or replace function public.studio_listed()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce(public.admin_role() in ('owner', 'admin'), false)
      or exists (select 1 from public.studio_people p
                  where p.user_id = auth.uid()
                    and (exists (select 1 from public.sales_staff s where s.user_id = p.user_id and s.active)
                      or exists (select 1 from public.admin_team t where t.user_id = p.user_id and t.active)))
$fn$;

create or replace function public.studio_can(p_what text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.admin_mfa_ok() and public.studio_listed() and case p_what
    when 'make'   then true
    when 'sell'   then coalesce(public.admin_role() in ('owner', 'admin', 'finance'), false)
    when 'people' then coalesce(public.admin_role() in ('owner', 'admin'), false)
    else false end
$fn$;

create or replace function public.studio_require(p_what text)
returns void
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.studio_listed() then
    raise exception 'not on the Studio team' using errcode = '42501';
  end if;
  if not public.admin_mfa_ok() then
    raise exception '2-step sign-in needed' using errcode = '42501';
  end if;
  if not public.studio_can(p_what) then
    raise exception 'only an Owner or Admin can do this' using errcode = '42501';
  end if;
end;
$fn$;

create or replace function public.studio_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce((select t.name from public.admin_team t where t.user_id = p_user), (select s.name from public.sales_staff s where s.user_id = p_user))
$fn$;

-- Who am I (works before the 2-step code, so the sign-in knows what to ask).
create or replace function public.studio_me()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when public.studio_listed() then jsonb_build_object(
    'user_id', auth.uid(), 'name', public.studio_name(auth.uid()), 'mfa', public.admin_mfa_ok(),
    'sell', public.studio_can('sell'), 'people', public.studio_can('people')) end
$fn$;

create or replace function public.studio_people_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.studio_require('people');
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', x.user_id, 'name', x.name, 'job', x.job, 'always', x.always,
                                        'on', x.always or exists (select 1 from public.studio_people p where p.user_id = x.user_id))
                     order by x.always desc, x.name)
      from (
        select t.user_id, t.name, t.role as job, t.role in ('owner', 'admin') as always from public.admin_team t where t.active
        union all
        select s.user_id, s.name, s.role, false from public.sales_staff s
         where s.active and not exists (select 1 from public.admin_team t where t.user_id = s.user_id and t.active)) x), '[]'::jsonb);
end;
$fn$;

create or replace function public.studio_people_set(p_user uuid, p_on boolean)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.studio_require('people');
  if not exists (select 1 from public.sales_staff s where s.user_id = p_user and s.active)
     and not exists (select 1 from public.admin_team t where t.user_id = p_user and t.active) then
    raise exception 'not on the team' using errcode = 'P0002';
  end if;
  if coalesce(p_on, false) then
    insert into public.studio_people (user_id, added_by) values (p_user, auth.uid()) on conflict (user_id) do nothing;
  else
    delete from public.studio_people where user_id = p_user;
  end if;
  perform public.admin_log('studio_person', 'person', coalesce(public.studio_name(p_user), p_user::text), null, jsonb_build_object('studio', coalesce(p_on, false)), null);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Drafts
-- ---------------------------------------------------------------------------
-- The words and the design of a theme, each one checked. The page checks the
-- design again, word by word, before it draws anything (cleanDesign).
create or replace function public.studio_clean(p_data jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  d      jsonb := p_data -> 'd';
  v_hex  constant text := '^#[0-9a-fA-F]{6}$';
  v_give jsonb;
  w      text[] := '{}';
  k      record;
begin
  if jsonb_typeof(d) is distinct from 'object' or length(d::text) > 12000 or d::text ~ '[<>]'
     or exists (select 1 from unnest(array['br', 'ac', 'bg', 'sf', 'ink']) c where coalesce(d -> 'c' ->> c, '') !~ v_hex)
     or coalesce(d ->> 'font', '') !~ '^[A-Za-z0-9+:;,.@&=]{2,255}$' or coalesce(d ->> 'base', '') !~ '^[a-z]{0,20}$' then
    raise exception 'this design is not complete' using errcode = '22023';
  end if;
  for k in select * from (values ('name', 40), ('suits', 60), ('line', 80), ('about', 400), ('match', 300)) x(key, most) loop
    w := w || left(btrim(regexp_replace(translate(coalesce(p_data ->> k.key, ''), '<>', ''), '\s+', ' ', 'g')), k.most);
  end loop;
  select coalesce(jsonb_agg(g.t order by g.ord), '[]'::jsonb) into v_give from (
    select left(btrim(regexp_replace(translate(e.value, '<>', ''), '\s+', ' ', 'g')), 80) as t, e.ord
      from jsonb_array_elements_text(case when jsonb_typeof(p_data -> 'gives') = 'array' then p_data -> 'gives' else '[]'::jsonb end) with ordinality e(value, ord)
     where btrim(e.value) <> '' order by e.ord limit 5) g;
  return jsonb_build_object('name', coalesce(nullif(w[1], ''), 'New theme'), 'suits', w[2], 'line', w[3], 'about', w[4], 'match', w[5], 'gives', v_give, 'd', d);
end;
$fn$;

-- Which shops can wear it: those of the ready theme it is made from; a theme with a page of its own is for product shops.
create or replace function public.studio_fits(p_data jsonb)
returns text[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_base text := coalesce(p_data -> 'd' ->> 'base', '');
  v_fits text[];
begin
  if v_base = '' then
    return array['product'];
  end if;
  select i.fits into v_fits from public.store_items i where i.id = v_base and i.kind = 'theme';
  if not found then
    raise exception 'the theme this one is made from is not in the store' using errcode = '22023';
  end if;
  return v_fits;
end;
$fn$;

-- PocketLink's own shops a draft may be tried on. A new theme meets nobody else before it is sold.
create or replace function public.studio_shops()
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select array['showme', 'hotel-demo', 'salon-demo', 'homeservice-demo', 'decorator-demo']
$fn$;

create or replace function public.studio_row(t public.studio_themes)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
    'id', t.id, 'draft', t.draft, 'rev', t.rev, 'at', t.draft_at, 'by', public.studio_name(t.draft_by),
    'version', t.version, 'live_at', t.live_at, 'changed', t.version > 0 and t.live is distinct from t.draft,
    'price', i.price_paise, 'on_sale', coalesce(i.on_sale, false),
    'sold', (select count(*) from public.store_item_orders o where o.item_id = t.id and o.status = 'paid'),
    'tests', coalesce((select jsonb_agg(jsonb_build_object('slug', x.store_slug, 'since', x.since,
                                                           'same', s.config #> '{theme,look,d}' is not distinct from t.draft -> 'd') order by x.store_slug)
                         from public.studio_tests x join public.stores s on s.slug = x.store_slug
                        where x.theme_id = t.id and s.config #>> '{theme,look,id}' = t.id), '[]'::jsonb))
    from (select 1) one left join public.store_items i on i.id = t.id
$fn$;

create or replace function public.studio_home()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.studio_require('make');
  return jsonb_build_object('themes', coalesce((select jsonb_agg(public.studio_row(t) order by t.draft_at desc) from public.studio_themes t), '[]'::jsonb));
end;
$fn$;

create or replace function public.studio_open(p_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.studio_themes;
begin
  perform public.studio_require('make');
  select * into v_row from public.studio_themes where id = p_id;
  if not found then
    return null;
  end if;
  return public.studio_row(v_row) || jsonb_build_object(
    'shops', (select jsonb_agg(jsonb_build_object('slug', s.slug, 'name', s.config ->> 'businessName') order by array_position(public.studio_shops(), s.slug))
                from public.stores s where s.slug = any (public.studio_shops()) and public.app_store_sort(s.config) = any (public.studio_fits(v_row.draft))),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'kind', v.kind, 'version', v.version, 'label', v.label, 'at', v.at, 'by', public.studio_name(v.by_user), 'data', v.data) order by v.id desc)
                            from (select * from public.studio_versions where theme_id = p_id order by id desc limit 40) v), '[]'::jsonb));
end;
$fn$;

-- p_rev: the one that was opened (0 for a new theme). Somebody saved since then: nothing is written.
create or replace function public.studio_save(p_id text, p_rev integer, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row  public.studio_themes;
  v_data jsonb := public.studio_clean(p_data);
begin
  perform public.studio_require('make');
  perform public.studio_fits(v_data);
  if coalesce(p_rev, 0) = 0 then
    insert into public.studio_themes (id, draft, draft_by, created_by) values (p_id, v_data, auth.uid(), auth.uid()) on conflict (id) do nothing returning * into v_row;
    if v_row.id is not null then
      perform public.admin_log('studio_new', 'setting', p_id, null, jsonb_build_object('name', v_data ->> 'name'), null);
      return jsonb_build_object('ok', true, 'rev', v_row.rev);
    end if;
  end if;
  select * into v_row from public.studio_themes where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'why', 'gone');
  end if;
  if v_row.rev is distinct from p_rev then
    return jsonb_build_object('ok', false, 'why', 'other', 'by', public.studio_name(v_row.draft_by), 'at', v_row.draft_at);
  end if;
  -- Shops that bought it must still be able to wear it.
  if v_row.version > 0 and public.studio_fits(v_data) <> public.studio_fits(v_row.live) then
    raise exception 'this theme is sold for another kind of shop' using errcode = '22023';
  end if;
  update public.studio_themes set draft = v_data, rev = rev + 1, draft_at = now(), draft_by = auth.uid() where id = p_id returning * into v_row;
  return jsonb_build_object('ok', true, 'rev', v_row.rev);
end;
$fn$;

create or replace function public.studio_keep(p_id text, p_label text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.studio_require('make');
  insert into public.studio_versions (theme_id, kind, label, data, by_user)
  select t.id, 'kept', left(btrim(coalesce(p_label, '')), 80), t.draft, auth.uid() from public.studio_themes t where t.id = p_id;
  -- The 40 newest stay; every version that was sold stays for ever.
  delete from public.studio_versions v where v.theme_id = p_id and v.kind = 'kept'
     and v.id not in (select k.id from public.studio_versions k where k.theme_id = p_id and k.kind = 'kept' order by k.id desc limit 40);
  return public.studio_open(p_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. On one of PocketLink's own shops, and off again
-- ---------------------------------------------------------------------------
create or replace function public.studio_test(p_id text, p_slug text, p_on boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row    public.studio_themes;
  v_config jsonb;
  v_theme  jsonb;
  v_look   jsonb;
  v_test   public.studio_tests;
begin
  perform public.studio_require('make');
  if p_slug is null or not p_slug = any (public.studio_shops()) then
    raise exception 'a draft goes only on PocketLink''s own shops' using errcode = '42501';
  end if;
  select * into v_row from public.studio_themes where id = p_id;
  if not found then
    raise exception 'this theme is gone' using errcode = 'P0002';
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found then
    raise exception 'this shop is gone' using errcode = 'P0002';
  end if;
  v_theme := case when jsonb_typeof(v_config -> 'theme') = 'object' then v_config -> 'theme' else '{}'::jsonb end;
  v_look := v_theme -> 'look';
  select * into v_test from public.studio_tests where store_slug = p_slug;
  -- A test that the shop itself took off is over.
  if v_test.store_slug is not null and v_look ->> 'id' is distinct from v_test.theme_id then
    delete from public.studio_tests where store_slug = p_slug;
    v_test := null;
  end if;

  if coalesce(p_on, false) then
    if not public.app_store_sort(v_config) = any (public.studio_fits(v_row.draft)) then
      raise exception 'this theme is for another kind of shop' using errcode = '22023';
    end if;
    insert into public.studio_tests (store_slug, theme_id, was, by_user) values (p_slug, p_id, v_look, auth.uid())
    on conflict (store_slug) do update set theme_id = excluded.theme_id, since = now(), by_user = excluded.by_user;
    v_theme := v_theme || jsonb_build_object('look', jsonb_build_object('id', p_id, 'test', true, 'name', v_row.draft ->> 'name', 'd', v_row.draft -> 'd'));
  elsif v_test.theme_id is distinct from p_id then
    return public.studio_open(p_id);
  else
    v_theme := case when v_test.was is null then v_theme - 'look' else v_theme || jsonb_build_object('look', v_test.was) end;
    delete from public.studio_tests where store_slug = p_slug;
  end if;

  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('theme', v_theme), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  perform public.admin_log('studio_test', 'store', p_slug, null, jsonb_build_object('theme', v_row.draft ->> 'name', 'on', coalesce(p_on, false)), null);
  return public.studio_open(p_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Into the App store: the draft becomes the next version
-- ---------------------------------------------------------------------------
create or replace function public.studio_sell(p_id text, p_rev integer, p_price_paise integer, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row  public.studio_themes;
  v_fits text[];
  v_was  public.store_items;
begin
  perform public.studio_require('sell');
  if p_price_paise is null or p_price_paise < 100 or p_price_paise > 10000000 or p_price_paise % 100 <> 0 then
    raise exception 'write a price of Rs 1 or more, in whole rupees: nothing in the App store is free' using errcode = '22023';
  end if;
  select * into v_row from public.studio_themes where id = p_id for update;
  if not found then
    raise exception 'this theme is gone' using errcode = 'P0002';
  end if;
  if v_row.rev is distinct from p_rev then
    return jsonb_build_object('ok', false, 'why', 'other', 'by', public.studio_name(v_row.draft_by), 'at', v_row.draft_at);
  end if;
  if length(v_row.draft ->> 'name') < 2 or v_row.draft ->> 'name' = 'New theme' or length(v_row.draft ->> 'suits') < 3 or length(v_row.draft ->> 'about') < 20 or jsonb_array_length(v_row.draft -> 'gives') < 2 then
    raise exception 'write its name, who it is for, what it is and two things a shop gets' using errcode = '22023';
  end if;
  v_fits := public.studio_fits(v_row.draft);
  select * into v_was from public.store_items where id = p_id;
  update public.studio_themes set live = draft, version = version + 1, live_at = now(), live_by = auth.uid() where id = p_id returning * into v_row;
  insert into public.studio_versions (theme_id, kind, version, data, by_user) values (p_id, 'live', v_row.version, v_row.live, auth.uid());
  insert into public.store_items (id, kind, name, price_paise, on_sale, sort, fits)
  values (p_id, 'theme', v_row.draft ->> 'name', p_price_paise, true, case when 'service' = any (v_fits) then 230 when 'hotel' = any (v_fits) then 340 else 130 end, v_fits)
  on conflict (id) do update set name = excluded.name, price_paise = excluded.price_paise, on_sale = true, updated_at = now();
  perform public.admin_log('studio_sell', 'setting', p_id,
    case when v_was.id is null then null else jsonb_build_object('name', v_was.name, 'price', v_was.price_paise / 100, 'on_sale', v_was.on_sale) end,
    jsonb_build_object('name', v_row.draft ->> 'name', 'version', v_row.version, 'price', p_price_paise / 100, 'on_sale', true), p_reason);
  return jsonb_build_object('ok', true, 'theme', public.studio_open(p_id));
end;
$fn$;

-- Off the shelf: nobody new can buy it. Who bought it keeps it.
create or replace function public.studio_off(p_id text, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.studio_require('sell');
  update public.store_items set on_sale = false, updated_at = now() where id = p_id and exists (select 1 from public.studio_themes t where t.id = p_id);
  perform public.admin_log('studio_off', 'setting', p_id, null, jsonb_build_object('on_sale', false), p_reason);
  return public.studio_open(p_id);
end;
$fn$;

-- Only a theme no shop ever paid for or wears can be thrown away.
create or replace function public.studio_delete(p_id text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row public.studio_themes;
begin
  perform public.studio_require('make');
  select * into v_row from public.studio_themes where id = p_id for update;
  if not found then
    return;
  end if;
  if v_row.version > 0 then
    perform public.studio_require('sell');
  end if;
  if exists (select 1 from public.store_item_orders o where o.item_id = p_id) or exists (select 1 from public.store_item_owned o where o.item_id = p_id) then
    raise exception 'a shop has bought this theme or is paying for it: take it out of the store instead' using errcode = '22023';
  end if;
  if exists (select 1 from public.studio_tests x join public.stores s on s.slug = x.store_slug where x.theme_id = p_id and s.config #>> '{theme,look,id}' = p_id) then
    raise exception 'one of our shops is wearing it: take it off there first' using errcode = '22023';
  end if;
  delete from public.studio_tests where theme_id = p_id;
  delete from public.store_items where id = p_id;
  delete from public.studio_themes where id = p_id;
  perform public.admin_log('studio_delete', 'setting', p_id, jsonb_build_object('name', v_row.draft ->> 'name', 'version', v_row.version, 'd', v_row.draft -> 'd'), null, null);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. The App store knows Studio themes. Both functions are those of
--    app-store-2-forward.sql with the lines about Studio added.
-- ---------------------------------------------------------------------------
create or replace function public.app_store(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_sort   text;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug;
  v_sort := public.app_store_sort(v_config);
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'name', i.name, 'price', i.price_paise,
                                          'on_sale', i.on_sale and v_sort = any (i.fits), 'bought', o.got_at, 'paid', o.amount_paise)
                       -- Made in Studio: its words and its design, as sold now.
                       || case when t.live is null then '{}'::jsonb else jsonb_build_object('theme', t.live || jsonb_build_object('v', t.version)) end
                       order by i.sort, i.id)
        from public.store_items i
        left join public.store_item_owned o on o.item_id = i.id and o.store_slug = p_slug
        left join public.studio_themes t on t.id = i.id
       where (i.on_sale and v_sort = any (i.fits)) or o.item_id is not null), '[]'::jsonb),
    'waiting', (select count(*) from public.store_item_orders w
                 where w.store_slug = p_slug and w.status = 'created' and w.created_at > now() - interval '7 days'),
    'look', v_config #> '{theme,look}',
    'apps', coalesce(v_config -> 'apps', '{}'::jsonb),
    -- The owner's own secret addresses, and how the sending goes.
    'out', coalesce((
      select jsonb_object_agg(p.item_id, jsonb_build_object('url', p.url, 'on', p.on_now,
               'sent', (select count(*) from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id and x.state = 'sent' and x.order_id is not null),
               'failed', (select count(*) from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id and x.state = 'failed' and x.created_at > now() - interval '7 days'),
               'last', (select jsonb_build_object('at', coalesce(x.done_at, x.created_at), 'state', x.state, 'status', x.last_status, 'tries', x.tries, 'test', x.order_id is null)
                          from public.store_order_out x where x.store_slug = p_slug and x.item_id = p.item_id order by x.id desc limit 1)))
        from public.store_item_private p where p.store_slug = p_slug), '{}'::jsonb));
end;
$fn$;

create or replace function public.app_store_look(p_slug text, p_hashed_pin text, p_look jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_theme  jsonb;
  v_look   jsonb;
  v_fits   text[];
  v_made   jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found or jsonb_typeof(v_config) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'why', 'shop');
  end if;
  v_theme := case when jsonb_typeof(v_config -> 'theme') = 'object' then v_config -> 'theme' else '{}'::jsonb end;

  if p_look is null or jsonb_typeof(p_look) = 'null' then
    v_theme := v_theme - 'look';
  else
    select i.fits into v_fits from public.store_item_owned o join public.store_items i on i.id = o.item_id and i.kind = 'theme'
     where o.store_slug = p_slug and o.item_id = p_look ->> 'id';
    if not found then
      return jsonb_build_object('ok', false, 'why', 'buy');
    end if;
    if not public.app_store_sort(v_config) = any (v_fits) then
      return jsonb_build_object('ok', false, 'why', 'type');
    end if;
    v_look := jsonb_strip_nulls(jsonb_build_object(
      'id',    p_look ->> 'id',
      'title', nullif(left(btrim(regexp_replace(coalesce(p_look ->> 'title', ''), '\s+', ' ', 'g')), 80), ''),
      'photo', nullif(left(btrim(coalesce(p_look ->> 'photo', '')), 80), ''),
      'color', case when p_look ->> 'color' = 'shop' then 'shop' end));
    -- Made in Studio: the shop keeps this version until its owner takes a newer one.
    select jsonb_build_object('v', t.version, 'name', t.live ->> 'name', 'd', t.live -> 'd') into v_made from public.studio_themes t where t.id = p_look ->> 'id' and t.live is not null;
    v_look := v_look || coalesce(v_made, '{}'::jsonb);
    v_theme := v_theme || jsonb_build_object('look', v_look);
  end if;

  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('theme', v_theme), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  return jsonb_build_object('ok', true, 'look', v_look);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.studio_listed(), public.studio_can(text), public.studio_require(text), public.studio_name(uuid), public.studio_clean(jsonb), public.studio_fits(jsonb),
  public.studio_shops(), public.studio_row(public.studio_themes), public.studio_me(), public.studio_people_list(), public.studio_people_set(uuid, boolean), public.studio_home(), public.studio_open(text),
  public.studio_save(text, integer, jsonb), public.studio_keep(text, text), public.studio_test(text, text, boolean), public.studio_sell(text, integer, integer, text),
  public.studio_off(text, text), public.studio_delete(text) from public, anon, authenticated;
grant execute on function public.studio_me(), public.studio_people_list(), public.studio_people_set(uuid, boolean), public.studio_home(), public.studio_open(text),
  public.studio_save(text, integer, jsonb), public.studio_keep(text, text), public.studio_test(text, text, boolean), public.studio_sell(text, integer, integer, text),
  public.studio_off(text, text), public.studio_delete(text) to authenticated;

commit;
