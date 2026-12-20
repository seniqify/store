-- =============================================================================
--  App install + order alerts (push notifications)  --  FORWARD
--  (founder-approved mockup GdiMaiqUcFtbc19rJza1Jt, 20 December 2026)
--
--  1. push_subscriptions: the phones and computers that ring.
--       owner     a shop owner's device, added from Manage with the shop PIN
--       customer  a buyer's device, for one order, added from the order screen
--                 with the order's secret link token
--     The same browser can be both (one push subscription per site), so a row
--     is (endpoint, shop, audience, order).
--  2. push_outbox: one row per alert to send. Triggers on orders and reviews
--     add rows; the push-send function sends them (Web Push, VAPID) and records
--     what each push service answered. A device that is gone (404 / 410) is
--     deleted.
--  3. What rings is the shop's choice, config.alerts (Settings > Notifications):
--       on unless switched off   order, paid, confirm, back, summary
--       off unless switched on   delivered, review, stock
--       quiet hours (config.alerts.quiet {on, from, to}, India time): alerts
--       still come, without sound.
--  4. The daily summary at 9 pm India time (push-alerts-schedule.sql).
--
--  Nothing is sent to anyone until a device is added; no message costs Coins.
--  Run once in the SQL editor; safe to run again. Then push-alerts-verify.sql
--  (every row PASS), then push-alerts-schedule.sql. Undo: push-alerts-ROLLBACK.sql.
-- =============================================================================

begin;

do $preflight$
begin
  if to_regclass('public.automation_secrets') is null then
    raise exception 'preflight: public.automation_secrets is missing - nothing changed';
  end if;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise exception 'preflight: pg_net is missing - nothing changed';
  end if;
  if to_regprocedure('public.verify_store_pin(text,text)') is null then
    raise exception 'preflight: verify_store_pin is missing - nothing changed';
  end if;
  if to_regclass('public.reviews') is null then
    raise exception 'preflight: public.reviews is missing - nothing changed';
  end if;
end;
$preflight$;

-- -----------------------------------------------------------------------------
-- 1. Tables. RLS on with no policy: only these functions and the service role.
-- -----------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  endpoint      text not null check (endpoint ~ '^https://[^ ]+$' and length(endpoint) <= 1000),
  p256dh        text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth          text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  store_slug    text not null references public.stores(slug) on delete cascade,
  audience      text not null check (audience in ('owner', 'customer')),
  order_id      uuid references public.orders(id) on delete cascade,
  label         text check (length(label) <= 60),
  created_at    timestamptz not null default now(),
  last_sent_at  timestamptz,
  last_status   integer,
  fail_count    integer not null default 0,
  check ((audience = 'owner') = (order_id is null))
);
create unique index if not exists push_subscriptions_one
  on public.push_subscriptions (endpoint, store_slug, audience, coalesce(order_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists push_subscriptions_store on public.push_subscriptions (store_slug, audience);
create index if not exists push_subscriptions_order on public.push_subscriptions (order_id) where order_id is not null;
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;

create table if not exists public.push_outbox (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  store_slug  text not null,
  audience    text not null check (audience in ('owner', 'customer')),
  order_id    uuid,
  kind        text not null,
  payload     jsonb not null,
  claimed_at  timestamptz,
  sent_at     timestamptz,
  result      jsonb
);
create index if not exists push_outbox_pending on public.push_outbox (id) where sent_at is null;
create index if not exists push_outbox_created on public.push_outbox (created_at);
alter table public.push_outbox enable row level security;
revoke all on public.push_outbox from public, anon, authenticated;

insert into public.automation_secrets (name, secret)
values ('push-send', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- -----------------------------------------------------------------------------
-- 2. The shop's choices
-- -----------------------------------------------------------------------------
create or replace function public.push_alert_on(p_cfg jsonb, p_kind text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case
    when p_kind in ('test') then true
    when p_kind in ('order', 'paid', 'confirm', 'back', 'summary')
      then coalesce(p_cfg -> 'alerts' -> p_kind, 'true'::jsonb) <> 'false'::jsonb
    when p_kind in ('delivered', 'review', 'stock')
      then coalesce(p_cfg -> 'alerts' -> p_kind, 'false'::jsonb) = 'true'::jsonb
    else false
  end;
$fn$;

-- Quiet hours, India time; a window may run past midnight (22:00 to 07:00).
create or replace function public.push_quiet_now(p_cfg jsonb, p_now timestamptz default now())
returns boolean
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  q jsonb := p_cfg -> 'alerts' -> 'quiet';
  f time; t time; n time;
begin
  if q is null or coalesce(q -> 'on', 'false'::jsonb) <> 'true'::jsonb then return false; end if;
  if coalesce(q ->> 'from', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(q ->> 'to', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return false;
  end if;
  f := (q ->> 'from')::time; t := (q ->> 'to')::time;
  n := (p_now at time zone 'Asia/Kolkata')::time;
  if f = t then return false; end if;
  if f < t then return n >= f and n < t; end if;
  return n >= f or n < t;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. Queue an alert, and wake the sender
-- -----------------------------------------------------------------------------
create or replace function public.push_kick()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v_secret text;
begin
  if not exists (select 1 from public.push_outbox where sent_at is null) then return; end if;
  select secret into v_secret from public.automation_secrets where name = 'push-send';
  if v_secret is null then return; end if;
  perform net.http_post(
    url     := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/push-send',
    body    := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 10000);
end;
$fn$;

-- Owner alerts only reach a shop with a device and the alert switched on;
-- customer alerts only an order with a device. Returns the outbox id, or null.
create or replace function public.push_enqueue(
  p_slug text, p_audience text, p_order_id uuid, p_kind text,
  p_title text, p_body text, p_url text, p_tag text, p_extra jsonb default '{}'::jsonb)
returns bigint
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  cfg  jsonb;
  v_id bigint;
begin
  if p_audience = 'owner' then
    if not exists (select 1 from public.push_subscriptions where store_slug = p_slug and audience = 'owner') then return null; end if;
    select config into cfg from public.stores where slug = p_slug;
    if not public.push_alert_on(cfg, p_kind) then return null; end if;
  elsif p_audience = 'customer' then
    if p_order_id is null or not exists (select 1 from public.push_subscriptions where order_id = p_order_id and audience = 'customer') then
      return null;
    end if;
    select config into cfg from public.stores where slug = p_slug;
  else
    return null;
  end if;
  insert into public.push_outbox (store_slug, audience, order_id, kind, payload)
  values (p_slug, p_audience, p_order_id, p_kind,
          jsonb_build_object(
            'title', left(coalesce(p_title, ''), 80),
            'body',  left(coalesce(p_body, ''), 180),
            'url',   coalesce(p_url, '/'),
            'tag',   coalesce(p_tag, p_kind),
            'kind',  p_kind,
            'silent', p_audience = 'owner' and p_kind <> 'test' and public.push_quiet_now(cfg))
          || coalesce(p_extra, '{}'::jsonb))
  returning id into v_id;
  perform public.push_kick();
  return v_id;
end;
$fn$;

-- Words the alerts share. Rupees as the shop sees them: 1,23,456.
create or replace function public.push_inr(p numeric)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select chr(8377) || to_char(round(coalesce(p, 0)), 'FM99,99,99,990');
$fn$;

-- "Priya, Pune": the first name and the place, never the phone or address.
create or replace function public.push_who(o public.orders)
returns text
language sql
stable
set search_path = public, pg_temp
as $fn$
  select concat_ws(', ',
    nullif(split_part(trim(coalesce(o.customer_name, '')), ' ', 1), ''),
    nullif(public.order_city(o.destination), ''));
$fn$;

-- -----------------------------------------------------------------------------
-- 4. Orders: what happened, said once
-- -----------------------------------------------------------------------------
create or replace function public.orders_push_events()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_shop   text;
  v_mng    text;
  v_trk    text;
  v_who    text;
  v_dot    text := ' ' || chr(183) || ' ';
  v_first  text;
  v_more   integer;
  v_what   text;
  v_waits  boolean;
  v_badge  integer;
  v_bal    numeric;
  v_left   numeric;
  r        record;
  v_cicon  jsonb;
begin
  if NEW.status = 'abandoned' or coalesce(NEW.total, 0) <= 0 then return NEW; end if;
  -- No device for this shop or its customers: nothing to say (one index probe).
  if not exists (select 1 from public.push_subscriptions where store_slug = NEW.store_slug) then return NEW; end if;

  -- An alert must never stop an order being saved: any error is logged and
  -- the order goes through untouched.
  begin
  select coalesce(nullif(config ->> 'businessName', ''), slug) into v_shop from public.stores where slug = NEW.store_slug;
  v_mng := '/' || NEW.store_slug || '/manage?tab=orders';
  v_trk := case when NEW.confirm_token is null then null else '/order/' || NEW.confirm_token::text end;
  -- A customer's alert shows the shop's own icon (api/app-icon).
  v_cicon := jsonb_build_object('icon', '/api/app-icon?slug=' || NEW.store_slug || '&size=192');
  v_who := public.push_who(NEW);
  v_first := NEW.items -> 0 ->> 'name';
  v_more := greatest(coalesce(jsonb_array_length(case when jsonb_typeof(NEW.items) = 'array' then NEW.items end), 0) - 1, 0);
  v_what := concat_ws(v_dot, nullif(v_who, ''),
              nullif(coalesce(v_first, '') || case when v_more > 0 then ' +' || v_more || ' more' else '' end, ''));
  v_bal := greatest(coalesce(NEW.total, 0) - coalesce(NEW.advance_paid, 0), 0);

  if TG_OP = 'INSERT' then
    -- Not a sale until paid: an online checkout, or an advance not paid yet.
    v_waits := (NEW.payment_method = 'online' and NEW.paid is not true)
            or (coalesce(NEW.advance_due, 0) > 0 and coalesce(NEW.advance_paid, 0) <= 0 and NEW.paid is not true);
    if not v_waits then
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), case when NEW.paid then 'Paid online' else 'Cash on delivery' end),
        v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    end if;
    -- Stock that just ran low (stock is kept per product in the shop's config;
    -- trg_decrement_stock has already taken this order off).
    for r in
      select p ->> 'name' as name, (p ->> 'stock')::numeric as stock, sum((i ->> 'qty')::numeric) as qty
        from public.stores s,
             jsonb_array_elements(case when jsonb_typeof(s.config -> 'products') = 'array' then s.config -> 'products' else '[]'::jsonb end) p,
             jsonb_array_elements(case when jsonb_typeof(NEW.items) = 'array' then NEW.items else '[]'::jsonb end) i
       where s.slug = NEW.store_slug and jsonb_typeof(p -> 'stock') = 'number'
         and i ->> 'name' = p ->> 'name' and coalesce(i ->> 'qty', '') ~ '^[0-9]+(\.[0-9]+)?$'
       group by 1, 2
    loop
      if r.stock <= 3 and r.stock + r.qty > 3 then
        perform public.push_enqueue(NEW.store_slug, 'owner', null, 'stock',
          case when r.stock <= 0 then 'Sold out: ' else 'Running out: ' end || left(r.name, 40),
          case when r.stock <= 0 then 'Add stock in Products to keep selling it.' else 'Only ' || r.stock::integer || ' left. Add stock in Products.' end,
          '/' || NEW.store_slug || '/manage?tab=products', 'stock-' || md5(r.name), '{}'::jsonb);
      end if;
    end loop;
    return NEW;
  end if;

  -- UPDATE --------------------------------------------------------------------
  -- Paid online now: a new order if it was waiting for that, else a payment.
  if OLD.paid is not true and NEW.paid is true and NEW.paid_via in ('razorpay', 'payment_link') then
    if NEW.payment_method = 'online' then
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), 'Paid online'), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    else
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        'Payment received' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_who, ''), case when NEW.paid_via = 'payment_link' then 'Paid by payment link' else 'Paid online' end),
        v_mng, 'paid-' || NEW.id, '{}'::jsonb);
    end if;
  end if;

  -- The advance came in.
  if coalesce(OLD.advance_paid, 0) <= 0 and coalesce(NEW.advance_paid, 0) > 0 then
    if 'owner' = any (coalesce(NEW.advance_reasons, '{}'::text[])) then
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        'Advance paid' || v_dot || public.push_inr(NEW.advance_paid),
        coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'The customer')
          || ' paid the advance. Collect ' || public.push_inr(v_bal) || ' at delivery.',
        v_mng, 'paid-' || NEW.id, '{}'::jsonb);
    else
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, nullif(v_what, ''), public.push_inr(NEW.advance_paid) || ' advance paid'),
        v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
    end if;
  end if;

  -- An advance the shop let go (Accept as COD, or kept as COD when not paid):
  -- now an ordinary cash-on-delivery order, never announced before.
  if coalesce(OLD.advance_due, 0) > 0 and coalesce(OLD.advance_paid, 0) <= 0 and OLD.paid is not true
     and coalesce(NEW.advance_due, 0) <= 0 and coalesce(NEW.advance_paid, 0) <= 0 and NEW.status is distinct from 'cancelled'
     and NEW.payment_method = 'cod' then
    select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
      'New order' || v_dot || public.push_inr(NEW.total),
      concat_ws(v_dot, nullif(v_what, ''), 'Cash on delivery'), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
  end if;

  -- The customer confirmed a cash-on-delivery order on WhatsApp.
  if OLD.customer_confirmed_at is null and NEW.customer_confirmed_at is not null then
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'confirm',
      'COD order confirmed',
      coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'The customer')
        || ' confirmed the ' || public.push_inr(NEW.total) || ' order. Safe to ship.',
      v_mng, 'confirm-' || NEW.id, '{}'::jsonb);
  end if;

  -- The parcel is coming back.
  if NEW.shipment_outcome = 'returned' and OLD.shipment_outcome is distinct from 'returned' then
    v_left := least(coalesce(NEW.advance_paid, 0) - coalesce(NEW.advance_refunded, 0), coalesce(NEW.total, 0));
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'back',
      'Parcel coming back',
      coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'A customer')
        || '''s ' || public.push_inr(NEW.total) || ' parcel is coming back.'
        || case when v_left > 0 then ' You keep the ' || public.push_inr(v_left) || ' advance.' else '' end,
      v_mng, 'back-' || NEW.id, '{}'::jsonb);
  end if;

  -- Delivered: the owner (if they asked) and the customer.
  if (NEW.status = 'delivered' or NEW.shipment_outcome = 'delivered')
     and not (OLD.status = 'delivered' or OLD.shipment_outcome is not distinct from 'delivered') then
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'delivered',
      'Delivered' || v_dot || public.push_inr(NEW.total), coalesce(nullif(v_who, ''), 'Order delivered'),
      v_mng, 'delivered-' || NEW.id, '{}'::jsonb);
    if v_trk is not null then
      perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_delivered',
        'Delivered', 'Thank you for shopping at ' || v_shop || '!', v_trk, 'c-' || NEW.id, v_cicon);
    end if;
    return NEW;
  end if;

  if v_trk is null then return NEW; end if;

  -- The customer's updates.
  if NEW.status = 'cancelled' and OLD.status is distinct from 'cancelled' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_cancelled',
      'Order cancelled', 'Your order from ' || v_shop || ' was cancelled.', v_trk, 'c-' || NEW.id, v_cicon);
  elsif coalesce(NEW.shipment_status, '') ~* 'out for delivery' and coalesce(OLD.shipment_status, '') !~* 'out for delivery' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_ofd',
      'Out for delivery',
      'Your order from ' || v_shop || ' arrives today.'
        || case when NEW.paid is not true and NEW.payment_method = 'cod' then ' Keep ' || public.push_inr(v_bal) || ' ready, cash or UPI.' else '' end,
      v_trk, 'c-' || NEW.id, v_cicon);
  elsif (OLD.awb is null and NEW.awb is not null) or (NEW.status = 'dispatched' and OLD.status is distinct from 'dispatched') then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_shipped',
      'Order shipped', 'Your order from ' || v_shop || ' is on its way.', v_trk, 'c-' || NEW.id, v_cicon);
  elsif NEW.status = 'confirmed' and OLD.status = 'new' then
    perform public.push_enqueue(NEW.store_slug, 'customer', NEW.id, 'c_confirmed',
      'Order confirmed', v_shop || ' is getting your order ready.', v_trk, 'c-' || NEW.id, v_cicon);
  end if;
  exception when others then
    raise warning 'orders_push_events: % (order %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

drop trigger if exists trg_push_events on public.orders;
create trigger trg_push_events
  after insert or update on public.orders
  for each row execute function public.orders_push_events();

-- -----------------------------------------------------------------------------
-- 5. Reviews
-- -----------------------------------------------------------------------------
create or replace function public.reviews_push_event()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not exists (select 1 from public.push_subscriptions where store_slug = NEW.store_slug and audience = 'owner') then return NEW; end if;
  begin
  perform public.push_enqueue(NEW.store_slug, 'owner', null, 'review',
    'New review' || ' ' || chr(183) || ' ' || repeat(chr(9733), least(greatest(coalesce(NEW.rating, 0), 0), 5)),
    coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'A customer')
      || case when nullif(trim(coalesce(NEW.comment, '')), '') is null then ' rated an order.' else ': ' || left(trim(NEW.comment), 90) end,
    '/' || NEW.store_slug || '/manage?tab=reviews', 'review-' || NEW.id, '{}'::jsonb);
  exception when others then
    raise warning 'reviews_push_event: % (review %)', sqlerrm, NEW.id;
  end;
  return NEW;
end;
$fn$;

drop trigger if exists trg_push_review on public.reviews;
create trigger trg_push_review
  after insert on public.reviews
  for each row execute function public.reviews_push_event();

-- -----------------------------------------------------------------------------
-- 6. The daily summary, 9 pm India time
-- -----------------------------------------------------------------------------
create or replace function public.push_daily_summary(p_now timestamptz default now())
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r      record;
  n      integer := 0;
  v_day  date := (p_now at time zone 'Asia/Kolkata')::date;
begin
  for r in
    select s.slug,
           count(o.id) filter (where (o.created_at at time zone 'Asia/Kolkata')::date = v_day) as orders,
           coalesce(sum(o.total) filter (where (o.created_at at time zone 'Asia/Kolkata')::date = v_day), 0) as sold,
           count(o.id) filter (where o.status in ('new', 'confirmed') and o.awb is null) as to_ship
      from public.stores s
      left join public.orders o
        on o.store_slug = s.slug
       and o.created_at > p_now - interval '30 days'
       and o.status not in ('abandoned', 'cancelled')
       and coalesce(o.total, 0) > 0
       and not (o.payment_method = 'online' and o.paid is not true and o.payment_ref is null)
       and not (coalesce(o.advance_due, 0) > 0 and coalesce(o.advance_paid, 0) <= 0 and o.paid is not true)
     where exists (select 1 from public.push_subscriptions p where p.store_slug = s.slug and p.audience = 'owner')
       and public.push_alert_on(s.config, 'summary')
     group by s.slug
  loop
    if r.orders = 0 and r.to_ship = 0 then continue; end if;
    perform public.push_enqueue(r.slug, 'owner', null, 'summary',
      case when r.orders > 0 then 'Today''s sale: ' || public.push_inr(r.sold) else 'No new orders today' end,
      concat_ws(' ' || chr(183) || ' ',
        case when r.orders > 0 then r.orders || case when r.orders = 1 then ' order' else ' orders' end end,
        case when r.to_ship > 0 then r.to_ship || ' to ship' end),
      '/' || r.slug || '/manage', 'summary-' || v_day::text, '{}'::jsonb);
    n := n + 1;
  end loop;
  return n;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 7. The owner's devices (Manage, shop PIN)
-- -----------------------------------------------------------------------------
create or replace function public.push_owner_subscribe(
  p_slug text, p_hashed_pin text, p_endpoint text, p_p256dh text, p_auth text, p_label text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v_id uuid;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return jsonb_build_object('ok', false, 'reason', 'pin'); end if;
  if coalesce(p_endpoint, '') !~ '^https://[^ ]+$' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,40}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_subscription');
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and store_slug = p_slug and audience = 'owner';
  -- At most 10 devices a shop: the oldest goes.
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where store_slug = p_slug and audience = 'owner'
     order by created_at desc offset 9);
  insert into public.push_subscriptions (endpoint, p256dh, auth, store_slug, audience, label)
  values (p_endpoint, p_p256dh, p_auth, p_slug, 'owner', left(nullif(trim(coalesce(p_label, '')), ''), 60))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$fn$;

create or replace function public.push_owner_devices(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return jsonb_build_object('ok', false, 'reason', 'pin'); end if;
  return jsonb_build_object('ok', true, 'devices', coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'label', label, 'created_at', created_at,
             'last_sent_at', last_sent_at, 'working', coalesce(last_status between 200 and 299, true)) order by created_at)
      from public.push_subscriptions where store_slug = p_slug and audience = 'owner'), '[]'::jsonb));
end;
$fn$;

create or replace function public.push_owner_remove(p_slug text, p_hashed_pin text, p_id uuid default null, p_endpoint text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare n integer;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return jsonb_build_object('ok', false, 'reason', 'pin'); end if;
  delete from public.push_subscriptions
   where store_slug = p_slug and audience = 'owner'
     and ((p_id is not null and id = p_id) or (p_endpoint is not null and endpoint = p_endpoint));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'removed', n);
end;
$fn$;

create or replace function public.push_owner_test(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v_n integer;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return jsonb_build_object('ok', false, 'reason', 'pin'); end if;
  select count(*) into v_n from public.push_subscriptions where store_slug = p_slug and audience = 'owner';
  if v_n = 0 then return jsonb_build_object('ok', false, 'reason', 'no_devices'); end if;
  if exists (select 1 from public.push_outbox where store_slug = p_slug and kind = 'test' and created_at > now() - interval '20 seconds') then
    return jsonb_build_object('ok', false, 'reason', 'too_soon');
  end if;
  perform public.push_enqueue(p_slug, 'owner', null, 'test', 'Test alert',
    'Alerts work. This is how a new order will ring.', '/' || p_slug || '/manage', 'test', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'devices', v_n);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 8. A customer's device, for one order (the order's secret link token)
-- -----------------------------------------------------------------------------
create or replace function public.push_customer_subscribe(p_token uuid, p_endpoint text, p_p256dh text, p_auth text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare o public.orders%rowtype;
begin
  select * into o from public.orders where confirm_token = p_token;
  if not found or o.status = 'abandoned' or o.created_at < now() - interval '60 days' then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if coalesce(p_endpoint, '') !~ '^https://[^ ]+$' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,40}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_subscription');
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and order_id = o.id and audience = 'customer';
  if (select count(*) from public.push_subscriptions where order_id = o.id and audience = 'customer') >= 3 then
    return jsonb_build_object('ok', false, 'reason', 'too_many');
  end if;
  insert into public.push_subscriptions (endpoint, p256dh, auth, store_slug, audience, order_id)
  values (p_endpoint, p_p256dh, p_auth, o.store_slug, 'customer', o.id);
  return jsonb_build_object('ok', true);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 9. The sender's side (push-send, service_role only)
-- -----------------------------------------------------------------------------
create or replace function public.push_claim(p_limit integer default 100)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare v jsonb;
begin
  delete from public.push_outbox where created_at < now() - interval '14 days';
  with picked as (
    select id from public.push_outbox
     where sent_at is null and created_at > now() - interval '1 day'
       and (claimed_at is null or claimed_at < now() - interval '2 minutes')
     order by id
     limit least(greatest(coalesce(p_limit, 100), 1), 500)
     for update skip locked
  ), claimed as (
    update public.push_outbox b set claimed_at = now() from picked where b.id = picked.id
    returning b.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'payload', c.payload,
           'subs', coalesce((
             select jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
               from public.push_subscriptions s
              where (c.audience = 'owner' and s.store_slug = c.store_slug and s.audience = 'owner')
                 or (c.audience = 'customer' and s.order_id = c.order_id and s.audience = 'customer')), '[]'::jsonb))
           order by c.id), '[]'::jsonb)
    into v
    from claimed c;
  return v;
end;
$fn$;

-- p_done: [{"id": outbox id, "sent": n, "failed": n}]
-- p_subs: [{"id": subscription id, "status": http status, "gone": bool}]
create or replace function public.push_finish(p_done jsonb, p_subs jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.push_outbox b
     set sent_at = now(), result = jsonb_build_object('sent', d.sent, 'failed', d.failed)
    from jsonb_to_recordset(coalesce(p_done, '[]'::jsonb)) as d(id bigint, sent integer, failed integer)
   where b.id = d.id;
  delete from public.push_subscriptions s
   using jsonb_to_recordset(coalesce(p_subs, '[]'::jsonb)) as x(id uuid, status integer, gone boolean)
   where s.id = x.id and x.gone is true;
  update public.push_subscriptions s
     set last_sent_at = now(), last_status = x.status,
         fail_count = case when x.status between 200 and 299 then 0 else s.fail_count + 1 end
    from jsonb_to_recordset(coalesce(p_subs, '[]'::jsonb)) as x(id uuid, status integer, gone boolean)
   where s.id = x.id and x.gone is not true;
  -- A device that has failed 20 times in a row is not coming back.
  delete from public.push_subscriptions where fail_count >= 20;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 10. Who may call what
-- -----------------------------------------------------------------------------
revoke all on function public.push_alert_on(jsonb, text) from public, anon, authenticated;
revoke all on function public.push_quiet_now(jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.push_kick() from public, anon, authenticated;
revoke all on function public.push_enqueue(text, text, uuid, text, text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.push_inr(numeric) from public, anon, authenticated;
revoke all on function public.push_who(public.orders) from public, anon, authenticated;
revoke all on function public.orders_push_events() from public, anon, authenticated;
revoke all on function public.reviews_push_event() from public, anon, authenticated;
revoke all on function public.push_daily_summary(timestamptz) from public, anon, authenticated;
revoke all on function public.push_claim(integer) from public, anon, authenticated;
revoke all on function public.push_finish(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.push_claim(integer) to service_role;
grant execute on function public.push_finish(jsonb, jsonb) to service_role;
grant execute on function public.push_daily_summary(timestamptz) to service_role;

revoke all on function public.push_owner_subscribe(text, text, text, text, text, text) from public;
revoke all on function public.push_owner_devices(text, text) from public;
revoke all on function public.push_owner_remove(text, text, uuid, text) from public;
revoke all on function public.push_owner_test(text, text) from public;
revoke all on function public.push_customer_subscribe(uuid, text, text, text) from public;
grant execute on function public.push_owner_subscribe(text, text, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.push_owner_devices(text, text) to anon, authenticated, service_role;
grant execute on function public.push_owner_remove(text, text, uuid, text) to anon, authenticated, service_role;
grant execute on function public.push_owner_test(text, text) to anon, authenticated, service_role;
grant execute on function public.push_customer_subscribe(uuid, text, text, text) to anon, authenticated, service_role;

commit;
