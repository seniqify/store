-- ===========================================================================
--  PocketLink Studio, part 2  --  VERIFY (read-only). Every line must say PASS.
-- ===========================================================================
with checks(id, what, ok) as (
  select 'P1', 'a design may have 40,000 characters, and the draft table takes it',
         (select p.prosrc like '%> 40000%' and p.prosrc like '%[<>]%' from pg_proc p where p.oid = to_regprocedure('public.studio_clean(jsonb)'))
         and (select count(*) = 1 and bool_and(pg_get_constraintdef(c.oid) like '%60000%') from pg_constraint c where c.conrelid = 'public.studio_themes'::regclass and pg_get_constraintdef(c.oid) like '%length%draft%')
  union all
  select 'P2', 'a theme keeps what the owner filled in, still asks for the PIN, and is open to shops',
         (select p.prosecdef and p.prosrc like '%verify_store_pin(p_slug, p_hashed_pin)%' and p.prosrc like '%lookOwn%' and p.prosrc like '%> 20000%' and p.prosrc like '%studio_themes%'
                 and has_function_privilege('anon', p.oid, 'execute') and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%'
            from pg_proc p where p.oid = to_regprocedure('public.app_store_look(text,text,jsonb)'))
  union all
  select 'P3', 'no shop keeps more than it may',
         not exists (select 1 from public.stores s where length(coalesce(s.config #>> '{theme,look,own}', s.config #>> '{theme,lookOwn}', '')) > 20000)
  union all
  select 'P4', 'five rules for the photos of the team, three of them on top of every other rule',
         (select count(*) = 5 and count(*) filter (where permissive = 'RESTRICTIVE') = 3 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'studio\_photos\_%')
  union all
  select 'P5', 'photos of shops are not touched by them',
         public.studio_photo_ok('product-images', 'any-shop/photo.jpg') and public.studio_photo_ok('product-images', 'photo.jpg') and public.studio_photo_ok('sales-bills', '_studio/x.jpg') and public.studio_photo_ok(null, null)
  union all
  select 'P6', 'without a sign-in nobody writes in the folder of the team',
         not public.studio_photo_ok('product-images', '_studio/x.jpg')
  union all
  select 'P7', 'everybody who uploads a photo can be asked',
         has_function_privilege('anon', 'public.studio_photo_ok(text,text)', 'execute') and has_function_privilege('authenticated', 'public.studio_photo_ok(text,text)', 'execute')
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from checks order by id;
