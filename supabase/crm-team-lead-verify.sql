-- ===========================================================================
--  Team leads see their own people  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'T1 the two helpers exist and run as their owner' as check_name,
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef and p.proname in ('sales_is_team_lead', 'sales_leads_person')) = 2
            then 'PASS' else 'FAIL' end as result
union all
select 'T2 visitors cannot call them; app logins can',
       case when not has_function_privilege('anon', 'public.sales_leads_person(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.sales_is_team_lead()', 'execute')
             and has_function_privilege('authenticated', 'public.sales_leads_person(uuid)', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'T3 a team lead reads their people''s days, leave, changes, training and tests',
       case when (select count(*) from pg_policies
                   where schemaname = 'public'
                     and policyname in ('sales_attendance_read', 'sales_leave_read', 'sales_day_changes_read', 'sales_training_read',
                                        'sales_exam_attempts_read', 'sales_quiz_attempts_read')
                     and qual like '%sales_leads_person(%' and qual like '%sales_manages(%') = 6
            then 'PASS' else 'FAIL' end
union all
select 'T4 test attempts follow the department (no plain manager rule left)',
       case when (select qual from pg_policies where schemaname = 'public' and policyname = 'sales_quiz_attempts_read') not like '%sales_is_manager()%'
            then 'PASS' else 'FAIL' end
union all
select 'T5 work days: a team lead gets their people''s rows; managers keep their department',
       case when pg_get_functiondef('public.sales_work_days(date, date)'::regprocedure) like '%sales_leads_person(w.staff_id)%'
             and pg_get_functiondef('public.sales_work_days(date, date)'::regprocedure) like '%sales_manages(w.staff_id)%'
            then 'PASS' else 'FAIL' end
union all
select 'T6 team leads are executives, never managers',
       case when not exists (select 1 from public.sales_staff where team_lead and role = 'manager')
            then 'PASS' else 'FAIL' end;
