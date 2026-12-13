-- ===========================================================================
--  Sales CRM: training v3  --  FORWARD
--
--  The founder (2026-12-03): "the training sections are very general. I want
--  deep 5 modules, each module with its own test of 10 questions, and after
--  passing these 5 modules a last exam with a mix of all the questions, like a
--  final exam." Mockup: claude.ai/artifact/EfqGGjjiYHgsKVRR3Smg2k (row 3).
--
--    each role          5 modules (sales_training_track), lessons in the app
--                       (src/crm/crmTraining.js COURSE); reading is saved in
--                       sales_training as before
--    module test        10 questions from the module's bank of 20 (for the
--                       person's role), pass 8 of 10 (settings training
--                       pass_pct, 80). Opens only when the module before it
--                       is passed. Not passed: next try after 1 hour, with a
--                       new mix. 60 minutes to hand in.
--    final exam         after all 5 module tests: 25 questions, 5 from each
--                       module, mixed; 30 minutes (2 minutes' grace); pass
--                       20 of 25. Not passed: try again the next day (India
--                       time). Passing sets qualified_at, which opens their
--                       work as the old exam did; the manager signs them off.
--    answers            only in this database: graded here, and the right
--                       answer of a missed question is shown only after the
--                       person hands in.
--
--  The old exam (sales_exam_*) stays in place but the app no longer uses it;
--  people who passed it keep qualified_at.
--
--  Order: this -> crm-training-v3-verify.sql. Undo: crm-training-v3-ROLLBACK.sql.
--  Safe to run twice (the question bank is upserted).
-- ===========================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. The question bank (no access from the app; only the functions below)
-- ---------------------------------------------------------------------------
create table if not exists public.sales_quiz_questions (
  id        text primary key check (id ~ '^[a-z0-9_]{2,40}-[0-9]{2}$'),
  module    text not null check (module ~ '^[a-z0-9_]{2,40}$'),
  roles     text[] not null default array['caller', 'field', 'ads']::text[],
  lesson    text check (lesson is null or lesson ~ '^[a-z0-9_]{2,40}$'),
  question  text not null check (length(question) between 5 and 400),
  options   jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 5),
  answer    smallint not null,
  why       text check (why is null or length(why) <= 400),
  active    boolean not null default true,
  constraint sales_quiz_answer_in_range check (answer >= 0 and answer < jsonb_array_length(options))
);
alter table public.sales_quiz_questions enable row level security;
revoke all on public.sales_quiz_questions from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Attempts: the person and managers can read; only the functions write
-- ---------------------------------------------------------------------------
create table if not exists public.sales_quiz_attempts (
  id            uuid primary key default gen_random_uuid(),
  staff_id      uuid not null references public.sales_staff (user_id) on delete cascade,
  kind          text not null check (kind in ('module', 'final')),
  module        text,
  started_at    timestamptz not null default now(),
  deadline      timestamptz not null,
  question_ids  text[] not null,
  answers       jsonb,
  score         integer,
  total         integer,
  passed        boolean,
  submitted_at  timestamptz,
  constraint sales_quiz_attempt_module check ((kind = 'module') = (module is not null))
);
create index if not exists sales_quiz_attempts_staff_idx on public.sales_quiz_attempts (staff_id, kind, module, started_at desc);
alter table public.sales_quiz_attempts enable row level security;
revoke all on public.sales_quiz_attempts from public, anon, authenticated;
grant select on public.sales_quiz_attempts to authenticated;
drop policy if exists sales_quiz_attempts_read on public.sales_quiz_attempts;
create policy sales_quiz_attempts_read on public.sales_quiz_attempts
  for select to authenticated using (public.sales_is_manager() or staff_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. Each role's 5 modules, in order (the app's COURSE_TRACKS must match)
-- ---------------------------------------------------------------------------
create or replace function public.sales_training_track(p_role text)
returns text[]
language sql
immutable
set search_path = public, pg_temp
as $fn$
  select case p_role
    when 'caller' then array['m_product', 'm_day', 'm_first_call', 'm_close', 'm_after']
    when 'field'  then array['m_product', 'm_day', 'm_counter', 'm_close', 'm_after']
    when 'ads'    then array['m_product', 'm_ads_sources', 'm_ads_check', 'm_ads_quality', 'm_ads_rules']
    else array[]::text[]
  end
$fn$;

create or replace function public.sales_quiz_passed(p_staff uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select exists (select 1 from public.sales_quiz_attempts a
                  where a.staff_id = p_staff and a.kind = 'module' and a.module = p_module and a.passed)
$fn$;

create or replace function public.sales_quiz_pass_pct()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select coalesce((select case when jsonb_typeof(st.value->'pass_pct') = 'number'
                                then least(greatest((st.value->>'pass_pct')::numeric, 50), 100)::integer end
                     from public.sales_settings st where st.key = 'training'), 80)
$fn$;

-- The questions of an attempt, without their answers.
create or replace function public.sales_quiz_paper(p_attempt uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $fn$
  select jsonb_build_object(
    'attempt_id', a.id, 'kind', a.kind, 'module', a.module, 'started_at', a.started_at, 'deadline', a.deadline,
    'pass_pct', public.sales_quiz_pass_pct(),
    'questions', (select jsonb_agg(jsonb_build_object('id', q.id, 'module', q.module, 'lesson', q.lesson,
                                                      'question', q.question, 'options', q.options)
                                   order by array_position(a.question_ids, q.id))
                    from public.sales_quiz_questions q where q.id = any (a.question_ids)))
    from public.sales_quiz_attempts a where a.id = p_attempt
$fn$;

-- ---------------------------------------------------------------------------
-- 4. A module test
-- ---------------------------------------------------------------------------
create or replace function public.sales_quiz_start(p_module text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_role  text;
  v_track text[];
  v_pos   integer;
  v_id    uuid;
  v_last  timestamptz;
  v_ids   text[];
begin
  if auth.uid() is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  select s.role into v_role from public.sales_staff s where s.user_id = auth.uid();
  v_track := public.sales_training_track(v_role);
  v_pos := array_position(v_track, p_module);
  if v_pos is null then
    raise exception 'this module is not in your training' using errcode = '22023';
  end if;
  if v_pos > 1 and not public.sales_quiz_passed(auth.uid(), v_track[v_pos - 1]) then
    raise exception 'pass the test of the module before this one first' using errcode = 'P0001';
  end if;
  -- An unfinished try is continued with the same questions.
  select a.id into v_id from public.sales_quiz_attempts a
   where a.staff_id = auth.uid() and a.kind = 'module' and a.module = p_module
     and a.submitted_at is null and a.deadline > now()
   order by a.started_at desc limit 1;
  if v_id is null then
    select max(a.submitted_at) into v_last from public.sales_quiz_attempts a
     where a.staff_id = auth.uid() and a.kind = 'module' and a.module = p_module and a.submitted_at is not null and not a.passed;
    if v_last is not null and v_last > now() - interval '1 hour' then
      raise exception 'next try at %', to_char((v_last + interval '1 hour') at time zone 'Asia/Kolkata', 'FMHH12:MI am')
        using errcode = 'P0001';
    end if;
    select array_agg(x.id) into v_ids from (
      select q.id from public.sales_quiz_questions q
       where q.active and q.module = p_module and v_role = any (q.roles)
       order by random() limit 10) x;
    if coalesce(cardinality(v_ids), 0) < 5 then
      raise exception 'this test is not ready yet' using errcode = 'P0001';
    end if;
    insert into public.sales_quiz_attempts (staff_id, kind, module, deadline, question_ids)
    values (auth.uid(), 'module', p_module, now() + interval '60 minutes', v_ids)
    returning id into v_id;
  end if;
  return public.sales_quiz_paper(v_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. The final exam
-- ---------------------------------------------------------------------------
create or replace function public.sales_final_start()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_role  text;
  v_track text[];
  v_m     text;
  v_id    uuid;
  v_ids   text[];
begin
  if auth.uid() is null or not public.sales_is_staff() then
    raise exception 'not on the sales team' using errcode = '42501';
  end if;
  select s.role into v_role from public.sales_staff s where s.user_id = auth.uid();
  v_track := public.sales_training_track(v_role);
  if cardinality(v_track) = 0 then
    raise exception 'there is no final exam for your role' using errcode = '22023';
  end if;
  foreach v_m in array v_track loop
    if not public.sales_quiz_passed(auth.uid(), v_m) then
      raise exception 'pass all 5 module tests first' using errcode = 'P0001';
    end if;
  end loop;
  select a.id into v_id from public.sales_quiz_attempts a
   where a.staff_id = auth.uid() and a.kind = 'final' and a.submitted_at is null and a.deadline > now()
   order by a.started_at desc limit 1;
  if v_id is null then
    if exists (select 1 from public.sales_quiz_attempts a
                where a.staff_id = auth.uid() and a.kind = 'final' and a.submitted_at is not null and not a.passed
                  and (a.submitted_at at time zone 'Asia/Kolkata')::date = public.sales_today()) then
      raise exception 'try the final exam again tomorrow' using errcode = 'P0001';
    end if;
    select array_agg(x.id order by random()) into v_ids from (
      select q.id, row_number() over (partition by q.module order by random()) as n
        from public.sales_quiz_questions q
       where q.active and q.module = any (v_track) and v_role = any (q.roles)) x
     where x.n <= 5;
    if coalesce(cardinality(v_ids), 0) < 10 then
      raise exception 'the final exam is not ready yet' using errcode = 'P0001';
    end if;
    insert into public.sales_quiz_attempts (staff_id, kind, module, deadline, question_ids)
    values (auth.uid(), 'final', null, now() + interval '30 minutes', v_ids)
    returning id into v_id;
  end if;
  return public.sales_quiz_paper(v_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. Hand in (a module test or the final exam): graded here
-- ---------------------------------------------------------------------------
create or replace function public.sales_quiz_submit(p_attempt uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $fn$
declare
  v_a      record;
  v_score  integer := 0;
  v_total  integer;
  v_pct    integer := public.sales_quiz_pass_pct();
  v_late   boolean;
  v_ok     boolean;
  v_wrong  jsonb := '[]'::jsonb;
  v_by     jsonb := '{}'::jsonb;
  v_next   timestamptz;
  v_pick   integer;
  q        record;
begin
  select * into v_a from public.sales_quiz_attempts a where a.id = p_attempt and a.staff_id = auth.uid() for update;
  if not found then
    raise exception 'test not found' using errcode = 'P0002';
  end if;
  if v_a.submitted_at is not null then
    raise exception 'already handed in' using errcode = 'P0001';
  end if;
  v_late := now() > v_a.deadline + interval '2 minutes';
  v_total := cardinality(v_a.question_ids);
  for q in select x.id, x.module, x.lesson, x.question, x.options, x.answer, x.why
             from public.sales_quiz_questions x where x.id = any (v_a.question_ids)
            order by array_position(v_a.question_ids, x.id) loop
    v_pick := case when jsonb_typeof(p_answers->q.id) = 'number' then (p_answers->>q.id)::integer end;
    v_by := jsonb_set(v_by, array[q.module],
              jsonb_build_object('total', coalesce((v_by->q.module->>'total')::integer, 0) + 1,
                                 'right', coalesce((v_by->q.module->>'right')::integer, 0) + case when v_pick = q.answer then 1 else 0 end));
    if v_pick = q.answer then
      v_score := v_score + 1;
    else
      v_wrong := v_wrong || jsonb_build_object('id', q.id, 'module', q.module, 'lesson', q.lesson, 'question', q.question,
                                               'options', q.options, 'chosen', v_pick, 'answer', q.answer, 'why', q.why);
    end if;
  end loop;
  v_ok := not v_late and v_total > 0 and v_score * 100 >= v_pct * v_total;
  update public.sales_quiz_attempts
     set answers = coalesce(p_answers, '{}'::jsonb), score = v_score, total = v_total, passed = v_ok, submitted_at = now()
   where id = p_attempt;
  if v_a.kind = 'final' and v_ok then
    update public.sales_staff set qualified_at = coalesce(qualified_at, now()) where user_id = auth.uid();
  end if;
  if not v_ok then
    v_next := case when v_a.kind = 'module' then now() + interval '1 hour'
                   else ((public.sales_today() + 1)::timestamp at time zone 'Asia/Kolkata') end;
  end if;
  return jsonb_build_object('kind', v_a.kind, 'module', v_a.module, 'score', v_score, 'total', v_total, 'passed', v_ok,
                            'pass_pct', v_pct, 'late', v_late, 'by_module', v_by, 'wrong', v_wrong, 'next_try_at', v_next);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. Access
-- ---------------------------------------------------------------------------
revoke all on function public.sales_training_track(text) from public, anon;
revoke all on function public.sales_quiz_passed(uuid, text) from public, anon, authenticated;
revoke all on function public.sales_quiz_pass_pct() from public, anon, authenticated;
revoke all on function public.sales_quiz_paper(uuid) from public, anon, authenticated;
revoke all on function public.sales_quiz_start(text) from public, anon;
revoke all on function public.sales_final_start() from public, anon;
revoke all on function public.sales_quiz_submit(uuid, jsonb) from public, anon;
grant execute on function public.sales_training_track(text) to authenticated;
grant execute on function public.sales_quiz_start(text) to authenticated;
grant execute on function public.sales_final_start() to authenticated;
grant execute on function public.sales_quiz_submit(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. The question bank: 20 a module (m_day: 16 for both roles + 4 each).
--    Prices as on pocketlink.store/plans; edit here when they change.
-- ---------------------------------------------------------------------------
