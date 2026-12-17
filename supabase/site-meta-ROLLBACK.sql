-- Undo site-meta-forward.sql and its schedule. Leads, sales and shops are not touched.
do $$ begin
  if to_regclass('cron.job') is not null then perform cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-site-meta'; end if;
end $$;
drop function if exists public.sales_meta_due(integer);
drop function if exists public.sales_meta_result(uuid, uuid, text, text);
drop table if exists public.sales_meta_events;
delete from public.automation_secrets where name = 'site-meta';
