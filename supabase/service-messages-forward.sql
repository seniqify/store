-- =============================================================================
--  Bookings, part 3: automatic WhatsApp messages  --  FORWARD
--  2026-12-26. Run ONCE after service-quotes-forward.sql, then
--  service-messages-verify.sql. Safe to run again. Undo: service-messages-ROLLBACK.sql.
--
--  Six messages, each with its own switch in the shop's settings
--  (config.booking.msg), all off until the shop turns them on:
--    confirmed  the booking is confirmed, or has a new time
--    going      the person is on the way
--    extra      extra work needs a yes
--    bill       the work is done, here is what to pay
--    price      the price asked for is ready
--    due        the next service is due (a reminder to come back)
--  They cost Coins like the other automatic messages: 1 Coin (Rs 0.50) each, the
--  reminder 3 Coins, like offers and cart reminders. A message that cannot go is
--  not charged, or given back.
--
--   1. A change of a booking or a price puts a message in svc_messages, once
--      (ref), and wakes the edge function "booking-messages" at once; a timer
--      (service-messages-schedule.sql) sends what was left.
--   2. svc_msg_claim checks again, takes the Coins, and hands one message over;
--      svc_msg_finish writes the answer. A message whose WhatsApp template is not
--      approved in any language is never taken, so nobody pays for it.
--   3. A trigger never stops a booking: an error in it is only a warning.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
begin
  if to_regclass('public.svc_quotes') is null or to_regprocedure('public.svc_due_rows(text,interval)') is null then
    raise exception 'preflight: run service-quotes-forward.sql first -- nothing changed';
  end if;
  if to_regprocedure('public.wallet_debit(text,integer,text,text)') is null
     or to_regprocedure('public.wallet_refund(text,text)') is null
     or to_regprocedure('public.wallet_message_price_paise()') is null
     or to_regprocedure('public.whatsapp_opted_out(text,text)') is null
     or to_regclass('public.store_wallets') is null
     or to_regclass('public.automation_secrets') is null then
    raise exception 'preflight: the wallet or the message rules are missing -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create table if not exists public.svc_messages (
  id         uuid        primary key default gen_random_uuid(),
  ref        text        not null,                    -- one message per event, ever
  store_slug text        not null references public.stores(slug) on delete cascade,
  booking_id uuid        references public.svc_bookings(id) on delete cascade,
  quote_id   uuid        references public.svc_quotes(id) on delete cascade,
  event      text        not null,
  phone      text        not null,
  vals       jsonb       not null default '{}'::jsonb,
  status     text        not null default 'queued',
  why        text,
  lang       text,
  paise      integer     not null default 0,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at    timestamptz,
  constraint svc_messages_event  check (event in ('confirmed', 'going', 'extra', 'bill', 'price', 'due')),
  constraint svc_messages_status check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  constraint svc_messages_ref_uq unique (ref)
);
create index if not exists svc_messages_wait_idx on public.svc_messages (created_at) where status in ('queued', 'sending');
create index if not exists svc_messages_slug_idx on public.svc_messages (store_slug, created_at desc);

-- Which messages can go, in which language. Written by the edge function from the
-- templates it has, so the dashboard can say "waiting for WhatsApp".
create table if not exists public.svc_message_templates (
  event   text        not null,
  lang    text        not null,
  seen_at timestamptz not null default now(),
  primary key (event, lang)
);

alter table public.svc_messages          enable row level security;
alter table public.svc_message_templates enable row level security;
revoke all on public.svc_messages, public.svc_message_templates from public, anon, authenticated;

insert into public.automation_secrets (name, secret)
values ('booking-messages', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Putting a message in the queue
-- -----------------------------------------------------------------------------
create or replace function public.svc_msg_on(p_cfg jsonb, p_event text)
returns boolean language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(p_cfg #> array['booking', 'msg', p_event] = 'true'::jsonb, false) and public.svc_rules(p_cfg) ->> 'mode' is not null; $fn$;

create or replace function public.svc_msg_price(p_event text)
returns integer language sql immutable set search_path = public, pg_temp
as $fn$ select case when p_event = 'due' then public.wallet_message_price_paise() else 50 end; $fn$;

-- One value of a template: one line, no gaps, never empty.
create or replace function public.svc_msg_text(p text, p_max integer)
returns text language sql immutable set search_path = public, pg_temp
as $fn$ select coalesce(nullif(left(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), p_max), ''), '-'); $fn$;

create or replace function public.svc_msg_kick()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_secret text;
begin
  select a.secret into v_secret from public.automation_secrets a where a.name = 'booking-messages';
  if v_secret is null then return; end if;
  perform net.http_post(
    url     := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/booking-messages',
    body    := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 20000);
exception when others then
  raise warning 'svc_msg_kick: %', sqlerrm;            -- the timer sends it
end;
$fn$;

create or replace function public.svc_msg_queue(p_slug text, p_event text, p_ref text, p_phone text, p_booking uuid, p_quote uuid, p_vals jsonb)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_cfg jsonb;
begin
  if coalesce(p_phone, '') !~ '^[6-9][0-9]{9}$' then return false; end if;
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  if not public.svc_msg_on(v_cfg, p_event) then return false; end if;
  insert into public.svc_messages (ref, store_slug, booking_id, quote_id, event, phone, vals, lang)
  values (p_ref, p_slug, p_booking, p_quote, p_event, p_phone, p_vals, case when v_cfg #>> '{booking,msg,lang}' in ('hi', 'mr') then v_cfg #>> '{booking,msg,lang}' else 'en' end)
  on conflict (ref) do nothing;
  return found;
end;
$fn$;

-- "Sat 3 Jan, 10:00 am", or only the day when the whole day is booked.
create or replace function public.svc_msg_when(p timestamptz, p_mode text)
returns text language sql stable set search_path = public, pg_temp
as $fn$ select case when p_mode = 'quote' then split_part(public.svc_when(p), ',', 1) else public.svc_when(p) end; $fn$;

create or replace function public.svc_booking_messages()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_shop text;
  v_who  text;
  v_link text := 'booking/' || new.token;
  v_new  boolean := false;
  x      jsonb;
begin
  if new.src = 'old' or new.phone = '' then return null; end if;
  if tg_op = 'UPDATE' and new.status = old.status and new.start_at = old.start_at and new.extras = old.extras then return null; end if;
  select public.svc_msg_text(s.config ->> 'businessName', 60) into v_shop from public.stores s where s.slug = new.store_slug;
  v_who := public.svc_msg_text(split_part(new.name, ' ', 1), 30);

  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status <> 'confirmed' or old.start_at <> new.start_at) and new.start_at > now() - interval '1 hour' then
    v_new := public.svc_msg_queue(new.store_slug, 'confirmed', 'b:' || new.id || ':confirmed:' || extract(epoch from new.start_at)::bigint, new.phone, new.id, null,
      jsonb_build_object('1', v_who, '2', v_shop, '3', public.svc_msg_text(public.svc_what(new), 80), '4', public.svc_msg_when(new.start_at, new.mode), '5', v_link)) or v_new;
  end if;
  if tg_op = 'UPDATE' and new.status = 'going' and old.status <> 'going' then
    v_new := public.svc_msg_queue(new.store_slug, 'going', 'b:' || new.id || ':going', new.phone, new.id, null,
      jsonb_build_object('1', v_who, '2', public.svc_msg_text(coalesce((select split_part(w.name, ' ', 1) from public.svc_team w where w.id = new.worker_id), ''), 30), '3', v_shop,
                         '4', to_char(new.start_at at time zone 'Asia/Kolkata', 'FMHH12:MI am'), '5', v_link)) or v_new;
  end if;
  if tg_op = 'UPDATE' and new.extras <> old.extras then
    for x in select e.value from jsonb_array_elements(new.extras) e
              where e.value -> 'ok' = 'null'::jsonb and not exists (select 1 from jsonb_array_elements(old.extras) o where o.value ->> 'k' = e.value ->> 'k' and o.value ->> 'name' = e.value ->> 'name') loop
      v_new := public.svc_msg_queue(new.store_slug, 'extra', 'b:' || new.id || ':extra:' || (x ->> 'k') || ':' || md5(x ->> 'name'), new.phone, new.id, null,
        jsonb_build_object('1', v_who, '2', v_shop, '3', public.svc_msg_text(x ->> 'name', 80), '4', public.push_inr((x ->> 'price')::numeric), '5', v_link)) or v_new;
    end loop;
  end if;
  if tg_op = 'UPDATE' and new.status = 'done' and old.status <> 'done' and new.paid_at is null and public.svc_sum(new) - new.adv_paid > 0 then
    v_new := public.svc_msg_queue(new.store_slug, 'bill', 'b:' || new.id || ':bill', new.phone, new.id, null,
      jsonb_build_object('1', v_who, '2', v_shop, '3', public.svc_msg_text(public.svc_what(new), 80), '4', public.push_inr(public.svc_sum(new) - new.adv_paid), '5', v_link)) or v_new;
  end if;
  if v_new then perform public.svc_msg_kick(); end if;
  return null;
exception when others then
  raise warning 'svc_booking_messages: %', sqlerrm;    -- a message must never stop a booking
  return null;
end;
$fn$;

drop trigger if exists svc_booking_messages on public.svc_bookings;
create trigger svc_booking_messages after insert or update on public.svc_bookings for each row execute function public.svc_booking_messages();

create or replace function public.svc_quote_messages()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_shop text;
begin
  if new.status <> 'sent' or new.phone = '' or new.sent_at is null or (old.status = 'sent' and new.sent_at is not distinct from old.sent_at) then return null; end if;
  select public.svc_msg_text(s.config ->> 'businessName', 60) into v_shop from public.stores s where s.slug = new.store_slug;
  if public.svc_msg_queue(new.store_slug, 'price', 'q:' || new.id || ':price:' || extract(epoch from new.sent_at)::bigint, new.phone, null, new.id,
       jsonb_build_object('1', public.svc_msg_text(split_part(new.name, ' ', 1), 30), '2', v_shop, '3', public.svc_msg_text(new.service, 80), '4', public.push_inr(public.svc_quote_sum(new)),
                          '5', to_char(new.valid_until at time zone 'Asia/Kolkata', 'FMDD Mon'), '6', 'quote/' || new.token)) then
    perform public.svc_msg_kick();
  end if;
  return null;
exception when others then
  raise warning 'svc_quote_messages: %', sqlerrm;
  return null;
end;
$fn$;

drop trigger if exists svc_quote_messages on public.svc_quotes;
create trigger svc_quote_messages after update on public.svc_quotes for each row execute function public.svc_quote_messages();

-- -----------------------------------------------------------------------------
-- 3. The reminder to come back
-- -----------------------------------------------------------------------------
create or replace function public.svc_due_queue(p_slug text, p_service text, p_ahead interval, p_max integer)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  d      record;
  v_cfg  jsonb;
  v_shop text;
  v_n    integer := 0;
begin
  select s.config into v_cfg from public.stores s where s.slug = p_slug;
  if public.svc_rules(v_cfg) ->> 'mode' is null then return 0; end if;
  v_shop := public.svc_msg_text(v_cfg ->> 'businessName', 60);
  for d in select * from public.svc_due_rows(p_slug, p_ahead) x where (p_service is null or x.id = p_service) and x.phone ~ '^[6-9][0-9]{9}$'
              and not public.whatsapp_opted_out(p_slug, x.phone) order by x.done_at limit p_max loop
    insert into public.svc_messages (ref, store_slug, event, phone, vals, lang)
    values ('d:' || p_slug || ':' || d.phone || ':' || d.id || ':' || to_char(now(), 'YYYYMMDD'), p_slug, 'due', d.phone,
            jsonb_build_object('1', public.svc_msg_text(split_part(d.who, ' ', 1), 30), '2', v_shop, '3', public.svc_msg_text(d.name, 80), '4', p_slug || '?again=' || regexp_replace(d.id, '[^A-Za-z0-9_-]', '', 'g')),
            case when v_cfg #>> '{booking,msg,lang}' in ('hi', 'mr') then v_cfg #>> '{booking,msg,lang}' else 'en' end)
    on conflict (ref) do nothing;
    if found then
      v_n := v_n + 1;
      insert into public.svc_reminders (store_slug, phone, service_id) values (p_slug, d.phone, d.id) on conflict (store_slug, phone, service_id) do update set sent_at = now();
    end if;
  end loop;
  return v_n;
end;
$fn$;

-- The timer, between 10 in the morning and 6 in the evening: shops that turned
-- "Send these automatically" on, and have the Coins for it.
create or replace function public.svc_due_fill(p_now timestamptz default now())
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s   record;
  v_n integer := 0;
begin
  if extract(hour from p_now at time zone 'Asia/Kolkata') not between 10 and 17 then return 0; end if;
  if not exists (select 1 from public.svc_message_templates t where t.event = 'due') then return 0; end if;
  for s in select x.slug, w.balance_paise from public.stores x join public.store_wallets w on w.store_slug = x.slug
            where x.config ->> 'businessType' = 'service' and public.svc_msg_on(x.config, 'due') and w.balance_paise >= public.svc_msg_price('due')
              and coalesce(x.config ->> 'adminStatus', '') not in ('paused', 'deleted') and not public.store_plan_paused(x.config) loop
    v_n := v_n + public.svc_due_queue(s.slug, null, interval '0', least(30, s.balance_paise / public.svc_msg_price('due'))::integer);
  end loop;
  return v_n;
end;
$fn$;

-- The owner's button "Send a reminder to N".
create or replace function public.svc_due_send(p_slug text, p_hashed_pin text, p_service text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_n    integer;
  v_have bigint;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  if not exists (select 1 from public.svc_message_templates t where t.event = 'due') then return jsonb_build_object('ok', false, 'why', 'template'); end if;
  select count(*) into v_n from public.svc_due_rows(p_slug, interval '7 days') x where x.id = p_service and x.phone ~ '^[6-9][0-9]{9}$' and not public.whatsapp_opted_out(p_slug, x.phone);
  if v_n = 0 then return jsonb_build_object('ok', false, 'why', 'nobody'); end if;
  v_n := least(v_n, 100);
  select w.balance_paise into v_have from public.store_wallets w where w.store_slug = p_slug;
  if coalesce(v_have, 0) < v_n * public.svc_msg_price('due') then
    return jsonb_build_object('ok', false, 'why', 'coins', 'need', v_n * public.svc_msg_price('due') / 50, 'have', coalesce(v_have, 0) / 50);
  end if;
  v_n := public.svc_due_queue(p_slug, p_service, interval '7 days', v_n);
  if v_n > 0 then perform public.svc_msg_kick(); end if;
  return jsonb_build_object('ok', true, 'sent', v_n);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 4. Sending: only the edge function (service role)
-- -----------------------------------------------------------------------------
-- p_have: {"confirmed": ["en", "hi"], ...}, the templates there are.
create or replace function public.svc_msg_ready(p_have jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  delete from public.svc_message_templates t where not coalesce(p_have -> t.event ? t.lang, false);
  insert into public.svc_message_templates (event, lang)
  select e.key, l.value from jsonb_each(p_have) e, jsonb_array_elements_text(e.value) l on conflict (event, lang) do nothing;
end;
$fn$;

create or replace function public.svc_msg_claim(p_have jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  m      public.svc_messages%rowtype;
  b      public.svc_bookings%rowtype;
  q      public.svc_quotes%rowtype;
  v_ok   boolean;
  v_why  text;
  v_pay  jsonb;
  v_lang text;
begin
  for i in 1 .. 50 loop
    select * into m from public.svc_messages x where x.status = 'queued' and x.created_at > now() - interval '6 hours' and jsonb_array_length(coalesce(p_have -> x.event, '[]'::jsonb)) > 0
     order by x.created_at for update skip locked limit 1;
    if not found then return null; end if;
    -- Is it still true? A booking moves on while a message waits.
    v_ok := true; v_why := 'Not needed any more';
    b := null; q := null;
    if m.booking_id is not null then
      select * into b from public.svc_bookings x where x.id = m.booking_id;
      v_ok := case m.event when 'confirmed' then b.status = 'confirmed' and m.ref = 'b:' || b.id || ':confirmed:' || extract(epoch from b.start_at)::bigint
                           when 'going' then b.status = 'going'
                           when 'extra' then b.status in ('confirmed', 'going', 'working') and exists (select 1 from jsonb_array_elements(b.extras) x where x.value -> 'ok' = 'null'::jsonb and m.ref = 'b:' || b.id || ':extra:' || (x.value ->> 'k') || ':' || md5(x.value ->> 'name'))
                           when 'bill' then b.status = 'done' and b.paid_at is null else false end;
    elsif m.quote_id is not null then
      select * into q from public.svc_quotes x where x.id = m.quote_id;
      v_ok := q.status = 'sent' and m.ref = 'q:' || q.id || ':price:' || extract(epoch from q.sent_at)::bigint;
    end if;
    if coalesce(v_ok, false) and public.whatsapp_opted_out(m.store_slug, m.phone) then v_ok := false; v_why := 'The customer does not want messages'; end if;
    if coalesce(v_ok, false) then
      v_pay := public.wallet_debit(m.store_slug, public.svc_msg_price(m.event), 'svc_msg:' || m.id, 'WhatsApp message: ' || case m.event when 'confirmed' then 'booking confirmed' when 'going' then 'on the way'
        when 'extra' then 'extra work' when 'bill' then 'bill' when 'price' then 'price ready' else 'reminder' end);
      if not coalesce((v_pay ->> 'ok')::boolean, false) then v_ok := false; v_why := 'Not enough Coins'; end if;
    end if;
    if not coalesce(v_ok, false) then
      update public.svc_messages set status = 'skipped', why = v_why where id = m.id;
      if m.event = 'due' and v_why = 'Not enough Coins' then   -- so the owner still sees them as due
        delete from public.svc_reminders r where r.store_slug = m.store_slug and r.phone = m.phone and r.sent_at > now() - interval '1 day';
      end if;
      continue;
    end if;
    v_lang := case when p_have -> m.event ? m.lang then m.lang when p_have -> m.event ? 'en' then 'en' else p_have -> m.event ->> 0 end;
    update public.svc_messages set status = 'sending', claimed_at = now(), paise = public.svc_msg_price(m.event), lang = v_lang where id = m.id;
    return jsonb_build_object('id', m.id, 'event', m.event, 'lang', v_lang, 'receiver', '91' || m.phone, 'values', m.vals);
  end loop;
  return null;
end;
$fn$;

create or replace function public.svc_msg_finish(p_id uuid, p_sent boolean, p_error text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  m public.svc_messages%rowtype;
begin
  update public.svc_messages set status = case when p_sent then 'sent' else 'failed' end, sent_at = case when p_sent then now() end, why = left(p_error, 200), paise = case when p_sent then paise else 0 end
   where id = p_id and status = 'sending' returning * into m;
  if not found then return; end if;
  if not p_sent then
    perform public.wallet_refund('svc_msg:' || m.id, 'Message could not be sent');
    return;
  end if;
  if m.booking_id is not null then
    perform public.svc_log(m.booking_id, 'WhatsApp', 'Sent by itself: ' || case m.event when 'confirmed' then 'booking confirmed' when 'going' then 'on the way' when 'extra' then 'extra work needs a yes' else 'bill' end);
  elsif m.quote_id is not null then
    update public.svc_quotes set wa_at = now() where id = m.quote_id;
  end if;
end;
$fn$;

-- No answer in 30 minutes: give the Coins back. Waited 6 hours: too late to send.
create or replace function public.svc_msg_expire()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  m   record;
  v_n integer := 0;
begin
  for m in select x.id from public.svc_messages x where x.status = 'sending' and x.claimed_at < now() - interval '30 minutes' loop
    perform public.svc_msg_finish(m.id, false, 'No answer'); v_n := v_n + 1;
  end loop;
  update public.svc_messages set status = 'skipped', why = 'Waited too long' where status = 'queued' and created_at < now() - interval '6 hours';
  return v_n;
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 5. For the owner's WhatsApp tab
-- -----------------------------------------------------------------------------
create or replace function public.svc_msg_info(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then return public.dine_refused(); end if;
  return jsonb_build_object(
    'coins', coalesce((select w.balance_paise / 50 from public.store_wallets w where w.store_slug = p_slug), 0),
    'ready', (select coalesce(jsonb_object_agg(t.event, t.langs), '{}'::jsonb) from (select x.event, jsonb_agg(x.lang order by x.lang) as langs from public.svc_message_templates x group by x.event) t),
    'month', (select jsonb_build_object('sent', count(*) filter (where m.status = 'sent'), 'failed', count(*) filter (where m.status = 'failed'), 'nocoins', count(*) filter (where m.status = 'skipped' and m.why = 'Not enough Coins'))
                from public.svc_messages m where m.store_slug = p_slug and m.created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'last', (select coalesce(jsonb_agg(jsonb_build_object('event', z.event, 'to', z.vals ->> '1', 'st', z.status, 'why', z.why, 'at', coalesce(z.sent_at, z.created_at)) order by z.created_at desc), '[]'::jsonb)
               from (select * from public.svc_messages m where m.store_slug = p_slug order by m.created_at desc limit 12) z));
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 6. Who may call what
-- -----------------------------------------------------------------------------
do $grants$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('svc_msg_on', 'svc_msg_price', 'svc_msg_text', 'svc_msg_kick', 'svc_msg_queue', 'svc_msg_when', 'svc_booking_messages', 'svc_quote_messages',
       'svc_due_queue', 'svc_due_fill', 'svc_due_send', 'svc_msg_ready', 'svc_msg_claim', 'svc_msg_finish', 'svc_msg_expire', 'svc_msg_info')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.name in ('svc_msg_info', 'svc_due_send') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end
$grants$;

commit;

-- Next: deploy the edge function "booking-messages" (verify_jwt FALSE), then
-- service-messages-schedule.sql and service-messages-verify.sql.
