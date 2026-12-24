-- The timer for the price check. Run after safe-orders-forward.sql AND after the
-- order-create function is deployed.
--   pocketlink-order-check   every minute; does nothing when every order is checked.
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-order-check';
select cron.schedule('pocketlink-order-check', '* * * * *', $$select public.order_check_kick()$$);
