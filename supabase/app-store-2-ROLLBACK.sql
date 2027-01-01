-- ===========================================================================
--  App store, part 2  --  ROLLBACK of app-store-2-forward.sql
--
--  1. Stop the timer first:  select cron.unschedule('pocketlink-app-store-run');
--  2. Run this file.
--  3. Run app-store-forward.sql again: it puts part 1's functions back.
--
--  What was PAID is never thrown away: every new thing goes off the shelf, and
--  only the things nobody has an order for are deleted. Widgets and connectors
--  that are in a shop's settings stay there; without this part's code the page
--  does not show them.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

drop trigger if exists trg_app_store_out on public.orders;
drop function if exists public.orders_app_store_out();
drop trigger if exists stores_apps_purged on public.stores;
drop function if exists public.stores_apps_purged();
drop function if exists public.app_store_app(text, text, text, jsonb);
drop function if exists public.app_store_out_take(integer);
drop function if exists public.app_store_out_done(bigint, boolean, integer);
drop function if exists public.app_store_out_test(text, text, text);
drop function if exists public.app_store_due(integer);
drop function if exists public.app_store_kick();
drop function if exists public.app_store_url_ok(text, text);
drop table if exists public.store_order_out;
drop table if exists public.store_item_private;
delete from public.automation_secrets where name = 'app-store-run';

do $undo$
declare
  v_first text[] := array['paithani', 'vitrine', 'mul', 'sprint', 'circuit', 'bazaar'];
begin
  delete from public.store_items i
   where i.id <> all (v_first)
     and not exists (select 1 from public.store_item_orders o where o.item_id = i.id)
     and not exists (select 1 from public.store_item_owned o where o.item_id = i.id);
  update public.store_items set on_sale = false where id <> all (v_first);
  -- Part 1 knows only themes; it can say so again when nothing else was bought.
  if not exists (select 1 from public.store_items where kind <> 'theme') then
    alter table public.store_items drop constraint if exists store_items_kind_check;
    alter table public.store_items add constraint store_items_kind_check check (kind in ('theme'));
  end if;
end;
$undo$;
drop index if exists public.store_item_orders_open;
alter table public.store_item_orders drop column if exists checked_at;

commit;
