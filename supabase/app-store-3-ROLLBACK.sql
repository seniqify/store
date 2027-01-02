-- ===========================================================================
--  App store, part 3  --  ROLLBACK of app-store-3-forward.sql
--
--  What was PAID is never thrown away: the new things go off the shelf, and only
--  those nobody has an order for are deleted. A shop that bought one keeps it.
-- ===========================================================================
begin;
set local lock_timeout = '5s';

do $undo$
declare
  v_new text[] := array['dibbi', 'pallu', 'attar', 'kaanch', 'jaali', 'ramp', 'page-lookbook', 'page-gallery', 'page-story', 'page-spec', 'page-trust'];
begin
  update public.store_items set on_sale = false where id = any (v_new);
  delete from public.store_items i
   where i.id = any (v_new)
     and not exists (select 1 from public.store_item_orders o where o.item_id = i.id)
     and not exists (select 1 from public.store_item_owned o where o.item_id = i.id);
end
$undo$;

commit;
