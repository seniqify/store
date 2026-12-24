-- One answer to a wrong PIN, part 2 (24 December 2026).
--
-- The restaurant's functions already answer a wrong PIN the same way
-- (dine_refused, waiter-check-forward.sql): 403 and the words "wrong PIN". These
-- ten do the same now. A right PIN works exactly as before; names, arguments,
-- results and grants do not change.
--
-- Safe to run again. Undo: pin-answers-ROLLBACK.sql. Check: pin-answers-verify.sql.
begin;
set local lock_timeout = '3s';

do $pre$
declare r record; v text;
begin
  if to_regprocedure('public.dine_refused()') is null then
    raise exception 'preflight: public.dine_refused() is missing (waiter-check-forward.sql) - nothing changed';
  end if;
  for r in select * from (values
      ('public.get_store_whatsapp(text,text)', '10ad491bc0740c4e6c353f72e1412c90', '537f4c938c2f0e726c1922cb2fbd247f'),
      ('public.set_store_whatsapp(text,text,text,text,jsonb)', 'a652da889b6ddabfde1c9091bcdd5418', 'dc983043352ad6de268ce810f239d15e'),
      ('public.indiapost_mark_shipped(text,text,jsonb)', '1bf15f618ea2aaf58544253d4b74fc14', '8e32231c6686df666000ee74c04b95fb'),
      ('public.indiapost_set_state(text,text,uuid,text)', 'd9f9d846bf04d656460a5f525283f77b', '07ba18de995db8000e8e5f7d75532532'),
      ('public.issue_review_invite(text,text,uuid)', '9b92ed584df1d580c115d0294cba52f0', '3825fffd30d846ec3ea9c76a6663ade0'),
      ('public.mark_self_delivered(text,text,uuid,numeric)', 'ce5d33895d1610dc8d016f334c941eab', 'aabd217fd77dd2b2816d73dd4c9905ee'),
      ('public.reply_to_review(text,text,uuid,text)', '3d609ac5e587b311b7a2beffbd2f0210', '213ff0af4460b9baec97be5f39fdefe1'),
      ('public.report_review(text,text,uuid,text)', '1d3c554e29a7b2f17b7c6bc7b50134f9', '1202402e2e94435212c5ef600a4d7df6'),
      ('public.set_review_ask_auto(text,text,boolean,integer,text,boolean,boolean)', '0864d0c6ceb695eae819823f3c785e56', '2c39b322c8efebc92eb9a57b5d1d33d9'),
      ('public.set_review_ask_skip(text,text,uuid,boolean)', '07c3e38fa7cc4bfd0a5b48ff85ca470a', '1fc43cf3e2c2e24199288592a60fdf52')
    ) t(sig, was, will)
  loop
    if to_regprocedure(r.sig) is null then
      raise exception 'preflight: % is missing - nothing changed', r.sig;
    end if;
    select md5(replace(p.prosrc, chr(13), '')) into v from pg_proc p where p.oid = to_regprocedure(r.sig);
    if v not in (r.was, r.will) then
      raise exception 'preflight: % is not the version this file was made for (%) - nothing changed', r.sig, v;
    end if;
  end loop;
end
$pre$;

CREATE OR REPLACE FUNCTION public.get_store_whatsapp(p_slug text, p_hashed_pin text)
 RETURNS TABLE(configured boolean, template_url text, api_key_masked text, var_templates jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return;
  end if;

  return query
    select
      (w.template_url is not null and w.template_url <> '') as configured,
      coalesce(w.template_url, '') as template_url,
      case when w.api_key is null or w.api_key = '' then ''
           else '••••' || right(w.api_key, 4) end as api_key_masked,
      coalesce(w.var_templates, '["{name}"]'::jsonb) as var_templates
    from public.store_whatsapp w
    where w.store_slug = p_slug;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_store_whatsapp(p_slug text, p_hashed_pin text, p_template_url text, p_api_key text, p_var_templates jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return;
  end if;

  insert into public.store_whatsapp (store_slug, template_url, api_key, var_templates, updated_at)
  values (p_slug, p_template_url, nullif(p_api_key, ''),
          coalesce(p_var_templates, '["{name}"]'::jsonb), now())
  on conflict (store_slug) do update set
    template_url  = excluded.template_url,
    api_key       = coalesce(nullif(p_api_key, ''), public.store_whatsapp.api_key),
    var_templates = excluded.var_templates,
    updated_at    = now();
end;
$function$;

CREATE OR REPLACE FUNCTION public.indiapost_mark_shipped(p_slug text, p_hashed_pin text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  it     jsonb;
  v_id   uuid;
  v_bc   text;
  o      record;
  v_done integer := 0;
  v_skip jsonb := '[]'::jsonb;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 300 then
    raise exception 'nothing to mark' using errcode = '22023';
  end if;
  for it in select x from jsonb_array_elements(p_items) x loop
    if coalesce(it->>'order_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      v_skip := v_skip || jsonb_build_object('order_id', it->>'order_id', 'reason', 'bad order');
      continue;
    end if;
    v_id := (it->>'order_id')::uuid;
    v_bc := upper(regexp_replace(coalesce(it->>'barcode', ''), '\s', '', 'g'));
    if not public.indiapost_barcode_ok(v_bc) then
      v_skip := v_skip || jsonb_build_object('order_id', v_id, 'reason', 'barcode');
      continue;
    end if;
    select * into o from public.orders x where x.id = v_id and x.store_slug = p_slug for update;
    if not found then
      v_skip := v_skip || jsonb_build_object('order_id', v_id, 'reason', 'not found');
      continue;
    end if;
    if lower(coalesce(o.status, '')) in ('cancelled', 'abandoned', 'delivered') then
      v_skip := v_skip || jsonb_build_object('order_id', v_id, 'reason', 'not to ship');
      continue;
    end if;
    if o.awb is not null then
      v_skip := v_skip || jsonb_build_object('order_id', v_id, 'reason', case when o.awb = v_bc then 'already marked' else 'already booked' end);
      continue;
    end if;
    if exists (select 1 from public.orders x where x.courier = 'indiapost' and x.awb = v_bc and x.id <> v_id) then
      v_skip := v_skip || jsonb_build_object('order_id', v_id, 'reason', 'barcode used');
      continue;
    end if;
    update public.orders set awb = v_bc, courier = 'indiapost', shipment_status = 'In Transit' where id = v_id;
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('shipped', v_done, 'skipped', v_skip);
end;
$function$;

CREATE OR REPLACE FUNCTION public.indiapost_set_state(p_slug text, p_hashed_pin text, p_order_id uuid, p_state text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o     record;
  v_new text;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    perform public.dine_refused();
    return null;
  end if;
  v_new := case p_state when 'delivered' then 'Delivered' when 'returned' then 'RTO Delivered' else null end;
  if v_new is null then
    raise exception 'delivered or returned' using errcode = '22023';
  end if;
  select * into o from public.orders x where x.id = p_order_id and x.store_slug = p_slug for update;
  if not found or lower(coalesce(o.courier, '')) <> 'indiapost' then
    raise exception 'not an India Post parcel of this shop' using errcode = 'P0002';
  end if;
  if o.shipment_status = v_new then
    return v_new;
  end if;
  if o.shipment_status is distinct from 'In Transit' then
    raise exception 'This parcel is already marked %.', lower(coalesce(o.shipment_status, 'done')) using errcode = 'P0001';
  end if;
  update public.orders set shipment_status = v_new where id = p_order_id;
  return v_new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.issue_review_invite(p_slug text, p_hashed_pin text, p_order_id uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_order  record;
  v_config jsonb;
  v_phone  text;
  v_raw    text;
  v_key    text;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return null;
  end if;

  select o.status, o.total, o.customer_phone, o.payment_method, o.paid,
         o.payment_ref, to_jsonb(o.items) as items
    into v_order
    from public.orders o
   where o.id = p_order_id and o.store_slug = p_slug;
  if not found then
    raise exception 'order not found for this store' using errcode = 'P0002';
  end if;

  if coalesce(v_order.status, '') <> 'delivered' then
    raise exception 'mark the order delivered before asking for a review';
  end if;
  -- Service enquiries are saved as zero-value orders. Nothing was bought.
  if coalesce(v_order.total, 0) <= 0 then
    raise exception 'only orders with an amount can be reviewed';
  end if;
  if jsonb_typeof(v_order.items) <> 'array' or jsonb_array_length(v_order.items) = 0 then
    raise exception 'this order has no items';
  end if;
  if lower(coalesce(v_order.payment_method, '')) = 'online'
     and not coalesce(v_order.paid, false) and v_order.payment_ref is null then
    raise exception 'this online order was never paid';
  end if;

  v_phone := right(regexp_replace(coalesce(v_order.customer_phone, ''), '\D', '', 'g'), 10);
  if v_phone !~ '^[6-9][0-9]{9}$' then
    raise exception 'this order has no valid customer mobile number';
  end if;

  select s.config into v_config from public.stores s where s.slug = p_slug;
  if v_phone in (right(regexp_replace(coalesce(v_config ->> 'whatsappNumber', ''), '\D', '', 'g'), 10),
                 right(regexp_replace(coalesce(v_config ->> 'ownerPhone', ''), '\D', '', 'g'), 10)) then
    raise exception 'this order was placed from the store''s own number and cannot be reviewed';
  end if;

  v_key := encode(extensions.digest(lower(p_slug) || ':' || v_phone, 'sha256'), 'hex');
  v_raw := encode(extensions.gen_random_bytes(24), 'hex');

  update public.review_invites
     set revoked_at = now()
   where order_id = p_order_id and revoked_at is null;

  insert into public.review_invites (token_hash, store_slug, order_id, customer_key, expires_at)
  values (encode(extensions.digest(v_raw, 'sha256'), 'hex'), p_slug, p_order_id, v_key,
          now() + interval '60 days');

  insert into public.review_audit (order_id, store_slug, action, actor)
  values (p_order_id, p_slug, 'invite_issued', 'merchant');

  return v_raw;
end;
$function$;

CREATE OR REPLACE FUNCTION public.mark_self_delivered(p_slug text, p_hashed_pin text, p_order_id uuid, p_cost numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  o record;
begin
  if not coalesce(public.verify_store_pin(p_slug, p_hashed_pin), false) then
    return public.dine_refused();
  end if;
  if p_cost is not null and (p_cost < 0 or p_cost > 100000) then
    raise exception 'delivery cost: 0 to 1,00,000' using errcode = '22023';
  end if;
  select * into o from public.orders x where x.id = p_order_id and x.store_slug = p_slug for update;
  if not found then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  if lower(coalesce(o.status, '')) in ('cancelled', 'abandoned') then
    raise exception 'This order is cancelled.' using errcode = 'P0001';
  end if;
  if o.awb is not null then
    raise exception 'This order is with a courier: it turns delivered when the courier delivers it.' using errcode = 'P0001';
  end if;
  update public.orders
     set status = 'delivered',
         shipping_cost = case when p_cost is null then shipping_cost else round(p_cost, 2) end
   where id = p_order_id;
  select * into o from public.orders x where x.id = p_order_id;
  return jsonb_build_object('status', o.status, 'shipping_cost', o.shipping_cost, 'paid', o.paid);
end;
$function$;

CREATE OR REPLACE FUNCTION public.reply_to_review(p_slug text, p_hashed_pin text, p_review_id uuid, p_reply text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_row   public.product_reviews%rowtype;
  v_reply text := nullif(btrim(coalesce(p_reply, '')), '');
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return null;
  end if;
  if char_length(v_reply) > 500 then
    raise exception 'replies can be up to 500 characters' using errcode = '22001';
  end if;

  select * into v_row from public.product_reviews r
   where r.id = p_review_id and r.store_slug = p_slug
   for update;
  if not found or v_row.status <> 'published' then
    raise exception 'review not found for this store' using errcode = 'P0002';
  end if;

  update public.product_reviews
     set merchant_reply = v_reply,
         merchant_replied_at = case when v_reply is null then null else now() end
   where id = p_review_id;

  insert into public.review_audit (review_id, store_slug, action, actor, before, after)
  values (p_review_id, p_slug, 'replied', 'merchant',
          jsonb_build_object('reply', v_row.merchant_reply),
          jsonb_build_object('reply', v_reply));
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.report_review(p_slug text, p_hashed_pin text, p_review_id uuid, p_reason text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_row    public.product_reviews%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return null;
  end if;
  if char_length(v_reason) not between 5 and 500 then
    raise exception 'say why you are reporting it (5 to 500 characters)' using errcode = '22023';
  end if;

  select * into v_row from public.product_reviews r
   where r.id = p_review_id and r.store_slug = p_slug;
  if not found or v_row.status <> 'published' then
    raise exception 'review not found for this store' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.review_reports rr
              where rr.review_id = p_review_id and rr.resolved_at is null) then
    raise exception 'this review is already reported and waiting for PocketLink' using errcode = '23505';
  end if;

  insert into public.review_reports (review_id, store_slug, reason)
  values (p_review_id, p_slug, v_reason);

  insert into public.review_audit (review_id, store_slug, action, actor, reason)
  values (p_review_id, p_slug, 'reported', 'merchant', v_reason);
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_review_ask_auto(p_slug text, p_hashed_pin text, p_on boolean, p_days integer, p_lang text, p_couriers boolean, p_manual boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_was_on boolean;
  v_since  timestamptz;
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    return public.dine_refused();
  end if;
  if p_on is null or p_couriers is null or p_manual is null
     or coalesce(p_days, 0) not in (1, 2, 3, 5) or coalesce(p_lang, '') not in ('en', 'mr') then
    raise exception 'invalid settings' using errcode = '22023';
  end if;

  select m.review_ask_auto, m.review_ask_since into v_was_on, v_since
    from public.store_message_settings m where m.store_slug = p_slug;
  v_since := case when not p_on then null
                  when coalesce(v_was_on, false) and v_since is not null then v_since
                  else now() end;

  insert into public.store_message_settings
    (store_slug, review_ask_auto, review_ask_days, review_ask_lang, review_ask_couriers, review_ask_manual, review_ask_since, updated_at)
  values (p_slug, p_on, p_days, p_lang, p_couriers, p_manual, v_since, now())
  on conflict (store_slug) do update
    set review_ask_auto     = excluded.review_ask_auto,
        review_ask_days     = excluded.review_ask_days,
        review_ask_lang     = excluded.review_ask_lang,
        review_ask_couriers = excluded.review_ask_couriers,
        review_ask_manual   = excluded.review_ask_manual,
        review_ask_since    = excluded.review_ask_since,
        updated_at          = now();

  return jsonb_build_object('on', p_on, 'days', p_days, 'lang', p_lang,
                            'couriers', p_couriers, 'manual', p_manual, 'since', v_since);
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_review_ask_skip(p_slug text, p_hashed_pin text, p_order_id uuid, p_skip boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.verify_store_pin(p_slug, p_hashed_pin) then
    perform public.dine_refused();
    return null;
  end if;
  if not exists (select 1 from public.orders o where o.id = p_order_id and o.store_slug = p_slug) then
    raise exception 'order not found for this store' using errcode = 'P0002';
  end if;

  if coalesce(p_skip, true) then
    insert into public.review_ask_skips (order_id, store_slug)
    values (p_order_id, p_slug)
    on conflict (order_id) do nothing;
  else
    delete from public.review_ask_skips k
     where k.order_id = p_order_id and k.store_slug = p_slug;
  end if;
  return coalesce(p_skip, true);
end;
$function$;

commit;
