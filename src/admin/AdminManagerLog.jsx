// What CRM managers did that changes someone's pay: days marked by hand (a late
// day marked present, for example), leave approved, not approved or cancelled,
// and field visits not accepted. Read only: the managers decide in the CRM, and
// nobody can edit or delete these records (supabase/crm-manager-log-forward.sql).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { managerLog, downloadCsv } from './adminService.js';
import {
  whenLabel, toCsv, SALES_ROLE, MANAGER_KINDS, managerAction, managerDays, managerDetail, managerReason, managerKindOf, filterManagerLog,
} from './adminLogic.js';
import { istDate } from '../crm/crmLogic.js';
import { monthOf, monthEnd, addMonths, monthLabel } from '../utils/payroll.js';
import { Chip, Icon, Panel, Spinner, Notice, Empty } from './ui.jsx';
import { btn, input, th, td, muted } from './adminStyles.js';

const TONE = { day: 'warn', leave: 'info', visit: 'bad' };

export default function AdminManagerLog() {
  const today = istDate();
  const [month, setMonth] = useState(monthOf(today));
  const [kind, setKind] = useState('');
  const [person, setPerson] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async (m) => {
    setErr('');
    try {
      const end = monthEnd(m);
      setRows(await managerLog(m, end < today ? end : today));
    } catch (x) { setErr(x.message); }
  }, [today]);
  useEffect(() => { Promise.resolve().then(() => { setRows(null); return load(month); }); }, [month, load]);

  const people = useMemo(() => [...new Map((rows || []).map((e) => [e.staff_id, e.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows]);
  const shown = useMemo(() => filterManagerLog(rows, { kind, person }), [rows, kind, person]);
  const count = (k) => (rows || []).filter((e) => managerKindOf(e) === k).length;
  const atLatest = month >= monthOf(today);

  const exportCsv = () => downloadCsv(`pocketlink-manager-log-${month.slice(0, 7)}.csv`, toCsv([
    ['When', 'Manager', 'Person', 'Did', 'Day', 'Details', 'Reason'],
    ...shown.map((e) => [whenLabel(e.at), e.by_name, e.name, managerAction(e), managerDays(e), managerDetail(e), managerReason(e)]),
  ]));

  if (err) return <Notice>{err}</Notice>;
  return (
    <div className="space-y-4 max-w-[1400px]">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px]">
          <h1 className="m-0 text-[26px] font-extrabold">CRM manager log</h1>
          <p className={`m-0 mt-1 text-[14px] ${muted}`}>What sales managers changed in the CRM that affects pay. Managers decide in the CRM; nobody can edit or delete these records.</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" aria-label="Previous month" className={btn.small} onClick={() => setMonth(addMonths(month, -1))}><Icon name="back" size={15} /></button>
          <span className="min-w-[130px] text-center font-bold">{monthLabel(month)}</span>
          <button type="button" aria-label="Next month" className={btn.small} disabled={atLatest} onClick={() => setMonth(addMonths(month, 1))}><Icon name="back" size={15} className="rotate-180" /></button>
        </div>
        <select aria-label="Person" className={`${input} w-auto`} value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Everyone</option>
          {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <select aria-label="Kind" className={`${input} w-auto`} value={kind} onChange={(e) => setKind(e.target.value)}>
          {MANAGER_KINDS.map(([k, t]) => <option key={k || 'all'} value={k}>{t}</option>)}
        </select>
        <button type="button" className={btn.ghost} onClick={exportCsv} disabled={!shown.length}><Icon name="download" size={16} />Export</button>
      </header>
      {rows && rows.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Chip tone="warn">{count('day')} day{count('day') === 1 ? '' : 's'} marked by hand</Chip>
          <Chip tone="info">{count('leave')} leave decision{count('leave') === 1 ? '' : 's'}</Chip>
          <Chip tone="bad">{count('visit')} visit{count('visit') === 1 ? '' : 's'} not accepted</Chip>
        </div>
      )}
      <Panel title={`Changes in ${monthLabel(month)}`} className="overflow-hidden">
        {!rows ? <Spinner /> : !shown.length ? <Empty>{rows.length ? 'Nothing of this kind.' : 'No manager changed anything this month.'}</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead><tr>{['When', 'Manager', 'Person', 'Did', 'Day', 'Details', 'Reason'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
              <tbody>
                {shown.map((e) => (
                  <tr key={e.id} className="align-top">
                    <td className={`${td} ${muted}`}>{whenLabel(e.at)}</td>
                    <td className={td}><b>{e.by_name}</b><div className={`text-[12px] ${muted}`}>{SALES_ROLE[e.by_role] || ''}</div></td>
                    <td className={td}><b>{e.name}</b><div className={`text-[12px] ${muted}`}>{SALES_ROLE[e.role] || ''}</div></td>
                    <td className={td}><Chip tone={TONE[managerKindOf(e)] || 'off'}>{managerAction(e)}</Chip></td>
                    <td className={td}>{managerDays(e)}</td>
                    <td className={`${td} whitespace-normal min-w-[200px] text-[#c8d6ce]`}>{managerDetail(e)}</td>
                    <td className={`${td} whitespace-normal min-w-[220px] text-[#c8d6ce]`}>{managerReason(e) ? `“${managerReason(e)}”` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className={`m-0 text-[12.5px] ${muted}`}>A manager can mark anyone they manage present, late, half day or absent, with a reason the person also sees, but never their own day. A month whose salary is approved cannot change.</p>
    </div>
  );
}
