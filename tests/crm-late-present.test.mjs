// Sales CRM part 8 (founder, 2026-12-10): "manager should have the right to mark
// late entries of employee as fully present … it should show to admin what he is
// doing like logs in admin".
//   CRM: a manager marks a late start present (Today + Attendance), with a quick
//        reason the person sees; the database rule is the old one (sales_day_set).
//   Admin: a read-only CRM manager log (days marked, leave decided, visits not
//        accepted) and the days a manager changed on each person's salary page.
// The SQL runs on local Postgres outside this suite (on top of parts 1-7).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lateBy, lateStarts, EXCUSE_REASONS, dayStatus } from '../src/crm/crmLogic.js';
import {
  managerAction, managerDays, managerDetail, managerReason, managerKindOf, filterManagerLog, shortDayLabel, timeLabel, MANAGER_KINDS,
} from '../src/admin/adminLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// 2026-12-01 is a Tuesday; Sunday is the weekly off.
const caller = { user_id: 'c1', name: 'Asha Rao', role: 'caller', shift_start: '09:30:00', weekly_off: 0, created_at: '2026-11-01T00:00:00Z', active: true };
const field = { user_id: 'f1', name: 'Ravi Field', role: 'field', shift_start: '10:00:00', weekly_off: 0, created_at: '2026-11-01T00:00:00Z', active: true };
const rules = {};
const ist = (day, hm) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();
const row = (who, day, inHm, extra = {}) => ({ staff_id: who.user_id, day, first_seen_at: ist(day, inHm), last_seen_at: ist(day, '18:30'), ...extra });
const work = (who, day, firstHm, level = 'full') => ({ staff_id: who.user_id, day, level, first_work_at: ist(day, firstHm), active_min: 300 });

test('late is judged as the calendar judges it: first real work for a caller, the login when Settings says so', () => {
  const r = row(caller, '2026-12-04', '09:25');
  const w = work(caller, '2026-12-04', '11:00');
  assert.deepEqual(lateBy({ day: '2026-12-04', row: r, staff: caller, rules, work: w }), { at: w.first_work_at, min: 90 });
  assert.equal(dayStatus({ day: '2026-12-04', today: '2026-12-10', staff: caller, row: r, holidays: new Set(), leaveDays: new Set(), rules, work: w }), 'late');
  assert.equal(lateBy({ day: '2026-12-04', row: r, staff: caller, rules: { late_from: 'open' }, work: w }), null, 'by login: on time');
  assert.equal(lateBy({ day: '2026-12-04', row: null, staff: caller, rules, work: w }), null, 'no login, nothing to excuse');
});

test('the grace minutes and field Start day', () => {
  const at = (hm) => lateBy({ day: '2026-12-03', row: row(caller, '2026-12-03', hm), staff: caller, rules: { late_from: 'open' } });
  assert.equal(at('09:44'), null);
  assert.equal(at('09:46').min, 16);
  assert.equal(lateBy({ day: '2026-12-03', row: row(caller, '2026-12-03', '09:50'), staff: caller, rules: { late_from: 'open', grace_min: 30 } }), null);
  const fr = { staff_id: 'f1', day: '2026-12-03', day_start_at: ist('2026-12-03', '11:15'), first_seen_at: ist('2026-12-03', '09:00') };
  assert.equal(lateBy({ day: '2026-12-03', row: fr, staff: field, rules, work: work(field, '2026-12-03', '12:00') }).min, 75, 'field: by Start day');
});

test('late starts to mark present: Late, or Half day after a late start; not marked by hand, not their own, newest first', () => {
  const rows = [
    row(caller, '2026-12-02', '09:20'),                                      // on time
    row(caller, '2026-12-03', '10:40'),                                      // late
    row(caller, '2026-12-04', '11:30'),                                      // late and only half the work
    row(caller, '2026-12-05', '10:50', { status_override: 'present', note: 'Client visit' }), // already marked
    row(caller, '2026-12-08', '09:31'),                                      // inside the grace
    row(field, '2026-12-03', '10:30', { day_start_at: ist('2026-12-03', '10:45') }),          // field late by Start day
  ];
  const works = [
    work(caller, '2026-12-02', '09:30'), work(caller, '2026-12-03', '10:40'), work(caller, '2026-12-04', '11:30', 'half'),
    work(caller, '2026-12-05', '10:50'), work(caller, '2026-12-08', '09:35'), work(field, '2026-12-03', '11:00'),
  ];
  const list = lateStarts({ year: 2026, month: 12, today: '2026-12-10', people: [caller, field], rows, works, leaves: [], holidays: [], rules });
  assert.deepEqual(list.map((x) => [x.staff.user_id, x.day, x.status, x.min]), [
    ['c1', '2026-12-04', 'half', 120],
    ['c1', '2026-12-03', 'late', 70],
    ['f1', '2026-12-03', 'late', 45],
  ]);
  assert.deepEqual(lateStarts({ year: 2026, month: 12, today: '2026-12-03', people: [caller], rows, works, leaves: [], holidays: [], rules }).map((x) => x.day),
    ['2026-12-03'], 'days after today are not listed');
  assert.deepEqual(lateStarts({ year: 2026, month: 12, today: '2026-12-10', people: [], rows, works, leaves: [], holidays: [], rules }), [], 'nobody given, nothing listed');
});

test('quick reasons for a work late start', () => {
  assert.ok(EXCUSE_REASONS.length >= 3 && EXCUSE_REASONS.every((r) => r.length >= 3 && r.length <= 300));
  assert.ok(EXCUSE_REASONS.some((r) => /client|field/i.test(r)));
});

test('Admin: each manager action in words', () => {
  const base = { by_name: 'Rohan', name: 'Asha Rao', day_from: '2026-12-04', day_to: '2026-12-04' };
  assert.equal(managerAction({ ...base, kind: 'day', was: null, now: 'present' }), 'Automatic → Present');
  assert.equal(managerAction({ ...base, kind: 'day', was: 'late', now: 'present' }), 'Late → Present');
  assert.equal(managerAction({ ...base, kind: 'day', was: 'present', now: null }), 'Present → Automatic');
  assert.equal(managerAction({ ...base, kind: 'leave', now: 'approved' }), 'Leave approved');
  assert.equal(managerAction({ ...base, kind: 'leave', now: 'rejected' }), 'Leave not approved');
  assert.equal(managerAction({ ...base, kind: 'cancel', was: 'approved', now: 'cancelled' }), 'Approved leave cancelled');
  assert.equal(managerAction({ ...base, kind: 'cancel', was: 'pending', now: 'cancelled' }), 'Leave request cancelled');
  assert.equal(managerAction({ ...base, kind: 'visit', now: 'rejected' }), 'Visit not accepted');
});

test('Admin: days, details and reasons', () => {
  assert.equal(shortDayLabel('2026-12-04'), 'Fri 4 Dec');
  assert.equal(timeLabel(ist('2026-12-04', '11:00')), '11:00 am');
  assert.equal(managerDays({ day_from: '2026-12-04', day_to: '2026-12-04' }), 'Fri 4 Dec');
  assert.equal(managerDays({ day_from: '2026-12-21', day_to: '2026-12-23' }), 'Mon 21 Dec – Wed 23 Dec');
  assert.equal(managerDays({ day_from: '2026-12-21', day_to: '2026-12-21', half: 'second' }), 'Mon 21 Dec · second half');
  const day = { kind: 'day', in_at: ist('2026-12-04', '09:25'), first_work_at: ist('2026-12-04', '11:00'), shift_start: '09:30', note: 'Client visit first' };
  assert.equal(managerDetail(day), 'in 9:25 am · first work 11:00 am · shift from 09:30');
  assert.equal(managerReason(day), 'Client visit first');
  assert.equal(managerDetail({ kind: 'visit', note: 'Sai Sarees' }), 'Shop: Sai Sarees');
  assert.equal(managerReason({ kind: 'visit', note: 'Sai Sarees' }), '', 'a visit has no reason: its note is the shop');
  assert.equal(managerDetail({ kind: 'leave', note: 'Family function' }), '');
});

test('Admin: the log is cut by kind (a cancelled leave is leave) and person', () => {
  const rows = [
    { id: 'day:1', kind: 'day', staff_id: 'a' }, { id: 'leave:2', kind: 'leave', staff_id: 'a' },
    { id: 'cancel:2', kind: 'cancel', staff_id: 'b' }, { id: 'visit:3', kind: 'visit', staff_id: 'b' },
  ];
  assert.equal(managerKindOf(rows[2]), 'leave');
  assert.deepEqual(filterManagerLog(rows, { kind: 'leave' }).map((x) => x.id), ['leave:2', 'cancel:2']);
  assert.deepEqual(filterManagerLog(rows, { person: 'b' }).map((x) => x.id), ['cancel:2', 'visit:3']);
  assert.deepEqual(filterManagerLog(rows, { kind: 'day', person: 'b' }), []);
  assert.equal(filterManagerLog(rows).length, 4);
  assert.deepEqual(MANAGER_KINDS.map(([k]) => k), ['', 'day', 'leave', 'visit']);
});

test('SQL: Admin only, read only, undo removes just the log', () => {
  const fwd = read('supabase/crm-manager-log-forward.sql');
  const body = fwd.slice(fwd.indexOf('as $fn$'), fwd.lastIndexOf('$fn$;'));
  assert.match(body, /admin_can\('people'\) or public\.admin_can\('salary'\)/);
  assert.doesNotMatch(body, /\binsert into\b|\bupdate public\.|\bdelete from\b/i, 'the log never writes');
  assert.match(fwd, /revoke all on function public\.admin_manager_log\(date, date, uuid, text\) from public, anon;/);
  assert.match(body, /cancelled_by <> l\.staff_id/, 'a person cancelling their own request is not listed');
  assert.match(body, /limit 1000/);
  const back = read('supabase/crm-manager-log-ROLLBACK.sql');
  assert.match(back, /drop function if exists public\.admin_manager_log\(date, date, uuid, text\);/);
  assert.doesNotMatch(back, /sales_day_changes\b.*(drop|delete|truncate)/i);
  const verify = read('supabase/crm-manager-log-verify.sql');
  for (const t of ['sales_day_changes', 'sales_attendance', 'sales_leave', 'nobody changes their own day']) assert.ok(verify.includes(t), t);
});

test('screens: wired where the founder will look', () => {
  const app = read('src/admin/AdminApp.jsx');
  assert.match(app, /\['manager-log', 'CRM manager log', 'list'\]/);
  assert.match(app, /<Route path="manager-log" element={<AdminManagerLog \/>} \/>/);
  assert.match(read('src/admin/AdminSalary.jsx'), /managerLog\(month, monthEnd\(month\), userId, 'day'\)/);
  assert.match(read('src/crm/CrmToday.jsx'), /<MarkPresent person={p\.s} day={today} onDone={load} \/>/);
  assert.match(read('src/crm/CrmAttendance.jsx'), /Days your manager changed/);
  assert.match(read('src/crm/crmFaq.js'), /I was late because of work\. Can it count as present\?/);
});
