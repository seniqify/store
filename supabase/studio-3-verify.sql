-- ===========================================================================
--  PocketLink Studio, parts 3 and 4  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with fn(name, o) as (
  select x, to_regprocedure(x) from unnest(array['public.studio_clean(jsonb)', 'public.studio_fits(jsonb)', 'public.studio_row(public.studio_themes)', 'public.studio_tests_of(public.studio_themes)',
    'public.studio_save(text,integer,jsonb)', 'public.studio_test(text,text,boolean)', 'public.studio_sell(text,integer,integer,text)', 'public.studio_delete(text)',
    'public.app_store(text,text)', 'public.app_store_app(text,text,text,jsonb)']) x
), checks(id, what, ok) as (
  select 'R1', 'a theme may have 80,000 characters, a widget 40,000, and the draft table takes them',
         (select p.prosrc like '%then 80000 else 40000%' and p.prosrc like '%[<>]%' from pg_proc p where p.oid = to_regprocedure('public.studio_clean(jsonb)'))
         and (select count(*) = 1 and bool_and(pg_get_constraintdef(c.oid) like '%110000%') from pg_constraint c where c.conrelid = 'public.studio_themes'::regclass and pg_get_constraintdef(c.oid) like '%length%draft%')
  union all
  select 'R2', 'ids of themes and of widgets, and no others',
         (select count(*) = 1 and bool_and(pg_get_constraintdef(c.oid) like '%s[tw]-%') from pg_constraint c where c.conrelid = 'public.studio_themes'::regclass and c.conname = 'studio_themes_id_check')
         and not exists (select 1 from public.studio_themes t where (t.id like 'sw-%') <> (t.draft #>> '{d,wid}' is not null))
  union all
  select 'R3', 'every function is there, runs as its owner where it must and with a fixed search path',
         (select count(*) = 10 and bool_and(f.o is not null and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%' and (p.prosecdef or f.name like '%studio_clean%')) from fn f left join pg_proc p on p.oid = f.o)
  union all
  select 'R4', 'a visitor can call nothing of Studio; a shop can call the App store',
         (select bool_and(has_function_privilege('anon', f.o, 'execute') = (f.name like 'public.app%')) from fn f)
  union all
  select 'R5', 'the team calls saving, testing, selling and deleting, and not the helpers',
         (select bool_and(has_function_privilege('authenticated', f.o, 'execute') = (f.name ~ 'studio_(save|test|sell|delete)\(')) from fn f where f.name like 'public.studio%')
  union all
  select 'R6', 'the list of widget tests is closed to the browser',
         (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.studio_widget_tests'))
         and not has_table_privilege('anon', 'public.studio_widget_tests', 'select') and not has_table_privilege('authenticated', 'public.studio_widget_tests', 'select')
  union all
  select 'R7', 'switching a widget on still asks for the PIN and for the purchase, and writes the design that is sold',
         (select p.prosrc like '%verify_store_pin(p_slug, p_hashed_pin)%' and p.prosrc like '%store_item_owned%' and p.prosrc like '%t.live -> ''d''%' and p.prosrc like '%> 16000%' from pg_proc p where p.oid = to_regprocedure('public.app_store_app(text,text,text,jsonb)'))
  union all
  select 'R8', 'a draft still goes only on our own shops',
         (select p.prosrc like '%public.studio_shops()%' and p.prosrc like '%42501%' from pg_proc p where p.oid = to_regprocedure('public.studio_test(text,text,boolean)'))
         and not exists (select 1 from public.studio_widget_tests b where not b.store_slug = any (public.studio_shops()))
  union all
  select 'R9', 'for which shops a widget is',
         public.studio_fits('{"d":{"wid":"pop","fits":["product","service"]}}') = array['product', 'service', 'service-plain'] and public.studio_fits('{"d":{"base":""}}') = array['product']
  union all
  select 'R10', 'no widget of Studio is on a shop that did not buy it, except on our own for a test',
         not exists (select 1 from public.stores s, jsonb_object_keys(case when jsonb_typeof(s.config -> 'apps') = 'object' then s.config -> 'apps' else '{}'::jsonb end) k
                      where k like 'sw-%' and not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = k) and not s.slug = any (public.studio_shops()))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by length(id), id;
