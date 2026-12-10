// Founder, 2026-12-10: Gayatri and Tahura joined on 8 Dec, but the CRM calendar
// showed 2-7 Dec as Absent (it started from the day their login was made), with no
// way to mark them "not applicable". Days before the joining day (Admin › Salary
// setup) now show "Before joining": not absent, not a working day, not paid, the
// same as the payslip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayStatus, monthCalendar, attendancePercent, DAY_STATUS } from '../src/crm/crmLogic.js';
import { computePay } from '../src/utils/payroll.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ist = (day, hm) => new Date(Date.parse(`${day}T${hm}:00+05:30`)).toISOString();
// Login made on 2 Dec, joined on 8 Dec; Sunday off. 8, 9, 10 worked.
const tahura = { user_id: 't', name: 'Tahura', role: 'ads', shift_start: '10:00:00', shift_end: '18:30:00', weekly_off: 0, created_at: '2026-12-02T04:00:00Z', active: true };
const rows = ['2026-12-08', '2026-12-09', '2026-12-10'].map((d) => ({ staff_id: 't', day: d, first_seen_at: ist(d, '09:55'), last_seen_at: ist(d, '18:40') }));
const cal = (staff) => monthCalendar({ year: 2026, month: 12, today: '2026-12-10', staff, rows, holidays: [], leaves: [], rules: {}, works: [] });

test('before the joining day: "Before joining", not Absent', () => {
  const joined = { ...tahura, joined_on: '2026-12-08' };
  const S = (day, row = null) => dayStatus({ day, today: '2026-12-10', staff: joined, row, holidays: new Set(), leaveDays: new Set(), rules: {} });
  assert.equal(S('2026-12-04'), 'not_joined');
  assert.equal(S('2026-12-06'), 'not_joined', 'a weekly off before joining too');
  assert.equal(S('2026-12-07', { status_override: 'present' }), 'not_joined', 'a mark by hand does not count before joining (as on the payslip)');
  assert.equal(S('2026-12-08', rows[0]), 'present');
  assert.equal(DAY_STATUS.not_joined.label, 'Before joining');
  // without a joining day nothing changes: the login day still starts it
  assert.equal(dayStatus({ day: '2026-12-04', today: '2026-12-10', staff: tahura, row: null, holidays: new Set(), leaveDays: new Set(), rules: {} }), 'absent');
});

test('the month: no absences, working days and attendance from the joining day', () => {
  const before = cal(tahura);
  assert.equal(before.counts.absent, 5, 'today: 2, 3, 4, 5, 7 were Absent');
  const after = cal({ ...tahura, joined_on: '2026-12-08' });
  assert.equal(after.counts.absent, 0);
  assert.equal(after.counts.present, 3);
  assert.equal(after.workedSoFar, 3, 'only 8, 9, 10 are working days so far');
  assert.equal(attendancePercent(after.counts, after.workedSoFar, after.leaveSoFar), 100);
  assert.equal(after.workingDays, 21, '8-31 December less 3 Sundays');
});

test('the payslip agrees: paid from the joining day', () => {
  const pay = computePay({
    month: '2026-12-01', today: '2026-12-10', staff: tahura, person: { base_monthly: 31000, joined_on: '2026-12-08' }, rules: {}, workRules: {},
    attendance: rows, holidays: [], leaves: [], works: [], visits: [], incentives: [], advances: [],
  });
  assert.equal(pay.days.not_joined, 7, '1-7 December: before joining');
  assert.equal(pay.days.absent, 0);
  assert.equal(pay.days.present, 3);
});

test('screens: Attendance reads the joining days and explains the day', () => {
  const a = read('src/crm/CrmAttendance.jsx');
  assert.match(a, /isManager \? teamPayStatus\(\)\.catch\(\(\) => \[\]\) : Promise\.resolve\(\[\]\)/);
  assert.match(a, /joined_on: joined\[s\.user_id\] \|\| null/);
  assert.match(a, /not counted and not paid\. The joining day is set in Admin › Salary setup\./);
});
