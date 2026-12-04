// Leave (founder, 2026-12-03: "how can they apply for paid leave ... how will
// it be approved, is something missing"; mockup claude.ai/artifact/CrfiZrxxxGYfnqzGVTRxjE).
//
// The employee sees their paid leave left, asks for full days or a half day
// and sees before sending which days are paid and which are cut, and can
// cancel while it waits (or approved days that have not started). The manager
// sees what is waiting with each person's balance and who else is away, says
// no only with a reason, can cancel approved leave with a reason, and has the
// whole history. Every change goes through the database's checks
// (crm-leave-salary-forward.sql); paid leave is worked out by utils/leaveBook.js,
// the same way the payslip does it.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import { askLeave, decideLeave, cancelLeave } from './crmService.js';
import { istDate, shortDay, addDays, leaveDates } from './crmLogic.js';
import { leaveBook, leaveBooks, requestDays, dayPay, halfDays, dayWord } from '../utils/leaveBook.js';
import { rupees, monthOf, monthLabel, monthEnd, payrollRules, dayLabel } from '../utils/payroll.js';
import { Field, Notice, Empty } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const NO_PICKS = ['Someone else is away that day', 'Please ask at least 2 days before', 'Month-end targets', 'Demos booked that day'];
const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5 whitespace-nowrap';
const STATUS = {
  pending: ['Waiting', 'bg-amber-100 text-amber-900'],
  approved: ['Approved', 'bg-green-100 text-green-800'],
  rejected: ['Not approved', 'bg-red-100 text-red-800'],
  cancelled: ['Cancelled', 'bg-gray-100 text-gray-700'],
};

const askedOn = (l) => (l.created_at ? istDate(Date.parse(l.created_at)) : null);
const askedLate = (l) => !!(askedOn(l) && askedOn(l) > l.from_day);

/** How many days of leave a request is, and the weekly offs / holidays inside it. */
function leaveSize(l, person, holidays) {
  const days = requestDays({ from: l.from_day, to: l.to_day, half: l.half, person, holidays });
  const n = days.reduce((a, d) => a + d.want, 0);
  const skipped = days.filter((d) => d.kind !== 'leave');
  return { days, n, skipped };
}
function sizeText(size) {
  const base = `${halfDays(size.n)} leave ${dayWord(size.n)}`;
  if (!size.skipped.length) return base;
  const off = size.skipped.map((d) => `${shortDay(d.day).split(' ').slice(0, 2).join(' ')} is ${d.kind === 'off' ? 'a weekly off' : 'a holiday'}`).join(', ');
  return `${base} (${off})`;
}

/** The person's book from sales_leave_book() data, optionally counting one more request. */
function bookOf(data, userId, extra = null, today = istDate()) {
  const p = data?.people?.find((x) => x.user_id === userId);
  if (!p) return null;
  return leaveBook({ person: p, rules: data.rules, slips: p.slips, leaves: data.leaves, holidays: data.holidays, comp: data.comp, today, extra });
}
/** Rupees not paid for the without-pay part of an allocation (null without a salary). */
function cutOf(alloc, { base, rules, weeklyOff, holidays }) {
  if (!alloc || !base) return null;
  let sum = 0;
  for (const d of alloc.days) if (d.want > d.paid) sum += (d.want - d.paid) * (dayPay({ base, month: d.day, rules, weeklyOff, holidays }) || 0);
  return Math.round(sum);
}

function Split({ alloc, cut }) {
  if (!alloc) return null;
  return (
    <div className="flex flex-wrap gap-1.5 text-[12px] font-bold">
      {alloc.paid > 0 && <span className="rounded-lg px-2 py-0.5 bg-violet-100 text-violet-800">{halfDays(alloc.paid)} paid</span>}
      {alloc.unpaid > 0 && <span className="rounded-lg px-2 py-0.5 bg-red-100 text-red-800">{halfDays(alloc.unpaid)} without pay{cut ? ` · −${rupees(cut)}` : ''}</span>}
    </div>
  );
}

// ── The employee ────────────────────────────────────────────────────────────
/** The dark "Paid leave left" card (Attendance and My pay). */
export function LeaveBalance({ book, rules, perDay, month, link }) {
  const r = payrollRules(rules);
  return (
    <section aria-label="Paid leave left" className="rounded-2xl bg-[#0f1f18] text-white p-4 space-y-1">
      <div className="text-[13px] font-bold text-green-200">Paid leave left</div>
      <div className="flex items-baseline gap-2 flex-wrap"><span className="text-[30px] font-extrabold tracking-tight">{halfDays(book.now)} {dayWord(book.now)}</span>
        <span className="text-[13px] text-gray-300">until {dayLabel(monthEnd(month))}</span></div>
      <div className="text-[12.5px] text-gray-300">{book.nextAddOn ? `+${r.paid_leave} on ${dayLabel(book.nextAddOn)} · ` : ''}unused days move on, up to {r.leave_carry_max}{r.off_comp ? ' · real work on a weekly off or holiday gives a day back' : ''}</div>
      {perDay ? <div className="mt-2 rounded-xl bg-white/[0.07] px-3 py-2 text-[12.5px] text-gray-200 leading-snug">Leave past this is still allowed if your manager approves, but those days are not paid: <b className="text-white">{rupees(perDay)} a day</b> in {monthLabel(month).split(' ')[0]}.</div> : null}
      {link && <Link to={link} className="inline-block mt-1.5 text-[13.5px] font-bold text-green-200 no-underline">Where my days came from ›</Link>}
    </section>
  );
}

function AskForm({ me, mgrName, data, holidays, base, mine, onDone, onClose }) {
  const today = istDate();
  const r = payrollRules(data?.rules);
  const person = data?.people?.find((p) => p.user_id === me.user_id) || { user_id: me.user_id, weekly_off: me.weekly_off, created_at: me.created_at };
  const [f, setF] = useState({ mode: 'full', from: '', to: '', half: 'first', reason: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const minDay = addDays(today, -r.leave_back_days);
  const half = f.mode === 'half' ? f.half : null;
  const to = half ? f.from : (f.to || f.from);
  const req = f.from ? { id: 'new', staff_id: me.user_id, from_day: f.from, to_day: to, half } : null;
  const size = req ? leaveSize(req, person, holidays) : null;
  const book = req && to >= f.from ? bookOf(data, me.user_id, req, today) : null;
  const alloc = book?.alloc.new || null;
  const cut = cutOf(alloc, { base, rules: data?.rules, weeklyOff: person.weekly_off, holidays });
  const paidOf = new Map((alloc?.days || []).map((d) => [d.day, d.paid]));
  const lastMonth = to ? monthOf(to) : null;
  const leftAfter = book && lastMonth ? book.months.find((m) => m.month === lastMonth)?.left : null;
  const shiftHalf = (h) => {
    const [a, b] = [String(me.shift_start || '10:00').slice(0, 5), String(me.shift_end || '18:30').slice(0, 5)];
    const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const mid = Math.round((mins(a) + mins(b)) / 2);
    const hhmm = `${String(Math.floor(mid / 60)).padStart(2, '0')}:${String(mid % 60).padStart(2, '0')}`;
    return h === 'first' ? `${a} – ${hhmm}` : `${hhmm} – ${b}`;
  };
  const clash = req && mine.find((l) => ['pending', 'approved'].includes(l.status) && l.from_day <= to && l.to_day >= f.from && !(half && l.half && l.half !== half));
  const problem = !f.from ? 'Pick the day.'
    : !half && f.to && f.to < f.from ? 'The last day is before the first.'
      : f.from < minDay ? `You can ask at most ${r.leave_back_days} days back (from ${shortDay(minDay)}).`
        : size && size.n === 0 ? 'These days are all weekly offs or holidays: no leave needed.'
          : clash ? `You already asked for leave on ${leaveDates(clash)}.`
            : f.reason.trim().length < 3 ? 'Write a short reason.' : '';
  const send = async () => {
    setBusy(true); setErr('');
    try { await askLeave(f.from, to, half, f.reason.trim()); await onDone(); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const seg = (on) => `h-10 rounded-[10px] border-0 text-[14px] ${on ? 'bg-white shadow-sm font-extrabold text-green-900' : 'bg-transparent font-bold text-gray-600'}`;
  return (
    <div className="space-y-3">
      <div className={`${card} p-3.5 space-y-3`}>
        {r.half_day_leave && (
          <div role="group" aria-label="How long" className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100">
            <button type="button" aria-pressed={f.mode === 'full'} className={seg(f.mode === 'full')} onClick={() => setF({ ...f, mode: 'full' })}>Full days</button>
            <button type="button" aria-pressed={f.mode === 'half'} className={seg(f.mode === 'half')} onClick={() => setF({ ...f, mode: 'half' })}>Half day</button>
          </div>
        )}
        {half ? (
          <>
            <Field label="Day" htmlFor="lv-day" hint={`You can pick a day up to ${r.leave_back_days} days back (from ${shortDay(minDay)}).`}>
              <input id="lv-day" type="date" min={minDay} className={input} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
            </Field>
            <fieldset className="m-0 p-0 border-0 space-y-2">
              <legend className="block text-[13px] font-bold text-gray-700 mb-1.5">Which half</legend>
              {['first', 'second'].map((h) => (
                <label key={h} className={`flex items-center gap-2.5 min-h-[44px] px-3 rounded-xl text-[14px] ${f.half === h ? 'border-2 border-green-700 bg-green-50' : 'border border-gray-200'}`}>
                  <input type="radio" name="lv-half" checked={f.half === h} onChange={() => setF({ ...f, half: h })} className="w-[18px] h-[18px] accent-green-700" />
                  <span><b>{h === 'first' ? 'First half' : 'Second half'}</b> · {shiftHalf(h)}</span>
                </label>
              ))}
            </fieldset>
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Field label="From" htmlFor="lv-from"><input id="lv-from" type="date" min={minDay} className={input} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to && f.to >= e.target.value ? f.to : e.target.value })} /></Field>
            <Field label="To" htmlFor="lv-to"><input id="lv-to" type="date" min={f.from || minDay} className={input} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          </div>
        )}
        <Field label="Reason" htmlFor="lv-why"><input id="lv-why" className={input} maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder={half ? 'e.g. Doctor in the morning' : 'e.g. Cousin’s wedding in Pune'} /></Field>
      </div>

      {f.from && f.from < today && (
        <Notice kind="warn">This day has passed. {mgrName} sees it marked <b>“asked after the day”</b>.</Notice>
      )}

      {size && size.n > 0 && alloc && (
        <section aria-label="What this means for your pay" className={`${card} p-3.5 space-y-2.5`}>
          <h3 className="m-0 text-[15px] font-extrabold">What this means for your pay</h3>
          {size.days.length <= 14 && (
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 text-center">
              {size.days.map((d) => {
                const p = paidOf.get(d.day);
                const [cls, word] = d.kind !== 'leave' ? ['bg-blue-100 text-blue-900', d.kind === 'off' ? 'Week off' : 'Holiday']
                  : p === d.want ? ['bg-violet-100 text-violet-900', d.want === 0.5 ? '½ paid' : 'Paid']
                    : p > 0 ? ['bg-[linear-gradient(90deg,#ede9fe_50%,#fee2e2_50%)] text-violet-950', '½ + ½'] : ['bg-red-100 text-red-900', 'Not paid'];
                return (
                  <div key={d.day} className={`rounded-[10px] py-1.5 ${cls}`}>
                    <div className="text-[11.5px] font-bold">{shortDay(d.day).split(' ')[0]}</div>
                    <div className="text-[16px] font-extrabold leading-tight">{Number(d.day.slice(8))}</div>
                    <div className="text-[11px] font-bold">{word}</div>
                  </div>
                );
              })}
            </div>
          )}
          <dl className="m-0 text-[13.5px] divide-y divide-gray-100">
            <div className="flex justify-between py-1.5"><dt>Days asked</dt><dd className="m-0 font-bold">{half ? '½' : size.days.length}</dd></div>
            {size.skipped.map((d) => <div key={d.day} className="flex justify-between py-1.5"><dt>{shortDay(d.day)} is {d.kind === 'off' ? 'your weekly off' : 'a holiday'}</dt><dd className="m-0 font-bold">not counted</dd></div>)}
            <div className="flex justify-between py-1.5"><dt>Leave days</dt><dd className="m-0 font-bold">{halfDays(size.n)}</dd></div>
            <div className="flex justify-between py-1.5 text-violet-800"><dt>Paid, from your paid leave</dt><dd className="m-0 font-bold">{halfDays(alloc.paid)}</dd></div>
            <div className={`flex justify-between py-1.5 ${alloc.unpaid ? 'text-red-800' : ''}`}><dt>Without pay{cut != null && alloc.unpaid ? ` (${rupees(cut / alloc.unpaid)} a day)` : ''}</dt><dd className="m-0 font-bold">{halfDays(alloc.unpaid)}{cut ? ` · −${rupees(cut)}` : ''}</dd></div>
          </dl>
          {leftAfter != null && <p className="m-0 text-[12.5px] text-gray-600">Paid leave left after this: <b className="text-gray-900">{halfDays(leftAfter)} {dayWord(leftAfter)}</b> (end of {monthLabel(lastMonth).split(' ')[0]}).</p>}
        </section>
      )}

      <p className="m-0 px-1 text-[12.5px] text-gray-600">{mgrName === 'your manager' ? 'Your manager' : mgrName} gets an alert and decides. You can cancel until it starts.</p>
      {err && <Notice>{err}</Notice>}
      {f.from && problem && !err && <Notice kind="warn">{problem}</Notice>}
      <div className="flex gap-2">
        <button type="button" className={`${btn.primary} flex-1`} disabled={!!problem || busy} onClick={send}>{busy ? 'Sending…' : `Send to ${mgrName}`}</button>
        <button type="button" className={btn.ghost} onClick={onClose}>Back</button>
      </div>
    </div>
  );
}

/** The employee's leave: balance, ask, and their requests. */
export function MyLeave({ leave, holidays, data, base, onChanged }) {
  const { me, staff, path } = useCrm();
  const today = istDate();
  const [asking, setAsking] = useState(false);
  const [sure, setSure] = useState(null);
  const [err, setErr] = useState('');
  const person = data?.people?.find((p) => p.user_id === me.user_id) || null;
  const book = useMemo(() => bookOf(data, me.user_id, null, today), [data, me.user_id, today]);
  const mgr = staff.find((s) => s.user_id === me.reports_to && s.active) || staff.find((s) => s.role === 'manager' && s.active && s.user_id !== me.user_id);
  const mgrName = mgr?.name || 'your manager';
  const nameOf = (id) => staff.find((s) => s.user_id === id)?.name || 'Your manager';
  const mine = useMemo(() => leave.filter((l) => l.staff_id === me.user_id).sort((a, b) => (a.from_day < b.from_day ? 1 : -1)), [leave, me.user_id]);
  const weeklyOff = person?.weekly_off ?? me.weekly_off;
  const perDay = dayPay({ base, month: today, rules: data?.rules, weeklyOff, holidays });
  const cancel = async (l) => {
    setErr('');
    try { await cancelLeave(l.id, null); setSure(null); await onChanged(); } catch (x) { setErr(x.message); }
  };

  return (
    <section aria-label="Leave" className="space-y-3">
      {book && <LeaveBalance book={book} rules={data.rules} perDay={perDay} month={monthOf(today)} link={path('pay/leave')} />}
      {asking ? (
        <AskForm me={me} mgrName={mgrName} data={data} holidays={holidays} base={base} mine={mine} onClose={() => setAsking(false)}
          onDone={async () => { setAsking(false); await onChanged(); }} />
      ) : (
        <button type="button" className={`${btn.primary} w-full`} onClick={() => setAsking(true)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14" /></svg>Ask for leave
        </button>
      )}
      {err && <Notice>{err}</Notice>}
      <div className={`${card} overflow-hidden`}>
        <h2 className="m-0 px-4 pt-3 pb-2 text-[15px] font-extrabold">Your requests</h2>
        {!mine.length ? <p className="m-0 px-4 pb-3 text-sm text-gray-500">No leave asked yet.</p> : (
          <ul className="m-0 p-0 list-none">
            {mine.slice(0, 30).map((l) => {
              const size = leaveSize(l, person || me, holidays);
              const alloc = l.status === 'approved' ? book?.alloc[l.id] : l.status === 'pending' ? bookOf(data, me.user_id, l, today)?.alloc[l.id] : null;
              const canCancel = l.status === 'pending' || (l.status === 'approved' && l.from_day > today);
              const [word, cls] = STATUS[l.status] || STATUS.pending;
              return (
                <li key={l.id} className="border-t border-gray-100 px-4 py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2"><b className="text-[14.5px]">{leaveDates(l)}</b>
                    <span className={`${chip} ${cls}`}>{l.status === 'pending' ? `Waiting for ${mgrName.split(' ')[0] === 'your' ? 'the manager' : mgrName}` : l.status === 'cancelled' ? (l.cancelled_by === me.user_id ? 'Cancelled by you' : `Cancelled by ${nameOf(l.cancelled_by)}`) : word}</span></div>
                  <div className="text-[13px] text-gray-700">{sizeText(size)}{l.reason ? ` · “${l.reason}”` : ''}</div>
                  {(l.status === 'pending' || l.status === 'approved') && <Split alloc={alloc} cut={cutOf(alloc, { base, rules: data?.rules, weeklyOff, holidays })} />}
                  {l.status === 'rejected' && l.decide_note && <div className="text-[13px] text-gray-700 rounded-lg bg-gray-50 px-2.5 py-2">{nameOf(l.decided_by)}: “{l.decide_note}”</div>}
                  {l.status === 'cancelled' && l.cancel_note && <div className="text-[13px] text-gray-700 rounded-lg bg-gray-50 px-2.5 py-2">{nameOf(l.cancelled_by)}: “{l.cancel_note}”</div>}
                  {l.status === 'approved' && l.decided_at && <div className="text-[12.5px] text-gray-600">Approved by {nameOf(l.decided_by)}, {shortDay(istDate(Date.parse(l.decided_at)))}</div>}
                  {canCancel && (sure === l.id ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1"><span className="text-[13px] font-bold">Cancel this {l.status === 'approved' ? 'approved leave' : 'request'}?</span>
                      <button type="button" className={btn.small} onClick={() => cancel(l)}>Yes, cancel</button>
                      <button type="button" className={btn.small} onClick={() => setSure(null)}>No</button></div>
                  ) : <button type="button" className={btn.small} onClick={() => setSure(l.id)}>Cancel {l.status === 'approved' ? 'leave' : 'request'}</button>)}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

// ── The manager ─────────────────────────────────────────────────────────────
function NoPanel({ title, sub, label, action, onSend, onBack }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => { setBusy(true); setErr(''); try { await onSend(note.trim()); } catch (x) { setErr(x.message); setBusy(false); } };
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5">
      <div className="text-[14px] font-extrabold">{title}</div>
      {sub && <div className="text-[12.5px] text-gray-600">{sub}</div>}
      {action === 'no' && (
        <div className="flex flex-wrap gap-1.5">
          {NO_PICKS.map((p) => (
            <button key={p} type="button" aria-pressed={note === p} onClick={() => setNote(p)}
              className={`min-h-9 px-3 rounded-full text-[12.5px] font-bold ${note === p ? 'border-2 border-green-700 bg-green-50 text-green-900' : 'border border-gray-200 bg-white text-gray-900'}`}>{p}</button>
          ))}
        </div>
      )}
      <Field label={label} htmlFor={`np-${title.length}`}>
        <textarea id={`np-${title.length}`} rows={3} maxLength={300} className="w-full rounded-xl border border-gray-200 bg-white p-3 text-[14.5px]" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {err && <Notice>{err}</Notice>}
      <div className="flex gap-2">
        <button type="button" className={btn.ghost} onClick={onBack}>Back</button>
        <button type="button" disabled={note.length < 3 || busy} onClick={send}
          className="flex-1 inline-flex items-center justify-center h-11 px-4 rounded-xl bg-red-700 text-white text-sm font-bold disabled:opacity-50">{busy ? 'Saving…' : action === 'no' ? 'Not approve' : 'Cancel the leave'}</button>
      </div>
    </div>
  );
}

function Waiting({ l, me, staff, data, holidays, leave, today, onChanged }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const s = staff.find((x) => x.user_id === l.staff_id) || { name: 'Someone' };
  const person = data?.people?.find((p) => p.user_id === l.staff_id) || s;
  const size = leaveSize(l, person, holidays);
  const left = bookOf(data, l.staff_id, null, today)?.now;
  const alloc = bookOf(data, l.staff_id, l, today)?.alloc[l.id] || null;
  const asked = askedOn(l);
  const leaveDaysSet = new Set(size.days.filter((d) => d.kind === 'leave').map((d) => d.day));
  const clash = leave.filter((o) => o.id !== l.id && o.staff_id !== l.staff_id && ['pending', 'approved'].includes(o.status))
    .map((o) => ({ o, days: requestDays({ from: o.from_day, to: o.to_day, half: o.half, person: data?.people?.find((p) => p.user_id === o.staff_id) || {}, holidays }).filter((d) => d.kind === 'leave' && leaveDaysSet.has(d.day)) }))
    .filter((x) => x.days.length);
  const approve = async () => { setBusy(true); setErr(''); try { await decideLeave(l.id, true, null); await onChanged(); } catch (x) { setErr(x.message); setBusy(false); } };
  return (
    <article className={`${card} p-4 space-y-2.5`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="w-10 h-10 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-[13px] font-extrabold">{initials(s.name)}</span>
        <span className="flex-1 min-w-0"><b className="block text-[15px]">{s.name}</b>
          <span className="text-[12.5px] text-gray-600">{ROLE_LABEL[s.role] || s.role}{asked ? ` · asked ${shortDay(asked)}` : ''}{asked && !askedLate(l) && asked < l.from_day ? `, ${Math.round((Date.parse(l.from_day) - Date.parse(asked)) / 86400000)} days before` : ''}</span></span>
        {askedLate(l) && <span className={`${chip} bg-amber-100 text-amber-900`}>Asked after the day</span>}
      </div>
      <div><b className="text-[16px]">{leaveDates(l)}</b> <span className="text-[13.5px] text-gray-700">· {sizeText(size)}</span></div>
      {l.reason && <div className="text-[13.5px] text-gray-700">“{l.reason}”</div>}
      {left != null && (
        <div className="rounded-xl bg-gray-50 border border-gray-100 px-3 py-2.5 space-y-1.5 text-[13px]">
          <div className="flex justify-between"><span>Paid leave left</span><b>{halfDays(left)} {dayWord(left)}</b></div>
          <Split alloc={alloc} cut={null} />
        </div>
      )}
      {clash.slice(0, 2).map(({ o, days }) => (
        <div key={o.id} className="flex items-center gap-2 text-[13px] text-amber-900 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0"><path d="M12 9v4M12 17h.01" /><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
          <span>{staff.find((x) => x.user_id === o.staff_id)?.name || 'Someone'} is also {o.status === 'approved' ? 'away' : 'asking to be away'} on {days.map((d) => shortDay(d.day)).join(', ')}.</span>
        </div>
      ))}
      {err && <Notice>{err}</Notice>}
      {l.staff_id === me.user_id ? <p className="m-0 text-[13px] text-gray-600">Your own leave: another manager decides it.</p>
        : open ? (
          <NoPanel title={`Not approve ${s.name.split(' ')[0]}’s leave?`} sub={`${leaveDates(l)} · ${s.name.split(' ')[0]} sees your reason under Leave and on Today. Days taken anyway count as Absent.`}
            label="Why? (they see this)" action="no" onBack={() => setOpen(false)} onSend={async (note) => { await decideLeave(l.id, false, note); await onChanged(); }} />
        ) : (
          <div className="flex gap-2">
            <button type="button" className={`${btn.primary} flex-1`} disabled={busy} onClick={approve}>Approve</button>
            <button type="button" className={`${btn.ghost} flex-1`} onClick={() => setOpen(true)}>Not approve</button>
          </div>
        )}
    </article>
  );
}

function WhoIsAway({ leave, staff, data, holidays, today }) {
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const holidaySet = new Set((holidays || []).map((h) => h.day));
  const live = leave.filter((l) => ['pending', 'approved'].includes(l.status) && l.to_day >= days[0] && l.from_day <= days[13]);
  const ids = [...new Set(live.map((l) => l.staff_id))];
  const rows = ids.map((id) => {
    const s = staff.find((x) => x.user_id === id) || { name: 'Someone' };
    const off = Number((data?.people?.find((p) => p.user_id === id) || s).weekly_off ?? 0);
    const cells = days.map((d) => {
      if (holidaySet.has(d)) return ['Hol.', 'bg-blue-100 text-blue-900', 0];
      if (new Date(`${d}T00:00:00Z`).getUTCDay() === off) return ['Off', 'bg-blue-100 text-blue-900', 0];
      const l = live.find((x) => x.staff_id === id && x.from_day <= d && x.to_day >= d);
      if (!l) return ['', 'bg-gray-50 border border-gray-100', 0];
      if (l.status === 'pending') return [l.half ? '½ ask' : 'Asked', 'bg-[repeating-linear-gradient(135deg,#fde68a_0_3px,#fffbeb_3px_6px)] border border-amber-500 text-amber-950', 1];
      return [l.half ? '½' : 'Leave', 'bg-violet-200 text-violet-950', 1];
    });
    return { id, name: s.name, cells };
  });
  const counts = days.map((_, i) => rows.reduce((a, r) => a + r.cells[i][2], 0));
  return (
    <section aria-label="Who is away" className={`${card} p-4 space-y-2.5`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="m-0 text-[16px] font-extrabold">Who is away · next 2 weeks</h3>
        <span className="text-[12.5px] text-gray-600">{shortDay(days[0])} – {shortDay(days[13])}</span></div>
      {!rows.length ? <p className="m-0 text-sm text-gray-500">Nobody has leave in the next 2 weeks.</p> : (
        <div className="overflow-x-auto">
          <table className="min-w-[760px] w-full border-separate border-spacing-1 text-center">
            <thead><tr>
              <th scope="col" className="w-36 text-left text-[12px] text-gray-600"><span className="sr-only">Person</span></th>
              {days.map((d, i) => <th key={d} scope="col" className={`text-[11.5px] font-bold text-gray-600 rounded-md ${counts[i] >= 2 ? 'bg-amber-100 text-amber-900' : ''}`}>{shortDay(d).split(' ')[0]}<br />{Number(d.slice(8))}</th>)}
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><th scope="row" className="text-left text-[13px] font-bold whitespace-nowrap pr-2">{r.name}</th>
                  {r.cells.map(([t, cls], i) => <td key={days[i]} className={`h-8 rounded-md text-[11px] font-bold ${cls}`}>{t}</td>)}</tr>
              ))}
              <tr><th scope="row" className="text-left text-[12px] font-bold text-gray-600">Away</th>
                {counts.map((n, i) => <td key={days[i]} className={`text-[12px] font-bold rounded-md ${n >= 2 ? 'bg-amber-100 text-amber-900' : n ? 'text-gray-900' : 'text-gray-400'}`}>{n}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap gap-3.5 text-[12px] text-gray-700">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-3.5 rounded bg-violet-200" />Approved</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-3.5 rounded border border-amber-500 bg-[repeating-linear-gradient(135deg,#fde68a_0_3px,#fffbeb_3px_6px)]" />Waiting</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="w-3.5 h-3.5 rounded bg-blue-100" />Weekly off or holiday</span>
      </div>
    </section>
  );
}

function AllRequests({ leave, staff, data, today, me, onChanged }) {
  const [who, setWho] = useState('');
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('');
  const [shown, setShown] = useState(50);
  const [cancelling, setCancelling] = useState(null);
  const books = useMemo(() => leaveBooks(data, { today }), [data, today]);
  const months = [...new Set(leave.map((l) => monthOf(l.from_day)))].sort().reverse();
  const nameOf = (id) => staff.find((s) => s.user_id === id)?.name || '—';
  const rows = leave.filter((l) => (!who || l.staff_id === who) && (!month || monthOf(l.from_day) === month || monthOf(l.to_day) === month) && (!status || l.status === status));
  return (
    <section aria-label="All requests" className={`${card} p-4 space-y-3`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className="m-0 text-[16px] font-extrabold">All requests</h3>
        <div className="flex flex-wrap gap-2">
          <Field label="Person" htmlFor="ar-who"><select id="ar-who" className={`${input} h-10 w-44`} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{staff.map((s) => <option key={s.user_id} value={s.user_id}>{s.name}</option>)}</select></Field>
          <Field label="Month" htmlFor="ar-m"><select id="ar-m" className={`${input} h-10 w-40`} value={month} onChange={(e) => setMonth(e.target.value)}><option value="">Any month</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></Field>
          <Field label="Status" htmlFor="ar-st"><select id="ar-st" className={`${input} h-10 w-36`} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any</option>{Object.entries(STATUS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></Field>
        </div>
      </div>
      {!rows.length ? <Empty>No leave requests here.</Empty> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-[13.5px]">
            <thead><tr className="text-left text-[12px] uppercase tracking-wide text-gray-500">
              {['Person', 'Days', 'Pay', 'Status', 'Decided', 'Reason', ''].map((h, i) => <th key={h || i} scope="col" className="px-2.5 py-2 font-bold border-b border-gray-200">{h || <span className="sr-only">Action</span>}</th>)}
            </tr></thead>
            <tbody>
              {rows.slice(0, shown).map((l) => {
                const [word, cls] = STATUS[l.status] || STATUS.pending;
                const alloc = l.status === 'approved' ? books.get(l.staff_id)?.alloc[l.id] : l.status === 'pending' ? bookOf(data, l.staff_id, l, today)?.alloc[l.id] : null;
                const by = l.status === 'cancelled' ? l.cancelled_by : l.decided_by;
                const at = l.status === 'cancelled' ? l.cancelled_at : l.decided_at;
                const note = l.status === 'cancelled' ? l.cancel_note : l.decide_note;
                return [
                  <tr key={l.id} className="align-top">
                    <td className="px-2.5 py-2.5 border-b border-gray-100 font-bold whitespace-nowrap">{nameOf(l.staff_id)}</td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100 whitespace-nowrap">{leaveDates(l)}{askedLate(l) && <div className="text-[12px] text-amber-800">asked after the day</div>}</td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100">{alloc ? `${alloc.paid ? `${halfDays(alloc.paid)} paid` : ''}${alloc.paid && alloc.unpaid ? ' · ' : ''}${alloc.unpaid ? `${halfDays(alloc.unpaid)} not` : ''}` : '—'}</td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100"><span className={`${chip} ${cls}`}>{word}</span></td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100 whitespace-nowrap text-gray-700">{by ? `${nameOf(by)} · ${shortDay(istDate(Date.parse(at)))}` : ''}</td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100 text-gray-700">{note || l.reason || ''}{note && l.reason ? <div className="text-[12px] text-gray-500">Asked: {l.reason}</div> : null}</td>
                    <td className="px-2.5 py-2.5 border-b border-gray-100 text-right">{l.status === 'approved' && l.staff_id !== me.user_id && <button type="button" className={btn.small} onClick={() => setCancelling(cancelling === l.id ? null : l.id)}>Cancel</button>}</td>
                  </tr>,
                  cancelling === l.id && (
                    <tr key={`${l.id}-c`}><td colSpan={7} className="px-2.5 py-2.5 border-b border-gray-100">
                      <NoPanel title={`Cancel ${nameOf(l.staff_id).split(' ')[0]}’s approved leave?`} sub={`${leaveDates(l)} · the paid days go back to their balance; days they did not work count as Absent. A month whose salary is approved cannot change.`}
                        label="Reason (they see this)" action="cancel" onBack={() => setCancelling(null)} onSend={async (n) => { await cancelLeave(l.id, n); setCancelling(null); await onChanged(); }} />
                    </td></tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > shown && <button type="button" className={btn.ghost} onClick={() => setShown(shown + 50)}>Show more ({rows.length - shown})</button>}
      <p className="m-0 text-[12.5px] text-gray-500">Every request is here. Each decision keeps who made it and why.</p>
    </section>
  );
}

/** The manager's leave: what waits, who is away, and every request. */
export function TeamLeave({ leave, holidays, data, onChanged }) {
  const { me, staff } = useCrm();
  const today = istDate();
  const waiting = leave.filter((l) => l.status === 'pending').sort((a, b) => (a.from_day < b.from_day ? -1 : 1));
  return (
    <section aria-label="Leave" className="space-y-3">
      <h2 className="m-0 text-lg font-extrabold">Leave · waiting for you {waiting.length ? `· ${waiting.length}` : ''}</h2>
      {!waiting.length ? <div className={`${card} px-4 py-3 text-sm text-gray-600`}>Nothing waiting. New requests show here and on Today.</div> : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))] items-start">
          {waiting.map((l) => <Waiting key={l.id} l={l} me={me} staff={staff} data={data} holidays={holidays} leave={leave} today={today} onChanged={onChanged} />)}
        </div>
      )}
      <WhoIsAway leave={leave} staff={staff} data={data} holidays={holidays} today={today} />
      <AllRequests leave={leave} staff={staff} data={data} today={today} me={me} onChanged={onChanged} />
    </section>
  );
}

/** My pay > Paid leave: where every day came from. */
export function PaidLeaveHistory({ data, base, holidays, weeklyOff, leave }) {
  const { me, path } = useCrm();
  const today = istDate();
  const book = useMemo(() => bookOf(data, me.user_id, null, today), [data, me.user_id, today]);
  const r = payrollRules(data?.rules);
  const perDay = dayPay({ base, month: today, rules: data?.rules, weeklyOff, holidays });
  const waiting = (leave || []).filter((l) => l.staff_id === me.user_id && l.status === 'pending');
  if (!book) return <div className="max-w-xl mx-auto px-4 py-5 space-y-3"><Link to={path('pay')} className="text-sm font-bold">‹ My pay</Link><Empty>Paid leave shows here once the new leave rules are switched on.</Empty></div>;
  const what = (e) => {
    if (e.kind === 'slip') return [`${monthLabel(e.month).split(' ')[0]} payslip`, 'Left on your approved payslip'];
    if (e.kind === 'add') return [shortDay(e.day), `${monthLabel(e.month).split(' ')[0]}’s paid ${dayWord(e.amount)}${e.joined ? ' (you joined)' : ''}`];
    if (e.kind === 'comp') return [shortDay(e.day), `Worked on a day off: a day back${e.amount === 0.5 ? ' (half)' : ''}`];
    if (e.kind === 'carry') return [shortDay(e.day), `Not used, moved to ${monthLabel(monthOf(addDays(e.day, 1))).split(' ')[0]}${e.capped ? ` (${halfDays(e.capped)} over the limit of ${r.leave_carry_max} dropped)` : ''}`];
    const l = (leave || []).find((x) => x.id === e.leaveId);
    return [shortDay(e.day), `${l?.half ? 'Half-day leave' : 'Leave'}${l && l.to_day !== l.from_day ? ` to ${shortDay(l.to_day)}` : ''}, approved${e.unpaid ? ` · ${halfDays(e.unpaid)} without pay` : ''}`];
  };
  const sign = (e) => (e.kind === 'carry' || e.kind === 'slip' ? '→' : e.amount > 0 ? `+${halfDays(e.amount)}` : e.amount < 0 ? `−${halfDays(-e.amount)}` : '0');
  return (
    <div className="max-w-xl mx-auto px-4 py-5 space-y-3">
      <div><Link to={path('pay')} className="text-sm font-bold">‹ My pay</Link><h1 className="m-0 mt-0.5 text-xl font-extrabold">Paid leave</h1></div>
      <LeaveBalance book={book} rules={data.rules} perDay={null} month={monthOf(today)} />
      <section aria-label="Where your days came from" className={`${card} overflow-hidden`}>
        <h2 className="m-0 px-4 pt-3 pb-2 text-[15px] font-extrabold">Where your days came from</h2>
        <div className="grid grid-cols-[minmax(0,1fr)_52px_44px] gap-x-2 px-4 pb-1 text-[11.5px] font-bold text-gray-600"><span>Day</span><span className="text-right">Change</span><span className="text-right">Left</span></div>
        {!book.entries.length ? <p className="m-0 px-4 pb-3 text-sm text-gray-500">Nothing yet.</p> : book.entries.map((e, i) => {
          const [d, t] = what(e);
          return (
            <div key={`${e.kind}${e.day}${i}`} className="grid grid-cols-[minmax(0,1fr)_52px_44px] gap-x-2 items-center px-4 py-2.5 border-t border-gray-100 text-[13.5px]">
              <span><b className="block">{d}</b><span className="text-[12.5px] text-gray-600">{t}</span></span>
              <b className={`text-right ${e.amount > 0 && e.kind !== 'carry' && e.kind !== 'slip' ? 'text-green-700' : e.amount < 0 ? 'text-violet-800' : 'text-gray-500'}`}>{sign(e)}</b>
              <b className="text-right">{halfDays(e.left)}</b>
            </div>
          );
        })}
        {waiting.map((l) => {
          const a = bookOf(data, me.user_id, l, today)?.alloc[l.id];
          return a ? <div key={l.id} className="mx-3 mb-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 text-[13px] text-amber-900"><b>Waiting:</b> {leaveDates(l)}. If approved it uses {halfDays(a.paid)} paid {dayWord(a.paid)}{a.unpaid ? `, and ${halfDays(a.unpaid)} ${a.unpaid <= 1 ? 'is' : 'are'} without pay` : ''}.</div> : null;
        })}
      </section>
      <section aria-label="How leave is paid" className={`${card} p-4 space-y-1.5`}>
        <h2 className="m-0 text-[15px] font-extrabold">How leave is paid</h2>
        <ul className="m-0 pl-5 list-disc text-[13px] text-gray-700 leading-relaxed">
          <li>You get {r.paid_leave} paid {dayWord(r.paid_leave)} each month. Days you don’t use move to the next month, up to {r.leave_carry_max}.</li>
          <li>Approved leave uses your paid days first, in date order.</li>
          <li>When they run out, approved leave is <b>without pay</b>{perDay ? `: ${rupees(perDay)} a day this month` : ''}.</li>
          <li>A weekly off or holiday inside your leave is never counted.</li>
          {r.off_comp && <li>A day of real work on your weekly off or a holiday gives you a paid day back (half a day for half the work).</li>}
          <li>A day off that was not asked for, or not approved, is <b>Absent</b> (not paid).</li>
        </ul>
      </section>
    </div>
  );
}
