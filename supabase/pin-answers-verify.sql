-- Verifier for pin-answers-forward.sql. READ-ONLY: one SELECT, it calls none of
-- the functions. After the forward: every row PASS.
with want(sig, body) as (values
    ('public.get_store_whatsapp(text,text)', '537f4c938c2f0e726c1922cb2fbd247f'),
    ('public.set_store_whatsapp(text,text,text,text,jsonb)', 'dc983043352ad6de268ce810f239d15e'),
    ('public.indiapost_mark_shipped(text,text,jsonb)', '8e32231c6686df666000ee74c04b95fb'),
    ('public.indiapost_set_state(text,text,uuid,text)', '07ba18de995db8000e8e5f7d75532532'),
    ('public.issue_review_invite(text,text,uuid)', '3825fffd30d846ec3ea9c76a6663ade0'),
    ('public.mark_self_delivered(text,text,uuid,numeric)', 'aabd217fd77dd2b2816d73dd4c9905ee'),
    ('public.reply_to_review(text,text,uuid,text)', '213ff0af4460b9baec97be5f39fdefe1'),
    ('public.report_review(text,text,uuid,text)', '1202402e2e94435212c5ef600a4d7df6'),
    ('public.set_review_ask_auto(text,text,boolean,integer,text,boolean,boolean)', '2c39b322c8efebc92eb9a57b5d1d33d9'),
    ('public.set_review_ask_skip(text,text,uuid,boolean)', '1fc43cf3e2c2e24199288592a60fdf52')
)
select 'P1 ' || w.sig as check, case when md5(replace(p.prosrc, chr(13), '')) = w.body then 'PASS' else 'FAIL' end as result
  from want w left join pg_proc p on p.oid = to_regprocedure(w.sig)
union all
select 'P2 the shop''s app may still call ' || w.sig,
       case when has_function_privilege('anon', to_regprocedure(w.sig), 'execute')
             and has_function_privilege('authenticated', to_regprocedure(w.sig), 'execute') then 'PASS' else 'FAIL' end
  from want w
union all
select 'P3 no function called from a browser stops with an error on a wrong PIN',
       case when not exists (
         select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute')
            and p.prosrc ~* 'verify_store_pin\([^;]*then\s+raise exception') then 'PASS' else 'FAIL' end
order by 1;
