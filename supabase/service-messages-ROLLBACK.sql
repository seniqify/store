-- =============================================================================
--  Bookings, part 3: automatic WhatsApp messages  --  ROLLBACK
--  Stops the timer and the two triggers and drops the functions. The tables stay:
--  they say what was sent and paid for. Bookings go on without messages.
-- =============================================================================
begin;
set local lock_timeout = '3s';
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-booking-messages';
drop trigger if exists svc_booking_messages on public.svc_bookings;
drop trigger if exists svc_quote_messages on public.svc_quotes;
do $drop$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('svc_msg_on', 'svc_msg_price', 'svc_msg_text', 'svc_msg_kick', 'svc_msg_queue', 'svc_msg_when', 'svc_booking_messages', 'svc_quote_messages',
       'svc_due_queue', 'svc_due_fill', 'svc_due_send', 'svc_msg_ready', 'svc_msg_claim', 'svc_msg_finish', 'svc_msg_expire', 'svc_msg_info')
  loop
    execute format('drop function %s', f.sig);
  end loop;
end
$drop$;
commit;
