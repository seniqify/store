-- =============================================================================
--  A waiter checks the order, and one slip per dish  --  FORWARD
--  2026-12-24. Run ONCE in the Supabase SQL editor, then waiter-check-verify.sql.
--  Safe to run again. Undo: waiter-check-ROLLBACK.sql.
--
--   1. A guest's order waits for a waiter (every order, or only the first of a
--      table), or goes by itself after 30 to 90 seconds. Until then the guest
--      can change or cancel it (dine_guest_round).
--   2. The waiter reads it back, puts it right and sends it (dine_check). Every
--      change is written down with the name and the reason (dine_log).
--   3. Every dish has its own state: the kitchen gets one card and one slip per
--      dish (dine_line_set), with a daily order number (KOT) and "1 of 3".
--   4. After that the guest asks (dine_ask) and the restaurant answers
--      (dine_answer): a waiter while nothing is started, only the owner after.
--      A dish called off leaves a STOP card in the kitchen until it is read.
--   5. The kitchen can't make a dish, or it is sold out for today
--      (dine_line_stop): off the bill, off the menu until 4 am, and the waiter
--      is told to tell the guest.
--   6. Waiters have their own PIN (dine_staff) and page (dine_floor). Their
--      phone rings first; the owner's rings when nobody has answered for a few
--      minutes (dine_flush, and dine_tick once a minute).
--   7. Delivery and takeaway orders get a card per dish too (dine_kitchen_line).
--
--   8. One answer to a wrong PIN everywhere (dine_refused).
--
--  The bill, the stock, the sales and the alerts read dine_rounds.items as
--  before: it holds the dishes that count, and dishes called off move to "gone".
--  Built by a script from the functions already in this folder: every line not
--  mentioned above is word for word the live one, and the preflight checks that.
--  No browser gets a table right: RLS and grants stay as they are.
--
--  Older files hold the OLDER bodies (restaurant-, hotel-*, push-alerts-forward):
--  running one of them again would bring the old behaviour back.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
declare
  f     record;
  v_md5 text;
begin
  for f in
    select * from (values
      ('public.dine_price_items(text,jsonb)',                                                  '337f964300f452b8b310072424d04c16', 'f2fe20dab4b19049a9646bc4e66397b1'),
      ('public.dine_settings_json(text,boolean)',                                              '9189a75a209c15cc18eb38e0d537f520', '00467ced9522270c3a7bbd4b774fc2be'),
      ('public.dine_settings_save(text,text,jsonb)',                                           'ecb6c7a4bea326b85d01d0456c44ab15', '179e54529ce43f3b746274cf7b19b7ca'),
      ('public.dine_session_json(uuid,boolean)',                                               '8ed3a6a43bac49606a12364f17a57b6b', '1ad2266994c2c518515c44eae27ca484'),
      ('public.dine_sync_paid(text)',                                                          'a66b53ccbf7e46724dd3687a49cdffa1', '0ad6638384534176c69f6679fac29fa0'),
      ('public.dine_add_round(uuid,jsonb,text,text,text,boolean)',                             '6ffc5dbe66abd420327fb1645eec8e29', 'b0ad9026b935fd637095566e242dc698'),
      ('public.dine_call(text,text,text)',                                                     'd2e1dea52adec16603f1c9fb897b9c75', '19abc8e4007c3eeb9e664bfc99fd9e75'),
      ('public.dine_table_json(uuid)',                                                         '5eafe28f8e2679410a5445141973dc9a', 'e77e6ce0da1d18fc337289ff90b60811'),
      ('public.dine_staff_order(text,text,uuid,jsonb,text,text,text)',                         '9a5ad02cc5bdbb88a780f2de9764e0f8', 'd8df17e35f538a0afc6ceef1ff990a7c'),
      ('public.dine_paid(text,text,uuid,text,numeric)',                                        '6e854e141f2e6740bdbdd8be407410bc', '7cba9f28c06f64fcef77a5d88187abb7'),
      ('public.dine_clear(text,text,uuid,boolean)',                                            '09bc44eb8537ea3f31f4b3672eb4318f', '361f9c94310252f2a080fe2bea4e7b68'),
      ('public.dine_alert_done(text,text,uuid,text)',                                          'f5ce9e98dbc7ba4d991c3d6f7ccefeb5', '4a6543b7209a1728e39aff5ebb3f28d3'),
      ('public.dine_bill_fix(text,text,uuid,text)',                                            '9c12284b266e64c294d102d37df28bf2', '15b3c3dac94b72ea4f14762e061c6a81'),
      ('public.dine_kitchen(text,text)',                                                       'b6ef7c11579323c926e543087496a056', '34ca06bab721708d20b2382b95c930be'),
      ('public.dine_kitchen_order(text,text,uuid,text)',                                       '65d60a673677633460c6945d642b4e2a', '80ae1c566e62fab028793cb60f777b97'),
      ('public.dine_alerts(text,text)',                                                        '4e457ae9e51a26805f75582a19f14dc3', 'c307fbf480822701309acf178b40ffa4'),
      ('public.dine_rounds_stock()',                                                           '0ded7aaaa5572c1b492d11c6958fe7fe', '09f60cde3d4d898ee7f32e4d64f86073'),
      ('public.push_enqueue(text,text,uuid,text,text,text,text,text,jsonb)',                   'a6a5dc4005f6f47f1937838d030d5ad7', '5d75875be3b52d3c6f30bfad4b01dafe'),
      ('public.push_claim(integer)',                                                           'cbce51f83c1c8b5449748a0b67211414', 'a582c549f4aadce6553b1cee3e6f38a0'),
      ('public.dine_board(text,text)',                                                         'd142744805d54aa50932c5ae5ea238c6', '16e5ae96ac9fd2eb0299150ec5f8c7fe'),
      ('public.dine_tables_save(text,text,jsonb)',                                             '2c73a39e37f40b0e0f234c5fc1010947', '056b1f914074835dafe55108d8c7b734'),
      ('public.dine_table_card(text,text,uuid,text)',                                          'd5672be7202e7b097fd36f214595976a', '66ad8265d497efa5fdaa049b67676ebf'),
      ('public.dine_print(text,text,uuid)',                                                    '35490a8c8327e7383db633beb847c084', 'cda6c16e4ea10f4e33bca19a04ea8e0d'),
      ('public.dine_move(text,text,uuid,uuid)',                                                '6a54f69d23cbd0f86a13ca3805289e10', 'a245330b07ff3ece5ba24fe12708411a'),
      ('public.dine_round_set(text,text,uuid,text)',                                           '7c1081c7cc5ab429398c6080d1fd8b4d', '0d862a431dddca356f47230c6b9e9b2f'),
      ('public.dine_push(uuid,text,uuid)',                                                     'bf94100ea5e866ec04fab33cf224c36d', null)
    ) v(sig, old_md5, new_md5)
  loop
    select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure(f.sig);
    -- (dine_push goes away with this file; its work is done by dine_ring.)
    if v_md5 is null and f.new_md5 is null and to_regprocedure('public.dine_ring(uuid,text,uuid,integer)') is not null then
      continue;
    end if;
    if v_md5 is null or v_md5 not in (f.old_md5, coalesce(f.new_md5, f.old_md5)) then
      raise exception 'preflight: % is not the reviewed version (md5 %) -- nothing changed', f.sig, v_md5;
    end if;
  end loop;
  if to_regclass('cron.job') is null then
    raise exception 'preflight: pg_cron is missing -- nothing changed';
  end if;
end
$pre$;

-- -----------------------------------------------------------------------------
-- 1. Tables and columns
-- -----------------------------------------------------------------------------
alter table public.dine_settings add column if not exists undo_sec integer not null default 60;
alter table public.dine_settings add column if not exists call_min integer not null default 3;
alter table public.dine_settings add column if not exists kot_day  date;
alter table public.dine_settings add column if not exists kot_seq  integer not null default 0;
alter table public.dine_settings add column if not exists parts    jsonb   not null default '[]'::jsonb;
alter table public.dine_settings add column if not exists off      jsonb   not null default '{}'::jsonb;

alter table public.dine_rounds add column if not exists rev           integer not null default 0;
alter table public.dine_rounds add column if not exists gone          jsonb   not null default '[]'::jsonb;
alter table public.dine_rounds add column if not exists auto_at       timestamptz;
alter table public.dine_rounds add column if not exists editing_at    timestamptz;
alter table public.dine_rounds add column if not exists sent_at       timestamptz;
alter table public.dine_rounds add column if not exists owner_told_at timestamptz;
alter table public.dine_rounds add column if not exists checked_by    text;
alter table public.dine_rounds add column if not exists why           text;
alter table public.dine_rounds add column if not exists kot           integer;
create index if not exists dine_rounds_held_idx on public.dine_rounds (store_slug) where status = 'held';

alter table public.dine_tables add column if not exists owner_told_at timestamptz;
alter table public.dine_kitchen_marks add column if not exists lines jsonb not null default '{}'::jsonb;

create table if not exists public.dine_staff (
  id         uuid        primary key default gen_random_uuid(),
  store_slug text        not null references public.stores(slug) on delete cascade,
  name       text        not null,
  pin_hash   text        not null,
  active     boolean     not null default true,
  seen_at    timestamptz,
  created_at timestamptz not null default now(),
  constraint dine_staff_name check (char_length(name) between 1 and 20),
  constraint dine_staff_pin  check (pin_hash ~ '^[0-9a-f]{64}$')
);
create unique index if not exists dine_staff_pin_uq on public.dine_staff (store_slug, pin_hash);

create table if not exists public.dine_log (
  id         bigserial   primary key,
  store_slug text        not null references public.stores(slug) on delete cascade,
  at         timestamptz not null default now(),
  who        text        not null,
  what       text        not null,
  place      text        not null default '',
  why        text,
  money      numeric     not null default 0
);
create index if not exists dine_log_slug_idx on public.dine_log (store_slug, id desc);

alter table public.dine_staff enable row level security;
alter table public.dine_log   enable row level security;
revoke all on public.dine_staff, public.dine_log from public, anon, authenticated;
revoke all on sequence public.dine_log_id_seq from public, anon, authenticated;

-- A waiter's phone can ring too: one more audience next to 'owner' and 'customer'.
alter table public.push_subscriptions add column if not exists staff_id uuid references public.dine_staff(id) on delete cascade;
create index if not exists push_subscriptions_staff on public.push_subscriptions (staff_id) where staff_id is not null;
do $aud$
declare
  c record;
begin
  for c in
    select x.conrelid::regclass as tbl, x.conname
      from pg_constraint x
     where x.contype = 'c' and x.conrelid in ('public.push_subscriptions'::regclass, 'public.push_outbox'::regclass)
       and pg_get_constraintdef(x.oid) ~ 'audience'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end
$aud$;
alter table public.push_subscriptions add constraint push_subscriptions_audience check (audience in ('owner', 'customer', 'waiter'));
alter table public.push_subscriptions add constraint push_subscriptions_whose
  check ((audience = 'customer') = (order_id is not null) and (audience = 'waiter') = (staff_id is not null));
alter table public.push_outbox add constraint push_outbox_audience check (audience in ('owner', 'customer', 'waiter'));

-- Once: number the dishes of the orders already there, and turn the check on.
-- "Straight to the kitchen" was only ever the starting value, so it becomes
-- "a waiter checks every order"; the owner can change it in Tables > Settings.
do $once$
begin
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.dine_rounds'::regclass and t.tgname = 'dine_rounds_lines') then
    return;   -- a second run
  end if;
  update public.dine_rounds r
     set sent_at = case when r.status = 'held' then null else r.created_at end,
         items = case when jsonb_typeof(r.items) <> 'array' or r.items = '[]'::jsonb then r.items else (
           select jsonb_agg(jsonb_build_object('lid', i.n, 'q0', i.value -> 'qty', 'no', i.n, 'of', jsonb_array_length(r.items),
                              'st', case when r.status in ('cooking', 'ready', 'served') then r.status else 'new' end) || i.value order by i.n)
             from jsonb_array_elements(r.items) with ordinality i(value, n)) end;
  alter table public.dine_settings drop constraint if exists dine_settings_first_order;
  update public.dine_settings set first_order = 'every' where first_order = 'kitchen';
end
$once$;
alter table public.dine_settings drop constraint if exists dine_settings_first_order;
alter table public.dine_settings add constraint dine_settings_first_order check (first_order in ('every', 'waiter', 'kitchen'));
alter table public.dine_settings alter column first_order set default 'every';
alter table public.dine_settings drop constraint if exists dine_settings_times;
alter table public.dine_settings add constraint dine_settings_times check (undo_sec in (30, 60, 90) and call_min in (2, 3, 5));

-- -----------------------------------------------------------------------------
-- 2. New functions
-- -----------------------------------------------------------------------------
-- A restaurant's day runs from 4 am to 4 am (India time): the slip numbers and
-- "sold out today" must not change in the middle of a late dinner.
create or replace function public.dine_day()
returns date
language sql
stable
set search_path = public, pg_temp
as $fn$
  select ((now() at time zone 'Asia/Kolkata') - interval '4 hours')::date;
$fn$;

-- The dishes the kitchen marked "Sold out for today": ["12", "31"].
create or replace function public.dine_off_today(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce((
    select jsonb_agg(o.key order by o.key)
      from public.dine_settings d, jsonb_each_text(d.off) o
     where d.store_slug = p_slug and o.value = public.dine_day()::text), '[]'::jsonb);
$fn$;

-- Who is behind this PIN: the owner, a waiter, or (when asked) the kitchen.
-- Null: a wrong PIN, and verify_store_pin has counted it. The caller must then
-- RETURN dine_refused(). A pause after too many tries is said in words, so a
-- screen that is signed in stays signed in.
create or replace function public.dine_who(p_slug text, p_hashed_pin text, p_kitchen boolean default false)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_ip         text;
  v_fails_ip   integer := 0;
  v_fails_slug integer := 0;
  w            record;
begin
  if p_slug is null or coalesce(p_hashed_pin, '') = '' then
    return null;
  end if;
  begin
    v_ip := nullif(btrim(split_part(
      coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  exception when others then
    v_ip := null;
  end;
  select count(*) filter (where v_ip is not null and a.ip = v_ip), count(*)
    into v_fails_ip, v_fails_slug
    from public.pin_attempts a
   where a.slug = p_slug and a.kind = 'pin' and not a.success
     and a.attempted_at > now() - interval '15 minutes';
  if (v_ip is not null and v_fails_ip >= 10) or v_fails_slug >= 50 then
    raise exception 'Too many wrong PINs. Please wait 15 minutes.' using errcode = 'P0001';
  end if;

  if not exists (select 1 from public.stores s where s.slug = p_slug and s.pin = p_hashed_pin) then
    select x.id, x.name, x.seen_at into w
      from public.dine_staff x
     where x.store_slug = p_slug and x.pin_hash = p_hashed_pin and x.active;
    if found then
      if w.seen_at is null or w.seen_at < now() - interval '1 minute' then
        update public.dine_staff set seen_at = now() where id = w.id;
      end if;
      return jsonb_build_object('role', 'waiter', 'id', w.id, 'name', w.name);
    end if;
    if p_kitchen and exists (select 1 from public.dine_settings d
                              where d.store_slug = p_slug and d.kitchen_pin_hash = p_hashed_pin) then
      return jsonb_build_object('role', 'kitchen', 'name', 'Kitchen');
    end if;
  end if;
  if coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return jsonb_build_object('role', 'owner', 'name', 'Owner');
  end if;
  return null;
end;
$fn$;

-- The one answer to a wrong PIN: 403 and the same words as before
-- (PostgREST: response.status).
create or replace function public.dine_refused()
returns jsonb
language plpgsql
volatile
set search_path = public, pg_temp
as $fn$
begin
  perform set_config('response.status', '403', true);
  return jsonb_build_object('code', '42501', 'message', 'wrong PIN', 'details', null, 'hint', null);
end;
$fn$;

-- Is a waiter there to hear a ring? Their page was open in the last 5 minutes,
-- or their locked phone rings and they signed in during the last 12 hours.
create or replace function public.dine_on_duty(p_slug text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (
    select 1 from public.dine_staff w
     where w.store_slug = p_slug and w.active
       and (w.seen_at > now() - interval '5 minutes'
            or (w.seen_at > now() - interval '12 hours'
                and exists (select 1 from public.push_subscriptions p where p.staff_id = w.id))));
$fn$;

-- One line of the "Changes" list: who changed what, why, and what it was worth.
create or replace function public.dine_note(p_slug text, p_who text, p_what text, p_place text, p_why text, p_money numeric)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $fn$
  insert into public.dine_log (store_slug, who, what, place, why, money)
  values (p_slug, left(coalesce(p_who, ''), 40), left(p_what, 200), left(coalesce(p_place, ''), 40),
          nullif(left(coalesce(p_why, ''), 120), ''), coalesce(p_money, 0));
$fn$;

-- The kitchen's order number (KOT): 1, 2, 3 ... from 1 again each day.
create or replace function public.dine_next_kot(p_slug text)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v integer;
begin
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  update public.dine_settings
     set kot_seq = case when kot_day = public.dine_day() then kot_seq + 1 else 1 end,
         kot_day = public.dine_day()
   where store_slug = p_slug
  returning kot_seq into v;
  return v;
end;
$fn$;

-- Every dish of an order has its own number (lid) and its own state (st): new,
-- cooking, ready or served. The order's own status follows its dishes. This one
-- trigger keeps that true whoever writes the row:
--   * an order that goes to the kitchen gets its KOT number, and each dish its
--     "1 of 3"; the count never changes afterwards, so a slip stays right
--   * a whole order moved at once (an older screen still open) moves its dishes
--   * an order cancelled after the kitchen had it leaves a STOP card per dish
create or replace function public.dine_rounds_lines()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_same boolean := TG_OP = 'UPDATE' and NEW.items = OLD.items;
  v_max  integer;
  v_to   integer;
  v_from integer;
  v_ord  constant text[] := array['new', 'cooking', 'ready', 'served'];
begin
  if jsonb_typeof(NEW.items) is distinct from 'array' then
    return NEW;
  end if;

  if exists (select 1 from jsonb_array_elements(NEW.items) i where not (i.value ? 'lid' and i.value ? 'st' and i.value ? 'q0')) then
    select coalesce(max((i.value ->> 'lid')::integer), 0) into v_max
      from jsonb_array_elements(NEW.items || NEW.gone) i where i.value ? 'lid';
    NEW.items := (
      select jsonb_agg(jsonb_build_object(
               'lid', v_max + z.k, 'q0', z.value -> 'qty',
               'st', case when NEW.status = any (v_ord) then NEW.status else 'new' end) || z.value order by z.n)
        from (select i.value, i.n, row_number() over (partition by i.value ? 'lid' order by i.n) as k
                from jsonb_array_elements(NEW.items) with ordinality i(value, n)) z);
  end if;

  if NEW.status = any (v_ord) and NEW.sent_at is null then
    NEW.sent_at := now();
    NEW.auto_at := null;
    NEW.editing_at := null;
    NEW.kot := public.dine_next_kot(NEW.store_slug);
    NEW.items := (
      select jsonb_agg(i.value || jsonb_build_object('no', i.n, 'of', jsonb_array_length(NEW.items),
                                                     'st', NEW.status, 'at', now()) order by i.n)
        from jsonb_array_elements(NEW.items) with ordinality i(value, n));
  elsif TG_OP = 'UPDATE' and v_same and NEW.status is distinct from OLD.status then
    if NEW.status = any (v_ord) then
      v_to   := array_position(v_ord, NEW.status);
      v_from := coalesce(array_position(v_ord, OLD.status), 1);
      NEW.items := (
        select jsonb_agg(case when z.now_at = z.then_at then z.value
                              else z.value || jsonb_build_object('st', v_ord[z.then_at], 'at', now()) end order by z.n)
          from (select i.value, i.n, array_position(v_ord, i.value ->> 'st') as now_at,
                       case when v_to >= v_from then greatest(array_position(v_ord, i.value ->> 'st'), v_to)
                            else least(array_position(v_ord, i.value ->> 'st'), v_to) end as then_at
                  from jsonb_array_elements(NEW.items) with ordinality i(value, n)) z);
    elsif NEW.status = 'cancelled' and OLD.status in ('new', 'cooking', 'ready') then
      NEW.gone := NEW.gone || coalesce((
        select jsonb_agg((i.value - 'ask') || jsonb_strip_nulls(jsonb_build_object(
                 'stop', true, 'told', true, 'why', coalesce(NEW.why, 'Order cancelled'), 'by', NEW.checked_by, 'at', now())))
          from jsonb_array_elements(NEW.items) i where i.value ->> 'st' in ('new', 'cooking')), '[]'::jsonb);
    end if;
  end if;

  if NEW.status = any (v_ord) then
    NEW.status := (
      select case when count(*) = 0 then 'cancelled'
                  when bool_and(i.value ->> 'st' = 'served') then 'served'
                  when bool_and(i.value ->> 'st' in ('ready', 'served')) then 'ready'
                  when bool_or(i.value ->> 'st' <> 'new') then 'cooking'
                  else 'new' end
        from jsonb_array_elements(NEW.items) i);
  end if;
  if NEW.status in ('cooking', 'ready', 'served') then NEW.started_at := coalesce(NEW.started_at, now()); end if;
  if NEW.status in ('ready', 'served')            then NEW.ready_at   := coalesce(NEW.ready_at, now()); end if;
  if NEW.status = 'served'                        then NEW.served_at  := coalesce(NEW.served_at, now()); end if;

  if jsonb_array_length(NEW.items) > 0 then
    NEW.subtotal := (select sum((i.value ->> 'price')::numeric * (i.value ->> 'qty')::integer) from jsonb_array_elements(NEW.items) i);
  end if;
  if TG_OP = 'UPDATE' then
    NEW.rev := OLD.rev + 1;
  end if;
  return NEW;
end;
$fn$;

-- One order, locked for a change: the bill first, then the order, the same way
-- round as every other writer. Says no in words when it cannot be changed.
create or replace function public.dine_lock_round(p_slug text, p_round_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v jsonb;
begin
  perform 1 from public.dine_sessions s
    where s.id = (select x.session_id from public.dine_rounds x where x.id = p_round_id and x.store_slug = p_slug)
      for update;
  perform 1 from public.dine_rounds x where x.id = p_round_id and x.store_slug = p_slug for update;
  select to_jsonb(x) || jsonb_build_object(
           'session_status', s.status, 'table_id', t.id, 'guest', s.guest_name,
           'place', case t.kind when 'room' then 'Room ' else 'Table ' end || t.label)
    into v
    from public.dine_rounds x
    join public.dine_sessions s on s.id = x.session_id
    join public.dine_tables t on t.id = s.table_id
   where x.id = p_round_id and x.store_slug = p_slug;
  if v is null then
    raise exception 'This order was not found.' using errcode = 'P0002';
  end if;
  if v ->> 'session_status' not in ('open', 'paid') then
    raise exception 'This table is already cleared.' using errcode = 'P0001';
  end if;
  return v;
end;
$fn$;

-- One dish of an order, by its number.
create or replace function public.dine_line(p_items jsonb, p_lid integer)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select i.value from jsonb_array_elements(p_items) i where (i.value ->> 'lid')::integer = p_lid limit 1;
$fn$;

-- The dishes with one of them changed, or taken out (p_line null).
create or replace function public.dine_put_line(p_items jsonb, p_lid integer, p_line jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg(case when (i.value ->> 'lid')::integer = p_lid then p_line else i.value end order by i.n)
                  filter (where (i.value ->> 'lid')::integer <> p_lid or p_line is not null), '[]'::jsonb)
    from jsonb_array_elements(p_items) with ordinality i(value, n);
$fn$;

-- Nothing is left at a table (the only order was cancelled) and nobody still
-- has to be told: the table is free again.
create or replace function public.dine_free_if_empty(p_session_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if exists (select 1 from public.dine_rounds r where r.session_id = p_session_id
                and (r.status <> 'cancelled' or r.gone @> '[{"told": false}]'::jsonb)) then
    return;
  end if;
  update public.dine_sessions set status = 'cancelled', closed_at = now() where id = p_session_id and status = 'open';
  if found then
    update public.dine_tables t set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null
      from public.dine_sessions s where s.id = p_session_id and t.id = s.table_id;
  end if;
end;
$fn$;

-- The floor, for whoever is looking. The owner sees everything; a waiter sees
-- tables, orders and bills, but no phone numbers, sales, table links or settings.
create or replace function public.dine_view(p_slug text, p_who jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v jsonb := public.dine_board_json(p_slug);
begin
  v := v || jsonb_build_object('who', p_who - 'id');
  if p_who ->> 'role' = 'owner' then
    return v;
  end if;
  return (v - 'today' - 'unsettled') || jsonb_build_object(
    'settings', jsonb_build_object(
      'firstOrder', v -> 'settings' -> 'firstOrder', 'callMin', v -> 'settings' -> 'callMin',
      'gstOn', v -> 'settings' -> 'gstOn', 'gstRate', v -> 'settings' -> 'gstRate', 'off', v -> 'settings' -> 'off'),
    'tables', (
      select coalesce(jsonb_agg((t.value - 'code' - 'cardWrittenAt') || jsonb_build_object('session',
               case when jsonb_typeof(t.value -> 'session') = 'object'
                    then (t.value -> 'session') - 'guestPhone' - 'billToken'
                         || jsonb_build_object('rounds', (
                              select coalesce(jsonb_agg(r.value - 'pickedBy' order by r.n), '[]'::jsonb)
                                from jsonb_array_elements(t.value -> 'session' -> 'rounds') with ordinality r(value, n)))
                    end) order by t.n), '[]'::jsonb)
        from jsonb_array_elements(v -> 'tables') with ordinality t(value, n)));
end;
$fn$;

-- The dishes as the guest may see them: no staff names, no kitchen marks.
create or replace function public.dine_guest_lines(p_items jsonb)
returns jsonb
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select coalesce(jsonb_agg((i.value - 'by' - 'at' - 'cut' - 'cutAt' - 'told' - 'stop' - 'ask')
           || case when i.value ? 'by' then '{"added": true}'::jsonb else '{}'::jsonb end
           || case when i.value ? 'ask' then jsonb_build_object('ask', jsonb_build_object('qty', i.value -> 'ask' -> 'qty', 'mine', i.value -> 'ask' ->> 'by' = 'guest'))
                   else '{}'::jsonb end order by i.n), '[]'::jsonb)
    from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) with ordinality i(value, n);
$fn$;

-- Somebody's phone rings for a table. A waiter first, when one is there;
-- otherwise the owner, as before. An alert that cannot be sent never stops an
-- order. p_what: waiter, bill, order, ready, ask, cant, cancelled (to the
-- floor), late, latecall (to the owner: nobody answered).
create or replace function public.dine_ring(p_table_id uuid, p_what text, p_round_id uuid default null, p_lid integer default null)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  t       record;
  r       record;
  l       jsonb;
  v_duty  boolean;
  v_owner boolean;
  v_place text;
  v_kind  text := 'table';
  v_tag   text;
  v_title text;
  v_body  text;
  v_items text;
  v_total numeric;
begin
  select x.id, x.store_slug, x.label, x.kind, x.area, x.waiter_called_at into t from public.dine_tables x where x.id = p_table_id;
  if not found then
    return;
  end if;
  v_place := case t.kind when 'room' then 'Room ' else 'Table ' end || t.label;
  v_duty := public.dine_on_duty(t.store_slug);
  v_owner := not v_duty;

  if p_round_id is not null then
    select x.* into r from public.dine_rounds x where x.id = p_round_id;
    if not found then
      return;
    end if;
    select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n)
           || case when count(*) = 3 and jsonb_array_length(r.items) > 3 then ' +' || (jsonb_array_length(r.items) - 3) || ' more' else '' end
      into v_items
      from (select * from jsonb_array_elements(r.items) with ordinality z(value, n) where z.n <= 3) i;
    v_tag := 'round-' || p_round_id;
    if p_lid is not null then
      l := coalesce(public.dine_line(r.items, p_lid), public.dine_line(r.gone, p_lid));
      v_tag := 'dish-' || p_round_id || '-' || p_lid;
      if l is null then
        return;
      end if;
    end if;
  end if;

  if p_what = 'waiter' then
    v_kind := 'call'; v_tag := 'call-' || t.id;
    v_title := v_place || ' is calling a waiter';
    v_body := coalesce(nullif(t.area, ''), 'Tap to open Tables.');
    if v_owner then
      update public.dine_tables set owner_told_at = now() where id = t.id;
    end if;
  elsif p_what = 'latecall' then
    v_owner := true; v_kind := 'call'; v_tag := 'call-' || t.id;
    v_title := 'Nobody has gone to ' || v_place;
    v_body := 'They called a waiter ' || greatest(floor(extract(epoch from now() - t.waiter_called_at) / 60), 1)::integer || ' minutes ago.';
  elsif p_what = 'bill' then
    select (public.dine_totals(s.id) ->> 'total')::numeric into v_total
      from public.dine_sessions s where s.table_id = t.id and s.status = 'open';
    v_kind := 'call'; v_tag := 'bill-' || t.id;
    v_title := v_place || ' wants the bill';
    v_body := case when coalesce(v_total, 0) > 0 then 'To pay: ' || public.push_inr(v_total) else 'Tap to open Tables.' end;
  elsif p_what = 'order' and r.status = 'held' then
    v_title := case when v_duty then v_place || ': new order to check' else v_place || ' ordered: your OK is needed' end;
    v_body := concat_ws('. ', r.why, v_items);
    if v_owner then
      update public.dine_rounds set owner_told_at = now() where id = p_round_id;
    end if;
  elsif p_what = 'order' then
    v_owner := true;
    v_title := v_place || ' ordered ' || chr(183) || ' ' || public.push_inr(r.subtotal);
    v_body := v_items;
  elsif p_what = 'late' then
    v_owner := true;
    v_title := 'Nobody has checked ' || v_place;
    v_body := 'The order has waited ' || greatest(floor(extract(epoch from now() - r.created_at) / 60), 1)::integer || ' minutes: ' || v_items;
  elsif p_what = 'ready' then
    if not v_duty then
      return;
    end if;
    v_title := v_place || ': ' || (l ->> 'name') || ' is ready';
    v_body := (l ->> 'qty') || ' x ' || (l ->> 'name') || '. Dish ' || (l ->> 'no') || ' of ' || (l ->> 'of') || '.';
  elsif p_what = 'ask' then
    v_owner := v_owner or l ->> 'st' <> 'new';
    v_title := case when l -> 'ask' ->> 'by' = 'guest' then v_place || ' wants' else (l -> 'ask' ->> 'by') || ', ' || v_place || ': please' end
            || case when l -> 'ask' ->> 'qty' = '0' then case when l -> 'ask' ->> 'by' = 'guest' then ' to cancel ' else ' cancel ' end || (l ->> 'name')
                    else ' ' || (l -> 'ask' ->> 'qty') || ' x ' || (l ->> 'name') || ', not ' || (l ->> 'qty') end;
    v_body := case when l ->> 'st' = 'new' then 'The kitchen has not started it.' else 'Cooking has started. You decide.' end;
  elsif p_what = 'cant' then
    v_title := v_place || ': no ' || (l ->> 'name');
    v_body := 'The kitchen can''t make it' || case when l ->> 'why' = 'soldout' then ', it is sold out for today' else '' end || '. Tell the guest.';
  elsif p_what = 'cancelled' then
    if not v_duty then
      return;
    end if;
    v_title := v_place || ' cancelled the order';
    v_body := 'Nothing to do.';
  else
    return;
  end if;

  if v_owner then
    perform public.push_enqueue(t.store_slug, 'owner', null, v_kind, v_title, v_body, '/' || t.store_slug || '/manage?tab=tables', v_tag, '{}'::jsonb);
  else
    perform public.push_enqueue(t.store_slug, 'waiter', null, v_kind, v_title, v_body, '/' || t.store_slug || '/waiter', v_tag, '{}'::jsonb);
  end if;
exception when others then
  raise warning 'dine_ring: %', sqlerrm;
end;
$fn$;

-- What time brings about, looked at whenever anybody at the restaurant or the
-- table looks, and once a minute by dine_tick:
--   * the guest's time to undo is over: the order goes to the kitchen
--   * nobody checked an order, or answered a call, for a few minutes: the
--     owner's phone rings
create or replace function public.dine_flush(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r      record;
  v_min  integer;
  v_what text;
begin
  for r in
    select x.id, x.session_id, s.table_id
      from public.dine_rounds x join public.dine_sessions s on s.id = x.session_id
     where x.store_slug = p_slug and x.status = 'held' and x.auto_at <= now()
       and (x.editing_at is null or x.editing_at < now() - interval '2 minutes')
     order by x.created_at limit 20
  loop
    perform 1 from public.dine_sessions s where s.id = r.session_id and s.status = 'open' for update skip locked;
    if not found then
      continue;
    end if;
    perform 1 from public.dine_rounds x
      where x.id = r.id and x.status = 'held' and x.auto_at <= now()
        and (x.editing_at is null or x.editing_at < now() - interval '2 minutes') for update;
    if not found then
      continue;
    end if;
    begin
      update public.dine_rounds set status = 'new' where id = r.id;
      perform public.dine_bill_resync(r.session_id);
      perform public.dine_ring(r.table_id, 'order', r.id);
    exception when others then
      -- A dish was sold out in that minute: somebody has to look at it.
      v_what := left(sqlerrm, 120);
      update public.dine_rounds set auto_at = null, editing_at = null, why = v_what where id = r.id;
      perform public.dine_ring(r.table_id, 'order', r.id);
    end;
  end loop;

  select d.call_min into v_min from public.dine_settings d where d.store_slug = p_slug;
  v_min := coalesce(v_min, 3);
  for r in
    update public.dine_rounds x set owner_told_at = now()
      from public.dine_sessions s
     where s.id = x.session_id and s.status = 'open'
       and x.store_slug = p_slug and x.status = 'held' and x.auto_at is null and x.owner_told_at is null
       and x.created_at < now() - make_interval(mins => v_min) and x.created_at > now() - interval '2 hours'
    returning x.id, s.table_id
  loop
    perform public.dine_ring(r.table_id, 'late', r.id);
  end loop;
  for r in
    update public.dine_tables t set owner_told_at = now()
     where t.store_slug = p_slug and t.owner_told_at is null
       and t.waiter_called_at < now() - make_interval(mins => v_min) and t.waiter_called_at > now() - interval '15 minutes'
    returning t.id
  loop
    perform public.dine_ring(r.id, 'latecall');
  end loop;
end;
$fn$;

-- Once a minute (pg_cron), for the shops where somebody is waiting now.
create or replace function public.dine_tick()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s record;
  n integer := 0;
begin
  for s in
    select x.store_slug from public.dine_rounds x where x.status = 'held'
    union
    select t.store_slug from public.dine_tables t where t.waiter_called_at is not null and t.owner_told_at is null
  loop
    begin
      perform public.dine_flush(s.store_slug);
      n := n + 1;
    exception when others then
      raise warning 'dine_tick %: %', s.store_slug, sqlerrm;
    end;
  end loop;
  if random() < 0.01 then
    delete from public.dine_log where at < now() - interval '180 days';
  end if;
  return n;
end;
$fn$;

-- The waiter's page (waiter's PIN, or the owner's).
create or replace function public.dine_floor(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  perform public.dine_sync_paid(p_slug);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- A waiter (or the owner) read the order back, put it right and sends it to the
-- kitchen. p_lines: what is different, and only that:
--   {"lid": 2, "qty": 1, "asks": ["jain"]}   another number, or other wishes
--   {"lid": 3, "why": "Sold out"}            take this dish off
--   {"id": "p7", "qty": 1, "asks": []}       a dish added at the table
-- p_rev is the order as the waiter saw it: if the guest changed it meanwhile,
-- nothing is sent.
create or replace function public.dine_check(p_slug text, p_hashed_pin text, p_round_id uuid, p_rev integer, p_lines jsonb, p_note text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who   jsonb := public.dine_who(p_slug, p_hashed_pin);
  v_name  text := v_who ->> 'name';
  r       jsonb;
  l       jsonb;
  c       jsonb;
  v_new   jsonb;
  v_items jsonb := '[]'::jsonb;
  v_gone  jsonb;
  v_add   jsonb;
  v_asks  jsonb;
  v_place text;
  v_qty   integer;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  perform public.dine_sync_paid(p_slug);
  r := public.dine_lock_round(p_slug, p_round_id);
  if r ->> 'status' <> 'held' then
    raise exception 'This order was already sent or cancelled.' using errcode = 'P0001';
  end if;
  if (r ->> 'editing_at')::timestamptz > now() - interval '2 minutes' then
    raise exception 'The guest is changing this order right now. Wait for them to finish.' using errcode = 'P0001';
  end if;
  if p_rev is distinct from (r ->> 'rev')::integer then
    raise exception 'The guest changed this order. Look at it again before you send it.' using errcode = 'P0001';
  end if;
  if p_lines is not null and (jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 80) then
    raise exception 'Too many changes.' using errcode = '22023';
  end if;
  p_lines := coalesce(p_lines, '[]'::jsonb);
  v_place := r ->> 'place';
  v_gone := r -> 'gone';

  for l in select i.value from jsonb_array_elements(r -> 'items') with ordinality i(value, n) order by i.n loop
    select x.value into c from jsonb_array_elements(p_lines) x where x.value ->> 'lid' = l ->> 'lid' limit 1;
    if not found then
      v_items := v_items || jsonb_build_array(l);
      continue;
    end if;
    if c ? 'why' then
      v_gone := v_gone || jsonb_build_array(l || jsonb_build_object(
        'why', left(coalesce(nullif(btrim(c ->> 'why'), ''), 'Taken off'), 60), 'by', v_name, 'told', true, 'at', now()));
      perform public.dine_note(p_slug, v_name, 'Took off ' || (l ->> 'qty') || ' x ' || (l ->> 'name') || ' before the kitchen',
        v_place, c ->> 'why', (l ->> 'price')::numeric * (l ->> 'qty')::integer);
      continue;
    end if;
    v_new := l;
    if c ? 'qty' then
      v_qty := case when (c ->> 'qty') ~ '^[0-9]{1,2}$' then (c ->> 'qty')::integer else 0 end;
      if v_qty < 1 or v_qty > 50 then
        raise exception 'Quantity of % must be 1 to 50.', l ->> 'name' using errcode = '22023';
      end if;
      if v_qty <> (l ->> 'qty')::integer then
        v_new := v_new || jsonb_build_object('qty', v_qty);
        perform public.dine_note(p_slug, v_name, (l ->> 'name') || ': ' || v_qty || ', not ' || (l ->> 'qty'),
          v_place, null, ((l ->> 'qty')::integer - v_qty) * (l ->> 'price')::numeric);
      end if;
    end if;
    if c ? 'asks' then
      v_asks := (select jsonb_agg(z.ask order by z.n)
                   from (select a.ask, min(a.n) as n
                           from jsonb_array_elements_text(case when jsonb_typeof(c -> 'asks') = 'array' then c -> 'asks' else '[]'::jsonb end)
                                with ordinality a(ask, n)
                          where a.ask in ('less_spicy', 'extra_spicy', 'no_onion', 'no_garlic', 'jain') group by a.ask) z);
      if v_asks is distinct from (l -> 'asks') then
        v_new := (v_new - 'asks') || case when v_asks is null then '{}'::jsonb else jsonb_build_object('asks', v_asks) end;
        perform public.dine_note(p_slug, v_name, 'Changed the wishes for ' || (l ->> 'name'), v_place, null, 0);
      end if;
    end if;
    v_items := v_items || jsonb_build_array(v_new);
  end loop;

  select jsonb_agg(x.value order by x.n) into v_add
    from jsonb_array_elements(p_lines) with ordinality x(value, n) where not x.value ? 'lid';
  if v_add is not null then
    v_add := public.dine_price_items(p_slug, v_add) -> 'lines';
    for l in select value from jsonb_array_elements(v_add) loop
      v_items := v_items || jsonb_build_array(l || jsonb_build_object('by', v_name));
      perform public.dine_note(p_slug, v_name, 'Added ' || (l ->> 'qty') || ' x ' || (l ->> 'name'), v_place, null, 0);
    end loop;
  end if;
  if jsonb_array_length(v_items) = 0 then
    raise exception 'No dishes are left. Cancel the whole order instead.' using errcode = 'P0001';
  end if;

  update public.dine_rounds
     set items = v_items, gone = v_gone, status = 'new', checked_by = v_name, why = null,
         note = nullif(left(btrim(coalesce(p_note, '')), 200), '')
   where id = p_round_id;
  perform public.dine_bill_resync((r ->> 'session_id')::uuid);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- The whole order is cancelled. A waiter can until the first dish is started;
-- after that only the owner.
create or replace function public.dine_round_cancel(p_slug text, p_hashed_pin text, p_round_id uuid, p_why text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin);
  r     jsonb;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  r := public.dine_lock_round(p_slug, p_round_id);
  if r ->> 'status' = 'cancelled' then
    return public.dine_view(p_slug, v_who);
  end if;
  if r ->> 'session_status' = 'paid' then
    raise exception 'This table has paid; its bill cannot change.' using errcode = 'P0001';
  end if;
  if v_who ->> 'role' <> 'owner' and r ->> 'status' not in ('held', 'new') then
    raise exception 'Cooking has started. Only the owner can cancel this order.' using errcode = 'P0001';
  end if;
  update public.dine_rounds
     set status = 'cancelled', why = coalesce(nullif(left(btrim(coalesce(p_why, '')), 60), ''), 'Cancelled by the restaurant'),
         checked_by = v_who ->> 'name', auto_at = null, editing_at = null
   where id = p_round_id;
  perform public.dine_note(p_slug, v_who ->> 'name',
    case when r ->> 'status' = 'held' then 'Cancelled the whole order before the kitchen' else 'Cancelled a whole order' end,
    r ->> 'place', p_why, (r ->> 'subtotal')::numeric);
  perform public.dine_bill_resync((r ->> 'session_id')::uuid);
  perform public.dine_free_if_empty((r ->> 'session_id')::uuid);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- One dish moves on: the kitchen starts it and finishes it, the waiter serves
-- it. A tap by mistake goes back the same way.
create or replace function public.dine_line_set(p_slug text, p_hashed_pin text, p_round_id uuid, p_lid integer, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin, true);
  r     jsonb;
  l     jsonb;
  v_was text;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  r := public.dine_lock_round(p_slug, p_round_id);
  l := public.dine_line(r -> 'items', p_lid);
  if l is null or r ->> 'status' in ('held', 'cancelled') then
    raise exception 'This dish is not in the order any more.' using errcode = 'P0002';
  end if;
  v_was := l ->> 'st';
  if v_who ->> 'role' = 'waiter' and not (v_was in ('ready', 'served') and p_status in ('ready', 'served')) then
    raise exception 'Only the kitchen can change this.' using errcode = 'P0001';
  end if;
  if v_was <> p_status then
    l := (l - 'cut') || jsonb_build_object('st', p_status, 'at', now());
    if p_status = 'served' and l ? 'ask' then
      l := (l - 'ask') || jsonb_build_object('reply', 'served');
    end if;
    update public.dine_rounds set items = public.dine_put_line(items, p_lid, l) where id = p_round_id;
    if p_status = 'ready' and v_was in ('new', 'cooking') then
      perform public.dine_ring((r ->> 'table_id')::uuid, 'ready', p_round_id, p_lid);
    elsif p_status = 'cooking' and v_was = 'new' and l ? 'ask' then
      perform public.dine_ring((r ->> 'table_id')::uuid, 'ask', p_round_id, p_lid);
    end if;
  end if;
  return jsonb_build_object('id', p_round_id, 'lid', p_lid, 'status', p_status);
end;
$fn$;

-- One dish is not made after all. p_from:
--   'kitchen'  the kitchen can't make it (this order only)
--   'soldout'  the same, and the dish is off the menu until tomorrow
--   'floor'    a waiter or the owner cancels it. Once cooking has started, a
--              waiter's cancel becomes a question on the owner's phone.
create or replace function public.dine_line_stop(p_slug text, p_hashed_pin text, p_round_id uuid, p_lid integer, p_why text, p_from text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_kit boolean := coalesce(p_from, '') in ('kitchen', 'soldout');
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin, v_kit);
  v_why text := nullif(left(btrim(coalesce(p_why, '')), 60), '');
  r     jsonb;
  l     jsonb;
  v_st  text;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if coalesce(p_from, '') not in ('kitchen', 'soldout', 'floor') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  if v_kit and v_who ->> 'role' = 'waiter' then
    raise exception 'Only the kitchen can change this.' using errcode = 'P0001';
  end if;
  r := public.dine_lock_round(p_slug, p_round_id);
  l := public.dine_line(r -> 'items', p_lid);
  if l is null or r ->> 'status' in ('held', 'cancelled') then
    raise exception 'This dish is not in the order any more.' using errcode = 'P0002';
  end if;
  if r ->> 'session_status' = 'paid' then
    raise exception 'This table has paid; its bill cannot change.' using errcode = 'P0001';
  end if;
  v_st := l ->> 'st';

  if v_kit then
    if v_st not in ('new', 'cooking') then
      raise exception 'This dish is already made.' using errcode = 'P0001';
    end if;
    v_why := case when p_from = 'soldout' then 'soldout' else 'cant' end;
    l := (l - 'ask') || jsonb_build_object('why', v_why, 'by', 'Kitchen', 'told', false, 'at', now());
  elsif v_who ->> 'role' = 'waiter' and v_st <> 'new' then
    if v_st = 'served' then
      raise exception 'It is already served. Only the owner can take it off the bill.' using errcode = 'P0001';
    end if;
    update public.dine_rounds
       set items = public.dine_put_line(items, p_lid, l || jsonb_build_object('ask',
             jsonb_strip_nulls(jsonb_build_object('qty', 0, 'by', v_who ->> 'name', 'why', v_why, 'at', now()))))
     where id = p_round_id;
    perform public.dine_ring((r ->> 'table_id')::uuid, 'ask', p_round_id, p_lid);
    return public.dine_view(p_slug, v_who);
  else
    l := (l - 'ask') || jsonb_build_object('why', coalesce(v_why, 'Cancelled'), 'by', v_who ->> 'name', 'told', true, 'at', now())
         || case when v_st in ('new', 'cooking') then '{"stop": true}'::jsonb else '{}'::jsonb end;
  end if;

  update public.dine_rounds
     set items = public.dine_put_line(items, p_lid, null), gone = gone || jsonb_build_array(l)
   where id = p_round_id;
  if v_st in ('new', 'cooking') then
    perform public.dine_stock_move(p_slug, jsonb_build_array(l), 1);
  end if;
  if p_from = 'soldout' then
    insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
    update public.dine_settings
       set off = (select coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb) from jsonb_each_text(off) o where o.value = public.dine_day()::text)
                 || jsonb_build_object(coalesce(l ->> 'productId', '?'), public.dine_day()::text)
     where store_slug = p_slug;
  end if;
  perform public.dine_note(p_slug, l ->> 'by',
    case when v_kit then 'Can''t make ' else 'Cancelled ' end || (l ->> 'qty') || ' x ' || (l ->> 'name')
      || case v_st when 'cooking' then ' (cooking had started)' when 'ready' then ' (it was ready)' when 'served' then ' (it was served)' else '' end,
    r ->> 'place', case v_why when 'soldout' then 'Sold out for today' when 'cant' then 'Only this order' else v_why end,
    (l ->> 'price')::numeric * (l ->> 'qty')::integer);
  perform public.dine_bill_resync((r ->> 'session_id')::uuid);
  if v_kit then
    perform public.dine_ring((r ->> 'table_id')::uuid, 'cant', p_round_id, p_lid);
    return jsonb_build_object('id', p_round_id, 'lid', p_lid, 'gone', true);
  end if;
  perform public.dine_free_if_empty((r ->> 'session_id')::uuid);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- The restaurant answers "please cancel this" or "please make it one". Not
-- started yet: any waiter. Started: only the owner.
create or replace function public.dine_answer(p_slug text, p_hashed_pin text, p_round_id uuid, p_lid integer, p_yes boolean, p_why text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who  jsonb := public.dine_who(p_slug, p_hashed_pin);
  v_name text := v_who ->> 'name';
  v_why  text := nullif(left(btrim(coalesce(p_why, '')), 60), '');
  r      jsonb;
  l      jsonb;
  v_st   text;
  v_was  integer;
  v_to   integer;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  r := public.dine_lock_round(p_slug, p_round_id);
  l := public.dine_line(r -> 'items', p_lid);
  v_st := l ->> 'st';
  v_was := (l ->> 'qty')::integer;
  v_to := (l -> 'ask' ->> 'qty')::integer;
  if l is null or not l ? 'ask' then
    return public.dine_view(p_slug, v_who);   -- somebody answered it a moment ago
  end if;
  if r ->> 'session_status' = 'paid' then
    raise exception 'This table has paid; its bill cannot change.' using errcode = 'P0001';
  end if;
  if not coalesce(p_yes, false) then
    update public.dine_rounds
       set items = public.dine_put_line(items, p_lid, (l - 'ask')
             || case when l -> 'ask' ->> 'by' = 'guest'
                     then jsonb_build_object('reply', case when v_st = 'new' then 'no' else 'late' end) else '{}'::jsonb end)
     where id = p_round_id;
    return public.dine_view(p_slug, v_who);
  end if;
  if v_st <> 'new' and v_who ->> 'role' <> 'owner' then
    raise exception 'Cooking has started. Only the owner can allow this.' using errcode = 'P0001';
  end if;
  if v_to = 0 then
    update public.dine_rounds
       set items = public.dine_put_line(items, p_lid, null),
           gone  = gone || jsonb_build_array((l - 'ask') || jsonb_build_object(
                     'why', coalesce(v_why, l -> 'ask' ->> 'why', 'Guest asked'), 'by', v_name, 'told', true, 'at', now(),
                     'stop', v_st in ('new', 'cooking'), 'mine', l -> 'ask' ->> 'by' = 'guest'))
     where id = p_round_id;
  else
    update public.dine_rounds
       set items = public.dine_put_line(items, p_lid, (l - 'ask')
             || jsonb_build_object('qty', v_to, 'q0', v_to, 'reply', 'yes')
             || case when v_st in ('new', 'cooking') then jsonb_build_object('cut', coalesce((l ->> 'cut')::integer, v_was), 'cutAt', now()) else '{}'::jsonb end)
     where id = p_round_id;
  end if;
  if v_st in ('new', 'cooking') then
    perform public.dine_stock_move(p_slug, jsonb_build_array(l || jsonb_build_object('qty', v_was - v_to)), 1);
  end if;
  perform public.dine_note(p_slug, v_name,
    case when v_to = 0 then 'Cancelled ' || v_was || ' x ' || (l ->> 'name') else (l ->> 'name') || ': ' || v_to || ', not ' || v_was end
      || case v_st when 'cooking' then ' (cooking had started)' when 'ready' then ' (it was ready)' else '' end,
    r ->> 'place', coalesce(v_why, l -> 'ask' ->> 'why', 'Guest asked'), (v_was - v_to) * (l ->> 'price')::numeric);
  perform public.dine_bill_resync((r ->> 'session_id')::uuid);
  perform public.dine_free_if_empty((r ->> 'session_id')::uuid);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- 'seen': the kitchen read a STOP card. 'told': the waiter told the guest that
-- the kitchen can't make a dish.
create or replace function public.dine_gone_ok(p_slug text, p_hashed_pin text, p_round_id uuid, p_lid integer, p_what text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin, p_what = 'seen');
  v_sid uuid;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if coalesce(p_what, '') not in ('seen', 'told') or (p_what = 'seen' and v_who ->> 'role' = 'waiter') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  update public.dine_rounds x
     set gone = (select coalesce(jsonb_agg(case when (g.value ->> 'lid')::integer <> p_lid then g.value
                                               when p_what = 'seen' then g.value - 'stop'
                                               else g.value || '{"told": true}'::jsonb end order by g.n), '[]'::jsonb)
                   from jsonb_array_elements(x.gone) with ordinality g(value, n))
   where x.id = p_round_id and x.store_slug = p_slug
  returning x.session_id into v_sid;
  if p_what = 'seen' then
    return jsonb_build_object('ok', true);
  end if;
  if v_sid is not null then
    perform public.dine_free_if_empty(v_sid);
  end if;
  return public.dine_view(p_slug, v_who);
end;
$fn$;

-- The guest puts their own order right while nobody has sent it to the kitchen
-- yet. p_action: 'edit' (nobody can send it for 2 minutes), 'keep' (as it was),
-- 'save' (p_items is the whole new order) or 'cancel'.
create or replace function public.dine_guest_round(p_slug text, p_code text, p_round_id uuid, p_action text, p_items jsonb, p_note text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id     uuid := public.dine_table_by_code(p_slug, p_code);
  r        jsonb;
  v_priced jsonb;
  v_undo   integer;
  v_auto   boolean;
  v_plates integer;
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  if coalesce(p_action, '') not in ('edit', 'keep', 'save', 'cancel') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  perform public.dine_sync_paid(p_slug);
  r := public.dine_lock_round(p_slug, p_round_id);
  if (r ->> 'table_id')::uuid <> v_id then
    raise exception 'This order was not found.' using errcode = 'P0002';
  end if;
  if r ->> 'status' <> 'held' then
    if p_action = 'keep' then
      return public.dine_table_json(v_id);
    end if;
    raise exception 'Your order has already gone to the kitchen.' using errcode = 'P0001';
  end if;
  select coalesce((select d.undo_sec from public.dine_settings d where d.store_slug = p_slug), 60) into v_undo;
  v_auto := r ->> 'auto_at' is not null;

  if p_action = 'edit' then
    update public.dine_rounds set editing_at = now() where id = p_round_id;
  elsif p_action = 'keep' then
    update public.dine_rounds
       set editing_at = null, auto_at = case when v_auto then now() + make_interval(secs => v_undo) end
     where id = p_round_id and editing_at is not null;
  elsif p_action = 'cancel' or p_items is null or p_items = '[]'::jsonb then
    update public.dine_rounds set status = 'cancelled', why = 'guest', editing_at = null, auto_at = null where id = p_round_id;
    perform public.dine_note(p_slug, coalesce(nullif(split_part(coalesce(r ->> 'guest', ''), ' ', 1), ''), 'Guest'),
      'Guest cancelled the order before the kitchen', r ->> 'place', null, (r ->> 'subtotal')::numeric);
    if not v_auto then
      perform public.dine_ring(v_id, 'cancelled', p_round_id);
    end if;
    perform public.dine_free_if_empty((r ->> 'session_id')::uuid);
  else
    v_priced := public.dine_price_items(p_slug, p_items);
    select sum((i.value ->> 'qty')::integer) into v_plates from jsonb_array_elements(v_priced -> 'lines') i;
    update public.dine_rounds
       set items = v_priced -> 'lines', gone = '[]'::jsonb, why = null, editing_at = null,
           note = nullif(left(btrim(coalesce(p_note, '')), 200), ''),
           auto_at = case when v_auto and v_plates <= 30 then now() + make_interval(secs => v_undo) end
     where id = p_round_id;
    if not v_auto or v_plates > 30 then
      perform public.dine_ring(v_id, 'order', p_round_id);
    end if;
  end if;
  return public.dine_table_json(v_id);
end;
$fn$;

-- The kitchen has the order and the guest wants a dish cancelled (p_qty 0) or
-- fewer of it. Nothing changes until somebody at the restaurant says yes.
create or replace function public.dine_ask(p_slug text, p_code text, p_round_id uuid, p_lid integer, p_qty integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := public.dine_table_by_code(p_slug, p_code);
  r    jsonb;
  l    jsonb;
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  r := public.dine_lock_round(p_slug, p_round_id);
  l := public.dine_line(r -> 'items', p_lid);
  if (r ->> 'table_id')::uuid <> v_id or l is null then
    raise exception 'This order was not found.' using errcode = 'P0002';
  end if;
  if r ->> 'session_status' <> 'open' or r ->> 'status' in ('held', 'cancelled') or l ->> 'st' not in ('new', 'cooking') then
    raise exception 'It is ready now, so it cannot be changed.' using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty < 0 or p_qty >= (l ->> 'qty')::integer then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  update public.dine_rounds
     set items = public.dine_put_line(items, p_lid, (l - 'reply') || jsonb_build_object('ask', jsonb_build_object('qty', p_qty, 'by', 'guest', 'at', now())))
   where id = p_round_id;
  if not l ? 'ask' then
    perform public.dine_ring(v_id, 'ask', p_round_id, p_lid);
  end if;
  return public.dine_table_json(v_id);
end;
$fn$;

-- One dish of a delivery or takeaway order. The order itself moves along
-- (dine_kitchen_order) when its dishes do.
create or replace function public.dine_kitchen_line(p_slug text, p_hashed_pin text, p_order_id uuid, p_n integer, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_items jsonb;
  v_lines jsonb;
  v_was   text;
  v_all   text;
begin
  if coalesce(public.dine_who(p_slug, p_hashed_pin, true) ->> 'role', 'waiter') = 'waiter' then
    return public.dine_refused();
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  select case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end into v_items
    from public.orders o where o.id = p_order_id and o.store_slug = p_slug for update;
  if v_items is null or p_n is null or p_n < 0 or p_n >= jsonb_array_length(v_items) then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  select m.status, m.lines into v_was, v_lines from public.dine_kitchen_marks m where m.order_id = p_order_id;
  v_lines := (
    select jsonb_object_agg((i.n - 1)::text, case when i.n - 1 = p_n then p_status
             else coalesce(v_lines ->> (i.n - 1)::text, v_was, 'new') end)
      from jsonb_array_elements(v_items) with ordinality i(value, n)
     where coalesce(i.value ->> 'gift', '') <> 'true');
  select case when bool_and(x.value = 'served') then 'served'
              when bool_and(x.value in ('ready', 'served')) then 'ready'
              when bool_or(x.value <> 'new') then 'cooking' else 'new' end
    into v_all from jsonb_each_text(v_lines) x;
  if v_all is distinct from coalesce(v_was, 'new') then
    perform public.dine_kitchen_order(p_slug, p_hashed_pin, p_order_id, v_all);
  end if;
  insert into public.dine_kitchen_marks (order_id, store_slug, status, lines) values (p_order_id, p_slug, v_all, v_lines)
  on conflict (order_id) do update set lines = excluded.lines, updated_at = now();
  return jsonb_build_object('id', p_order_id, 'n', p_n, 'status', p_status, 'kitchen', v_all);
end;
$fn$;

-- For the shop's main page (takeaway and delivery): what is sold out today.
create or replace function public.dine_off(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select public.dine_off_today(p_slug);
$fn$;

-- Back on the menu before tomorrow (p_off false), or off it (true).
create or replace function public.dine_off_set(p_slug text, p_hashed_pin text, p_product_id text, p_off boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin, true);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if v_who ->> 'role' = 'waiter' then
    raise exception 'Only the kitchen or the owner can change this.' using errcode = 'P0001';
  end if;
  if coalesce(p_product_id, '') = '' or length(p_product_id) > 80 then
    raise exception 'unknown dish' using errcode = '22023';
  end if;
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  update public.dine_settings
     set off = case when coalesce(p_off, false) then off || jsonb_build_object(p_product_id, public.dine_day()::text) else off - p_product_id end
   where store_slug = p_slug;
  return public.dine_off_today(p_slug);
end;
$fn$;

-- The owner's waiters. p_action: 'add' (name, PIN), 'set' (name, PIN, on or off;
-- null keeps it) or 'remove'. A PIN is never the owner's, the kitchen's or
-- another waiter's: the PIN is what says who somebody is.
create or replace function public.dine_staff_save(p_slug text, p_hashed_pin text, p_action text, p_id uuid, p_name text, p_pin_hash text, p_active boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_name text := nullif(left(btrim(coalesce(p_name, '')), 20), '');
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if coalesce(p_action, '') not in ('add', 'set', 'remove') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  perform 1 from public.dine_settings where store_slug = p_slug for update;
  if p_action = 'remove' then
    delete from public.dine_staff where id = p_id and store_slug = p_slug;
    return public.dine_settings_json(p_slug, true);
  end if;
  if p_action = 'add' and (v_name is null or p_pin_hash is null) then
    raise exception 'Type the waiter''s name and a 4-digit PIN.' using errcode = '22023';
  end if;
  if p_pin_hash is not null then
    if p_pin_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'Type a 4-digit PIN.' using errcode = '22023';
    end if;
    if exists (select 1 from public.stores s where s.slug = p_slug and s.pin = p_pin_hash)
       or exists (select 1 from public.dine_settings d where d.store_slug = p_slug and d.kitchen_pin_hash = p_pin_hash)
       or exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.pin_hash = p_pin_hash and w.id is distinct from p_id) then
      raise exception 'Somebody already uses that PIN. Choose another one.' using errcode = '22023';
    end if;
  end if;
  if p_action = 'add' then
    if (select count(*) from public.dine_staff w where w.store_slug = p_slug) >= 20 then
      raise exception 'Up to 20 waiters.' using errcode = '22023';
    end if;
    insert into public.dine_staff (store_slug, name, pin_hash) values (p_slug, v_name, p_pin_hash);
  else
    update public.dine_staff
       set name     = coalesce(v_name, name),
           pin_hash = coalesce(p_pin_hash, pin_hash),
           active   = coalesce(p_active, active),
           seen_at  = case when p_pin_hash is not null or p_active is false then null else seen_at end
     where id = p_id and store_slug = p_slug;
    if not found then
      raise exception 'This waiter was not found.' using errcode = 'P0002';
    end if;
    if p_pin_hash is not null or p_active is false then
      delete from public.push_subscriptions where staff_id = p_id;   -- signed out: that phone stops ringing
    end if;
  end if;
  return public.dine_settings_json(p_slug, true);
end;
$fn$;

-- The waiter's own phone rings when it is locked (p_on), or stops (signed out).
create or replace function public.dine_waiter_push(p_slug text, p_hashed_pin text, p_endpoint text, p_p256dh text, p_auth text, p_on boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who jsonb := public.dine_who(p_slug, p_hashed_pin);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if v_who ->> 'role' <> 'waiter' then
    return jsonb_build_object('ok', false, 'reason', 'owner');
  end if;
  if not coalesce(p_on, false) then
    if p_endpoint is not null then
      delete from public.push_subscriptions where store_slug = p_slug and audience = 'waiter' and endpoint = p_endpoint;
    end if;
    update public.dine_staff set seen_at = null where id = (v_who ->> 'id')::uuid;
    return jsonb_build_object('ok', true);
  end if;
  if coalesce(p_endpoint, '') !~ '^https://[^ ]+$' or length(p_endpoint) > 1000
     or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{80,100}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{16,40}$' then
    return jsonb_build_object('ok', false, 'reason', 'bad_subscription');
  end if;
  delete from public.push_subscriptions where store_slug = p_slug and audience = 'waiter' and endpoint = p_endpoint;
  -- At most 3 phones a waiter: the oldest goes.
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where staff_id = (v_who ->> 'id')::uuid order by created_at desc offset 2);
  insert into public.push_subscriptions (endpoint, p256dh, auth, store_slug, audience, staff_id, label)
  values (p_endpoint, p_p256dh, p_auth, p_slug, 'waiter', (v_who ->> 'id')::uuid, left(v_who ->> 'name', 60));
  return jsonb_build_object('ok', true);
end;
$fn$;

-- Who changed what in the last 30 days, newest first.
create or replace function public.dine_log_list(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', z.id, 'at', z.at, 'who', z.who, 'what', z.what, 'place', z.place, 'why', z.why, 'money', z.money)
                     order by z.id desc)
      from (select * from public.dine_log g where g.store_slug = p_slug and g.at > now() - interval '30 days'
             order by g.id desc limit 300) z), '[]'::jsonb);
end;
$fn$;

-- -----------------------------------------------------------------------------
-- 3. The functions that change. Same names, signatures, owners and grants.
-- -----------------------------------------------------------------------------
create or replace function public.dine_price_items(p_slug text, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_products jsonb;
  it         jsonb;
  p          jsonb;
  g          jsonb;
  v_opt      jsonb;
  v_qty      integer;
  v_price    numeric;
  v_want     text;
  v_picks    text[];
  v_asks     jsonb;
  gi         integer;
  v_lines    jsonb := '[]'::jsonb;
  v_sub      numeric := 0;
  v_off      jsonb := public.dine_off_today(p_slug);
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one dish.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 40 then
    raise exception 'Too many dishes in one order. Send it in two parts.' using errcode = '22023';
  end if;
  select s.config -> 'products' into v_products from public.stores s where s.slug = p_slug;
  if v_products is null or jsonb_typeof(v_products) <> 'array' then
    raise exception 'The menu could not be found.' using errcode = 'P0002';
  end if;

  for it in select value from jsonb_array_elements(p_items) loop
    p := null;
    select x.value into p from jsonb_array_elements(v_products) x where x.value ->> 'id' = it ->> 'id' limit 1;
    if p is null then
      raise exception 'A dish is no longer on the menu. Refresh the menu and try again.' using errcode = 'P0001';
    end if;
    v_qty := case when (it ->> 'qty') ~ '^[0-9]{1,3}$' then (it ->> 'qty')::integer else 0 end;
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Quantity of % must be 1 to 50.', p ->> 'name' using errcode = '22023';
    end if;
    if lower(coalesce(p ->> 'inStock', '')) = 'false' or v_off ? (p ->> 'id') then
      raise exception '% is not available right now.', p ->> 'name' using errcode = 'P0001';
    end if;
    if (p ->> 'stock') ~ '^-?[0-9]+(\.[0-9]+)?$' and (p ->> 'stock')::numeric <= 0 then
      raise exception '% is sold out.', p ->> 'name' using errcode = 'P0001';
    end if;

    v_price := case when (p ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then (p ->> 'price')::numeric end;
    v_picks := array[]::text[];
    v_want  := nullif(it ->> 'variant', '');

    if jsonb_typeof(p -> 'variants' -> 'options') = 'array' and jsonb_array_length(p -> 'variants' -> 'options') > 0 then
      v_opt := null;
      if v_want is null then
        v_opt := p -> 'variants' -> 'options' -> 0;
      else
        select o.value into v_opt from jsonb_array_elements(p -> 'variants' -> 'options') o
         where o.value ->> 'name' = v_want limit 1;
      end if;
      if v_opt is null then
        raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
      end if;
      if (v_opt ->> 'price') ~ '^[0-9]+(\.[0-9]+)?$' then
        v_price := (v_opt ->> 'price')::numeric;
      end if;
      if coalesce(v_opt ->> 'name', '') <> '' then
        v_picks := v_picks || (v_opt ->> 'name');
      end if;
    elsif v_want is not null then
      raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
    end if;

    gi := 0;
    if jsonb_typeof(p -> 'variantExtras') = 'array' then
      for g in
        select x.value from jsonb_array_elements(p -> 'variantExtras') with ordinality x(value, n)
         where coalesce(x.value ->> 'label', '') <> ''
           and jsonb_typeof(x.value -> 'options') = 'array'
           and exists (select 1 from jsonb_array_elements(x.value -> 'options') o where coalesce(o.value ->> 'name', '') <> '')
         order by x.n
      loop
        v_want := case when jsonb_typeof(it -> 'extras') = 'array' then nullif(it -> 'extras' ->> gi, '') end;
        v_opt := null;
        if v_want is null then
          select o.value into v_opt from jsonb_array_elements(g -> 'options') with ordinality o(value, n)
           where coalesce(o.value ->> 'name', '') <> '' order by o.n limit 1;
        else
          select o.value into v_opt from jsonb_array_elements(g -> 'options') o
           where o.value ->> 'name' = v_want limit 1;
        end if;
        if v_opt is null then
          raise exception 'That option of % is not available any more.', p ->> 'name' using errcode = 'P0001';
        end if;
        v_picks := v_picks || (v_opt ->> 'name');
        if (v_opt ->> 'addPrice') ~ '^-?[0-9]+(\.[0-9]+)?$' then
          v_price := coalesce(v_price, 0) + (v_opt ->> 'addPrice')::numeric;
        end if;
        gi := gi + 1;
      end loop;
    end if;

    if v_price is null or v_price < 0 or v_price > 1000000 then
      raise exception '% has no price on the menu.', p ->> 'name' using errcode = 'P0001';
    end if;

    -- What the guest tapped for this dish (never free text): only the known
    -- words, in the order tapped, once each. The kitchen reads them in its own
    -- language (src/utils/menuText.js, ASKS).
    v_asks := (
      select jsonb_agg(z.ask order by z.n)
        from (select a.ask, min(a.n) as n
                from jsonb_array_elements_text(case when jsonb_typeof(it -> 'asks') = 'array' then it -> 'asks' else '[]'::jsonb end)
                     with ordinality a(ask, n)
               where a.ask in ('less_spicy', 'extra_spicy', 'no_onion', 'no_garlic', 'jain')
               group by a.ask) z);

    v_lines := v_lines || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'productId', p ->> 'id',
      'name',      left(coalesce(p ->> 'name', ''), 120),
      'price',     v_price,
      'qty',       v_qty,
      'variant',   case when cardinality(v_picks) > 0 then array_to_string(v_picks, ', ') end,
      'foodType',  nullif(p ->> 'foodType', ''),
      'asks',      v_asks
    )));
    v_sub := v_sub + v_price * v_qty;
  end loop;

  return jsonb_build_object('lines', v_lines, 'subtotal', v_sub);
end;
$fn$;

create or replace function public.dine_settings_json(p_slug text, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'firstOrder',      coalesce(d.first_order, 'every'),
           'gstOn',           coalesce(d.gst_on, false),
           'gstRate',         coalesce(d.gst_rate, 5),
           'tipOn',           coalesce(d.tip_on, true),
           'googleReviewUrl', d.google_review_url,
           'instagram',       d.instagram,
           'wifiName',        d.wifi_name,
           'wifiPass',        d.wifi_pass,
           'gstin',           d.gstin,
           'fssai',           d.fssai,
           'undoSec',         coalesce(d.undo_sec, 60),
           'callMin',         coalesce(d.call_min, 3),
           'off',             public.dine_off_today(p_slug))
         || case when p_full then jsonb_build_object(
             'kitchenPinSet', d.kitchen_pin_hash is not null,
             'parts',         coalesce(d.parts, '[]'::jsonb),
             'waiters',       (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'active', w.active, 'seenAt', w.seen_at,
                                        'rings', exists (select 1 from public.push_subscriptions x where x.staff_id = w.id)) order by w.created_at), '[]'::jsonb)
                                 from public.dine_staff w where w.store_slug = p_slug)) else '{}'::jsonb end
    from (select 1) one
    left join public.dine_settings d on d.store_slug = p_slug;
$fn$;

create or replace function public.dine_settings_save(p_slug text, p_hashed_pin text, p_settings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v      jsonb := coalesce(p_settings, '{}'::jsonb);
  d      public.dine_settings;
  v_txt  text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if jsonb_typeof(v) <> 'object' then
    raise exception 'settings must be an object' using errcode = '22023';
  end if;
  insert into public.dine_settings (store_slug) values (p_slug) on conflict (store_slug) do nothing;
  select * into d from public.dine_settings where store_slug = p_slug for update;

  if v ? 'firstOrder' then
    if v ->> 'firstOrder' not in ('every', 'waiter', 'kitchen') then
      raise exception 'firstOrder: every, waiter or kitchen' using errcode = '22023';
    end if;
    d.first_order := v ->> 'firstOrder';
  end if;
  if v ? 'undoSec' then
    if coalesce(v ->> 'undoSec', '') not in ('30', '60', '90') then
      raise exception 'Time to undo: 30, 60 or 90 seconds.' using errcode = '22023';
    end if;
    d.undo_sec := (v ->> 'undoSec')::integer;
  end if;
  if v ? 'callMin' then
    if coalesce(v ->> 'callMin', '') not in ('2', '3', '5') then
      raise exception 'Call me after: 2, 3 or 5 minutes.' using errcode = '22023';
    end if;
    d.call_min := (v ->> 'callMin')::integer;
  end if;
  -- Which part of the kitchen cooks which menu category: [{id, name, cats: [category id]}].
  if v ? 'parts' then
    if jsonb_typeof(v -> 'parts') <> 'array' or jsonb_array_length(v -> 'parts') > 8 then
      raise exception 'Up to 8 parts of the kitchen.' using errcode = '22023';
    end if;
    d.parts := (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', left(x.value ->> 'id', 20), 'name', left(btrim(x.value ->> 'name'), 20),
               'cats', (select coalesce(jsonb_agg(left(c.cat, 80) order by c.n), '[]'::jsonb)
                          from jsonb_array_elements_text(case when jsonb_typeof(x.value -> 'cats') = 'array' then x.value -> 'cats' else '[]'::jsonb end)
                               with ordinality c(cat, n) where c.n <= 100)) order by x.n), '[]'::jsonb)
        from jsonb_array_elements(v -> 'parts') with ordinality x(value, n)
       where coalesce(x.value ->> 'id', '') <> '' and btrim(coalesce(x.value ->> 'name', '')) <> '');
  end if;
  if v ? 'gstOn' then d.gst_on := coalesce((v ->> 'gstOn')::boolean, false); end if;
  if v ? 'tipOn' then d.tip_on := coalesce((v ->> 'tipOn')::boolean, true); end if;
  if v ? 'gstRate' then
    if coalesce(v ->> 'gstRate', '') !~ '^[0-9]{1,2}(\.[0-9]{1,2})?$' or (v ->> 'gstRate')::numeric > 28 then
      raise exception 'GST rate: 0 to 28.' using errcode = '22023';
    end if;
    d.gst_rate := (v ->> 'gstRate')::numeric;
  end if;
  if v ? 'gstin' then
    v_txt := upper(btrim(coalesce(v ->> 'gstin', '')));
    if v_txt <> '' and v_txt !~ '^[0-9]{2}[0-9A-Z]{13}$' then
      raise exception 'GSTIN must be 15 letters and numbers.' using errcode = '22023';
    end if;
    d.gstin := nullif(v_txt, '');
  end if;
  if v ? 'fssai' then
    v_txt := regexp_replace(coalesce(v ->> 'fssai', ''), '[^0-9]', '', 'g');
    if v_txt <> '' and v_txt !~ '^[0-9]{14}$' then
      raise exception 'The FSSAI licence number has 14 digits.' using errcode = '22023';
    end if;
    d.fssai := nullif(v_txt, '');
  end if;
  if v ? 'googleReviewUrl' then
    v_txt := btrim(coalesce(v ->> 'googleReviewUrl', ''));
    if v_txt <> '' and v_txt !~ '^https://' then
      v_txt := 'https://' || regexp_replace(v_txt, '^http://', '');
    end if;
    if v_txt <> '' and (char_length(v_txt) > 300 or v_txt ~ '\s') then
      raise exception 'That Google review link does not look right.' using errcode = '22023';
    end if;
    d.google_review_url := nullif(v_txt, '');
  end if;
  if v ? 'instagram' then
    v_txt := btrim(coalesce(v ->> 'instagram', ''));
    v_txt := regexp_replace(v_txt, '^(https?://)?(www\.)?instagram\.com/', '', 'i');
    v_txt := regexp_replace(regexp_replace(v_txt, '^@', ''), '[/?].*$', '');
    if v_txt <> '' and v_txt !~ '^[A-Za-z0-9._]{1,30}$' then
      raise exception 'Type the Instagram name, like @yourrestaurant.' using errcode = '22023';
    end if;
    d.instagram := nullif(v_txt, '');
  end if;
  if v ? 'wifiName' then d.wifi_name := nullif(left(btrim(coalesce(v ->> 'wifiName', '')), 40), ''); end if;
  if v ? 'wifiPass' then d.wifi_pass := nullif(left(btrim(coalesce(v ->> 'wifiPass', '')), 40), ''); end if;
  if coalesce((v ->> 'kitchenPinClear')::boolean, false) then
    d.kitchen_pin_hash := null;
  elsif v ? 'kitchenPinHash' then
    if coalesce(v ->> 'kitchenPinHash', '') !~ '^[0-9a-f]{64}$' then
      raise exception 'kitchen PIN missing' using errcode = '22023';
    end if;
    if exists (select 1 from public.stores s where s.slug = p_slug and s.pin = v ->> 'kitchenPinHash') then
      raise exception 'Use a different PIN from your own dashboard PIN.' using errcode = '22023';
    end if;
    if exists (select 1 from public.dine_staff w where w.store_slug = p_slug and w.pin_hash = v ->> 'kitchenPinHash') then
      raise exception 'A waiter already uses that PIN. Choose another one.' using errcode = '22023';
    end if;
    d.kitchen_pin_hash := v ->> 'kitchenPinHash';
  end if;

  update public.dine_settings
     set first_order = d.first_order, gst_on = d.gst_on, gst_rate = d.gst_rate, gstin = d.gstin,
         fssai = d.fssai, tip_on = d.tip_on, google_review_url = d.google_review_url,
         instagram = d.instagram, wifi_name = d.wifi_name, wifi_pass = d.wifi_pass,
         kitchen_pin_hash = d.kitchen_pin_hash, undo_sec = d.undo_sec, call_min = d.call_min,
         parts = d.parts, updated_at = now()
   where store_slug = p_slug;
  return public.dine_settings_json(p_slug, true);
end;
$fn$;

create or replace function public.dine_session_json(p_session_id uuid, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'id',          s.id,
           'status',      s.status,
           'guestName',   case when p_full then s.guest_name else split_part(coalesce(s.guest_name, ''), ' ', 1) end,
           'guestPhone',  case when p_full then s.guest_phone
                               when s.guest_phone is null then null
                               else left(s.guest_phone, 2) || 'xxxxx' || right(s.guest_phone, 3) end,
           'openedAt',    s.opened_at,
           'paidAt',      s.paid_at,
           'paidBy',      s.paid_by,
           'billNo',      s.bill_no,
           'billToken',   case when p_full or s.status = 'paid' then s.bill_token end,
           'rounds',      (select coalesce(jsonb_agg(jsonb_build_object(
                              'id', r.id, 'no', r.round_no, 'status', r.status, 'rev', r.rev, 'kot', r.kot,
                              'items', case when p_full then r.items else public.dine_guest_lines(r.items) end,
                              'gone', case when p_full then r.gone else public.dine_guest_lines(r.gone) end,
                              'why', r.why, 'checkedBy', case when p_full then r.checked_by end, 'sentAt', r.sent_at,
                              'editing', r.status = 'held' and coalesce(r.editing_at > now() - interval '2 minutes', false),
                              'autoSec', case when r.status = 'held' and r.auto_at is not null
                                              then greatest(ceil(extract(epoch from r.auto_at - now())), 0)::integer end,
                              'note', r.note, 'subtotal', r.subtotal, 'byStaff', r.by_staff,
                              'picked', r.pick_token is not null,
                              'pickedBy', case when p_full and r.pick_token is not null then nullif(concat_ws(' ' || chr(183) || ' ', r.pick_name, r.pick_phone), '') end,
                              'createdAt', r.created_at) order by r.round_no), '[]'::jsonb)
                             from public.dine_rounds r where r.session_id = s.id))
         || public.dine_totals(s.id)
    from public.dine_sessions s
   where s.id = p_session_id;
$fn$;

create or replace function public.dine_sync_paid(p_slug text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  gone record;
begin
  -- Paid from the phone. A bill that was already put aside as unsettled is done.
  with paid as (
    update public.dine_sessions s
       set status    = case s.status when 'left' then 'closed' else 'paid' end,
           closed_at = case s.status when 'left' then now() else s.closed_at end,
           paid_at   = coalesce(o.paid_at, now()),
           paid_by   = coalesce(s.paid_by, 'online')
      from public.orders o
     where s.store_slug = p_slug
       and s.status in ('open', 'left')
       and s.bill_order_id = o.id
       and o.paid is true
    returning s.table_id, s.status
  )
  update public.dine_tables t
     set bill_asked_at = null
   where t.id in (select table_id from paid where status = 'paid');

  -- Twelve hours later nobody is cooking it any more: the board and the kitchen
  -- must say the same thing. An order nobody OKed is dropped, never billed.
  update public.dine_rounds r
     set status      = case r.status when 'held' then 'cancelled' else 'served' end,
         served_at   = case r.status when 'held' then r.served_at else coalesce(r.served_at, now()) end,
         stock_taken = r.status <> 'held' or r.stock_taken
   where r.store_slug = p_slug
     and r.status in ('held', 'new', 'cooking', 'ready')
     and r.created_at < now() - interval '12 hours';

  -- A paid table nobody cleared is free again after 8 hours. Rooms are not: a
  -- room keeps its bill for days.
  update public.dine_sessions x
     set status = 'closed', closed_at = now()
    from public.dine_tables t
   where t.id = x.table_id and t.kind <> 'room'
     and x.store_slug = p_slug and x.status = 'paid'
     and x.paid_at < now() - interval '8 hours';

  -- A table with an unpaid bill and no order for 8 hours: those guests have
  -- gone. The bill is put aside ('left', "Unsettled bills" in Manage) and the
  -- next guest gets a fresh one, never the old guest's.
  for gone in
    select x.id, x.table_id
      from public.dine_sessions x
      join public.dine_tables t on t.id = x.table_id
     where x.store_slug = p_slug and x.status = 'open' and t.kind <> 'room'
       and x.opened_at < now() - interval '8 hours'
       and not exists (select 1 from public.dine_rounds r
                        where r.session_id = x.id and r.created_at > now() - interval '8 hours')
       for update of x skip locked
  loop
    update public.dine_rounds
       set status      = case status when 'held' then 'cancelled' else 'served' end,
           served_at   = case status when 'held' then served_at else coalesce(served_at, now()) end,
           stock_taken = status <> 'held' or stock_taken
     where session_id = gone.id and status in ('held', 'new', 'cooking', 'ready');
    update public.dine_sessions
       set status    = case when exists (select 1 from public.dine_rounds r where r.session_id = gone.id and r.status = 'served')
                            then 'left' else 'cancelled' end,
           closed_at = now()
     where id = gone.id;
    update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = gone.table_id;
  end loop;

  -- A call nobody answered for 2 hours is not a call any more.
  update public.dine_tables
     set waiter_called_at = null
   where store_slug = p_slug and waiter_called_at < now() - interval '2 hours';

  perform public.dine_flush(p_slug);
end;
$fn$;

create or replace function public.dine_add_round(p_table_id uuid, p_items jsonb, p_note text,
                                                 p_name text, p_phone text, p_by_staff boolean)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  t        record;
  v_priced jsonb;
  v_sid    uuid;
  v_status text;
  v_no     integer;
  v_last   timestamptz;
  v_name   text;
  v_phone  text;
  v_first  text;
  v_plates integer;
  v_round  uuid;
  v_undo   integer;
  v_auto   timestamptz;
begin
  select * into t from public.dine_tables x where x.id = p_table_id for update;

  if not p_by_staff then
    select max(r.created_at) into v_last
      from public.dine_rounds r join public.dine_sessions s on s.id = r.session_id
     where s.table_id = t.id;
    if v_last > now() - interval '8 seconds' then
      raise exception 'Your order was just sent. Wait a few seconds to send more.' using errcode = 'P0001';
    end if;
  end if;

  v_priced := public.dine_price_items(t.store_slug, p_items);
  select coalesce(sum((i.value ->> 'qty')::integer), 0) into v_plates from jsonb_array_elements(v_priced -> 'lines') i;

  select s.id into v_sid from public.dine_sessions s where s.table_id = t.id and s.status = 'paid';
  if v_sid is not null then
    update public.dine_sessions set status = 'closed', closed_at = now() where id = v_sid;
  end if;
  select s.id into v_sid from public.dine_sessions s where s.table_id = t.id and s.status = 'open';

  v_name  := nullif(left(btrim(coalesce(p_name, '')), 40), '');
  v_phone := public.dine_phone(p_phone);
  if v_sid is null then
    if not p_by_staff then
      if v_name is null then
        raise exception 'Please type your name.' using errcode = '22023';
      end if;
      if v_phone is null then
        raise exception 'Please type a 10-digit WhatsApp number.' using errcode = '22023';
      end if;
    end if;
    insert into public.dine_sessions (store_slug, table_id, guest_name, guest_phone, bill_token)
    values (t.store_slug, t.id, v_name, v_phone, replace(gen_random_uuid()::text, '-', ''))
    returning id into v_sid;
  else
    update public.dine_sessions
       set guest_name  = coalesce(guest_name, v_name),
           guest_phone = coalesce(guest_phone, v_phone)
     where id = v_sid;
  end if;

  select coalesce(max(r.round_no), 0) + 1 into v_no from public.dine_rounds r where r.session_id = v_sid;
  if v_no > 30 then
    raise exception 'This table has 30 orders already. Please ask a waiter.' using errcode = 'P0001';
  end if;

  -- A guest's order never goes to the kitchen at once: a wrong tap can still be
  -- undone. It waits for a waiter when the shop asks for that ('every' order, or
  -- the first of a table: 'waiter'), when it is very big (an old link can be
  -- opened from home), or when this number's last bill here was never paid.
  -- Otherwise it goes by itself when the guest's time to undo is over (auto_at).
  select d.first_order, d.undo_sec into v_first, v_undo from public.dine_settings d where d.store_slug = t.store_slug;
  v_status := case when p_by_staff then 'new' else 'held' end;
  v_auto := case
    when p_by_staff or v_plates > 30 or coalesce(v_first, 'every') = 'every' then null
    when exists (select 1 from public.dine_rounds r where r.session_id = v_sid
                                                      and r.status in ('new', 'cooking', 'ready', 'served'))
      then now() + make_interval(secs => coalesce(v_undo, 60))
    when v_first = 'waiter' then null
    when v_phone is not null
         and exists (select 1 from (select x.id, x.status from public.dine_sessions x
                                     where x.store_slug = t.store_slug and x.opened_at > now() - interval '90 days'
                                       and x.guest_phone = v_phone and x.id <> v_sid
                                     order by x.opened_at desc limit 1) z
                      where z.status = 'left'
                         or (z.status = 'cancelled' and exists (select 1 from public.dine_rounds r where r.session_id = z.id and r.sent_at is not null)))
      then null
    else now() + make_interval(secs => coalesce(v_undo, 60)) end;

  insert into public.dine_rounds (store_slug, session_id, round_no, items, note, subtotal, status, by_staff, auto_at)
  values (t.store_slug, v_sid, v_no, v_priced -> 'lines',
          nullif(left(btrim(coalesce(p_note, '')), 200), ''),
          (v_priced ->> 'subtotal')::numeric, v_status, p_by_staff, v_auto)
  returning id into v_round;

  perform public.dine_bill_resync(v_sid);
  if not p_by_staff and v_auto is null then
    perform public.dine_ring(t.id, 'order', v_round);
  end if;
  return v_sid;
end;
$fn$;

create or replace function public.dine_call(p_slug text, p_code text, p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id uuid := public.dine_table_by_code(p_slug, p_code);
begin
  if v_id is null then
    raise exception 'This table link is not valid any more. Please ask a waiter.' using errcode = 'P0002';
  end if;
  if p_kind = 'waiter' then
    update public.dine_tables set waiter_called_at = now(), waiter_coming_at = null, owner_told_at = null
     where id = v_id and (waiter_called_at is null or waiter_called_at < now() - interval '60 seconds');
    if found then
      perform public.dine_ring(v_id, 'waiter');
    end if;
  elsif p_kind = 'bill' then
    update public.dine_tables set bill_asked_at = now()
     where id = v_id and (bill_asked_at is null or bill_asked_at < now() - interval '60 seconds');
    if found then
      perform public.dine_ring(v_id, 'bill');
    end if;
  else
    raise exception 'unknown call' using errcode = '22023';
  end if;
  return public.dine_table_json(v_id);
end;
$fn$;

create or replace function public.dine_table_json(p_table_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
           'table',        jsonb_build_object('label', t.label, 'area', t.area, 'kind', t.kind),
           'settings',     public.dine_settings_json(t.store_slug, false),
           'session',      (select public.dine_session_json(s.id, false)
                              from public.dine_sessions s
                             where s.table_id = t.id
                               and (s.status = 'open' or (s.status = 'paid' and s.paid_at > now() - interval '45 minutes'))
                             order by s.opened_at desc limit 1),
           -- An order called off a moment ago, with nothing else at the table: the
           -- phone that sent it still says so, and why.
           'cancelled',    (select public.dine_session_json(s.id, false)
                              from public.dine_sessions s
                             where s.table_id = t.id and s.status = 'cancelled' and s.closed_at > now() - interval '15 minutes'
                               and not exists (select 1 from public.dine_sessions x where x.table_id = t.id and x.status in ('open', 'paid'))
                             order by s.closed_at desc limit 1),
           'waiterCalled', coalesce(t.waiter_called_at > now() - interval '15 minutes', false),
           'waiterCalledSec', case when t.waiter_called_at > now() - interval '15 minutes'
                                   then greatest(extract(epoch from now() - t.waiter_called_at), 0)::integer end,
           'waiterComing', coalesce(t.waiter_coming_at > now() - interval '5 minutes', false),
           'billAsked',    coalesce(t.bill_asked_at > now() - interval '30 minutes', false),
           'payOnline',    exists (select 1 from public.store_payment_accounts a
                                    where a.store_slug = t.store_slug and a.status = 'connected'))
    from public.dine_tables t
   where t.id = p_table_id;
$fn$;

create or replace function public.dine_staff_order(p_slug text, p_hashed_pin text, p_table_id uuid,
                                                   p_items jsonb, p_note text, p_name text, p_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who   jsonb := public.dine_who(p_slug, p_hashed_pin);
  v_sid   uuid;
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug and t.active) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  v_sid := public.dine_add_round(p_table_id, p_items, p_note, p_name, p_phone, true);
  update public.dine_rounds set checked_by = v_who ->> 'name'
   where id = (select r.id from public.dine_rounds r where r.session_id = v_sid order by r.round_no desc limit 1);
  return public.dine_view(p_slug, v_who);
end;
$fn$;

create or replace function public.dine_paid(p_slug text, p_hashed_pin text, p_session_id uuid, p_method text, p_tip numeric)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s       record;
  v_order uuid;
  v_who   jsonb := public.dine_who(p_slug, p_hashed_pin);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if coalesce(p_method, '') not in ('cash', 'upi', 'card') then
    raise exception 'Paid by: cash, UPI or card.' using errcode = '22023';
  end if;
  if p_tip is not null and (p_tip < 0 or p_tip > 100000) then
    raise exception 'Tip: 0 to 1,00,000.' using errcode = '22023';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.id = p_session_id and x.store_slug = p_slug for update;
  if not found then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  if s.status = 'paid' then
    return public.dine_view(p_slug, v_who);
  end if;
  if s.status not in ('open', 'left') then
    raise exception 'This table is already cleared.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.dine_rounds r where r.session_id = s.id and r.status = 'held') then
    raise exception 'An order at this table is waiting for your OK. Accept or cancel it first.' using errcode = 'P0001';
  end if;
  if p_tip is not null then
    update public.dine_sessions set tip = round(p_tip, 2) where id = s.id;
  end if;
  v_order := public.dine_bill_order(s.id, p_method);
  -- paid_via 'seller': the shop recorded the payment (orders_paid_via_known
  -- allows razorpay, payment_link, seller, cod_delivery). How it was paid
  -- (cash / upi / card) is the row's payment_method and the bill's paid_by.
  update public.orders
     set paid = true, paid_at = coalesce(paid_at, now()), paid_via = 'seller'
   where id = v_order and paid is not true;
  perform public.dine_note(p_slug, v_who ->> 'name', 'Marked paid by ' || case p_method when 'upi' then 'UPI' else p_method end,
    (select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label from public.dine_tables t where t.id = s.table_id),
    null, (select o.total from public.orders o where o.id = v_order));
  if s.status = 'left' then
    -- An unsettled bill: those guests are gone and others may sit there now.
    update public.dine_sessions set status = 'closed', closed_at = now(), paid_at = now(), paid_by = p_method where id = s.id;
  else
    update public.dine_sessions set status = 'paid', paid_at = now(), paid_by = p_method where id = s.id;
    update public.dine_tables set bill_asked_at = null, waiter_called_at = null, waiter_coming_at = null where id = s.table_id;
  end if;
  return public.dine_view(p_slug, v_who);
end;
$fn$;

create or replace function public.dine_clear(p_slug text, p_hashed_pin text, p_table_id uuid, p_cancel boolean)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s record;
  v_who   jsonb := public.dine_who(p_slug, p_hashed_pin);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.table_id = p_table_id and x.status in ('open', 'paid') for update;
  if found then
    if s.status = 'paid' then
      update public.dine_sessions set status = 'closed', closed_at = now() where id = s.id;
    elsif coalesce(p_cancel, false) and v_who ->> 'role' = 'owner' then
      perform public.dine_note(p_slug, 'Owner', 'Cleared an unpaid table',
        (select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label from public.dine_tables t where t.id = p_table_id),
        null, (public.dine_totals(s.id) ->> 'total')::numeric);
      update public.dine_rounds set status = 'cancelled', why = 'Table cleared', checked_by = 'Owner'
       where session_id = s.id and status in ('held', 'new', 'cooking', 'ready', 'served');
      update public.dine_sessions set status = 'cancelled', closed_at = now() where id = s.id;
      if s.bill_order_id is not null then
        update public.orders set status = 'cancelled' where id = s.bill_order_id and paid is not true;
      end if;
    else
      raise exception 'This table has not paid yet.' using errcode = 'P0001';
    end if;
  end if;
  update public.dine_tables set waiter_called_at = null, waiter_coming_at = null, bill_asked_at = null where id = p_table_id;
  return public.dine_view(p_slug, v_who);
end;
$fn$;

create or replace function public.dine_alert_done(p_slug text, p_hashed_pin text, p_table_id uuid, p_kind text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_who   jsonb := public.dine_who(p_slug, p_hashed_pin);
begin
  if v_who is null then
    return public.dine_refused();
  end if;
  update public.dine_tables
     set waiter_coming_at = case when p_kind = 'waiter' then now() when p_kind = 'all' then null else waiter_coming_at end,
         waiter_called_at = case when p_kind in ('waiter', 'all') then null else waiter_called_at end,
         bill_asked_at    = case when p_kind in ('bill', 'all') then null else bill_asked_at end
   where id = p_table_id and store_slug = p_slug;
  return public.dine_view(p_slug, v_who);
end;
$fn$;

create or replace function public.dine_bill_fix(p_slug text, p_hashed_pin text, p_session_id uuid, p_action text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  s record;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if coalesce(p_action, '') not in ('cash', 'upi', 'card', 'unpaid', 'cancel') then
    raise exception 'unknown change' using errcode = '22023';
  end if;
  perform public.dine_sync_paid(p_slug);
  select * into s from public.dine_sessions x where x.id = p_session_id and x.store_slug = p_slug for update;
  if not found then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;

  if p_action = 'cancel' then
    if s.status <> 'left' then
      raise exception 'Only an unsettled bill can be cancelled here.' using errcode = 'P0001';
    end if;
    -- The food was eaten: the stock stays as it is.
    perform public.dine_note(p_slug, 'Owner', 'Cancelled an unpaid bill ' || coalesce(s.bill_no, ''),
      (select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label from public.dine_tables t where t.id = s.table_id),
      null, (public.dine_totals(s.id) ->> 'total')::numeric);
    update public.dine_sessions set status = 'cancelled', closed_at = now() where id = s.id;
    update public.orders set status = 'cancelled' where id = s.bill_order_id and paid is not true;
    return public.dine_board_json(p_slug);
  end if;

  if s.status <> 'paid' or coalesce(s.paid_by, '') not in ('cash', 'upi', 'card')
     or not exists (select 1 from public.orders o where o.id = s.bill_order_id and o.paid is true and o.paid_via = 'seller') then
    raise exception 'Only a bill marked paid at the counter can be changed.' using errcode = 'P0001';
  end if;
  perform public.dine_note(p_slug, 'Owner',
    case when p_action = 'unpaid' then 'Changed "paid by ' || s.paid_by || '" back to not paid'
         else 'Changed "paid by ' || s.paid_by || '" to ' || p_action end,
    (select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label from public.dine_tables t where t.id = s.table_id), null, 0);
  if p_action = 'unpaid' then
    update public.orders set paid = false, paid_at = null, paid_via = null where id = s.bill_order_id;
    update public.dine_sessions set status = 'open', paid_at = null, paid_by = null where id = s.id;
  else
    update public.orders set payment_method = p_action where id = s.bill_order_id;
    update public.dine_sessions set paid_by = p_action where id = s.id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

create or replace function public.dine_kitchen(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if coalesce(public.dine_who(p_slug, p_hashed_pin, true) ->> 'role', 'waiter') = 'waiter' then
    return public.dine_refused();
  end if;
  perform public.dine_sync_paid(p_slug);
  return jsonb_build_object(
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'no', r.round_no, 'status', r.status, 'note', r.note, 'kot', r.kot,
               'items', case when r.status in ('new', 'cooking', 'ready') and s.status in ('open', 'paid') then r.items else '[]'::jsonb end,
               -- Dishes to stop: the card stays until somebody in the kitchen says so.
               'stops', (select coalesce(jsonb_agg(g.value), '[]'::jsonb) from jsonb_array_elements(r.gone) g where g.value ->> 'stop' = 'true'),
               'checkedBy', r.checked_by, 'sentAt', r.sent_at, 'createdAt', r.created_at, 'startedAt', r.started_at, 'readyAt', r.ready_at,
               'byStaff', r.by_staff, 'table', t.label, 'area', t.area, 'kind', t.kind)
             order by r.created_at)
        from public.dine_rounds r
        join public.dine_sessions s on s.id = r.session_id
        join public.dine_tables t on t.id = s.table_id
       where r.store_slug = p_slug
         and ((r.status in ('new', 'cooking', 'ready') and s.status in ('open', 'paid')) or r.gone @> '[{"stop": true}]'::jsonb)
         and r.created_at > now() - interval '16 hours'), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'createdAt', o.created_at, 'name', o.customer_name, 'items', o.items,
               'notes', o.notes, 'destination', o.destination, 'paymentMethod', o.payment_method,
               'kitchen', coalesce(m.status, 'new'), 'lines', coalesce(m.lines, '{}'::jsonb))
             order by o.created_at)
        from public.orders o
        left join public.dine_kitchen_marks m on m.order_id = o.id
       where o.store_slug = p_slug
         and o.created_at > now() - interval '16 hours'
         and o.status in ('new', 'confirmed')
         -- Not a sale yet: left the online payment screen, or an advance not paid
         -- (the same rule as the new-order alert).
         and (coalesce(o.payment_method, '') <> 'online' or o.paid is true or o.payment_ref is not null)
         and not (coalesce(o.advance_due, 0) > 0 and coalesce(o.advance_paid, 0) <= 0 and o.paid is not true)
         and coalesce(m.status, 'new') <> 'served'
         and not exists (select 1 from public.dine_sessions s where s.bill_order_id = o.id)), '[]'::jsonb),
    -- Ordered, and still with the waiter: the kitchen knows what is coming.
    'waiting', coalesce((
      select jsonb_agg(jsonb_build_object('table', t.label, 'kind', t.kind) order by r.created_at)
        from public.dine_rounds r
        join public.dine_sessions s on s.id = r.session_id and s.status = 'open'
        join public.dine_tables t on t.id = s.table_id
       where r.store_slug = p_slug and r.status = 'held' and r.auto_at is null), '[]'::jsonb),
    'parts', coalesce((select d.parts from public.dine_settings d where d.store_slug = p_slug), '[]'::jsonb),
    'off', public.dine_off_today(p_slug),
    'now', now());
end;
$fn$;

create or replace function public.dine_kitchen_order(p_slug text, p_hashed_pin text, p_order_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  o        record;
  v_was    text;
  v_pickup boolean;
begin
  if coalesce(public.dine_who(p_slug, p_hashed_pin, true) ->> 'role', 'waiter') = 'waiter' then
    return public.dine_refused();
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  select x.id, x.status, x.awb, x.destination, x.confirm_token into o
    from public.orders x where x.id = p_order_id and x.store_slug = p_slug;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  v_pickup := coalesce(o.destination, '') ~* '(takeaway|pickup)';
  select m.status into v_was from public.dine_kitchen_marks m where m.order_id = p_order_id;
  insert into public.dine_kitchen_marks (order_id, store_slug, status) values (p_order_id, p_slug, p_status)
  on conflict (order_id) do update set status = excluded.status, lines = '{}'::jsonb, updated_at = now();
  -- Orders and the customer's page follow the kitchen. The cook never marks
  -- money: a takeaway waits at the counter as confirmed ("Mark picked up"), and
  -- a delivery is out for delivery until somebody says it arrived.
  if p_status in ('cooking', 'ready') or (p_status = 'served' and v_pickup) then
    update public.orders set status = 'confirmed' where id = p_order_id and status = 'new';
  elsif p_status = 'served' and o.awb is null then
    update public.orders set status = 'dispatched' where id = p_order_id and status in ('new', 'confirmed');
  end if;
  if p_status = 'ready' and v_pickup and v_was is distinct from 'ready' and o.confirm_token is not null then
    begin
      perform public.push_enqueue(p_slug, 'customer', p_order_id, 'c_ready', 'Your order is ready',
        'Collect it at the counter.', '/order/' || o.confirm_token::text, 'c-' || p_order_id,
        jsonb_build_object('icon', '/api/app-icon?slug=' || p_slug || '&size=192'));
    exception when others then
      raise warning 'dine_kitchen_order push: %', sqlerrm;
    end;
  end if;
  return jsonb_build_object('id', p_order_id, 'kitchen', p_status);
end;
$fn$;

create or replace function public.dine_alerts(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_duty boolean;
  v_due  timestamptz;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  perform public.dine_sync_paid(p_slug);
  -- With a waiter there, the waiter's phone rings first. The owner hears about
  -- it when nobody has answered for a few minutes.
  v_duty := public.dine_on_duty(p_slug);
  v_due := now() - make_interval(mins => coalesce((select d.call_min from public.dine_settings d where d.store_slug = p_slug), 3));
  return jsonb_build_object(
    'waiting', coalesce((
      select jsonb_agg(to_jsonb(w) order by w.sec)
        from (
          select 'waiter-' || t.id || '-' || extract(epoch from t.waiter_called_at)::bigint as key, 'waiter' as kind,
                 t.label, t.kind as place, null::numeric as total, null::text as items,
                 greatest(extract(epoch from now() - t.waiter_called_at), 0)::integer as sec
            from public.dine_tables t
           where t.store_slug = p_slug and t.active and t.waiter_called_at is not null and (not v_duty or t.waiter_called_at < v_due)
          union all
          select 'bill-' || t.id || '-' || extract(epoch from t.bill_asked_at)::bigint, 'bill',
                 t.label, t.kind, (public.dine_totals(s.id) ->> 'total')::numeric, null,
                 greatest(extract(epoch from now() - t.bill_asked_at), 0)::integer
            from public.dine_tables t
            join public.dine_sessions s on s.table_id = t.id and s.status = 'open'
           where t.store_slug = p_slug and t.active and t.bill_asked_at is not null and (not v_duty or t.bill_asked_at < v_due)
          union all
          select 'held-' || r.id, 'held', t.label, t.kind, r.subtotal,
                 (select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n)
                    from jsonb_array_elements(r.items) with ordinality i(value, n) where i.n <= 3),
                 greatest(extract(epoch from now() - r.created_at), 0)::integer
            from public.dine_rounds r
            join public.dine_sessions s on s.id = r.session_id and s.status = 'open'
            join public.dine_tables t on t.id = s.table_id
           where r.store_slug = p_slug and r.status = 'held' and r.auto_at is null and (not v_duty or r.created_at < v_due)
          union all
          -- A guest or a waiter asks to change a dish. Cooking has started: only the owner decides.
          select 'ask-' || r.id || '-' || (i.value ->> 'lid'), 'ask', t.label, t.kind, null,
                 case when (i.value -> 'ask' ->> 'qty') = '0' then 'Cancel ' || (i.value ->> 'qty') || ' x ' || (i.value ->> 'name')
                      else 'Make ' || (i.value ->> 'name') || ' ' || (i.value -> 'ask' ->> 'qty') || ', not ' || (i.value ->> 'qty') end,
                 greatest(extract(epoch from now() - (i.value -> 'ask' ->> 'at')::timestamptz), 0)::integer
            from public.dine_rounds r
            join public.dine_sessions s on s.id = r.session_id and s.status = 'open'
            join public.dine_tables t on t.id = s.table_id
            cross join lateral jsonb_array_elements(r.items) i
           where r.store_slug = p_slug and r.status in ('new', 'cooking', 'ready') and i.value ? 'ask'
             and (i.value ->> 'st' <> 'new' or not v_duty or (i.value -> 'ask' ->> 'at')::timestamptz < v_due)
          union all
          -- The kitchen can't make a dish and nobody has told the guest.
          select 'cant-' || r.id || '-' || (g.value ->> 'lid'), 'cant', t.label, t.kind, null,
                 (g.value ->> 'qty') || ' x ' || (g.value ->> 'name'),
                 greatest(extract(epoch from now() - (g.value ->> 'at')::timestamptz), 0)::integer
            from public.dine_rounds r
            join public.dine_sessions s on s.id = r.session_id and s.status = 'open'
            join public.dine_tables t on t.id = s.table_id
            cross join lateral jsonb_array_elements(r.gone) g
           where r.store_slug = p_slug and r.gone @> '[{"told": false}]'::jsonb and g.value ->> 'told' = 'false'
             and (not v_duty or (g.value ->> 'at')::timestamptz < v_due)) w), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', 'round-' || r.id, 'label', t.label, 'place', t.kind, 'total', r.subtotal,
               'items', (select string_agg((i.value ->> 'qty') || ' x ' || (i.value ->> 'name'), ', ' order by i.n)
                           from jsonb_array_elements(r.items) with ordinality i(value, n) where i.n <= 3),
               'sec', greatest(extract(epoch from now() - r.created_at), 0)::integer) order by r.created_at desc)
        from public.dine_rounds r
        join public.dine_sessions s on s.id = r.session_id and s.status in ('open', 'paid')
        join public.dine_tables t on t.id = s.table_id
       where r.store_slug = p_slug and r.status in ('new', 'cooking', 'ready') and not r.by_staff and r.checked_by is null
         and r.created_at > now() - interval '15 minutes'), '[]'::jsonb),
    'kitchen', coalesce((
      select jsonb_object_agg(m.order_id, m.status)
        from public.dine_kitchen_marks m
       where m.store_slug = p_slug and m.updated_at > now() - interval '2 days'), '{}'::jsonb),
    'unsettled', (select count(*) from public.dine_sessions s where s.store_slug = p_slug and s.status = 'left'));
end;
$fn$;

create or replace function public.dine_rounds_stock()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if NEW.status in ('new', 'cooking', 'ready', 'served') and not NEW.stock_taken then
    perform public.dine_stock_move(NEW.store_slug, NEW.items, -1);
    NEW.stock_taken := true;
  elsif TG_OP = 'UPDATE' and NEW.status = 'cancelled' and NEW.stock_taken then
    -- Only what was not made yet goes back.
    perform public.dine_stock_move(NEW.store_slug, coalesce((
      select jsonb_agg(i.value) from jsonb_array_elements(NEW.items) i where i.value ->> 'st' in ('new', 'cooking')), '[]'::jsonb), 1);
    NEW.stock_taken := false;
  end if;
  return NEW;
end;
$fn$;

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
  elsif p_audience = 'waiter' then
    if not exists (select 1 from public.push_subscriptions where store_slug = p_slug and audience = 'waiter') then return null; end if;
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
                 or (c.audience = 'waiter' and s.store_slug = c.store_slug and s.audience = 'waiter')
                 or (c.audience = 'customer' and s.order_id = c.order_id and s.audience = 'customer')), '[]'::jsonb))
           order by c.id), '[]'::jsonb)
    into v
    from claimed c;
  return v;
end;
$fn$;

create or replace function public.dine_board(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  perform public.dine_sync_paid(p_slug);
  return public.dine_board_json(p_slug);
end;
$fn$;

create or replace function public.dine_tables_save(p_slug text, p_hashed_pin text, p_tables jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  x       jsonb;
  v_keep  uuid[] := array[]::uuid[];
  v_id    uuid;
  v_label text;
  v_area  text;
  v_kind  text;
  v_seats integer;
  v_sort  integer := 0;
  v_busy  text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if p_tables is null or jsonb_typeof(p_tables) <> 'array' or jsonb_array_length(p_tables) > 200 then
    raise exception 'Up to 200 tables.' using errcode = '22023';
  end if;

  for x in select value from jsonb_array_elements(p_tables) loop
    if (x ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_keep := v_keep || (x ->> 'id')::uuid;
    end if;
  end loop;

  select string_agg(t.label, ', ' order by t.sort) into v_busy
    from public.dine_tables t
   where t.store_slug = p_slug and t.active and not (t.id = any(v_keep))
     and exists (select 1 from public.dine_sessions s where s.table_id = t.id and s.status in ('open', 'paid'));
  if v_busy is not null then
    raise exception 'Table % still has guests. Clear it first.', v_busy using errcode = 'P0001';
  end if;
  update public.dine_tables set active = false
   where store_slug = p_slug and active and not (id = any(v_keep));

  begin
    for x in select value from jsonb_array_elements(p_tables) loop
      v_label := btrim(coalesce(x ->> 'label', ''));
      if char_length(v_label) < 1 or char_length(v_label) > 12 then
        raise exception 'A table or room name must be 1 to 12 characters.' using errcode = '22023';
      end if;
      v_kind  := case when x ->> 'kind' = 'room' then 'room' else 'table' end;
      v_area  := left(btrim(coalesce(x ->> 'area', '')), 30);
      v_seats := case when (x ->> 'seats') ~ '^[0-9]{1,2}$' and (x ->> 'seats')::integer between 1 and 50
                      then (x ->> 'seats')::integer end;
      v_id := case when (x ->> 'id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   then (x ->> 'id')::uuid end;
      if v_id is not null and exists (select 1 from public.dine_tables t where t.id = v_id and t.store_slug = p_slug) then
        update public.dine_tables
           set label = v_label, area = v_area, kind = v_kind, seats = v_seats, sort = v_sort, active = true
         where id = v_id;
      else
        insert into public.dine_tables (store_slug, label, area, kind, seats, sort, code)
        values (p_slug, v_label, v_area, v_kind, v_seats, v_sort, public.dine_new_code());
      end if;
      v_sort := v_sort + 1;
    end loop;
  exception when unique_violation then
    raise exception 'Two tables or rooms have the same name. Give each its own name.' using errcode = '23505';
  end;

  return public.dine_board_json(p_slug);
end;
$fn$;

create or replace function public.dine_table_card(p_slug text, p_hashed_pin text, p_table_id uuid, p_action text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_code    text;
  v_written timestamptz;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if p_action = 'written' then
    update public.dine_tables set card_written_at = now()
     where id = p_table_id and store_slug = p_slug and active
    returning code, card_written_at into v_code, v_written;
  elsif p_action = 'new_code' then
    update public.dine_tables set code = public.dine_new_code(), card_written_at = null
     where id = p_table_id and store_slug = p_slug and active
    returning code, card_written_at into v_code, v_written;
  else
    raise exception 'unknown action' using errcode = '22023';
  end if;
  if v_code is null then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', p_table_id, 'code', v_code, 'cardWrittenAt', v_written);
end;
$fn$;

create or replace function public.dine_print(p_slug text, p_hashed_pin text, p_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_token text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  select s.bill_token into v_token from public.dine_sessions s where s.id = p_session_id and s.store_slug = p_slug;
  if v_token is null then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  perform public.dine_bill_no(p_session_id);
  return jsonb_build_object('token', v_token);
end;
$fn$;

create or replace function public.dine_move(p_slug text, p_hashed_pin text, p_session_id uuid, p_table_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_from uuid;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  select s.table_id into v_from from public.dine_sessions s
   where s.id = p_session_id and s.store_slug = p_slug and s.status in ('open', 'paid') for update;
  if v_from is null then
    raise exception 'table bill not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.dine_tables t where t.id = p_table_id and t.store_slug = p_slug and t.active) then
    raise exception 'table not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.dine_sessions s where s.table_id = p_table_id and s.status in ('open', 'paid')) then
    raise exception 'That table has guests.' using errcode = 'P0001';
  end if;
  update public.dine_sessions set table_id = p_table_id where id = p_session_id;
  update public.dine_tables t
     set waiter_called_at = f.waiter_called_at, bill_asked_at = f.bill_asked_at
    from public.dine_tables f
   where t.id = p_table_id and f.id = v_from;
  update public.dine_tables set waiter_called_at = null, bill_asked_at = null where id = v_from;
  if exists (select 1 from public.dine_sessions s where s.id = p_session_id and s.bill_order_id is not null) then
    update public.orders o
       set destination = case t.kind when 'room' then 'Room ' || t.label || ' ' || chr(183) || ' Room service'
                                     else 'Table ' || t.label || ' ' || chr(183) || ' Dine-in' end
      from public.dine_sessions s, public.dine_tables t
     where s.id = p_session_id and o.id = s.bill_order_id and t.id = p_table_id;
  end if;
  return public.dine_board_json(p_slug);
end;
$fn$;

create or replace function public.dine_round_set(p_slug text, p_hashed_pin text, p_round_id uuid, p_status text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r        record;
  v_status text;
begin
  if coalesce(public.dine_who(p_slug, p_hashed_pin, true) ->> 'role', 'waiter') = 'waiter' then
    return public.dine_refused();
  end if;
  if coalesce(p_status, '') not in ('new', 'cooking', 'ready', 'served', 'cancelled') then
    raise exception 'unknown status' using errcode = '22023';
  end if;
  -- The bill first, then the order: the same way round as every other writer.
  perform 1 from public.dine_sessions s
    where s.id = (select x.session_id from public.dine_rounds x where x.id = p_round_id and x.store_slug = p_slug)
      for update;
  select x.*, s.status as session_status into r
    from public.dine_rounds x join public.dine_sessions s on s.id = x.session_id
   where x.id = p_round_id and x.store_slug = p_slug
   for update of x;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if r.session_status not in ('open', 'paid') then
    raise exception 'This table is already cleared.' using errcode = 'P0001';
  end if;
  if r.session_status = 'paid' and (p_status = 'cancelled' or r.status in ('cancelled', 'held')) then
    raise exception 'This table has paid; its bill cannot change.' using errcode = 'P0001';
  end if;
  update public.dine_rounds
     set status     = p_status,
         started_at = case when p_status in ('cooking', 'ready', 'served') then coalesce(started_at, now()) else started_at end,
         ready_at   = case when p_status in ('ready', 'served') then coalesce(ready_at, now()) else ready_at end,
         served_at  = case when p_status = 'served' then coalesce(served_at, now()) else served_at end
   where id = p_round_id;
  if p_status = 'cancelled' or r.status in ('cancelled', 'held') then
    perform public.dine_bill_resync(r.session_id);
  end if;
  -- A table / room picked on the shop page whose order the staff turned down:
  -- with nothing else ordered, the place is free again.
  if p_status = 'cancelled' and r.pick_token is not null
     and not exists (select 1 from public.dine_rounds x where x.session_id = r.session_id and x.status <> 'cancelled') then
    update public.dine_sessions set status = 'cancelled', closed_at = now() where id = r.session_id and status = 'open';
  end if;
  select status into v_status from public.dine_rounds where id = p_round_id;
  return jsonb_build_object('id', p_round_id, 'status', v_status);
end;
$fn$;

drop function if exists public.dine_push(uuid, text, uuid);

-- -----------------------------------------------------------------------------
-- 4. Triggers
-- -----------------------------------------------------------------------------
-- The names matter: dine_rounds_lines runs before dine_rounds_stock.
drop trigger if exists dine_rounds_lines on public.dine_rounds;
create trigger dine_rounds_lines
  before insert or update of status, items on public.dine_rounds
  for each row execute function public.dine_rounds_lines();
drop trigger if exists dine_rounds_stock on public.dine_rounds;
create trigger dine_rounds_stock
  before insert or update of status, items on public.dine_rounds
  for each row execute function public.dine_rounds_stock();

-- -----------------------------------------------------------------------------
-- 5. Who may call the new ones
-- -----------------------------------------------------------------------------
revoke all on function public.dine_day() from public, anon, authenticated;
revoke all on function public.dine_off_today(text) from public, anon, authenticated;
revoke all on function public.dine_who(text,text,boolean) from public, anon, authenticated;
revoke all on function public.dine_refused() from public, anon, authenticated;
revoke all on function public.dine_on_duty(text) from public, anon, authenticated;
revoke all on function public.dine_note(text,text,text,text,text,numeric) from public, anon, authenticated;
revoke all on function public.dine_next_kot(text) from public, anon, authenticated;
revoke all on function public.dine_rounds_lines() from public, anon, authenticated;
revoke all on function public.dine_lock_round(text,uuid) from public, anon, authenticated;
revoke all on function public.dine_line(jsonb,integer) from public, anon, authenticated;
revoke all on function public.dine_put_line(jsonb,integer,jsonb) from public, anon, authenticated;
revoke all on function public.dine_free_if_empty(uuid) from public, anon, authenticated;
revoke all on function public.dine_view(text,jsonb) from public, anon, authenticated;
revoke all on function public.dine_guest_lines(jsonb) from public, anon, authenticated;
revoke all on function public.dine_ring(uuid,text,uuid,integer) from public, anon, authenticated;
revoke all on function public.dine_flush(text) from public, anon, authenticated;
revoke all on function public.dine_tick() from public, anon, authenticated;
revoke all on function public.dine_floor(text,text) from public, anon, authenticated;
revoke all on function public.dine_check(text,text,uuid,integer,jsonb,text) from public, anon, authenticated;
revoke all on function public.dine_round_cancel(text,text,uuid,text) from public, anon, authenticated;
revoke all on function public.dine_line_set(text,text,uuid,integer,text) from public, anon, authenticated;
revoke all on function public.dine_line_stop(text,text,uuid,integer,text,text) from public, anon, authenticated;
revoke all on function public.dine_answer(text,text,uuid,integer,boolean,text) from public, anon, authenticated;
revoke all on function public.dine_gone_ok(text,text,uuid,integer,text) from public, anon, authenticated;
revoke all on function public.dine_guest_round(text,text,uuid,text,jsonb,text) from public, anon, authenticated;
revoke all on function public.dine_ask(text,text,uuid,integer,integer) from public, anon, authenticated;
revoke all on function public.dine_kitchen_line(text,text,uuid,integer,text) from public, anon, authenticated;
revoke all on function public.dine_off(text) from public, anon, authenticated;
revoke all on function public.dine_off_set(text,text,text,boolean) from public, anon, authenticated;
revoke all on function public.dine_staff_save(text,text,text,uuid,text,text,boolean) from public, anon, authenticated;
revoke all on function public.dine_waiter_push(text,text,text,text,text,boolean) from public, anon, authenticated;
revoke all on function public.dine_log_list(text,text) from public, anon, authenticated;
grant execute on function public.dine_floor(text,text) to anon, authenticated, service_role;
grant execute on function public.dine_check(text,text,uuid,integer,jsonb,text) to anon, authenticated, service_role;
grant execute on function public.dine_round_cancel(text,text,uuid,text) to anon, authenticated, service_role;
grant execute on function public.dine_line_set(text,text,uuid,integer,text) to anon, authenticated, service_role;
grant execute on function public.dine_line_stop(text,text,uuid,integer,text,text) to anon, authenticated, service_role;
grant execute on function public.dine_answer(text,text,uuid,integer,boolean,text) to anon, authenticated, service_role;
grant execute on function public.dine_gone_ok(text,text,uuid,integer,text) to anon, authenticated, service_role;
grant execute on function public.dine_guest_round(text,text,uuid,text,jsonb,text) to anon, authenticated, service_role;
grant execute on function public.dine_ask(text,text,uuid,integer,integer) to anon, authenticated, service_role;
grant execute on function public.dine_kitchen_line(text,text,uuid,integer,text) to anon, authenticated, service_role;
grant execute on function public.dine_off(text) to anon, authenticated, service_role;
grant execute on function public.dine_off_set(text,text,text,boolean) to anon, authenticated, service_role;
grant execute on function public.dine_staff_save(text,text,text,uuid,text,text,boolean) to anon, authenticated, service_role;
grant execute on function public.dine_waiter_push(text,text,text,text,text,boolean) to anon, authenticated, service_role;
grant execute on function public.dine_log_list(text,text) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 6. Once a minute: orders whose time to undo is over, and orders nobody checked
-- -----------------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'pocketlink-dine-tick';
select cron.schedule('pocketlink-dine-tick', '* * * * *', $$select public.dine_tick()$$);

commit;
