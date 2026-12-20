-- =============================================================================
--  Advance payment, part 1  --  ROLLBACK
--
--  Stops new advances at once: the guard, the quote, the owner action and the
--  sweep go. Orders already waiting for an advance stay as they are (plain COD
--  to the old app). The five columns are KEPT: they hold real payments
--  (advance_paid, advance_ref). Drop them only if no advance was ever taken:
--    select count(*) from public.orders where advance_paid is not null;  -- must be 0
--    alter table public.orders drop column advance_due, drop column advance_paid,
--      drop column advance_paid_at, drop column advance_ref, drop column advance_reasons;
-- =============================================================================
begin;

select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-advance-sweep';

drop trigger if exists orders_advance_guard on public.orders;
drop function if exists public.orders_advance_guard();
drop function if exists public.advance_quote(text, text, numeric, text, text);
drop function if exists public.order_advance_waive(text, text, uuid);
drop function if exists public.advance_sweep(timestamptz);
drop function if exists public.advance_rule(text, text, numeric, text, text, uuid);

commit;
