-- =============================================================================
--  Bookings, part 2 ("they ask for a price")  --  VERIFY (read-only)
--  Every line must say PASS.
-- =============================================================================
with fn as (
  select p.oid, p.proname as name, p.prosecdef as definer, p.proconfig as cfg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname ~ '^svc_'
), open_fn(name) as (
  select unnest(array['svc_shop', 'svc_slots', 'svc_book', 'svc_booking', 'svc_change', 'svc_board', 'svc_alerts', 'svc_set', 'svc_add',
                      'svc_break_off', 'svc_team_save', 'svc_due', 'svc_due_sent', 'svc_work', 'svc_work_set',
                      'svc_days', 'svc_ask', 'svc_quote', 'svc_quote_answer', 'svc_quote_set', 'svc_lists_save', 'svc_add_event'])
), later(name) as (                                     -- opened by service-messages-forward.sql
  select unnest(array['svc_msg_info', 'svc_due_send'])
), checks(id, what, ok) as (
  select 'Q1', 'the two new tables have row security on, no policy, and no right for a browser',
         (select count(*) = 2 and bool_and(c.relrowsecurity) from pg_class c where c.oid in (to_regclass('public.svc_quotes'), to_regclass('public.svc_lists')))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename ~ '^svc_')
         and not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['svc_quotes', 'svc_lists', 'svc_bookings']) t,
                           unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t, a))
  union all
  select 'Q2', 'the new booking columns are there',
         (select count(*) = 6 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'svc_bookings'
             and c.column_name in ('title', 'disc', 'photos', 'quote_id', 'adv_how', 'adv_said_at'))
  union all
  select 'Q3', '19 new functions, and every one of bookings has a fixed search_path',
         (select count(*) = 19 from fn f where f.name in ('svc_sum', 'svc_first', 'svc_quote_sum', 'svc_items', 'svc_tell', 'svc_left', 'svc_days', 'svc_quote_json', 'svc_ask', 'svc_quote',
            'svc_quote_book', 'svc_quote_answer', 'svc_quote_set', 'svc_lists_save', 'svc_add_event', 'svc_due_rows', 'svc_photo_who', 'svc_photo_add', 'svc_photo_off'))
         and (select bool_and(coalesce(array_to_string(f.cfg, ',') like '%search_path=%', false)) from fn f)
  union all
  select 'Q4', 'the 22 customer, worker and owner calls are open to the browser',
         (select count(*) = 22 and bool_and(has_function_privilege('anon', f.oid, 'execute') and f.definer) from fn f join open_fn o on o.name = f.name)
  union all
  select 'Q5', 'every other function, money and photos too, is closed to the browser',
         not exists (select 1 from fn f where f.name not in (select o.name from open_fn o) and f.name not in (select l.name from later l)
                        and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')))
  union all
  select 'Q6', 'the third way to start is known, the first two are as before',
         public.svc_rules('{"businessType": "service", "booking": {"mode": "quote", "gap": 30}}'::jsonb) @> '{"mode": "quote", "gap": 0, "ahead": 180, "valid": 7}'::jsonb
         and public.svc_rules('{"businessType": "service", "booking": {"mode": "visit"}}'::jsonb) @> '{"mode": "visit", "gap": 30, "ahead": 30}'::jsonb
         and public.svc_rules('{"businessType": "product", "booking": {"mode": "quote"}}'::jsonb) -> 'mode' = 'null'::jsonb
  union all
  select 'Q7', 'photos have their own place, up to 3 MB, pictures only',
         exists (select 1 from storage.buckets s where s.id = 'booking-photos' and s.file_size_limit <= 3145728 and s.allowed_mime_types <@ array['image/jpeg', 'image/png', 'image/webp'])
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
