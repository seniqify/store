-- manage-queue: a shop's dashboard requests stop waiting for each other.
--
-- 2026-12-24: on a big shop, Coins, Reviews and other cards said "couldn't
-- load" or "canceling statement due to statement timeout". Server log, last 20
-- hours: 191 dashboard requests cancelled at the API's 3 s limit, 90 of them
-- while only waiting for verify_store_pin's lock. Two causes, both fixed here.
--
-- 1. verify_store_pin took one exclusive lock per shop, held until the request
--    ended, on every request, right PIN or wrong. So all requests of a shop,
--    from every phone and computer, ran one after another. Now only WRONG PINs
--    run one at a time; correct ones share the lock. The limits (10 per address,
--    50 per shop, 15 minutes), what is recorded, and the rule that guesses sent
--    together cannot get past the limit are unchanged.
--
-- 2. get_review_ask_auto (Home, WhatsApp, Reviews) was the request most often
--    holding that lock. It passed every order of the last 30 days, abandoned
--    carts included, with the shop's whole config, to review_ask_ok. Now it
--    looks at delivered orders first, which is that function's own first rule,
--    and passes the two numbers it reads. Same count.
--
-- Same names, signatures, owners and grants (create or replace keeps them). No
-- table, row, trigger or policy is touched.
--
-- security-phase-3a-forward.sql and review-asks-auto-forward.sql hold the OLDER
-- bodies: running either again would bring the queue back.
--
-- Run ONCE in the Supabase SQL editor, then manage-queue-verify.sql.
-- Idempotent. Undo: manage-queue-ROLLBACK.sql.

begin;

set local lock_timeout = '3s';

do $pre$
declare
  v_pin text := (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.verify_store_pin(text,text)'));
  v_ask text := (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.get_review_ask_auto(text,text)'));
begin
  -- Exactly the reviewed live version, or this one (a harmless re-run).
  if v_pin is null or v_pin not in ('df20b1251e153819bf92cca5e9e2694e', '11a4d4908eb7cbe578f128ef388c62eb') then
    raise exception 'preflight: verify_store_pin is not the reviewed version (md5 %) -- nothing changed', v_pin;
  end if;
  if v_ask is null or v_ask not in ('a255e0d45758e4a6e3869fb4ee3f500a', 'a64c880df82edf5c518cfb9792fa45d9') then
    raise exception 'preflight: get_review_ask_auto is not the reviewed version (md5 %) -- nothing changed', v_ask;
  end if;
end
$pre$;

create or replace function public.verify_store_pin(p_slug text, p_hashed_pin text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
declare
  c_window     constant interval := interval '15 minutes';
  c_max_ip     constant integer  := 10;   -- per address, per store
  c_max_store  constant integer  := 50;   -- store-wide ceiling
  c_lock_ns    constant integer  := 774412;  -- this throttle's lock space
  v_ip         text;
  v_fails_ip   integer := 0;
  v_fails_slug integer := 0;
  v_ok         boolean;
  v_k_slug     integer;
  v_k_ip       integer;
begin
  -- Caller address, when PostgREST forwards one. Absent (or malformed) simply
  -- means the per-IP limit cannot apply; the store-wide ceiling still does.
  begin
    v_ip := nullif(btrim(split_part(
      coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''),
      ',', 1)), '');
  exception when others then
    v_ip := null;
  end;

  -- Already locked out: record the attempt (so the window keeps sliding for a
  -- persistent attacker) and refuse WITHOUT touching the stored PIN. No lock is
  -- needed to see a limit that is already passed, and taking none means someone
  -- hammering a shop with wrong PINs does not hold up its owner.
  select
    count(*) filter (where v_ip is not null and ip = v_ip),
    count(*)
  into v_fails_ip, v_fails_slug
  from public.pin_attempts
  where slug = p_slug
    and kind = 'pin'
    and not success
    and attempted_at > now() - c_window;

  if (v_ip is not null and v_fails_ip >= c_max_ip) or v_fails_slug >= c_max_store then
    insert into public.pin_attempts (slug, ip, success, kind)
    values (p_slug, v_ip, false, 'pin');
    return false;
  end if;

  select exists (
    select 1 from public.stores
    where slug = p_slug and pin = p_hashed_pin
  ) into v_ok;

  -- Serialize the guesses, not the shop. Guesses that arrive together all pass
  -- the look above, so the answer is only given after counting again under a
  -- lock on both budgets. A WRONG PIN takes it exclusively: one at a time, and
  -- each sees every failure before it. A CORRECT PIN takes it shared: it still
  -- waits for wrong guesses ahead of it and counts them, so it cannot slip past
  -- the limit in a burst, but correct requests never wait for each other. The
  -- lock lasts until the request ends, and Manage sends many requests at once:
  -- when it was exclusive for everyone, one slow list made every other request
  -- of that shop queue until the API's 3 s limit cancelled it.
  -- Keys are always taken in ascending order, so two callers cannot wait on
  -- each other. Transaction-scoped: never leaked by a pooled connection.
  v_k_slug := pg_catalog.hashtext('pin:slug:' || p_slug);
  v_k_ip   := case when v_ip is null then v_k_slug
                   else pg_catalog.hashtext('pin:ip:' || p_slug || ':' || v_ip) end;
  if v_ok then
    perform pg_catalog.pg_advisory_xact_lock_shared(c_lock_ns, least(v_k_slug, v_k_ip));
    perform pg_catalog.pg_advisory_xact_lock_shared(c_lock_ns, greatest(v_k_slug, v_k_ip));
  else
    perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, least(v_k_slug, v_k_ip));
    perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, greatest(v_k_slug, v_k_ip));
  end if;

  select
    count(*) filter (where v_ip is not null and ip = v_ip),
    count(*)
  into v_fails_ip, v_fails_slug
  from public.pin_attempts
  where slug = p_slug
    and kind = 'pin'
    and not success
    and attempted_at > now() - c_window;

  -- The limit was reached while waiting: refuse, right or wrong.
  if (v_ip is not null and v_fails_ip >= c_max_ip) or v_fails_slug >= c_max_store then
    insert into public.pin_attempts (slug, ip, success, kind)
    values (p_slug, v_ip, false, 'pin');
    return false;
  end if;

  -- Successes are NOT recorded: the limit counts only failures, and
  -- new_orders_since calls this every 15 seconds from every open dashboard.
  -- A correct PIN does NOT clear earlier failures either -- that clear would
  -- reset an attacker's count four times a minute while the real seller has
  -- Manage open. Failures age out of the 15-minute window on their own.
  if not v_ok then
    insert into public.pin_attempts (slug, ip, success, kind)
    values (p_slug, v_ip, false, 'pin');
  end if;

  -- Opportunistic pruning -- roughly one call in a hundred pays for it, so the
  -- ledger cannot grow without bound and no scheduled job is needed.
  if random() < 0.01 then
    delete from public.pin_attempts where attempted_at < now() - interval '2 days';
  end if;

  return v_ok;
end;
$function$;

create or replace function public.get_review_ask_auto(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
declare
  s        public.store_message_settings%rowtype;
  v_has_s  boolean;
  v_config jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return null;
  end if;
  select * into s from public.store_message_settings m where m.store_slug = p_slug;
  v_has_s := found;
  -- Only the two numbers review_ask_ok reads: a big shop's whole config is 70 KB
  -- and was handed to that function once per order.
  select jsonb_build_object('whatsappNumber', st.config ->> 'whatsappNumber', 'ownerPhone', st.config ->> 'ownerPhone')
    into v_config from public.stores st where st.slug = p_slug;

  return jsonb_build_object(
    'on',       v_has_s and s.review_ask_auto,
    'days',     case when v_has_s then s.review_ask_days else 2 end,
    'lang',     case when v_has_s then s.review_ask_lang else 'en' end,
    'couriers', case when v_has_s then s.review_ask_couriers else true end,
    'manual',   case when v_has_s then s.review_ask_manual else true end,
    'since',    case when v_has_s then s.review_ask_since end,
    'price_paise',   public.review_ask_price_paise(),
    'balance_paise', coalesce((select w.balance_paise from public.store_wallets w where w.store_slug = p_slug), 0),
    'to_ask', (select count(*) from public.orders o
                where o.store_slug = p_slug
                  and coalesce(o.delivered_at, o.created_at) > now() - interval '30 days'
                  and o.status = 'delivered'   -- review_ask_ok's own first rule, checked before calling it
                  and public.review_ask_ok(o, v_config)
                  and public.review_ask_fresh(o.id)),
    'auto_30d', (select count(*) from public.review_ask_sends x
                  where x.store_slug = p_slug and x.source = 'auto' and x.status = 'sent'
                    and x.created_at > now() - interval '30 days'),
    'auto_reviewed_30d', (select count(*) from public.review_ask_sends x
                           where x.store_slug = p_slug and x.source = 'auto' and x.status = 'sent'
                             and x.created_at > now() - interval '30 days'
                             and exists (select 1 from public.product_reviews r where r.order_id = x.order_id)));
end;
$function$;

commit;
