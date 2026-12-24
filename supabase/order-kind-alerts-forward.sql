-- =============================================================================
--  Phone alerts say what kind of order it is  --  FORWARD
--  2026-12-24. Run ONCE in the Supabase SQL editor, then order-kind-alerts-verify.sql.
--  Safe to run again. Undo: order-kind-alerts-ROLLBACK.sql.
--
--  A restaurant's "New order" alert said "Cash on delivery" for a takeaway too.
--  Now it starts with Takeaway or Delivery, and a takeaway is "Pay at the
--  counter". A shop's own "Pickup" order says the same. Table bills were already
--  left out (hotel-fixes-forward.sql). A parcel shop's alerts do not change.
--
--  One function, orders_push_events: every other line is word for word the live
--  one, and the preflight checks that. No table, right or trigger changes.
--  Running hotel-fixes-forward.sql again is refused by its own preflight.
-- =============================================================================

begin;

set local lock_timeout = '3s';

do $pre$
declare v_md5 text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v_md5 from pg_proc p where p.oid = to_regprocedure('public.orders_push_events()');
  if v_md5 is null or v_md5 not in ('e634c7d9ddebd5f298f7a6c7706bca4a', '1f409a643ad02986b3c99b5d851b4fe9') then
    raise exception 'preflight: orders_push_events is not the reviewed version (md5 %) -- nothing changed', v_md5;
  end if;
end
$pre$;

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
  v_place  text;
  v_food   boolean;
  v_pickup boolean;
  v_kind   text;
  v_cod    text;
begin
  if NEW.status = 'abandoned' or coalesce(NEW.total, 0) <= 0 then return NEW; end if;
  -- No device for this shop or its customers: nothing to say (one index probe).
  if not exists (select 1 from public.push_subscriptions where store_slug = NEW.store_slug) then return NEW; end if;

  -- An alert must never stop an order being saved: any error is logged and
  -- the order goes through untouched.
  begin
  -- A restaurant table's bill is not an online order: the table's own alerts
  -- (dine_push) already rang when they ordered. Only "paid from the phone" is news.
  select case t.kind when 'room' then 'Room ' else 'Table ' end || t.label into v_place
    from public.dine_sessions s join public.dine_tables t on t.id = s.table_id
   where s.bill_order_id = NEW.id;
  if v_place is not null then
    if TG_OP = 'UPDATE' and OLD.paid is not true and NEW.paid is true and NEW.paid_via in ('razorpay', 'payment_link') then
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'paid',
        v_place || ' paid' || v_dot || public.push_inr(NEW.total), 'Paid online from their phone.',
        '/' || NEW.store_slug || '/manage?tab=tables', 'paid-' || NEW.id, '{}'::jsonb);
    end if;
    return NEW;
  end if;
  select coalesce(nullif(config ->> 'businessName', ''), slug), coalesce(config ->> 'businessType', '') = 'restaurant'
    into v_shop, v_food from public.stores where slug = NEW.store_slug;
  v_mng := '/' || NEW.store_slug || '/manage?tab=orders';
  v_trk := case when NEW.confirm_token is null then null else '/order/' || NEW.confirm_token::text end;
  -- A customer's alert shows the shop's own icon (api/app-icon).
  v_cicon := jsonb_build_object('icon', '/api/app-icon?slug=' || NEW.store_slug || '&size=192');
  -- What kind of order: a takeaway is paid at the counter, not on delivery. The
  -- checkout writes "Takeaway" or "Pickup" first (src/utils/orderKind.js reads it
  -- the same way); anything else is an address.
  v_pickup := coalesce(NEW.destination, '') ~* '^[^[:alnum:]]*(takeaway|pickup)\M';
  v_kind := case when not v_food then null when v_pickup then 'Takeaway' else 'Delivery' end;
  v_cod := case when v_pickup then 'Pay at the counter' else 'Cash on delivery' end;
  -- A takeaway has no town to name.
  v_who := case when v_pickup then split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1) else public.push_who(NEW) end;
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
        concat_ws(v_dot, v_kind, nullif(v_what, ''), case when NEW.paid then 'Paid online' else v_cod end),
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
        concat_ws(v_dot, v_kind, nullif(v_what, ''), 'Paid online'), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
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
          || ' paid the advance. Collect ' || public.push_inr(v_bal) || case when v_pickup then ' at the counter.' else ' at delivery.' end,
        v_mng, 'paid-' || NEW.id, '{}'::jsonb);
    else
      select count(*) into v_badge from public.orders where store_slug = NEW.store_slug and status = 'new' and created_at > now() - interval '30 days';
      perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'order',
        'New order' || v_dot || public.push_inr(NEW.total),
        concat_ws(v_dot, v_kind, nullif(v_what, ''), public.push_inr(NEW.advance_paid) || ' advance paid'),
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
      concat_ws(v_dot, v_kind, nullif(v_what, ''), v_cod), v_mng, 'order-' || NEW.id, jsonb_build_object('badge', v_badge));
  end if;

  -- The customer confirmed a cash-on-delivery order on WhatsApp.
  if OLD.customer_confirmed_at is null and NEW.customer_confirmed_at is not null then
    perform public.push_enqueue(NEW.store_slug, 'owner', NEW.id, 'confirm',
      case when v_food or v_pickup then 'Order confirmed' else 'COD order confirmed' end,
      coalesce(nullif(split_part(trim(coalesce(NEW.customer_name, '')), ' ', 1), ''), 'The customer')
        || ' confirmed the ' || public.push_inr(NEW.total) || ' order. ' || case when v_food or v_pickup then 'Safe to get it ready.' else 'Safe to ship.' end,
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
      case when v_food then 'Out for delivery' else 'Order shipped' end, 'Your order from ' || v_shop || ' is on its way.', v_trk, 'c-' || NEW.id, v_cicon);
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

commit;
