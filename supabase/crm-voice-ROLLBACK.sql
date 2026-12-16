-- ===========================================================================
--  Undo crm-voice-forward.sql.
--
--  KEEPS the call history (sales_calls) and every lead that came from a call:
--  those leads stay, as source 'manual' with the detail 'Called the office
--  number'. Redeploy the previous site first, or the Calls page shows an error.
-- ===========================================================================
begin;

drop function if exists public.sales_voice_state();
drop function if exists public.sales_call_ok(uuid);
drop function if exists public.sales_call_link(uuid, uuid);
drop function if exists public.sales_call_event(text, text, jsonb);
drop function if exists public.sales_voice_int(text);
drop function if exists public.sales_voice_time(text);
drop table if exists public.sales_voice_events;

delete from public.sales_settings where key = 'voice';
alter table public.sales_settings drop constraint if exists sales_settings_key_check;
alter table public.sales_settings add constraint sales_settings_key_check
  check (key in ('auto_assign', 'policies', 'incentive', 'lead_sources', 'ad_spend', 'score', 'work', 'training', 'reports'));
drop index if exists public.sales_staff_voice_member_key;
alter table public.sales_staff drop column if exists voice_member_id;

alter table public.sales_leads drop column if exists call_ok_at;
alter table public.sales_leads drop column if exists call_ok_by;
update public.sales_leads set source = 'manual' where source = 'incoming_call';
alter table public.sales_leads drop constraint if exists sales_leads_source_check;
alter table public.sales_leads add constraint sales_leads_source_check check (source in (
  'manual', 'field', 'calling_list', 'referral', 'walk_in', 'import', 'hub',
  'signup', 'pending_signup', 'facebook', 'instagram', 'google', 'whatsapp', 'website'));

commit;
