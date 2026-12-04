// Paid leave, month by month, for one person: what each month adds, what
// approved leave uses (in date order, in halves), the day off back for real
// work on a weekly off or holiday, and what moves to the next month (up to the
// carry limit). It mirrors computePay's leave steps, so the balance the CRM
// shows, the paid / without-pay split of a request, and the payslip agree.
//
// It starts from the last approved payslip's "leave left" before the month in
// question, or from the joining day; months without an approved payslip are
// worked out from the leave itself, so a month whose salary was not run never
// loses anyone their leave. Data: sales_leave_book() (no money in it).
import { payrollRules, leavePart, monthOf, monthEnd, addMonths, monthDays } from './payroll.js';
import { istDate } from '../crm/crmLogic.js';

const addDay = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();

/**
 * book = leaveBook({ person, rules, slips, leaves, holidays, comp, today, target, extra })
 *   person  { user_id, weekly_off, created_at, joined_on, left_on }  (sales_leave_book().people[i])
 *   slips   [{ month, left }] approved or paid payslips
 *   leaves  any leave; only approved ones (and `extra`) count
 *   comp    [{ staff_id, day, level }] real work on a weekly off or holiday
 *   target  the month whose starting balance matters (default: this month)
 *   extra   a request to count as if approved (the preview of a new or waiting one)
 * Returns { months, entries, alloc, now, carryInto(month), startMonth, nextAddOn }.
 */
export function leaveBook({ person, rules, slips = [], leaves = [], holidays = [], comp = [], today = istDate(), target = null, extra = null }) {
  const r = payrollRules(rules);
  const uid = person?.user_id;
  const nowMonth = monthOf(today);
  const tMonth = target ? monthOf(target) : nowMonth;
  const start = person?.joined_on || (person?.created_at ? istDate(Date.parse(person.created_at)) : today);
  const anchor = (slips || []).filter((s) => monthOf(s.month) < tMonth).sort((a, b) => (a.month < b.month ? 1 : -1))[0] || null;
  const holidaySet = new Set((holidays || []).map((h) => h.day || h));
  const off = (day) => weekdayOf(day) === Number(person?.weekly_off ?? 0) || holidaySet.has(day);

  const counted = (leaves || []).filter((l) => (!uid || l.staff_id === uid) && l.status === 'approved' && (!extra || l.id !== extra.id));
  if (extra) counted.push({ ...extra, status: 'approved' });
  const byDay = new Map();
  for (const l of counted) {
    if (l.half) { byDay.set(l.from_day, { id: l.id, want: 0.5 }); continue; }
    for (let d = l.from_day; d <= l.to_day; d = addDay(d, 1)) if (!byDay.has(d)) byDay.set(d, { id: l.id, want: 1 });
  }
  const compBy = new Map((comp || []).filter((x) => (!uid || x.staff_id === uid) && (x.level === 'full' || x.level === 'half')).map((x) => [x.day, x.level === 'half' ? 0.5 : 1]));

  const lastLeave = counted.reduce((a, l) => (l.to_day > a ? l.to_day : a), '');
  let until = [nowMonth, tMonth, lastLeave ? monthOf(lastLeave) : nowMonth].sort().pop();
  const cap = addMonths(nowMonth, 12);
  if (until > cap) until = cap;
  if (person?.left_on && monthOf(person.left_on) < until) until = monthOf(person.left_on);

  const firstMonth = anchor ? addMonths(monthOf(anchor.month), 1) : monthOf(start);
  let carry = anchor ? Math.max(0, Number(anchor.left) || 0) : 0;
  const months = [];
  const entries = [];
  const alloc = {};
  if (anchor) entries.push({ day: monthEnd(monthOf(anchor.month)), kind: 'slip', amount: carry, left: carry, month: monthOf(anchor.month) });

  for (let m = firstMonth; m <= until; m = addMonths(m, 1)) {
    const end = monthEnd(m);
    if (start > end) { months.push({ month: m, carry, add: 0, comp: 0, used: 0, unpaid: 0, left: carry, next: carry }); continue; }
    const add = r.paid_leave;
    let avail = carry + add;
    let used = 0, unpaid = 0, compSum = 0;
    const addDayOn = start > m ? start : m;
    if (add) entries.push({ day: addDayOn, kind: 'add', amount: add, left: avail, month: m, joined: start > m });
    const usedIn = new Map();
    for (let d = m, n = 1; n <= monthDays(m); n++, d = addDay(d, 1)) {
      if (d < start) continue;
      if (person?.left_on && d > person.left_on) break;
      if (off(d)) {
        const g = compBy.get(d);
        if (r.off_comp && g && d < today) { avail += g; compSum += g; entries.push({ day: d, kind: 'comp', amount: g, left: avail - used, month: m }); }
        continue;
      }
      const lv = byDay.get(d);
      if (!lv) continue;
      const part = leavePart(avail, used, lv.want);
      used += part;
      unpaid += lv.want - part;
      const a = alloc[lv.id] || (alloc[lv.id] = { paid: 0, unpaid: 0, days: [] });
      a.paid += part; a.unpaid += lv.want - part;
      a.days.push({ day: d, want: lv.want, paid: part });
      const u = usedIn.get(lv.id) || { day: d, paid: 0, unpaid: 0 };
      u.paid += part; u.unpaid += lv.want - part;
      usedIn.set(lv.id, u);
    }
    for (const [id, u] of usedIn) entries.push({ day: u.day, kind: 'used', amount: -u.paid, unpaid: u.unpaid, leaveId: id, month: m });
    const left = Math.max(0, avail - used);
    const next = Math.min(r.leave_carry_max, left);
    months.push({ month: m, carry, add, comp: compSum, used, unpaid, left, next, capped: left - next });
    if (m < nowMonth) entries.push({ day: end, kind: 'carry', amount: next, capped: left - next, left: next, month: m });
    carry = next;
  }
  // A running "left" for the entries in day order.
  entries.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : ORDER[a.kind] - ORDER[b.kind]));
  let run = 0;
  for (const e of entries) {
    if (e.kind === 'slip' || e.kind === 'carry') run = e.amount;
    else run += e.amount;
    e.left = Math.max(0, run);
  }
  const at = (month) => months.find((x) => x.month === month);
  const nowRow = at(nowMonth);
  return {
    months, entries, alloc, startMonth: firstMonth,
    now: nowRow ? nowRow.left : carry,
    nextAddOn: person?.left_on && person.left_on < addMonths(nowMonth, 1) ? null : addMonths(nowMonth, 1),
    carryInto: (month) => {
      const row = at(monthOf(month));
      if (row) return row.carry;
      if (monthOf(month) < firstMonth) return anchor ? Math.max(0, Number(anchor.left) || 0) : 0;
      return months.length ? months[months.length - 1].next : carry;
    },
  };
}
const ORDER = { slip: 0, add: 1, comp: 2, used: 3, carry: 4 };

/** The book for each person in sales_leave_book()'s data, by user id. */
export function leaveBooks(data, { today, target, extraFor } = {}) {
  const out = new Map();
  if (!data) return out;
  for (const p of data.people || []) {
    out.set(p.user_id, leaveBook({
      person: p, rules: data.rules, slips: p.slips, leaves: data.leaves, holidays: data.holidays, comp: data.comp,
      today: today || data.today, target, extra: extraFor ? extraFor(p.user_id) : null,
    }));
  }
  return out;
}

/** The days a request covers, each as leave, weekly off or holiday (for previews). */
export function requestDays({ from, to, half, person, holidays }) {
  const holidaySet = new Set((holidays || []).map((h) => h.day || h));
  const out = [];
  if (!from) return out;
  const last = half ? from : (to && to >= from ? to : from);
  for (let d = from, i = 0; d <= last && i < 62; d = addDay(d, 1), i++) {
    const kind = holidaySet.has(d) ? 'holiday' : weekdayOf(d) === Number(person?.weekly_off ?? 0) ? 'off' : 'leave';
    out.push({ day: d, kind, want: kind === 'leave' ? (half ? 0.5 : 1) : 0 });
  }
  return out;
}

/** One day's pay in rupees for a month (the salary's day rate), or null without a salary. */
export function dayPay({ base, month, rules, weeklyOff = 0, holidays = [] }) {
  const b = Number(base) || 0;
  if (!b) return null;
  const r = payrollRules(rules);
  const m = monthOf(month);
  if (r.day_rate === '30') return b / 30;
  if (r.day_rate === 'working') {
    const holidaySet = new Set((holidays || []).map((h) => h.day || h));
    let n = 0;
    for (let d = m, i = 0; i < monthDays(m); i++, d = addDay(d, 1)) if (weekdayOf(d) !== Number(weeklyOff) && !holidaySet.has(d)) n++;
    return b / Math.max(1, n);
  }
  return b / monthDays(m);
}

/** '1½', '2', '½', '0'. */
export function halfDays(n) {
  const v = Math.round((Number(n) || 0) * 2) / 2;
  const whole = Math.floor(v);
  return v % 1 ? `${whole || ''}½` : String(whole);
}

/** 'day' for ½ and 1, 'days' for 0 and more than 1: "½ day", "1½ days". */
export const dayWord = (n) => (Number(n) > 0 && Number(n) <= 1 ? 'day' : 'days');
