-- Undo manage-queue-forward.sql: the two functions exactly as they were
-- (security-phase-3a-forward.sql and review-asks-auto-forward.sql).
-- A shop's dashboard requests then queue behind each other again. Idempotent.

begin;

set local lock_timeout = '3s';

do $pre$
declare
  v_pin text := (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.verify_store_pin(text,text)'));
  v_ask text := (select md5(replace(prosrc, chr(13), '')) from pg_proc where oid = to_regprocedure('public.get_review_ask_auto(text,text)'));
begin
  -- Exactly the reviewed older version, or this one (a harmless re-run).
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

  -- Serialize the decision. Counting failures and then recording one is a
  -- check-then-act: without this, guesses that arrive together all read the
  -- same count, all find room under the cap, and the limit bounds nothing but a
  -- patient attacker. Both budgets are locked -- one address can hit many
  -- stores and one store is hit from many addresses -- and the keys are always
  -- taken in ascending order, so two callers cannot wait on each other.
  -- Transaction-scoped: released on commit, never leaked by a pooled connection.
  v_k_slug := pg_catalog.hashtext('pin:slug:' || p_slug);
  v_k_ip   := case when v_ip is null then null
                   else pg_catalog.hashtext('pin:ip:' || p_slug || ':' || v_ip) end;
  if v_k_ip is null or v_k_ip = v_k_slug then
    perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, v_k_slug);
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

  -- Locked out: record the attempt (so the window keeps sliding for a
  -- persistent attacker) and refuse WITHOUT touching the stored PIN.
  if (v_ip is not null and v_fails_ip >= c_max_ip) or v_fails_slug >= c_max_store then
    insert into public.pin_attempts (slug, ip, success, kind)
    values (p_slug, v_ip, false, 'pin');
    return false;
  end if;

  select exists (
    select 1 from public.stores
    where slug = p_slug and pin = p_hashed_pin
  ) into v_ok;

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
  select st.config into v_config from public.stores st where st.slug = p_slug;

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
