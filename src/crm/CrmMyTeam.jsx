// My team (team leads only; founder, 2026-12-07 "make it all complete"): the
// people who report to you, directly or through someone who does. Their day,
// this month's attendance, score, leave and training. View only: the manager
// decides leave, days and sign-off. The database gives a team lead exactly
// these people's rows (crm-team-lead-forward.sql); their leads stay theirs.
import { useEffect, useMemo, useState } from 'react';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import { attendanceBetween, workDays, listLeave, listHolidays, fetchScoreboard, trainingDone, quizAttempts } from './crmService.js';
import {
  istDate, istTime, addDays, shortDay, dayStatus, leaveDaySet, monthCalendar, attendancePercent, DAY_STATUS, workRule, workLine,
  band, rankBoard, periodShare, weightsFrom, myPeople,
} from './crmLogic.js';
import { courseProgress } from './crmTraining.js';
import { PRICE } from '../utils/planLimits.js';
import { Spinner, Notice, Empty } from './ui.jsx';
import { card } from './crmStyles.js';

const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';

function Person({ s, me, nameOf, d, today, rule, board, rules }) {
  const row = d.rows.find((r) => r.staff_id === s.user_id && r.day === today);
  const work = d.works.find((w) => w.staff_id === s.user_id && w.day === today) || null;
  const holidaySet = new Set(d.holidays.map((h) => h.day));
  const st = dayStatus({ day: today, today, staff: s, row, holidays: holidaySet, leaveDays: leaveDaySet(d.leave, s.user_id), rules, work });
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const cal = monthCalendar({ year: y, month: m, today, staff: s, rows: d.rows, holidays: d.holidays, leaves: d.leave, rules, works: d.works });
  const pct = attendancePercent(cal.counts, cal.workedSoFar, cal.leaveSoFar);
  const sc = board.find((p) => p.row.user_id === s.user_id);
  const b = band(sc?.score ?? null);
  const leave = d.leave.filter((l) => l.staff_id === s.user_id && ['pending', 'approved'].includes(l.status) && l.to_day >= today)
    .sort((x, z) => (x.from_day < z.from_day ? -1 : 1)).slice(0, 3);
  const training = s.must_train && !s.signed_off_at
    ? courseProgress({ role: s.role, reads: d.reads.filter((r) => r.staff_id === s.user_id).map((r) => r.module), attempts: d.attempts.filter((a) => a.staff_id === s.user_id) })
    : null;
  const via = s.reports_to && s.reports_to !== me.user_id ? nameOf(s.reports_to) : '';
  return (
    <li className={`${card} p-4 space-y-3`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="w-10 h-10 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-[12px] font-extrabold flex-shrink-0">{initials(s.name)}</span>
        <span className="flex-1 min-w-0"><b className="block truncate">{s.name}</b>
          <span className="block text-[12.5px] text-gray-500 truncate">{s.team_lead ? 'Team lead' : ROLE_LABEL[s.role]}{via ? ` · in ${via.split(' ')[0]}’s team` : ''}</span></span>
        <span className={`${chip} ${DAY_STATUS[st]?.cls || 'bg-gray-100 text-gray-700'}`}>{DAY_STATUS[st]?.label || st}</span>
      </div>
      <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px]">
        <div><dt className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">Today</dt>
          <dd className="m-0 font-semibold">{row?.first_seen_at ? `In at ${istTime(row.day_start_at || row.first_seen_at)}` : 'Not in yet'}</dd>
          {work && <dd className="m-0 text-gray-600">{workLine(s.role, work, rule)}</dd>}</div>
        <div><dt className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">This month</dt>
          <dd className="m-0 font-semibold">{pct == null ? '—' : `${pct}% attendance`}</dd>
          <dd className="m-0 text-gray-600">{cal.counts.present + cal.counts.late} present{cal.counts.late ? ` (${cal.counts.late} late)` : ''}{cal.counts.half ? ` · ${cal.counts.half} half` : ''}{cal.counts.absent ? ` · ${cal.counts.absent} absent` : ''}{cal.counts.leave ? ` · ${cal.counts.leave} leave` : ''}</dd></div>
        <div><dt className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">Score</dt>
          <dd className="m-0 flex items-center gap-1.5"><b className="text-[16px]">{sc?.score ?? '—'}</b><span className={`${chip} ${b.cls}`}>{b.label}</span></dd></div>
        <div><dt className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">Training</dt>
          <dd className="m-0 font-semibold">{training ? `${training.passedCount} of 5 tests passed` : s.must_train ? 'Signed off' : 'Not needed'}</dd>
          {training?.final?.passed && <dd className="m-0 text-gray-600">Final passed: waiting for the manager’s sign-off</dd>}</div>
      </dl>
      {leave.length > 0 && (
        <ul className="m-0 p-0 list-none flex flex-wrap gap-1.5">
          {leave.map((l) => (
            <li key={l.id} className={`text-[12px] font-bold rounded-lg px-2.5 py-1 ${l.status === 'pending' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-800'}`}>
              Leave {shortDay(l.from_day)}{l.to_day !== l.from_day ? ` – ${shortDay(l.to_day)}` : ''}{l.half ? ' (half day)' : ''} · {l.status === 'pending' ? 'waiting for the manager' : 'approved'}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function CrmMyTeam() {
  const { me, allStaff, settings, nameOf } = useCrm();
  const today = istDate();
  const from = `${today.slice(0, 8)}01`;
  const yr = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7));
  const to = addDays(mo === 12 ? `${yr + 1}-01-01` : `${yr}-${String(mo + 1).padStart(2, '0')}-01`, -1);
  const people = useMemo(() => myPeople(allStaff || [], me.user_id), [allStaff, me.user_id]);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    Promise.all([attendanceBetween(from, today), workDays(from, today), listLeave(), listHolidays(), fetchScoreboard(from, to).catch(() => []), trainingDone(), quizAttempts()])
      .then(([rows, works, leave, holidays, sb, reads, attempts]) => { if (alive) setD({ rows, works, leave, holidays, sb, reads, attempts }); })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [from, to, today]);
  const rules = settings?.work;
  const rule = useMemo(() => workRule(rules), [rules]);
  const board = useMemo(() => (d ? rankBoard(d.sb, { price: PRICE.quarterly, weights: weightsFrom(settings?.score), teamTargets: settings?.score?.targets || null, share: periodShare(from, to, today) }) : []), [d, settings, from, to, today]);

  if (err) return <div className="px-4 lg:px-7 py-5 max-w-4xl"><Notice>{err}</Notice></div>;
  if (!d) return <Spinner />;
  const inNow = people.filter((s) => d.rows.some((r) => r.staff_id === s.user_id && r.day === today && r.first_seen_at)).length;
  return (
    <div className="px-4 lg:px-7 py-5 max-w-4xl space-y-4">
      <header>
        <h1 className="text-2xl font-extrabold">My team</h1>
        <p className="text-sm text-gray-500">The people who report to you. You see their day, attendance, score, leave and training; your manager decides leave, days and sign-off.</p>
      </header>
      {!people.length ? <Empty>Nobody reports to you yet. Admin sets who reports to whom.</Empty> : (
        <>
          <p className="m-0 text-[14px] font-bold">{people.length} {people.length === 1 ? 'person' : 'people'} · {inNow} in today</p>
          <ul className="m-0 p-0 list-none space-y-3">
            {people.map((s) => <Person key={s.user_id} s={s} me={me} nameOf={nameOf} d={d} today={today} rule={rule} board={board} rules={rules} />)}
          </ul>
        </>
      )}
    </div>
  );
}
