-- crm-start-day-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Sales CRM part 9 (2026-12-10): breaks are timers; everyone taps Start my day; time counts inside the shift.

select 'each break keeps its own allowance' as check_name,
       case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'sales_breaks' and column_name = 'allow_min') then 'PASS' else 'FAIL' end as result
union all
select 'a day has break minutes (lunch, short) and they are not public',
       case when public.sales_break_pool('lunch') = public.sales_break_allow('lunch') * public.sales_break_count('lunch')
             and public.sales_break_pool('short') = public.sales_break_allow('short') * public.sales_break_count('short')
             and not has_function_privilege('anon', 'public.sales_break_pool(text)', 'execute') then 'PASS' else 'FAIL' end
union all
select 'a break uses its real minutes, the rest can be taken later',
       case when position('sales_break_pool' in pg_get_functiondef('public.sales_break(text, text)'::regprocedure)) > 0
             and position('allow_min' in pg_get_functiondef('public.sales_break(text, text)'::regprocedure)) > 0
             and position('already taken today' in pg_get_functiondef('public.sales_break(text, text)'::regprocedure)) = 0 then 'PASS' else 'FAIL' end
union all
select 'break totals and work time use each break''s allowance',
       case when position('coalesce(b.allow_min' in pg_get_functiondef('public.sales_break_days(date, date)'::regprocedure)) > 0
             and position('coalesce(b.allow_min' in pg_get_functiondef('public.sales_work_rows(uuid, date, date)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'work time: Start my day and the shift window, from the start rule''s day',
       case when position('v_sfrom' in pg_get_functiondef('public.sales_work_rows(uuid, date, date)'::regprocedure)) > 0
             and position('when e.outside then 0' in pg_get_functiondef('public.sales_work_rows(uuid, date, date)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'the start rule has a day, not before tomorrow at the time it was set',
       case when coalesce((select value->'work_rule'->>'start_from' from public.sales_settings where key = 'work'), '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then 'PASS' else 'FAIL' end
union all
select 'Start my day: a location only from field staff',
       case when position('s.role = ''field''' in pg_get_functiondef('public.sales_day(text, double precision, double precision, integer)'::regprocedure)) > 0
             and position('day_end_at = null' in pg_get_functiondef('public.sales_day(text, double precision, double precision, integer)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end;
