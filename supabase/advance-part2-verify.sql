-- =============================================================================
--  Advance payment, part 2  --  VERIFY (read-only). Every row must say PASS.
-- =============================================================================
with c as (
  select
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'orders'
        and column_name in ('advance_asked_at', 'advance_unpaid', 'advance_reminded_at', 'advance_remind_status',
                            'advance_refunded', 'advance_refunded_at', 'advance_refund_ref')) as cols,
    to_regprocedure('public.order_advance_ask(text,text,uuid,numeric,text)') as ask_fn,
    to_regprocedure('public.advance_reminders_due(integer,timestamptz)') as due_fn,
    to_regprocedure('public.advance_remind_claim(uuid)') as claim_fn,
    to_regprocedure('public.advance_remind_finish(uuid,boolean,text)') as finish_fn,
    to_regprocedure('public.get_order_by_token(uuid)') as tok_fn,
    to_regprocedure('public.orders_advance_guard()') as guard_fn,
    to_regprocedure('public.advance_sweep(timestamptz)') as sweep_fn
)
select 'P1 the seven new order columns exist' as check,
       case when cols = 7 then 'PASS' else 'FAIL: ' || cols || ' of 7' end as result from c
union all
select 'P2 the owner''s ask is PIN-checked and callable',
       case when ask_fn is not null and has_function_privilege('anon', ask_fn, 'execute')
             and position('verify_store_pin' in (select prosrc from pg_proc where oid = ask_fn)) > 0 then 'PASS' else 'FAIL' end from c
union all
select 'P3 the reminder functions are for the server only',
       case when due_fn is not null and claim_fn is not null and finish_fn is not null
             and not has_function_privilege('anon', due_fn, 'execute') and not has_function_privilege('anon', claim_fn, 'execute')
             and not has_function_privilege('authenticated', claim_fn, 'execute') and not has_function_privilege('anon', finish_fn, 'execute')
            then 'PASS' else 'FAIL' end from c
union all
select 'P4 the buyer''s order page knows the advance',
       case when has_function_privilege('anon', tok_fn, 'execute')
             and position('canPayAdvance' in (select prosrc from pg_proc where oid = tok_fn)) > 0 then 'PASS' else 'FAIL' end from c
union all
select 'P5 a new advance is stamped with when it was asked',
       case when position('new.advance_asked_at := now();' in (select prosrc from pg_proc where oid = guard_fn)) > 0 then 'PASS' else 'FAIL' end from c
union all
select 'P6 the unpaid clock runs from when it was asked',
       case when position('coalesce(o.advance_asked_at, o.created_at)' in (select prosrc from pg_proc where oid = sweep_fn)) > 0
             and not has_function_privilege('anon', sweep_fn, 'execute') then 'PASS' else 'FAIL' end from c
union all
select 'P7 the reminder''s shared secret exists',
       case when exists (select 1 from public.automation_secrets where name = 'advance-remind' and length(secret) >= 40) then 'PASS' else 'FAIL' end
union all
select 'P8 no refund is recorded on an advance never paid',
       case when not exists (select 1 from public.orders where coalesce(advance_refunded, 0) > coalesce(advance_paid, 0)) then 'PASS' else 'FAIL' end;
