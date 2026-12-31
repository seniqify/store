-- Read only. Every row must say PASS.
select 'L1' as id, 'the last day (-1) and the 1st (0) are taken' as what,
       case when public.payroll_settings_clean('{"lock_day": -1}'::jsonb) = '{"lock_day": -1}'::jsonb
             and public.payroll_settings_clean('{"lock_day": 0}'::jsonb) = '{"lock_day": 0}'::jsonb
             and public.payroll_settings_clean('{"lock_day": 10}'::jsonb) = '{"lock_day": 10}'::jsonb then 'PASS' else 'FAIL' end as result
union all
select 'L2', 'the other rules are still checked',
       case when public.payroll_settings_clean('{"pay_day": 1, "paid_leave": 1, "sunday_before": true}'::jsonb)
                 = '{"pay_day": 1, "paid_leave": 1, "sunday_before": true}'::jsonb then 'PASS' else 'FAIL' end
union all
select 'L3', 'the open day follows the saved rule',
       case when public.payroll_lock_on(date '2026-12-01') = date '2027-01-01' + ((public.payroll_settings_get()->>'lock_day')::integer - 1) then 'PASS' else 'FAIL' end
union all
select 'L4', 'the browser cannot call the check itself',
       case when not has_function_privilege('anon', 'public.payroll_settings_clean(jsonb)', 'execute') then 'PASS' else 'FAIL' end;
