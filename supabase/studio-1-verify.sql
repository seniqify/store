-- ===========================================================================
--  PocketLink Studio, part 1  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with t(name) as (
  values ('studio_people'), ('studio_themes'), ('studio_versions'), ('studio_tests')
), team_fn(sig, needs) as (
  values ('public.studio_people_list()', 'people'), ('public.studio_people_set(uuid,boolean)', 'people'), ('public.studio_home()', 'make'), ('public.studio_open(text)', 'make'),
         ('public.studio_save(text,integer,jsonb)', 'make'), ('public.studio_keep(text,text)', 'make'), ('public.studio_test(text,text,boolean)', 'make'),
         ('public.studio_sell(text,integer,integer,text)', 'sell'), ('public.studio_off(text,text)', 'sell'), ('public.studio_delete(text)', 'make')
), inner_fn(sig) as (
  values ('public.studio_listed()'), ('public.studio_can(text)'), ('public.studio_require(text)'), ('public.studio_name(uuid)'), ('public.studio_clean(jsonb)'),
         ('public.studio_fits(jsonb)'), ('public.studio_shops()'), ('public.studio_row(public.studio_themes)')
), checks(id, what, ok) as (
  select 'S1', 'the four tables are closed to browsers, with row security on and no policy',
         (select count(*) = 4 and bool_and(c.relrowsecurity) from t join pg_class c on c.oid = to_regclass('public.' || t.name))
         and not exists (select 1 from t, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) a where has_table_privilege(r, 'public.' || t.name, a))
         and not exists (select 1 from pg_policies p join t on t.name = p.tablename where p.schemaname = 'public')
  union all
  select 'S2', 'every step asks who it is, and only signed-in people can call it',
         (select count(*) = 10 and bool_and(p.prosecdef and p.prosrc like '%studio_require(''' || f.needs || ''')%' and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute'))
            from team_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'S3', 'the inner functions are closed to everybody',
         (select count(*) = 8 and bool_and(not has_function_privilege('anon', p.oid, 'execute') and not has_function_privilege('authenticated', p.oid, 'execute'))
            from inner_fn f join pg_proc p on p.oid = to_regprocedure(f.sig))
  union all
  select 'S4', 'without a sign-in there is no Studio', public.studio_me() is null and not public.studio_can('make')
  union all
  select 'S5', 'a draft can go only on five shops of PocketLink', public.studio_shops() = array['showme', 'hotel-demo', 'salon-demo', 'homeservice-demo', 'decorator-demo']
  union all
  select 'S6', 'no shop wears a draft except those five',
         not exists (select 1 from public.stores s where s.config #> '{theme,look,test}' is not null and not s.slug = any (public.studio_shops()))
  union all
  select 'S7', 'every shop that wears a theme owns it, or is one of our shops testing one',
         not exists (select 1 from public.stores s where s.config #> '{theme,look}' is not null and not s.config ? 'purgedAt'
                        and not exists (select 1 from public.store_item_owned o where o.store_slug = s.slug and o.item_id = s.config #>> '{theme,look,id}')
                        and not exists (select 1 from public.studio_tests x where x.store_slug = s.slug and x.theme_id = s.config #>> '{theme,look,id}'))
  union all
  select 'S8', 'the App store still asks for the PIN and is open to shops, and knows Studio themes',
         (select count(*) = 2 and bool_and(has_function_privilege('anon', p.oid, 'execute') and p.prosecdef and p.prosrc like '%verify_store_pin(p_slug, p_hashed_pin)%' and p.prosrc like '%studio_themes%')
            from unnest(array['public.app_store(text,text)', 'public.app_store_look(text,text,jsonb)']) f join pg_proc p on p.oid = to_regprocedure(f))
  union all
  select 'S9', 'everything from Studio in the store has a price and a live version',
         not exists (select 1 from public.store_items i left join public.studio_themes x on x.id = i.id where i.id like 'st-%' and (i.price_paise < 100 or x.live is null or x.version < 1))
  union all
  select 'S10', 'every function has a fixed search_path',
         (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname ~ '^studio_')
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by length(id), id;
