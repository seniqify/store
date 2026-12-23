-- Undo orders-one-call-forward.sql: drop the four one-request read functions.
--
-- Manage then reads orders and totals in pages again, exactly as before
-- (it falls back by itself when these functions are missing).
-- Nothing else is touched. Idempotent.

begin;

drop function if exists public.get_store_orders_recent(text, text, integer);
drop function if exists public.get_store_orders_all(text, text);
drop function if exists public.get_store_order_facts_all(text, text);
drop function if exists public.get_store_abandoned_carts_all(text, text);

commit;
