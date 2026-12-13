// Sales team: the three departments (Calling, Field, Ads & leads), who reports
// to whom, and changing it. Founder, 2026-12-07: people are added, moved and
// switched off only here; CRM managers ask (Requests). Mockup:
// claude.ai/artifact/TUZTGmnjhyPyXjoS5ChfTP. The database checks every change
// (admin-people-money-forward.sql) and writes it to the audit log.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from './adminContext.js';
import { salesTeam, salesPersonSet, crmNewPassword, crmSetActive, managerDepartmentsSet } from './adminService.js';
import { canDo, SALES_ROLE, DEPARTMENTS, deptOf, deptOfRole, levelOf, teamTree, bossesFor, deptsOf, deptWords } from './adminLogic.js';
import ManagerDepts from './ManagerDepts.jsx';
import { dateLabel } from '../utils/payroll.js';
import { Chip, Icon, Panel, Spinner, Notice, Empty } from './ui.jsx';
import { btn, input, label, muted } from './adminStyles.js';

const LEVEL_TONE = { Manager: 'info', 'Team lead': 'warn', Executive: 'off' };

function Editor({ p, people, onDone, onClose }) {
  const [f, setF] = useState(() => ({
    level: levelOf(p), department: p.department || (p.role === 'manager' ? '' : deptOfRole(p.role)), reportsTo: p.reports_to || '', why: '',
    depts: p.role === 'manager' ? deptsOf(p) : [],
  }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // A manager runs the ticked departments (none ticked: every department); the first is their department.
  const dept = f.level === 'Manager' ? (f.depts[0] || null) : (f.department || 'calling');
  const role = f.level === 'Manager' ? 'manager' : deptOf(dept)?.role || 'caller';
  const bosses = bossesFor(people, dept, p.user_id);
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await salesPersonSet(p.user_id, { department: dept, role, teamLead: f.level === 'Team lead', reportsTo: f.reportsTo || null }, f.why.trim());
      const many = f.level === 'Manager' && f.depts.length > 1;
      if (many) await managerDepartmentsSet(p.user_id, f.depts, f.why.trim());
      await onDone(`${p.name} is now ${f.level === 'Manager' ? 'a manager' : f.level === 'Team lead' ? 'a team lead' : 'an executive'}${many ? ` for ${deptWords(f.depts)}` : dept ? ` in ${deptOf(dept).label}` : ' for every department'}.`);
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  const id = p.user_id.slice(0, 8);
  return (
    <form onSubmit={save} className="mx-3 mb-3 p-3 rounded-xl bg-[#0e1612] border border-[#2b3b32] grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
      <div><label className={label} htmlFor={`lv-${id}`}>Role</label>
        <select id={`lv-${id}`} className={input} value={f.level} onChange={(e) => setF({ ...f, level: e.target.value, reportsTo: '', depts: e.target.value === 'Manager' && p.role !== 'manager' && !f.depts.length ? [f.department || 'calling'] : f.depts })}>{['Executive', 'Team lead', 'Manager'].map((x) => <option key={x}>{x}</option>)}</select></div>
      {f.level !== 'Manager' && (
        <div><label className={label} htmlFor={`dp-${id}`}>Department</label>
          <select id={`dp-${id}`} className={input} value={dept} onChange={(e) => setF({ ...f, department: e.target.value, reportsTo: '' })}>
            {DEPARTMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
          </select></div>
      )}
      <div><label className={label} htmlFor={`rt-${id}`}>Reports to</label>
        <select id={`rt-${id}`} className={input} value={f.reportsTo} onChange={(e) => setF({ ...f, reportsTo: e.target.value })}>
          <option value="">Nobody (top of the department)</option>
          {bosses.map((b) => <option key={b.user_id} value={b.user_id}>{b.name} · {levelOf(b)}</option>)}
        </select></div>
      {f.level === 'Manager' && <div className="col-span-full"><span className={label}>Departments they run (tick one or more)</span><ManagerDepts value={f.depts} onChange={(v) => setF({ ...f, depts: v, reportsTo: '' })} /></div>}
      <div className="col-span-full"><label className={label} htmlFor={`why-${id}`}>Reason (goes in the audit log)</label>
        <input id={`why-${id}`} className={input} value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} placeholder="e.g. Leads the Solapur callers from Monday" /></div>
      {err && <div className="col-span-full"><Notice>{err}</Notice></div>}
      <div className="col-span-full flex flex-wrap gap-2">
        <button type="submit" className={btn.primary} disabled={busy || f.why.trim().length < 3}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className={btn.ghost} onClick={onClose}>Close</button>
      </div>
    </form>
  );
}

function Row({ p, people, canChange, onDone, color }) {
  const [open, setOpen] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState('');
  const { path } = useAdmin();
  const level = levelOf(p);
  const boss = people.find((x) => x.user_id === p.reports_to);
  const act = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <li className="border-t border-[#18231d] first:border-t-0">
      <div className="flex items-center gap-2.5 py-2.5 pr-3" style={{ paddingLeft: 12 + (p.depth || 0) * 22 }}>
        <span aria-hidden="true" className="w-8 h-8 shrink-0 rounded-full grid place-items-center text-[11.5px] font-extrabold" style={{ background: p.depth ? '#1b2620' : '#173a2b', color: '#d1fae5', boxShadow: p.depth ? 'none' : `inset 0 0 0 2px ${color}` }}>{p.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>
        <span className="flex-1 min-w-0">
          <b className={`block text-[14px] truncate ${p.active ? '' : 'line-through opacity-60'}`}>{p.name}</b>
          <span className={`block text-[12.5px] truncate ${muted}`}>{SALES_ROLE[p.role] || p.role}{p.role === 'manager' && deptsOf(p).length > 1 ? ` · runs ${deptWords(deptsOf(p))}` : ''}{boss ? ` · reports to ${boss.name.split(' ')[0]}` : ''}{p.joined_on ? ` · joined ${dateLabel(p.joined_on)}` : ''}</span>
          <span className="flex gap-1.5 flex-wrap mt-1.5">
            <Chip tone={LEVEL_TONE[level]}>{level}</Chip>
            {!p.active && <Chip tone="off">Switched off</Chip>}
            {p.must_change_password && p.active && <Chip tone="warn">First sign-in</Chip>}
            {p.must_train && !p.qualified_at && p.role !== 'manager' && <Chip tone="off">In training</Chip>}
          </span>
        </span>
        {canChange && <button type="button" className={btn.small} aria-expanded={!!open} onClick={() => { setOpen(open ? '' : 'menu'); setErr(''); setPw(''); }}>{open ? 'Close' : 'Change'}</button>}
      </div>
      {open === 'menu' && (
        <div className="mx-3 mb-3 flex flex-wrap gap-2">
          <button type="button" className={btn.small} onClick={() => setOpen('move')}>Role, department, manager</button>
          <button type="button" className={btn.small} onClick={() => setOpen('password')}>New password</button>
          <button type="button" className={btn.small} onClick={() => setOpen('active')}>{p.active ? 'Switch off' : 'Switch on'}</button>
          <Link to={path('salary/setup')} className={btn.small}>Salary and bank</Link>
          <Link to={path('people')} className={btn.small}>Delete (People and access)</Link>
        </div>
      )}
      {open === 'move' && <Editor p={p} people={people} onClose={() => setOpen('')} onDone={async (t) => { setOpen(''); await onDone(t); }} />}
      {(open === 'password' || open === 'active') && (
        <div className="mx-3 mb-3 p-3 rounded-xl bg-[#0e1612] border border-[#2b3b32] space-y-2.5">
          <p className="m-0 text-[13px] text-[#c8d6ce]">{open === 'password'
            ? `A new temporary password for ${p.name.split(' ')[0]}, shown once. On their next sign-in they see the welcome screen and set their own.`
            : p.active ? `${p.name.split(' ')[0]} can no longer open the CRM. Their work stays on record.` : `${p.name.split(' ')[0]} can open the CRM again.`}</p>
          {pw ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <code className="px-3 py-2 rounded-lg bg-[#0a0f0c] text-[17px] font-bold tracking-wider">{pw}</code>
              <button type="button" className={btn.small} onClick={() => { navigator.clipboard?.writeText(pw).catch(() => {}); }}>Copy</button>
              <span className={`text-[12.5px] ${muted}`}>Give it to them yourself. It is not shown again.</span>
            </div>
          ) : (
            <>
              <label className={label} htmlFor={`w-${p.user_id}`}>Reason (goes in the audit log)</label>
              <input id={`w-${p.user_id}`} className={input} value={why} onChange={(e) => setWhy(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" className={open === 'password' ? btn.primary : p.active ? btn.danger : btn.primary} disabled={busy || why.trim().length < 3}
                  onClick={() => act(async () => {
                    if (open === 'password') { const r = await crmNewPassword(p.user_id, why.trim()); setPw(r.password || ''); await onDone(null); }
                    else { await crmSetActive(p.user_id, !p.active, why.trim()); setOpen(''); await onDone(`${p.name} is switched ${p.active ? 'off' : 'on'}.`); }
                  })}>{busy ? 'Saving…' : open === 'password' ? 'Make a new password' : p.active ? 'Switch off' : 'Switch on'}</button>
                <button type="button" className={btn.ghost} onClick={() => setOpen('')}>Close</button>
              </div>
            </>
          )}
        </div>
      )}
      {err && <div className="mx-3 mb-3"><Notice>{err}</Notice></div>}
    </li>
  );
}

export default function AdminSalesTeam() {
  const { me, path } = useAdmin();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => { setErr(''); try { setD(await salesTeam()); } catch (x) { setErr(x.message); } }, []);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  const tree = useMemo(() => teamTree(d?.people || []), [d]);
  const done = async (t) => { if (t) setMsg(t); await load(); };

  if (!canDo(me.role, 'people') && !canDo(me.role, 'salary')) return <Notice kind="warn">The sales team is for the Owner, Admin and Finance.</Notice>;
  if (err) return <Notice>{err}</Notice>;
  if (!d) return <Spinner />;
  const canChange = !!d.can_change;
  const people = d.people || [];
  return (
    <div className="space-y-5 max-w-[1300px]">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[260px]">
          <h1 className="m-0 text-[26px] font-extrabold">Sales team</h1>
          <p className={`m-0 mt-1 text-[14px] ${muted}`}>Three departments, who reports to whom, and what each person can open in the CRM. Only Admin adds, moves or switches people off; managers ask.</p>
        </div>
        <Link to={path('requests')} className={btn.ghost}>Requests{d.waiting ? <span className="min-w-5 h-5 px-1.5 rounded-full bg-amber-400 text-amber-950 text-[12px] font-extrabold grid place-items-center">{d.waiting}</span> : null}</Link>
        {canChange && <Link to={path('team/new')} className={btn.primary}><Icon name="people" size={16} />Add person</Link>}
      </header>
      {msg && <Notice kind="ok">{msg}</Notice>}
      {!canChange && <Notice kind="warn">Finance can see the team. Adding, moving and switching people off is for the Owner and Admin.</Notice>}

      {tree.wide.length > 0 && (
        <Panel title="Managers for every department" right={<span className={`text-[12.5px] ${muted}`}>see the whole team in the CRM</span>}>
          <ul className="list-none m-0 p-0">{tree.wide.map((p) => <Row key={p.user_id} p={{ ...p, depth: 0 }} people={people} canChange={canChange && p.user_id !== me.user_id} onDone={done} color="#6ee7b7" />)}</ul>
        </Panel>
      )}

      <section aria-label="Departments" className="grid gap-4 items-start" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))' }}>
        {tree.depts.map((dep) => (
          <section key={dep.key} aria-label={dep.label} className="bg-[#131c17] border border-[#1f2b24] rounded-2xl overflow-hidden" style={{ borderTop: `4px solid ${dep.color}` }}>
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#1f2b24]">
              <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full" style={{ background: dep.color }} />
              <span className="flex-1 min-w-0"><b className="block text-[16px]">{dep.label}</b><span className={`text-[12.5px] ${muted}`}>{dep.sub}</span></span>
              <span className="text-[13px] font-bold text-[#c8d6ce]">{dep.people.filter((x) => x.active).length} active</span>
            </div>
            {!dep.people.length ? <Empty>No one yet.</Empty> : (
              <ul className="list-none m-0 p-0">{dep.people.map((p) => <Row key={p.user_id} p={p} people={people} canChange={canChange && p.user_id !== me.user_id} onDone={done} color={dep.color} />)}</ul>
            )}
          </section>
        ))}
      </section>

      {tree.loose.length > 0 && (
        <Panel title="Not in a department yet">
          <ul className="list-none m-0 p-0">{tree.loose.map((p) => <Row key={p.user_id} p={{ ...p, depth: 0 }} people={people} canChange={canChange} onDone={done} color="#fbbf24" />)}</ul>
        </Panel>
      )}
      <p className={`m-0 text-[12.5px] ${muted}`}>A manager sees and manages only the departments they run in the CRM (one or more, like Calling and Field); a manager for every department sees everyone and sets the team’s shared rules. A team lead sees their people’s day, attendance, leave, score and training in the CRM (My team); managers decide. Every change asks for a reason and goes in the audit log.</p>
    </div>
  );
}
