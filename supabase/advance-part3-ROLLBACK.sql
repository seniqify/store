-- =============================================================================
--  Advance payment, part 3  --  ROLLBACK
--
--  Puts back exactly what main had before advance-part3-forward.sql:
--    * get_store_order_facts with its sixteen columns (order-facts-forward.sql),
--      the same grants
--    * advance_remind_claim(uuid), English only (advance-part2-forward.sql),
--      service_role only
--  Both bodies are copied byte for byte from those files, so their md5s are
--  main's again (10766b40..., 33b8c91d...). The front end keeps working: the
--  Money tab then reads no advance columns and counts as it did before part 3.
--  Part 3's advance-remind calls the claim with two arguments, so ALSO
--  redeploy advance-remind as it was before part 3 when you undo this.
--
--  This file restores advance_remind_claim's body with the rupee sign typed in,
--  exactly as part 2 wrote it, so it is not plain ASCII: paste it from the file,
--  not from a chat window.
-- =============================================================================

begin;

drop function if exists public.get_store_order_facts(text, text);

create function public.get_store_order_facts(p_slug text, p_hashed_pin text)
returns table (
  id                uuid,
  created_at        timestamptz,
  status            text,
  payment_method    text,
  total             numeric,
  paid              boolean,
  paid_at           timestamptz,
  paid_via          text,
  payment_ref       text,
  payment_link_id   text,
  awb               text,
  courier           text,
  shipment_status   text,
  shipment_outcome  text,
  delivered_at      timestamptz,
  returned_at       timestamptz
)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $function$
begin
  -- Identical gate to get_store_orders: a wrong PIN yields an empty set, never
  -- an error, so nothing leaks about whether the store exists. verify_store_pin
  -- records failures and is throttled (phase 3A); a SUCCESS is never recorded,
  -- so adding this second call costs the merchant nothing from their budget.
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return;
  end if;

  -- Every reference is qualified with the alias. The RETURNS TABLE column names
  -- are plpgsql variables in this scope, and an unqualified `status` or `total`
  -- would be ambiguous.
  return query
    select o.id, o.created_at, o.status, o.payment_method, o.total,
           o.paid, o.paid_at, o.paid_via, o.payment_ref, o.payment_link_id,
           o.awb, o.courier, o.shipment_status, o.shipment_outcome,
           o.delivered_at, o.returned_at
      from public.orders o
     where o.store_slug = p_slug
     -- No LIMIT. That is the entire point of this function.
     -- id breaks ties so the order is deterministic across calls.
     order by o.created_at desc, o.id desc;
end;
$function$;

comment on function public.get_store_order_facts(text, text) is
  'Uncapped, PII-free scalar feed of a store PIN-checked order facts, for commerce metrics. get_store_orders stays capped for the order list.';

revoke all on function public.get_store_order_facts(text, text) from public;
grant execute on function public.get_store_order_facts(text, text)
  to anon, authenticated, service_role;

drop function if exists public.advance_remind_claim(uuid, text[]);

create or replace function public.advance_remind_claim(p_order_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  o      public.orders%rowtype;
  cfg    jsonb;
  v_p10  text;
  v_hours integer;
  v_left integer;
  inr    text;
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
  v_hours := least(greatest(coalesce(case when (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours') ~ '^\d{1,3}$'
               then (cfg -> 'payments' -> 'advance' -> 'unpaid' ->> 'hours')::integer end, 6), 1), 72);
  v_left := greatest(1, v_hours - floor(extract(epoch from (now() - coalesce(o.advance_asked_at, o.created_at))) / 3600)::integer);
  update public.orders set advance_reminded_at = now(), advance_remind_status = 'sending' where id = o.id;
  return jsonb_build_object(
    'ok', true,
    'receiver', '91' || v_p10,
    'values', jsonb_build_object(
      '1', coalesce(nullif(split_part(trim(coalesce(o.customer_name, '')), ' ', 1), ''), 'there'),
      '2', coalesce(cfg ->> 'businessName', o.store_slug),
      '3', '₹' || to_char(round(o.advance_due), 'FM99,99,99,990'),
      '4', '₹' || to_char(greatest(round(o.total) - round(o.advance_due), 0), 'FM99,99,99,990'),
      '5', v_left::text,
      '6', 'order/' || o.confirm_token::text));
end;
$fn$;

revoke all on function public.advance_remind_claim(uuid) from public, anon, authenticated;
grant execute on function public.advance_remind_claim(uuid) to service_role;

commit;
