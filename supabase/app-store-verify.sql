-- ===========================================================================
--  App store, part 1  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with t(name) as (
  values ('store_items'), ('store_item_orders'), ('store_item_owned')
), open_fn(sig) as (
  values ('public.app_store(text,text)'), ('public.app_store_look(text,text,jsonb)')
), server_fn(sig) as (
  values ('public.app_store_start(text,text,text)'), ('public.app_store_paid(text,text,integer)')
), admin_fn(sig) as (
  values ('public.admin_app_store()'), ('public.admin_app_store_set(text,integer,boolean,text)')
), checks(id, what, ok) as (
  select 'S1', 'the three tables are there, closed to browsers, with row security on and no policy',
         (select count(*) = 3 and bool_and(c.relrowsecurity) from t join pg_class c on c.oid = to_regclass('public.' || t.name))
         and not exists (select 1 from t, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) a
                          where has_table_privilege(r, 'public.' || t.name, a))
         and not exists (select 1 from pg_policies p join t on t.name = p.tablename where p.schemaname = 'public')
  union all
  select 'S2', 'six themes, every one with a price',
         (select count(*) >= 6 and bool_and(price_paise >= 100) from public.store_items where kind = 'theme')
  union all
  select 'S3', 'the shop''s two functions are open to the browser and check the PIN',
         (select count(*) = 2 and bool_and(has_function_privilege('anon', p.oid, 'execute') and p.prosecdef and p.prosrc like '%verify_store_pin(p_slug, p_hashed_pin)%')
            from open_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'S4', 'only the server can start or finish a payment',
         (select count(*) = 2 and bool_and(has_function_privilege('service_role', p.oid, 'execute')
                                           and not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'))
            from server_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'S5', 'Admin''s two functions ask for the admin role and are closed to visitors',
         (select count(*) = 2 and bool_and(p.prosrc like '%admin_require(%' and not has_function_privilege('anon', p.oid, 'execute'))
            from admin_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'S6', 'the rule about a shop''s theme runs on every save',
         exists (select 1 from pg_trigger g where g.tgrelid = 'public.stores'::regclass and g.tgname = 'stores_look_guard' and g.tgenabled = 'O')
  union all
  select 'S7', 'no shop wears a theme it does not own',
         not exists (select 1 from public.stores s where s.config #> '{theme,look}' is not null and not s.config ? 'purgedAt'
                        and not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = s.config #>> '{theme,look,id}'))
  union all
  select 'S8', 'an App store payment can be invoiced, without the Coins'' SAC code',
         (select prosrc like '%''plan'', ''coins'', ''app''%' from pg_proc where oid = to_regprocedure('public.pl_invoice_record(text,text,text,text,text,integer,timestamptz,text,text,date,date,text)'))
         and (select prosrc like '%when ''coins'' then v_sel.sac_coins end%' from pg_proc where oid = to_regprocedure('public.pl_invoice_issue(uuid)'))
  union all
  select 'S9', 'every function has a fixed search_path',
         (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname ~ '^app_store' or p.proname ~ '^admin_app_store' or p.proname = 'stores_look_guard'))
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
