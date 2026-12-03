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
insert into public.sales_quiz_questions (id, module, roles, lesson, question, options, answer, why) values
 ('m_product-01', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'How much is the PocketLink plan a month?', '["Rs 699","Rs 1,099","Rs 1,499, GST included","Rs 2,999"]', 2, 'The monthly plan is Rs 1,499 with GST included. Never quote another price.'),
 ('m_product-02', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'How much is the yearly plan?', '["Rs 9,999","Rs 14,999: two months free","Rs 17,988","Rs 24,999"]', 1, 'Rs 14,999 a year is the same as paying for 10 months.'),
 ('m_product-03', 'm_product', array['caller', 'field', 'ads']::text[], 'product', 'What commission does PocketLink take on a shop''s sales?', '["0%: no commission at all","2% on every order","5% on online orders","Rs 10 an order"]', 0, 'There is no commission. The shop keeps every rupee of its sales.'),
 ('m_product-04', 'm_product', array['caller', 'field', 'ads']::text[], 'l_money', 'A customer pays online. Where does the money go?', '["Straight into the shop''s own Razorpay account","To the courier","To PocketLink, paid out weekly","Into a PocketLink wallet"]', 0, 'Online money goes straight to the shop''s own Razorpay account. PocketLink never holds it.'),
 ('m_product-05', 'm_product', array['caller', 'field', 'ads']::text[], 'l_money', 'How many WhatsApp order confirmations are free every month?', '["50","100","500","None"]', 2, '500 confirmations a month are included; more messages are paid in Coins.'),
 ('m_product-06', 'm_product', array['caller', 'field', 'ads']::text[], 'l_money', 'What is one Coin worth?', '["Rs 5","It is a discount point for buyers","Rs 0.50","Rs 1"]', 2, 'Coins pay for WhatsApp messages above the free ones: 1 Coin = Rs 0.50.'),
 ('m_product-07', 'm_product', array['caller', 'field', 'ads']::text[], 'l_money', 'Which couriers are built into PocketLink?', '["Only India Post","Blue Dart only","Delhivery and Shadowfax","None: the shop arranges it"]', 2, 'The shop picks Delhivery or Shadowfax for each order, prints the label and the customer tracks it.'),
 ('m_product-08', 'm_product', array['caller', 'field', 'ads']::text[], 'product', 'Do the shop''s customers need to download an app?', '["Only to pay online","Yes, the PocketLink app","Only on iPhone","No: the shop link opens in any browser"]', 3, 'It is a link. Nobody downloads anything, not the shop and not its customers.'),
 ('m_product-09', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'A shop wants to stop. What happens?', '["Their page is deleted the same day","They can cancel any time; the page stays online and only the paid features stop","They pay a cancelling fee","They are locked in for 12 months"]', 1, 'No contract and no lock-in: honest answers keep trust.'),
 ('m_product-10', 'm_product', array['caller', 'field', 'ads']::text[], 'product', 'Where does a new order reach the shop owner?', '["By email only","On their WhatsApp, and in Manage","Only when they log in to a computer","By SMS the next day"]', 1, 'Every order comes on the owner''s WhatsApp and is listed in Manage.'),
 ('m_product-11', 'm_product', array['caller', 'field', 'ads']::text[], 'l_money', 'How does PocketLink help a shop with fake cash-on-delivery orders?', '["A \"Confirm my order\" WhatsApp message to the buyer before the parcel ships","It does not","The courier calls each buyer","It blocks all COD orders"]', 0, 'The buyer confirms on WhatsApp, so fake or careless orders are caught before shipping.'),
 ('m_product-12', 'm_product', array['caller', 'field', 'ads']::text[], 'l_shop_page', 'Whose name and brand do customers see on the shop page?', '["PocketLink''s","The shop''s own, with a verified badge and no PocketLink branding","Razorpay''s","The courier''s"]', 1, 'The page is the shop''s own brand. PocketLink stays in the background.'),
 ('m_product-13', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'What is the optional Rs 299 a month for?', '["Extra products","Courier pick-ups","A boost that lifts the shop inside the PocketLink Marketplace","More WhatsApp numbers"]', 2, 'It is optional. The plan works fully without it.'),
 ('m_product-14', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'Does the shop get a GST invoice for the plan?', '["Only for the yearly plan","Yes: the price includes GST and the invoice comes with the payment","No","Only if they ask the manager"]', 1, 'Paying on pocketlink.store/plans gives a GST invoice every time.'),
 ('m_product-15', 'm_product', array['caller', 'field', 'ads']::text[], 'l_who', 'A restaurant owner asks if guests can order from their table. What is true?', '["Only by calling the waiter","Only with an app","Yes: a table card opens the menu, the order goes to a kitchen screen and the bill is ready at the end","No, only home delivery"]', 2, 'Restaurants get table cards (NFC or QR), a kitchen screen and the table bill.'),
 ('m_product-16', 'm_product', array['caller', 'field', 'ads']::text[], 'l_manage', 'Where can a shop owner see the real profit of each order?', '["Only from their accountant","Nowhere","In Manage: Stats shows profit after their product, packing and delivery costs","In the courier app"]', 2, 'Stats works out real profit from the costs the owner enters.'),
 ('m_product-17', 'm_product', array['caller', 'field', 'ads']::text[], 'l_manage', 'A customer adds products to the cart but does not order. What can PocketLink do?', '["Charge them anyway","Nothing","Call them from PocketLink","Send that customer a WhatsApp reminder about the cart"]', 3, 'Cart reminders on WhatsApp bring many of these customers back.'),
 ('m_product-18', 'm_product', array['caller', 'field', 'ads']::text[], 'product', 'Which live example shop can you send to a clothing shop?', '["There is none","Any customer''s shop","A screenshot from Instagram","pocketlink.store/demo/aanyaboutique"]', 3, 'Send the demo shop; never another customer''s shop.'),
 ('m_product-19', 'm_product', array['caller', 'field', 'ads']::text[], 'l_price', 'Is there a setup fee?', '["No setup fee","Only for the yearly plan","Yes, Rs 2,000","Only for restaurants"]', 0, 'No setup fee, no contract, no commission.'),
 ('m_product-20', 'm_product', array['caller', 'field', 'ads']::text[], 'l_who', 'Which shop needs PocketLink the most?', '["A shop with no phone","A shop that sends product photos and prices one by one on WhatsApp","A factory that sells to one buyer","A shop that only sells to walk-in customers and never uses WhatsApp"]', 1, 'Shops that already sell on WhatsApp gain the most: one link instead of a hundred photos.'),
 ('m_day-01', 'm_day', array['caller', 'field']::text[], 'day', 'What is saved as your login time?', '["The first time you open the CRM that day","Your first call","The time your manager writes","9:30 am, always"]', 0, 'The first time you open the CRM each day is your login time.'),
 ('m_day-02', 'm_day', array['caller', 'field']::text[], 'day', 'Where do you start every working day?', '["Reports","Training","Today","Settings"]', 2, 'Today shows what is due now and the new leads given to you.'),
 ('m_day-03', 'm_day', array['caller', 'field']::text[], 'crm', 'When is a follow-up late?', '["When it is in the evening","Never","When the customer is busy","When its day has passed and it was not done"]', 3, 'Late follow-ups lower your Discipline score; do them first.'),
 ('m_day-04', 'm_day', array['caller', 'field']::text[], 'crm', 'What do late follow-ups do to your score?', '["They cancel your wins","Nothing","They raise your Activity score","They lower your Discipline score"]', 3, 'Discipline is one of the five areas of your score.'),
 ('m_day-05', 'm_day', array['caller', 'field']::text[], 'crm', 'A lead did not pick up three times. What does the CRM do?', '["Marks it lost","Gives it to the manager","Deletes it","Lets it wait three days, then you try again"]', 3, 'Three no-answers in a row: the lead rests for three days.'),
 ('m_day-06', 'm_day', array['caller', 'field']::text[], 'crm', 'A shop you met is someone else''s lead. What do you do?', '["Ask the manager in FAQ & help to move it to you","Call it yourself","Ignore it","Add it again with another number"]', 0, 'Never call a lead that belongs to someone else.'),
 ('m_day-07', 'm_day', array['caller', 'field']::text[], 'crm', 'Every lead you keep must have:', '["A photo","A next step with a date","Two phone numbers","A payment link"]', 1, 'No lead without a next date: the CRM then reminds you.'),
 ('m_day-08', 'm_day', array['caller', 'field']::text[], 'l_attendance', 'When does a day count as present?', '["When you do real work: calls, visits or leads checked","When the manager says so","When you open the CRM once","Every weekday"]', 0, 'Logging in alone shows as "Logged in, no work".'),
 ('m_day-09', 'm_day', array['caller', 'field']::text[], 'l_attendance', 'How do you ask for leave?', '["In Attendance; your manager approves it there","Send an email to PocketLink","Tell a colleague","Just do not come"]', 0, 'Leave asked in the CRM is on record for your pay.'),
 ('m_day-10', 'm_day', array['caller', 'field']::text[], 'l_score', 'How many areas make up your score?', '["One: calls","Five: Activity, Reach, Conversion, Revenue, Discipline","Two: calls and wins","Ten"]', 1, 'Each area has KPIs with targets for your role.'),
 ('m_day-11', 'm_day', array['caller', 'field']::text[], 'l_score', 'What does a score of 90 or more mean?', '["At risk","Needs work","Good","Excellent"]', 3, 'Excellent 90+, Good 75+, Needs work 60+, At risk below 60.'),
 ('m_day-12', 'm_day', array['caller', 'field']::text[], 'l_score', 'My score shows "Your biggest gap". What do you do with it?', '["Hide it","Work on it first","Ask for a lower target","Ignore it"]', 1, 'Fixing the biggest gap moves your score the most.'),
 ('m_day-13', 'm_day', array['caller', 'field']::text[], 'crm', 'You have a doubt about the incentive. Where do you ask?', '["Nowhere","FAQ & help: ask the manager; the answer comes back there","Ask a customer","On Instagram"]', 1, 'FAQ & help keeps the answers for the whole team.'),
 ('m_day-14', 'm_day', array['caller', 'field']::text[], 'l_attendance', 'Between which hours may you call shops?', '["Only after 7 pm","9:30 am to 8 pm","6 am to 11 pm","Any time"]', 1, 'Respect the shop owner''s time; never call late at night.'),
 ('m_day-15', 'm_day', array['caller', 'field']::text[], 'l_attendance', 'Where do you see your shift and weekly off?', '["Ask a customer","On Instagram","Nowhere","In My account"]', 3, 'My account shows your shift, weekly off and your manager.'),
 ('m_day-16', 'm_day', array['caller', 'field']::text[], 'crm', 'A colleague asks for your CRM password to help you. What do you do?', '["Share it","Never share it; they use their own login","Write it on paper for them","Share it once only"]', 1, 'Your login is yours: your calls, visits and wins are counted on it.'),
 ('m_day-17', 'm_day', array['caller']::text[], 'day', 'A green "New lead" bar appears at the top of the CRM. What do you do?', '["Close it","Call that lead within 5 minutes","Finish your list first","Wait for the manager"]', 1, 'New ad and website leads are hot: call within 5 minutes.'),
 ('m_day-18', 'm_day', array['caller']::text[], 'crm', 'You finished a call. What must you do before the next one?', '["Send an email","Save how it went (the outcome) and the next step","Call the manager","Nothing"]', 1, 'A call without an outcome does not count and is forgotten.'),
 ('m_day-19', 'm_day', array['caller']::text[], 'crm', 'How does the CRM know how long your call was?', '["It does not","The phone company sends it","You type it","From tapping Call until you come back to the CRM"]', 3, 'The call timer starts when you tap Call. Wrong time? Clear it.'),
 ('m_day-20', 'm_day', array['caller']::text[], 'day', 'Before you go home, what must be true?', '["Nothing","Every lead you spoke to has a note and a next date","You deleted old leads","You called 200 leads"]', 1, 'Tomorrow starts clean when today ends with notes and dates.'),
 ('m_day-21', 'm_day', array['field']::text[], 'day', 'What do Start my day and End my day save?', '["Your salary","Nothing","Your photo","Your location when you start and end the day"]', 3, 'Field days are counted from start to end with your location.'),
 ('m_day-22', 'm_day', array['field']::text[], 'day', 'When do you check in at a shop?', '["Before you leave every shop you visit","At the end of the day for all shops","Only if they buy","Once a week"]', 0, 'Each visit is checked in at the shop, with the photo and the next step.'),
 ('m_day-23', 'm_day', array['field']::text[], 'day', 'How do you plan your field day?', '["Visit at random","Leads near each other, follow-ups due today first","Only the farthest shops","Only new shops"]', 1, 'A tight route means more visits and less travel.'),
 ('m_day-24', 'm_day', array['field']::text[], 'l_attendance', 'How is your field travel worked out in your pay?', '["It is not paid","From the distance between your check-ins, at the rate per km in the salary rules, up to a daily limit","From your petrol bills","A fixed amount whatever you do"]', 1, 'Real check-ins at real shops make your travel pay.'),
 ('m_first_call-01', 'm_first_call', array['caller']::text[], 'first_call', 'What is the goal of the first call?', '["Get a referral","Read the whole feature list","Take the payment","Book a 10-minute demo"]', 3, 'Book the demo; the demo sells.'),
 ('m_first_call-02', 'm_first_call', array['caller']::text[], 'l_opening', 'How do you open the call?', '["Ask for their bank details","Read the full script fast","Start with the price","Your name, PocketLink, why you call, and check it is the owner and a good time"]', 3, 'A clear, polite open earns the next two minutes.'),
 ('m_first_call-03', 'm_first_call', array['caller']::text[], 'first_call', 'The owner says "I am busy, call later". What do you do?', '["Call again in 5 minutes","Keep talking","Ask when to call back and save that time","Hang up and forget it"]', 2, 'A saved call-back time is a lead kept.'),
 ('m_first_call-04', 'm_first_call', array['caller']::text[], 'l_discovery', 'Which question finds the need best?', '["Do you want an online shop?","How do your customers order from you today?","How much do you earn?","Do you like apps?"]', 1, 'Their answer tells you which part of PocketLink to show.'),
 ('m_first_call-05', 'm_first_call', array['caller']::text[], 'l_discovery', 'On the first call you should mostly:', '["Read the feature list","Talk","Listen and write their answers in the note","Argue"]', 2, 'Listen more than you talk; the note helps the next call.'),
 ('m_first_call-06', 'm_first_call', array['caller']::text[], 'first_call', 'How do you pitch PocketLink in two lines?', '["\"We make apps.\"","\"We do marketing.\"","\"We are cheaper than everyone.\"","\"Your own link with every product and price; orders come to your WhatsApp in one tap; payments and delivery built in.\""]', 3, 'Short and concrete beats long and general.'),
 ('m_first_call-07', 'm_first_call', array['caller']::text[], 'first_call', 'While you talk, what do you send on WhatsApp?', '["Another customer''s shop","Your salary slip","The example shop for their type of business","Nothing"]', 2, 'Seeing a real shop works better than any explanation.'),
 ('m_first_call-08', 'm_first_call', array['caller']::text[], 'l_booking', 'How do you end a good first call?', '["Ask them to call you","\"I will call sometime.\"","Send the price and wait","Book the demo: tomorrow at the shop or on a video call, and save the time before you hang up"]', 3, 'Never end without a date in the CRM.'),
 ('m_first_call-09', 'm_first_call', array['caller']::text[], 'prospects', 'Who are the warmest leads?', '["A random list","Big companies","Sign-ups who made a shop but did not pay yet","People who said no last year"]', 2, 'They already want it: call them fast.'),
 ('m_first_call-10', 'm_first_call', array['caller']::text[], 'prospects', 'Which sign shows a shop needs PocketLink?', '["They never use WhatsApp","They sell only to one buyer","They send photos and prices one by one on WhatsApp","They have no products"]', 2, 'One link replaces a hundred photos.'),
 ('m_first_call-11', 'm_first_call', array['caller']::text[], 'prospects', 'A shop has an Instagram page but no way to take orders from it. Is it a good lead?', '["Only for restaurants","Yes: PocketLink turns Instagram visitors into orders","No","Only if they have 10,000 followers"]', 1, 'Put the PocketLink link in their bio.'),
 ('m_first_call-12', 'm_first_call', array['caller']::text[], 'l_booking', 'A lead from the website arrives at 11 am. When do you call?', '["Tomorrow morning","Within 5 minutes","When they call again","After lunch"]', 1, 'After an hour, half of them forget they asked.'),
 ('m_first_call-13', 'm_first_call', array['caller']::text[], 'first_call', 'The owner is not interested. What do you do?', '["Delete the lead","Keep calling every day","Thank them and save \"Not interested\" with the reason","Argue"]', 2, 'The reason helps the whole team.'),
 ('m_first_call-14', 'm_first_call', array['caller']::text[], 'first_call', 'Which language do you use?', '["Always English","Whatever is fastest for you","The customer''s: Marathi, Hindi or English (Scripts has all three)","Only Hindi"]', 2, 'People buy from people who speak like them.'),
 ('m_first_call-15', 'm_first_call', array['caller']::text[], 'first_call', 'Which is a mistake on the first call?', '["Asking how they sell today","Saving the outcome","Talking for five minutes before asking a single question","Booking a demo"]', 2, 'Ask early, listen, then pitch.'),
 ('m_first_call-16', 'm_first_call', array['caller']::text[], 'prospects', 'Where do you find live example shops to send?', '["Another customer''s shop","Scripts > By type of business","Nowhere","Google"]', 1, 'Scripts has examples by type of business, ready to send.'),
 ('m_first_call-17', 'm_first_call', array['caller']::text[], 'l_opening', 'A staff member answers, not the owner. What do you do?', '["Ask when the owner is free and save a call-back","Pitch to the staff","Hang up","Ask for the owner''s home address"]', 0, 'Only the owner decides; save the right time.'),
 ('m_first_call-18', 'm_first_call', array['caller']::text[], 'l_booking', 'After booking the demo, what do you send?', '["Nothing","The payment link","Your personal UPI","A WhatsApp with the demo time and the example shop link"]', 3, 'A written time is kept far more often.'),
 ('m_first_call-19', 'm_first_call', array['caller']::text[], 'l_discovery', 'The owner says they get 20 WhatsApp messages a day asking "price?". What do you show?', '["A discount","Nothing","Their own link with every price, so customers see it and order in one tap","An email form"]', 2, 'Connect what they said to what PocketLink does.'),
 ('m_first_call-20', 'm_first_call', array['caller']::text[], 'first_call', 'You did not save an outcome after a real conversation. What happens?', '["You get a bonus","The call does not count and the next person knows nothing","The lead is closed","Nothing"]', 1, 'Outcome and note after every call.'),
 ('m_counter-01', 'm_counter', array['field']::text[], 'field', 'What must every shop check-in have?', '["A photo of the shop front and the location, taken at the shop","Only a note","The owner''s signature","A selfie"]', 0, 'A visit counts only with the photo and the place.'),
 ('m_counter-02', 'm_counter', array['field']::text[], 'field', 'Your location says it is accurate to 400 m only. What do you do?', '["Use a photo from the gallery","Step outside and press Again","Skip the check-in","Save anyway"]', 1, 'A weak location gets the visit flagged.'),
 ('m_counter-03', 'm_counter', array['field']::text[], 'field', 'How accurate must the location be?', '["It does not matter","Any accuracy","Under 150 m","Under 5 km"]', 2, 'Over 150 m: step outside and try again.'),
 ('m_counter-04', 'm_counter', array['field']::text[], 'l_visit_log', 'May you use a photo from your gallery?', '["Never: take it at the shop, in the check-in","Yes, on rainy days","Yes, if it is the same shop","Only for new shops"]', 0, 'The same photo used twice is flagged.'),
 ('m_counter-05', 'm_counter', array['field']::text[], 'field', 'The shop is not in the CRM yet. What do you pick in the check-in?', '["\"New shop here\"","A lead from another city","Skip the check-in","Any lead"]', 0, 'The shop is added with the visit.'),
 ('m_counter-06', 'm_counter', array['field']::text[], 'l_visit_log', 'Which visits are flagged for the manager?', '["Far from the shop''s first check-in, weak location, the same photo twice, or too many km in a few minutes","None","Only visits that sell","Only visits after 6 pm"]', 0, 'Flagged visits may be marked "do not count".'),
 ('m_counter-07', 'm_counter', array['field']::text[], 'l_visit_log', 'What can happen to a flagged visit?', '["You get double points","Nothing","It is deleted with the lead","The manager can mark it \"do not count\" and it leaves your score"]', 3, 'Honest visits always count.'),
 ('m_counter-08', 'm_counter', array['field']::text[], 'field', 'What must the next step have?', '["A photo","A discount","Nothing","A day (or Won, paid / Not interested)"]', 3, 'The next step becomes a follow-up.'),
 ('m_counter-09', 'm_counter', array['field']::text[], 'l_walk_in', 'When is the best time to walk in?', '["When the shop is quiet, not when customers are waiting","Before it opens","At closing time","At the busiest hour"]', 0, 'A busy owner cannot listen.'),
 ('m_counter-10', 'm_counter', array['field']::text[], 'l_walk_in', 'Who do you talk to at the shop?', '["Any staff member","The owner, who decides","The watchman","Customers in the shop"]', 1, 'Ask for the owner by name.'),
 ('m_counter-11', 'm_counter', array['field']::text[], 'l_counter_demo', 'What do you show first at the counter?', '["Your payslip","The example shop for their type of business, on your phone","The price list","Another customer''s orders"]', 1, 'A real shop like theirs makes it clear in seconds.'),
 ('m_counter-12', 'm_counter', array['field']::text[], 'l_counter_demo', 'How do you show orders really come on WhatsApp?', '["Place a test order on the example shop to their WhatsApp number","Ask them to trust you","Show a video","Tell them"]', 0, 'Seeing the order arrive is the strongest proof.'),
 ('m_counter-13', 'm_counter', array['field']::text[], 'l_walk_in', 'The owner is busy with customers. What do you do?', '["Interrupt","Ask a time to come back and save it as a follow-up","Leave and forget it","Wait outside all day"]', 1, 'A saved time is a lead kept.'),
 ('m_counter-14', 'm_counter', array['field']::text[], 'l_visit_log', 'Why write a note with the owner''s own words?', '["It is not needed","For Instagram","For the courier","It helps the next call or visit, by you or anyone"]', 3, 'The next person knows exactly where it stands.'),
 ('m_counter-15', 'm_counter', array['field']::text[], 'field', 'What does the manager see for each visit?', '["Only the count","Your phone''s gallery","Nothing","The photo, the place on a map and the time"]', 3, 'Visits are checked; real work is always seen.'),
 ('m_counter-16', 'm_counter', array['field']::text[], 'l_walk_in', 'What do you have ready before you walk in?', '["A printed contract","Cash for change","Phone charged, the example shop open, your sign-up link ready","Nothing"]', 2, 'Ready in seconds beats searching on your phone.'),
 ('m_counter-17', 'm_counter', array['field']::text[], 'field', 'Who you met at the shop:', '["Only matters for wins","Is the manager''s job","Is chosen in the check-in","Is not saved"]', 2, 'Owner, staff or nobody: it changes the next step.'),
 ('m_counter-18', 'm_counter', array['field']::text[], 'field', 'When do you check in?', '["Only for shops that buy","Next morning","Before you leave every shop","At home in the evening"]', 2, 'At the shop, before you leave.'),
 ('m_counter-19', 'm_counter', array['field']::text[], 'l_counter_demo', 'The owner likes it. What do you do at the counter?', '["Send another salesman","Open your own sign-up link on their phone and make the shop together","Leave and call next week","Take cash"]', 1, 'Strike while they are interested, with your link.'),
 ('m_counter-20', 'm_counter', array['field']::text[], 'prospects', 'A clothing shop has an Instagram page and sends parcels to other cities. Is it a good lead?', '["No","Only if it is big","Yes: online orders, payments and courier are exactly what PocketLink gives","Only in December"]', 2, 'Parcels and Instagram are strong signs.'),
 ('m_close-01', 'm_close', array['caller', 'field']::text[], 'demo', 'How does the demo start?', '["With the price","With the example shop for their type and a test order arriving on WhatsApp","With the contract","With the bank details"]', 1, 'Show, then make their shop.'),
 ('m_close-02', 'm_close', array['caller', 'field']::text[], 'demo', 'Before you make their shop on their phone, what do you open?', '["Their bank app","Your own sign-up link","The plans page of a competitor","Instagram"]', 1, 'Your link makes the win yours when they pay.'),
 ('m_close-03', 'm_close', array['caller', 'field']::text[], 'demo', 'What do you make together in the demo?', '["The shop: name, WhatsApp number and three products with photos and prices","An Instagram post","Nothing","A logo only"]', 0, 'Their own shop live is the moment they decide.'),
 ('m_close-04', 'm_close', array['caller', 'field']::text[], 'demo', 'What do you do with their new link?', '["Delete it","Share it to their WhatsApp status","Send it to other shops","Keep it secret"]', 1, 'Their customers see it the same day.'),
 ('m_close-05', 'm_close', array['caller', 'field']::text[], 'l_obj_price', '"It is too costly." Your best answer:', '["End the call","Offer 50% off","Say other apps cost more","About Rs 50 a day; one extra order a day pays for it, and no commission"]', 3, 'Make the price small and real.'),
 ('m_close-06', 'm_close', array['caller', 'field']::text[], 'objections', '"I already sell on WhatsApp." Your best answer:', '["Offer a free month","Tell them to stop using WhatsApp","Keep WhatsApp: every order still comes there, without sending photos and prices one by one","Say WhatsApp is not safe"]', 2, 'PocketLink works with WhatsApp, not against it.'),
 ('m_close-07', 'm_close', array['caller', 'field']::text[], 'l_obj_online', '"My customers will not order online." Your best answer:', '["They open your link, tap what they want, and the order still comes to your WhatsApp; cash on delivery works too","Promise 100 orders","Agree and leave","Offer a discount"]', 0, 'Show it with a test order instead of arguing.'),
 ('m_close-08', 'm_close', array['caller', 'field']::text[], 'objections', '"I am not good with technology." Your best answer:', '["Watch YouTube","Hire someone","We set it up together; if you can use WhatsApp, you can use PocketLink","Then it is not for you"]', 2, 'Make it easy and do it with them.'),
 ('m_close-09', 'm_close', array['caller', 'field']::text[], 'objections', '"Instagram is enough." Your best answer:', '["Instagram brings people; PocketLink turns them into orders. Put the link in your bio","Instagram is bad","Agree","Delete Instagram"]', 0, 'They work together.'),
 ('m_close-10', 'm_close', array['caller', 'field']::text[], 'l_obj_later', '"I will think about it, call me next week." What do you do?', '["Send the payment link and wait","Say okay and call next week","Offer a discount so they say yes today","Ask what they want to think about, answer that, then book a time to start together"]', 3, 'Most "later" means one unanswered question.'),
 ('m_close-11', 'm_close', array['caller', 'field']::text[], 'objections', 'A customer asks for a discount that is not on pocketlink.store/plans. What do you do?', '["Pay it yourself","Say yes and tell the manager later","Promise it to close","Never promise it; follow the rule your manager set"]', 3, 'Only real prices and allowed offers.'),
 ('m_close-12', 'm_close', array['caller', 'field']::text[], 'objections', 'Which promise must you never make?', '["\"There is no commission\"","\"Orders come on your WhatsApp\"","\"You can cancel any time\"","\"You will get 100 orders a month\""]', 3, 'Promise what PocketLink does, not what the shop will earn.'),
 ('m_close-13', 'm_close', array['caller', 'field']::text[], 'payment', 'How does a shop pay for PocketLink?', '["A transfer to the manager","Cash to you","At pocketlink.store/plans by UPI, card or net banking","To your UPI"]', 2, 'Safe, instant and with a GST invoice.'),
 ('m_close-14', 'm_close', array['caller', 'field']::text[], 'payment', 'The owner must type a code that came on WhatsApp. What do you do?', '["Ask them to read it to you","Type it from their phone without asking","Let them type it themselves; never ask for it","Skip it"]', 2, 'Never ask for a code or password.'),
 ('m_close-15', 'm_close', array['caller', 'field']::text[], 'payment', 'The shop paid. What do you do in the CRM?', '["Delete the lead","Mark Won yourself at once","Email the manager","Nothing: the CRM sees the payment and marks the lead Won with the plan and amount"]', 3, 'Proven wins come from the payment itself.'),
 ('m_close-16', 'm_close', array['caller', 'field']::text[], 'payment', 'The payment did not go through. What do you do?', '["Take cash instead","Tell them to pay you later","Give up","Try again or another UPI app; still stuck, note it and call back the same day"]', 3, 'Most failures pass on a second try.'),
 ('m_close-17', 'm_close', array['caller', 'field']::text[], 'payment', 'A shop paid another way (rare). What happens?', '["It counts double","You must refund it","Mark Won yourself; it counts when your manager approves it","It never counts"]', 2, 'The manager checks unusual payments.'),
 ('m_close-18', 'm_close', array['caller', 'field']::text[], 'l_signup_link', 'A shop owner signs up later by themselves. How can the shop still be yours?', '["Call the manager","They type your code on the sign-up page (\"Have a code from someone at PocketLink?\")","It cannot","Mark it won"]', 1, 'Give your code to every shop you talk to.'),
 ('m_close-19', 'm_close', array['caller', 'field']::text[], 'l_signup_link', 'Where is your own sign-up link?', '["There is none","On Instagram","You ask the manager each time","On Today and in My account"]', 3, 'Share it with every shop.'),
 ('m_close-20', 'm_close', array['caller', 'field']::text[], 'demo', 'The owner needs time. What do you do before you leave or hang up?', '["Send a discount","Ask them to call you","Nothing","Book the next step with a date: for example a call in 2 days after they add products"]', 3, 'Never leave without a date.'),
 ('m_after-01', 'm_after', array['caller', 'field']::text[], 'wins', 'When does a win count in your score?', '["When PocketLink sees the shop''s payment, or the manager approves it","When the shop says yes","At the end of the month","When you tap Won"]', 0, 'Only real payments make wins.'),
 ('m_after-02', 'm_after', array['caller', 'field']::text[], 'wins', 'You tap "Won, paid" but no payment is seen. Does it count?', '["Not until the payment is seen or the manager approves it","Only on Sundays","Yes","Yes, double"]', 0, 'Tapping alone does not count.'),
 ('m_after-03', 'm_after', array['caller', 'field']::text[], 'l_incentive', 'When is the incentive for a paid shop earned?', '["When the shop is still paying when it is checked, after 30 days","When the manager decides","On the day it pays","After 12 months"]', 0, 'Shops that stay pay the incentive.'),
 ('m_after-04', 'm_after', array['caller', 'field']::text[], 'l_incentive', 'A shop paid with your link, then stopped paying before its check. What happens to the incentive?', '["It is halved","It waits a year","It is cancelled","You still get it"]', 2, 'Help every new shop get orders, so it keeps paying.'),
 ('m_after-05', 'm_after', array['caller', 'field']::text[], 'first30', 'What should a new shop have on day 1?', '["A logo only","One product","Nothing yet","At least ten products with clear photos and prices, and the link in their WhatsApp status and Instagram bio"]', 3, 'Ten is the minimum; thirty sells far better.'),
 ('m_after-06', 'm_after', array['caller', 'field']::text[], 'first30', 'When is the first follow-up call with a new shop?', '["Day 3: any orders yet? Help them share the link","Only if they complain","After a year","Never"]', 0, 'Day 3, 7, 14 and 25.'),
 ('m_after-07', 'm_after', array['caller', 'field']::text[], 'first30', 'On day 7, what do you help turn on?', '["A discount on the plan","Nothing","Online payments (their own Razorpay) and delivery if they send parcels","A new phone"]', 2, 'Payments and delivery bring bigger orders.'),
 ('m_after-08', 'm_after', array['caller', 'field']::text[], 'first30', 'How many products sell far better than ten?', '["Thirty","Three","One","Two"]', 0, 'More products, more reasons to order.'),
 ('m_after-09', 'm_after', array['caller', 'field']::text[], 'first30', 'Which photos should the shop use?', '["Only the logo","Real photos of their real products","Pictures from the internet","No photos"]', 1, 'Real photos build trust.'),
 ('m_after-10', 'm_after', array['caller', 'field']::text[], 'first30', 'What helps walk-in customers find the shop online?', '["A newspaper ad","A billboard","A QR code of the shop link at the counter","Nothing"]', 2, 'Scan, see everything, order later on WhatsApp.'),
 ('m_after-11', 'm_after', array['caller', 'field']::text[], 'first30', 'A shop paid 10 days ago and has no orders yet. What do you do?', '["Help them share the link: status, bio, QR, a first offer","Tell them to wait","Offer a refund","Nothing: it is paid"]', 0, 'Shops without orders stop paying before the check.'),
 ('m_after-12', 'm_after', array['caller', 'field']::text[], 'first30', 'How do you make sure the day 3, 7, 14 and 25 calls happen?', '["Remember them","Ask the owner to remind you","Add each as a follow-up on the lead","Write on paper"]', 2, 'The CRM reminds you and your manager can see it.'),
 ('m_after-13', 'm_after', array['caller', 'field']::text[], 'rules', 'A customer wants to pay you in cash. What do you do?', '["A friend collects it","Take the cash","Ask them to pay at pocketlink.store/plans (UPI, card or net banking; GST invoice)","Your own UPI"]', 2, 'Never cash, never your UPI.'),
 ('m_after-14', 'm_after', array['caller', 'field']::text[], 'rules', 'What may you share with a customer?', '["Other customers'' numbers","Your CRM password","Another shop''s orders","Only PocketLink''s own facts, prices and example shops"]', 3, 'Privacy keeps every shop''s trust.'),
 ('m_after-15', 'm_after', array['caller', 'field']::text[], 'rules', 'Someone asks not to be called again. What do you do?', '["Save it as Not interested","Call once more","Send a message every week","Give the number to a colleague"]', 0, 'Respect it; it protects PocketLink''s name.'),
 ('m_after-16', 'm_after', array['caller', 'field']::text[], 'practice', 'You passed the final exam. What happens next?', '["The exam again","Your manager listens to some calls or joins visits, then signs you off","Nothing","You get all the leads"]', 1, 'The sign-off is the manager''s check.'),
 ('m_after-17', 'm_after', array['caller', 'field']::text[], 'l_pay', 'From which day is your salary counted in your first month?', '["From the 1st of the month","From the day you pass training","From your first win","From your joining day"]', 3, 'Days before you joined are not counted.'),
 ('m_after-18', 'm_after', array['caller', 'field']::text[], 'l_pay', 'Where do you see your payslip?', '["At the bank","In My pay, after the Owner approves it","Nowhere","In WhatsApp groups"]', 1, 'Each payslip can be saved as a PDF.'),
 ('m_after-19', 'm_after', array['caller', 'field']::text[], 'l_pay', 'Is your weekly off paid?', '["No","Only in December","Yes: weekly offs and holidays are paid days","Only if you work"]', 2, 'Absence without leave is what is not paid.'),
 ('m_after-20', 'm_after', array['caller', 'field']::text[], 'wins', 'Where do you see each paid shop and where its incentive stands?', '["In Reports only","In Settings","Nowhere","In My incentive"]', 3, 'Earned, waiting with its check date, or cancelled.'),
 ('m_ads_sources-01', 'm_ads_sources', array['ads']::text[], 'ads_job', 'What is your first job every day?', '["Calling every lead","Visiting shops","Making ads","Checking every ad and website lead within 30 minutes"]', 3, 'You keep the leads clean, fast.'),
 ('m_ads_sources-02', 'm_ads_sources', array['ads']::text[], 'ads_job', 'A new Facebook lead arrives. Who calls it first?', '["Nobody until it is checked","The caller the rules give it to, within 5 minutes; you check it at the same time","You, before anyone","The manager"]', 1, 'Hot leads never wait for the check.'),
 ('m_ads_sources-03', 'm_ads_sources', array['ads']::text[], 'ads_job', 'Who gives your checked leads to a person?', '["Nobody","The customer","The auto-assign rules","You choose"]', 2, 'You do not give leads to people; the rules do.'),
 ('m_ads_sources-04', 'm_ads_sources', array['ads']::text[], 'ads_job', 'What can you not see?', '["Other people''s leads, scores, incentives and attendance","Your own score","The leads waiting for your check","Lead sources"]', 0, 'You see what your work needs, nothing more.'),
 ('m_ads_sources-05', 'm_ads_sources', array['ads']::text[], 'ads_job', 'You sign in at 9:30 am. What do you check first?', '["Your payslip","The leads that came in overnight","Old leads from last month","Instagram"]', 1, 'Night leads have waited longest.'),
 ('m_ads_sources-06', 'm_ads_sources', array['ads']::text[], 'l_sources', 'Which of these is a lead source?', '["Facebook and Instagram lead forms, Google forms, the website \"Call me back\", sign-ups who did not pay, imported lists","Only friends","Only newspapers","Only walk-ins"]', 0, 'Each lead shows where it came from.'),
 ('m_ads_sources-07', 'm_ads_sources', array['ads']::text[], 'l_sources', 'Who are the warmest leads?', '["Sign-ups who made a shop but did not pay yet","Job seekers","Old lists","People who never asked"]', 0, 'They already want it.'),
 ('m_ads_sources-08', 'm_ads_sources', array['ads']::text[], 'l_speed', 'A website "Call me back" lead arrives. How fast should a caller call?', '["Never","Within 5 minutes","Within a week","Next day"]', 1, 'Speed wins; after an hour half forget they asked.'),
 ('m_ads_sources-09', 'm_ads_sources', array['ads']::text[], 'l_sources', 'Why name every imported list with its campaign?', '["For the courier","No reason","To hide it","So everyone knows which campaign it came from and its cost per paid shop is right"]', 3, 'Unnamed lists cannot be judged.'),
 ('m_ads_sources-10', 'm_ads_sources', array['ads']::text[], 'l_sources', 'Where do you download Facebook leads?', '["Meta Business Suite > Leads Center > Download (CSV)","From Google Maps","From WhatsApp","From the courier"]', 0, 'Then import the file in Add leads.'),
 ('m_ads_sources-11', 'm_ads_sources', array['ads']::text[], 'l_speed', 'What are the two speed targets?', '["Leads checked within 30 minutes; callers call within 5","A week and a month","One day each","There are none"]', 0, 'Speed is part of your score.'),
 ('m_ads_sources-12', 'm_ads_sources', array['ads']::text[], 'l_speed', 'A lead card turns amber. What does it mean?', '["An ad lead has waited over 30 minutes for your check","It is paid","It is a holiday","It is a duplicate"]', 0, 'Check amber leads first.'),
 ('m_ads_sources-13', 'm_ads_sources', array['ads']::text[], 'ads_job', 'Before you leave, what do you do?', '["Delete leads","Nothing","Call every lead","Enter ad spend if it changed and note campaigns with a lot of junk"]', 3, 'Spend and junk notes keep the numbers honest.'),
 ('m_ads_sources-14', 'm_ads_sources', array['ads']::text[], 'l_speed', 'A new ad lead nobody calls in time. What happens?', '["It waits a week","It goes to you","It can move to the next person","It is deleted"]', 2, 'Nobody can sit on a hot lead.'),
 ('m_ads_sources-15', 'm_ads_sources', array['ads']::text[], 'ads_job', 'Who sells to the lead?', '["The caller or field executive; you check","Nobody","You","The manager only"]', 0, 'Check, do not sell.'),
 ('m_ads_sources-16', 'm_ads_sources', array['ads']::text[], 'l_sources', 'What does the Lead sources page show for each campaign?', '["Only likes","Only the cost","Its leads, how many were real, junk, called, demo and paid","Only reach"]', 2, 'From lead to paid shop.'),
 ('m_ads_sources-17', 'm_ads_sources', array['ads']::text[], 'l_sources', 'A lead named "Test lead" arrives from a Google form. What is it?', '["A VIP","A test from the ad setup: close it so nobody calls it","A real shop","A competitor"]', 1, 'Tests are closed as Spam.'),
 ('m_ads_sources-18', 'm_ads_sources', array['ads']::text[], 'ads_job', 'Do you own leads?', '["Yes, all ad leads","No: the rules give them to callers and field","Only imported ones","Only Facebook leads"]', 1, 'You own none.'),
 ('m_ads_sources-19', 'm_ads_sources', array['ads']::text[], 'ads_job', 'How often do you check what is new?', '["Only when told","Once a day","Every 30 minutes, ad leads first","Once a week"]', 2, 'Little and often keeps leads fresh.'),
 ('m_ads_sources-20', 'm_ads_sources', array['ads']::text[], 'l_sources', 'Which number shows best that a campaign is good?', '["Likes","Leads","Reach","Cost per paid shop"]', 3, 'Only paid shops pay the bills.'),
 ('m_ads_check-01', 'm_ads_check', array['ads']::text[], 'ads_check', 'What does "Verified" mean?', '["It looks nice","A real person, with a real business, on a working number, not already in the CRM","They follow us on Instagram","They paid"]', 1, 'A caller can sell to it.'),
 ('m_ads_check-02', 'm_ads_check', array['ads']::text[], 'l_spam', 'The name is random letters and the number does not exist. What do you mark?', '["Duplicate","Leave it","Spam","Verified"]', 2, 'Spam closes it so nobody calls.'),
 ('m_ads_check-03', 'm_ads_check', array['ads']::text[], 'l_spam', 'The number does not exist, or someone else answers. What do you mark?', '["Verified","Not a business","Wrong number","Duplicate"]', 2, 'Wrong number closes it.'),
 ('m_ads_check-04', 'm_ads_check', array['ads']::text[], 'l_spam', 'The same shop is already a lead. What do you mark?', '["Wrong number","Verified","Duplicate","Spam"]', 2, 'Two people must not call the same shop.'),
 ('m_ads_check-05', 'm_ads_check', array['ads']::text[], 'l_spam', 'A buyer looking for a product, a job seeker or a student. What do you mark?', '["Not a business","Verified","Duplicate","Spam"]', 0, 'They cannot buy PocketLink.'),
 ('m_ads_check-06', 'm_ads_check', array['ads']::text[], 'ads_check', 'Not sure after two tries. What do you do?', '["Leave it and check again later in the day","Delete it","Mark Spam","Mark Verified"]', 0, 'Do not guess.'),
 ('m_ads_check-07', 'm_ads_check', array['ads']::text[], 'l_verify_call', 'Which one question shows a real business?', '["\"What is your OTP?\"","\"Are you rich?\"","\"What do you sell?\"","\"Do you like PocketLink?\""]', 2, 'A clear answer means a real business.'),
 ('m_ads_check-08', 'm_ads_check', array['ads']::text[], 'l_verify_call', 'What does your WhatsApp check message say?', '["The price","A discount","\"Namaskar, this is PocketLink. You asked about an online shop for your business. Is this a good time to talk?\"","Nothing: just call"]', 2, 'Short, polite, about their request.'),
 ('m_ads_check-09', 'm_ads_check', array['ads']::text[], 'ads_check', 'Before Verified, what do you fix?', '["Shop name, type of business, city and area, plus a note","The price","The caller","Nothing"]', 0, 'Clean details help the caller.'),
 ('m_ads_check-10', 'm_ads_check', array['ads']::text[], 'ads_check', 'Why add a note when you verify?', '["No reason","The caller knows what you learned before calling","To slow down","For the courier"]', 1, 'Notes save the caller time.'),
 ('m_ads_check-11', 'm_ads_check', array['ads']::text[], 'ads_check', 'Which is a mistake?', '["Closing spam","Marking Verified without checking, to look fast","Checking within 30 minutes","Fixing the city"]', 1, 'Fake Verified leads waste callers'' time.'),
 ('m_ads_check-12', 'm_ads_check', array['ads']::text[], 'l_verify_call', 'On the check call the owner asks about the price. What do you do?', '["Answer briefly, say a caller will explain everything, and verify","Sell hard","Give a discount","Hang up"]', 0, 'The caller sells; you check.'),
 ('m_ads_check-13', 'm_ads_check', array['ads']::text[], 'l_spam', 'Abusive messages or a bot. What do you mark?', '["Verified","Not a business","Spam","Duplicate"]', 2, 'Spam keeps them out of everyone''s day.'),
 ('m_ads_check-14', 'm_ads_check', array['ads']::text[], 'ads_check', 'How do you know a number already exists?', '["Add leads tells you when the number is already a lead","You guess","It never happens","Ask the customer"]', 0, 'The CRM warns you.'),
 ('m_ads_check-15', 'm_ads_check', array['ads']::text[], 'ads_check', 'What happens to leads you mark Verified?', '["They go to you","Nothing","They are deleted","They are given out by the rules"]', 3, 'Checked leads go to the team.'),
 ('m_ads_check-16', 'm_ads_check', array['ads']::text[], 'ads_check', 'Why do careful checks pay you?', '["The manager likes them","They do not","Real leads become demos and paid shops: your score and your incentive","They are faster"]', 2, 'Careful beats fast.'),
 ('m_ads_check-17', 'm_ads_check', array['ads']::text[], 'l_verify_call', 'A person''s name with a business type, like "Ramesh, sarees". Can it be real?', '["Only on Sundays","Yes: check it with one question","Never","Only if they paid"]', 1, 'Many owners fill their own name.'),
 ('m_ads_check-18', 'm_ads_check', array['ads']::text[], 'l_spam', 'An ad lead has waited 45 minutes (amber). What do you do?', '["Mark Spam","Leave it","Wait for tomorrow","Check it now"]', 3, 'Amber means late.'),
 ('m_ads_check-19', 'm_ads_check', array['ads']::text[], 'l_spam', 'Why close duplicates?', '["No reason","To hide wins","So two people never call the same shop","For the courier"]', 2, 'One shop, one owner in the CRM.'),
 ('m_ads_check-20', 'm_ads_check', array['ads']::text[], 'l_spam', 'What happens to a lead you close as Spam?', '["It goes to the manager","It becomes Verified","Nobody calls it again","It is called tomorrow"]', 2, 'Closed is closed.'),
 ('m_ads_quality-01', 'm_ads_quality', array['ads']::text[], 'ads_add', 'What do you enter for one new lead?', '["A photo","Their bank account","Only a name","Shop name, mobile, type, city and where it came from"]', 3, 'Enough for a caller to start.'),
 ('m_ads_quality-02', 'm_ads_quality', array['ads']::text[], 'ads_add', 'The CRM says the number is already a lead. What do you do?', '["Delete the old one","Do not add it again","Change the number","Add it again"]', 1, 'No duplicates.'),
 ('m_ads_quality-03', 'm_ads_quality', array['ads']::text[], 'ads_add', 'Where does a lead you added wait?', '["In Check leads, until you check it","In Reports","Nowhere","With a caller"]', 0, 'Added leads wait for your check.'),
 ('m_ads_quality-04', 'm_ads_quality', array['ads']::text[], 'ads_add', 'When importing a list, which columns are needed?', '["Shop name and mobile","Only city","Only email","None"]', 0, 'Match the columns, then import.'),
 ('m_ads_quality-05', 'm_ads_quality', array['ads']::text[], 'ads_add', 'Numbers already in the CRM, in an imported list:', '["Are skipped by themselves","Are added again","Delete the old leads","Stop the import"]', 0, 'The import keeps the CRM clean.'),
 ('m_ads_quality-06', 'm_ads_quality', array['ads']::text[], 'ads_add', 'What do you pick for every import?', '["A price","Nothing","Where it came from (Facebook ad, Instagram ad, Google, expo list) and a name with the campaign","A caller"]', 2, 'Source and name make the numbers right.'),
 ('m_ads_quality-07', 'm_ads_quality', array['ads']::text[], 'ads_add', 'You import a list from Facebook Leads Center. When does the team get it?', '["Next month","At once","After you check the leads and give them out by the rules","Never"]', 2, 'Imports wait for your check.'),
 ('m_ads_quality-08', 'm_ads_quality', array['ads']::text[], 'ads_add', 'The auto-assign rules are off. What do you do?', '["Ask your manager to turn the rules on","Give leads out by hand","Keep the leads","Delete them"]', 0, 'The rules give leads out, not you.'),
 ('m_ads_quality-09', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'How do you judge a campaign?', '["By the cost per paid shop","By likes","By the number of leads","By the colour of the ad"]', 0, 'Cheap leads are worthless if they are junk.'),
 ('m_ads_quality-10', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'A third or more of a campaign''s leads are junk. What do you do?', '["Tell your manager the campaign name: the form or audience is wrong","Nothing","Delete the campaign","Mark them Verified"]', 0, 'Fix the source, not the symptoms.'),
 ('m_ads_quality-11', 'm_ads_quality', array['ads']::text[], 'l_spend', 'When do you enter ad spend?', '["Once a year","Only when asked","Never","At least once a week, and on the 1st for last month"]', 3, 'Spend makes the cost per paid shop real.'),
 ('m_ads_quality-12', 'm_ads_quality', array['ads']::text[], 'l_spend', 'Where do you enter ad spend?', '["In Settings","In Team","In My pay","Lead sources > Enter ad spend"]', 3, 'One place, per source, per month.'),
 ('m_ads_quality-13', 'm_ads_quality', array['ads']::text[], 'l_spend', 'You forgot to enter spend this month. What goes wrong?', '["Nothing","Leads stop coming","The cost per paid shop is wrong","Your salary stops"]', 2, 'Numbers without spend mislead everyone.'),
 ('m_ads_quality-14', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'A campaign row is red in Lead sources. Why?', '["It is new","It has no leads","It is paid","A third or more of its leads are junk"]', 3, 'Red means look at it.'),
 ('m_ads_quality-15', 'm_ads_quality', array['ads']::text[], 'ads_add', 'Where do Google Ads leads come from for import?', '["From Instagram","From the courier","Download the lead form answers from Google Ads","From WhatsApp"]', 2, 'Then import them like any list.'),
 ('m_ads_quality-16', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'Which is true?', '["A cheap lead is worthless if it is junk","Leads do not matter","A cheap lead is always good","Expensive leads are always good"]', 0, 'Real leads per rupee is the goal.'),
 ('m_ads_quality-17', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'Which speed numbers are watched?', '["Only monthly totals","Leads checked within 30 minutes; callers called within 5","None","Only weekends"]', 1, 'Speed turns leads into demos.'),
 ('m_ads_quality-18', 'm_ads_quality', array['ads']::text[], 'ads_add', 'You bring a list from an expo. How do you add it?', '["Type it in WhatsApp","Import it with the source \"expo list\" and the expo''s name","Do not add it","Give it to a friend"]', 1, 'Every list gets a source and a name.'),
 ('m_ads_quality-19', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'A quiet day with few new leads. What do you do?', '["Go home","Call other people''s leads","Add and import leads, then check and give them out","Nothing"]', 2, 'Quiet days are for adding leads.'),
 ('m_ads_quality-20', 'm_ads_quality', array['ads']::text[], 'ads_quality', 'A campaign brings many leads but no paid shops. What do you tell your manager?', '["Its cost per paid shop is bad: look at the form and audience","It is great","Spend more on it","Nothing"]', 0, 'Judge by paid shops.'),
 ('m_ads_rules-01', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'What makes your score?', '["Likes","Only calls","Leads checked a day, checked within 30 minutes, checked leads that reached a demo, leads added, paid shops from your leads","Only attendance"]', 2, 'Against targets your manager sets.'),
 ('m_ads_rules-02', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'What do you earn for a lead you checked?', '["The caller''s incentive","A fixed bonus","Nothing","A small amount when that shop pays and still pays after 30 days"]', 3, 'The same 30-day rule as the callers.'),
 ('m_ads_rules-03', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'Which is better for your score and incentive?', '["Checking only once a day","Marking everything Verified","Fast and careless","Careful checks"]', 3, 'Real leads reach demos and pay.'),
 ('m_ads_rules-04', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'My score shows your biggest gap. What do you do?', '["Work on it first","Hide it","Ignore it","Ask for no targets"]', 0, 'The biggest gap moves the score most.'),
 ('m_ads_rules-05', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'What does a score below 60 mean?', '["Needs work","Excellent","Good","At risk"]', 3, 'Excellent 90+, Good 75+, Needs work 60+, At risk below.'),
 ('m_ads_rules-06', 'm_ads_rules', array['ads']::text[], 'rules', 'A colleague asks for your password. What do you do?', '["Share it once","Write it on the wall","Never share it","Share it"]', 2, 'Your work is counted on your login.'),
 ('m_ads_rules-07', 'm_ads_rules', array['ads']::text[], 'rules', 'Between which hours may you call to check a lead?', '["Only Sundays","9:30 am to 8 pm","Only at night","Any time"]', 1, 'Respect people''s time.'),
 ('m_ads_rules-08', 'm_ads_rules', array['ads']::text[], 'rules', 'A shop owner wants to pay you for the plan. What do you do?', '["Never: the plan is paid only at pocketlink.store/plans","Use your UPI","Ask a friend","Take it"]', 0, 'Never touch the money.'),
 ('m_ads_rules-09', 'm_ads_rules', array['ads']::text[], 'rules', 'What is your login time?', '["The first time you open the CRM that day","When the manager says","9:30 am","Your first check"]', 0, 'Saved by itself.'),
 ('m_ads_rules-10', 'm_ads_rules', array['ads']::text[], 'l_pay', 'When does your day count as present?', '["When you open the CRM","When you arrive","When you do real work, like checking leads","Every weekday"]', 2, 'Logging in alone shows as "Logged in, no work".'),
 ('m_ads_rules-11', 'm_ads_rules', array['ads']::text[], 'rules', 'How do you ask for leave?', '["Email","Do not come","In Attendance; your manager approves it","Tell a friend"]', 2, 'Leave on record is fair for your pay.'),
 ('m_ads_rules-12', 'm_ads_rules', array['ads']::text[], 'l_pay', 'From which day is your first month''s salary counted?', '["The 1st","Your first check","Your joining day","The day you pass training"]', 2, 'Days before joining are not counted.'),
 ('m_ads_rules-13', 'm_ads_rules', array['ads']::text[], 'l_pay', 'Where is your payslip?', '["Nowhere","At the bank","In My pay, after the Owner approves it","In WhatsApp"]', 2, 'Save it as a PDF from there.'),
 ('m_ads_rules-14', 'm_ads_rules', array['ads']::text[], 'l_pay', 'Is your weekly off paid?', '["Only if you work","No","Yes","Only in December"]', 2, 'Weekly offs and holidays are paid days.'),
 ('m_ads_rules-15', 'm_ads_rules', array['ads']::text[], 'rules', 'You have a doubt about your score. Where do you ask?', '["Nowhere","A customer","Instagram","FAQ & help"]', 3, 'The answer comes back there.'),
 ('m_ads_rules-16', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'Who sets your targets?', '["Nobody","Your manager","The customers","You"]', 1, 'Targets are in Team and Settings.'),
 ('m_ads_rules-17', 'm_ads_rules', array['ads']::text[], 'ads_incentive', 'You mark a fake lead Verified. What happens?', '["It becomes real","Nothing","A caller wastes time and it never pays: bad for your score","You get a bonus"]', 2, 'Careful checks pay.'),
 ('m_ads_rules-18', 'm_ads_rules', array['ads']::text[], 'l_pay', 'After the final exam, what happens?', '["You get all leads","Training restarts","Your manager watches your checks and signs you off","Nothing"]', 2, 'The sign-off is the manager''s check.'),
 ('m_ads_rules-19', 'm_ads_rules', array['ads']::text[], 'rules', 'What may you share with someone on a check call?', '["Your password","Other shops'' orders","Only PocketLink''s own facts, prices and example shops","Other leads'' numbers"]', 2, 'Privacy keeps trust.'),
 ('m_ads_rules-20', 'm_ads_rules', array['ads']::text[], 'rules', 'Someone asks never to be contacted again. What do you do?', '["Give the number to a caller","Close the lead so nobody contacts them","Ignore it","Contact them once more"]', 1, 'Respect it.')
on conflict (id) do update set module = excluded.module, roles = excluded.roles, lesson = excluded.lesson, question = excluded.question,
  options = excluded.options, answer = excluded.answer, why = excluded.why, active = true;

commit;
