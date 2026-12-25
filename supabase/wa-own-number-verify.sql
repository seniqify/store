-- ===========================================================================
--  CHECK of wa-own-number-forward.sql. Reads only. Every line must say PASS.
-- ===========================================================================
with fns as (
  select p.proname, p.oid, pg_get_functiondef(p.oid) as def from pg_proc p where p.pronamespace = 'public'::regnamespace
), browser as (
  select unnest(array['wa_state', 'wa_chat_list', 'wa_chat_get', 'wa_mark_read', 'wa_set_quick', 'wa_set_auto', 'wa_template_list',
                      'wa_campaign_list', 'wa_campaign_get', 'wa_campaign_stop', 'wa_groups', 'wa_open_link']) as f
), checks(n, what, ok) as (
  values
  ('W1', 'the ten tables are there, locked, and nothing is granted to the browser',
    (select count(*) = 10 and bool_and(c.relrowsecurity) and not bool_or(has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete'))
       from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and c.relname in ('wa_config', 'wa_accounts', 'wa_chats', 'wa_messages', 'wa_late', 'wa_templates', 'wa_campaigns', 'wa_campaign_people', 'wa_auto_sends', 'wa_inbox'))),
  ('W2', 'the browser may call the twelve screen functions and no other',
    (select bool_and(has_function_privilege('anon', f.oid, 'execute') = (f.proname in (select b.f from browser b))) and count(*) filter (where f.proname in (select b.f from browser b)) = 12
       from fns f where f.proname like 'wa\_%')),
  ('W3', 'every screen function asks for the PIN (the button in a message has its own token)',
    (select bool_and(position('verify_store_pin(p_slug, p_hashed_pin)' in f.def) > 0) from fns f where f.proname in (select b.f from browser b where b.f <> 'wa_open_link'))),
  ('W4', 'no Coins for a message from the shop''s own number: the five functions know it, once each',
    (select count(*) = 5 from fns f where (f.proname in ('wallet_debit', 'order_message_claim') and position('wa_auto_cover' in f.def) > 0)
                                       or (f.proname in ('cart_reminders_due', 'ship_updates_due', 'review_asks_due') and position('wa_own_ready' in f.def) > 0))),
  ('W5', 'those five are still for the server only',
    (select not bool_or(has_function_privilege('anon', f.oid, 'execute') or has_function_privilege('authenticated', f.oid, 'execute'))
       from fns f where f.proname in ('wallet_debit', 'order_message_claim', 'cart_reminders_due', 'ship_updates_due', 'review_asks_due'))),
  ('W6', 'every new function has a fixed search path',
    (select bool_and(coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=%') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'wa\_%')),
  ('W7', 'the timer has its secret', exists (select 1 from public.automation_secrets s where s.name = 'wa-runner' and length(s.secret) >= 32)),
  ('W8', 'a shop with no number pays Coins as before',
    (select not public.wa_own_ready('no-such-shop', 'order') and not public.wa_auto_cover('no-such-shop', 'cart_reminder:x')))
)
select n, case when ok then 'PASS' else 'FAIL' end as result, what from checks order by n;
