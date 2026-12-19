// Incentives, decided only in Admin (founder, 2026-12-07). In the CRM a
// manager still says a self-marked win looks real; after the 30-day check the
// money is confirmed here (Owner/Finance), and earned incentives go on the
// next salary automatically. The rule itself is the Owner's.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAdmin } from './adminContext.js';
import { incentivesList, incentiveDecide, incentiveRuleSave } from './adminService.js';
import { canDo, SALES_ROLE } from './adminLogic.js';
import { incentiveRule, incentiveRuleLines, RECOMMENDED_INCENTIVE, incentiveTerm, PACKAGE_NAME } from '../crm/crmLogic.js';
import { rupees, dateLabel } from '../utils/payroll.js';
import { Chip, Kpi, Panel, Spinner, Notice, Empty } from './ui.jsx';
import { btn, input, label, muted } from './adminStyles.js';

const BASIS = { link: 'Own sign-up link', worked: 'Their calls or visits', approved: 'Win the manager approved', verified: 'Lead they checked' };
const STATUS = {
  check: ['To confirm', 'info'], waiting: ['30-day check', 'warn'], earned: ['Earned', 'ok'], cancelled: ['Cancelled', 'bad'], paid: ['Paid out', 'ok'],
};
const RULE_FIELDS = [
  ['quarterly', '3 months shop (₹)'], ['halfyearly', '6 months shop (₹)'], ['yearly', '12 months shop (₹)'], ['slab_after', 'Higher rate after this many shops a month (0 = none)'],
  ['slab_monthly', 'Higher rate, 3 or 6 months (₹)'], ['slab_yearly', 'Higher rate, 12 months (₹)'], ['hold_days', 'Shop must still pay after (days)'],
  ['verifier_monthly', 'Lead checker: 3 or 6 months shop (₹)'], ['verifier_yearly', 'Lead checker: 12 months shop (₹)'],
  ['monthly', 'Old ₹1,499 monthly plan shop (₹)'],
];
const day = (t) => (t ? dateLabel(String(t).slice(0, 10)) : '');

function Item({ r, canAct, onDone }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [word, tone] = STATUS[r.status] || [r.status, 'off'];
  const go = async (status) => {
    setBusy(true); setErr('');
    try { await incentiveDecide(r.lead_id, r.staff_id, status, note.trim()); await onDone(status === 'earned' ? `${rupees(r.incentive)} for ${r.name} is earned; it goes on their next salary.` : `${r.name}’s incentive is cancelled. They see your reason.`); }
    catch (x) { setErr(x.message); setBusy(false); }
  };
  const mayCancel = canAct && !r.in_salary && ['check', 'waiting', 'earned'].includes(r.status);
  return (
    <li className="border-t border-[#18231d] first:border-t-0 px-4 py-3 space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex-1 min-w-[220px]">
          <b className="block text-[14px]">{r.name} · {r.shop}</b>
          <span className={`block text-[12.5px] ${muted}`}>{SALES_ROLE[r.role] || r.role} · {PACKAGE_NAME[incentiveTerm(r.plan, r.paid_amount)]}, paid {rupees(r.paid_amount)} · {day(r.won_at)} · {BASIS[r.basis] || r.basis}</span>
        </span>
        <b className="text-[15px]">{rupees(r.incentive)}</b>
        <Chip tone={tone}>{r.status === 'waiting' && r.due_at ? `Check on ${day(r.due_at)}` : word}</Chip>
        {r.in_salary && <Chip tone="info">In a salary</Chip>}
        {canAct && r.status === 'check' && !open && <button type="button" className={btn.small} disabled={busy} onClick={() => go('earned')}>Still paying: earned</button>}
        {mayCancel && !open && <button type="button" className={btn.small} onClick={() => setOpen(true)}>{r.status === 'check' ? 'Stopped: cancel' : 'Cancel'}</button>}
      </div>
      {r.note && <p className={`m-0 text-[12.5px] ${muted}`}>Note: {r.note}</p>}
      {open && (
        <div className="rounded-xl bg-[#0e1612] border border-[#2b3b32] p-3 space-y-2.5">
          <label className={label} htmlFor={`c-${r.lead_id}-${r.staff_id}`}>Why (they see this)</label>
          <input id={`c-${r.lead_id}-${r.staff_id}`} className={input} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. The shop stopped paying after the first month" />
          {err && <Notice>{err}</Notice>}
          <div className="flex gap-2">
            <button type="button" className={btn.danger} disabled={busy || note.trim().length < 3} onClick={() => go('cancelled')}>{busy ? 'Saving…' : 'Cancel the incentive'}</button>
            <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>Back</button>
          </div>
        </div>
      )}
      {!open && err && <Notice>{err}</Notice>}
    </li>
  );
}

function Rule({ rule, canRule, onSaved }) {
  const [f, setF] = useState(() => { const r = incentiveRule(rule); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])); });
  const [why, setWhy] = useState('');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const num = (v) => Math.max(0, Math.trunc(Number(v) || 0));
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = Object.fromEntries(RULE_FIELDS.map(([k]) => [k, num(f[k])]));
      await incentiveRuleSave({ ...r, pay_day: String(f.pay_day || '').slice(0, 80) }, why.trim());
      setEdit(false); setWhy(''); await onSaved('Saved. New paid shops use this rule; earlier ones keep their amount.');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Panel title="The rule" right={canRule && !edit ? <button type="button" className={btn.small} onClick={() => setEdit(true)}>Change the rule</button> : <span className={`text-[12.5px] ${muted}`}>{canRule ? '' : 'the Owner changes it'}</span>}>
      <div className="p-4 space-y-3">
        <ul className="m-0 pl-5 space-y-1 text-[13.5px] text-[#c8d6ce]">{incentiveRuleLines(edit ? f : rule).map((x) => <li key={x}>{x}</li>)}</ul>
        <p className={`m-0 text-[12.5px] ${muted}`}>Ads &amp; leads: {incentiveRuleLines(edit ? f : rule, 'ads')[0]}</p>
        {edit && (
          <form onSubmit={save} className="grid gap-3 pt-2 border-t border-[#1f2b24]" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
            {RULE_FIELDS.map(([k, t]) => (
              <div key={k}><label className={label} htmlFor={`r-${k}`}>{t}</label>
                <input id={`r-${k}`} inputMode="numeric" className={input} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} /></div>
            ))}
            <div className="col-span-full"><label className={label} htmlFor="r-pay">When it is paid</label><input id="r-pay" className={input} maxLength={80} value={f.pay_day} onChange={(e) => setF({ ...f, pay_day: e.target.value })} /></div>
            <div className="col-span-full"><label className={label} htmlFor="r-why">Reason (goes in the audit log)</label><input id="r-why" className={input} value={why} onChange={(e) => setWhy(e.target.value)} /></div>
            {err && <div className="col-span-full"><Notice>{err}</Notice></div>}
            <div className="col-span-full flex flex-wrap gap-2">
              <button type="submit" className={btn.primary} disabled={busy || why.trim().length < 3}>{busy ? 'Saving…' : 'Save the rule'}</button>
              <button type="button" className={btn.ghost} onClick={() => setF(Object.fromEntries(Object.entries(RECOMMENDED_INCENTIVE).map(([k, v]) => [k, String(v)])))}>Use the recommended rule</button>
              <button type="button" className={btn.ghost} onClick={() => setEdit(false)}>Close</button>
            </div>
          </form>
        )}
      </div>
    </Panel>
  );
}

export default function AdminIncentives() {
  const { me } = useAdmin();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => { setErr(''); try { setD(await incentivesList()); } catch (x) { setErr(x.message); } }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const items = useMemo(() => d?.items || [], [d]);
  const groups = useMemo(() => ({
    check: items.filter((r) => r.status === 'check'),
    waiting: items.filter((r) => r.status === 'waiting'),
    earned: items.filter((r) => r.status === 'earned' && !r.in_salary),
    rest: items.filter((r) => !(r.status === 'check' || r.status === 'waiting' || (r.status === 'earned' && !r.in_salary))),
  }), [items]);

  if (!canDo(me.role, 'salary')) return <Notice kind="warn">Incentives are for the Owner and Finance.</Notice>;
  if (err) return <Notice>{err}</Notice>;
  if (!d) return <Spinner />;
  const sum = (rows) => rows.reduce((s, r) => s + (Number(r.incentive) || 0), 0);
  const done = async (t) => { setMsg(t); await load(); };
  const list = (rows, empty) => (!rows.length ? <Empty>{empty}</Empty>
    : <ul className="list-none m-0 p-0">{rows.map((r) => <Item key={`${r.lead_id}:${r.staff_id}`} r={r} canAct onDone={done} />)}</ul>);
  return (
    <div className="space-y-5 max-w-[1100px]">
      <header>
        <h1 className="m-0 text-[26px] font-extrabold">Incentives</h1>
        <p className={`m-0 mt-1 text-[14px] ${muted}`}>Only for shops that really paid and still pay after the check. Earned incentives go on the next salary by themselves. Managers in the CRM can only say a win looks real.</p>
      </header>
      {msg && <Notice kind="ok">{msg}</Notice>}
      <section className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
        <Kpi label="To confirm" value={rupees(sum(groups.check))} sub={`${groups.check.length} after the 30-day check`} tone={groups.check.length ? 'warn' : undefined} />
        <Kpi label="In the 30-day check" value={rupees(sum(groups.waiting))} sub={`${groups.waiting.length} ${groups.waiting.length === 1 ? 'shop' : 'shops'}`} />
        <Kpi label="Earned, next salary" value={rupees(sum(groups.earned))} sub={`${groups.earned.length} not in a salary yet`} />
        <Kpi label="Cancelled (120 days)" value={rupees(sum(items.filter((r) => r.status === 'cancelled')))} sub="shop stopped paying, or not real" />
      </section>
      <Panel title="To confirm" right={<span className={`text-[12.5px] ${muted}`}>wins the manager approved, 30 days on</span>}>{list(groups.check, 'Nothing to confirm.')}</Panel>
      <Panel title="Earned, going on the next salary">{list(groups.earned, 'Nothing earned waiting for a salary.')}</Panel>
      <Panel title="In the 30-day check">{list(groups.waiting, 'No shops in their first 30 days.')}</Panel>
      {groups.rest.length > 0 && <Panel title="Earlier (120 days)">{list(groups.rest, '')}</Panel>}
      <Rule rule={d.rule} canRule={!!d.can_rule} onSaved={done} />
    </div>
  );
}
