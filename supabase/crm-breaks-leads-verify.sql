-- crm-breaks-leads-verify.sql: read-only checks after the forward script. Every row should say PASS.
-- Sales CRM part 7 (2026-12-09): breaks, who sees which lead, worked leads move on.
-- Built by scratchpad crm7/make-part7.cjs from the files each piece was last defined in.

select 'breaks table with RLS' as check_name,
       case when exists (select 1 from pg_class where oid = 'public.sales_breaks'::regclass and relrowsecurity) then 'PASS' else 'FAIL' end as result
union all
select 'one open break per person',
       case when exists (select 1 from pg_indexes where indexname = 'sales_breaks_one_open') then 'PASS' else 'FAIL' end
union all
select 'break functions are there and not public',
       case when (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
                    and proname in ('sales_break', 'sales_break_days', 'sales_break_allow', 'sales_break_count', 'sales_ads_sees')) = 5
             and not has_function_privilege('anon', 'public.sales_break(text, text)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_break(text, text)', 'execute') then 'PASS' else 'FAIL' end
union all
select 'break allowance readable',
       case when public.sales_break_allow('lunch') between 0 and 180 and public.sales_break_allow('short') between 0 and 60
             and public.sales_break_count('lunch') between 0 and 1 and public.sales_break_count('short') between 0 and 6 then 'PASS' else 'FAIL' end
union all
select 'work rows skip break minutes',
       case when position('sales_breaks' in pg_get_functiondef('public.sales_work_rows(uuid, date, date)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'leads: ads see what the ads team brought in',
       case when (select qual from pg_policies where policyname = 'sales_leads_read') like '%sales_ads_sees%'
             and (select qual from pg_policies where policyname = 'sales_leads_read') not like '%facebook%' then 'PASS' else 'FAIL' end
union all
select 'checking a lead uses the same rule',
       case when position('sales_ads_sees' in pg_get_functiondef('public.sales_verify_lead(uuid, text, text, jsonb)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end
union all
select 'no open lead added by a caller / field person is left with nobody',
       case when not exists (select 1 from public.sales_leads l join public.sales_staff s on s.user_id = l.created_by
                              where l.assigned_to is null and l.stage not in ('won', 'lost') and s.active and s.deleted_at is null
                                and s.role in ('caller', 'field')) then 'PASS' else 'FAIL' end
union all
select 'a worked lead moves on',
       case when position('v_auto' in pg_get_functiondef('public.sales_log(uuid, text, text, text, text, timestamptz, text, double precision, double precision, integer, text, integer, text)'::regprocedure)) > 0
             and position('next_action_at <= now()' in pg_get_functiondef('public.sales_log(uuid, text, text, text, text, timestamptz, text, double precision, double precision, integer, text, integer, text)'::regprocedure)) > 0 then 'PASS' else 'FAIL' end;
