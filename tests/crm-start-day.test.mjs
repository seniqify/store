// Sales CRM part 9 (founder, 2026-12-10): "if someone marks lunch and again marks I am
// back it doesnt count time … it should start a timer of break and when click I am back
// it should stop and also they should click login button to start the time for the day
// … it should warn your login time is at 10 am although they click before 10 am and
// after 6:30 pm". Founder's answers: 30 lunch + 30 short; late by the Start tap; a day
// worked without the tap counts by work and is flagged.
// The SQL runs on local Postgres outside this suite (on top of parts 1-8).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  startRule, noStartTap, shiftOk, shiftWindow, dayClock, lateAt, lateBy, dayStatus, quietNow, monthCalendar, workRule, workRuleFromForm, istInstant,
} from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ist = (day, hm) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();
const caller = { user_id: 'c1', name: 'Asha Rao', role: 'caller', shift_start: '10:00:00', shift_end: '18:30:00', weekly_off: 0, created_at: '2026-11-01T00:00:00Z', active: true };
const rulesOn = { work_rule: { on: true, from: '2026-11-27', start_from: '2026-12-11' } };
const S = (day, extra = {}) => dayStatus({ day, today: '2026-12-15', staff: caller, holidays: new Set(), leaveDays: new Set(), rules: rulesOn, ...extra });

test('the start rule is on from its day only', () => {
  assert.equal(startRule(rulesOn, '2026-12-10'), false);
  assert.equal(startRule(rulesOn, '2026-12-11'), true);
  assert.equal(startRule({}, '2027-01-01'), false);
  assert.equal(workRule(rulesOn).start_from, '2026-12-11');
  assert.equal(workRuleFromForm({ start_from: '2026-12-11' }).start_from, '2026-12-11', 'saving Settings keeps it');
  assert.equal(workRuleFromForm({}).start_from, null);
});

test('late is judged by the Start my day tap', () => {
  const day = '2026-12-14';
  const early = { first_seen_at: ist(day, '09:00'), day_start_at: ist(day, '09:09') };
  const work = { level: 'full', first_work_at: ist(day, '11:00'), actions: 30 };
  assert.equal(lateAt({ row: early, staff: caller, rules: rulesOn, work, day }), early.day_start_at, 'the tap, not the first call');
  assert.equal(lateBy({ day, row: early, staff: caller, rules: rulesOn, work }), null, 'tapped before the shift: not late');
  assert.equal(S(day, { row: early, work }), 'present');
  const late = { first_seen_at: ist(day, '09:00'), day_start_at: ist(day, '10:30') };
  assert.equal(lateBy({ day, row: late, staff: caller, rules: rulesOn, work }).min, 30);
  assert.equal(S(day, { row: late, work }), 'late');
});

test('opening the CRM does not start the day; work without the tap counts by work and is flagged', () => {
  const day = '2026-12-14';
  const opened = { first_seen_at: ist(day, '09:00') };
  assert.equal(S(day, { row: opened, work: null }), 'nowork', 'opened, nothing done: logged in, no work');
  assert.equal(dayStatus({ day: '2026-12-15', today: '2026-12-15', staff: caller, row: opened, holidays: new Set(), leaveDays: new Set(), rules: rulesOn }), 'today', 'today: not in yet');
  const worked = { level: 'full', first_work_at: ist(day, '10:40'), actions: 30 };
  assert.equal(S(day, { row: opened, work: worked }), 'late', 'judged by the first work (10:40 on a 10:00 shift)');
  assert.equal(noStartTap({ day, row: opened, work: worked, rules: rulesOn }), true);
  assert.equal(noStartTap({ day, row: { ...opened, day_start_at: ist(day, '09:55') }, work: worked, rules: rulesOn }), false);
  assert.equal(noStartTap({ day: '2026-12-10', row: opened, work: worked, rules: rulesOn }), false, 'not before the rule');
  // before the rule nothing changes
  const old = '2026-12-09';
  const oldRow = { first_seen_at: ist(old, '09:55'), last_seen_at: ist(old, '18:00') };
  assert.equal(S(old, { row: oldRow, work: { level: 'full', first_work_at: ist(old, '10:40') } }), 'late', 'old days: first work for callers, as before');
  assert.equal(S(old, { row: oldRow, work: null }), 'present', 'old days: the login still starts the day');
});

test('the shift window, a shift typed wrong, and the guard', () => {
  const w = shiftWindow(caller, '2026-12-14');
  assert.equal(w.from, istInstant('2026-12-14', 10, 0));
  assert.equal(w.to, istInstant('2026-12-14', 18, 30));
  const typo = shiftWindow({ shift_start: '10:00', shift_end: '06:30' }, '2026-12-14');
  assert.equal(typo.to, istInstant('2026-12-15', 0, 0), '10:00 - 06:30 runs to midnight');
  assert.equal(shiftOk('10:00', '18:30'), true);
  assert.equal(shiftOk('10:00', '06:30'), false);
  assert.equal(shiftOk('10:00', '10:00'), false);
  assert.equal(shiftOk('', '18:30'), false);
});

test('the day clock: counts from the shift start and stops at the shift end', () => {
  const day = '2026-12-14';
  const row = { day_start_at: ist(day, '09:09') };
  const c = dayClock({ row, staff: caller, day, now: istInstant(day, 11, 0) });
  assert.equal(c.counted, 60, '09:09 tap on a 10:00 shift, at 11:00: one hour');
  assert.equal(c.beforeShift, true);
  const after = dayClock({ row, staff: caller, day, now: istInstant(day, 19, 30) });
  assert.equal(after.counted, 510, 'stops at 18:30');
  assert.equal(after.late, true);
  const ended = dayClock({ row: { ...row, day_end_at: ist(day, '17:00') }, staff: caller, day, now: istInstant(day, 19, 30) });
  assert.equal(ended.counted, 420);
  const none = dayClock({ row: { first_seen_at: ist(day, '09:00') }, staff: caller, day, now: istInstant(day, 9, 30) });
  assert.equal(none.started, null);
  assert.equal(none.early, true);
});

test('quiet time starts from Start my day (or the first work), never from opening the CRM', () => {
  const day = '2026-12-14';
  const rule = workRule(rulesOn);
  const now = istInstant(day, 12, 0);
  assert.equal(quietNow({ staff: caller, row: { first_seen_at: ist(day, '09:00') }, work: null, rule, today: day, now }), null, 'opened only: not started, not "quiet"');
  const q = quietNow({ staff: caller, row: { first_seen_at: ist(day, '09:00'), day_start_at: ist(day, '09:30') }, work: null, rule, today: day, now });
  assert.equal(q.min, 120, 'from the 10:00 shift start, not the 09:30 tap');
  assert.equal(quietNow({ staff: caller, row: { day_start_at: ist(day, '09:30') }, work: null, rule, today: day, now: istInstant(day, 19, 0) }), null, 'after the shift: nobody is flagged');
});

test('the calendar marks a day worked without the tap', () => {
  const rows = [{ staff_id: 'c1', day: '2026-12-14', first_seen_at: ist('2026-12-14', '09:50') }, { staff_id: 'c1', day: '2026-12-15', first_seen_at: ist('2026-12-15', '09:50'), day_start_at: ist('2026-12-15', '09:55') }];
  const works = [{ staff_id: 'c1', day: '2026-12-14', level: 'full', first_work_at: ist('2026-12-14', '10:05'), actions: 25, active_min: 300 },
    { staff_id: 'c1', day: '2026-12-15', level: 'full', first_work_at: ist('2026-12-15', '10:05'), actions: 25, active_min: 300 }];
  const cal = monthCalendar({ year: 2026, month: 12, today: '2026-12-16', staff: caller, rows, holidays: [], leaves: [], rules: rulesOn, works });
  const c14 = cal.cells.find((c) => c?.day === '2026-12-14');
  const c15 = cal.cells.find((c) => c?.day === '2026-12-15');
  assert.equal(c14.noStart, true);
  assert.equal(c14.inAt, null, 'no Start time to show');
  assert.equal(c15.noStart, false);
  assert.equal(c15.inAt, rows[1].day_start_at);
});

test('SQL: breaks in minutes, the start rule from tomorrow, undo word for word', () => {
  const fwd = read('supabase/crm-start-day-forward.sql');
  assert.match(fwd, /add column if not exists allow_min integer/);
  assert.match(fwd, /create or replace function public\.sales_break_pool\(p_kind text\)/);
  assert.match(fwd, /your lunch minutes are used up today/);
  assert.doesNotMatch(fwd, /lunch break already taken today/);
  assert.match(fwd, /'\{work_rule,start_from\}', to_jsonb\(\(public\.sales_today\(\) \+ 1\)::text\)/);
  assert.match(fwd, /not \(value->'work_rule' \? 'start_from'\)/, 'never moves a start date already set');
  assert.match(fwd, /when e\.outside then 0/);
  assert.match(fwd, /s\.role = 'field'/);
  const back = read('supabase/crm-start-day-ROLLBACK.sql');
  assert.ok(back.includes(read('supabase/crm-breaks-leads-forward.sql').match(/create or replace function public\.sales_break\(p_action[\s\S]*?\n\$fn\$;\n/)[0]), 'rollback has the part 7 sales_break word for word');
  assert.match(back, /drop column if exists allow_min/);
  assert.match(back, /value #- '\{work_rule,start_from\}'/);
});

test('screens: Start my day for everyone, warnings, break minutes, Help', () => {
  const today = read('src/crm/CrmToday.jsx');
  assert.match(today, /'Start my day'/);
  assert.match(today, /field \? await getLocation\(\) : \{ lat: null, lng: null, acc: null \}/, 'a location only for field');
  assert.match(today, /your shift starts at \{shiftFrom\}\. Your time counts from \{shiftFrom\}/);
  assert.match(today, /Your shift ended at \{shiftTo\}\. Time after it does not count\./);
  assert.match(today, /Lunch · \$\{left\.lunchLeft\} m left/);
  assert.match(today, /is working without tapping Start my day/);
  assert.match(read('src/crm/CrmAttendance.jsx'), /no Start tap/);
  assert.match(read('src/crm/CrmSettings.jsx'), /A shift must end after it starts/);
  assert.match(read('src/crm/CrmTeamPerson.jsx'), /The shift must end after it starts/);
  const faq = read('src/crm/crmFaq.js');
  assert.match(faq, /Why do I tap Start my day\?/);
  assert.match(faq, /only the minutes you were away are used/);
});
