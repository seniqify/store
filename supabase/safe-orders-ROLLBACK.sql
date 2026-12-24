-- Undo of safe-orders-forward.sql and safe-orders-schedule.sql. The two columns
-- stay (empty columns harm nothing, and the site may still read them).
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-order-check';

begin;
set local lock_timeout = '3s';

CREATE OR REPLACE FUNCTION public.orders_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  NEW.paid             := false;
  NEW.paid_at          := null;
  NEW.paid_via         := null;
  NEW.payment_ref      := null;
  NEW.payment_provider := null;

  -- payment_method is the customer's CHOICE (cod / online / upi), not evidence
  -- that money moved, so it is left as sent.

  -- A checkout writes exactly two statuses. Anything else -- 'delivered',
  -- 'confirmed', a value that skips the seller entirely -- becomes 'new'.
  if NEW.status is null or NEW.status not in ('new', 'abandoned') then
    NEW.status := 'new';
  end if;

  return NEW;
end;
$function$;

drop function if exists public.order_check_kick();
delete from public.automation_secrets where name = 'order-check';
drop index if exists public.orders_price_check_waiting;

commit;
