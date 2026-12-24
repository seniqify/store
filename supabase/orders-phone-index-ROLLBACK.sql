-- Undo orders-phone-index-forward.sql: drop the one index it added.
--
-- No data is touched. A big shop's Abandoned carts screen goes back to timing
-- out. Idempotent.

begin;

set local lock_timeout = '3s';

drop index if exists public.orders_store_phone_idx;

commit;
