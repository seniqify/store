-- Read-only checks for crm-voice-forward.sql. Every row should say PASS.
select check_name, case when ok then 'PASS' else 'FAIL' end as result from (values
  ('V1 "Called us" is a lead source',
    exists (select 1 from pg_constraint where conrelid = 'public.sales_leads'::regclass and conname = 'sales_leads_source_check'
            and pg_get_constraintdef(oid) like '%incoming_call%' and pg_get_constraintdef(oid) like '%pending_signup%')),
  ('V2 calls table is readable by the team, writable by nobody signed in',
    (select relrowsecurity from pg_class where oid = 'public.sales_calls'::regclass)
    and has_table_privilege('authenticated', 'public.sales_calls', 'select')
    and not has_table_privilege('authenticated', 'public.sales_calls', 'insert')
    and not has_table_privilege('authenticated', 'public.sales_calls', 'update')
    and not has_table_privilege('authenticated', 'public.sales_calls', 'delete')
    and not has_table_privilege('anon', 'public.sales_calls', 'select')),
  ('V3 event ids are private',
    (select relrowsecurity from pg_class where oid = 'public.sales_voice_events'::regclass)
    and not has_table_privilege('authenticated', 'public.sales_voice_events', 'select')
    and not has_table_privilege('anon', 'public.sales_voice_events', 'select')),
  ('V4 only the server can hand in an event',
    has_function_privilege('service_role', 'public.sales_call_event(text, text, jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'public.sales_call_event(text, text, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.sales_call_event(text, text, jsonb)', 'execute')),
  ('V5 the team can use the screen functions, the public cannot',
    has_function_privilege('authenticated', 'public.sales_call_link(uuid, uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.sales_call_ok(uuid)', 'execute')
    and has_function_privilege('authenticated', 'public.sales_voice_state()', 'execute')
    and not has_function_privilege('anon', 'public.sales_call_link(uuid, uuid)', 'execute')
    and not has_function_privilege('anon', 'public.sales_call_ok(uuid)', 'execute')
    and not has_function_privilege('anon', 'public.sales_voice_state()', 'execute')),
  ('V6 one phone-system person per CRM person',
    exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'sales_staff_voice_member_key')),
  ('V8 the Calling switch can be saved',
    exists (select 1 from pg_constraint where conrelid = 'public.sales_settings'::regclass and conname = 'sales_settings_key_check'
            and pg_get_constraintdef(oid) like '%voice%' and pg_get_constraintdef(oid) like '%reports%')),
  ('V7 who can see a call is decided by the policy',
    (select count(*) = 1 from pg_policies where schemaname = 'public' and tablename = 'sales_calls' and cmd = 'SELECT'))
) as t(check_name, ok);
