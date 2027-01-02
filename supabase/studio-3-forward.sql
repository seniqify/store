-- ===========================================================================
--  PocketLink Studio, parts 3 and 4  --  FORWARD
--  (founder, 2027-01-02: "first you make the full part 3 and part 4")
--  Run after studio-2-forward.sql.
--
--  A theme can now have rows and columns, a free canvas, its own product page,
--  popups and banners with days. That is all data in the design. New here:
--
--   1. A design may be longer: 80,000 characters for a theme (it was 40,000),
--      40,000 for a widget.
--   2. Widgets made in Studio. A widget is a design too, with an id of its own
--      (sw-...) in the same table, so drafts, kept versions, selling and
--      deleting work as they do for a theme. Its design says for which shops it
--      is (d.fits) and where it stands (d.wid).
--   3. studio_widget_tests: a draft of a widget on one of PocketLink's own
--      shops. A shop can test several widgets at the same time, next to a theme.
--   4. app_store gives Studio widgets their design (made); app_store_app writes
--      the design into the shop's settings (config.apps) with its version, so a
--      later change in Studio never changes a shop by itself.
--
--  Everything a person does here is in the Admin audit log.
--  Safe to run again. Check: studio-3-verify.sql. Undo: studio-3-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_missing text;
begin
  select string_agg(f, ', ') into v_missing
    from unnest(array['public.studio_me()', 'public.studio_require(text)', 'public.studio_clean(jsonb)', 'public.studio_fits(jsonb)', 'public.studio_shops()',
                      'public.studio_open(text)', 'public.studio_photo_ok(text,text)', 'public.app_store_app(text,text,text,jsonb)', 'public.app_store(text,text)',
                      'public.app_store_sort(jsonb)', 'public.app_store_url_ok(text,text)', 'public.verify_store_pin(text,text)', 'public.dine_refused()']) f
   where to_regprocedure(f) is null;
  if v_missing is not null or to_regclass('public.studio_themes') is null or to_regclass('public.store_item_private') is null then
    raise exception 'preflight: missing % - nothing changed', coalesce(v_missing, 'the Studio or App store tables');
  end if;
  if exists (select 1 from public.studio_themes t where t.id !~ '^s[tw]-[a-z0-9]{6,20}$') then
    raise exception 'preflight: a theme has an id of another kind - nothing changed';
  end if;
end;
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Longer designs, and widgets beside the themes
-- ---------------------------------------------------------------------------
alter table public.studio_themes drop constraint if exists studio_themes_id_check;
alter table public.studio_themes add constraint studio_themes_id_check check (id ~ '^s[tw]-[a-z0-9]{6,20}$');
alter table public.studio_themes drop constraint if exists studio_themes_draft_check;
alter table public.studio_themes add constraint studio_themes_draft_check check (jsonb_typeof(draft) = 'object' and length(draft::text) <= 110000);

create table if not exists public.studio_widget_tests (
  store_slug text not null references public.stores (slug) on update cascade on delete cascade,
  widget_id  text not null references public.studio_themes (id),
  was        jsonb,
  since      timestamptz not null default now(),
  by_user    uuid,
  primary key (store_slug, widget_id)
);
alter table public.studio_widget_tests enable row level security;
revoke all on public.studio_widget_tests from public, anon, authenticated;

-- The words and the design, each one checked. A theme brings its colours and its
-- letters; a widget brings where it stands and for which shops, and takes the
-- colours of the shop. The page checks the design again, word by word, before it
-- draws anything (cleanDesign and cleanWidget).
create or replace function public.studio_clean(p_data jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  d      jsonb := p_data -> 'd';
  v_hex  constant text := '^#[0-9a-fA-F]{6}$';
  v_wid  text := p_data #>> '{d,wid}';
  v_give jsonb;
  w      text[] := '{}';
  k      record;
begin
  if length(d::text) > (case when v_wid is null then 80000 else 40000 end) then
    raise exception 'this design is too long' using errcode = '22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object' or d::text ~ '[<>]' then
    raise exception 'this design is not complete' using errcode = '22023';
  end if;
  if v_wid is not null then
    if v_wid not in ('page', 'product', 'pop', 'bar') or jsonb_typeof(d -> 'fits') is distinct from 'array' or jsonb_array_length(d -> 'fits') = 0
       or exists (select 1 from jsonb_array_elements(d -> 'fits') f where coalesce(f #>> '{}', '') not in ('product', 'service', 'hotel', 'restaurant'))
       or (v_wid = 'product' and d -> 'fits' <> '["product"]'::jsonb)
       or jsonb_typeof(d -> case v_wid when 'pop' then 'po' when 'bar' then 'ba' else 'top' end) is distinct from 'array' then
      raise exception 'this design is not complete' using errcode = '22023';
    end if;
  elsif exists (select 1 from unnest(array['br', 'ac', 'bg', 'sf', 'ink']) c where coalesce(d -> 'c' ->> c, '') !~ v_hex)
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
  return jsonb_build_object('name', coalesce(nullif(w[1], ''), case when v_wid is null then 'New theme' else 'New widget' end), 'suits', w[2], 'line', w[3], 'about', w[4], 'match', w[5], 'gives', v_give, 'd', d);
end;
$fn$;

-- For which shops: a widget says it itself; a service shop without bookings has
-- the widgets of services too. A theme follows the ready page it is made from.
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
  if p_data #>> '{d,wid}' is not null then
    select array_agg(x.k order by x.ord) into v_fits
      from unnest(array['product', 'restaurant', 'hotel', 'service', 'service-plain']) with ordinality x(k, ord)
     where p_data #> '{d,fits}' ? case when x.k = 'service-plain' then 'service' else x.k end;
    return v_fits;
  end if;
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

-- On which of our shops it is being tested now. A test the shop itself took off,
-- or bought and switched on since, is over.
create or replace function public.studio_tests_of(t public.studio_themes)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'since', x.since, 'same', x.same) order by x.slug), '[]'::jsonb) from (
    select a.store_slug as slug, a.since, s.config #> '{theme,look,d}' is not distinct from t.draft -> 'd' as same
      from public.studio_tests a join public.stores s on s.slug = a.store_slug
     where a.theme_id = t.id and s.config #>> '{theme,look,id}' = t.id
    union all
    select b.store_slug, b.since, s.config #> array['apps', t.id, 'd'] is not distinct from t.draft -> 'd'
      from public.studio_widget_tests b join public.stores s on s.slug = b.store_slug
     where b.widget_id = t.id and s.config #>> array['apps', t.id, 'test'] = 'true') x
$fn$;

-- As in part 1; only the tests come from studio_tests_of now.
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
    'tests', public.studio_tests_of(t))
    from (select 1) one left join public.store_items i on i.id = t.id
$fn$;

-- p_rev: the one that was opened (0 for a new one). Somebody saved since then: nothing is written.
create or replace function public.studio_save(p_id text, p_rev integer, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row    public.studio_themes;
  v_data   jsonb := public.studio_clean(p_data);
  v_widget boolean := v_data #>> '{d,wid}' is not null;
begin
  perform public.studio_require('make');
  perform public.studio_fits(v_data);
  if coalesce(p_id, '') not like (case when v_widget then 'sw-%' else 'st-%' end) then
    raise exception 'a theme stays a theme and a widget stays a widget' using errcode = '22023';
  end if;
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
  -- Shops that bought it must still be able to have it: a widget may come to more kinds of shops, never to fewer.
  if v_row.version > 0 then
    if not v_widget and public.studio_fits(v_data) <> public.studio_fits(v_row.live) then
      raise exception 'this theme is sold for another kind of shop' using errcode = '22023';
    end if;
    if v_widget and (not public.studio_fits(v_row.live) <@ public.studio_fits(v_data) or v_row.live #>> '{d,wid}' is distinct from v_data #>> '{d,wid}') then
      raise exception 'this widget is sold already: it can come to more kinds of shops, not to fewer' using errcode = '22023';
    end if;
  end if;
  update public.studio_themes set draft = v_data, rev = rev + 1, draft_at = now(), draft_by = auth.uid() where id = p_id returning * into v_row;
  return jsonb_build_object('ok', true, 'rev', v_row.rev);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. On one of PocketLink's own shops, and off again
-- ---------------------------------------------------------------------------
-- A theme: what the shop wore waits in studio_tests. A widget: what the shop had
-- of it waits in studio_widget_tests; the other widgets are not touched.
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
  v_apps   jsonb;
  v_was    jsonb;
  v_since  timestamptz;
  v_test   public.studio_tests;
begin
  perform public.studio_require('make');
  if p_slug is null or not p_slug = any (public.studio_shops()) then
    raise exception 'a draft goes only on PocketLink''s own shops' using errcode = '42501';
  end if;
  select * into v_row from public.studio_themes where id = p_id;
  if not found then
    raise exception 'it is gone' using errcode = 'P0002';
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found then
    raise exception 'this shop is gone' using errcode = 'P0002';
  end if;
  if coalesce(p_on, false) and not public.app_store_sort(v_config) = any (public.studio_fits(v_row.draft)) then
    raise exception 'it is for another kind of shop' using errcode = '22023';
  end if;

  if v_row.draft #>> '{d,wid}' is not null then
    v_apps := case when jsonb_typeof(v_config -> 'apps') = 'object' then v_config -> 'apps' else '{}'::jsonb end;
    select b.was, b.since into v_was, v_since from public.studio_widget_tests b where b.store_slug = p_slug and b.widget_id = p_id;
    -- A test that is over: what the shop has now is its own.
    if v_since is null or v_apps #>> array[p_id, 'test'] is distinct from 'true' then
      delete from public.studio_widget_tests where store_slug = p_slug and widget_id = p_id;
      v_since := null;
      v_was := case when v_apps #>> array[p_id, 'test'] = 'true' then null else v_apps -> p_id end;
    end if;
    if coalesce(p_on, false) then
      insert into public.studio_widget_tests (store_slug, widget_id, was, by_user) values (p_slug, p_id, v_was, auth.uid())
      on conflict (store_slug, widget_id) do update set since = now(), by_user = excluded.by_user;
      -- The owner's own words stay in it while it is tested.
      v_apps := v_apps || jsonb_build_object(p_id, coalesce(v_was, '{}'::jsonb) - 'v' || jsonb_build_object('on', true, 'test', true, 'name', v_row.draft ->> 'name', 'd', v_row.draft -> 'd'));
    elsif v_since is null then
      return public.studio_open(p_id);
    else
      v_apps := case when v_was is null then v_apps - p_id else v_apps || jsonb_build_object(p_id, v_was) end;
      delete from public.studio_widget_tests where store_slug = p_slug and widget_id = p_id;
    end if;
    v_config := case when v_apps = '{}'::jsonb then v_config - 'apps' else v_config || jsonb_build_object('apps', v_apps) end;
  else
    v_theme := case when jsonb_typeof(v_config -> 'theme') = 'object' then v_config -> 'theme' else '{}'::jsonb end;
    v_look := v_theme -> 'look';
    select * into v_test from public.studio_tests where store_slug = p_slug;
    -- A test that the shop itself took off is over.
    if v_test.store_slug is not null and v_look ->> 'id' is distinct from v_test.theme_id then
      delete from public.studio_tests where store_slug = p_slug;
      v_test := null;
    end if;
    if coalesce(p_on, false) then
      insert into public.studio_tests (store_slug, theme_id, was, by_user) values (p_slug, p_id, v_look, auth.uid())
      on conflict (store_slug) do update set theme_id = excluded.theme_id, since = now(), by_user = excluded.by_user;
      v_theme := v_theme || jsonb_build_object('look', jsonb_build_object('id', p_id, 'test', true, 'name', v_row.draft ->> 'name', 'd', v_row.draft -> 'd'));
    elsif v_test.theme_id is distinct from p_id then
      return public.studio_open(p_id);
    else
      v_theme := case when v_test.was is null then v_theme - 'look' else v_theme || jsonb_build_object('look', v_test.was) end;
      delete from public.studio_tests where store_slug = p_slug;
    end if;
    v_config := v_config || jsonb_build_object('theme', v_theme);
  end if;

  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config, updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  perform public.admin_log('studio_test', 'store', p_slug, null, jsonb_build_object('theme', v_row.draft ->> 'name', 'on', coalesce(p_on, false)), null);
  return public.studio_open(p_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Into the App store, and away
-- ---------------------------------------------------------------------------
-- As in part 1; a widget goes on the shelf of widgets.
create or replace function public.studio_sell(p_id text, p_rev integer, p_price_paise integer, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_row    public.studio_themes;
  v_fits   text[];
  v_was    public.store_items;
  v_widget boolean;
begin
  perform public.studio_require('sell');
  if p_price_paise is null or p_price_paise < 100 or p_price_paise > 10000000 or p_price_paise % 100 <> 0 then
    raise exception 'write a price of Rs 1 or more, in whole rupees: nothing in the App store is free' using errcode = '22023';
  end if;
  select * into v_row from public.studio_themes where id = p_id for update;
  if not found then
    raise exception 'it is gone' using errcode = 'P0002';
  end if;
  if v_row.rev is distinct from p_rev then
    return jsonb_build_object('ok', false, 'why', 'other', 'by', public.studio_name(v_row.draft_by), 'at', v_row.draft_at);
  end if;
  if length(v_row.draft ->> 'name') < 2 or v_row.draft ->> 'name' in ('New theme', 'New widget') or length(v_row.draft ->> 'suits') < 3 or length(v_row.draft ->> 'about') < 20 or jsonb_array_length(v_row.draft -> 'gives') < 2 then
    raise exception 'write its name, who it is for, what it is and two things a shop gets' using errcode = '22023';
  end if;
  v_widget := v_row.draft #>> '{d,wid}' is not null;
  v_fits := public.studio_fits(v_row.draft);
  select * into v_was from public.store_items where id = p_id;
  update public.studio_themes set live = draft, version = version + 1, live_at = now(), live_by = auth.uid() where id = p_id returning * into v_row;
  insert into public.studio_versions (theme_id, kind, version, data, by_user) values (p_id, 'live', v_row.version, v_row.live, auth.uid());
  insert into public.store_items (id, kind, name, price_paise, on_sale, sort, fits)
  values (p_id, case when v_widget then 'widget' else 'theme' end, v_row.draft ->> 'name', p_price_paise, true,
          case when v_widget then 520 when 'service' = any (v_fits) then 230 when 'hotel' = any (v_fits) then 340 else 130 end, v_fits)
  on conflict (id) do update set name = excluded.name, price_paise = excluded.price_paise, on_sale = true, fits = excluded.fits, updated_at = now();
  perform public.admin_log('studio_sell', 'setting', p_id,
    case when v_was.id is null then null else jsonb_build_object('name', v_was.name, 'price', v_was.price_paise / 100, 'on_sale', v_was.on_sale) end,
    jsonb_build_object('name', v_row.draft ->> 'name', 'version', v_row.version, 'price', p_price_paise / 100, 'on_sale', true), p_reason);
  return jsonb_build_object('ok', true, 'theme', public.studio_open(p_id));
end;
$fn$;

-- Only what no shop ever paid for or has on can be thrown away.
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
    raise exception 'a shop has bought it or is paying for it: take it out of the store instead' using errcode = '22023';
  end if;
  if public.studio_tests_of(v_row) <> '[]'::jsonb then
    raise exception 'one of our shops has it on: take it off there first' using errcode = '22023';
  end if;
  delete from public.studio_tests where theme_id = p_id;
  delete from public.studio_widget_tests where widget_id = p_id;
  delete from public.store_items where id = p_id;
  delete from public.studio_themes where id = p_id;
  perform public.admin_log('studio_delete', 'setting', p_id, jsonb_build_object('name', v_row.draft ->> 'name', 'version', v_row.version, 'd', v_row.draft -> 'd'), null, null);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. The App store: Studio widgets, sold and switched on
-- ---------------------------------------------------------------------------
-- As in studio-1-forward.sql; a widget's design comes as "made".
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
                       || case when t.live is null then '{}'::jsonb else jsonb_build_object(case when i.kind = 'widget' then 'made' else 'theme' end, t.live || jsonb_build_object('v', t.version)) end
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

-- As in app-store-2-forward.sql. New: for a widget made in Studio only the owner's
-- words, days and place are taken from the page; its name, version and design are
-- written here, from what is sold.
create or replace function public.app_store_app(p_slug text, p_hashed_pin text, p_item text, p_set jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_config jsonb;
  v_apps   jsonb;
  v_item   public.store_items;
  v_one    jsonb;
  v_url    text;
  v_made   jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found or jsonb_typeof(v_config) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'why', 'shop');
  end if;
  select * into v_item from public.store_items where id = p_item and kind in ('widget', 'connector');
  if not found or not exists (select 1 from public.store_item_owned o where o.store_slug = p_slug and o.item_id = p_item) then
    return jsonb_build_object('ok', false, 'why', 'buy');
  end if;
  v_apps := case when jsonb_typeof(v_config -> 'apps') = 'object' then v_config -> 'apps' else '{}'::jsonb end;
  v_one := case when jsonb_typeof(v_apps -> p_item) = 'object' then v_apps -> p_item else '{}'::jsonb end;

  if p_set is null or jsonb_typeof(p_set) = 'null' then
    v_one := v_one || '{"on": false}'::jsonb;
    update public.store_item_private set on_now = false, updated_at = now() where store_slug = p_slug and item_id = p_item;
  else
    if jsonb_typeof(p_set) <> 'object' or length(p_set::text) > 16000 then
      return jsonb_build_object('ok', false, 'why', 'big');
    end if;
    if not public.app_store_sort(v_config) = any (v_item.fits) then
      return jsonb_build_object('ok', false, 'why', 'type');
    end if;
    -- A number that is put into somebody else's script is checked here as well.
    if (p_item = 'google-analytics' and coalesce(p_set ->> 'id', '') !~ '^G-[A-Z0-9]{6,14}$')
       or (p_item = 'google-ads' and (coalesce(p_set ->> 'id', '') !~ '^AW-[0-9]{8,13}$' or coalesce(p_set ->> 'label', '') !~ '^[A-Za-z0-9_-]{6,40}$'))
       or (p_item = 'clarity' and coalesce(p_set ->> 'id', '') !~ '^[a-z0-9]{8,14}$')
       or (p_item = 'google-search' and coalesce(p_set ->> 'token', '') !~ '^[A-Za-z0-9_-]{20,100}$') then
      return jsonb_build_object('ok', false, 'why', 'id');
    end if;
    if p_item in ('orders-sheet', 'orders-zapier') then
      v_url := coalesce(nullif(btrim(p_set ->> 'url'), ''), (select url from public.store_item_private where store_slug = p_slug and item_id = p_item));
      if not public.app_store_url_ok(p_item, v_url) then
        return jsonb_build_object('ok', false, 'why', 'url');
      end if;
      insert into public.store_item_private (store_slug, item_id, url) values (p_slug, p_item, v_url)
      on conflict (store_slug, item_id) do update
        set url = excluded.url, on_now = true, updated_at = now(),
            since = case when store_item_private.on_now then store_item_private.since else now() end;
    end if;
    v_one := (p_set - 'url' - 'on') || '{"on": true}'::jsonb;
    if p_item like 'sw-%' then
      select jsonb_build_object('v', t.version, 'name', t.live ->> 'name', 'd', t.live -> 'd') into v_made from public.studio_themes t where t.id = p_item and t.live is not null;
      if v_made is null then
        return jsonb_build_object('ok', false, 'why', 'buy');
      end if;
      v_one := jsonb_strip_nulls(jsonb_build_object('on', true, 'own', case when jsonb_typeof(p_set -> 'own') = 'object' then p_set -> 'own' end,
        'from', p_set -> 'from', 'to', p_set -> 'to', 'yr', p_set -> 'yr', 'where', case when p_set ->> 'where' = 'top' then 'top' end)) || v_made;
      delete from public.studio_widget_tests where store_slug = p_slug and widget_id = p_item;
    end if;
  end if;

  v_apps := v_apps || jsonb_build_object(p_item, v_one);
  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('apps', v_apps), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  return jsonb_build_object('ok', true, 'apps', v_apps);
end;
$fn$;

revoke all on function public.studio_tests_of(public.studio_themes), public.studio_row(public.studio_themes), public.studio_clean(jsonb), public.studio_fits(jsonb),
  public.studio_save(text, integer, jsonb), public.studio_test(text, text, boolean), public.studio_sell(text, integer, integer, text), public.studio_delete(text) from public, anon, authenticated;
grant execute on function public.studio_save(text, integer, jsonb), public.studio_test(text, text, boolean), public.studio_sell(text, integer, integer, text), public.studio_delete(text) to authenticated;

commit;
