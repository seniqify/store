-- ===========================================================================
--  App store, part 2  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with t(name) as (
  values ('store_item_private'), ('store_order_out')
), open_fn(sig) as (
  values ('public.app_store(text,text)'), ('public.app_store_look(text,text,jsonb)'), ('public.app_store_app(text,text,text,jsonb)'), ('public.app_store_out_test(text,text,text)')
), server_fn(sig) as (
  values ('public.app_store_start(text,text,text)'), ('public.app_store_paid(text,text,integer)'), ('public.app_store_due(integer)'),
         ('public.app_store_out_take(integer)'), ('public.app_store_out_done(bigint,boolean,integer)')
), checks(id, what, ok) as (
  select 'T1', 'the two new tables are closed to browsers, with row security on and no policy',
         (select count(*) = 2 and bool_and(c.relrowsecurity) from t join pg_class c on c.oid = to_regclass('public.' || t.name))
         and not exists (select 1 from t, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) a
                          where has_table_privilege(r, 'public.' || t.name, a))
         and not exists (select 1 from pg_policies p join t on t.name = p.tablename where p.schemaname = 'public')
  union all
  select 'T2', 'the 19 themes, 11 widgets and 7 connectors are there (or more), every one with a price and a kind of shop',
         (select count(*) filter (where kind = 'theme') >= 19 and count(*) filter (where kind = 'widget') >= 11
                 and count(*) filter (where kind = 'connector') >= 7 and bool_and(price_paise >= 100 and cardinality(fits) > 0) from public.store_items)
  union all
  select 'T3', 'the shop''s functions are open to the browser and check the PIN',
         (select count(*) = 4 and bool_and(has_function_privilege('anon', p.oid, 'execute') and p.prosecdef and p.prosrc like '%verify_store_pin(p_slug, p_hashed_pin)%')
            from open_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'T4', 'payments and sending are the server''s only',
         (select count(*) = 5 and bool_and(has_function_privilege('service_role', p.oid, 'execute')
                                           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'))
            from server_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'T5', 'the two things that only the database calls are closed to everybody else',
         not exists (select 1 from unnest(array['public.app_store_kick()', 'public.orders_app_store_out()', 'public.stores_apps_purged()']) f, unnest(array['anon', 'authenticated']) r
                      where has_function_privilege(r, f, 'execute'))
  union all
  select 'T6', 'the rule about themes and apps runs on every save, and new orders go out',
         exists (select 1 from pg_trigger g where g.tgrelid = 'public.stores'::regclass and g.tgname = 'stores_look_guard' and g.tgenabled = 'O')
         and (select prosrc like '%''apps''%' from pg_proc where oid = to_regprocedure('public.stores_look_guard()'))
         and exists (select 1 from pg_trigger g where g.tgrelid = 'public.orders'::regclass and g.tgname = 'trg_app_store_out' and g.tgenabled = 'O')
  union all
  select 'T7', 'no shop uses a theme, widget or connector it does not own',
         not exists (select 1 from public.stores s where s.config #> '{theme,look}' is not null and not s.config ? 'purgedAt'
                        and not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = s.config #>> '{theme,look,id}'))
         and not exists (select 1 from public.stores s, jsonb_object_keys(case when jsonb_typeof(s.config -> 'apps') = 'object' then s.config -> 'apps' else '{}'::jsonb end) k
                          where not s.config ? 'purgedAt' and not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = k))
  union all
  select 'T8', 'no secret address is in a shop''s settings',
         not exists (select 1 from public.stores s where s.config -> 'apps' -> 'orders-sheet' ? 'url' or s.config -> 'apps' -> 'orders-zapier' ? 'url')
  union all
  select 'T9', 'the sender has its secret, and every function has a fixed search_path',
         exists (select 1 from public.automation_secrets where name = 'app-store-run' and length(secret) >= 32)
         and (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname = 'public' and (p.proname ~ '^app_store' or p.proname ~ '^admin_app_store' or p.proname in ('stores_look_guard', 'orders_app_store_out', 'stores_apps_purged')))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
