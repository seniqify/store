-- READ-ONLY: what the live database allows a browser to do. One SELECT, no
-- shop or customer data in the answer. For the things the repo cannot show,
-- because they were made in the dashboard: orders, mobile_products, the photo
-- store, get_product_sales. Copy the whole result back.
select 'A table open without row level security' as what, c.relname::text as name, '' as detail
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
   and (has_any_column_privilege('anon', c.oid, 'select, insert, update') or has_table_privilege('anon', c.oid, 'delete')
     or has_any_column_privilege('authenticated', c.oid, 'select, insert, update') or has_table_privilege('authenticated', c.oid, 'delete'))
union all
select 'B view that skips row level security', c.relname::text,
       (select string_agg(a.attname, ', ' order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
   and not coalesce(array_to_string(c.reloptions, ',') ~* 'security_invoker=(true|on|1)', false)
   and (has_any_column_privilege('anon', c.oid, 'select') or has_any_column_privilege('authenticated', c.oid, 'select'))
union all
select 'C policy', p.schemaname || '.' || p.tablename || ' / ' || p.policyname,
       p.permissive || ' ' || p.cmd || ' to ' || array_to_string(p.roles, ',') || ' using ' || coalesce(p.qual, '-') || ' check ' || coalesce(p.with_check, '-')
  from pg_policies p
 where p.schemaname = 'storage' or (p.schemaname = 'public' and (p.tablename in ('orders', 'store_views', 'ai_searches', 'stores', 'product_reviews', 'otp_codes', 'pending_signups') or p.roles && array['anon', 'public']::name[]))
union all
select 'D photo or file store', b.id, case when b.public then 'public' else 'private' end || ', limit ' || coalesce(b.file_size_limit::text, 'none')
  from storage.buckets b
union all
select 'E function a browser can call and no SQL file has', f.proname::text, pg_get_functiondef(f.oid)
  from pg_proc f
 where f.pronamespace = 'public'::regnamespace and f.proname in ('get_product_sales', 'decrement_stock_on_order')
union all
select 'F orders column', a.attname::text,
       format_type(a.atttypid, a.atttypmod) || case when a.attnotnull then ', never empty' else '' end
  from pg_attribute a
 where a.attrelid = 'public.orders'::regclass and a.attnum > 0 and not a.attisdropped
 order by 1, 2;
