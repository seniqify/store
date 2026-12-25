-- ===========================================================================
--  UNDO of wa-own-number-forward.sql.
--
--  1. The five existing functions go back to exactly what they were (the same
--     pieces, replaced the other way round).
--  2. No shop sees the new screens, the timer stops, and the browser may no
--     longer call the new functions.
--  The new tables stay: they hold shops' chats. Nothing reads them any more.
--  Shops that connected a number keep using WhatsApp on their phone as always.
-- ===========================================================================

begin;
set local lock_timeout = '3s';

do $patch$
declare
  x       record;
  v_oid   oid;
  v_def   text;
  v_count integer;
begin
  for x in
    select * from (values
      ('wallet_debit', 'wa_auto_cover',
       'select w.balance_paise into v_balance from public.store_wallets w where w.store_slug = p_slug for update;',
       'if public.wa_auto_cover(p_slug, p_ref) then return jsonb_build_object(''ok'', true, ''own'', true, ''balance_paise'', 0); end if;' || chr(10)
       || '  select w.balance_paise into v_balance from public.store_wallets w where w.store_slug = p_slug for update;'),
      ('order_message_claim', 'wa_auto_cover',
       'select count(*)::integer into v_used from public.order_messages m',
       'if exists (select 1 from public.wa_accounts w where w.store_slug = a.store_slug and w.status = ''connected'' and not w.auto_confirm) then' || chr(10)
       || '    return jsonb_build_object(''ok'', false, ''reason'', ''off'');' || chr(10)
       || '  end if;' || chr(10)
       || '  if public.wa_auto_cover(a.store_slug, ''order_msg:'' || v_id) then' || chr(10)
       || '    insert into public.order_messages (id, store_slug, order_id, kind, month, charged, status, debit_ref)' || chr(10)
       || '    values (v_id, a.store_slug, a.id, p_kind, v_month, true, ''sending'', ''order_msg:'' || v_id);' || chr(10)
       || '    return jsonb_build_object(''ok'', true, ''id'', v_id, ''charged'', false, ''own'', true);' || chr(10)
       || '  end if;' || chr(10)
       || '  select count(*)::integer into v_used from public.order_messages m'),
      ('cart_reminders_due', 'wa_own_ready',
       'w.balance_paise >= public.wallet_message_price_paise()',
       '(w.balance_paise >= public.wallet_message_price_paise() or public.wa_own_ready(w.store_slug, ''cart''))'),
      ('ship_updates_due', 'wa_own_ready',
       'w.balance_paise >= public.ship_update_price_paise()',
       '(w.balance_paise >= public.ship_update_price_paise() or public.wa_own_ready(w.store_slug, ''ship''))'),
      ('review_asks_due', 'wa_own_ready',
       'w.balance_paise >= public.review_ask_price_paise()',
       '(w.balance_paise >= public.review_ask_price_paise() or public.wa_own_ready(w.store_slug, ''review''))')
    ) t(fn, marker, was, now_is)
  loop
    select count(*), min(p.oid) into v_count, v_oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn;
    if v_count <> 1 then raise exception 'expected one %, found % - nothing changed', x.fn, v_count; end if;
    v_def := pg_get_functiondef(v_oid);
    continue when position(x.marker in v_def) = 0;        -- already as before
    if position(x.now_is in v_def) = 0 then raise exception '% was changed since - nothing changed', x.fn; end if;
    execute replace(v_def, x.now_is, x.was);
  end loop;
end;
$patch$;

drop trigger if exists stores_wa_purged on public.stores;

update public.wa_config set open_to = '{}', updated_at = now();

do $timer$
begin
  if to_regnamespace('cron') is not null then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'pocketlink-wa-runner';
  end if;
end;
$timer$;

do $grants$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wa\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$grants$;

commit;
