-- ===========================================================================
--  PocketLink Sales CRM  --  PHONE CALLS (Agentive voice)
--
--  Founder, 2026-12-16: connect Agentive's phone system to the CRM, so people
--  who call become leads here and the team calls from the CRM.
--
--    sales_calls         one row per call, in or out: who, when, how it ended,
--                        talk time, whether there is a recording
--    sales_voice_events  ids of the events already handled (Agentive retries)
--    sales_call_event()  takes one signed event from the agentive-webhook
--                        function. A call from a number nobody knows becomes a
--                        lead ("Called us"), given to whoever picked it up, else
--                        by the auto-assign rules. A missed call from a lead
--                        puts it at the top of its owner's queue.
--    sales_call_link()   joins the result the caller picked to the phone call,
--                        and takes the talk time from the phone system
--    sales_call_ok()     "they asked us to call": Agentive allows no cold calls,
--                        so leads the team added themselves need this once
--    sales_voice_state() is calling on, and can I make calls
--
--  Nothing changes for anyone until a manager of every department switches
--  Calling on in CRM Settings (sales_settings 'voice').
--  Safe to run again. Undo: crm-voice-ROLLBACK.sql
-- ===========================================================================
begin;

-- 1. "Called us" is a lead source ------------------------------------------------
alter table public.sales_leads drop constraint if exists sales_leads_source_check;
alter table public.sales_leads add constraint sales_leads_source_check check (source in (
  'manual', 'field', 'calling_list', 'referral', 'walk_in', 'import', 'hub',
  'signup', 'pending_signup', 'facebook', 'instagram', 'google', 'whatsapp', 'website', 'incoming_call'));

alter table public.sales_leads add column if not exists call_ok_at timestamptz;
alter table public.sales_leads add column if not exists call_ok_by uuid;
comment on column public.sales_leads.call_ok_at is 'When the team ticked "they asked us to call" (phone system rule: no cold calls).';

-- The "Calling" switch is kept with the team's other settings.
alter table public.sales_settings drop constraint if exists sales_settings_key_check;
alter table public.sales_settings add constraint sales_settings_key_check
  check (key in ('auto_assign', 'policies', 'incentive', 'lead_sources', 'ad_spend', 'score', 'work', 'training', 'reports', 'voice'));

-- 2. Who is who in the phone system ----------------------------------------------
alter table public.sales_staff add column if not exists voice_member_id bigint;
create unique index if not exists sales_staff_voice_member_key on public.sales_staff (voice_member_id) where voice_member_id is not null;
comment on column public.sales_staff.voice_member_id is 'Team member id in Agentive. Set by the sales-call function only.';

-- 3. Calls -------------------------------------------------------------------------
create table if not exists public.sales_calls (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  c2c_id        text unique check (c2c_id is null or length(c2c_id) <= 80),
  call_id       text unique check (call_id is null or length(call_id) <= 80),
  lead_id       uuid references public.sales_leads (id) on delete set null,
  staff_id      uuid references public.sales_staff (user_id) on delete set null,
  activity_id   uuid references public.sales_activities (id) on delete set null,
  direction     text not null check (direction in ('in', 'out')),
  phone         text check (phone is null or length(phone) <= 20),
  state         text not null default 'ringing_us' check (state in ('ringing_us', 'ringing_them', 'talking', 'ended')),
  outcome       text check (outcome is null or length(outcome) <= 40),
  detail        text check (detail is null or length(detail) <= 60),
  handled_by    text check (handled_by is null or length(handled_by) <= 80),
  started_at    timestamptz not null default now(),
  answered_at   timestamptz,
  ended_at      timestamptz,
  talk_sec      integer not null default 0 check (talk_sec >= 0),
  has_recording boolean not null default false,
  recording_until timestamptz,
  saved         jsonb check (saved is null or length(saved::text) <= 3000),
  seq           bigint not null default -1,
  version       bigint not null default -1
);
create index if not exists sales_calls_lead_idx on public.sales_calls (lead_id, started_at desc);
create index if not exists sales_calls_staff_idx on public.sales_calls (staff_id, started_at desc);
create index if not exists sales_calls_started_idx on public.sales_calls (started_at desc);

alter table public.sales_calls enable row level security;
revoke all on public.sales_calls from public, anon, authenticated;
grant select on public.sales_calls to authenticated;

-- Your own calls, calls on a lead you can see, and for a manager the calls
-- nobody's lead claimed. Writing is only through the functions below.
drop policy if exists sales_calls_read on public.sales_calls;
create policy sales_calls_read on public.sales_calls
  for select to authenticated
  using ((select public.sales_is_wide_manager())
         or (public.sales_is_staff() and staff_id = auth.uid())
         or (lead_id is not null and exists (select 1 from public.sales_leads l where l.id = sales_calls.lead_id))
         or (lead_id is null and staff_id is null and public.sales_is_manager())
         or public.sales_manages(staff_id));

create table if not exists public.sales_voice_events (
  event_id    text primary key check (length(event_id) <= 120),
  kind        text,
  received_at timestamptz not null default now()
);
create index if not exists sales_voice_events_received_idx on public.sales_voice_events (received_at);
alter table public.sales_voice_events enable row level security;
revoke all on public.sales_voice_events from public, anon, authenticated;

-- 4. One event in --------------------------------------------------------------------
create or replace function public.sales_voice_time(p text)
returns timestamptz
language plpgsql
stable
set search_path = public, pg_temp
as $fn$
begin
  return nullif(btrim(coalesce(p, '')), '')::timestamptz;
exception when others then
  return null;
end;
$fn$;

create or replace function public.sales_voice_int(p text)
returns bigint
language sql
immutable
set search_path = public, pg_temp
as $fn$ select case when coalesce(p, '') ~ '^[0-9]{1,15}(\.[0-9]+)?$' then floor(p::numeric)::bigint end $fn$;

create or replace function public.sales_call_event(p_event text, p_kind text, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  d         jsonb := p_data;
  v_obj     text;
  v_c2c     text;
  v_call    text;
  v_row     public.sales_calls%rowtype;
  v_p10     text;
  v_dir     text;
  v_staff   record;
  v_lead    record;
  v_lead_id uuid;
  v_new     boolean := false;
  v_made    boolean := false;
  v_was     text;
  v_status  text;
  v_detail  text;
  v_n       bigint;
  v_at      timestamptz;
  v_pick    uuid;
  v_note    text;
  v_said    text;
begin
  if jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'no data' using errcode = '22023';
  end if;
  if coalesce(length(p_event), 0) between 1 and 120 then
    insert into public.sales_voice_events (event_id, kind) values (p_event, left(p_kind, 60)) on conflict do nothing;
    if not found then
      return jsonb_build_object('result', 'duplicate');
    end if;
  end if;

  -- The recording event carries the whole call inside it.
  v_obj := d->>'object';
  if v_obj = 'recording' then
    if jsonb_typeof(d->'call') = 'object' then
      d := (d->'call') || jsonb_build_object('recording_available', true,
             'recording', jsonb_build_object('expires_at', coalesce(d->>'expires_at', d->'call'->'recording'->>'expires_at')));
    else
      update public.sales_calls c set has_recording = true, recording_until = public.sales_voice_time(d->>'expires_at'), updated_at = now()
       where c.call_id = d->>'call_id' or c.c2c_id = d->>'unique_id';
      return jsonb_build_object('result', case when found then 'recording' else 'unknown_call' end);
    end if;
    v_obj := 'call';
  end if;
  if v_obj not in ('call', 'click_to_call') then
    return jsonb_build_object('result', 'ignored');
  end if;

  -- Which call is this? A call made from the CRM is known by its c2c id. A part
  -- of it moved into a call menu has that id too, but is a call of its own.
  if v_obj = 'click_to_call' then
    v_c2c := left(d->>'id', 80);
    v_call := left(d->>'call_id', 80);
  else
    v_call := left(coalesce(d->>'call_id', d->>'unique_id'), 80);
    if d->>'click_to_call_id' is not null and d->>'unique_id' = d->>'click_to_call_id' then
      v_c2c := left(d->>'click_to_call_id', 80);
    end if;
  end if;
  if v_c2c is null and v_call is null then
    return jsonb_build_object('result', 'ignored');
  end if;
  -- Other kinds of call (campaigns, codes) are not the team's.
  if v_obj = 'call' and v_c2c is null and (d->>'campaign_id' is not null or coalesce(d->>'campaign_type', '') <> '' or d->>'agent_id' is not null) then
    return jsonb_build_object('result', 'ignored');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('voice:' || coalesce(v_c2c, v_call), 0));
  if v_c2c is not null then
    select * into v_row from public.sales_calls c where c.c2c_id = v_c2c for update;
  else
    select * into v_row from public.sales_calls c where c.call_id = v_call for update;
  end if;

  v_dir := case when v_obj = 'click_to_call' then 'out' when d->>'direction' = 'inbound' then 'in' else 'out' end;
  v_p10 := right(regexp_replace(coalesce(case when v_obj = 'click_to_call' then d->>'to_number' else coalesce(d->>'customer_number', case when v_dir = 'in' then d->>'from_number' else d->>'to_number' end) end, ''), '[^0-9]', '', 'g'), 10);

  -- Who of ours: the member on the call.
  select s.user_id, s.name, s.role into v_staff
    from public.sales_staff s
   where s.voice_member_id = public.sales_voice_int(d->'member'->>'id') and s.deleted_at is null;

  if v_row.id is null then
    -- A colleague calling a colleague is not a lead.
    if jsonb_typeof(d->'customer_member') = 'object' then
      return jsonb_build_object('result', 'internal');
    end if;
    if v_obj = 'click_to_call' and coalesce(d->>'reference_id', '') ~ '^lead-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      select l.id into v_lead_id from public.sales_leads l where l.id = substr(d->>'reference_id', 6)::uuid;
    end if;
    if v_lead_id is null and v_p10 ~ '^[0-9]{10}$' then
      select l.id into v_lead_id from public.sales_leads l where l.phone = v_p10;
    end if;
    insert into public.sales_calls (c2c_id, call_id, lead_id, staff_id, direction, phone, started_at)
    values (v_c2c, v_call, v_lead_id, v_staff.user_id, v_dir, nullif(v_p10, ''),
            coalesce(public.sales_voice_time(coalesce(d->>'started_at', d->>'created_at_utc', d->>'created_at')), now()))
    returning * into v_row;
    v_new := true;
  end if;
  v_was := v_row.state;

  if v_obj = 'click_to_call' then
    v_n := coalesce(public.sales_voice_int(d->>'sequence'), 0);
    if v_n >= v_row.seq then
      update public.sales_calls c
         set seq         = v_n,
             call_id     = coalesce(c.call_id, v_call),
             staff_id    = coalesce(v_staff.user_id, c.staff_id),
             handled_by  = coalesce(left(d->'member'->>'name', 80), c.handled_by),
             state       = case when coalesce(d->>'active', 'true') = 'false' then 'ended'
                                when d->>'state' = 'in_progress' then 'talking'
                                when d->>'state' in ('member_answered', 'customer_ringing') then 'ringing_them'
                                else 'ringing_us' end,
             outcome     = case when coalesce(d->>'active', 'true') = 'false' then left(d->>'outcome', 40) end,
             detail      = left(d->>'end_reason', 60),
             answered_at = coalesce(public.sales_voice_time(d->>'customer_answered_at'), c.answered_at),
             ended_at    = case when coalesce(d->>'active', 'true') = 'false' then coalesce(public.sales_voice_time(d->>'ended_at'), now()) end,
             talk_sec    = coalesce(public.sales_voice_int(d->>'duration_sec'), c.talk_sec)::integer,
             saved       = case when jsonb_typeof(d->'disposition') = 'object' and length((d->'disposition')::text) <= 3000 then d->'disposition' else c.saved end,
             updated_at  = now()
       where c.id = v_row.id returning * into v_row;
    end if;
  elsif v_c2c is not null then
    -- The call record behind a CRM call: only its id. How it ended comes from
    -- the click to call itself.
    update public.sales_calls c set call_id = coalesce(c.call_id, v_call), updated_at = now() where c.id = v_row.id returning * into v_row;
  else
    v_n := coalesce(public.sales_voice_int(d->>'version'), 0);
    if v_n >= v_row.version then
      v_status := d->>'status';
      v_detail := d->>'end_detail';
      update public.sales_calls c
         set version     = v_n,
             staff_id    = coalesce(v_staff.user_id, c.staff_id),
             handled_by  = coalesce(left(d->'member'->>'name', 80), c.handled_by),
             state       = case when v_status in ('completed', 'missed', 'failed') then 'ended'
                                when v_status = 'in_progress' then 'talking'
                                when c.state = 'ended' then 'ended'
                                else case when v_dir = 'in' then 'ringing_us' else 'ringing_them' end end,
             outcome     = case when v_status = 'completed' then 'completed'
                                when v_status = 'failed' then 'failed'
                                when v_status = 'missed' then case when v_dir = 'in' then 'missed'
                                  when v_detail in ('customer_busy', 'customer_rejected', 'customer_unreachable') then v_detail
                                  when v_detail in ('member_canceled', 'ended_before_answer', 'canceled') then 'canceled'
                                  else 'customer_no_answer' end
                                else c.outcome end,
             detail      = coalesce(left(v_detail, 60), c.detail),
             answered_at = coalesce(public.sales_voice_time(d->>'answered_at'), c.answered_at),
             ended_at    = coalesce(public.sales_voice_time(d->>'ended_at'), case when v_status in ('completed', 'missed', 'failed') then coalesce(c.ended_at, now()) end),
             talk_sec    = coalesce(public.sales_voice_int(d->>'talk_sec'), case when v_status = 'completed' then public.sales_voice_int(d->>'duration_sec') end, c.talk_sec)::integer,
             saved       = case when jsonb_typeof(d->'disposition') = 'object' and length((d->'disposition')::text) <= 3000 then d->'disposition' else c.saved end,
             updated_at  = now()
       where c.id = v_row.id returning * into v_row;
    end if;
  end if;

  if coalesce(d->>'recording_available', 'false') = 'true' then
    update public.sales_calls c set has_recording = true, recording_until = coalesce(public.sales_voice_time(d->'recording'->>'expires_at'), c.recording_until), updated_at = now()
     where c.id = v_row.id returning * into v_row;
  end if;

  -- Someone called us and the call just ended: a lead, or a nudge on their lead.
  if v_row.direction = 'in' and v_row.state = 'ended' and (v_new or v_was <> 'ended') and coalesce(v_row.phone, '') ~ '^[6-9][0-9]{9}$'
     and not exists (select 1 from public.sales_staff s where right(regexp_replace(coalesce(s.phone, ''), '[^0-9]', '', 'g'), 10) = v_row.phone and s.deleted_at is null) then
    v_at := public.sales_callable_at(now());
    v_said := case when v_row.outcome = 'completed'
                   then 'Called us' || coalesce(', spoke with ' || v_row.handled_by, '') || ' · ' || case when v_row.talk_sec >= 60 then (v_row.talk_sec / 60) || ' min ' else '' end || (v_row.talk_sec % 60) || ' sec'
                   else 'Called us, nobody answered' end;
    v_note := case when v_row.outcome = 'completed' then 'Called us · save how it went' else 'Missed call from them · call back now' end;

    select l.* into v_lead from public.sales_leads l where l.phone = v_row.phone for update;
    if found then
      v_lead_id := v_lead.id;
      if v_lead.stage <> 'won' then
        update public.sales_leads l
           set heat           = 'hot',
               stage          = case when l.stage = 'lost' then 'new' else l.stage end,
               next_action_at = least(coalesce(l.next_action_at, v_at), v_at),
               next_action    = v_note
         where l.id = v_lead_id;
      end if;
    else
      insert into public.sales_leads (shop_name, phone, source, source_detail, heat, next_action_at, next_action)
      values ('Caller ' || v_row.phone, v_row.phone, 'incoming_call', 'Called the office number', 'hot', v_at, v_note)
      returning id into v_lead_id;
      v_made := true;
    end if;
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (v_lead_id, null, 'system', 'called_us', v_said);

    if v_made or v_lead.assigned_to is null then
      -- Whoever picked it up keeps it; a missed one goes by the auto-assign rules.
      select s.user_id into v_pick from public.sales_staff s where s.user_id = v_row.staff_id and s.active and s.role in ('caller', 'field') and v_row.outcome = 'completed';
      if v_pick is not null then
        v_note := 'Picked up their call';
      else
        v_pick := public.sales_pick_owner(case when v_made then null else concat_ws(' ', v_lead.city, v_lead.area) end);
        v_note := 'Given out by the auto-assign rules';
      end if;
      if v_pick is not null then
        update public.sales_leads set assigned_to = v_pick where id = v_lead_id;
        insert into public.sales_activities (lead_id, staff_id, kind, outcome, note) values (v_lead_id, null, 'assign', v_pick::text, v_note);
      end if;
    end if;
    update public.sales_calls c set lead_id = v_lead_id where c.id = v_row.id;
  end if;

  delete from public.sales_voice_events e where e.received_at < now() - interval '30 days';
  return jsonb_build_object('result', 'ok', 'id', v_row.id, 'state', v_row.state, 'lead_id', coalesce(v_lead_id, v_row.lead_id), 'new_lead', v_made);
end;
$fn$;

-- 5. From the CRM screens ---------------------------------------------------------------
-- The result the caller saved, joined to the phone call it was about.
create or replace function public.sales_call_link(p_call uuid, p_activity uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
declare
  c record;
begin
  if not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  select k.* into c from public.sales_calls k where k.id = p_call and k.activity_id is null and k.lead_id is not null
     and (k.staff_id = auth.uid() or k.direction = 'in') and k.started_at > now() - interval '2 days' for update;
  if not found then
    return false;
  end if;
  update public.sales_activities a
     set duration_sec = case when c.talk_sec > 0 then least(c.talk_sec, 86400) else a.duration_sec end
   where a.id = p_activity and a.staff_id = auth.uid() and a.kind = 'call' and a.lead_id = c.lead_id;
  if not found then
    return false;
  end if;
  update public.sales_calls set activity_id = p_activity, updated_at = now() where id = p_call;
  return true;
end;
$fn$;

-- "They asked us to call": for leads the team met or added by hand.
create or replace function public.sales_call_ok(p_lead uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $fn$
begin
  if not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  update public.sales_leads l set call_ok_at = now(), call_ok_by = auth.uid()
   where l.id = p_lead and l.source in ('field', 'walk_in', 'referral', 'manual') and l.call_ok_at is null
     and (l.assigned_to = auth.uid() or public.sales_manages_lead(l.assigned_to, l.created_by, l.verified_by));
  if found then
    insert into public.sales_activities (lead_id, staff_id, kind, outcome, note)
    values (p_lead, null, 'system', 'call_ok', 'They asked us to call · ticked by ' || coalesce((select s.name from public.sales_staff s where s.user_id = auth.uid()), 'the team'));
  end if;
end;
$fn$;

-- Is calling on, and can I make calls?
create or replace function public.sales_voice_state()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select case when public.sales_is_staff() then jsonb_build_object(
    'on', coalesce((select st.value->>'on' = 'true' from public.sales_settings st where st.key = 'voice'), false),
    'me', exists (select 1 from public.sales_staff s where s.user_id = auth.uid() and s.active and s.voice_member_id is not null))
  else jsonb_build_object('on', false, 'me', false) end
$fn$;

revoke all on function public.sales_voice_time(text) from public, anon, authenticated;
revoke all on function public.sales_voice_int(text) from public, anon, authenticated;
revoke all on function public.sales_call_event(text, text, jsonb) from public, anon, authenticated;
revoke all on function public.sales_call_link(uuid, uuid) from public, anon;
revoke all on function public.sales_call_ok(uuid) from public, anon;
revoke all on function public.sales_voice_state() from public, anon;
grant execute on function public.sales_call_event(text, text, jsonb) to service_role;
grant execute on function public.sales_call_link(uuid, uuid) to authenticated;
grant execute on function public.sales_call_ok(uuid) to authenticated;
grant execute on function public.sales_voice_state() to authenticated;
grant select, insert, update, delete on public.sales_calls to service_role;
grant select, insert, delete on public.sales_voice_events to service_role;

commit;
