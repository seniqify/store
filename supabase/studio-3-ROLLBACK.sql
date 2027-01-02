-- ===========================================================================
--  PocketLink Studio, parts 3 and 4  --  ROLLBACK of studio-3-forward.sql
--
--  1. Run these again, in this order: app-store-2-forward.sql,
--     studio-1-forward.sql, studio-2-forward.sql. They put their own functions
--     back (app_store_app, app_store, studio_row, studio_save, studio_test,
--     studio_sell, studio_delete, studio_clean, studio_fits). studio-1-forward.sql
--     changes no table that is there.
--  2. Run this file. It takes widgets that are being tested off our own shops and
--     out of the store. Widgets that a shop bought stay in its settings; the page
--     of part 2 does not draw them. Drafts and sold versions stay in the table.
--     A theme longer than 40,000 characters can then not be saved again until it
--     is shorter.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $undo$
declare
  r record;
begin
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.studio_clean(jsonb)') and p.prosrc like '%80000%')
     or exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.studio_row(public.studio_themes)') and p.prosrc like '%studio_tests_of%')
     or exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.app_store_app(text,text,text,jsonb)') and p.prosrc like '%sw-%') then
    raise exception 'run app-store-2-forward.sql, studio-1-forward.sql and studio-2-forward.sql first - nothing changed';
  end if;
  for r in select b.store_slug, b.widget_id, b.was from public.studio_widget_tests b join public.stores s on s.slug = b.store_slug where s.config #>> array['apps', b.widget_id, 'test'] = 'true' loop
    perform set_config('pl.look_for', r.store_slug, true);
    update public.stores s set config = case when r.was is null then s.config #- array['apps', r.widget_id] else jsonb_set(s.config, array['apps', r.widget_id], r.was) end where s.slug = r.store_slug;
    perform set_config('pl.look_for', '', true);
  end loop;
end;
$undo$;

update public.store_items set on_sale = false, updated_at = now() where id like 'sw-%';
drop function if exists public.studio_tests_of(public.studio_themes);
drop table if exists public.studio_widget_tests;

commit;
