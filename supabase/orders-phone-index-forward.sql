-- orders-phone-index: find one customer's orders without reading the whole shop.
--
-- 2026-12-24: on a big shop the Abandoned carts screen said "unavailable".
-- get_store_abandoned_carts asks, for every customer who left a cart, "has this
-- number ordered since?". public.orders had no index on the phone number, so
-- each question re-read all of the shop's recent orders: about 2,500 customers
-- x 2,200 orders = 3.6 s. The API cancels a browser request at 3 s, so the list
-- never arrived, and every try kept the database busy for the other screens.
--
-- Adds ONE index on public.orders (store_slug, customer_phone, created_at).
-- The same lookup in the reminder and offer functions uses it too.
--
-- Unchanged: every function, every row, triggers, policies and grants. An
-- index only changes how fast a query runs, never what it returns.
--
-- The table is small (about 10,000 rows), so building it takes a moment. New
-- orders wait for that moment; lock_timeout gives up, with nothing changed,
-- rather than hold up checkouts behind a long-running query.
--
-- Run ONCE in the Supabase SQL editor, then orders-phone-index-verify.sql.
-- Idempotent: running it twice is harmless.
-- Undo: orders-phone-index-ROLLBACK.sql.

begin;

set local lock_timeout = '3s';

create index if not exists orders_store_phone_idx
  on public.orders (store_slug, customer_phone, created_at desc);

commit;
