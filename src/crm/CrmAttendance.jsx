// Attendance. Login time = the first time someone opens the CRM that day;
// field executives also start and end the day with their location. Monthly
// calendar with working days, weekly offs, holidays, late, half day, absent and
// leave. From the work rule start date (Settings) a day needs real work, not
// just a login (sales_work_days; "Logged in, no work"). A manager sees everyone, decides leave (CrmLeave.jsx), sets
// holidays and can mark a day by hand with a reason that is kept (sales_day_set); others see their own month and their
// paid leave, and ask for leave.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCrm, initials } from './crmContext.js';
import {
  attendanceBetween, listHolidays, addHoliday, removeHoliday, listLeave, setDay, dayChanges, workDays, leaveBookData, myPay, breakDays, teamPayStatus,
} from './crmService.js';
import { istDate, istTime, monthCalendar, attendancePercent, DAY_STATUS, shortDay, hoursLabel, dayStatus, leaveDaySet, workRule, workLine, minutesLabel, fieldGapLine, breakLine, breakNow, lateStarts, EXCUSE_REASONS, noStartTap } from './crmLogic.js';
import { MyLeave, TeamLeave } from './CrmLeave.jsx';
import MarkPresent from './CrmMarkPresent.jsx';
import { DayCard } from './CrmToday.jsx';
import { Field, Spinner, Notice } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SUMMARY = [['present', 'Present'], ['late', 'Late'], ['half', 'Half day'], ['nowork', 'No work'], ['absent', 'Absent'], ['leave', 'Leave'], ['leave_half', 'Half-day leave'], ['holiday', 'Holidays'], ['off', 'Weekly offs'], ['off_worked', 'Worked on a day off']];
// What a manager may mark by hand (leave is asked for and approved, not marked).
const MARKS = ['present', 'late', 'half', 'absent'];

function Calendar({ cal, onPickDay, today }) {
  return (
    <div>
      <div className="grid grid-cols-7 gap-1.5">
        {WEEK.map((d) => <div key={d} className="text-center text-[11.5px] font-extrabold text-gray-500 py-1">{d}</div>)}
        {cal.cells.map((c, i) => (c ? (
          <button key={c.day} type="button" disabled={!onPickDay} onClick={() => onPickDay?.(c)}
            aria-label={`${c.day}: ${DAY_STATUS[c.status]?.label || 'coming'}`}
            className={`min-h-[64px] rounded-lg p-1.5 text-left flex flex-col ${DAY_STATUS[c.status]?.cls || ''} ${c.day === today ? 'ring-2 ring-gray-900' : ''}`}>
            <span className="text-[13px] font-extrabold">{c.n}</span>
            <span className="text-[10.5px] font-bold leading-tight hidden sm:block">{DAY_STATUS[c.status]?.label}</span>
            {c.inAt && <span className="text-[10.5px] leading-tight">in {istTime(c.inAt)}</span>}
            {c.active != null && c.inAt && <span className="text-[10.5px] leading-tight">{minutesLabel(c.active)} work</span>}
            {c.noStart && <span className="text-[10.5px] leading-tight font-bold text-amber-800">no Start tap</span>}
          </button>
        ) : <span key={`b${i}`} />))}
      </div>
      <div className="flex flex-wrap gap-3 mt-3 text-[12px] text-gray-700">
        {['present', 'late', 'half', 'nowork', 'absent', 'leave', 'leave_half', 'holiday', 'off', 'off_worked'].map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={`w-3.5 h-3.5 rounded ${DAY_STATUS[k].cls}`} />{DAY_STATUS[k].label}</span>
        ))}
      </div>
    </div>
  );
}

function downloadCsv(name, rows) {
  const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function CrmAttendance() {
  const { me, staff, settings, wideManager } = useCrm();
  const rules = settings?.work;
  const today = istDate();
  const [ym, setYm] = useState({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) });
  const [rows, setRows] = useState(null);
  const [works, setWorks] = useState([]);
  const [brks, setBrks] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [leave, setLeave] = useState([]);
  const [who, setWho] = useState(me.user_id);
  const [err, setErr] = useState('');
  const [hol, setHol] = useState({ day: '', name: '' });
  const [pickDay, setPickDay] = useState(null);
  const [why, setWhy] = useState('');
  const [book, setBook] = useState(null);
  const [base, setBase] = useState(0);
  const [changes, setChanges] = useState([]);
  // Joining days (Admin › Salary setup): days before them show "Before joining", as on the payslip.
  const [joined, setJoined] = useState({});
  const isManager = me.role === 'manager';

  const first = `${ym.y}-${String(ym.m).padStart(2, '0')}-01`;
  const last = `${ym.y}-${String(ym.m).padStart(2, '0')}-${new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate()}`;

  const load = useCallback(async () => {
    const lo = first < today ? first : today;
    const hi = last > today ? last : today;
    const [r, h, l, w, b, p, ch, bk, tp] = await Promise.all([attendanceBetween(lo, hi), listHolidays(), listLeave(), workDays(lo, hi), leaveBookData(),
      isManager ? Promise.resolve(null) : myPay().catch(() => null), dayChanges(first, last), breakDays(lo, hi),
      isManager ? teamPayStatus().catch(() => []) : Promise.resolve([])]);
    setRows(r); setHolidays(h); setLeave(l); setWorks(w); setBook(b); setBase(p?.person?.base_monthly || 0); setChanges(ch); setBrks(bk);
    setJoined(Object.fromEntries([...(tp || []).map((x) => [x.user_id, x.joined_on]), ...(p?.person?.joined_on ? [[me.user_id, p.person.joined_on]] : [])].filter(([, d]) => d)));
  }, [first, last, today, isManager, me.user_id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const team = useMemo(() => staff.map((s) => ({ ...s, joined_on: joined[s.user_id] || null })), [staff, joined]);

  const run = async (fn) => { setErr(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } };
  const person = useMemo(() => team.find((s) => s.user_id === who) || { ...me, joined_on: joined[me.user_id] || null }, [team, who, me, joined]);
  const cal = useMemo(() => (rows ? monthCalendar({ year: ym.y, month: ym.m, today, staff: person, rows, holidays, leaves: leave, rules, works }) : null),
    [rows, ym, today, person, holidays, leave, rules, works]);
  const rule = useMemo(() => workRule(rules), [rules]);
  const workOf = (id, day) => works.find((w) => w.staff_id === id && w.day === day) || null;
  const brkOf = (id, day) => brks.find((x) => x.staff_id === id && x.day === day) || null;
  const holidaySet = useMemo(() => new Set(holidays.map((h) => h.day)), [holidays]);
  // Late starts a manager can mark present: the people they manage (staff is
  // already their department), never themselves.
  const lateList = useMemo(() => {
    if (!isManager || !rows) return [];
    const people = team.filter((s) => s.active && s.user_id !== me.user_id);
    return lateStarts({ year: ym.y, month: ym.m, today, people, rows, works, leaves: leave, holidays, rules });
  }, [isManager, rows, team, me.user_id, ym, today, works, leave, holidays, rules]);
  const shiftMonth = (d) => setYm(({ y, m }) => { const n = m + d; return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n }; });

  if (!rows || !cal) return <Spinner />;
  const pct = attendancePercent(cal.counts, cal.workedSoFar, cal.leaveSoFar);
  const myRow = rows.find((r) => r.staff_id === me.user_id && r.day === today);

  const exportMonth = () => {
    const header = ['Name', 'Role', ...cal.cells.filter(Boolean).map((c) => c.day), 'Working days', 'Present', 'Late', 'Half day', 'No work', 'Absent', 'Leave', 'Days over break', 'Break minutes over'];
    const lines = team.filter((s) => s.active).map((s) => {
      const c = monthCalendar({ year: ym.y, month: ym.m, today, staff: s, rows, holidays, leaves: leave, rules, works });
      const overDays = brks.filter((x) => x.staff_id === s.user_id && x.day >= first && x.day <= last && Number(x.over_min) > 0);
      return [s.name, s.role, ...c.cells.filter(Boolean).map((x) => {
        const bk = brkOf(s.user_id, x.day);
        return `${DAY_STATUS[x.status]?.label || ''}${x.inAt ? ` ${istTime(x.inAt)}` : ''}${x.active != null && x.inAt ? ` (${minutesLabel(x.active)} work)` : ''}${bk ? ` · break ${minutesLabel(bk.total_min)}${Number(bk.over_min) > 0 ? ` (${minutesLabel(bk.over_min)} over)` : ''}` : ''}`;
      }),
        c.workingDays, c.counts.present, c.counts.late, c.counts.half, c.counts.nowork, c.counts.absent, c.counts.leave,
        overDays.length, overDays.reduce((a, x) => a + Number(x.over_min || 0), 0)];
    });
    downloadCsv(`attendance-${first.slice(0, 7)}.csv`, [header, ...lines]);
  };

  return (
    <div className="px-4 lg:px-7 py-5 space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]"><h1 className="text-2xl font-extrabold">{isManager ? 'Attendance' : 'My attendance'}</h1>
          <p className="text-sm text-gray-500">Login time is the first time you open the CRM that day.{rule.on !== false && rule.from ? ` From ${shortDay(rule.from)}, a day counts when real work is done (calls, visits or leads checked), not just a login.` : ''}{rule.on !== false && rules?.late_from !== 'open' ? ' Late is judged from the first real work of the day (field: Start day).' : ''}{rule.start_from ? ` From ${shortDay(rule.start_from)}, the day starts when you tap Start my day (late is judged from it), and time counts only inside your shift.` : ''}</p></div>
        {isManager && <button type="button" className={btn.ghost} onClick={exportMonth}>Download month (Excel)</button>}
      </header>
      {err && <Notice>{err}</Notice>}

      {!isManager && <DayCard me={me} row={myRow} onChanged={load} work={workOf(me.user_id, today)} rule={rule} brk={brkOf(me.user_id, today)} />}

      {isManager && (
        <section aria-label="Today" className={`${card} overflow-hidden`}>
          <h2 className="px-4 pt-3 pb-2 font-extrabold">Today · {shortDay(today)}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[1000px]">
              <thead><tr className="text-left text-[12px] uppercase tracking-wide text-gray-500">
                <th className="px-4 py-2 font-bold">Person</th><th className="px-2 py-2 font-bold">Today</th><th className="px-2 py-2 font-bold">Logged in</th>
                <th className="px-2 py-2 font-bold">Day started / ended</th><th className="px-2 py-2 font-bold">Last active</th><th className="px-2 py-2 font-bold">Work today</th><th className="px-2 py-2 font-bold">Breaks</th><th className="px-4 py-2 font-bold">Shift · weekly off</th>
              </tr></thead>
              <tbody>
                {team.filter((s) => s.active).map((s) => {
                  const r = rows.find((x) => x.staff_id === s.user_id && x.day === today);
                  const st = dayStatus({ day: today, today, staff: s, row: r, holidays: holidaySet, leaveDays: leaveDaySet(leave, s.user_id), rules, work: workOf(s.user_id, today) });
                  const ns = !r?.status_override && noStartTap({ day: today, row: r, work: workOf(s.user_id, today), rules });
                  return (
                    <tr key={s.user_id} className="border-t border-gray-100">
                      <td className="px-4 py-3"><div className="flex items-center gap-2.5"><span aria-hidden="true" className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-[11px] font-extrabold">{initials(s.name)}</span>
                        <div><div className="font-bold">{s.name}</div><div className="text-[12px] text-gray-500">{s.role}</div></div></div></td>
                      <td className="px-2 py-3"><span className={`text-[12px] font-bold rounded-full px-2 py-0.5 ${DAY_STATUS[st]?.cls}`}>{DAY_STATUS[st]?.label}</span>{ns && <div className="text-[12px] text-amber-800 font-bold mt-1">No Start tap</div>}</td>
                      <td className="px-2 py-3 font-bold">{istTime(r?.first_seen_at) || '—'}</td>
                      <td className="px-2 py-3">{r?.day_start_at ? `${istTime(r.day_start_at)}${r.day_end_at ? ` – ${istTime(r.day_end_at)}` : ''}` : '—'}
                        {r?.day_start_at && <div className="text-[12px] text-gray-500">{hoursLabel(r.day_start_at, r.day_end_at || new Date().toISOString())}</div>}</td>
                      <td className="px-2 py-3 text-gray-700">{istTime(r?.last_seen_at) || '—'}</td>
                      <td className="px-2 py-3 text-[13px]">{workOf(s.user_id, today) ? workLine(s.role, workOf(s.user_id, today), rule) : '—'}
                        {s.role === 'field' && fieldGapLine(workOf(s.user_id, today), rule) && <div className="text-[12px] text-amber-800">{fieldGapLine(workOf(s.user_id, today), rule)}</div>}</td>
                      <td className="px-2 py-3 text-[13px]">{(() => {
                        const bk = brkOf(s.user_id, today);
                        const on = breakNow(bk);
                        if (!bk) return '—';
                        return <>
                          {on && <div className={`font-bold ${on.over ? 'text-red-700' : 'text-blue-800'}`}>On {on.label.toLowerCase()} · {minutesLabel(on.min)}{on.over ? ` (${minutesLabel(on.over)} over)` : ''}</div>}
                          <div className={Number(bk.over_min) > 0 ? 'text-red-700 font-semibold' : 'text-gray-700'}>{breakLine(bk)}</div>
                        </>;
                      })()}</td>
                      <td className="px-4 py-3 text-[13px] text-gray-700">{String(s.shift_start).slice(0, 5)} – {String(s.shift_end).slice(0, 5)} · {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][s.weekly_off]}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isManager && <TeamLeave leave={leave} holidays={holidays} data={book} onChanged={load} />}

      {isManager && lateList.length > 0 && (
        <section aria-label="Late starts" className={`${card} p-4 space-y-2`}>
          <div>
            <h2 className="font-extrabold">Late starts in {MONTHS[ym.m - 1]} · {lateList.length}</h2>
            <p className="text-[13px] text-gray-500 mt-0.5">Late for work, like a client visit first? Mark the day present: it is paid in full, the person sees your reason, and Admin sees it in the manager log.</p>
          </div>
          <ul className="divide-y divide-gray-100 m-0 p-0 list-none">
            {lateList.map((x) => (
              <li key={`${x.staff.user_id}-${x.day}`} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <div className="flex-1 min-w-[220px]">
                  <div className="font-bold text-sm">{x.staff.name} · {shortDay(x.day)}</div>
                  <div className="text-[12.5px] text-gray-600">Started {istTime(x.at)} · shift from {String(x.staff.shift_start || '').slice(0, 5)} · {minutesLabel(x.min)} late</div>
                </div>
                <span className={`text-[12px] font-bold rounded-full px-2 py-0.5 ${DAY_STATUS[x.status].cls}`}>{DAY_STATUS[x.status].label}</span>
                <MarkPresent person={x.staff} day={x.day} onDone={load} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col xl:flex-row gap-4 items-start">
        <section aria-label="Month" className={`${card} flex-1 min-w-0 w-full p-4 space-y-3`}>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Previous month" className={btn.small} onClick={() => shiftMonth(-1)}>‹</button>
            <h2 className="text-lg font-extrabold">{MONTHS[ym.m - 1]} {ym.y}</h2>
            <button type="button" aria-label="Next month" className={btn.small} onClick={() => shiftMonth(1)}>›</button>
            <span className="flex-1" />
            {isManager && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Person">
                {staff.filter((s) => s.active).map((s) => (
                  <button key={s.user_id} type="button" aria-pressed={who === s.user_id} onClick={() => setWho(s.user_id)}
                    className={`h-9 px-3 rounded-full border text-[13px] font-bold ${who === s.user_id ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-700'}`}>{s.name.split(' ')[0]}</button>
                ))}
              </div>
            )}
          </div>
          <Calendar cal={cal} today={today} onPickDay={isManager ? (c) => { setPickDay(c); setWhy(''); } : null} />
          {!isManager && changes.some((x) => x.staff_id === me.user_id) && (
            <div className="border border-gray-200 rounded-xl p-3 space-y-1.5">
              <h3 className="m-0 text-sm font-extrabold">Days your manager changed</h3>
              <ul className="m-0 p-0 list-none text-[13px] text-gray-700 space-y-1">
                {changes.filter((x) => x.staff_id === me.user_id).map((x) => (
                  <li key={x.id}><b>{shortDay(x.day)}</b>: {x.old_status ? DAY_STATUS[x.old_status]?.label : 'Automatic'} → {x.new_status ? DAY_STATUS[x.new_status]?.label : 'Automatic'} · “{x.note}” · {staff.find((s) => s.user_id === x.changed_by)?.name || 'Your manager'}</li>
                ))}
              </ul>
            </div>
          )}
          {isManager && pickDay && (() => {
            const marked = rows.find((r) => r.staff_id === person.user_id && r.day === pickDay.day)?.status_override || null;
            const log = changes.filter((x) => x.staff_id === person.user_id && x.day === pickDay.day);
            const own = person.user_id === me.user_id;
            const future = pickDay.day > today;
            const mark = (k) => run(async () => { await setDay(person.user_id, pickDay.day, k, why.trim()); setPickDay(null); setWhy(''); });
            return (
              <div className="border border-gray-200 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold">{person.name} · {shortDay(pickDay.day)}:</span>
                  <span className={`text-[12px] font-bold rounded-full px-2 py-0.5 ${DAY_STATUS[pickDay.status]?.cls || ''}`}>{DAY_STATUS[pickDay.status]?.label || 'To come'}</span>
                  {marked && <span className="text-[12px] text-gray-600">marked by hand</span>}
                  <span className="flex-1" />
                  <button type="button" aria-label="Close" className={btn.small} onClick={() => setPickDay(null)}>Close</button>
                </div>
                {brkOf(person.user_id, pickDay.day) && <div className={`text-[13px] ${Number(brkOf(person.user_id, pickDay.day).over_min) > 0 ? 'text-red-700 font-semibold' : 'text-gray-700'}`}>Breaks: {breakLine(brkOf(person.user_id, pickDay.day))}</div>}
                {pickDay.work && <div className="text-[13px] text-gray-700">{workLine(person.role, pickDay.work, rule)}{pickDay.work.quiet_min ? ` · quiet ${minutesLabel(pickDay.work.quiet_min)}` : ''}{pickDay.work.longest_gap_min > rule.gap_min ? ` · longest gap ${istTime(pickDay.work.gap_from)} – ${istTime(pickDay.work.gap_to)}` : ''}{person.role === 'field' && fieldGapLine(pickDay.work, rule) ? ` · ${fieldGapLine(pickDay.work, rule)}` : ''}</div>}
                {pickDay.status === 'not_joined' ? <p className="m-0 text-[13px] text-gray-600">Before {person.name.split(' ')[0]}’s joining day ({shortDay(String(person.joined_on).slice(0, 10))}): not counted and not paid. The joining day is set in Admin › Salary setup.</p>
                  : own ? <p className="m-0 text-[13px] text-gray-600">Your own days are changed by another manager.</p>
                  : future ? <p className="m-0 text-[13px] text-gray-600">This day has not come yet. Leave is asked for and approved under Leave.</p> : (
                    <>
                      <Field label="Why are you changing it? (kept, and the person sees it)" htmlFor="day-why">
                        <input id="day-why" className={input} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="e.g. Made calls from his own phone, I checked" />
                      </Field>
                      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick reasons">
                        {EXCUSE_REASONS.map((r) => (
                          <button key={r} type="button" aria-pressed={why === r} onClick={() => setWhy(r)}
                            className={`h-8 px-2.5 rounded-full border text-[12.5px] font-bold ${why === r ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-200 bg-white text-gray-700'}`}>{r}</button>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {MARKS.map((k) => <button key={k} type="button" className={btn.small} disabled={why.trim().length < 3} onClick={() => mark(k)}>{DAY_STATUS[k].label}</button>)}
                        {marked && <button type="button" className={btn.small} disabled={why.trim().length < 3} onClick={() => mark(null)}>Automatic</button>}
                      </div>
                      <p className="m-0 text-[12px] text-gray-500">For leave, the person asks under Leave and you approve it. A month whose salary is approved cannot change.</p>
                    </>
                  )}
                {log.length > 0 && (
                  <ul className="m-0 p-0 list-none text-[12.5px] text-gray-700 border-t border-gray-100 pt-2 space-y-1">
                    {log.map((x) => <li key={x.id}><b>{staff.find((s) => s.user_id === x.changed_by)?.name || 'A manager'}</b> · {shortDay(istDate(Date.parse(x.changed_at)))}, {istTime(x.changed_at)}: {x.old_status ? DAY_STATUS[x.old_status]?.label : 'Automatic'} → {x.new_status ? DAY_STATUS[x.new_status]?.label : 'Automatic'} · “{x.note}”</li>)}
                  </ul>
                )}
              </div>
            );
          })()}
        </section>

        <aside className="w-full xl:w-[380px] shrink-0 space-y-4">
          <section aria-label="Summary" className={`${card} p-4`}>
            <h2 className="font-extrabold">{person.name} · {MONTHS[ym.m - 1]}</h2>
            <p className="text-[13px] text-gray-500 mt-0.5">{cal.workingDays} working days · {cal.workedSoFar} so far</p>
            <div className="flex items-baseline gap-2 mt-2"><span className="text-3xl font-extrabold">{pct == null ? '—' : `${pct}%`}</span><span className="text-[13px] text-gray-500 font-semibold">attendance so far</span></div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              <div className="rounded-lg bg-gray-50 px-3 py-2"><div className="text-[12px] font-bold text-gray-600">Working days</div><div className="text-lg font-extrabold">{cal.workingDays}</div></div>
              {SUMMARY.map(([k, label]) => (
                <div key={k} className={`rounded-lg px-3 py-2 ${DAY_STATUS[k].cls}`}><div className="text-[12px] font-bold">{label}</div><div className="text-lg font-extrabold">{cal.counts[k]}</div></div>
              ))}
            </div>
          </section>

          {!isManager && <MyLeave leave={leave} holidays={holidays} data={book} base={base} onChanged={load} />}

          <section aria-label="Holidays" className={`${card} p-4 space-y-2`}>
            <h2 className="font-extrabold">Holidays</h2>
            {!holidays.length ? <p className="text-sm text-gray-500">No holidays added yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {holidays.filter((h) => h.day >= `${ym.y}-01-01`).slice(0, 20).map((h) => (
                  <li key={h.day} className="py-2 flex items-center gap-3 text-sm">
                    <span className="w-28 font-bold text-violet-900">{shortDay(h.day)}</span><span className="flex-1">{h.name}</span>
                    {wideManager && <button type="button" className="text-[12.5px] font-bold text-red-700" onClick={() => run(() => removeHoliday(h.day))}>Remove</button>}
                  </li>
                ))}
              </ul>
            )}
            {wideManager && (
              <div className="flex gap-2 pt-1">
                <input aria-label="Holiday date" type="date" className={`${input} w-40`} value={hol.day} onChange={(e) => setHol({ ...hol, day: e.target.value })} />
                <input aria-label="Holiday name" className={input} placeholder="e.g. Diwali" value={hol.name} onChange={(e) => setHol({ ...hol, name: e.target.value })} />
                <button type="button" className={btn.dark} disabled={!hol.day || !hol.name.trim()} onClick={() => run(async () => { await addHoliday(hol.day, hol.name.trim()); setHol({ day: '', name: '' }); })}>Add</button>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
