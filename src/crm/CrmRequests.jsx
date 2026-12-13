// My pay › Advance & expenses (founder, 2026-12-07): anyone on the team asks
// for a salary advance or claims an expense with a photo of the bill. Only
// Admin decides (admin.pocketlink.store › Requests); the answer shows here.
// An approved advance is taken back from the next salaries; an approved
// expense is paid back on the next salary.
import { useState } from 'react';
import { askAdvance, claimExpense, cancelRequest } from './crmService.js';
import { istDate, addDays } from './crmLogic.js';
import { rupees, dayLabel, EXPENSE_WORD } from '../utils/payroll.js';
import { Field, Notice } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';
const STATUS = {
  pending: ['Waiting for Admin', 'bg-amber-100 text-amber-900'], approved: ['Approved', 'bg-green-100 text-green-800'],
  rejected: ['Not approved', 'bg-red-100 text-red-800'], cancelled: ['Cancelled', 'bg-gray-100 text-gray-700'],
};

function Advance({ busy, setBusy, onDone, waiting }) {
  const [f, setF] = useState({ amount: '', months: '1', why: '' });
  const [err, setErr] = useState('');
  const per = Math.ceil((Number(f.amount) || 0) / Math.max(1, Number(f.months) || 1));
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await askAdvance(Number(f.amount), Number(f.months), f.why.trim()); setF({ amount: '', months: '1', why: '' }); await onDone('Sent to Admin. You see the answer here.'); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (waiting) return <p className="m-0 text-[13px] text-gray-600">Your advance request is waiting for Admin. You can ask again after it is decided.</p>;
  return (
    <form onSubmit={send} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="How much (₹)" htmlFor="adv-a"><input id="adv-a" inputMode="numeric" className={input} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') })} placeholder="3000" /></Field>
        <Field label="Pay back over" htmlFor="adv-m">
          <select id="adv-m" className={input} value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })}>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} {m === 1 ? 'month' : 'months'}</option>)}</select>
        </Field>
      </div>
      <Field label="What it is for" htmlFor="adv-w"><input id="adv-w" className={input} maxLength={200} required value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} placeholder="e.g. Hospital bill at home" /></Field>
      {Number(f.amount) > 0 && <p className="m-0 text-[12.5px] text-gray-600">If approved, about {rupees(per)} is taken from each salary for {f.months} {f.months === '1' ? 'month' : 'months'}.</p>}
      {err && <Notice>{err}</Notice>}
      <button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Sending…' : 'Ask for the advance'}</button>
    </form>
  );
}

function Expense({ me, busy, setBusy, onDone }) {
  const today = istDate();
  const [f, setF] = useState({ category: 'phone', amount: '', day: today, note: '', file: null });
  const [err, setErr] = useState('');
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await claimExpense(me.user_id, { category: f.category, amount: Number(f.amount), day: f.day, note: f.note.trim(), file: f.file });
      setF({ ...f, amount: '', note: '', file: null }); e.target.reset();
      await onDone('Sent to Admin with the bill. If approved, it is paid back on your next salary.');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="What for" htmlFor="ex-c">
          <select id="ex-c" className={input} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{Object.entries(EXPENSE_WORD).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        </Field>
        <Field label="Amount (₹)" htmlFor="ex-a"><input id="ex-a" inputMode="numeric" className={input} required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Day" htmlFor="ex-d"><input id="ex-d" type="date" min={addDays(today, -60)} max={today} className={input} required value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
        <Field label="Bill photo" htmlFor="ex-f"><input id="ex-f" type="file" accept="image/*" capture="environment" required className="block w-full text-[13px] py-2" onChange={(e) => setF({ ...f, file: e.target.files?.[0] || null })} /></Field>
      </div>
      <Field label={f.category === 'other' ? 'What it was' : 'Note (optional)'} htmlFor="ex-n"><input id="ex-n" className={input} maxLength={200} required={f.category === 'other'} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. Recharge for the work SIM" /></Field>
      {me.role === 'field' && f.category === 'fuel' && <Notice kind="warn">Your travel allowance is already on your salary. Claim fuel only for trips outside it, and say which.</Notice>}
      {err && <Notice>{err}</Notice>}
      <button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Sending…' : 'Claim the expense'}</button>
    </form>
  );
}

/** reqs: my requests (crmService.myRequests); reload: fetch them again. */
export default function CrmRequests({ me, reqs, reload }) {
  const [tab, setTab] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const mine = (reqs || []).filter((r) => r.kind !== 'person' && r.staff_id === me.user_id).slice(0, 12);
  const waitingAdvance = mine.some((r) => r.kind === 'advance' && r.status === 'pending');
  const done = async (t) => { setMsg(t); setTab(''); await reload(); };
  const cancel = async (id) => { setErr(''); setMsg(''); try { await cancelRequest(id); await reload(); } catch (x) { setErr(x.message); } };
  const tabCls = (k) => `flex-1 h-10 rounded-xl border text-[13.5px] font-bold ${tab === k ? 'border-green-700 bg-green-50 text-green-800' : 'border-gray-200 bg-white text-gray-800'}`;
  return (
    <section aria-label="Advance and expenses" className={`${card} p-4 space-y-3`}>
      <div><h2 className="m-0 text-[15px] font-extrabold">Advance &amp; expenses</h2>
        <div className="text-[12.5px] text-gray-600">Admin decides. You see the answer here.</div></div>
      <div className="flex gap-2">
        <button type="button" aria-expanded={tab === 'advance'} className={tabCls('advance')} onClick={() => { setTab(tab === 'advance' ? '' : 'advance'); setMsg(''); }}>Ask for an advance</button>
        <button type="button" aria-expanded={tab === 'expense'} className={tabCls('expense')} onClick={() => { setTab(tab === 'expense' ? '' : 'expense'); setMsg(''); }}>Claim an expense</button>
      </div>
      {tab === 'advance' && <Advance busy={busy} setBusy={setBusy} onDone={done} waiting={waitingAdvance} />}
      {tab === 'expense' && <Expense me={me} busy={busy} setBusy={setBusy} onDone={done} />}
      {msg && <Notice kind="ok">{msg}</Notice>}
      {err && <Notice>{err}</Notice>}
      {mine.length > 0 && (
        <ul className="m-0 p-0 list-none divide-y divide-gray-100 border-t border-gray-100">
          {mine.map((r) => {
            const [word, cls] = STATUS[r.status] || STATUS.pending;
            const d = r.details || {};
            const amount = r.status === 'approved' && r.result?.amount ? r.result.amount : r.amount;
            return (
              <li key={r.id} className="py-2.5 flex flex-wrap items-center gap-2 text-[13.5px]">
                <span className="flex-1 min-w-[180px]">
                  <b>{r.kind === 'advance' ? 'Advance' : EXPENSE_WORD[d.category] || 'Expense'} · {rupees(amount)}</b>
                  <span className="block text-[12.5px] text-gray-600">
                    {r.kind === 'advance'
                      ? (r.status === 'approved' && r.result?.per_month ? `${rupees(r.result.per_month)} a month from your salary, ${r.result.months} ${r.result.months === 1 ? 'month' : 'months'}` : `over ${d.months} ${Number(d.months) === 1 ? 'month' : 'months'} · ${d.why || ''}`)
                      : `${dayLabel(d.day)}${d.note ? ` · ${d.note}` : ''}${r.status === 'approved' ? ' · paid back on your next salary' : ''}`}
                  </span>
                  {r.decide_note && <span className="block text-[12.5px] text-gray-700">Admin: “{r.decide_note}”</span>}
                </span>
                <span className={`${chip} ${cls}`}>{word}</span>
                {r.status === 'pending' && <button type="button" className={btn.small} onClick={() => cancel(r.id)}>Cancel</button>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
