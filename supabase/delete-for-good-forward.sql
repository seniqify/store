-- ===========================================================================
--  Delete a shop for good, straight away (founder, 2026-12-12)  --  FORWARD
--
--  "We don't want it to be restored: it should be permanently deleted, the
--  number registered should be considered new, old things should vanish."
--
--  admin_delete_store_now(slug, confirm, reason), Owner only (admin_require
--  'delete'). In one transaction:
--
--   1. Erased (as Remove for good always did): connected payment, courier,
--      Facebook and WhatsApp accounts, cart reminders, offer sends, message
--      templates, AI searches, page views, settings, expenses, goals, PIN tries.
--   2. Kept for PocketLink's books, out of sight: every other record that
--      names the shop (orders, reviews, parcels, Coins, plan payments, table
--      bills, consents, ads data ...) is MOVED to a new hidden shop row,
--      "removed-<random>", which is never shown anywhere but Admin.
--      Found generically: every public table with a store_slug column, so a
--      table added later is moved too. Afterwards NOT ONE moved table may still
--      name the old link, or nothing happens at all.
--   3. The old shop row is deleted. Its link and its WhatsApp number are free:
--      a new sign-up with either starts empty.
--
--  Left where they are, by design (they cannot be changed, and no shop reads
--  them by link alone): shipment_attempts (the booking ledger; closed rows are
--  permanent), review_audit (append-only), console_audit, sales_lead_events.
--  A CRM lead that pointed at the shop is unlinked, so the owner's next sign-up
--  attaches to it as new.
--
--  A shop that ever had its own domain: domain records can never change or be
--  deleted, so its row cannot go. It is erased IN PLACE instead (content, PIN,
--  number), and its link stays taken. Its number is still free.
--
--  Refused: a live own domain (disconnect it first, so Vercel lets it go), and
--  a shop still paying by Razorpay auto-pay (stop it first).
-- ===========================================================================
begin;

create or replace function public.admin_delete_store_now(p_slug text, p_confirm text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_s       record;
  v_t       text;
  v_n       bigint;
  v_tomb    text;
  v_freed   boolean;
  v_moved   jsonb := '{}'::jsonb;
  v_removed jsonb := '{}'::jsonb;
  v_left    text[] := '{}';
  -- Erased outright: accounts, marketing and settings (Remove for good's list).
  c_erase constant text[] := array[
    'store_payment_accounts', 'store_shipping_accounts', 'store_meta_accounts', 'store_whatsapp',
    'meta_capi_events', 'cart_reminders', 'offer_sends', 'message_templates', 'review_ask_skips',
    'ai_searches', 'store_views', 'store_message_settings', 'store_expenses', 'store_sales_goals',
    'ads_testers', 'pin_attempts'];
  -- Never changed: permanent ledgers and logs, and the domain tables (handled above).
  c_stay constant text[] := array[
    'stores', 'shipment_attempts', 'review_audit', 'store_domains', 'store_domain_events',
    'store_domain_challenges', 'store_domain_reconcile', 'sales_leads'];
begin
  perform public.admin_require('delete');
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'write a reason' using errcode = '22023';
  end if;
  if p_confirm is distinct from p_slug then
    raise exception 'type the shop link to confirm' using errcode = '22023';
  end if;
  select s.slug, s.config, s.admin_status into v_s from public.stores s where s.slug = p_slug for update;
  if not found then
    raise exception 'store not found' using errcode = 'P0002';
  end if;
  if v_s.config ? 'formerSlug' or (v_s.config ? 'purgedAt' and v_s.slug like 'removed-%') then
    return jsonb_build_object('already', true);
  end if;
  if public.admin_autopay_on(v_s.config)
     and coalesce(v_s.config->>'planExpiresAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}'
     and (v_s.config->>'planExpiresAt')::timestamptz > now() then
    raise exception 'this shop still pays by auto-pay: stop the Razorpay subscription first' using errcode = 'P0001';
  end if;
  if to_regclass('public.store_domains') is not null and exists (
       select 1 from public.store_domains d where d.store_slug = p_slug and d.status not in ('disconnected', 'expired')) then
    raise exception 'this shop still has its own web address: disconnect it first' using errcode = 'P0001';
  end if;

  -- 1. Erase accounts, marketing and settings.
  foreach v_t in array c_erase loop
    if (select c.relkind from pg_class c where c.oid = to_regclass('public.' || v_t)) is distinct from 'r' then
      continue;
    end if;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_t and column_name = 'store_slug') then
      execute format('delete from public.%I where store_slug = $1', v_t) using p_slug;
    elsif exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_t and column_name = 'slug') then
      execute format('delete from public.%I where slug = $1', v_t) using p_slug;
    else
      continue;
    end if;
    get diagnostics v_n = row_count;
    if v_n > 0 then v_removed := v_removed || jsonb_build_object(v_t, v_n); end if;
  end loop;

  -- The CRM lead: unlinked, so the owner's next sign-up is a new shop on it.
  update public.sales_leads set store_slug = null where store_slug = p_slug;

  -- 2. Can the row go? Not if the shop ever had its own domain.
  v_freed := not exists (select 1 from public.store_domains d where d.store_slug = p_slug)
         and not exists (select 1 from public.store_domain_events e where e.store_slug = p_slug)
         and not exists (select 1 from public.store_domain_challenges c where c.store_slug = p_slug);

  if v_freed then
    -- A hidden row for the kept records, then move every one of them to it.
    v_tomb := 'removed-' || substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 10);
    insert into public.stores (slug, config, pin, admin_status, admin_status_at)
    values (v_tomb,
            jsonb_build_object('slug', v_tomb, 'businessName', 'Removed shop', 'plan', 'free', 'purgedAt', now(),
                               'formerSlug', p_slug, 'formerName', v_s.config->>'businessName'),
            encode(sha256(convert_to(gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'),
            'deleted', now());
    for v_t in
      select c.table_name::text from information_schema.columns c
        join pg_class k on k.oid = to_regclass('public.' || quote_ident(c.table_name)) and k.relkind = 'r'
       where c.table_schema = 'public' and c.column_name = 'store_slug' and c.table_name <> all (c_stay)
       order by 1
    loop
      execute format('update public.%I set store_slug = $2 where store_slug = $1', v_t) using p_slug, v_tomb;
      get diagnostics v_n = row_count;
      if v_n > 0 then v_moved := v_moved || jsonb_build_object(v_t, v_n); end if;
      -- A trigger that quietly kept the old link would leave the records with a
      -- new shop of the same name: then nothing happens at all.
      execute format('select count(*) from public.%I where store_slug = $1', v_t) into v_n using p_slug;
      if v_n > 0 then v_left := v_left || v_t; end if;
    end loop;
    if cardinality(v_left) > 0 then
      raise exception 'could not move the kept records of %: %', p_slug, array_to_string(v_left, ', ') using errcode = 'P0001';
    end if;
    delete from public.stores where slug = p_slug;
  else
    -- Erased in place; the link stays taken (domain records point at it).
    update public.stores
       set config = jsonb_build_object('slug', p_slug, 'businessName', 'Removed shop', 'plan', 'free', 'purgedAt', now(),
                                       'formerName', v_s.config->>'businessName'),
           pin = encode(sha256(convert_to(gen_random_uuid()::text || clock_timestamp()::text, 'UTF8')), 'hex'),
           admin_status = 'deleted', admin_status_at = now(), updated_at = now()
     where slug = p_slug;
  end if;

  perform public.admin_log('deleted_for_good', 'store', p_slug,
                           jsonb_build_object('name', v_s.config->>'businessName', 'status', coalesce(v_s.admin_status, 'open'),
                                              'products', coalesce(jsonb_array_length(case when jsonb_typeof(v_s.config->'products') = 'array' then v_s.config->'products' end), 0)),
                           jsonb_build_object('link_freed', v_freed, 'kept_as', v_tomb, 'moved', v_moved, 'removed', v_removed), p_reason);
  return jsonb_build_object('already', false, 'link_freed', v_freed, 'kept_as', v_tomb, 'moved', v_moved, 'removed', v_removed);
end;
$fn$;

revoke all on function public.admin_delete_store_now(text, text, text) from public, anon;
grant execute on function public.admin_delete_store_now(text, text, text) to authenticated;

commit;
