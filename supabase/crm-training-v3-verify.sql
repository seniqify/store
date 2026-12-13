-- ===========================================================================
--  Sales CRM: training v3  --  VERIFY (read-only). Every row should say PASS.
-- ===========================================================================
select 'T1 question bank: row security on, the app cannot read it' as check_name,
       case when (select relrowsecurity from pg_class where oid = 'public.sales_quiz_questions'::regclass)
             and not has_table_privilege('authenticated', 'public.sales_quiz_questions', 'select')
             and not has_table_privilege('anon', 'public.sales_quiz_questions', 'select')
            then 'PASS' else 'FAIL' end as result
union all
select 'T2 attempts: read by the person or a manager, never written by the app',
       case when (select relrowsecurity from pg_class where oid = 'public.sales_quiz_attempts'::regclass)
             and has_table_privilege('authenticated', 'public.sales_quiz_attempts', 'select')
             and not has_table_privilege('authenticated', 'public.sales_quiz_attempts', 'insert')
             and not has_table_privilege('authenticated', 'public.sales_quiz_attempts', 'update')
             and not has_table_privilege('anon', 'public.sales_quiz_attempts', 'select')
             and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'sales_quiz_attempts' and policyname = 'sales_quiz_attempts_read')
            then 'PASS' else 'FAIL' end
union all
select 'T3 functions: security definer (but the track), fixed search_path',
       case when (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                   where n.nspname = 'public' and p.prosecdef
                     and p.proname in ('sales_quiz_passed', 'sales_quiz_pass_pct', 'sales_quiz_paper', 'sales_quiz_start', 'sales_final_start', 'sales_quiz_submit')
                     and array_to_string(p.proconfig, ',') like '%search_path=public, pg_temp%') = 6
            then 'PASS' else 'FAIL' end
union all
select 'T4 signed-in people may start and hand in; visitors may not; helpers are closed',
       case when has_function_privilege('authenticated', 'public.sales_quiz_start(text)', 'execute')
             and has_function_privilege('authenticated', 'public.sales_final_start()', 'execute')
             and has_function_privilege('authenticated', 'public.sales_quiz_submit(uuid, jsonb)', 'execute')
             and not has_function_privilege('anon', 'public.sales_quiz_start(text)', 'execute')
             and not has_function_privilege('anon', 'public.sales_quiz_submit(uuid, jsonb)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_quiz_paper(uuid)', 'execute')
             and not has_function_privilege('authenticated', 'public.sales_quiz_passed(uuid, text)', 'execute')
            then 'PASS' else 'FAIL' end
union all
select 'T5 every role has at least 20 questions in each of its 5 modules',
       case when not exists (
              select 1 from (values ('caller'), ('field'), ('ads')) r(role)
               cross join lateral unnest(public.sales_training_track(r.role)) m(module)
               where (select count(*) from public.sales_quiz_questions q
                       where q.active and q.module = m.module and r.role = any (q.roles)) < 20)
            then 'PASS' else 'FAIL' end
union all
select 'T6 the tracks are the 5 modules the app shows',
       case when public.sales_training_track('caller') = array['m_product', 'm_day', 'm_first_call', 'm_close', 'm_after']
             and public.sales_training_track('field') = array['m_product', 'm_day', 'm_counter', 'm_close', 'm_after']
             and public.sales_training_track('ads') = array['m_product', 'm_ads_sources', 'm_ads_check', 'm_ads_quality', 'm_ads_rules']
            then 'PASS' else 'FAIL' end
union all
select 'T7 every right answer points at one of its options',
       case when exists (select 1 from pg_constraint where conrelid = 'public.sales_quiz_questions'::regclass and conname = 'sales_quiz_answer_in_range')
             and not exists (select 1 from public.sales_quiz_questions where answer < 0 or answer >= jsonb_array_length(options))
            then 'PASS' else 'FAIL' end;
