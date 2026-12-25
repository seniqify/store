-- ===========================================================================
--  The timer for a shop's own WhatsApp number: every minute wa_kick() looks and
--  calls the edge function wa-runner only when there is something to do (a
--  campaign to send, a message from Meta not worked through, a template or a
--  number to look at again). The secret is read when it runs.
--  RUN after wa-own-number-forward.sql and after wa-runner is deployed.
--  STOP: select cron.unschedule('pocketlink-wa-runner');
-- ===========================================================================
select cron.schedule('pocketlink-wa-runner', '* * * * *', $job$ select public.wa_kick(); $job$);

select jobname, schedule, active from cron.job where jobname = 'pocketlink-wa-runner';
