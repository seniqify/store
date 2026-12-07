-- ===========================================================================
--  Managers see only their own department  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'S1 the five helpers exist and run as their owner' as check_name,
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef
                     and p.proname in ('sales_my_department', 'sales_is_wide_manager', 'sales_manages', 'sales_manages_lead', 'sales_manages_folder')) = 5
            then 'PASS' else 'FAIL' end as result
union all
select 'S2 visitors cannot call the helpers; app logins can',
       case when not has_function_privilege('anon', 'public.sales_manages(uuid)', 'execute')
             and not has_function_privilege('anon', 'public.sales_manages_lead(uuid, uuid, uuid)', 'execute')
             and not has_function_privilege('anon', 'public.sales_manages_folder(text)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_manages(uuid)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_is_wide_manager()', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'S3 people''s data follows the department (attendance, leave, day changes, incentives, training, exams, profiles)',
       case when (select count(*) from pg_policies
                   where schemaname = 'public'
                     and policyname in ('sales_attendance_read', 'sales_leave_read', 'sales_day_changes_read', 'sales_incentives_read',
                                        'sales_training_read', 'sales_exam_attempts_read', 'sales_private_read', 'sales_private_add',
                                        'sales_private_edit', 'sales_staff_manage')
                     and coalesce(qual, '') || coalesce(with_check, '') like '%sales_manages(%'
                     and coalesce(qual, '') || coalesce(with_check, '') not like '%sales_is_manager()%') = 10
            then 'PASS' else 'FAIL' end
union all
select 'S4 leads and their history follow the department',
       case when (select count(*) from pg_policies
                   where schemaname = 'public'
                     and policyname in ('sales_leads_read', 'sales_leads_add', 'sales_leads_edit', 'sales_leads_remove',
                                        'sales_activities_read', 'sales_activities_add', 'sales_lead_events_read')
                     and coalesce(qual, '') || coalesce(with_check, '') like '%sales_manages_lead(%') = 7
            then 'PASS' else 'FAIL' end
union all
select 'S5 the team''s shared rules: only a manager of every department (Ads & leads keeps ad spend and sources)',
       case when (select count(*) from pg_policies
                   where schemaname = 'public'
                     and policyname in ('sales_settings_add', 'sales_settings_edit', 'sales_holidays_add', 'sales_holidays_remove', 'sales_reports_read')
                     and coalesce(qual, '') || coalesce(with_check, '') like '%sales_is_wide_manager()%') = 5
             and (select coalesce(with_check, '') from pg_policies where schemaname = 'public' and policyname = 'sales_settings_edit') like '%<> ''incentive''%'
            then 'PASS' else 'FAIL' end
union all
select 'S6 staff files follow the department',
       case when (select count(*) from pg_policies
                   where schemaname = 'storage'
                     and policyname in ('sales_docs_view', 'sales_docs_upload', 'sales_docs_remove', 'sales_visits_view')
                     and coalesce(qual, '') || coalesce(with_check, '') like '%sales_manages_folder(%'
                     and coalesce(qual, '') || coalesce(with_check, '') not like '%sales_is_manager()%') = 4
            then 'PASS' else 'FAIL' end
union all
select 'S7 the sixteen functions check the department',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public'
                     and p.proname in ('sales_assign', 'sales_auto_assign', 'sales_day_set', 'sales_lead_feed', 'sales_leave_book',
                                       'sales_leave_cancel', 'sales_leave_decide', 'sales_pending_wins', 'sales_report_data', 'sales_review',
                                       'sales_scoreboard', 'sales_signoff', 'sales_team_pay_status', 'sales_verify_lead', 'sales_win_review',
                                       'sales_work_days')
                     and (pg_get_functiondef(p.oid) like '%sales_manages%' or pg_get_functiondef(p.oid) like '%sales_is_wide_manager%')) = 16
            then 'PASS' else 'FAIL' end
union all
select 'S8 managers'' departments are valid (none, or Calling, Field, Ads & leads)',
       case when not exists (select 1 from public.sales_staff s where s.role = 'manager' and s.department is not null
                               and s.department not in ('calling', 'field', 'ads'))
            then 'PASS' else 'FAIL' end;
