-- =============================================================================
--  Advance payment, part 3  --  FORWARD
--  (part 1: advance-payment-forward.sql, part 2: advance-part2-forward.sql,
--   both live 20 December 2026)
--
--  1. Payments > Money counts advances. The Money tab's totals come from the
--     uncapped, PII-free facts feed (get_store_order_facts), which did not
--     carry the advance columns, so a COD order with its advance paid read as
--     wholly unpaid. The feed gains five columns, all money facts, none of them
--     about the customer:
--         advance_due, advance_paid, advance_paid_at,
--         advance_refunded, advance_refunded_at
--     Everything else is byte-for-byte the feed main has: the same sixteen
--     columns first, the same PIN gate, no LIMIT, the same order, the same
--     grants (PUBLIC revoked; anon, authenticated, service_role granted).
--     A RETURNS TABLE type cannot be widened in place, so it is dropped and
--     created again inside this one transaction: no caller sees it missing.
--
--  2. The advance reminder in the shop's language. Settings > Advance payment
--     saves config.payments.advance.remindLang (en | hi | mr). The claim now
--     takes the languages that have an approved template (p_langs, from the
--     advance-remind function) and answers which one to send:
--       the shop's language if it has a template, else English;
--       an order is never claimed when there is no template to send it with.
--     Same values as before ({{1}} name ... {{6}} the button), so the three
--     templates share them; only the name's fallback is in the language.
--
--  Run once in the SQL editor; safe to run again. Then advance-part3-verify.sql
--  (every row PASS). Undo: advance-part3-ROLLBACK.sql.
-- =============================================================================

begin;

do $preflight$
declare
  v_md5 text;
begin
  if to_regprocedure('public.advance_reminders_due(integer,timestamptz)') is null then
    raise exception 'preflight: advance payment part 2 is not applied - nothing changed';
  end if;
  -- Each function this replaces must be exactly main's (or this file's own, on a re-run).
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p
   where p.oid = to_regprocedure('public.get_store_order_facts(text,text)');
  if v_md5 is null or v_md5 not in ('10766b40c4056817c1d7084420297aeb', '126e9473058183b782911dc6942eb737') then
    raise exception 'preflight: get_store_order_facts is not the version main has (md5 %) - nothing changed', v_md5;
  end if;
  if to_regprocedure('public.advance_remind_claim(uuid,text[])') is null then
    select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p
     where p.oid = to_regprocedure('public.advance_remind_claim(uuid)');
    if v_md5 is null or v_md5 <> '33b8c91db8a7936fbf29bf5093de2096' then
      raise exception 'preflight: advance_remind_claim is not the version main has (md5 %) - nothing changed', v_md5;
    end if;
  end if;
end;
$preflight$;

-- -----------------------------------------------------------------------------
-- 1. The facts feed, with the advance columns
-- -----------------------------------------------------------------------------
drop function if exists public.get_store_order_facts(text, text);

create function public.get_store_order_facts(p_slug text, p_hashed_pin text)
returns table (
  id                   uuid,
  created_at           timestamptz,
  status               text,
  payment_method       text,
  total                numeric,
  paid                 boolean,
  paid_at              timestamptz,
  paid_via             text,
  payment_ref          text,
  payment_link_id      text,
  awb                  text,
  courier              text,
  shipment_status      text,
  shipment_outcome     text,
  delivered_at         timestamptz,
  returned_at          timestamptz,
  advance_due          numeric,
  advance_paid         numeric,
  advance_paid_at      timestamptz,
  advance_refunded     numeric,
  advance_refunded_at  timestamptz
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
begin
  -- Identical gate to get_store_orders: a wrong PIN yields an empty set, never
  -- an error, so nothing leaks about whether the store exists.
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return;
  end if;

  -- Every reference is qualified with the alias: the RETURNS TABLE column
  -- names are plpgsql variables in this scope.
  return query
    select o.id, o.created_at, o.status, o.payment_method, o.total,
           o.paid, o.paid_at, o.paid_via, o.payment_ref, o.payment_link_id,
           o.awb, o.courier, o.shipment_status, o.shipment_outcome,
           o.delivered_at, o.returned_at,
           o.advance_due, o.advance_paid, o.advance_paid_at,
           o.advance_refunded, o.advance_refunded_at
      from public.orders o
     where o.store_slug = p_slug
     -- No LIMIT. That is the entire point of this function.
     order by o.created_at desc, o.id desc;
end;
$function$;

comment on function public.get_store_order_facts(text, text) is
  'Uncapped, PII-free scalar feed of a store PIN-checked order facts, for commerce metrics, with the advance payment columns (part 3). get_store_orders stays capped for the order list.';

revoke all on function public.get_store_order_facts(text, text) from public;
grant execute on function public.get_store_order_facts(text, text)
  to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 2. The reminder claim, in the shop's language
-- -----------------------------------------------------------------------------
drop function if exists public.advance_remind_claim(uuid);

create or replace function public.advance_remind_claim(p_order_id uuid, p_langs text[] default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  o       public.orders%rowtype;
  cfg     jsonb;
  v_p10   text;
  v_hours integer;
  v_left  integer;
  v_lang  text;
  v_name  text;
  v_rs    text := chr(8377);
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if coalesce(o.advance_due, 0) <= 0 or coalesce(o.advance_paid, 0) > 0 or o.paid is true
     or o.advance_reminded_at is not null or o.status not in ('new', 'confirmed') or o.awb is not null then
    return jsonb_build_object('ok', false, 'reason', 'not_due');
  end if;
  v_p10 := right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 10);
  if v_p10 !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'reason', 'no_phone'); end if;
  select config into cfg from public.stores where slug = o.store_slug;

  -- The shop's language when it has a template, else English. Nothing is
  -- claimed (and so nothing used up) that there is no template to send with.
  v_lang := lower(coalesce(cfg -> 'payments' -> 'advance' ->> 'remindLang', 'en'));
  if v_lang not in ('en', 'hi', 'mr') then v_lang := 'en'; end if;
  if p_langs is not null and not (v_lang = any(p_langs)) then v_lang := 'en'; end if;
  if p_langs is not null and not ('en' = any(p_langs)) and v_lang = 'en' then
    return jsonb_build_object('ok', false, 'reason', 'no_template');
  end if;

  v_hours := least(greatest(coalesce(case when (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours') ~ '^\d{1,3}$'
               then (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours')::integer end, 6), 1), 72);
  v_left := greatest(1, v_hours - floor(extract(epoch from (now() - coalesce(o.advance_asked_at, o.created_at))) / 3600)::integer);
  -- No first name: "there" in English; the word for customer in Hindi and Marathi.
  v_name := coalesce(nullif(split_part(trim(coalesce(o.customer_name, '')), ' ', 1), ''),
              case when v_lang in ('hi', 'mr') then U&'\0917\094D\0930\093E\0939\0915' else 'there' end);
  update public.orders set advance_reminded_at = now(), advance_remind_status = 'sending' where id = o.id;
  return jsonb_build_object(
    'ok', true,
    'lang', v_lang,
    'receiver', '91' || v_p10,
    'values', jsonb_build_object(
      '1', v_name,
      '2', coalesce(cfg ->> 'businessName', o.store_slug),
      '3', v_rs || to_char(round(o.advance_due), 'FM99,99,99,990'),
      '4', v_rs || to_char(greatest(round(o.total) - round(o.advance_due), 0), 'FM99,99,99,990'),
      '5', v_left::text,
      '6', 'order/' || o.confirm_token::text));
end;
$fn$;

revoke all on function public.advance_remind_claim(uuid, text[]) from public, anon, authenticated;
grant execute on function public.advance_remind_claim(uuid, text[]) to service_role;

commit;
