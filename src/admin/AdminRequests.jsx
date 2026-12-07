// Requests from the CRM, decided only in Admin (founder, 2026-12-07):
//  • a new person (a manager asks; Owner/Admin add them in Add person),
//  • a salary advance (Owner/Finance; paid back over 1-12 months),
//  • an expense with a bill photo (Owner/Finance; paid back on the next salary).
// The database checks who may decide each kind (admin_request_decide) and logs it.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from './adminContext.js';
import { requestsList, requestDecide, billUrl } from './adminService.js';
import { canDo, SALES_ROLE, deptOf } from './adminLogic.js';
import { rupees, dateLabel, EXPENSE_WORD } from '../utils/payroll.js';
import { Chip, Panel, Spinner, Notice, Empty } from './ui.jsx';
import { btn, input, label, muted } from './adminStyles.js';

const KIND = { person: ['New person', 'info'], advance: ['Advance', 'warn'], expense: ['Expense', 'ok'] };
const STATUS = { approved: ['Approved', 'ok'], rejected: ['Not approved', 'bad'], cancelled: ['Cancelled by them', 'off'], pending: ['Waiting', 'warn'] };
const when = (t) => (t ? new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

function Bill({ path }) {
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  if (!path) return <span className={`text-[12.5px] ${muted}`}>No bill photo</span>;
  if (url) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Bill photo" className="max-h-[220px] rounded-lg border border-[#2b3b32]" /></a>;
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" className={btn.small} onClick={async () => { setErr(''); const u = await billUrl(path); if (u) setUrl(u); else setErr('Could not open the photo.'); }}>See the bill photo</button>
      {err && <span className="text-[12.5px] text-red-300">{err}</span>}
    </span>
  );
}

function Card({ r, onDone, canPeople, canMoney }) {
  const { path } = useAdmin();
  const d = r.details || {};
  const [amount, setAmount] = useState(String(r.amount || ''));
  const [months, setMonths] = useState(String(d.months || 1));
  const [note, setNote] = useState('');
  const [no, setNo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pending = r.status === 'pending';
  const mayDecide = r.kind === 'person' ? canPeople : canMoney;
  const per = Math.ceil((Number(amount) || 0) / Math.max(1, Number(months) || 1));
  const decide = async (approve) => {
    setBusy(true); setErr('');
    try {
      await requestDecide(r.id, approve, note.trim(), r.kind === 'person' || !approve ? null : Number(amount), r.kind === 'advance' && approve ? Number(months) : null);
      await onDone(approve ? `${r.name}’s ${KIND[r.kind][0].toLowerCase()} is approved.` : `${r.name} will see that it was not approved, with your reason.`);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  const [kindWord, kindTone] = KIND[r.kind] || ['Request', 'off'];
  const [stWord, stTone] = STATUS[r.status] || [r.status, 'off'];
  return (
    <li className="border-t border-[#18231d] first:border-t-0 p-4 space-y-3">
      <div className="flex flex-wrap items-start gap-2.5">
        <div className="flex-1 min-w-[220px]">
          <div className="flex flex-wrap items-center gap-2"><Chip tone={kindTone}>{kindWord}</Chip>{!pending && <Chip tone={stTone}>{stWord}</Chip>}</div>
          <p className="m-0 mt-1.5 text-[15px] font-bold">
            {r.kind === 'person' ? <>{r.name} asks for {d.level === 'lead' ? 'a team lead' : 'an executive'}: {d.name}</>
              : r.kind === 'advance' ? <>{r.name} asks for {rupees(r.amount)} now</>
              : <>{r.name}: {EXPENSE_WORD[d.category] || 'Expense'} {rupees(r.amount)}</>}
          </p>
          <p className={`m-0 mt-0.5 text-[12.5px] ${muted}`}>{SALES_ROLE[r.role] || r.role}{r.department ? ` · ${deptOf(r.department)?.label}` : ''} · asked {when(r.created_at)}</p>
        </div>
        {r.kind !== 'person' && r.salary != null && <div className="text-right text-[12.5px]"><div className={muted}>Salary</div><b className="text-[14px]">{rupees(r.salary)}</b></div>}
        {r.kind === 'advance' && r.advance_left != null && <div className="text-right text-[12.5px]"><div className={muted}>Advance still to pay back</div><b className={`text-[14px] ${r.advance_left > 0 ? 'text-amber-300' : ''}`}>{rupees(r.advance_left)}</b></div>}
      </div>

      {r.kind === 'person' && (
        <dl className="m-0 grid gap-x-5 gap-y-1.5 text-[13.5px]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <div><dt className={muted}>Department</dt><dd className="m-0 font-semibold">{deptOf(d.department)?.label || '—'}</dd></div>
          <div><dt className={muted}>Reports to</dt><dd className="m-0 font-semibold">{r.reports_to_name || '—'}</dd></div>
          <div><dt className={muted}>Email</dt><dd className="m-0 font-semibold break-all">{d.email || '—'}</dd></div>
          <div><dt className={muted}>Mobile</dt><dd className="m-0 font-semibold">{d.phone || '—'}</dd></div>
          <div><dt className={muted}>Start on</dt><dd className="m-0 font-semibold">{d.start_on ? dateLabel(d.start_on) : '—'}</dd></div>
          {d.why && <div className="col-span-full"><dt className={muted}>Why</dt><dd className="m-0">{d.why}</dd></div>}
        </dl>
      )}
      {r.kind === 'advance' && <p className="m-0 text-[13.5px]">Pay back over <b>{d.months || 1} {Number(d.months) === 1 ? 'month' : 'months'}</b> (about {rupees(d.per_month || r.amount)} a month).{d.why ? <> Why: {d.why}</> : null}</p>}
      {r.kind === 'expense' && (
        <div className="space-y-2">
          <p className="m-0 text-[13.5px]">Spent on <b>{d.day ? dateLabel(d.day) : '—'}</b>{d.note ? <> · {d.note}</> : null}</p>
          {d.category === 'fuel' && r.role === 'field' && <Notice kind="warn">Field executives already get a travel allowance on their salary. Pay fuel only if it is outside that.</Notice>}
          <Bill path={r.bill_path} />
        </div>
      )}

      {!pending && (r.decide_note || r.decided_by_name) && (
        <p className={`m-0 text-[12.5px] ${muted}`}>{STATUS[r.status]?.[0]}{r.decided_by_name ? ` by ${r.decided_by_name}` : ''}{r.decided_at ? `, ${when(r.decided_at)}` : ''}{r.decide_note ? ` · “${r.decide_note}”` : ''}
          {r.result?.amount ? ` · ${rupees(r.result.amount)}` : ''}{r.result?.months ? ` over ${r.result.months} months` : ''}</p>
      )}

      {pending && mayDecide && (
        <div className="rounded-xl bg-[#0e1612] border border-[#2b3b32] p-3 space-y-2.5">
          {r.kind !== 'person' && !no && (
            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
              <div><label className={label} htmlFor={`am-${r.id}`}>{r.kind === 'expense' ? 'Pay back (₹, up to the bill)' : 'Advance (₹)'}</label>
                <input id={`am-${r.id}`} inputMode="numeric" className={input} value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} /></div>
              {r.kind === 'advance' && <div><label className={label} htmlFor={`mo-${r.id}`}>Pay back over</label>
                <select id={`mo-${r.id}`} className={input} value={months} onChange={(e) => setMonths(e.target.value)}>{Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m} {m === 1 ? 'month' : 'months'}</option>)}</select></div>}
              {r.kind === 'advance' && <p className={`m-0 self-end pb-2.5 text-[13px] ${muted}`}>{rupees(per)} taken from each salary</p>}
              {r.kind === 'expense' && <p className={`m-0 self-end pb-2.5 text-[13px] ${muted}`}>Added to their next salary as “Expense paid back”.</p>}
            </div>
          )}
          {(no || r.kind !== 'person') && (
            <div><label className={label} htmlFor={`nt-${r.id}`}>{no ? 'Why not (they see this)' : 'Note (optional, they see it)'}</label>
              <input id={`nt-${r.id}`} className={input} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          )}
          {err && <Notice>{err}</Notice>}
          <div className="flex flex-wrap gap-2">
            {no ? (
              <>
                <button type="button" className={btn.danger} disabled={busy || note.trim().length < 3} onClick={() => decide(false)}>{busy ? 'Saving…' : 'Do not approve'}</button>
                <button type="button" className={btn.ghost} onClick={() => setNo(false)}>Back</button>
              </>
            ) : (
              <>
                {r.kind === 'person'
                  ? <Link to={`${path('team/new')}?request=${r.id}`} className={btn.primary}>Add {String(d.name || 'them').split(' ')[0]}</Link>
                  : <button type="button" className={btn.primary} disabled={busy || !(Number(amount) > 0)} onClick={() => decide(true)}>{busy ? 'Saving…' : `Approve ${rupees(Number(amount) || 0)}`}</button>}
                <button type="button" className={btn.ghost} onClick={() => setNo(true)}>Do not approve</button>
              </>
            )}
          </div>
        </div>
      )}
      {pending && !mayDecide && <p className={`m-0 text-[12.5px] ${muted}`}>{r.kind === 'person' ? 'The Owner or an Admin decides this.' : 'The Owner or Finance decides this.'}</p>}
    </li>
  );
}

export default function AdminRequests() {
  const { me } = useAdmin();
  const canPeople = canDo(me.role, 'people');
  const canMoney = canDo(me.role, 'salary');
  const [tab, setTab] = useState('waiting');
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    setErr('');
    try { setList(await requestsList(tab === 'done')); } catch (x) { setErr(x.message); }
  }, [tab]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);

  if (!canPeople && !canMoney) return <Notice kind="warn">Requests are for the Owner, Admin and Finance.</Notice>;
  const shown = (list || []).filter((r) => (tab === 'waiting' ? r.status === 'pending' : r.status !== 'pending'));
  const tabCls = (k) => `h-9 px-3.5 rounded-lg border-0 text-[13.5px] font-semibold cursor-pointer ${tab === k ? 'bg-[#173a2b] text-[#ecfdf5]' : 'bg-transparent text-[#a9bdb2] hover:text-white'}`;
  return (
    <div className="space-y-5 max-w-[1000px]">
      <header>
        <h1 className="m-0 text-[26px] font-extrabold">Requests</h1>
        <p className={`m-0 mt-1 text-[14px] ${muted}`}>
          {canPeople && canMoney ? 'New people asked for by managers, salary advances and expenses from the team.'
            : canPeople ? 'New people asked for by managers.' : 'Salary advances and expenses from the team.'} Everything decided here goes in the audit log, and the person sees the answer in the CRM.
        </p>
      </header>
      <div role="tablist" aria-label="Requests" className="inline-flex gap-1 p-1 rounded-xl bg-[#131c17] border border-[#1f2b24]">
        <button type="button" role="tab" aria-selected={tab === 'waiting'} className={tabCls('waiting')} onClick={() => { setTab('waiting'); setList(null); }}>Waiting</button>
        <button type="button" role="tab" aria-selected={tab === 'done'} className={tabCls('done')} onClick={() => { setTab('done'); setList(null); }}>Decided (90 days)</button>
      </div>
      {msg && <Notice kind="ok">{msg}</Notice>}
      {err && <Notice>{err}</Notice>}
      {!list && !err ? <Spinner /> : (
        <Panel title={tab === 'waiting' ? `${shown.length} waiting` : `${shown.length} decided`}>
          {!shown.length ? <Empty>{tab === 'waiting' ? 'Nothing is waiting.' : 'Nothing decided in the last 90 days.'}</Empty> : (
            <ul className="list-none m-0 p-0">{shown.map((r) => <Card key={r.id} r={r} canPeople={canPeople} canMoney={canMoney} onDone={async (t) => { setMsg(t); await load(); }} />)}</ul>
          )}
        </Panel>
      )}
    </div>
  );
}
