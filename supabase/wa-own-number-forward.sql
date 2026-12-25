-- ===========================================================================
--  A shop's own WhatsApp number inside PocketLink (approved mockup, 25 Dec 2026)
--
--  Chats, templates, campaigns and the automatic order messages, sent from the
--  shop's own WhatsApp Business number through Meta's Cloud API. The number
--  keeps working in the WhatsApp Business app on the phone ("coexistence").
--
--  WHO MAY USE IT: wa_config.open_to lists shop slugs ('*' = every shop). Empty
--  after this file runs, so no shop sees anything new until it is opened.
--
--  SECRETS: a shop's Meta token is stored sealed (AES-GCM, key only in the edge
--  function secrets) and never leaves the server. Every table here is private:
--  RLS on, no policy, nothing granted. The browser reads through the PIN-checked
--  functions below; edge functions use the service_role ones.
--
--  WHO GETS OFFERS: only customers whose latest answer to the checkout box
--  "Get offers & cart reminders on WhatsApp" is yes (whatsapp_consents). Checked
--  when a campaign is made and again for each person just before sending.
--
--  EXISTING FUNCTIONS CHANGED (in place, one exact line each, see section 9):
--    wallet_debit            no Coins for an automatic message that goes from
--                            the shop's own number
--    order_message_claim     the same for order confirmations (first 500 too)
--    cart_reminders_due, ship_updates_due, review_asks_due
--                            a shop on its own number needs no Coins
--  For a shop that has not connected a number all five behave exactly as before.
--
--  RUN: Supabase SQL editor, paste, Run. Idempotent. Then
--  wa-own-number-verify.sql, then wa-own-number-schedule.sql (the timer).
--  UNDO: wa-own-number-ROLLBACK.sql
-- ===========================================================================

begin;

set local lock_timeout = '3s';

do $preflight$
begin
  if to_regprocedure('public.verify_store_pin(text,text)') is null then
    raise exception 'preflight: verify_store_pin is missing - nothing changed';
  end if;
  if to_regclass('public.whatsapp_consents') is null then
    raise exception 'preflight: whatsapp_consents is missing - nothing changed';
  end if;
  if to_regprocedure('public.wallet_debit(text,integer,text,text)') is null
     or to_regprocedure('public.order_message_claim(uuid,text)') is null
     or to_regprocedure('public.cart_reminders_due(integer,timestamptz)') is null
     or to_regprocedure('public.ship_updates_due(integer,timestamptz)') is null
     or to_regprocedure('public.review_asks_due(integer,timestamptz)') is null
     or to_regprocedure('public.store_plan_limited(jsonb,timestamptz)') is null then
    raise exception 'preflight: an automatic-message function is missing - nothing changed';
  end if;
  if to_regclass('public.automation_secrets') is null then
    raise exception 'preflight: automation_secrets is missing - nothing changed';
  end if;
end;
$preflight$;

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
create table if not exists public.wa_config (
  one          boolean primary key default true check (one),
  app_id       text,                          -- public: Meta's sign-in window needs both
  config_id    text,
  open_to      text[] not null default '{}',  -- shop slugs; '*' = every shop
  price_paise  integer not null default 109 check (price_paise between 0 and 2000),  -- shown as an estimate only
  updated_at   timestamptz not null default now()
);
insert into public.wa_config (one) values (true) on conflict (one) do nothing;

create table if not exists public.wa_accounts (
  store_slug        text primary key,
  waba_id           text not null,
  phone_number_id   text not null,
  business_id       text,
  display_phone     text,
  verified_name     text,
  token             text not null,            -- sealed; see shared/wa-graph.mjs
  token_expires_at  timestamptz,
  status            text not null default 'connected' check (status in ('connected', 'disconnected')),
  status_reason     text,
  quality           text,                     -- GREEN / YELLOW / RED / UNKNOWN
  day_limit         integer not null default 250,
  card              text not null default 'unknown' check (card in ('unknown', 'added', 'missing')),
  contacts_state    text not null default 'none' check (contacts_state in ('none', 'asked', 'running', 'refused')),
  contacts_done     integer not null default 0,
  history_state     text not null default 'none' check (history_state in ('none', 'asked', 'running', 'done', 'declined', 'refused')),
  history_progress  integer not null default 0,
  own_auto          boolean not null default true,   -- automatic messages go from this number
  auto_confirm      boolean not null default true,
  quick             text[],                          -- quick replies; null = the ready ones
  phone_seen_at     timestamptz,                     -- last message typed on the phone
  connected_at      timestamptz not null default now(),
  disconnected_at   timestamptz,
  checked_at        timestamptz,
  updated_at        timestamptz not null default now()
);
create unique index if not exists wa_accounts_number_key on public.wa_accounts (phone_number_id) where status = 'connected';
create index if not exists wa_accounts_waba_idx on public.wa_accounts (waba_id);

create table if not exists public.wa_chats (
  id             uuid primary key default gen_random_uuid(),
  store_slug     text not null,
  wa_key         text not null,               -- digits with country code, or u:<id> when Meta hides the number
  user_id        text,
  phone          text,                        -- 10 digits, Indian numbers only: matches orders.customer_phone
  cust_name      text,                        -- from the shop's orders
  book_name      text,                        -- from the phone's contacts
  profile_name   text,                        -- what the customer calls themselves
  window_until   timestamptz,                 -- free text allowed until then
  last_at        timestamptz,
  last_id        uuid,
  last_text      text,
  last_src       text,
  last_status    smallint,
  unread         integer not null default 0,
  waiting_since  timestamptz,
  talked         boolean not null default false,   -- false = only campaign / automatic messages so far
  campaign_id    uuid,                        -- the campaign this customer answered
  not_on_wa_at   timestamptz,
  created_at     timestamptz not null default now(),
  unique (store_slug, wa_key)
);
create index if not exists wa_chats_list_idx  on public.wa_chats (store_slug, last_at desc) where last_at is not null;
create index if not exists wa_chats_phone_idx on public.wa_chats (store_slug, phone) where phone is not null;
create index if not exists wa_chats_user_idx  on public.wa_chats (store_slug, user_id) where user_id is not null;

create table if not exists public.wa_messages (
  id           uuid primary key default gen_random_uuid(),
  store_slug   text not null,
  chat_id      uuid not null references public.wa_chats (id) on delete cascade,
  wamid        text,
  src          text not null check (src in ('them', 'shop', 'phone', 'auto', 'tpl', 'campaign', 'sys')),
  kind         text not null default 'text',
  body         jsonb not null default '{}'::jsonb,
  status       smallint not null default 0,   -- -1 failed, 0 sending, 1 sent, 2 delivered, 3 read
  code         integer,
  error        text,
  campaign_id  uuid,
  outside      boolean not null default false,   -- started a chat: counts towards Meta's daily limit
  at           timestamptz not null default now(),
  created_at   timestamptz not null default now()
);
create unique index if not exists wa_messages_wamid_key on public.wa_messages (store_slug, wamid) where wamid is not null;
create index if not exists wa_messages_chat_idx    on public.wa_messages (chat_id, at desc);
create index if not exists wa_messages_outside_idx on public.wa_messages (store_slug, created_at) where outside;
create index if not exists wa_messages_month_idx   on public.wa_messages (store_slug, at) where src = 'them';

-- A delivery report can overtake the answer that carries the message's id.
create table if not exists public.wa_late (
  id          bigserial primary key,
  store_slug  text not null,
  wamid       text not null,
  status      smallint not null,
  code        integer,
  error       text,
  got_at      timestamptz not null default now()
);
create index if not exists wa_late_idx on public.wa_late (store_slug, wamid);

create table if not exists public.wa_templates (
  id          uuid primary key default gen_random_uuid(),
  store_slug  text not null,
  waba_id     text not null,
  meta_id     text,
  meta_name   text not null,
  lang        text not null check (lang in ('en', 'hi', 'mr')),
  kind        text not null check (kind in ('marketing', 'update')),
  auto        text,                            -- confirm, paid, shipped, ...: PocketLink's own; null = the shop's
  name        text not null,
  body        text not null,
  product_id  text,
  img         text,
  btns        text[] not null default '{}',
  sample      jsonb not null default '{}'::jsonb,
  status      text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected', 'paused', 'off')),
  reason      text,
  edits       timestamptz[] not null default '{}',
  edited_at   timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists wa_templates_store_idx on public.wa_templates (store_slug, created_at desc);
create unique index if not exists wa_templates_meta_key on public.wa_templates (meta_id) where meta_id is not null;
create unique index if not exists wa_templates_auto_key on public.wa_templates (store_slug, waba_id, auto, lang) where auto is not null;

create table if not exists public.wa_campaigns (
  id           uuid primary key default gen_random_uuid(),
  store_slug   text not null,
  name         text not null,
  group_key    text not null,
  group_name   text not null,
  template_id  uuid not null,
  tpl          jsonb not null,                 -- the template as it was when sent
  vals         jsonb not null default '{}'::jsonb,
  status       text not null default 'planned' check (status in ('planned', 'sending', 'done', 'stopped')),
  stop_reason  text,
  start_at     timestamptz not null,
  people       integer not null default 0,
  created_at   timestamptz not null default now(),
  done_at      timestamptz
);
create index if not exists wa_campaigns_store_idx on public.wa_campaigns (store_slug, start_at desc);
create index if not exists wa_campaigns_due_idx   on public.wa_campaigns (start_at) where status in ('planned', 'sending');

create table if not exists public.wa_campaign_people (
  campaign_id  uuid not null references public.wa_campaigns (id) on delete cascade,
  phone        text not null,
  name         text,
  n            integer not null default 0,
  status       text not null default 'waiting' check (status in ('waiting', 'sending', 'sent', 'delivered', 'read', 'failed', 'left')),
  code         integer,
  message_id   uuid,
  token        text not null unique,
  claimed_at   timestamptz,
  sent_at      timestamptz,
  clicked_at   timestamptz,
  order_id     uuid,
  order_total  numeric,
  primary key (campaign_id, phone)
);
create index if not exists wa_campaign_people_msg_idx  on public.wa_campaign_people (message_id) where message_id is not null;
create index if not exists wa_campaign_people_wait_idx on public.wa_campaign_people (campaign_id, n) where status in ('waiting', 'sending');

-- Automatic messages that go from the shop's own number (no Coins taken).
create table if not exists public.wa_auto_sends (
  ref         text primary key,                -- the message's own debit reference
  store_slug  text not null,
  message_id  uuid,
  created_at  timestamptz not null default now()
);

-- Everything Meta posts to us, kept until it has been worked through.
create table if not exists public.wa_inbox (
  id       bigserial primary key,
  body     jsonb not null,
  got_at   timestamptz not null default now(),
  next_at  timestamptz not null default now(),
  tries    integer not null default 0,
  done_at  timestamptz,
  error    text
);
create index if not exists wa_inbox_open_idx on public.wa_inbox (next_at) where done_at is null;

-- Photos customers send: private, shown through short-lived links.
do $bucket$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('wa-media', 'wa-media', false) on conflict (id) do nothing;
  end if;
end;
$bucket$;

do $lock$
declare t text;
begin
  foreach t in array array['wa_config', 'wa_accounts', 'wa_chats', 'wa_messages', 'wa_late', 'wa_templates',
                           'wa_campaigns', 'wa_campaign_people', 'wa_auto_sends', 'wa_inbox'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end;
$lock$;
revoke all on sequence public.wa_late_id_seq, public.wa_inbox_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Small helpers
-- ---------------------------------------------------------------------------
-- 919876543210 or 9876543210 -> 9876543210; anything else (another country) null.
create or replace function public.wa_phone10(p_any text)
returns text language sql immutable set search_path = public, pg_temp
as $function$
  select case when d ~ '^91[6-9][0-9]{9}$' then right(d, 10) when d ~ '^[6-9][0-9]{9}$' then d end
    from (select regexp_replace(coalesce(p_any, ''), '\D', '', 'g') as d) x
$function$;

create or replace function public.wa_open_to(p_slug text)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $function$
  select coalesce((select c.app_id is not null and c.config_id is not null and ('*' = any (c.open_to) or p_slug = any (c.open_to))
                     from public.wa_config c), false)
$function$;

-- How many chats this shop started in the last 24 hours (Meta's rolling count).
create or replace function public.wa_used(p_slug text)
returns integer language sql stable security definer set search_path = public, pg_temp
as $function$
  select count(distinct m.chat_id)::integer from public.wa_messages m
   where m.store_slug = p_slug and m.outside and m.status <> -1 and m.created_at > now() - interval '24 hours'
$function$;

-- The chat with one customer, made when it is not there yet.
create or replace function public.wa_chat_touch(p_slug text, p_key text, p_user text default null, p_book text default null, p_profile text default null)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  v_key   text := left(coalesce(nullif(p_key, ''), 'u:' || nullif(p_user, '')), 80);
  v_user  text := nullif(p_user, '');
  v_phone text;
  v_id    uuid;
  v_name  text;
begin
  if v_key is null then return null; end if;
  select c.id into v_id from public.wa_chats c where c.store_slug = p_slug and c.wa_key = v_key;
  if v_id is null and v_user is not null then
    select c.id into v_id from public.wa_chats c where c.store_slug = p_slug and c.user_id = v_user order by c.created_at limit 1;
    -- Meta now shows the number of someone we only knew by id.
    if v_id is not null and v_key not like 'u:%' then
      update public.wa_chats c set wa_key = v_key, phone = public.wa_phone10(v_key) where c.id = v_id and c.wa_key like 'u:%';
    end if;
  end if;
  if v_id is not null then
    update public.wa_chats c
       set user_id = coalesce(c.user_id, v_user),
           book_name = coalesce(nullif(left(trim(p_book), 80), ''), c.book_name),
           profile_name = coalesce(nullif(left(trim(p_profile), 80), ''), c.profile_name)
     where c.id = v_id
       and (c.user_id is null and v_user is not null
            or nullif(left(trim(p_book), 80), '') is distinct from c.book_name and nullif(trim(p_book), '') is not null
            or nullif(left(trim(p_profile), 80), '') is distinct from c.profile_name and nullif(trim(p_profile), '') is not null);
    return v_id;
  end if;
  v_phone := case when v_key like 'u:%' then null else public.wa_phone10(v_key) end;
  if v_phone is not null then
    select left(trim(o.customer_name), 80) into v_name from public.orders o
     where o.store_slug = p_slug and o.customer_phone = v_phone and coalesce(trim(o.customer_name), '') <> ''
     order by o.created_at desc limit 1;
  end if;
  insert into public.wa_chats (store_slug, wa_key, user_id, phone, cust_name, book_name, profile_name)
  values (p_slug, v_key, v_user, v_phone, v_name, nullif(left(trim(p_book), 80), ''), nullif(left(trim(p_profile), 80), ''))
  on conflict (store_slug, wa_key) do update set user_id = coalesce(wa_chats.user_id, excluded.user_id)
  returning id into v_id;
  return v_id;
end;
$function$;

-- One message in a chat, and the chat's own line in the list. Returns null when
-- this message is already there (Meta repeats itself).
create or replace function public.wa_message_add(p_slug text, p_chat uuid, p_src text, p_kind text, p_body jsonb, p_text text,
                                                 p_wamid text, p_at timestamptz, p_status integer, p_campaign uuid, p_outside boolean, p_old boolean)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v_id uuid; v_at timestamptz := least(coalesce(p_at, now()), now());
begin
  insert into public.wa_messages (store_slug, chat_id, wamid, src, kind, body, status, campaign_id, outside, at)
  values (p_slug, p_chat, nullif(p_wamid, ''), p_src, coalesce(p_kind, 'text'), coalesce(p_body, '{}'::jsonb), coalesce(p_status, 0), p_campaign, coalesce(p_outside, false), v_at)
  on conflict (store_slug, wamid) where wamid is not null do nothing
  returning id into v_id;
  if v_id is null then return null; end if;
  update public.wa_chats c
     set last_at = v_at, last_id = v_id, last_text = left(coalesce(p_text, ''), 160), last_src = p_src, last_status = coalesce(p_status, 0)
   where c.id = p_chat and (c.last_at is null or c.last_at <= v_at);
  update public.wa_chats c
     set talked = true,
         unread = case when p_old then c.unread when p_src = 'them' then c.unread + 1 else 0 end,
         waiting_since = case when p_old then c.waiting_since when p_src = 'them' then coalesce(c.waiting_since, v_at) else null end
   where c.id = p_chat and p_src in ('them', 'shop', 'phone');
  return v_id;
end;
$function$;

-- What Meta says happened to a message we sent. The one place that decides.
create or replace function public.wa_message_mark(p_slug text, p_id uuid, p_status integer, p_code integer, p_error text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare m public.wa_messages%rowtype; v_new smallint;
begin
  select * into m from public.wa_messages x where x.id = p_id and x.store_slug = p_slug for update;
  if not found then return; end if;
  -- Reports arrive in any order: never backwards, and nothing fails after it arrived.
  v_new := case when p_status = -1 then case when m.status >= 2 then m.status else -1 end
                when m.status = -1 and p_status < 2 then -1
                else greatest(m.status, p_status) end;
  if v_new = m.status and p_code is null then return; end if;
  update public.wa_messages x set status = v_new,
         code = case when v_new = -1 then coalesce(p_code, x.code) end,
         error = case when v_new = -1 then left(coalesce(p_error, x.error), 300) end
   where x.id = m.id;
  update public.wa_chats c set last_status = v_new where c.id = m.chat_id and c.last_id = m.id;
  update public.wa_campaign_people p
     set status = case v_new when -1 then 'failed' when 1 then 'sent' when 2 then 'delivered' when 3 then 'read' else p.status end,
         code = case when v_new = -1 then coalesce(p_code, p.code) end,
         sent_at = case when v_new >= 1 then coalesce(p.sent_at, now()) else p.sent_at end
   where p.message_id = m.id;

  if v_new >= 2 then
    update public.wa_chats c set not_on_wa_at = null where c.id = m.chat_id and c.not_on_wa_at is not null;
    if m.outside then
      update public.wa_accounts a set card = 'added' where a.store_slug = p_slug and a.card = 'missing';
    end if;
  elsif v_new = -1 then
    if p_code = 131026 then
      update public.wa_chats c set not_on_wa_at = now() where c.id = m.chat_id;
    elsif p_code = 131047 then
      update public.wa_chats c set window_until = now() where c.id = m.chat_id;
    elsif p_code = 131042 then
      update public.wa_accounts a set card = 'missing', updated_at = now() where a.store_slug = p_slug;
    elsif p_code = 131050 then
      perform public.wa_offers_stop(p_slug, (select c.phone from public.wa_chats c where c.id = m.chat_id), 'Stopped offers in WhatsApp.');
    end if;
  end if;
end;
$function$;

-- The customer said no more offers. Order messages go on.
create or replace function public.wa_offers_stop(p_slug text, p_phone text, p_words text)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if p_phone is null or p_phone !~ '^[6-9][0-9]{9}$' then return false; end if;
  if (select c.granted = false and c.source <> 'checkout' from public.whatsapp_consents c
       where c.store_slug = p_slug and c.phone = p_phone order by c.id desc limit 1) then
    return false;                                       -- already stopped
  end if;
  insert into public.whatsapp_consents (store_slug, phone, granted, source, wording)
  values (p_slug, p_phone, false, 'customer_stop', left(p_words, 300));
  return true;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. The connection (edge functions)
-- ---------------------------------------------------------------------------
create or replace function public.wa_connect(p_slug text, p_a jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not exists (select 1 from public.stores s where s.slug = p_slug) then
    return jsonb_build_object('ok', false, 'reason', 'no_shop');
  end if;
  if coalesce(p_a->>'waba_id', '') !~ '^[0-9]{5,30}$' or coalesce(p_a->>'phone_number_id', '') !~ '^[0-9]{5,30}$' or coalesce(p_a->>'token', '') = '' then
    return jsonb_build_object('ok', false, 'reason', 'bad_input');
  end if;
  perform pg_advisory_xact_lock(hashtext('wa_number:' || (p_a->>'phone_number_id')));
  if exists (select 1 from public.wa_accounts a where a.phone_number_id = p_a->>'phone_number_id' and a.status = 'connected' and a.store_slug <> p_slug) then
    return jsonb_build_object('ok', false, 'reason', 'number_taken');
  end if;
  insert into public.wa_accounts as a (store_slug, waba_id, phone_number_id, business_id, display_phone, verified_name, token, token_expires_at, checked_at)
  values (p_slug, p_a->>'waba_id', p_a->>'phone_number_id', p_a->>'business_id', left(p_a->>'display_phone', 30), left(p_a->>'verified_name', 120),
          p_a->>'token', (p_a->>'token_expires_at')::timestamptz, now())
  on conflict (store_slug) do update
     set waba_id = excluded.waba_id, phone_number_id = excluded.phone_number_id, business_id = excluded.business_id,
         display_phone = excluded.display_phone, verified_name = excluded.verified_name,
         token = excluded.token, token_expires_at = excluded.token_expires_at,
         status = 'connected', status_reason = null, disconnected_at = null, connected_at = now(), checked_at = now(), updated_at = now(),
         card = case when a.waba_id = excluded.waba_id then a.card else 'unknown' end,
         contacts_state = 'none', contacts_done = 0, history_state = 'none', history_progress = 0;
  insert into public.store_wallets (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  return jsonb_build_object('ok', true);
end;
$function$;

-- For the edge functions only: the sealed token and where to send.
create or replace function public.wa_account_of(p_slug text)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select jsonb_build_object('store_slug', a.store_slug, 'waba_id', a.waba_id, 'phone_number_id', a.phone_number_id, 'token', a.token,
                            'status', a.status, 'card', a.card, 'day_limit', a.day_limit, 'verified_name', a.verified_name, 'display_phone', a.display_phone,
                            'shop', coalesce(nullif(trim(s.config->>'businessName'), ''), a.store_slug),
                            'history_state', a.history_state, 'contacts_state', a.contacts_state)
    from public.wa_accounts a join public.stores s on s.slug = a.store_slug
   where a.store_slug = p_slug and a.status = 'connected'
$function$;

create or replace function public.wa_slug_of(p_number text, p_waba text)
returns text language sql stable security definer set search_path = public, pg_temp
as $function$
  select a.store_slug from public.wa_accounts a
   where a.status = 'connected' and (a.phone_number_id = p_number or (coalesce(p_number, '') = '' and a.waba_id = p_waba))
   order by a.connected_at desc limit 1
$function$;

create or replace function public.wa_account_set(p_slug text, p_x jsonb)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_accounts a
     set display_phone    = coalesce(left(p_x->>'display_phone', 30), a.display_phone),
         verified_name    = coalesce(left(p_x->>'verified_name', 120), a.verified_name),
         quality          = coalesce(p_x->>'quality', a.quality),
         day_limit        = coalesce((p_x->>'day_limit')::integer, a.day_limit),
         card             = coalesce(p_x->>'card', a.card),
         status_reason    = coalesce(p_x->>'status_reason', a.status_reason),   -- 'token': Meta ended our access, connect again
         token_expires_at = coalesce((p_x->>'token_expires_at')::timestamptz, a.token_expires_at),
         contacts_state   = coalesce(p_x->>'contacts_state', a.contacts_state),
         history_state    = case when a.history_state in ('done', 'declined') then a.history_state else coalesce(p_x->>'history_state', a.history_state) end,
         history_progress = greatest(a.history_progress, coalesce((p_x->>'history_progress')::integer, 0)),
         checked_at       = case when p_x ? 'checked' then now() when p_x ? 'look' then null else a.checked_at end,
         updated_at       = now()
   where a.store_slug = p_slug
$function$;

create or replace function public.wa_disconnect(p_slug text, p_reason text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  update public.wa_accounts a set status = 'disconnected', status_reason = left(p_reason, 60), disconnected_at = now(), updated_at = now(), token = '-'
   where a.store_slug = p_slug and a.status = 'connected';
  if found then
    update public.wa_campaigns c set status = 'stopped', stop_reason = 'disconnected', done_at = now()
     where c.store_slug = p_slug and c.status in ('planned', 'sending');
  end if;
end;
$function$;

-- Numbers whose health has not been read for 6 hours.
create or replace function public.wa_accounts_stale(p_limit integer default 20)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select coalesce(jsonb_agg(x.store_slug), '[]'::jsonb) from (
    select a.store_slug from public.wa_accounts a
     where a.status = 'connected' and (a.checked_at is null or a.checked_at < now() - interval '6 hours')
     order by a.checked_at nulls first limit p_limit) x
$function$;

-- A shop deleted for good (Admin): its number is free again, its chats are gone.
create or replace function public.wa_purge(p_slug text)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  delete from public.wa_campaigns x where x.store_slug = p_slug;
  delete from public.wa_chats x where x.store_slug = p_slug;
  delete from public.wa_templates x where x.store_slug = p_slug;
  delete from public.wa_auto_sends x where x.store_slug = p_slug;
  delete from public.wa_late x where x.store_slug = p_slug;
end;
$function$;

create or replace function public.wa_account_moved()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  perform public.wa_purge(OLD.store_slug);
  NEW.token := '-'; NEW.status := 'disconnected'; NEW.status_reason := 'shop_deleted'; NEW.display_phone := null; NEW.verified_name := null; NEW.quick := null;
  return NEW;
end;
$function$;
drop trigger if exists wa_accounts_moved on public.wa_accounts;
create trigger wa_accounts_moved before update of store_slug on public.wa_accounts
  for each row when (NEW.store_slug like 'removed-%') execute function public.wa_account_moved();

create or replace function public.wa_store_purged()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $function$
begin
  perform public.wa_purge(NEW.slug);
  delete from public.wa_accounts a where a.store_slug = NEW.slug;
  return null;
end;
$function$;
drop trigger if exists stores_wa_purged on public.stores;
create trigger stores_wa_purged after update on public.stores
  for each row when (NEW.config ? 'purgedAt' and not (OLD.config ? 'purgedAt')) execute function public.wa_store_purged();

-- ---------------------------------------------------------------------------
-- 4. What Meta tells us (edge function wa-webhook)
-- ---------------------------------------------------------------------------
create or replace function public.wa_inbox_put(p_body jsonb)
returns bigint language sql volatile security definer set search_path = public, pg_temp
as $function$ insert into public.wa_inbox (body, next_at) values (p_body, now() + interval '2 minutes') returning id $function$;

create or replace function public.wa_inbox_next(p_limit integer default 20)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v jsonb;
begin
  with t as (
    select i.id from public.wa_inbox i where i.done_at is null and i.next_at <= now() and i.tries < 8 order by i.id limit p_limit for update skip locked
  ), u as (
    update public.wa_inbox i set tries = i.tries + 1, next_at = now() + interval '3 minutes' * (i.tries + 1) from t where i.id = t.id returning i.id, i.body
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'body', u.body) order by u.id), '[]'::jsonb) into v from u;
  return v;
end;
$function$;

create or replace function public.wa_inbox_done(p_id bigint, p_error text default null)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_inbox i set done_at = case when p_error is null then now() end, error = left(p_error, 300),
         body = case when p_error is null then '{}'::jsonb else i.body end        -- no second copy of anyone's messages
   where i.id = p_id
$function$;

-- Messages: from customers, typed on the shop's phone, and the old ones Meta
-- hands over after connecting. Each: { key, user, name, id, src, kind, body,
-- text, at, status, old, stop, re }.
create or replace function public.wa_take_messages(p_slug text, p_items jsonb)
returns integer language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  e       jsonb;
  v_chat  uuid;
  v_id    uuid;
  v_at    timestamptz;
  v_old   boolean;
  v_camp  uuid;
  v_phone text;
  n       integer := 0;
begin
  for e in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_chat := public.wa_chat_touch(p_slug, e->>'key', e->>'user', null, e->>'name');
    continue when v_chat is null;
    v_at := least(coalesce(to_timestamp((e->>'at')::double precision), now()), now());
    v_old := coalesce((e->>'old')::boolean, false);
    v_id := public.wa_message_add(p_slug, v_chat, e->>'src', e->>'kind', e->'body', e->>'text', e->>'id', v_at,
                                  coalesce((e->>'status')::integer, case when e->>'src' = 'them' then 3 else 1 end), null, false, v_old);
    continue when v_id is null;
    n := n + 1;
    if e->>'src' = 'phone' and not v_old then
      update public.wa_accounts a set phone_seen_at = greatest(coalesce(a.phone_seen_at, v_at), v_at) where a.store_slug = p_slug;
    end if;
    if e->>'src' = 'them' and not v_old then
      -- An answer to a campaign: the message they replied to, or the last one in 3 days.
      select m.campaign_id into v_camp from public.wa_messages m
       where m.chat_id = v_chat and m.src = 'campaign' and m.created_at > v_at - interval '3 days'
       order by (m.wamid = e->>'re') desc nulls last, m.at desc limit 1;
      update public.wa_chats c
         set window_until = greatest(coalesce(c.window_until, v_at), v_at + interval '24 hours'),
             not_on_wa_at = null, campaign_id = coalesce(v_camp, c.campaign_id)
       where c.id = v_chat returning c.phone into v_phone;
      if coalesce((e->>'stop')::boolean, false) then
        if public.wa_offers_stop(p_slug, v_phone, 'Tapped Stop offers in WhatsApp.') then
          perform public.wa_message_add(p_slug, v_chat, 'sys', 'stop', '{"k":"stop"}'::jsonb, 'Stopped offers', null, now(), 3, null, false, false);
        end if;
      end if;
    end if;
  end loop;
  return n;
end;
$function$;

create or replace function public.wa_take_statuses(p_slug text, p_items jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare e jsonb; v_id uuid;
begin
  for e in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select m.id into v_id from public.wa_messages m where m.store_slug = p_slug and m.wamid = e->>'id';
    if v_id is null then
      insert into public.wa_late (store_slug, wamid, status, code, error)
      values (p_slug, e->>'id', (e->>'status')::smallint, (e->>'code')::integer, left(e->>'error', 300));
    else
      perform public.wa_message_mark(p_slug, v_id, (e->>'status')::integer, (e->>'code')::integer, e->>'error');
    end if;
  end loop;
end;
$function$;

-- Deleted or edited on the phone after it was sent.
create or replace function public.wa_take_changes(p_slug text, p_items jsonb)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_messages m
     set body = case when e.value ? 'text' then m.body || jsonb_build_object('t', e.value->>'text', 'edited', true) else '{"gone":true}'::jsonb end
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e
   where m.store_slug = p_slug and m.wamid = e.value->>'id'
$function$;

create or replace function public.wa_take_contacts(p_slug text, p_items jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare e jsonb; v_n integer := 0;
begin
  for e in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce((e->>'gone')::boolean, false) then
      update public.wa_chats c set book_name = null where c.store_slug = p_slug and c.wa_key = e->>'key';
    elsif public.wa_chat_touch(p_slug, e->>'key', e->>'user', e->>'name', null) is not null then
      v_n := v_n + 1;
    end if;
  end loop;
  update public.wa_accounts a set contacts_done = a.contacts_done + v_n, contacts_state = 'running',
         phone_seen_at = now(), updated_at = now()
   where a.store_slug = p_slug;
end;
$function$;

-- Stopped or allowed offers in WhatsApp's own settings.
create or replace function public.wa_take_choices(p_slug text, p_items jsonb)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare e jsonb; v_phone text; v_last public.whatsapp_consents%rowtype;
begin
  for e in select value from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_phone := public.wa_phone10(e->>'key');
    continue when v_phone is null;
    if e->>'want' = 'stop' then
      perform public.wa_offers_stop(p_slug, v_phone, 'Stopped offers in WhatsApp.');
    elsif e->>'want' = 'resume' then
      -- Only undoes a stop made in WhatsApp: it is not a first yes.
      select * into v_last from public.whatsapp_consents c where c.store_slug = p_slug and c.phone = v_phone order by c.id desc limit 1;
      if found and v_last.granted = false and v_last.source = 'customer_stop' then
        insert into public.whatsapp_consents (store_slug, phone, granted, source, wording)
        values (p_slug, v_phone, true, 'customer_stop', 'Allowed offers again in WhatsApp.');
      end if;
    end if;
  end loop;
end;
$function$;

-- Meta may also decide that an order update is really an offer.
create or replace function public.wa_take_category(p_meta_id text, p_kind text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$ update public.wa_templates t set kind = p_kind where t.meta_id = p_meta_id and p_kind in ('marketing', 'update') $function$;

create or replace function public.wa_take_template(p_meta_id text, p_status text, p_reason text, p_kind text default null)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_templates t set status = p_status, reason = case when p_status in ('approved', 'waiting') then null else left(p_reason, 300) end,
         kind = case when p_kind in ('marketing', 'update') then p_kind else t.kind end
   where t.meta_id = p_meta_id and p_status in ('waiting', 'approved', 'rejected', 'paused', 'off')
$function$;

-- ---------------------------------------------------------------------------
-- 5. Sending one message (edge functions): open the record, send, close it
-- ---------------------------------------------------------------------------
create or replace function public.wa_send_open(p_slug text, p_chat uuid, p_src text, p_kind text, p_body jsonb, p_text text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  a      public.wa_accounts%rowtype;
  c      public.wa_chats%rowtype;
  v_open boolean;
  v_id   uuid;
begin
  if p_src not in ('shop', 'auto', 'tpl') then return jsonb_build_object('ok', false, 'reason', 'bad_input'); end if;
  select * into a from public.wa_accounts x where x.store_slug = p_slug and x.status = 'connected';
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_connected'); end if;
  select * into c from public.wa_chats x where x.id = p_chat and x.store_slug = p_slug;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_chat'); end if;
  v_open := coalesce(c.window_until > now(), false);
  if p_kind <> 'template' and not v_open then return jsonb_build_object('ok', false, 'reason', 'closed'); end if;
  -- An offer never goes to someone who said stop, not even one by one.
  if p_src = 'tpl' and p_body->>'kind' = 'marketing' and c.phone is not null and coalesce((
       select not w.granted and w.source <> 'checkout' from public.whatsapp_consents w
        where w.store_slug = p_slug and w.phone = c.phone order by w.id desc limit 1), false) then
    return jsonb_build_object('ok', false, 'reason', 'stopped');
  end if;
  if p_kind = 'template' and not v_open and p_src = 'tpl' then
    perform pg_advisory_xact_lock(hashtext('wa_room:' || p_slug));
    if public.wa_used(p_slug) >= a.day_limit then return jsonb_build_object('ok', false, 'reason', 'day_limit'); end if;
  end if;
  v_id := public.wa_message_add(p_slug, c.id, p_src, p_kind, p_body, p_text, null, now(), 0, null, not v_open, false);
  return jsonb_build_object('ok', true, 'id', v_id, 'to', case when c.wa_key like 'u:%' then null else c.wa_key end, 'user', c.user_id,
                            'phone_number_id', a.phone_number_id, 'token', a.token);
end;
$function$;

create or replace function public.wa_send_close(p_slug text, p_id uuid, p_wamid text, p_code integer default null, p_error text default null)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare l record;
begin
  if coalesce(p_wamid, '') = '' then
    perform public.wa_message_mark(p_slug, p_id, -1, coalesce(p_code, 0), p_error);
    return;
  end if;
  update public.wa_messages m set wamid = p_wamid where m.id = p_id and m.store_slug = p_slug and m.wamid is null;
  perform public.wa_message_mark(p_slug, p_id, 1, null, null);
  for l in delete from public.wa_late x where x.store_slug = p_slug and x.wamid = p_wamid returning x.status, x.code, x.error loop
    perform public.wa_message_mark(p_slug, p_id, l.status, l.code, l.error);
  end loop;
end;
$function$;

-- A line PocketLink writes in the chat for the shop only.
create or replace function public.wa_note(p_slug text, p_chat uuid, p_body jsonb, p_text text)
returns uuid language sql volatile security definer set search_path = public, pg_temp
as $function$
  select public.wa_message_add(p_slug, c.id, 'sys', 'note', p_body, p_text, null, now(), 3, null, false, false)
    from public.wa_chats c where c.id = p_chat and c.store_slug = p_slug
$function$;

-- What the server needs to write to one customer.
create or replace function public.wa_chat_facts(p_slug text, p_chat uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select jsonb_build_object('name', coalesce(c.cust_name, c.book_name, c.profile_name, ''), 'phone', c.phone, 'open', coalesce(c.window_until > now(), false),
    'shop', coalesce(nullif(trim(s.config->>'businessName'), ''), s.slug),
    'orders', case when c.phone is null then '[]'::jsonb else coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at desc) from (
        select x.id, x.customer_name, x.total, x.status, x.paid, x.items, x.awb, x.courier, x.confirm_token, x.created_at, x.delivered_at, x.advance_paid
          from public.orders x where x.store_slug = p_slug and x.customer_phone = c.phone and lower(coalesce(x.status, '')) <> 'abandoned'
         order by x.created_at desc limit 50) o), '[]'::jsonb) end)
    from public.wa_chats c join public.stores s on s.slug = c.store_slug where c.id = p_chat and c.store_slug = p_slug
$function$;

-- The last message from the customer, to give it its two blue ticks.
create or replace function public.wa_last_incoming(p_slug text, p_chat uuid)
returns text language sql stable security definer set search_path = public, pg_temp
as $function$
  select m.wamid from public.wa_messages m where m.chat_id = p_chat and m.store_slug = p_slug and m.src = 'them' and m.wamid is not null
   order by m.at desc limit 1
$function$;

create or replace function public.wa_message_of(p_slug text, p_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$ select to_jsonb(m) from public.wa_messages m where m.id = p_id and m.store_slug = p_slug $function$;

create or replace function public.wa_media_saved(p_slug text, p_id uuid, p_path text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_messages m set body = jsonb_set(m.body, '{media,path}', to_jsonb(p_path)) where m.id = p_id and m.store_slug = p_slug and m.body ? 'media'
$function$;

-- ---------------------------------------------------------------------------
-- 6. Automatic messages from the shop's own number
-- ---------------------------------------------------------------------------
-- order: confirm + paid. ship: shipped, ofd, failed, delivered. cart. review.
-- Ready = connected, switched on, no card problem, and Meta approved the English
-- message of every step in the group. Until then the message goes as today.
create or replace function public.wa_own_ready(p_slug text, p_group text)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $function$
  select exists (
    select 1 from public.wa_accounts a
     where a.store_slug = p_slug and a.status = 'connected' and a.own_auto and a.card <> 'missing' and a.status_reason is distinct from 'token'
       and not exists (
         select 1 from unnest(case p_group when 'order' then array['confirm', 'paid'] when 'ship' then array['shipped', 'ofd', 'failed', 'delivered']
                                           when 'cart' then array['cart'] when 'review' then array['review'] else array['none'] end) k
          where not exists (select 1 from public.wa_templates t where t.store_slug = a.store_slug and t.waba_id = a.waba_id
                              and t.auto = k and t.lang = 'en' and t.status = 'approved')))
$function$;

-- Called where Coins would be taken. True = this message goes from the shop's
-- own number, so no Coins; its reference is kept for the sender.
create or replace function public.wa_auto_cover(p_slug text, p_ref text)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v_group text := case split_part(coalesce(p_ref, ''), ':', 1)
                          when 'order_msg' then 'order' when 'ship_update' then 'ship' when 'cart_reminder' then 'cart' when 'review_ask' then 'review' end;
begin
  if v_group is null or not public.wa_own_ready(p_slug, v_group) then return false; end if;
  insert into public.wa_auto_sends (ref, store_slug) values (p_ref, p_slug) on conflict (ref) do nothing;
  return true;
end;
$function$;

-- The sender asks with the message's reference. null = not ours, send as before.
create or replace function public.wa_auto_open(p_ref text, p_auto text, p_lang text, p_receiver text, p_body jsonb, p_text text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  s      public.wa_auto_sends%rowtype;
  t      public.wa_templates%rowtype;
  v_chat uuid;
  v      jsonb;
begin
  select * into s from public.wa_auto_sends x where x.ref = p_ref for update;
  if not found then return null; end if;
  if s.message_id is not null then return jsonb_build_object('ok', false, 'reason', 'already'); end if;
  select x.* into t from public.wa_templates x join public.wa_accounts a on a.store_slug = x.store_slug and a.waba_id = x.waba_id
   where x.store_slug = s.store_slug and x.auto = p_auto and x.status = 'approved' and x.lang in (p_lang, 'en')
   order by (x.lang = p_lang) desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'reason', 'no_template'); end if;
  v_chat := public.wa_chat_touch(s.store_slug, regexp_replace(coalesce(p_receiver, ''), '\D', '', 'g'));
  v := public.wa_send_open(s.store_slug, v_chat, 'auto', 'template', coalesce(p_body->t.lang, p_body), p_text);
  if (v->>'ok')::boolean then
    update public.wa_auto_sends x set message_id = (v->>'id')::uuid where x.ref = p_ref;
  end if;
  return v || jsonb_build_object('store_slug', s.store_slug, 'template', t.meta_name, 'lang', t.lang);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 7. Customers, groups and campaigns
-- ---------------------------------------------------------------------------
-- Every customer of a shop once, with whether an offer may go to them.
create or replace function public.wa_people(p_slug text)
returns table (phone text, name text, orders bigint, spent numeric, last_at timestamptz, cats text[], cart boolean, verdict text)
language sql stable security definer set search_path = public, pg_temp
as $function$
  with prod as (
    select p->>'id' as id, p->>'category' as cat
      from public.stores s, jsonb_array_elements(case when jsonb_typeof(s.config->'products') = 'array' then s.config->'products' else '[]'::jsonb end) p
     where s.slug = p_slug and coalesce(p->>'category', '') <> ''
  ), o as (
    select x.id, x.customer_phone as phone, x.customer_name, x.total, x.created_at, x.items, lower(coalesce(x.status, '')) as status
      from public.orders x where x.store_slug = p_slug and x.customer_phone ~ '^[6-9][0-9]{9}$'
  ), buyers as (
    select o.phone, (array_agg(o.customer_name order by o.created_at desc) filter (where coalesce(trim(o.customer_name), '') <> ''))[1] as name,
           count(*) as orders, sum(coalesce(o.total, 0)) as spent, max(o.created_at) as last_at
      from o where o.status not in ('abandoned', 'cancelled') group by o.phone
  ), bought as (
    select o.phone, array_agg(distinct prod.cat) as cats
      from o cross join lateral jsonb_array_elements(case when jsonb_typeof(to_jsonb(o.items)) = 'array' then to_jsonb(o.items) else '[]'::jsonb end) i
      join prod on prod.id = i->>'productId'
     where o.status not in ('abandoned', 'cancelled') group by o.phone
  ), carts as (
    select o.phone, (array_agg(o.customer_name order by o.created_at desc) filter (where coalesce(trim(o.customer_name), '') <> ''))[1] as name, max(o.created_at) as left_at
      from o where o.status = 'abandoned' and o.created_at > now() - interval '7 days' group by o.phone
  ), con as (
    select distinct on (c.phone) c.phone, c.granted, c.source from public.whatsapp_consents c where c.store_slug = p_slug order by c.phone, c.id desc
  ), gone as (
    select c.phone from public.wa_chats c where c.store_slug = p_slug and c.phone is not null and c.not_on_wa_at is not null
  )
  select a.phone, coalesce(b.name, k.name), coalesce(b.orders, 0), coalesce(b.spent, 0), b.last_at, coalesce(g.cats, '{}'),
         k.phone is not null and (b.last_at is null or b.last_at < k.left_at),
         case when con.granted is null or (not con.granted and con.source = 'checkout') then 'no'
              when not con.granted then 'stop'
              when gone.phone is not null then 'off' else 'ok' end
    from (select buyers.phone from buyers union select carts.phone from carts) a
    left join buyers b on b.phone = a.phone
    left join carts k on k.phone = a.phone
    left join bought g on g.phone = a.phone
    left join con on con.phone = a.phone
    left join gone on gone.phone = a.phone
$function$;

create or replace function public.wa_in_group(p_group text, p_orders bigint, p_spent numeric, p_last timestamptz, p_cats text[], p_cart boolean)
returns boolean language sql stable set search_path = public, pg_temp
as $function$
  select coalesce(case
    when p_group = 'all'    then p_orders > 0
    when p_group = 'repeat' then p_orders >= 2
    when p_group = 'quiet'  then p_last < now() - interval '30 days'
    when p_group = 'big'    then p_spent > 3000
    when p_group = 'cart'   then p_cart
    when p_group like 'cat:%' then substr(p_group, 5) = any (p_cats)
    else false end, false)
$function$;

create or replace function public.wa_groups(p_slug text, p_hashed_pin text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  return (
    with p as materialized (select * from public.wa_people(p_slug)),
    top as (select c.cat, count(*) as n from p, unnest(p.cats) c(cat) group by c.cat order by 2 desc, 1 limit 3),
    keys as (
      select * from (values (1, 'all'), (2, 'repeat'), (3, 'quiet'), (4, 'big'), (9, 'cart')) k(pos, key)
      union all select 5, 'cat:' || top.cat from top
    )
    select jsonb_agg(jsonb_build_object('key', x.key, 'total', x.total, 'no', x.no, 'stop', x.stop, 'off', x.off) order by x.pos, x.total desc)
      from (select k.pos, k.key, count(p.phone) as total, count(*) filter (where p.verdict = 'no') as no,
                   count(*) filter (where p.verdict = 'stop') as stop, count(*) filter (where p.verdict = 'off') as off
              from keys k left join p on public.wa_in_group(k.key, p.orders, p.spent, p.last_at, p.cats, p.cart)
             group by k.pos, k.key) x);
end;
$function$;

-- Makes a campaign and writes down who gets it. The edge function has checked
-- the PIN and the plan.
create or replace function public.wa_campaign_make(p_slug text, p_name text, p_group text, p_group_name text, p_template uuid, p_vals jsonb, p_start timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  a       public.wa_accounts%rowtype;
  t       public.wa_templates%rowtype;
  v_start timestamptz := coalesce(p_start, now());
  v_hour  integer;
  v_id    uuid := gen_random_uuid();
  v_n     integer;
  v_from  uuid;
begin
  select * into a from public.wa_accounts x where x.store_slug = p_slug and x.status = 'connected';
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_connected'); end if;
  if a.card = 'missing' then return jsonb_build_object('ok', false, 'reason', 'card'); end if;
  select * into t from public.wa_templates x
   where x.id = p_template and x.store_slug = p_slug and x.waba_id = a.waba_id and x.auto is null and x.kind = 'marketing' and x.status = 'approved';
  if not found then return jsonb_build_object('ok', false, 'reason', 'template'); end if;
  if p_start is not null and p_start < now() - interval '5 minutes' then return jsonb_build_object('ok', false, 'reason', 'past'); end if;
  if v_start > now() + interval '90 days' then return jsonb_build_object('ok', false, 'reason', 'far'); end if;
  v_hour := extract(hour from v_start at time zone 'Asia/Kolkata');
  if v_hour < 9 or v_hour >= 21 then return jsonb_build_object('ok', false, 'reason', 'hours'); end if;
  -- One tap, one campaign: the same message to the same group again within a minute is a double tap.
  perform pg_advisory_xact_lock(hashtext('wa_campaign:' || p_slug));
  if exists (select 1 from public.wa_campaigns c where c.store_slug = p_slug and c.template_id = t.id and c.group_key = p_group and c.created_at > now() - interval '1 minute') then
    return jsonb_build_object('ok', false, 'reason', 'double');
  end if;

  insert into public.wa_campaigns (id, store_slug, name, group_key, group_name, template_id, tpl, vals, status, start_at)
  values (v_id, p_slug, left(coalesce(nullif(trim(p_name), ''), t.name), 60), p_group, left(p_group_name, 120), t.id,
          jsonb_build_object('name', t.name, 'body', t.body, 'img', t.img, 'btns', to_jsonb(t.btns), 'lang', t.lang, 'sample', t.sample),
          coalesce(p_vals, '{}'::jsonb), case when p_start is null then 'sending' else 'planned' end, v_start);

  if p_group like 'opened:%' then
    begin v_from := substr(p_group, 8)::uuid; exception when others then v_from := null; end;
    perform public.wa_attribute(p_slug);
    insert into public.wa_campaign_people (campaign_id, phone, name, n, token)
    select v_id, p.phone, p.name, row_number() over (order by p.clicked_at), 'w_' || replace(gen_random_uuid()::text, '-', '')
      from public.wa_campaign_people p join public.wa_campaigns c on c.id = p.campaign_id and c.store_slug = p_slug
      left join public.wa_people(p_slug) w on w.phone = p.phone
     where p.campaign_id = v_from and p.clicked_at is not null and p.order_id is null and coalesce(w.verdict, 'no') = 'ok';
  else
    insert into public.wa_campaign_people (campaign_id, phone, name, n, token)
    select v_id, p.phone, p.name, row_number() over (order by p.last_at desc nulls last, p.phone), 'w_' || replace(gen_random_uuid()::text, '-', '')
      from public.wa_people(p_slug) p
     where p.verdict = 'ok' and public.wa_in_group(p_group, p.orders, p.spent, p.last_at, p.cats, p.cart);
  end if;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    delete from public.wa_campaigns c where c.id = v_id;
    return jsonb_build_object('ok', false, 'reason', 'nobody');
  end if;
  update public.wa_campaigns c set people = v_n where c.id = v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'people', v_n);
end;
$function$;

-- The next messages to send, claimed so nobody else sends them. Between 9 am and
-- 9 pm only, and never more new chats than Meta allows this number in 24 hours.
create or replace function public.wa_campaign_take(p_limit integer default 40, p_slug text default null, p_now timestamptz default now())
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  v_out   jsonb := '[]'::jsonb;
  v_hour  integer := extract(hour from p_now at time zone 'Asia/Kolkata');
  c       public.wa_campaigns%rowtype;
  a       public.wa_accounts%rowtype;
  p       record;
  s       record;
  v_room  integer;
  v_chat  public.wa_chats%rowtype;
  v_cid   uuid;
  v_mid   uuid;
  v_new   boolean;
begin
  -- Claimed but never answered: it may have gone, so it is not sent twice.
  for s in select x.message_id, y.store_slug from public.wa_campaign_people x join public.wa_campaigns y on y.id = x.campaign_id
            where x.status = 'sending' and x.claimed_at < now() - interval '10 minutes' for update of x skip locked loop
    perform public.wa_message_mark(s.store_slug, s.message_id, -1, 0, 'no answer from the sender');
  end loop;

  for c in select * from public.wa_campaigns x
            where x.status in ('planned', 'sending') and x.start_at <= p_now and (p_slug is null or x.store_slug = p_slug)
            order by x.start_at for update skip locked loop
    if not exists (select 1 from public.wa_campaign_people x where x.campaign_id = c.id and x.status in ('waiting', 'sending')) then
      update public.wa_campaigns x set status = 'done', done_at = now() where x.id = c.id;
      continue;
    end if;
    continue when v_hour < 9 or v_hour >= 21 or jsonb_array_length(v_out) >= p_limit;
    select * into a from public.wa_accounts x where x.store_slug = c.store_slug and x.status = 'connected';
    if not found then
      update public.wa_campaigns x set status = 'stopped', stop_reason = 'disconnected', done_at = now() where x.id = c.id;
      continue;
    end if;
    if exists (select 1 from public.stores st where st.slug = c.store_slug and public.store_plan_limited(st.config, now())) then
      update public.wa_campaigns x set status = 'stopped', stop_reason = 'plan', done_at = now() where x.id = c.id;
      continue;
    end if;
    if not exists (select 1 from public.wa_templates t where t.id = c.template_id and t.status = 'approved') then
      update public.wa_campaigns x set status = 'stopped', stop_reason = 'template', done_at = now() where x.id = c.id;
      continue;
    end if;
    continue when a.card = 'missing' or a.status_reason = 'token';   -- waits; the shop is told what to do
    if c.status = 'planned' then update public.wa_campaigns x set status = 'sending' where x.id = c.id; end if;

    perform pg_advisory_xact_lock(hashtext('wa_room:' || c.store_slug));
    v_room := a.day_limit - public.wa_used(c.store_slug);
    for p in select * from public.wa_campaign_people x where x.campaign_id = c.id and x.status = 'waiting'
              order by x.n limit greatest(0, p_limit - jsonb_array_length(v_out)) for update skip locked loop
      exit when v_room <= 0;
      -- Their latest answer, now: they may have stopped offers since.
      if not public.whatsapp_consent_granted(c.store_slug, p.phone) then
        update public.wa_campaign_people x set status = 'left' where x.campaign_id = c.id and x.phone = p.phone;
        continue;
      end if;
      v_cid := public.wa_chat_touch(c.store_slug, '91' || p.phone);
      select * into v_chat from public.wa_chats x where x.id = v_cid;
      v_new := not coalesce(v_chat.window_until > now(), false);
      v_mid := public.wa_message_add(c.store_slug, v_cid, 'campaign', 'template',
                 c.tpl || jsonb_build_object('v', c.vals || jsonb_build_object('Customer name', split_part(trim(coalesce(p.name, '')), ' ', 1))),
                 c.name, null, now(), 0, c.id, v_new, false);
      update public.wa_campaign_people x set status = 'sending', claimed_at = now(), message_id = v_mid where x.campaign_id = c.id and x.phone = p.phone;
      if v_new then v_room := v_room - 1; end if;
      v_out := v_out || jsonb_build_object('slug', c.store_slug, 'id', v_mid, 'to', v_chat.wa_key, 'name', p.name, 'token', p.token, 'campaign', c.id);
    end loop;
  end loop;
  return v_out;
end;
$function$;

-- What the sender needs once per campaign.
create or replace function public.wa_campaign_sender(p_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select jsonb_build_object('phone_number_id', a.phone_number_id, 'token', a.token, 'template', t.meta_name, 'lang', t.lang, 'kind', t.kind,
                            'tpl', c.tpl, 'vals', c.vals)
    from public.wa_campaigns c join public.wa_accounts a on a.store_slug = c.store_slug and a.status = 'connected'
    join public.wa_templates t on t.id = c.template_id
   where c.id = p_id
$function$;

-- Meta says slow down: put it back in the line instead of losing the customer.
create or replace function public.wa_campaign_again(p_slug text, p_message uuid)
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  update public.wa_campaign_people p set status = 'waiting', message_id = null, claimed_at = null
    from public.wa_campaigns c where c.id = p.campaign_id and c.store_slug = p_slug and p.message_id = p_message and p.status = 'sending';
  if found then delete from public.wa_messages m where m.id = p_message and m.store_slug = p_slug; end if;
end;
$function$;

-- Orders a campaign brought: placed within 3 days after opening the shop from it.
create or replace function public.wa_attribute(p_slug text)
returns void language sql volatile security definer set search_path = public, pg_temp
as $function$
  update public.wa_campaign_people p set order_id = x.id, order_total = x.total
    from (select distinct on (o.id) q.campaign_id, q.phone, o.id, o.total          -- one order counts once: for the last link opened
            from public.wa_campaign_people q join public.wa_campaigns c on c.id = q.campaign_id and c.store_slug = p_slug,
            lateral (select y.id, y.total from public.orders y
                      where y.store_slug = c.store_slug and y.customer_phone = q.phone and lower(coalesce(y.status, '')) not in ('abandoned', 'cancelled')
                        and y.created_at >= q.clicked_at and y.created_at <= q.clicked_at + interval '3 days'
                        and not exists (select 1 from public.wa_campaign_people z where z.order_id = y.id)
                      order by y.created_at limit 1) o
           where q.order_id is null and q.clicked_at > now() - interval '7 days'
           order by o.id, q.clicked_at desc) x
   where p.campaign_id = x.campaign_id and p.phone = x.phone
$function$;

-- The "Open our shop" button: which shop, and the first tap is counted.
create or replace function public.wa_open_link(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v_slug text;
begin
  if coalesce(p_token, '') !~ '^w_[0-9a-f]{32}$' then return null; end if;
  update public.wa_campaign_people p set clicked_at = coalesce(p.clicked_at, now())
    from public.wa_campaigns c where c.id = p.campaign_id and p.token = p_token returning c.store_slug into v_slug;
  return case when v_slug is null then null else jsonb_build_object('store_slug', v_slug) end;
end;
$function$;

create or replace function public.wa_campaign_json(c public.wa_campaigns)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select jsonb_build_object('id', c.id, 'name', c.name, 'group', c.group_name, 'tpl', c.tpl, 'vals', c.vals, 'status', c.status, 'stop_reason', c.stop_reason,
           'start_at', c.start_at, 'people', c.people,
           'waiting', count(*) filter (where p.status in ('waiting', 'sending')),
           'left', count(*) filter (where p.status = 'left'),
           'sent', count(*) filter (where p.status in ('sent', 'delivered', 'read', 'failed')),
           'delivered', count(*) filter (where p.status in ('delivered', 'read')),
           'read', count(*) filter (where p.status = 'read'),
           'opened', count(*) filter (where p.clicked_at is not null),
           'orders', count(p.order_id), 'sales', coalesce(sum(p.order_total), 0))
    from public.wa_campaign_people p where p.campaign_id = c.id
$function$;

-- ---------------------------------------------------------------------------
-- 8. What the shop's screens read and change (PIN-checked)
-- ---------------------------------------------------------------------------
create or replace function public.wa_state(p_slug text, p_hashed_pin text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  a       public.wa_accounts%rowtype;
  v_has   boolean;
  v_cfg   public.wa_config%rowtype;
  v_from  timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v       jsonb;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  select * into v_cfg from public.wa_config;
  select * into a from public.wa_accounts x where x.store_slug = p_slug;
  v_has := found;
  v := jsonb_build_object('available', public.wa_open_to(p_slug) or (v_has and a.status = 'connected'),
                          'app_id', v_cfg.app_id, 'config_id', v_cfg.config_id, 'price_paise', v_cfg.price_paise);
  if not v_has then return v; end if;
  v := v || jsonb_build_object('account', jsonb_build_object(
    'phone', a.display_phone, 'name', a.verified_name, 'connected', a.status = 'connected', 'reason', a.status_reason, 'waba_id', a.waba_id, 'business_id', a.business_id,
    'quality', a.quality, 'limit', a.day_limit, 'card', a.card, 'phone_seen_at', a.phone_seen_at, 'connected_at', a.connected_at,
    'contacts_state', a.contacts_state, 'contacts_done', a.contacts_done, 'history_state', a.history_state, 'history_progress', a.history_progress,
    'own_auto', a.own_auto, 'auto_confirm', a.auto_confirm, 'token_expires_at', a.token_expires_at));
  if a.status <> 'connected' then return v; end if;
  return v || jsonb_build_object(
    'used', public.wa_used(p_slug), 'quick', to_jsonb(a.quick),
    'own', jsonb_build_object('order', public.wa_own_ready(p_slug, 'order'), 'ship', public.wa_own_ready(p_slug, 'ship'),
                              'cart', public.wa_own_ready(p_slug, 'cart'), 'review', public.wa_own_ready(p_slug, 'review')),
    'auto', (select coalesce(jsonb_agg(jsonb_build_object('key', t.auto, 'lang', t.lang, 'status', t.status, 'reason', t.reason) order by t.created_at), '[]'::jsonb)
               from public.wa_templates t where t.store_slug = p_slug and t.waba_id = a.waba_id and t.auto is not null),
    'unread', (select count(*) from public.wa_chats c where c.store_slug = p_slug and c.unread > 0),
    'waiting_since', (select min(c.waiting_since) from public.wa_chats c where c.store_slug = p_slug and c.unread > 0),
    'chats', (select count(*) from public.wa_chats c where c.store_slug = p_slug and c.last_at is not null and c.talked),
    'rejected', (select count(*) from public.wa_templates t where t.store_slug = p_slug and t.waba_id = a.waba_id and t.auto is null and t.status in ('rejected', 'paused')),
    'talked', (select count(distinct m.chat_id) from public.wa_messages m where m.store_slug = p_slug and m.src = 'them' and m.at >= v_from));
end;
$function$;

create or replace function public.wa_chat_list(p_slug text, p_hashed_pin text, p_q text default '', p_filter text default 'all', p_before timestamptz default null, p_limit integer default 40)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare
  v_q text := replace(replace(replace(lower(trim(coalesce(p_q, ''))), '\', '\\'), '%', '\%'), '_', '\_');
  v_d text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', x.id, 'name', coalesce(x.cust_name, x.book_name, x.profile_name), 'phone', case when x.wa_key like 'u:%' then null else x.wa_key end,
      'at', x.last_at, 'text', x.last_text, 'src', x.last_src, 'status', x.last_status, 'unread', x.unread, 'open_until', x.window_until,
      'campaign', (select k.name from public.wa_campaigns k where k.id = x.campaign_id)) order by x.last_at desc)
    from (
      select * from public.wa_chats c
       where c.store_slug = p_slug and c.last_at is not null
         and (p_before is null or c.last_at < p_before)
         and (v_q <> '' or c.talked)                    -- a search also finds people who only got a campaign
         and (v_q = '' or lower(coalesce(c.cust_name, '') || ' ' || coalesce(c.book_name, '') || ' ' || coalesce(c.profile_name, '')) like '%' || v_q || '%'
              or (length(v_d) >= 3 and c.wa_key like '%' || v_d || '%'))
         and case p_filter when 'unread' then c.unread > 0 when 'offer' then c.campaign_id is not null
                           when 'closed' then coalesce(c.window_until <= now(), true) else true end
       order by c.last_at desc limit least(greatest(coalesce(p_limit, 40), 1), 100)) x), '[]'::jsonb);
end;
$function$;

create or replace function public.wa_chat_get(p_slug text, p_hashed_pin text, p_chat uuid, p_before timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare c public.wa_chats%rowtype; v_name text;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  select * into c from public.wa_chats x where x.id = p_chat and x.store_slug = p_slug;
  if not found then return jsonb_build_object('missing', true); end if;
  if c.phone is not null then
    select left(trim(o.customer_name), 80) into v_name from public.orders o
     where o.store_slug = p_slug and o.customer_phone = c.phone and coalesce(trim(o.customer_name), '') <> '' order by o.created_at desc limit 1;
    if v_name is not null and v_name is distinct from c.cust_name then
      update public.wa_chats x set cust_name = v_name where x.id = c.id;
      c.cust_name := v_name;
    end if;
  end if;
  return jsonb_build_object(
    'id', c.id, 'name', coalesce(c.cust_name, c.book_name, c.profile_name), 'phone', case when c.wa_key like 'u:%' then null else c.wa_key end,
    'open_until', c.window_until, 'unread', c.unread, 'not_on_wa', c.not_on_wa_at is not null,
    'campaign', (select k.name from public.wa_campaigns k where k.id = c.campaign_id),
    'offers', case when c.phone is null then null else (
       select case when w.granted then 'yes' when w.source = 'checkout' then 'no' else 'stop' end
         from public.whatsapp_consents w where w.store_slug = p_slug and w.phone = c.phone order by w.id desc limit 1) end,
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'src', m.src, 'kind', m.kind, 'body', m.body, 'status', m.status, 'code', m.code, 'at', m.at,
                                                              'campaign', case when m.campaign_id is not null then m.body->>'name' end) order by m.at, m.created_at)
                            from (select * from public.wa_messages y where y.chat_id = c.id and (p_before is null or y.at < p_before) order by y.at desc, y.created_at desc limit 60) m), '[]'::jsonb),
    'orders', case when c.phone is null then '[]'::jsonb else coalesce((
       select jsonb_agg(to_jsonb(o) order by o.created_at desc) from (
         select x.id, x.customer_name, x.total, x.status, x.paid, x.payment_method, x.items, x.awb, x.courier, x.confirm_token, x.destination, x.pincode,
                x.created_at, x.delivered_at, x.shipping, x.advance_due, x.advance_paid
           from public.orders x where x.store_slug = p_slug and x.customer_phone = c.phone and lower(coalesce(x.status, '')) <> 'abandoned'
          order by x.created_at desc limit 20) o), '[]'::jsonb) end);
end;
$function$;

create or replace function public.wa_mark_read(p_slug text, p_hashed_pin text, p_chat uuid)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  update public.wa_chats c set unread = 0, waiting_since = null where c.id = p_chat and c.store_slug = p_slug and c.unread > 0;
  return found;
end;
$function$;

create or replace function public.wa_set_quick(p_slug text, p_hashed_pin text, p_list text[])
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  update public.wa_accounts a set updated_at = now(),
         quick = (select coalesce(array_agg(left(trim(q), 500) order by n), '{}') from unnest(coalesce(p_list, '{}')) with ordinality u(q, n) where trim(q) <> '' and n <= 30)
   where a.store_slug = p_slug;
  return found;
end;
$function$;

create or replace function public.wa_set_auto(p_slug text, p_hashed_pin text, p_own boolean default null, p_confirm boolean default null)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  update public.wa_accounts a set own_auto = coalesce(p_own, a.own_auto), auto_confirm = coalesce(p_confirm, a.auto_confirm), updated_at = now()
   where a.store_slug = p_slug and a.status = 'connected';
  return found;
end;
$function$;

create or replace function public.wa_template_list(p_slug text, p_hashed_pin text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'kind', t.kind, 'lang', t.lang, 'body', t.body, 'img', t.img, 'product_id', t.product_id,
            'btns', to_jsonb(t.btns), 'sample', t.sample, 'status', t.status, 'reason', t.reason, 'edited_at', t.edited_at) order by t.edited_at desc)
     from public.wa_templates t join public.wa_accounts a on a.store_slug = t.store_slug and a.waba_id = t.waba_id
    where t.store_slug = p_slug and t.auto is null), '[]'::jsonb);
end;
$function$;

create or replace function public.wa_campaign_list(p_slug text, p_hashed_pin text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  perform public.wa_attribute(p_slug);
  return coalesce((select jsonb_agg(public.wa_campaign_json(c) order by c.start_at desc) from (
    select * from public.wa_campaigns x where x.store_slug = p_slug order by x.start_at desc limit 100) c), '[]'::jsonb);
end;
$function$;

create or replace function public.wa_campaign_get(p_slug text, p_hashed_pin text, p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare c public.wa_campaigns%rowtype;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  select * into c from public.wa_campaigns x where x.id = p_id and x.store_slug = p_slug;
  if not found then return jsonb_build_object('missing', true); end if;
  perform public.wa_attribute(p_slug);
  return public.wa_campaign_json(c) || jsonb_build_object(
    'missed', (select coalesce(jsonb_agg(jsonb_build_object('code', y.code, 'n', y.n) order by y.n desc), '[]'::jsonb) from (
        select coalesce(p.code, 0) as code, count(*) as n from public.wa_campaign_people p where p.campaign_id = c.id and p.status = 'failed' group by 1) y),
    'who', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', coalesce(nullif(trim(o.customer_name), ''), p.name), 'total', o.total,
                      'item', o.items->0->>'name', 'more', greatest(0, jsonb_array_length(case when jsonb_typeof(to_jsonb(o.items)) = 'array' then to_jsonb(o.items) else '[]'::jsonb end) - 1),
                      'at', o.created_at) order by o.created_at desc), '[]'::jsonb)
              from public.wa_campaign_people p join public.orders o on o.id = p.order_id where p.campaign_id = c.id));
end;
$function$;

create or replace function public.wa_campaign_stop(p_slug text, p_hashed_pin text, p_id uuid)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then return null; end if;
  -- Nothing sent yet: it never was. Otherwise the rest is left alone.
  delete from public.wa_campaigns c where c.id = p_id and c.store_slug = p_slug and c.status = 'planned';
  if found then return true; end if;
  update public.wa_campaigns c set status = 'stopped', stop_reason = 'shop', done_at = now() where c.id = p_id and c.store_slug = p_slug and c.status = 'sending';
  if not found then return false; end if;
  update public.wa_campaign_people p set status = 'left' where p.campaign_id = p_id and p.status = 'waiting';
  return true;
end;
$function$;

-- Templates: written by the edge function after Meta has accepted them.
create or replace function public.wa_template_of(p_slug text, p_id uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select to_jsonb(t) from public.wa_templates t join public.wa_accounts a on a.store_slug = t.store_slug and a.waba_id = t.waba_id
   where t.id = p_id and t.store_slug = p_slug
$function$;

create or replace function public.wa_template_put(p_slug text, p_t jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v_id uuid := (p_t->>'id')::uuid; v_waba text;
begin
  select a.waba_id into v_waba from public.wa_accounts a where a.store_slug = p_slug and a.status = 'connected';
  if v_waba is null then return null; end if;
  if v_id is not null then
    update public.wa_templates t
       set name = p_t->>'name', body = p_t->>'body', img = p_t->>'img', product_id = p_t->>'product_id', kind = p_t->>'kind',
           btns = (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(p_t->'btns') x), sample = coalesce(p_t->'sample', '{}'::jsonb),
           meta_id = coalesce(p_t->>'meta_id', t.meta_id), meta_name = coalesce(p_t->>'meta_name', t.meta_name), lang = coalesce(p_t->>'lang', t.lang),
           status = 'waiting', reason = null, edited_at = now(),
           edits = (select coalesce(array_agg(e), '{}') from unnest(t.edits) e where e > now() - interval '30 days') || now()
     where t.id = v_id and t.store_slug = p_slug;
    return case when found then v_id end;
  end if;
  insert into public.wa_templates (store_slug, waba_id, meta_id, meta_name, lang, kind, auto, name, body, product_id, img, btns, sample, status)
  values (p_slug, v_waba, p_t->>'meta_id', p_t->>'meta_name', p_t->>'lang', p_t->>'kind', p_t->>'auto', p_t->>'name', p_t->>'body', p_t->>'product_id', p_t->>'img',
          (select coalesce(array_agg(x), '{}') from jsonb_array_elements_text(coalesce(p_t->'btns', '[]'::jsonb)) x), coalesce(p_t->'sample', '{}'::jsonb), coalesce(p_t->>'status', 'waiting'))
  on conflict (store_slug, waba_id, auto, lang) where auto is not null
     do update set meta_id = excluded.meta_id, meta_name = excluded.meta_name, body = excluded.body, status = excluded.status, reason = null, edited_at = now()
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.wa_template_drop(p_slug text, p_id uuid)
returns boolean language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
begin
  if exists (select 1 from public.wa_campaigns c where c.template_id = p_id and c.status in ('planned', 'sending')) then return false; end if;
  delete from public.wa_templates t where t.id = p_id and t.store_slug = p_slug and t.auto is null;
  return found;
end;
$function$;

-- Templates still with Meta, for the check that does not wait for its message.
create or replace function public.wa_templates_open(p_slug text default null)
returns jsonb language sql stable security definer set search_path = public, pg_temp
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('slug', t.store_slug, 'meta_id', t.meta_id, 'auto', t.auto, 'lang', t.lang, 'status', t.status, 'kind', t.kind)), '[]'::jsonb)
    from public.wa_templates t join public.wa_accounts a on a.store_slug = t.store_slug and a.waba_id = t.waba_id and a.status = 'connected'
   where (p_slug is null and t.status = 'waiting' or t.store_slug = p_slug) and t.meta_id is not null
$function$;

-- An order the shop makes for a customer in a chat. The edge function has priced
-- it from the shop's own settings; every order trigger (stock, alerts) runs as usual.
create or replace function public.wa_order_add(p_slug text, p_chat uuid, p_o jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare c public.wa_chats%rowtype; o public.orders%rowtype; v_id uuid := (p_o->>'id')::uuid;
begin
  select * into c from public.wa_chats x where x.id = p_chat and x.store_slug = p_slug;
  if not found or c.phone is null then return jsonb_build_object('ok', false, 'reason', 'no_phone'); end if;
  select * into o from public.orders x where x.id = v_id;
  if found then                                         -- the same tap again
    return jsonb_build_object('ok', o.store_slug = p_slug, 'again', true, 'order', to_jsonb(o));
  end if;
  insert into public.orders (id, store_slug, customer_name, customer_phone, destination, pincode, payment_method, notes, items, item_count,
                             subtotal, tax, shipping, packaging, cod_fee, total, status, confirm_token)
  values (v_id, p_slug, left(coalesce(nullif(trim(p_o->>'customer_name'), ''), c.cust_name, c.book_name, c.profile_name, ''), 80), c.phone,
          left(p_o->>'destination', 400), left(p_o->>'pincode', 6), 'cod', left(coalesce(p_o->>'notes', ''), 300), p_o->'items', (p_o->>'item_count')::integer,
          (p_o->>'subtotal')::numeric, (p_o->>'tax')::numeric, (p_o->>'shipping')::numeric, (p_o->>'packaging')::numeric, (p_o->>'cod_fee')::numeric, (p_o->>'total')::numeric,
          'new', gen_random_uuid());
  update public.orders x set price_check = 'ok', price_expected = (p_o->>'total')::numeric where x.id = v_id;
  select * into o from public.orders x where x.id = v_id;
  return jsonb_build_object('ok', true, 'order', to_jsonb(o));
end;
$function$;

-- Every minute: call the sender only when there is something to do.
create or replace function public.wa_kick()
returns void language plpgsql volatile security definer set search_path = public, pg_temp
as $function$
declare v_secret text; v_hour integer := extract(hour from now() at time zone 'Asia/Kolkata');
begin
  delete from public.wa_inbox i where i.done_at < now() - interval '3 days';
  delete from public.wa_late l where l.got_at < now() - interval '1 day';
  if not (exists (select 1 from public.wa_campaigns c where c.status in ('planned', 'sending') and c.start_at <= now()) and v_hour between 9 and 20
          or exists (select 1 from public.wa_inbox i where i.done_at is null and i.next_at <= now() and i.tries < 8)
          or extract(minute from now())::integer % 10 = 0 and (
               exists (select 1 from public.wa_templates t join public.wa_accounts a on a.store_slug = t.store_slug and a.waba_id = t.waba_id and a.status = 'connected' where t.status = 'waiting')
               or exists (select 1 from public.wa_accounts a where a.status = 'connected' and (a.checked_at is null or a.checked_at < now() - interval '6 hours')))) then
    return;
  end if;
  select secret into v_secret from public.automation_secrets where name = 'wa-runner';
  if v_secret is null then return; end if;
  perform net.http_post(
    url     := 'https://uoyqbexemoheipwrtkcz.supabase.co/functions/v1/wa-runner',
    body    := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sweep-secret', v_secret),
    timeout_milliseconds := 55000);
end;
$function$;

insert into public.automation_secrets (name, secret)
select 'wa-runner', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where not exists (select 1 from public.automation_secrets where name = 'wa-runner');

-- ---------------------------------------------------------------------------
-- 9. The five existing functions, changed in place
--    Each change replaces ONE exact piece of the live text and stops if that
--    piece is not there exactly once, so a newer live version is never undone.
-- ---------------------------------------------------------------------------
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
    if v_count <> 1 then raise exception 'preflight: expected one %, found % - nothing changed', x.fn, v_count; end if;
    v_def := pg_get_functiondef(v_oid);
    continue when position(x.marker in v_def) > 0;        -- already changed (a second run)
    v_count := (length(v_def) - length(replace(v_def, x.was, ''))) / length(x.was);
    if v_count <> 1 then raise exception 'preflight: % is not the reviewed version (% matches) - nothing changed', x.fn, v_count; end if;
    execute replace(v_def, x.was, x.now_is);
  end loop;
end;
$patch$;

-- ---------------------------------------------------------------------------
-- 10. Who may call what
-- ---------------------------------------------------------------------------
do $grants$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wa\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    -- The shop's screens (PIN inside) and the button in a campaign message.
    if f.proname in ('wa_state', 'wa_chat_list', 'wa_chat_get', 'wa_mark_read', 'wa_set_quick', 'wa_set_auto', 'wa_template_list',
                     'wa_campaign_list', 'wa_campaign_get', 'wa_campaign_stop', 'wa_groups', 'wa_open_link') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end;
$grants$;

commit;
