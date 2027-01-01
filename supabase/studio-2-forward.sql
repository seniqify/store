-- ===========================================================================
--  PocketLink Studio, part 2  --  FORWARD
--  (founder, 2027-01-01: "start part 2")
--  Run after studio-1-forward.sql.
--
--  A theme can now have its own header, footer and cart made of small pieces, 19
--  more kinds of sections, and space, size and a photo for every section. That is
--  all data in the design, so the database needs only this:
--
--   1. A design may be longer: 40,000 characters (it was 12,000).
--   2. app_store_look keeps what the owner of a shop fills in for the theme: own
--      photos, videos, questions, coupon codes ("own"). It stays when the owner
--      puts on another theme, and waits in the shop's settings (theme.lookOwn)
--      while the shop wears no theme at all.
--   3. The team's own photos for themes: the folder _studio of the photo store.
--      Only people who may use Studio can add to it or look through it.
--
--  Safe to run again. Check: studio-2-verify.sql. Undo: studio-2-ROLLBACK.sql
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $pre$
declare
  v_missing text;
begin
  select string_agg(f, ', ') into v_missing
    from unnest(array['public.studio_me()', 'public.studio_clean(jsonb)', 'public.app_store_look(text,text,jsonb)', 'public.app_store_sort(jsonb)',
                      'public.verify_store_pin(text,text)', 'public.dine_refused()', 'storage.foldername(text)']) f
   where to_regprocedure(f) is null;
  if v_missing is not null or to_regclass('public.studio_themes') is null or to_regclass('storage.objects') is null then
    raise exception 'preflight: missing % - nothing changed', coalesce(v_missing, 'the Studio tables');
  end if;
  if not exists (select 1 from storage.buckets where id = 'product-images' and public) then
    raise exception 'preflight: the photo store product-images is not there - nothing changed';
  end if;
end;
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Longer designs
-- ---------------------------------------------------------------------------
alter table public.studio_themes drop constraint if exists studio_themes_draft_check;
alter table public.studio_themes add constraint studio_themes_draft_check check (jsonb_typeof(draft) = 'object' and length(draft::text) <= 60000);

-- As in part 1, only the length is new.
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
  if length(d::text) > 40000 then
    raise exception 'this design is too long' using errcode = '22023';
  end if;
  if jsonb_typeof(d) is distinct from 'object' or d::text ~ '[<>]'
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

-- ---------------------------------------------------------------------------
-- 2. What the owner fills in for a theme
-- ---------------------------------------------------------------------------
-- "own" left out: what is there stays. "own": null takes it away.
-- The page checks every link, photo and code in it again before it draws one.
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
  v_own    jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  select s.config into v_config from public.stores s where s.slug = p_slug for update;
  if not found or jsonb_typeof(v_config) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'why', 'shop');
  end if;
  v_theme := case when jsonb_typeof(v_config -> 'theme') = 'object' then v_config -> 'theme' else '{}'::jsonb end;
  v_own := coalesce(v_theme #> '{look,own}', v_theme -> 'lookOwn');

  if p_look is null or jsonb_typeof(p_look) = 'null' then
    v_theme := v_theme - 'look' - 'lookOwn' || case when jsonb_typeof(v_own) = 'object' then jsonb_build_object('lookOwn', v_own) else '{}'::jsonb end;
  else
    select i.fits into v_fits from public.store_item_owned o join public.store_items i on i.id = o.item_id and i.kind = 'theme'
     where o.store_slug = p_slug and o.item_id = p_look ->> 'id';
    if not found then
      return jsonb_build_object('ok', false, 'why', 'buy');
    end if;
    if not public.app_store_sort(v_config) = any (v_fits) then
      return jsonb_build_object('ok', false, 'why', 'type');
    end if;
    if p_look ? 'own' then
      v_own := p_look -> 'own';
    end if;
    if jsonb_typeof(v_own) is distinct from 'object' or v_own = '{}'::jsonb then
      v_own := null;
    elsif length(v_own::text) > 20000 then
      return jsonb_build_object('ok', false, 'why', 'big');
    end if;
    v_look := jsonb_strip_nulls(jsonb_build_object(
      'id',    p_look ->> 'id',
      'title', nullif(left(btrim(regexp_replace(coalesce(p_look ->> 'title', ''), '\s+', ' ', 'g')), 80), ''),
      'photo', nullif(left(btrim(coalesce(p_look ->> 'photo', '')), 80), ''),
      'color', case when p_look ->> 'color' = 'shop' then 'shop' end,
      'own',   v_own));
    -- Made in Studio: the shop keeps this version until its owner takes a newer one.
    select jsonb_build_object('v', t.version, 'name', t.live ->> 'name', 'd', t.live -> 'd') into v_made from public.studio_themes t where t.id = p_look ->> 'id' and t.live is not null;
    v_look := v_look || coalesce(v_made, '{}'::jsonb);
    v_theme := v_theme - 'lookOwn' || jsonb_build_object('look', v_look);
  end if;

  perform set_config('pl.look_for', p_slug, true);
  update public.stores s set config = v_config || jsonb_build_object('theme', v_theme), updated_at = now() where s.slug = p_slug;
  perform set_config('pl.look_for', '', true);
  return jsonb_build_object('ok', true, 'look', v_look);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. The team's photos
-- ---------------------------------------------------------------------------
-- Every other photo is none of its business: true.
create or replace function public.studio_photo_ok(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select p_bucket is distinct from 'product-images' or split_part(coalesce(p_name, ''), '/', 1) <> '_studio' or public.studio_me() is not null
$fn$;
revoke all on function public.studio_photo_ok(text, text) from public, anon, authenticated;
grant execute on function public.studio_photo_ok(text, text) to anon, authenticated, service_role;

drop policy if exists studio_photos_add on storage.objects;
create policy studio_photos_add on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (storage.foldername(name))[1] = '_studio' and public.studio_photo_ok(bucket_id, name));
drop policy if exists studio_photos_view on storage.objects;
create policy studio_photos_view on storage.objects for select to authenticated
  using (bucket_id = 'product-images' and (storage.foldername(name))[1] = '_studio' and public.studio_photo_ok(bucket_id, name));
-- Nobody else writes in that folder, whatever the other rules of the photo store say.
drop policy if exists studio_photos_only_team_add on storage.objects;
create policy studio_photos_only_team_add on storage.objects as restrictive for insert to public with check (public.studio_photo_ok(bucket_id, name));
drop policy if exists studio_photos_only_team_change on storage.objects;
create policy studio_photos_only_team_change on storage.objects as restrictive for update to public using (public.studio_photo_ok(bucket_id, name)) with check (public.studio_photo_ok(bucket_id, name));
drop policy if exists studio_photos_only_team_remove on storage.objects;
create policy studio_photos_only_team_remove on storage.objects as restrictive for delete to public using (public.studio_photo_ok(bucket_id, name));

commit;
