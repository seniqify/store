-- =============================================================================
--  Bookings, part 3: automatic WhatsApp messages  --  VERIFY (read-only)
--  Every line must say PASS.
-- =============================================================================
with fn as (
  select p.oid, p.proname as name, p.prosecdef as definer, p.proconfig as cfg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('svc_msg_on', 'svc_msg_price', 'svc_msg_text', 'svc_msg_kick', 'svc_msg_queue', 'svc_msg_when', 'svc_booking_messages', 'svc_quote_messages',
     'svc_due_queue', 'svc_due_fill', 'svc_due_send', 'svc_msg_ready', 'svc_msg_claim', 'svc_msg_finish', 'svc_msg_expire', 'svc_msg_info')
), checks(id, what, ok) as (
  select 'M1', 'the message tables have row security on, no policy, and no right for a browser',
         (select count(*) = 2 and bool_and(c.relrowsecurity) from pg_class c where c.oid in (to_regclass('public.svc_messages'), to_regclass('public.svc_message_templates')))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename ~ '^svc_message')
         and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['svc_messages', 'svc_message_templates']) t,
                           unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t, a))
  union all
  select 'M2', '16 functions, all with a fixed search_path',
         (select count(*) = 16 and bool_and(coalesce(array_to_string(f.cfg, ',') like '%search_path=%', false)) from fn f)
  union all
  select 'M3', 'only the two owner calls are open to the browser',
         (select count(*) = 2 and bool_and(f.name in ('svc_msg_info', 'svc_due_send') and f.definer) from fn f where has_function_privilege('anon', f.oid, 'execute'))
  union all
  select 'M4', 'a change of a booking or a price wakes the messages',
         (select count(*) = 2 from pg_trigger t where t.tgname in ('svc_booking_messages', 'svc_quote_messages') and not t.tgisinternal and t.tgenabled = 'O')
  union all
  select 'M5', 'every switch is off until the shop turns it on, and the prices are 1 and 3 Coins',
         not public.svc_msg_on('{"businessType": "service", "booking": {"mode": "visit"}}'::jsonb, 'confirmed')
         and not public.svc_msg_on('{"businessType": "product", "booking": {"mode": "visit", "msg": {"confirmed": true}}}'::jsonb, 'confirmed')
         and public.svc_msg_on('{"businessType": "service", "booking": {"mode": "visit", "msg": {"confirmed": true}}}'::jsonb, 'confirmed')
         and public.svc_msg_price('bill') = 50 and public.svc_msg_price('due') = 150
  union all
  select 'M6', 'the function has its own secret', exists (select 1 from public.automation_secrets a where a.name = 'booking-messages' and length(a.secret) >= 32)
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
