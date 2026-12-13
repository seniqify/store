-- ===========================================================================
--  PocketLink GST invoices, part 1  --  FORWARD
--
--  Founder, 2026-12-13: every payment a shop makes to PocketLink (a plan, a
--  renewal, Coins) gets a GST invoice. Part 1 is the engine: a gapless invoice
--  number per financial year, the tax worked out (prices include 18% GST),
--  the shop's billing details, the shop's own list, and Admin's register.
--  Part 3 (same file): each issued invoice is sent on WhatsApp with its PDF
--  by the invoice-send function (every 5 minutes, retried with a growing
--  wait), the PDF kept in the private 'invoices' bucket. Part 4: the shop's
--  email, its invoice switches and "setup finished" (the one-time setup).
--  Email sending (part 2) uses the email_* columns added here.
--
--  Only payments into PocketLink's OWN Razorpay account (account 'pocketlink',
--  shared/razorpay-accounts.mjs) are invoiced under PocketLink's GSTIN. A
--  payment into the first account is recorded as 'skipped' (unless Admin turns
--  invoicing of the first account on).
--
--  Nothing is invoiced until PocketLink's seller details are filled in and
--  switched on in Admin. Payments before that wait, and are invoiced in the
--  order they were paid the moment it is switched on.
--
--  New objects only, plus one nullable column on wallet_topups and an AFTER
--  UPDATE trigger on it. No existing function is replaced.
--  The arithmetic is mirrored in shared/invoice.mjs; the tests compare them.
-- ===========================================================================
begin;

-- ---------------------------------------------------------------------------
-- 1. Tables. RLS on, no policies: reached only through the functions below.
-- ---------------------------------------------------------------------------
create table if not exists public.pl_seller (
  id                    boolean primary key default true check (id),
  legal_name            text,
  gstin                 text,
  address               text,
  city                  text,
  pincode               text,
  state_code            text,
  email                 text,
  phone                 text,
  sac_plan              text,
  sac_coins             text,
  prefix                text not null default 'PL',
  enabled               boolean not null default false,
  invoice_first_account boolean not null default false,
  updated_at            timestamptz not null default now(),
  updated_by            uuid
);
insert into public.pl_seller (id) values (true) on conflict (id) do nothing;

create table if not exists public.store_billing (
  store_slug        text primary key,
  business_name     text,
  gstin             text,
  address           text,
  pincode           text,
  state_code        text,
  email             text,
  email_verified_at timestamptz,
  send_whatsapp     boolean not null default true,
  send_email        boolean not null default true,
  setup_done_at     timestamptz,
  updated_at        timestamptz not null default now()
);
alter table public.store_billing add column if not exists setup_done_at timestamptz;

create table if not exists public.pl_invoice_counters (
  fy   text primary key,
  last integer not null default 0 check (last >= 0)
);

create table if not exists public.pl_invoices (
  id              uuid primary key default gen_random_uuid(),
  payment_id      text not null unique,
  account         text not null,
  store_slug      text,
  buyer_phone     text,
  kind            text not null check (kind in ('plan', 'coins')),
  description     text not null,
  period_from     date,
  period_to       date,
  amount_paise    integer not null check (amount_paise > 0),
  paid_at         timestamptz not null,
  pay_method      text,
  ref             text,
  status          text not null default 'waiting' check (status in ('waiting', 'issued', 'skipped')),
  invoice_no      text unique,
  fy              text,
  seq             integer,
  issued_at       timestamptz,
  buyer           jsonb,
  seller          jsonb,
  place_of_supply text,
  sac             text,
  taxable_paise   integer,
  cgst_paise      integer,
  sgst_paise      integer,
  igst_paise      integer,
  created_at      timestamptz not null default now(),
  constraint pl_invoices_issued_complete check (
    status <> 'issued' or (invoice_no is not null and fy is not null and seq is not null and issued_at is not null
      and taxable_paise is not null and cgst_paise is not null and sgst_paise is not null and igst_paise is not null
      and taxable_paise + cgst_paise + sgst_paise + igst_paise = amount_paise)),
  constraint pl_invoices_fy_seq unique (fy, seq)
);
-- Delivery (part 3 WhatsApp, part 2 email): null = not tried yet.
alter table public.pl_invoices add column if not exists pdf_path      text;
alter table public.pl_invoices add column if not exists wa_status     text check (wa_status in ('pending', 'sent', 'failed', 'off'));
alter table public.pl_invoices add column if not exists wa_tries      integer not null default 0;
alter table public.pl_invoices add column if not exists wa_next_at    timestamptz;
alter table public.pl_invoices add column if not exists wa_error      text;
alter table public.pl_invoices add column if not exists wa_sent_at    timestamptz;
alter table public.pl_invoices add column if not exists email_status  text check (email_status in ('pending', 'sent', 'failed', 'off'));
alter table public.pl_invoices add column if not exists email_tries   integer not null default 0;
alter table public.pl_invoices add column if not exists email_next_at timestamptz;
alter table public.pl_invoices add column if not exists email_error   text;
alter table public.pl_invoices add column if not exists email_sent_at timestamptz;

create index if not exists pl_invoices_store_idx   on public.pl_invoices (store_slug, paid_at desc);
create index if not exists pl_invoices_wa_due_idx  on public.pl_invoices (wa_next_at) where status = 'issued' and (wa_status is null or wa_status in ('pending', 'failed'));
create index if not exists pl_invoices_issued_idx  on public.pl_invoices (issued_at);
create index if not exists pl_invoices_waiting_idx on public.pl_invoices (paid_at) where status = 'waiting';

alter table public.pl_seller           enable row level security;
alter table public.store_billing       enable row level security;
alter table public.pl_invoice_counters enable row level security;
alter table public.pl_invoices         enable row level security;
revoke all on public.pl_seller, public.store_billing, public.pl_invoice_counters, public.pl_invoices from public, anon, authenticated;

-- Which Razorpay account took a Coins top-up (wallet-topup writes it).
alter table public.wallet_topups add column if not exists account text;

-- ---------------------------------------------------------------------------
-- 2. Small helpers (same rules as shared/invoice.mjs)
-- ---------------------------------------------------------------------------
create or replace function public.pl_state_name(p_code text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case p_code
    when '01' then 'Jammu and Kashmir' when '02' then 'Himachal Pradesh' when '03' then 'Punjab'
    when '04' then 'Chandigarh' when '05' then 'Uttarakhand' when '06' then 'Haryana' when '07' then 'Delhi'
    when '08' then 'Rajasthan' when '09' then 'Uttar Pradesh' when '10' then 'Bihar' when '11' then 'Sikkim'
    when '12' then 'Arunachal Pradesh' when '13' then 'Nagaland' when '14' then 'Manipur' when '15' then 'Mizoram'
    when '16' then 'Tripura' when '17' then 'Meghalaya' when '18' then 'Assam' when '19' then 'West Bengal'
    when '20' then 'Jharkhand' when '21' then 'Odisha' when '22' then 'Chhattisgarh' when '23' then 'Madhya Pradesh'
    when '24' then 'Gujarat' when '26' then 'Dadra and Nagar Haveli and Daman and Diu' when '27' then 'Maharashtra'
    when '29' then 'Karnataka' when '30' then 'Goa' when '31' then 'Lakshadweep' when '32' then 'Kerala'
    when '33' then 'Tamil Nadu' when '34' then 'Puducherry' when '35' then 'Andaman and Nicobar Islands'
    when '36' then 'Telangana' when '37' then 'Andhra Pradesh' when '38' then 'Ladakh' when '97' then 'Other Territory'
    else null end
$fn$;

create or replace function public.pl_gstin_valid(p_gstin text)
returns boolean
language plpgsql
immutable
set search_path = public, pg_temp
as $fn$
declare
  c_chars constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  v_sum int := 0;
  v_p   int;
  v_i   int;
begin
  if p_gstin is null or p_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    return false;
  end if;
  if public.pl_state_name(substr(p_gstin, 1, 2)) is null then
    return false;
  end if;
  for v_i in 0..13 loop
    v_p := (strpos(c_chars, substr(p_gstin, v_i + 1, 1)) - 1) * (case when v_i % 2 = 0 then 1 else 2 end);
    v_sum := v_sum + (v_p / 36) + (v_p % 36);
  end loop;
  return substr(c_chars, ((36 - (v_sum % 36)) % 36) + 1, 1) = substr(p_gstin, 15, 1);
end;
$fn$;

-- '26-27' for any instant from 1 Apr 2026 to 31 Mar 2027, by the date in India.
create or replace function public.pl_fy(p_at timestamptz)
returns text
language sql
immutable
set search_path = public, pg_temp
as $fn$
  with d as (select (p_at at time zone 'Asia/Kolkata')::date as d),
       y as (select case when extract(month from d) >= 4 then extract(year from d)::int else extract(year from d)::int - 1 end as y from d)
  select lpad((y % 100)::text, 2, '0') || '-' || lpad(((y + 1) % 100)::text, 2, '0') from y
$fn$;

-- A GST-inclusive amount (paise) split at 18%. Same state: CGST + SGST (an odd
-- paisa to SGST). Another state: IGST.
create or replace function public.pl_tax_split(p_amount_paise integer, p_same_state boolean)
returns table (taxable integer, cgst integer, sgst integer, igst integer)
language sql
immutable
set search_path = public, pg_temp
as $fn$
  with t as (select round(p_amount_paise::numeric * 100 / 118)::int as taxable)
  select t.taxable,
         case when p_same_state then (p_amount_paise - t.taxable) / 2 else 0 end,
         case when p_same_state then (p_amount_paise - t.taxable) - (p_amount_paise - t.taxable) / 2 else 0 end,
         case when p_same_state then 0 else p_amount_paise - t.taxable end
    from t
$fn$;

-- What is still missing before invoices can be made (empty = ready).
create or replace function public.pl_seller_missing()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select array_remove(array[
    case when coalesce(btrim(s.legal_name), '') = '' then 'legal name' end,
    case when not public.pl_gstin_valid(s.gstin) then 'GSTIN' end,
    case when coalesce(btrim(s.address), '') = '' then 'address' end,
    case when public.pl_state_name(s.state_code) is null then 'state' end,
    case when s.gstin is not null and public.pl_gstin_valid(s.gstin) and substr(s.gstin, 1, 2) is distinct from s.state_code then 'state must match the GSTIN' end,
    case when coalesce(s.sac_plan, '') !~ '^[0-9]{6}$' then 'SAC code for the plan' end,
    case when coalesce(s.sac_coins, '') !~ '^[0-9]{6}$' then 'SAC code for Coins' end,
    case when s.prefix !~ '^[A-Z0-9]{1,3}$' then 'invoice prefix' end
  ], null)
    from public.pl_seller s where s.id
$fn$;

-- ---------------------------------------------------------------------------
-- 3. Recording a payment and issuing its invoice
-- ---------------------------------------------------------------------------
create or replace function public.pl_invoice_issue(p_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_inv    public.pl_invoices%rowtype;
  v_sel    public.pl_seller%rowtype;
  v_bill   public.store_billing%rowtype;
  v_cfg    jsonb;
  v_fy     text;
  v_seq    int;
  v_no     text;
  v_now    timestamptz := now();
  v_gstin  text;
  v_state  text;
  v_pos    text;
  v_split  record;
  v_phone  text;
begin
  select * into v_inv from public.pl_invoices where id = p_id for update;
  if not found then
    raise exception 'invoice % not found', p_id using errcode = 'P0002';
  end if;
  if v_inv.status = 'issued' then
    return v_inv.invoice_no;
  end if;
  if v_inv.status <> 'waiting' then
    return null;
  end if;
  -- The seller row is locked too: two payments landing together take numbers
  -- one after the other, never the same one.
  select * into v_sel from public.pl_seller where id for update;
  if not v_sel.enabled or cardinality(public.pl_seller_missing()) > 0 then
    return null;
  end if;

  v_fy := public.pl_fy(v_now);
  insert into public.pl_invoice_counters (fy, last) values (v_fy, 0) on conflict (fy) do nothing;
  update public.pl_invoice_counters set last = last + 1 where fy = v_fy returning last into v_seq;
  v_no := v_sel.prefix || '/' || v_fy || '/' || lpad(v_seq::text, 6, '0');

  if v_inv.store_slug is not null then
    select * into v_bill from public.store_billing where store_slug = v_inv.store_slug;
    select s.config into v_cfg from public.stores s where s.slug = v_inv.store_slug;
  end if;
  v_gstin := case when public.pl_gstin_valid(v_bill.gstin) then v_bill.gstin end;
  v_state := coalesce(substr(v_gstin, 1, 2),
                      case when public.pl_state_name(v_bill.state_code) is not null then v_bill.state_code end);
  -- A shop with no state on record is supplied where PocketLink is.
  v_pos := coalesce(v_state, v_sel.state_code);
  select * into v_split from public.pl_tax_split(v_inv.amount_paise, v_pos = v_sel.state_code);
  v_phone := coalesce(nullif(right(regexp_replace(coalesce(v_cfg->>'whatsappNumber', ''), '[^0-9]', '', 'g'), 10), ''), v_inv.buyer_phone);

  update public.pl_invoices set
    status          = 'issued',
    invoice_no      = v_no,
    fy              = v_fy,
    seq             = v_seq,
    issued_at       = v_now,
    place_of_supply = v_pos,
    sac             = case when v_inv.kind = 'plan' then v_sel.sac_plan else v_sel.sac_coins end,
    taxable_paise   = v_split.taxable,
    cgst_paise      = v_split.cgst,
    sgst_paise      = v_split.sgst,
    igst_paise      = v_split.igst,
    buyer = jsonb_strip_nulls(jsonb_build_object(
      'name',       coalesce(nullif(btrim(v_bill.business_name), ''), nullif(btrim(v_cfg->>'businessName'), ''), v_inv.store_slug, 'Customer'),
      'gstin',      v_gstin,
      'address',    nullif(btrim(v_bill.address), ''),
      'pincode',    nullif(btrim(v_bill.pincode), ''),
      'state_code', v_state,
      'state',      public.pl_state_name(v_state),
      'phone',      v_phone,
      'email',      case when v_bill.email_verified_at is not null then v_bill.email end,
      'slug',       v_inv.store_slug)),
    seller = jsonb_strip_nulls(jsonb_build_object(
      'legal_name', v_sel.legal_name, 'gstin', v_sel.gstin, 'address', v_sel.address, 'city', v_sel.city,
      'pincode', v_sel.pincode, 'state_code', v_sel.state_code, 'state', public.pl_state_name(v_sel.state_code),
      'email', v_sel.email, 'phone', v_sel.phone))
  where id = p_id;
  return v_no;
end;
$fn$;

-- Issue every waiting invoice, oldest payment first. Returns how many.
create or replace function public.pl_invoices_issue_waiting()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  r   record;
  n   int := 0;
begin
  for r in select id from public.pl_invoices where status = 'waiting' order by paid_at, id loop
    if public.pl_invoice_issue(r.id) is not null then
      n := n + 1;
    else
      exit;   -- not ready: stop, keep the order
    end if;
  end loop;
  return n;
end;
$fn$;

-- Called for every payment to PocketLink (the webhook, the Coins trigger).
-- Idempotent by payment id. Returns { recorded, status, invoice_no }.
create or replace function public.pl_invoice_record(
  p_payment_id text, p_account text, p_slug text, p_kind text, p_description text,
  p_amount_paise integer, p_paid_at timestamptz, p_method text, p_ref text,
  p_period_from date, p_period_to date, p_buyer_phone text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_id     uuid;
  v_status text;
  v_first  boolean;
  v_no     text;
begin
  if coalesce(p_payment_id, '') !~ '^pay_[A-Za-z0-9]+$' then
    raise exception 'pl_invoice_record: a Razorpay payment id is required' using errcode = '22023';
  end if;
  if p_kind not in ('plan', 'coins') or coalesce(p_amount_paise, 0) <= 0 then
    raise exception 'pl_invoice_record: bad kind or amount' using errcode = '22023';
  end if;
  select s.invoice_first_account into v_first from public.pl_seller s where s.id;
  v_status := case when p_account = 'pocketlink' or coalesce(v_first, false) then 'waiting' else 'skipped' end;

  insert into public.pl_invoices (payment_id, account, store_slug, buyer_phone, kind, description, period_from, period_to,
                                  amount_paise, paid_at, pay_method, ref, status)
  values (p_payment_id, coalesce(p_account, 'first'), nullif(p_slug, ''), nullif(right(regexp_replace(coalesce(p_buyer_phone, ''), '[^0-9]', '', 'g'), 10), ''),
          p_kind, left(p_description, 200), p_period_from, p_period_to, p_amount_paise, coalesce(p_paid_at, now()),
          left(p_method, 40), left(p_ref, 80), v_status)
  on conflict (payment_id) do nothing
  returning id into v_id;

  if v_id is null then
    select i.status, i.invoice_no into v_status, v_no from public.pl_invoices i where i.payment_id = p_payment_id;
    return jsonb_build_object('recorded', false, 'status', v_status, 'invoice_no', v_no);
  end if;
  if v_status = 'waiting' then
    v_no := public.pl_invoice_issue(v_id);
  end if;
  return jsonb_build_object('recorded', true, 'status', case when v_no is not null then 'issued' else v_status end, 'invoice_no', v_no);
end;
$fn$;

-- A Coins top-up that turns paid records its invoice. Never blocks the credit.
create or replace function public.pl_invoice_from_topup()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
begin
  begin
    perform public.pl_invoice_record(
      new.razorpay_payment_id, coalesce(new.account, 'first'), new.store_slug, 'coins',
      'WhatsApp Coins, ' || to_char(((new.amount_paise + coalesce(new.bonus_paise, 0)) / 50)::bigint, 'FM99,99,99,99,999'),
      new.amount_paise, coalesce(new.paid_at, now()), null, new.razorpay_order_id, null, null, null);
  exception when others then
    raise warning 'pl_invoice_from_topup skipped for %: %', new.razorpay_order_id, sqlerrm;
  end;
  return new;
end;
$fn$;

drop trigger if exists pl_invoice_from_topup on public.wallet_topups;
create trigger pl_invoice_from_topup
  after update of status on public.wallet_topups
  for each row
  when (new.status = 'paid' and old.status is distinct from 'paid')
  execute function public.pl_invoice_from_topup();

-- ---------------------------------------------------------------------------
-- 4. The shop (PIN): billing details and its own invoices
-- ---------------------------------------------------------------------------
create or replace function public.get_store_billing(p_slug text, p_hashed_pin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'business_name', coalesce(b.business_name, s.config->>'businessName'),
      'gstin',         b.gstin,
      'address',       b.address,
      'pincode',       b.pincode,
      'state_code',    b.state_code,
      'saved',         b.store_slug is not null and b.business_name is not null,
      'email',         b.email,
      'email_verified', b.email_verified_at is not null,
      'send_whatsapp', coalesce(b.send_whatsapp, true),
      'send_email',    coalesce(b.send_email, true),
      'setup_done',    b.setup_done_at is not null,
      'whatsapp',      right(regexp_replace(coalesce(s.config->>'whatsappNumber', ''), '[^0-9]', '', 'g'), 10),
      'invoices', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', i.id, 'invoice_no', i.invoice_no, 'status', i.status, 'kind', i.kind,
                 'description', i.description, 'amount_paise', i.amount_paise,
                 'gst_paise', coalesce(i.cgst_paise, 0) + coalesce(i.sgst_paise, 0) + coalesce(i.igst_paise, 0),
                 'paid_at', i.paid_at, 'issued_at', i.issued_at,
                 'wa_status', i.wa_status, 'wa_sent_at', i.wa_sent_at)
               order by i.paid_at desc, i.id)
          from public.pl_invoices i
         where i.store_slug = p_slug and i.status in ('issued', 'waiting')), '[]'::jsonb))
      from public.stores s
      left join public.store_billing b on b.store_slug = s.slug
     where s.slug = p_slug);
end;
$fn$;

create or replace function public.set_store_billing(p_slug text, p_hashed_pin text, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_name  text := btrim(coalesce(p_data->>'business_name', ''));
  v_gstin text := upper(regexp_replace(coalesce(p_data->>'gstin', ''), '[^0-9A-Za-z]', '', 'g'));
  v_addr  text := btrim(coalesce(p_data->>'address', ''));
  v_pin   text := btrim(coalesce(p_data->>'pincode', ''));
  v_state text := btrim(coalesce(p_data->>'state_code', ''));
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if length(v_name) < 1 or length(v_name) > 120 then
    raise exception 'Business name: 1 to 120 characters.' using errcode = '22023';
  end if;
  if v_gstin <> '' and not public.pl_gstin_valid(v_gstin) then
    raise exception 'That GST number is not valid. Check it on your GST certificate.' using errcode = '22023';
  end if;
  if v_gstin <> '' then
    v_state := substr(v_gstin, 1, 2);
    if v_addr = '' then
      raise exception 'With a GST number, the billing address is needed too.' using errcode = '22023';
    end if;
  end if;
  if length(v_addr) > 300 then
    raise exception 'Address: up to 300 characters.' using errcode = '22023';
  end if;
  if v_pin <> '' and v_pin !~ '^[1-9][0-9]{5}$' then
    raise exception 'PIN code: 6 digits.' using errcode = '22023';
  end if;
  if v_state <> '' and public.pl_state_name(v_state) is null then
    raise exception 'Pick your state.' using errcode = '22023';
  end if;
  insert into public.store_billing (store_slug, business_name, gstin, address, pincode, state_code, updated_at)
  values (p_slug, v_name, nullif(v_gstin, ''), nullif(v_addr, ''), nullif(v_pin, ''), nullif(v_state, ''), now())
  on conflict (store_slug) do update set
    business_name = excluded.business_name, gstin = excluded.gstin, address = excluded.address,
    pincode = excluded.pincode, state_code = excluded.state_code, updated_at = now();
  return jsonb_build_object('ok', true, 'state_code', nullif(v_state, ''));
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Admin: PocketLink's seller details, the register, issuing waiting ones
-- ---------------------------------------------------------------------------
create or replace function public.admin_pl_seller()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('money');
  return (
    select to_jsonb(s) - 'id' || jsonb_build_object(
      'missing', to_jsonb(public.pl_seller_missing()),
      'waiting', (select count(*) from public.pl_invoices where status = 'waiting'),
      'skipped', (select count(*) from public.pl_invoices where status = 'skipped'),
      'can_edit', public.admin_can('system'))
      from public.pl_seller s where s.id);
end;
$fn$;

create or replace function public.admin_pl_seller_set(p_data jsonb, p_reason text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_before jsonb;
  v_after  jsonb;
  v_gstin  text := upper(regexp_replace(coalesce(p_data->>'gstin', ''), '[^0-9A-Za-z]', '', 'g'));
  v_prefix text := upper(btrim(coalesce(p_data->>'prefix', 'PL')));
  v_n      int := 0;
begin
  perform public.admin_require('system');
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Say why you are changing this.' using errcode = '22023';
  end if;
  if v_gstin <> '' and not public.pl_gstin_valid(v_gstin) then
    raise exception 'That GSTIN is not valid.' using errcode = '22023';
  end if;
  -- At most 3, so PL/26-27/000001 stays within GST's 16 characters.
  if v_prefix !~ '^[A-Z0-9]{1,3}$' then
    raise exception 'Invoice prefix: 1 to 3 letters or digits.' using errcode = '22023';
  end if;
  if coalesce(p_data->>'sac_plan', '') !~ '^([0-9]{6})?$' or coalesce(p_data->>'sac_coins', '') !~ '^([0-9]{6})?$' then
    raise exception 'SAC codes have 6 digits.' using errcode = '22023';
  end if;
  if coalesce(p_data->>'pincode', '') !~ '^([1-9][0-9]{5})?$' then
    raise exception 'PIN code: 6 digits.' using errcode = '22023';
  end if;
  -- The prefix is part of every number this year: it cannot change once used.
  if exists (select 1 from public.pl_invoices where status = 'issued')
     and v_prefix is distinct from (select prefix from public.pl_seller where id) then
    raise exception 'Invoices already use the prefix %. It cannot change now.', (select prefix from public.pl_seller where id) using errcode = '22023';
  end if;

  select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by' into v_before from public.pl_seller s where s.id for update;
  update public.pl_seller set
    legal_name = nullif(btrim(coalesce(p_data->>'legal_name', '')), ''),
    gstin      = nullif(v_gstin, ''),
    address    = nullif(btrim(coalesce(p_data->>'address', '')), ''),
    city       = nullif(btrim(coalesce(p_data->>'city', '')), ''),
    pincode    = nullif(btrim(coalesce(p_data->>'pincode', '')), ''),
    state_code = coalesce(substr(nullif(v_gstin, ''), 1, 2), nullif(btrim(coalesce(p_data->>'state_code', '')), '')),
    email      = nullif(btrim(coalesce(p_data->>'email', '')), ''),
    phone      = nullif(btrim(coalesce(p_data->>'phone', '')), ''),
    sac_plan   = nullif(p_data->>'sac_plan', ''),
    sac_coins  = nullif(p_data->>'sac_coins', ''),
    prefix     = v_prefix,
    enabled    = coalesce((p_data->>'enabled')::boolean, false),
    invoice_first_account = coalesce((p_data->>'invoice_first_account')::boolean, false),
    updated_at = now(),
    updated_by = auth.uid()
  where id;
  if (select enabled from public.pl_seller where id) and cardinality(public.pl_seller_missing()) > 0 then
    raise exception 'Fill in first: %', array_to_string(public.pl_seller_missing(), ', ') using errcode = '22023';
  end if;
  select to_jsonb(s) - 'id' - 'updated_at' - 'updated_by' into v_after from public.pl_seller s where s.id;
  perform public.admin_log('pl_seller_set', 'billing', 'pocketlink', v_before, v_after, p_reason);
  if (select enabled from public.pl_seller where id) then
    v_n := public.pl_invoices_issue_waiting();
  end if;
  return jsonb_build_object('ok', true, 'issued', v_n);
end;
$fn$;

create or replace function public.admin_pl_issue_waiting()
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_n int;
begin
  perform public.admin_require('plan');
  v_n := public.pl_invoices_issue_waiting();
  if v_n > 0 then
    perform public.admin_log('pl_issue_waiting', 'billing', 'pocketlink', null, jsonb_build_object('issued', v_n), 'issued waiting invoices');
  end if;
  return v_n;
end;
$fn$;

-- Issued invoices with an India date in [p_from, p_to], plus every waiting one.
create or replace function public.admin_pl_invoices(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $fn$
begin
  perform public.admin_require('money');
  return (
    with sel as (
      select i.* from public.pl_invoices i
       where (i.status = 'issued' and (i.issued_at at time zone 'Asia/Kolkata')::date between p_from and p_to)
          or i.status = 'waiting'
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
                 'id', r.id, 'invoice_no', r.invoice_no, 'status', r.status, 'issued_at', r.issued_at, 'paid_at', r.paid_at,
                 'store_slug', r.store_slug, 'buyer', r.buyer, 'kind', r.kind, 'description', r.description,
                 'amount_paise', r.amount_paise, 'taxable_paise', r.taxable_paise, 'cgst_paise', r.cgst_paise,
                 'sgst_paise', r.sgst_paise, 'igst_paise', r.igst_paise, 'place_of_supply', r.place_of_supply,
                 'sac', r.sac, 'payment_id', r.payment_id, 'account', r.account,
                 'wa_status', r.wa_status, 'wa_error', r.wa_error, 'wa_tries', r.wa_tries)
               order by r.seq desc nulls first, r.paid_at desc) from sel r), '[]'::jsonb),
      'totals', (select jsonb_build_object(
                   'count', count(*), 'amount', coalesce(sum(amount_paise), 0), 'taxable', coalesce(sum(taxable_paise), 0),
                   'cgst', coalesce(sum(cgst_paise), 0), 'sgst', coalesce(sum(sgst_paise), 0), 'igst', coalesce(sum(igst_paise), 0))
                   from sel where status = 'issued'),
      'waiting', (select count(*) from sel where status = 'waiting')));
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5b. The shop's email and invoice switches; "setup finished" (part 4)
-- ---------------------------------------------------------------------------
create or replace function public.set_store_contact(p_slug text, p_hashed_pin text, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_email text := lower(btrim(coalesce(p_data->>'email', '')));
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  if p_data ? 'email' and v_email <> '' and (length(v_email) > 120 or v_email !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$') then
    raise exception 'That email does not look right.' using errcode = '22023';
  end if;
  insert into public.store_billing (store_slug, email, send_whatsapp, send_email, setup_done_at, updated_at)
  values (p_slug, nullif(v_email, ''), coalesce((p_data->>'send_whatsapp')::boolean, true), coalesce((p_data->>'send_email')::boolean, true),
          case when coalesce((p_data->>'setup_done')::boolean, false) then now() end, now())
  on conflict (store_slug) do update set
    email = case when p_data ? 'email' then nullif(v_email, '') else store_billing.email end,
    -- A new address must be confirmed again (part 2).
    email_verified_at = case when p_data ? 'email' and nullif(v_email, '') is distinct from store_billing.email then null else store_billing.email_verified_at end,
    send_whatsapp = coalesce((p_data->>'send_whatsapp')::boolean, store_billing.send_whatsapp),
    send_email    = coalesce((p_data->>'send_email')::boolean, store_billing.send_email),
    setup_done_at = case when coalesce((p_data->>'setup_done')::boolean, false) then coalesce(store_billing.setup_done_at, now()) else store_billing.setup_done_at end,
    updated_at    = now();
  return jsonb_build_object('ok', true);
end;
$fn$;

-- The shop asks for an invoice on WhatsApp again (at most once in 10 minutes).
create or replace function public.store_invoice_resend(p_slug text, p_hashed_pin text, p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_n int;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return jsonb_build_object('ok', false, 'error', 'pin');
  end if;
  update public.pl_invoices
     set wa_status = 'pending', wa_tries = 0, wa_next_at = now(), wa_error = null
   where id = p_id and store_slug = p_slug and status = 'issued'
     and (wa_sent_at is null or wa_sent_at < now() - interval '10 minutes')
     and (wa_status is distinct from 'pending' or wa_next_at is null or wa_next_at < now() - interval '10 minutes');
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5c. Sending invoices on WhatsApp (part 3): the invoice-send function asks
--     for what is due and reports each result. Waits 10, 20, 40, 80, 160 min
--     between tries, and stops after 6 ('failed', shown in Admin).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;

insert into public.automation_secrets (name, secret)
values ('invoice-send', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (name) do nothing;

create or replace function public.pl_invoice_wa_due(p_limit integer default 20)
returns setof public.pl_invoices
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select i.*
    from public.pl_invoices i
    left join public.store_billing b on b.store_slug = i.store_slug
   where i.status = 'issued'
     and (i.wa_status is null or i.wa_status = 'pending')
     and i.wa_tries < 6
     and coalesce(i.wa_next_at, i.issued_at) <= now()
     and coalesce(i.buyer->>'phone', '') ~ '^[6-9][0-9]{9}$'
     and coalesce(b.send_whatsapp, true)
   order by coalesce(i.wa_next_at, i.issued_at), i.seq
   limit greatest(1, least(coalesce(p_limit, 20), 50))
$fn$;

create or replace function public.pl_invoice_wa_result(p_id uuid, p_sent boolean, p_error text, p_pdf_path text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  update public.pl_invoices set
    wa_tries   = wa_tries + 1,
    wa_status  = case when p_sent then 'sent' when wa_tries + 1 >= 6 then 'failed' else 'pending' end,
    wa_sent_at = case when p_sent then now() else wa_sent_at end,
    wa_error   = case when p_sent then null else left(p_error, 300) end,
    wa_next_at = case when p_sent then null else now() + (interval '10 minutes' * power(2, least(wa_tries, 5))) end,
    pdf_path   = coalesce(p_pdf_path, pdf_path)
  where id = p_id;
end;
$fn$;

create or replace function public.admin_pl_invoice_resend(p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_no text;
begin
  perform public.admin_require('plan');
  update public.pl_invoices set wa_status = 'pending', wa_tries = 0, wa_next_at = now(), wa_error = null
   where id = p_id and status = 'issued'
  returning invoice_no into v_no;
  if v_no is null then
    raise exception 'No such invoice.' using errcode = 'P0002';
  end if;
  perform public.admin_log('pl_invoice_resend', 'billing', v_no, null, null, 'send the invoice on WhatsApp again');
  return jsonb_build_object('ok', true, 'invoice_no', v_no);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Who may call what
-- ---------------------------------------------------------------------------
revoke all on function public.pl_state_name(text)                from public, anon, authenticated;
revoke all on function public.pl_gstin_valid(text)               from public, anon, authenticated;
revoke all on function public.pl_fy(timestamptz)                 from public, anon, authenticated;
revoke all on function public.pl_tax_split(integer, boolean)     from public, anon, authenticated;
revoke all on function public.pl_seller_missing()                from public, anon, authenticated;
revoke all on function public.pl_invoice_issue(uuid)             from public, anon, authenticated;
revoke all on function public.pl_invoices_issue_waiting()        from public, anon, authenticated;
revoke all on function public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text) from public, anon, authenticated;
revoke all on function public.pl_invoice_from_topup()            from public, anon, authenticated;
revoke all on function public.get_store_billing(text, text)      from public;
revoke all on function public.set_store_billing(text, text, jsonb) from public;
revoke all on function public.admin_pl_seller()                  from public, anon;
revoke all on function public.admin_pl_seller_set(jsonb, text)   from public, anon;
revoke all on function public.admin_pl_issue_waiting()           from public, anon;
revoke all on function public.admin_pl_invoices(date, date)      from public, anon;
revoke all on function public.set_store_contact(text, text, jsonb) from public;
revoke all on function public.store_invoice_resend(text, text, uuid) from public;
revoke all on function public.pl_invoice_wa_due(integer)         from public, anon, authenticated;
revoke all on function public.pl_invoice_wa_result(uuid, boolean, text, text) from public, anon, authenticated;
revoke all on function public.admin_pl_invoice_resend(uuid)      from public, anon;

grant execute on function public.pl_invoice_record(text, text, text, text, text, integer, timestamptz, text, text, date, date, text) to service_role;
grant execute on function public.pl_invoice_issue(uuid)          to service_role;
grant execute on function public.pl_invoices_issue_waiting()     to service_role;
grant execute on function public.get_store_billing(text, text)   to anon, authenticated, service_role;
grant execute on function public.set_store_billing(text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.admin_pl_seller()               to authenticated;
grant execute on function public.admin_pl_seller_set(jsonb, text) to authenticated;
grant execute on function public.admin_pl_issue_waiting()        to authenticated;
grant execute on function public.admin_pl_invoices(date, date)   to authenticated;
grant execute on function public.set_store_contact(text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.store_invoice_resend(text, text, uuid) to anon, authenticated, service_role;
grant execute on function public.pl_invoice_wa_due(integer)      to service_role;
grant execute on function public.pl_invoice_wa_result(uuid, boolean, text, text) to service_role;
grant execute on function public.admin_pl_invoice_resend(uuid)   to authenticated;

commit;
