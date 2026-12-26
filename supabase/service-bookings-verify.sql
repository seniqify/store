-- =============================================================================
--  Bookings for service businesses  --  VERIFY (read-only)
--  Every line must say PASS.
-- =============================================================================
with fn as (
  select p.oid, p.proname as name, p.prosecdef as definer, p.proconfig as cfg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname ~ '^svc_'
), open_fn(name) as (
  select unnest(array['svc_shop', 'svc_slots', 'svc_book', 'svc_booking', 'svc_change', 'svc_board', 'svc_alerts', 'svc_set', 'svc_add',
                      'svc_break_off', 'svc_team_save', 'svc_due', 'svc_due_sent', 'svc_work', 'svc_work_set'])
), checks(id, what, ok) as (
  select 'B1', 'the four tables are there, with row security on and no policy',
         (select count(*) = 4 and bool_and(c.relrowsecurity) from pg_class c where c.oid in (
            to_regclass('public.svc_team'), to_regclass('public.svc_bookings'), to_regclass('public.svc_breaks'), to_regclass('public.svc_reminders')))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename ~ '^svc_')
  union all
  select 'B2', 'no browser role has a right on them',
         not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['svc_team', 'svc_bookings', 'svc_breaks', 'svc_reminders']) t,
                       unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t, a))
  union all
  select 'B3', '39 functions, all with a fixed search_path',
         (select count(*) = 39 and bool_and(coalesce(array_to_string(f.cfg, ',') like '%search_path=%', false)) from fn f)
  union all
  select 'B4', 'the customer, worker and owner calls are open to the browser',
         (select count(*) = 15 and bool_and(has_function_privilege('anon', f.oid, 'execute') and f.definer) from fn f join open_fn o on o.name = f.name)
  union all
  select 'B5', 'every other function, the money ones too, is closed to the browser',
         not exists (select 1 from fn f where f.name not in (select o.name from open_fn o)
                        and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')))
  union all
  select 'B6', 'a shop that has not chosen a way takes no bookings',
         public.svc_rules('{"businessType": "service"}'::jsonb) -> 'mode' = 'null'::jsonb
         and public.svc_rules('{"businessType": "product", "booking": {"mode": "visit"}}'::jsonb) -> 'mode' = 'null'::jsonb
         and public.svc_rules('{"businessType": "service", "booking": {"mode": "visit"}}'::jsonb) ->> 'mode' = 'visit'
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
