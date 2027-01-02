-- pin-login: the shop PIN is checked in one place, and nothing else is a password.
--
-- Before: the browser sent SHA-256('snq1_' || PIN) with every request and the
-- database compared it with stores.pin. One salt for every shop and a 4-digit
-- PIN, so the hash was as good as the PIN and easy to work out.
--
-- After:
--   store_login(shop, PIN)  the only check of a PIN. bcrypt, a salt per shop.
--                           5 wrong tries lock that shop and that address for 15
--                           minutes. Every wrong try is kept in pin_attempts.
--                           An address that signed in to the shop in the last 30
--                           days is only locked by its own wrong tries, so a
--                           stranger can not keep the owner or the waiters out.
--                           The answer is a random session token.
--   verify_store_pin        same name and arguments, but it checks that token.
--                           Every shop function and edge function already asks
--                           it, so all of them are covered without a change.
--   stay_who / dine_who     waiters, kitchen and hotel team: the same login, and
--                           a token that says who they are.
--
-- No seller has to do anything. A PIN is moved to bcrypt the first time its
-- owner signs in. What bcrypt keeps is bcrypt(the old hash), so the PIN itself
-- is unchanged and pin-login-close.sql can move the shops that never sign in.
--
-- Order: 1. this file  2. deploy the app  3. a day later pin-login-close.sql.
-- Between 1 and 3 pages that are still open keep working with the old hash
-- (store_auth_settings.accept_old_hash), under the new limit of 5.
-- Until step 3 the old hash still opens a shop.
--
-- A token stops working when it expires, on "Lock & exit", and when the PIN it
-- was made with changes. Manage: 12 hours. Waiter, kitchen and team pages: 24
-- hours after the last use, at most 30 days, so a kitchen screen is not signed
-- out in the middle of service. The owner's PIN on those pages: 24 hours.
--
-- Run ONCE in the Supabase SQL editor, then pin-login-verify.sql. Safe to run
-- again. Undo: pin-login-ROLLBACK.sql. Do not run manage-queue-forward.sql or
-- resort-forward.sql again afterwards: they hold the older bodies.

begin;
set local lock_timeout = '3s';

do $pre$
declare
  v text := (select prosrc from pg_proc where oid = to_regprocedure('public.verify_store_pin(text,text)'));
begin
  if v is null or (md5(replace(v, chr(13), '')) <> '11a4d4908eb7cbe578f128ef388c62eb' and v not like '%store_session(%') then
    raise exception 'preflight: verify_store_pin is not the reviewed version (manage-queue-forward.sql) - nothing changed';
  end if;
  if to_regprocedure('public.stay_who(text,text,boolean)') is null then
    raise exception 'preflight: stay_who is missing (resort-forward.sql) - nothing changed';
  end if;
  if to_regprocedure('extensions.crypt(text,text)') is null or to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception 'preflight: pgcrypto is not in the extensions schema - nothing changed';
  end if;
end
$pre$;

-- ---------------------------------------------------------------------------
-- 1. Tables. Nobody reads them from the browser.
-- ---------------------------------------------------------------------------
create table if not exists public.store_sessions (
  token_hash text primary key,                 -- sha256 of the token, never the token
  store_slug text not null,
  role       text not null check (role in ('owner', 'staff', 'kitchen')),
  staff_id   uuid,
  pin_mark   text not null,                    -- md5 of the stored PIN it was made with: a new PIN ends it
  ip         text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists store_sessions_slug_idx on public.store_sessions (store_slug);
create index if not exists store_sessions_expires_idx on public.store_sessions (expires_at);
alter table public.store_sessions enable row level security;
revoke all on public.store_sessions from public, anon, authenticated;

create table if not exists public.store_auth_settings (
  id              boolean primary key default true check (id),
  accept_old_hash boolean not null default true
);
insert into public.store_auth_settings (id) values (true) on conflict (id) do nothing;
alter table public.store_auth_settings enable row level security;
revoke all on public.store_auth_settings from public, anon, authenticated;

-- 'blocked' = a try while locked. It is kept, but does not make the lock longer.
-- otp_send and otp_verify are the WhatsApp code limit's (otp_guard): they stay.
-- cleared   = the PIN was changed since; kept for the record, no longer counted.
alter table public.pin_attempts add column if not exists cleared boolean not null default false;
alter table public.pin_attempts drop constraint if exists pin_attempts_kind_known;
alter table public.pin_attempts add constraint pin_attempts_kind_known check (kind in ('pin', 'otp', 'otp_send', 'otp_verify', 'blocked'));
create index if not exists pin_attempts_ip_time_idx on public.pin_attempts (ip, attempted_at desc) where kind = 'pin' and not success;
create index if not exists pin_attempts_known_idx on public.pin_attempts (slug, ip, attempted_at desc) where kind = 'pin' and success;

-- ---------------------------------------------------------------------------
-- 2. Small parts
-- ---------------------------------------------------------------------------
-- The caller's address. Cloudflare sets cf-connecting-ip and overwrites what a
-- client sends; the first x-forwarded-for entry can be made up by the client, so
-- it is only used when there is no other. An IPv6 home has a whole /64.
create or replace function public.request_ip()
returns text
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
declare
  h json;
  v inet;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  v := btrim(coalesce(nullif(h ->> 'cf-connecting-ip', ''), split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)))::inet;
  return case when family(v) = 6 then host(network(set_masklen(v, 64))) else host(v) end;
exception when others then
  return null;
end;
$fn$;

-- p_hash is the old browser hash of a PIN. p_stored is bcrypt of it, or still that hash.
create or replace function public.store_pin_is(p_stored text, p_hash text)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $fn$
  select coalesce(p_hash ~ '^[0-9a-f]{64}$'
     and case when p_stored like '$2a$%' then extensions.crypt(p_hash, p_stored) = p_stored
              else p_stored = p_hash end, false);
$fn$;

-- Did somebody sign in to this shop from this address in the last 30 days?
create or replace function public.store_pin_known(p_slug text, p_ip text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.pin_attempts a
                  where a.slug = p_slug and a.ip = p_ip and a.kind = 'pin' and a.success
                    and a.attempted_at > now() - interval '30 days');
$fn$;

-- Locked until when, for this shop and this address; null = not locked. Five
-- wrong tries within 15 minutes lock for 15 minutes from the fifth. A known
-- address counts only its own tries. p_every_shop: its tries at other shops too.
create or replace function public.store_pin_locked(p_slug text, p_ip text, p_every_shop boolean default true)
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select max(z.t[1] + interval '15 minutes')
    from (select array(select a.attempted_at from public.pin_attempts a
                        where a.slug = p_slug and not public.store_pin_known(p_slug, p_ip) and a.kind = 'pin' and not a.success and not a.cleared
                          and a.attempted_at > now() - interval '30 minutes'
                        order by a.attempted_at desc limit 5) as t
          union all
          select array(select a.attempted_at from public.pin_attempts a
                        where a.ip = p_ip and (p_every_shop or a.slug = p_slug) and a.kind = 'pin' and not a.success and not a.cleared
                          and a.attempted_at > now() - interval '30 minutes'
                        order by a.attempted_at desc limit 5)) z
   where cardinality(z.t) = 5
     and z.t[1] > now() - interval '15 minutes'
     and z.t[1] - z.t[5] <= interval '15 minutes';
$fn$;

-- Who holds this token: {role, id} or null. Tokens start with 5e5510, so an old
-- token is never taken for a wrong PIN and can not lock a shop.
create or replace function public.store_session(p_slug text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_strip_nulls(jsonb_build_object('role', s.role, 'id', s.staff_id))
    from public.store_sessions s
   where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and s.store_slug = p_slug
     and s.expires_at > now()
     and s.pin_mark = case s.role
           when 'owner'   then (select md5(x.pin) from public.stores x where x.slug = p_slug)
           when 'staff'   then (select md5(w.pin_hash) from public.dine_staff w where w.id = s.staff_id and w.store_slug = p_slug and w.active)
           when 'kitchen' then (select md5(d.kitchen_pin_hash) from public.dine_settings d where d.store_slug = p_slug)
         end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. stores.pin never holds anything but bcrypt from now on
-- ---------------------------------------------------------------------------
-- Sign-up, the WhatsApp reset and the Admin reset hand over the old hash of the
-- NEW PIN; it is turned into bcrypt here, whoever writes it. A new PIN also ends
-- the lock, so an owner locked out by somebody else gets in by resetting it.
create or replace function public.stores_pin_guard()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  if new.pin ~ '^[0-9a-f]{64}$' then
    new.pin := extensions.crypt(new.pin, extensions.gen_salt('bf', 10));
    if tg_op = 'UPDATE' then
      update public.pin_attempts set cleared = true
       where slug = new.slug and kind = 'pin' and not success and not cleared and attempted_at > now() - interval '30 minutes';
    end if;
  elsif new.pin is null or new.pin !~ '^\$2a\$10\$[./A-Za-z0-9]{53}$' then
    raise exception 'The PIN is missing or not in the right form.' using errcode = '22023';
  end if;
  return new;
end;
$fn$;
drop trigger if exists stores_pin_guard_insert on public.stores;
create trigger stores_pin_guard_insert before insert on public.stores for each row execute function public.stores_pin_guard();
drop trigger if exists stores_pin_guard_update on public.stores;
create trigger stores_pin_guard_update before update of pin on public.stores for each row
  when (old.pin is distinct from new.pin) execute function public.stores_pin_guard();
-- The first version of the table gave every shop without a PIN the same one.
alter table public.stores alter column pin drop default;
-- The browser changes a shop only through the functions.
drop policy if exists "Public update" on public.stores;
revoke update on public.stores from anon, authenticated;
revoke select (pin) on public.stores from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Sign in and sign out
-- ---------------------------------------------------------------------------
-- p_staff: also waiters, the kitchen and the hotel team (their own pages).
-- Answers {ok, token, role, seconds} or {ok: false, reason: 'wrong', left} or
-- {ok: false, reason: 'locked', wait}. It never raises for a wrong PIN: an error
-- would roll back the record of the try.
create or replace function public.store_login(p_slug text, p_pin text, p_staff boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  c_lock_ns constant integer := 774413;
  v_slug  text := left(coalesce(p_slug, ''), 80);
  v_ip    text := public.request_ip();
  v_k1    integer := pg_catalog.hashtext('login:slug:' || v_slug);
  v_k2    integer := coalesce(pg_catalog.hashtext('login:ip:' || v_ip), v_k1);
  v_until timestamptz;
  v_hash  text;
  v_pin   text;
  v_role  text;
  v_staff uuid;
  v_mark  text;
  v_token text;
  v_life  interval;
begin
  -- One try at a time for a shop and for an address, always locked in the same
  -- order, so tries sent together can not pass the limit together.
  perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, least(v_k1, v_k2));
  perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, greatest(v_k1, v_k2));

  v_until := public.store_pin_locked(v_slug, v_ip);
  if v_until is not null then
    insert into public.pin_attempts (slug, ip, success, kind) values (v_slug, v_ip, false, 'blocked');
    return jsonb_build_object('ok', false, 'reason', 'locked', 'wait', greatest(1, ceil(extract(epoch from v_until - now())))::integer);
  end if;

  if p_pin ~ '^[0-9]{4,6}$' then
    v_hash := encode(sha256(convert_to('snq1_' || p_pin, 'UTF8')), 'hex');
    select s.pin into v_pin from public.stores s where s.slug = v_slug;
    if public.store_pin_is(v_pin, v_hash) then
      v_role := 'owner';
      if v_pin not like '$2a$%' then
        v_pin := extensions.crypt(v_hash, extensions.gen_salt('bf', 10));     -- moved to bcrypt, same PIN
        update public.stores set pin = v_pin where slug = v_slug;
      end if;
      v_mark := md5(v_pin);
    elsif p_staff then
      select 'staff', w.id, md5(w.pin_hash) into v_role, v_staff, v_mark
        from public.dine_staff w where w.store_slug = v_slug and w.pin_hash = v_hash and w.active;
      if v_role is null then
        select 'kitchen', md5(d.kitchen_pin_hash) into v_role, v_mark
          from public.dine_settings d where d.store_slug = v_slug and d.kitchen_pin_hash = v_hash;
      end if;
    end if;
  end if;

  insert into public.pin_attempts (slug, ip, success, kind) values (v_slug, v_ip, v_role is not null, 'pin');
  if random() < 0.02 then
    delete from public.pin_attempts where attempted_at < now() - interval '30 days' or (kind = 'blocked' and attempted_at < now() - interval '2 days');
    delete from public.store_sessions where expires_at < now();
  end if;

  if v_role is null then
    v_until := public.store_pin_locked(v_slug, v_ip);
    if v_until is not null then
      return jsonb_build_object('ok', false, 'reason', 'locked', 'wait', greatest(1, ceil(extract(epoch from v_until - now())))::integer);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'wrong', 'left', greatest(1, 5 - (
      select greatest(count(*) filter (where a.slug = v_slug and not public.store_pin_known(v_slug, v_ip)), count(*) filter (where a.ip = v_ip))
        from public.pin_attempts a
       where (a.slug = v_slug or a.ip = v_ip) and a.kind = 'pin' and not a.success and not a.cleared
         and a.attempted_at > now() - interval '15 minutes'))::integer);
  end if;

  v_life := case when v_role = 'owner' and not p_staff then interval '12 hours' else interval '24 hours' end;
  v_token := '5e5510' || encode(extensions.gen_random_bytes(29), 'hex');
  insert into public.store_sessions (token_hash, store_slug, role, staff_id, pin_mark, ip, expires_at)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_slug, v_role, v_staff, v_mark, v_ip, now() + v_life);
  return jsonb_build_object('ok', true, 'token', v_token, 'role', v_role, 'seconds', extract(epoch from v_life)::integer);
end;
$fn$;

create or replace function public.store_logout(p_slug text, p_token text)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $fn$
  delete from public.store_sessions
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and store_slug = p_slug;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. What every other function asks
-- ---------------------------------------------------------------------------
-- p_hashed_pin keeps its name (callers pass it by name) and holds the token.
create or replace function public.verify_store_pin(p_slug text, p_hashed_pin text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  c_lock_ns constant integer := 774413;
  v_ip text;
  v_k  integer;
  v_ok boolean;
  v_key text;
  v_pin text;
begin
  if p_hashed_pin like '5e5510%' then
    return coalesce(public.store_session(p_slug, p_hashed_pin) ->> 'role' = 'owner', false);
  end if;
  -- The old hash, only until pin-login-close.sql. Afterwards the answer says
  -- nothing about the PIN, so there is nothing to count.
  if not coalesce((select s.accept_old_hash from public.store_auth_settings s), false) then
    return false;
  end if;
  v_ip := public.request_ip();
  v_k := pg_catalog.hashtext('login:slug:' || p_slug);
  select s.pin into v_pin from public.stores s where s.slug = p_slug;
  -- bcrypt is slow on purpose and an old page asks every few seconds, so an
  -- answer is remembered for an hour. pin-login-close.sql removes these.
  v_key := 'old:' || encode(sha256(convert_to(p_slug || ':' || p_hashed_pin, 'UTF8')), 'hex');
  v_ok := exists (select 1 from public.store_sessions x where x.token_hash = v_key and x.pin_mark = md5(v_pin) and x.expires_at > now());
  if not v_ok then
    v_ok := public.store_pin_is(v_pin, p_hashed_pin);
    -- Manage opens with many requests at once: one writes it, the others go on.
    if v_ok and pg_catalog.pg_try_advisory_xact_lock(c_lock_ns, pg_catalog.hashtext(v_key)) then
      insert into public.store_sessions (token_hash, store_slug, role, pin_mark, ip, expires_at)
      values (v_key, p_slug, 'owner', md5(v_pin), v_ip, now() + interval '1 hour')
      on conflict (token_hash) do update set pin_mark = excluded.pin_mark, expires_at = excluded.expires_at;
    end if;
  end if;
  -- Right ones share the lock and never wait for each other; wrong ones go one
  -- at a time, so tries sent together can not pass the limit together.
  if v_ok then perform pg_catalog.pg_advisory_xact_lock_shared(c_lock_ns, v_k);
  else perform pg_catalog.pg_advisory_xact_lock(c_lock_ns, v_k); end if;
  -- A page left open when the PIN was changed asks with the same old key again and
  -- again. That is one wrong try, not many: it must not keep the shop locked.
  if not v_ok and exists (select 1 from public.store_sessions x where x.token_hash = v_key and x.expires_at > now()) then
    update public.store_sessions set expires_at = now() + interval '1 hour' where token_hash = v_key and expires_at < now() + interval '30 minutes';
    return false;
  end if;
  -- Vercel and the edge functions ask for many shops from a few addresses, so
  -- here the tries at other shops do not count.
  if public.store_pin_locked(p_slug, v_ip, false) is not null then
    insert into public.pin_attempts (slug, ip, success, kind) values (p_slug, v_ip, false, 'blocked');
    return false;
  end if;
  if not v_ok then
    insert into public.pin_attempts (slug, ip, success, kind) values (p_slug, v_ip, false, 'pin');
    insert into public.store_sessions (token_hash, store_slug, role, pin_mark, ip, expires_at)
    values (v_key, p_slug, 'owner', 'wrong', v_ip, now() + interval '1 hour')
    on conflict (token_hash) do update set pin_mark = 'wrong', expires_at = excluded.expires_at;
  end if;
  return v_ok;
end;
$fn$;

create or replace function public.stay_who(p_slug text, p_hashed_pin text, p_kitchen boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb;
  w     record;
begin
  if p_slug is null or coalesce(p_hashed_pin, '') = '' then
    return null;
  end if;
  if p_hashed_pin like '5e5510%' then
    v_who := public.store_session(p_slug, p_hashed_pin);
    if v_who ->> 'role' = 'owner' then return jsonb_build_object('role', 'owner', 'name', 'Owner'); end if;
    if v_who is not null then                                  -- in use: 24 hours from now, written at most once an hour
      update public.store_sessions set expires_at = least(now() + interval '24 hours', created_at + interval '30 days')
       where token_hash = encode(sha256(convert_to(p_hashed_pin, 'UTF8')), 'hex')
         and expires_at < least(now() + interval '23 hours', created_at + interval '30 days');
    end if;
    if v_who ->> 'role' = 'kitchen' then
      return case when p_kitchen then jsonb_build_object('role', 'kitchen', 'name', 'Kitchen') end;
    end if;
    select x.id, x.name, x.seen_at, x.role into w from public.dine_staff x where x.id = (v_who ->> 'id')::uuid;
  else
    if not coalesce((select s.accept_old_hash from public.store_auth_settings s), false) then
      return null;
    end if;
    if public.store_pin_locked(p_slug, public.request_ip(), false) is not null then
      raise exception 'Too many wrong PINs. Please wait 15 minutes.' using errcode = 'P0001';
    end if;
    select x.id, x.name, x.seen_at, x.role into w
      from public.dine_staff x where x.store_slug = p_slug and x.pin_hash = p_hashed_pin and x.active;
    if not found then
      if p_kitchen and exists (select 1 from public.dine_settings d where d.store_slug = p_slug and d.kitchen_pin_hash = p_hashed_pin) then
        return jsonb_build_object('role', 'kitchen', 'name', 'Kitchen');
      end if;
      if public.verify_store_pin(p_slug, p_hashed_pin) then return jsonb_build_object('role', 'owner', 'name', 'Owner'); end if;
      return null;
    end if;
  end if;
  if w.id is null then return null; end if;
  if w.seen_at is null or w.seen_at < now() - interval '1 minute' then
    update public.dine_staff set seen_at = now() where id = w.id;
  end if;
  return jsonb_build_object('role', w.role, 'id', w.id, 'name', w.name);
end;
$fn$;

-- "Is this new staff PIN the owner's own PIN?" is asked in three functions by
-- comparing with stores.pin. Only that comparison changes in them. And the
-- WhatsApp code limit tidied pin_attempts after 2 days; sign-ins stay 30 days.
do $patch$
declare
  r record;
  v_new text;
begin
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('dine_staff_save', 'stay_staff', 'dine_settings_save') loop
    v_new := regexp_replace(r.def, '\ms\.pin = (p_pin_hash|v_pin|v ->> ''kitchenPinHash'')\)', 'public.store_pin_is(s.pin, \1))', 'g');
    if v_new <> r.def then execute v_new; end if;
  end loop;
  for r in select p.oid, p.proname, pg_get_functiondef(p.oid) as def
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'otp_guard' loop
    v_new := regexp_replace(r.def, '(delete from public\.pin_attempts where attempted_at < now\(\) - interval ''2 days'');', '\1 and kind <> ''pin'';', 'g');
    if v_new <> r.def then execute v_new; end if;
  end loop;
  -- Nothing else may compare the PIN by itself: it would never match again, or be a way around the lock.
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f'
              and p.prosrc ~* '(\ms(t|tores?)?\.pin\s*=)|(from\s+(public\.)?stores\M[^;]*\mpin\s*=)' loop
    raise exception 'preflight: % still compares stores.pin itself - nothing changed', r.proname;
  end loop;
end
$patch$;

-- ---------------------------------------------------------------------------
-- 6. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.request_ip()                          from public, anon, authenticated;
revoke all on function public.store_pin_is(text, text)              from public, anon, authenticated;
revoke all on function public.store_pin_known(text, text)           from public, anon, authenticated;
revoke all on function public.store_pin_locked(text, text, boolean) from public, anon, authenticated;
revoke all on function public.store_session(text, text)             from public, anon, authenticated;
revoke all on function public.stores_pin_guard()                    from public, anon, authenticated;
revoke all on function public.stay_who(text, text, boolean)         from public, anon, authenticated;
revoke all on function public.store_login(text, text, boolean)      from public;
revoke all on function public.store_logout(text, text)              from public;
grant execute on function public.store_login(text, text, boolean)   to anon, authenticated;
grant execute on function public.store_logout(text, text)           to anon, authenticated;

commit;
