-- =============================================================================
--  Advance payment, part 1  --  SCHEDULE
--  Every 15 minutes: an advance still unpaid after the shop's hours is
--  cancelled, or kept as cash on delivery (the shop's setting). Pure SQL, no
--  message is sent. Run after advance-payment-forward.sql + verify.
-- =============================================================================
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-advance-sweep';

select cron.schedule('pocketlink-advance-sweep', '*/15 * * * *', $$select public.advance_sweep()$$);

select jobname, schedule, active from cron.job where jobname = 'pocketlink-advance-sweep';
