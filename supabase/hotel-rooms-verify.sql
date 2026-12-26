-- =============================================================================
--  Hotel and lodge: room bookings and the front desk  --  VERIFY (read-only)
--  Every line must say PASS.
-- =============================================================================
with fn as (
  select p.oid, p.proname as name, p.prosecdef as definer, p.proconfig as cfg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname ~ '^stay_'
), open_fn(name) as (
  select unnest(array['stay_shop', 'stay_book', 'stay_booking', 'stay_change', 'stay_board', 'stay_alerts', 'stay_set', 'stay_add', 'stay_room',
                      'stay_register', 'stay_cards'])
), checks(id, what, ok) as (
  select 'R1', 'the three tables are there, with row security on and no policy',
         (select count(*) = 3 and bool_and(c.relrowsecurity) from pg_class c where c.oid in (
            to_regclass('public.stay_bookings'), to_regclass('public.stay_nights'), to_regclass('public.stay_rooms')))
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename ~ '^stay_')
  union all
  select 'R2', 'no browser role has a right on them',
         not exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['stay_bookings', 'stay_nights', 'stay_rooms']) t,
                       unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t, a))
  union all
  select 'R3', 'one room and one night can be given only once',
         exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.stay_nights') and c.contype = 'p' and array_length(c.conkey, 1) = 3)
  union all
  select 'R4', '47 functions, all with a fixed search_path',
         (select count(*) = 47 and bool_and(coalesce(array_to_string(f.cfg, ',') like '%search_path=%', false)) from fn f)
  union all
  select 'R5', 'the guest and front desk calls are open to the browser',
         (select count(*) = 11 and bool_and(has_function_privilege('anon', f.oid, 'execute') and f.definer) from fn f join open_fn o on o.name = f.name)
  union all
  select 'R6', 'every other function, the money ones too, is closed to the browser',
         not exists (select 1 from fn f where f.name not in (select o.name from open_fn o)
                        and (has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute')))
  union all
  select 'R7', 'only a restaurant that turned rooms on, with a room, takes bookings',
         public.stay_rules('{"businessType": "restaurant"}'::jsonb) -> 'on' = 'false'::jsonb
         and public.stay_rules('{"businessType": "restaurant", "stay": {"on": true, "types": []}}'::jsonb) -> 'on' = 'false'::jsonb
         and public.stay_rules('{"businessType": "product", "stay": {"on": true, "types": [{"id": "a", "price": 900, "rooms": ["1"]}]}}'::jsonb) -> 'on' = 'false'::jsonb
         and public.stay_rules('{"businessType": "restaurant", "stay": {"on": true, "types": [{"id": "a", "price": 900, "rooms": ["1"]}]}}'::jsonb) -> 'on' = 'true'::jsonb
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
