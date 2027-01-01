-- ===========================================================================
--  PocketLink Studio, part 1  --  ROLLBACK of studio-1-forward.sql
--
--  1. Run app-store-2-forward.sql again: it puts its own app_store and
--     app_store_look back. It never changes a price.
--  2. Run this file. It stops when a shop has bought a Studio theme: then take
--     the themes off the shelf instead (update public.store_items set on_sale =
--     false where id like 'st-%') and leave Studio as it is.
--
--  A shop of ours that is testing a draft gets back what it wore before.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $undo$
declare
  x record;
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('app_store', 'app_store_look') and p.prosrc like '%studio_themes%') then
    raise exception 'run app-store-2-forward.sql first - nothing changed';
  end if;
  if exists (select 1 from public.store_item_orders where item_id like 'st-%') or exists (select 1 from public.store_item_owned where item_id like 'st-%') then
    raise exception 'a shop has bought a Studio theme: take them off the shelf instead - nothing changed';
  end if;
  for x in select t.store_slug, t.was, s.config from public.studio_tests t join public.stores s on s.slug = t.store_slug where s.config #>> '{theme,look,id}' = t.theme_id loop
    perform set_config('pl.look_for', x.store_slug, true);
    update public.stores set config = x.config || jsonb_build_object('theme', ((x.config -> 'theme') - 'look') || case when x.was is null then '{}'::jsonb else jsonb_build_object('look', x.was) end) where slug = x.store_slug;
  end loop;
  perform set_config('pl.look_for', '', true);
end;
$undo$;

delete from public.store_items where id like 'st-%';
drop function if exists public.studio_me(), public.studio_people_list(), public.studio_people_set(uuid, boolean), public.studio_home(), public.studio_open(text),
  public.studio_save(text, integer, jsonb), public.studio_keep(text, text), public.studio_test(text, text, boolean), public.studio_sell(text, integer, integer, text),
  public.studio_off(text, text), public.studio_delete(text), public.studio_row(public.studio_themes), public.studio_clean(jsonb), public.studio_fits(jsonb), public.studio_shops(),
  public.studio_require(text), public.studio_can(text), public.studio_listed(), public.studio_name(uuid);
drop table if exists public.studio_tests, public.studio_versions, public.studio_themes, public.studio_people;

commit;
