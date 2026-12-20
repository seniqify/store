-- =============================================================================
--  App install + order alerts  --  ROLLBACK
--  Removes everything push-alerts-forward.sql and push-alerts-schedule.sql
--  made. The devices people added are deleted with it: they would have to turn
--  alerts on again after a new forward. Orders and reviews are untouched.
-- =============================================================================
begin;
select cron.unschedule(jobid) from cron.job where jobname in ('pocketlink-push-send', 'pocketlink-push-summary');
drop trigger if exists trg_push_events on public.orders;
drop trigger if exists trg_push_review on public.reviews;
drop function if exists public.orders_push_events();
drop function if exists public.reviews_push_event();
drop function if exists public.push_owner_subscribe(text, text, text, text, text, text);
drop function if exists public.push_owner_devices(text, text);
drop function if exists public.push_owner_remove(text, text, uuid, text);
drop function if exists public.push_owner_test(text, text);
drop function if exists public.push_customer_subscribe(uuid, text, text, text);
drop function if exists public.push_claim(integer);
drop function if exists public.push_finish(jsonb, jsonb);
drop function if exists public.push_daily_summary(timestamptz);
drop function if exists public.push_enqueue(text, text, uuid, text, text, text, text, text, jsonb);
drop function if exists public.push_kick();
drop function if exists public.push_who(public.orders);
drop function if exists public.push_inr(numeric);
drop function if exists public.push_quiet_now(jsonb, timestamptz);
drop function if exists public.push_alert_on(jsonb, text);
drop table if exists public.push_outbox;
drop table if exists public.push_subscriptions;
delete from public.automation_secrets where name = 'push-send';
commit;
