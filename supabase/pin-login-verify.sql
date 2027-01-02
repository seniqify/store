-- Read-only. Run after pin-login-forward.sql (and again after pin-login-close.sql).
with c(id, what, ok) as (
  select 'P1', 'the browser can sign in and out',
         has_function_privilege('anon', 'public.store_login(text,text,boolean)', 'execute') and has_function_privilege('anon', 'public.store_logout(text,text)', 'execute')
  union all select 'P2', 'the browser can not call the inner parts',
         not has_function_privilege('anon', 'public.store_session(text,text)', 'execute') and not has_function_privilege('anon', 'public.store_pin_is(text,text)', 'execute')
     and not has_function_privilege('anon', 'public.store_pin_locked(text,text,boolean)', 'execute') and not has_function_privilege('anon', 'public.store_pin_known(text,text)', 'execute') and not has_function_privilege('anon', 'public.stay_who(text,text,boolean)', 'execute')
  union all select 'P3', 'sessions, settings and tries are not readable',
         not has_table_privilege('anon', 'public.store_sessions', 'select') and not has_table_privilege('authenticated', 'public.store_sessions', 'select')
     and not has_table_privilege('anon', 'public.store_auth_settings', 'select') and not has_table_privilege('anon', 'public.pin_attempts', 'select')
  union all select 'P4', 'stores.pin: not readable, not writable',
         not has_column_privilege('anon', 'public.stores', 'pin', 'select') and not has_column_privilege('authenticated', 'public.stores', 'pin', 'select')
     and not has_column_privilege('anon', 'public.stores', 'pin', 'update') and not has_column_privilege('authenticated', 'public.stores', 'pin', 'update')
  union all select 'P5', 'staff PINs are not readable',
         not has_table_privilege('anon', 'public.dine_staff', 'select') and not has_table_privilege('authenticated', 'public.dine_staff', 'select')
     and not has_table_privilege('anon', 'public.dine_settings', 'select') and not has_table_privilege('authenticated', 'public.dine_settings', 'select')
  union all select 'P6', 'every new PIN becomes bcrypt',
         (select count(*) = 2 from pg_trigger where tgrelid = 'public.stores'::regclass and tgname in ('stores_pin_guard_insert', 'stores_pin_guard_update') and tgenabled <> 'D')
  union all select 'P7', 'verify_store_pin checks the session',
         (select prosrc like '%store_session(%' from pg_proc where oid = 'public.verify_store_pin(text,text)'::regprocedure)
  union all select 'P9', 'WhatsApp codes can still be counted (sign-up and PIN reset)',
         (select pg_get_constraintdef(oid) like '%otp_send%' and pg_get_constraintdef(oid) like '%otp_verify%' and pg_get_constraintdef(oid) like '%blocked%'
            from pg_constraint where conrelid = 'public.pin_attempts'::regclass and conname = 'pin_attempts_kind_known')
  union all select 'P8', 'sign-ins are remembered for 30 days (nothing else tidies them sooner)',
         not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'
                      and p.prosrc ~* 'delete from (public\.)?pin_attempts where attempted_at < now\(\) - interval ''2 days''(?! and kind)')
)
select id, what, case when ok then 'PASS' else 'FAIL' end as result from c
union all
select 'I1', 'the old hash still works (false after pin-login-close.sql)', (select accept_old_hash::text from public.store_auth_settings)
union all
select 'I2', 'shops in bcrypt / all', (select count(*) filter (where pin like '$2a$%') || ' / ' || count(*) from public.stores)
union all
select 'I3', 'shops with a page from before still open in the last hour (wait for 0 or few before pin-login-close.sql)',
       (select count(distinct store_slug)::text from public.store_sessions where token_hash like 'old:%' and pin_mark <> 'wrong' and expires_at > now())
order by 1;
