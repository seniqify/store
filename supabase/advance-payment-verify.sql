-- =============================================================================
--  Advance payment, part 1  --  VERIFY (read-only). Every row must say PASS.
-- =============================================================================
with c as (
  select
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'orders'
        and column_name in ('advance_due', 'advance_paid', 'advance_paid_at', 'advance_ref', 'advance_reasons')) as cols,
    to_regprocedure('public.advance_rule(text,text,numeric,text,text,uuid)') as rule_fn,
    to_regprocedure('public.advance_quote(text,text,numeric,text,text)') as quote_fn,
    to_regprocedure('public.order_advance_waive(text,text,uuid)') as waive_fn,
    to_regprocedure('public.advance_sweep(timestamptz)') as sweep_fn
)
select 'V1 the five order columns exist' as check,
       case when cols = 5 then 'PASS' else 'FAIL: ' || cols || ' of 5' end as result from c
union all
select 'V2 advance_rule is internal (no anon, no authenticated)',
       case when rule_fn is not null
             and (select prosecdef from pg_proc where oid = rule_fn)
             and not has_function_privilege('anon', rule_fn, 'execute')
             and not has_function_privilege('authenticated', rule_fn, 'execute')
            then 'PASS' else 'FAIL' end from c
union all
select 'V3 advance_quote is open to checkout (anon)',
       case when quote_fn is not null and has_function_privilege('anon', quote_fn, 'execute') then 'PASS' else 'FAIL' end from c
union all
select 'V4 orders_advance_guard runs before every insert',
       case when exists (select 1 from pg_trigger t
                          where t.tgrelid = 'public.orders'::regclass and t.tgname = 'orders_advance_guard'
                            and not t.tgisinternal and t.tgenabled <> 'D'
                            and (t.tgtype & 2) = 2 and (t.tgtype & 4) = 4)
            then 'PASS' else 'FAIL' end
union all
select 'V5 order_advance_waive is PIN-checked and callable',
       case when waive_fn is not null and has_function_privilege('anon', waive_fn, 'execute')
             and position('verify_store_pin' in (select prosrc from pg_proc where oid = waive_fn)) > 0
            then 'PASS' else 'FAIL' end from c
union all
select 'V6 advance_sweep is for the schedule only',
       case when sweep_fn is not null and not has_function_privilege('anon', sweep_fn, 'execute')
             and not has_function_privilege('authenticated', sweep_fn, 'execute')
            then 'PASS' else 'FAIL' end from c
union all
select 'V7 no advance is recorded as paid without being asked',
       case when not exists (select 1 from public.orders where coalesce(advance_paid, 0) > 0 and coalesce(advance_due, 0) <= 0)
            then 'PASS' else 'FAIL' end
union all
select 'V8 a shop without advance payment on is never asked',
       case when coalesce((public.advance_quote('no-such-shop-xyz', '9876543210', 5000, 'Main Road, Pune - 411001', '411001') ->> 'ask')::boolean, false) = false
            then 'PASS' else 'FAIL' end;
