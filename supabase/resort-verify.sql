-- =============================================================================
--  Restaurant, lodge and resort  --  VERIFY (read-only)
--  Every line must say PASS.
-- =============================================================================
with fn as (
  select p.oid, p.proname as name, p.prosecdef as definer, p.proconfig as cfg, p.prosrc as src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname ~ '^stay_'
), open_fn(name) as (
  select unnest(array['stay_shop', 'stay_book', 'stay_booking', 'stay_change', 'stay_board', 'stay_alerts', 'stay_set', 'stay_add', 'stay_room',
                      'stay_register', 'stay_cards', 'stay_free', 'stay_staff', 'stay_team', 'stay_team_do', 'stay_guests', 'stay_table_bill'])
), checks(id, what, ok) as (
  select 'S1', 'the three new tables are there, with row security on and no policy',
         (select count(*) = 3 and bool_and(c.relrowsecurity) from pg_class c where c.oid in (
            to_regclass('public.stay_services'), to_regclass('public.stay_stops'), to_regclass('public.stay_jobs')))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename ~ '^stay_')
  union all
  select 'S2', 'no browser role has a right on any table of the hotel, or on the staff',
         not exists (select 1 from unnest(array['anon', 'authenticated']) r,
                       unnest(array['stay_bookings', 'stay_nights', 'stay_rooms', 'stay_services', 'stay_stops', 'stay_jobs', 'dine_staff', 'dine_sessions']) t,
                       unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t, a))
  union all
  select 'S3', '76 functions, all with a fixed search_path',
         (select count(*) = 76 and bool_and(coalesce(array_to_string(f.cfg, ',') like '%search_path=%', false)) from fn f)
  union all
  select 'S4', 'the calls of guests, desk and staff are open to the browser',
         (select count(*) = 17 and bool_and(has_function_privilege('anon', f.oid, 'execute') and f.definer) from fn f join open_fn o on o.name = f.name)
  union all
  select 'S5', 'every other function, the money ones too, is closed to the browser',
         not exists (select 1 from fn f where f.name not in (select o.name from open_fn o)
                        and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')))
  union all
  select 'S6', 'every call of the desk and the staff asks for the PIN first',
         not exists (select 1 from fn f where f.name in ('stay_board', 'stay_alerts', 'stay_set', 'stay_add', 'stay_room', 'stay_register', 'stay_cards', 'stay_staff', 'stay_team', 'stay_team_do', 'stay_guests', 'stay_table_bill')
                        and f.src !~ '(stay_can|verify_store_pin)\(p_slug, p_hashed_pin')
  union all
  select 'S7', 'waiters have a PIN, and everybody who was there before is a waiter',
         not exists (select 1 from public.dine_staff w where w.role = 'waiter' and w.pin_hash is null)
  union all
  select 'S8', 'a hotel of today: nothing costs more, no spa, no activities',
         public.stay_more('{"businessType": "restaurant", "stay": {"on": true, "gst": 5}}'::jsonb) -> 'spa' = 'null'::jsonb
         and public.stay_more('{"businessType": "restaurant", "stay": {"on": true, "gst": 5}}'::jsonb) -> 'act' = 'null'::jsonb
         and not exists (select 1 from jsonb_array_elements(public.stay_more('{"businessType": "restaurant", "stay": {"on": true}}'::jsonb) -> 'house') x where x.value ->> 'price' <> '0')
  union all
  select 'S9', 'nobody has a bill yet that does not add up',
         not exists (select 1 from public.stay_bookings b, jsonb_array_elements(b.bills) x
                      where (x.value ->> 'total')::numeric <> (select coalesce(sum((l.value ->> 'amt')::numeric), 0) from jsonb_array_elements(x.value -> 'lines') l))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
