-- Verifier for orders-phone-index-forward.sql. READ-ONLY: one SELECT.
-- After the forward: every P row PASS.

with ix as (
  select i.indexrelid, i.indisvalid, i.indisready, i.indisunique, i.indpred,
         pg_get_indexdef(i.indexrelid) as def
    from pg_index i
   where i.indexrelid = to_regclass('public.orders_store_phone_idx')
     and i.indrelid = to_regclass('public.orders')
)
select 'P1' as grp, 'P1 the index exists on public.orders' as check_name,
  case when (select count(*) from ix) = 1 then 'PASS' else 'FAIL' end as result
union all
select 'P2', 'P2 it covers shop, phone, then newest order first',
  case when (select def ilike '%(store_slug, customer_phone, created_at desc)%' from ix) then 'PASS' else 'FAIL' end
union all
select 'P3', 'P3 it is ready for use, covers every row, and does not block repeat customers',
  case when (select indisvalid and indisready and indpred is null and not indisunique from ix) then 'PASS' else 'FAIL' end
order by 1;
