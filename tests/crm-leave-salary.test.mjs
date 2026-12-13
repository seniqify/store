// CRM leave v2 and salary rules (founder, 2026-12-03/04): paid leave everyone
// can see, half days, cancel, a reason for no, and salary that follows leave,
// holidays, late (by real work), work on a day off, and the last working day.
// The SQL runs on local Postgres outside this suite (862 checks on top of CRM
// parts 1-6, salary and profile).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computePay, leavePart, monthPays, payrollRules, PAY_DAY } from '../src/utils/payroll.js';
import { leaveBook, leaveBooks, requestDays, dayPay, halfDays } from '../src/utils/leaveBook.js';
import { dayStatus, monthCalendar, istInstant, attendancePercent, leaveDaySet, halfLeaveMap, lateAt } from '../src/crm/crmLogic.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const iso = (day, h, m = 0) => new Date(istInstant(day, h, m)).toISOString();
const JAN = Array.from({ length: 31 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`);
const sun = (d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;
const sneha = { user_id: 'u1', name: 'Sneha K', role: 'caller', weekly_off: 0, shift_start: '10:00', shift_end: '18:30', created_at: '2026-12-08T04:00:00Z' };
const person = { user_id: 'u1', base_monthly: 14000, joined_on: '2026-12-08', prof_tax: 'none', active: true };
const workedDays = (skip = []) => JAN.filter((d) => !sun(d) && !skip.includes(d))
  .map((d) => ({ staff_id: 'u1', day: d, first_seen_at: iso(d, 9, 50), last_seen_at: iso(d, 18, 30) }));
const wedding = { id: 'L1', staff_id: 'u1', from_day: '2027-01-22', to_day: '2027-01-25', status: 'approved' };
const jan = (over = {}) => ({
  month: '2027-01-01', today: '2027-02-01', staff: sneha, person, rules: {}, workRules: {}, attendance: workedDays(['2027-01-22', '2027-01-23', '2027-01-25']),
  holidays: [], leaves: [wedding], works: [], visits: [], incentives: [], advances: [], leaveLeft: 0.5, ...over,
});

test('the allowance covers whole days, then a half, then nothing', () => {
  assert.equal(leavePart(1.5, 0, 1), 1);
  assert.equal(leavePart(1.5, 1, 1), 0.5);
  assert.equal(leavePart(1.5, 1.5, 1), 0);
  assert.equal(leavePart(1, 0.5, 0.5), 0.5);
  assert.equal(leavePart(1, 1, 0.5), 0);
  const r = payrollRules({});
  assert.equal(r.leave_back_days, 7); assert.equal(r.half_day_leave, true); assert.equal(r.off_comp, true);
  assert.equal(payrollRules({ leave_back_days: 99 }).leave_back_days, 31);
});

test('the mockup: 22-25 Jan with 1½ days left is 1½ paid and 1½ without pay (₹677)', () => {
  const p = computePay(jan());
  const st = Object.fromEntries(p.cells.filter(Boolean).map((c) => [c.day, c.status]));
  assert.equal(st['2027-01-22'], 'leave_paid');
  assert.equal(st['2027-01-23'], 'leave_halfpaid');
  assert.equal(st['2027-01-24'], 'off', 'a Sunday inside the leave is the weekly off, still paid');
  assert.equal(st['2027-01-25'], 'leave_unpaid');
  assert.equal(p.days.unpaid, 1.5);
  assert.equal(p.days.leave_used, 1.5);
  assert.equal(p.days.leave_left, 0);
  assert.equal(p.lines.find((l) => l.kind === 'base').amount, Math.round(14000 - (14000 / 31) * 1.5));
  assert.equal(Math.round((14000 / 31) * 1.5), 677);
});

test('half-day leave: the leave half from the allowance, the other half as worked', () => {
  const half = { id: 'H1', staff_id: 'u1', from_day: '2027-01-12', to_day: '2027-01-12', half: 'first', status: 'approved' };
  const rows = workedDays().map((r) => (r.day === '2027-01-12' ? { ...r, first_seen_at: iso(r.day, 14, 5), last_seen_at: iso(r.day, 18, 40) } : r));
  const p = computePay(jan({ leaves: [half], attendance: rows, leaveLeft: 0 }));
  const c = p.cells.find((x) => x && x.day === '2027-01-12');
  assert.equal(c.status, 'leave_half');
  assert.equal(c.paid, 1, 'worked the second half: a full paid day');
  assert.equal(p.days.leave_used, 0.5);
  assert.equal(p.days.unpaid, 0);
  const away = workedDays(['2027-01-12']);
  const q = computePay(jan({ leaves: [half], attendance: away, leaveLeft: 0 }));
  assert.equal(q.cells.find((x) => x && x.day === '2027-01-12').paid, 0.5, 'did not come for the other half: half paid');
  const none = computePay(jan({ leaves: [half], attendance: away, leaveLeft: 0, rules: { paid_leave: 0 } }));
  assert.equal(none.cells.find((x) => x && x.day === '2027-01-12').paid, 0, 'no allowance and no work: not paid');
  // Full days ignore half-day rows and the other way round.
  assert.equal(leaveDaySet([half, wedding], 'u1').has('2027-01-12'), false);
  assert.equal(halfLeaveMap([half, wedding], 'u1').get('2027-01-12'), 'first');
});

test('real work on a weekly off: paid as usual, plus a paid day off back', () => {
  const works = [{ staff_id: 'u1', day: '2027-01-10', level: 'full', active_min: 300 }, { staff_id: 'u1', day: '2027-01-17', level: 'half', active_min: 120 }];
  const p = computePay(jan({ works }));
  assert.equal(p.cells.find((x) => x && x.day === '2027-01-10').status, 'off_worked');
  assert.equal(p.days.comp_off, 1.5);
  assert.equal(p.days.unpaid, 0, 'the day off back pays the rest of the wedding');
  assert.equal(p.days.leave_left, 0);
  const off = computePay(jan({ works, rules: { off_comp: false } }));
  assert.equal(off.days.comp_off, 0);
  assert.equal(off.days.unpaid, 1.5, 'with the rule off, no day back');
  assert.ok(PAY_DAY.off_worked.paid === 1);
});

test('the last working day: nothing after it is paid, and the month can close early', () => {
  const p = computePay(jan({ person: { ...person, left_on: '2027-01-15' }, today: '2027-01-20', leaves: [], attendance: workedDays() }));
  const after = p.cells.filter((c) => c && c.day > '2027-01-15');
  assert.ok(after.every((c) => c.status === 'left' && c.paid === 0));
  assert.equal(p.complete, true, 'no days left to come');
  assert.equal(p.days.left, 16);
  assert.equal(p.lines.find((l) => l.kind === 'base').amount, Math.round(14000 - (14000 / 31) * 16));
  const d = { month: '2027-02-01', today: '2027-02-10', settings: {}, work_rules: {}, staff: [sneha], people: [{ ...person, left_on: '2027-01-15' }], attendance: [], holidays: [], leaves: [], works: [], visits: [], incentives: [], advances: [], leave_left: {} };
  assert.equal(monthPays(d).length, 0, 'no salary for the month after leaving');
  assert.equal(monthPays({ ...d, month: '2027-01-01' }).length, 1, 'the last month still has one');
});

test('late is judged by the first real work, once the work rule applies', () => {
  const row = { first_seen_at: iso('2027-01-12', 9, 55), last_seen_at: iso('2027-01-12', 18, 30) };
  const work = { level: 'full', first_work_at: iso('2027-01-12', 11, 30) };
  const args = { day: '2027-01-12', today: '2027-01-13', staff: sneha, row, holidays: new Set(), leaveDays: new Set(), rules: { grace_min: 15 } };
  assert.equal(dayStatus({ ...args, work }), 'late', 'opened at 9:55, first call 11:30: late');
  assert.equal(dayStatus({ ...args, work, rules: { grace_min: 15, late_from: 'open' } }), 'present', 'the old way stays available');
  assert.equal(dayStatus({ ...args, work: { ...work, level: null } }), 'present', 'days before the work rule keep the login time');
  assert.equal(dayStatus({ ...args, work, staff: { ...sneha, role: 'field' } }), 'present', 'field staff: Start day, where they are');
  assert.equal(lateAt({ row, staff: sneha, rules: {}, work }), work.first_work_at);
});

test('the calendar shows half-day leave and work on a day off, and attendance stays fair', () => {
  const half = { id: 'H1', staff_id: 'u1', from_day: '2027-01-12', to_day: '2027-01-12', half: 'second', status: 'approved' };
  const rows = workedDays().map((r) => (r.day === '2027-01-12' ? { ...r, last_seen_at: iso(r.day, 14, 0) } : r));
  const works = [{ staff_id: 'u1', day: '2027-01-10', level: 'full', active_min: 300 }];
  const cal = monthCalendar({ year: 2027, month: 1, today: '2027-01-20', staff: sneha, rows, holidays: [], leaves: [half], rules: {}, works });
  const c12 = cal.cells.find((c) => c && c.day === '2027-01-12');
  assert.equal(c12.status, 'leave_half'); assert.equal(c12.half, 'second');
  assert.equal(cal.cells.find((c) => c && c.day === '2027-01-10').status, 'off_worked');
  assert.equal(cal.cells.find((c) => c && c.day === '2027-01-17').status, 'off', 'no work: a plain weekly off');
  assert.equal(attendancePercent(cal.counts, cal.workedSoFar, cal.leaveSoFar), 100);
});

test('the paid leave book: the mockup numbers, a skipped month, the carry limit, a day off back', () => {
  const p = { user_id: 'u1', weekly_off: 0, created_at: sneha.created_at, joined_on: '2026-12-08', left_on: null };
  const dec17 = { id: 'H0', staff_id: 'u1', from_day: '2026-12-17', to_day: '2026-12-17', half: 'second', status: 'approved' };
  const b = leaveBook({ person: p, rules: {}, slips: [], leaves: [dec17], today: '2027-01-13' });
  assert.equal(b.months[0].month, '2026-12-01'); assert.equal(b.months[0].left, 0.5);
  assert.equal(b.now, 1.5, 'December’s ½ carried with no payslip, plus January’s 1');
  assert.equal(b.carryInto('2027-01-01'), 0.5);
  assert.deepEqual(b.entries.map((e) => [e.kind, e.day, e.left]), [['add', '2026-12-08', 1], ['used', '2026-12-17', 0.5], ['carry', '2026-12-31', 0.5], ['add', '2027-01-01', 1.5]]);
  const ask = { id: 'new', staff_id: 'u1', from_day: '2027-01-22', to_day: '2027-01-25' };
  const w = leaveBook({ person: p, rules: {}, leaves: [dec17], today: '2027-01-13', extra: ask });
  assert.deepEqual([w.alloc.new.paid, w.alloc.new.unpaid], [1.5, 1.5]);
  assert.deepEqual(w.alloc.new.days.map((d) => [d.day, d.paid]), [['2027-01-22', 1], ['2027-01-23', 0.5], ['2027-01-25', 0]]);
  // From an approved payslip, whatever December's leave says.
  const s = leaveBook({ person: p, rules: {}, slips: [{ month: '2026-12-01', left: 0 }], leaves: [dec17], today: '2027-01-13' });
  assert.equal(s.carryInto('2027-01-01'), 0); assert.equal(s.now, 1);
  // The carry limit.
  const old = { ...p, joined_on: '2026-01-05', created_at: '2026-01-05T04:00:00Z' };
  const lim = leaveBook({ person: old, rules: { leave_carry_max: 3 }, today: '2026-12-13' });
  assert.equal(lim.carryInto('2026-12-01'), 3);
  assert.equal(lim.now, 4);
  // A Sunday's real work gives a day back.
  const c = leaveBook({ person: p, rules: {}, leaves: [dec17], comp: [{ staff_id: 'u1', day: '2027-01-10', level: 'full' }], today: '2027-01-13' });
  assert.equal(c.now, 2.5);
  // Books for everyone from sales_leave_book().
  const all = leaveBooks({ today: '2027-01-13', rules: {}, people: [{ ...p, slips: [] }], leaves: [dec17], holidays: [], comp: [] });
  assert.equal(all.get('u1').now, 1.5);
});

test('the book and the payslip agree on what carries into the next month', () => {
  const p = { user_id: 'u1', weekly_off: 0, created_at: sneha.created_at, joined_on: '2026-12-08', left_on: null };
  const b = leaveBook({ person: p, rules: {}, leaves: [wedding], today: '2027-02-01', target: '2027-01-01' });
  const pay = computePay(jan({ leaveLeft: b.carryInto('2027-01-01') }));
  const feb = leaveBook({ person: p, rules: {}, leaves: [wedding], today: '2027-02-01' });
  assert.equal(pay.days.leave_left, feb.carryInto('2027-02-01'));
  assert.equal(monthPays({ month: '2027-01-01', today: '2027-02-01', settings: {}, work_rules: {}, staff: [sneha], people: [person],
    attendance: jan().attendance, holidays: [], leaves: [wedding], works: [], visits: [], incentives: [], advances: [], leave_left: {} },
  { leaveLeftFor: () => b.carryInto('2027-01-01') })[0].days.leave_left, 0);
});

test('request previews, a day’s pay and halves', () => {
  const days = requestDays({ from: '2027-01-22', to: '2027-01-25', person: { weekly_off: 0 }, holidays: [{ day: '2027-01-26' }] });
  assert.deepEqual(days.map((d) => d.kind), ['leave', 'leave', 'off', 'leave']);
  assert.deepEqual(requestDays({ from: '2027-01-26', to: '2027-01-26', person: { weekly_off: 0 }, holidays: [{ day: '2027-01-26' }] }).map((d) => d.kind), ['holiday']);
  assert.equal(requestDays({ from: '2027-01-12', to: '2027-01-30', half: 'first', person: { weekly_off: 0 } }).length, 1);
  assert.equal(Math.round(dayPay({ base: 14000, month: '2027-01-01', rules: {} })), 452);
  assert.equal(Math.round(dayPay({ base: 14000, month: '2027-01-01', rules: { day_rate: 'working' }, weeklyOff: 0 })), 538);
  assert.equal(dayPay({ base: 0, month: '2027-01-01', rules: {} }), null);
  assert.deepEqual([halfDays(1.5), halfDays(0.5), halfDays(2), halfDays(0)], ['1½', '½', '2', '0']);
});

test('wiring: the CRM and Admin use the checked functions, never the tables', () => {
  const svc = read('src/crm/crmService.js');
  assert.doesNotMatch(svc, /from\('sales_leave'\)\.(insert|update)/, 'no direct leave writes');
  assert.doesNotMatch(svc, /from\('sales_attendance'\)\.upsert/, 'no direct attendance marks');
  for (const fn of ['sales_leave_ask', 'sales_leave_decide', 'sales_leave_cancel', 'sales_day_set', 'sales_leave_book']) assert.match(svc, new RegExp(`rpc\\('${fn}'`), fn);
  assert.match(read('src/admin/adminService.js'), /rpc\('admin_payroll_left_save'|'admin_payroll_left_save'/);
  const att = read('src/crm/CrmAttendance.jsx');
  assert.doesNotMatch(att, /\['present', 'late', 'half', 'absent', 'leave'\]/, '"Leave" is no longer a hand mark');
  const safety = read('tests/sql-paste-safety.test.mjs');
  for (const f of ['crm-leave-salary-forward.sql', 'crm-leave-salary-ROLLBACK.sql']) assert.ok(safety.includes(`'supabase/${f}'`), `${f} is checked for paste safety`);
});

test('Admin Salary setup: the bank account field keeps the digits typed', () => {
  const s = read('src/admin/AdminSalarySetup.jsx');
  assert.doesNotMatch(s, /replace\(\/\[\^ds\]\/g/, 'the old filter threw every digit away');
  assert.match(s, /acc1: e\.target\.value\.replace\(\/\[\^\\d\\s\]\/g, ''\)/);
  assert.match(s, /f\.acc1\.replace\(\/\\s\/g, ''\)/);
});

test('no salary for a month the person had not joined yet (founder, 2026-12-04)', () => {
  const d = { month: '2026-11-01', today: '2026-12-04', settings: {}, work_rules: {}, staff: [sneha, { ...sneha, user_id: 'u2', name: 'Roshan' }],
    people: [{ ...person, joined_on: '2026-12-08' }, { ...person, user_id: 'u2', joined_on: '2026-11-15' }],
    attendance: [], holidays: [], leaves: [], works: [], visits: [], incentives: [], advances: [], leave_left: {} };
  const pays = monthPays(d);
  assert.deepEqual(pays.map((p) => p.user_id), ['u2'], 'joins in December: nothing for November; joined mid-November: paid from then');
  assert.equal(monthPays({ ...d, month: '2026-12-01', today: '2027-01-04' }).length, 2, 'December includes both');
});

test('Admin Salary: tick who to include; drafts and approval act only on them', () => {
  const s = read('src/admin/AdminSalary.jsx');
  assert.match(s, /const toMake = pays\.filter\(\(p\) => \{ const s = slips\.find\(\(x\) => x\.user_id === p\.user_id\); return \(!s \|\| s\.status === 'draft'\) && picked\(p\.user_id\); \}\);/);
  assert.match(s, /payrollApprove\(month, drafts\.map\(\(s\) => s\.id\), null\)/, 'approve sends only the ticked drafts');
  assert.doesNotMatch(s, /payrollApprove\(month, null, null\)/, 'never "approve everyone" behind the ticks');
  assert.match(s, /aria-label=\{`Include \$\{r\.name\}`\}/);
  assert.match(s, /await payrollUnapprove\(s\.id, why\);\n    await payrollDraftRemove\(s\.id, why\);/, 'a salary made before someone joined can be removed, with the reason logged');
});
