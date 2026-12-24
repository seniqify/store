// Add a person to the sales CRM: only from Admin (founder, 2026-12-07). The
// login is made by the sales-staff edge function with a temporary password,
// shown here once; on first sign-in they see the welcome screen and set their
// own. Opened from a manager's request (?request=id) the form comes filled in
// and the request is marked approved. The Owner can set the salary here too.
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAdmin } from './adminContext.js';
import { salesTeam, crmAddPerson, requestsList, payrollPersonSave, managerDepartmentsSet } from './adminService.js';
import { canDo, DEPARTMENTS, deptOf, levelOf, bossesFor } from './adminLogic.js';
import ManagerDepts from './ManagerDepts.jsx';
import { istDate, shiftOk } from '../crm/crmLogic.js';
import { Icon, Panel, Spinner, Notice } from './ui.jsx';
import { btn, input, label, muted } from './adminStyles.js';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const LEVELS = [['Executive', 'Does the daily work'], ['Team lead', 'Sees their people in My team'], ['Manager', 'Runs a department']];

function Pick({ value, options, onChange, name }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {options.map(([k, t, sub, color]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={`flex-1 min-w-[130px] text-left rounded-xl border px-3 py-2.5 cursor-pointer ${value === k ? 'border-emerald-500 bg-[#173a2b]' : 'border-[#2b3b32] bg-[#0e1612] hover:bg-[#16211b]'}`}>
          <span className="flex items-center gap-2 text-[14px] font-bold text-[#e7efe9]">{color && <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: color }} />}{t}</span>
          {sub && <span className={`block text-[12px] mt-0.5 ${muted}`}>{sub}</span>}
        </button>
      ))}
    </div>
  );
}

export default function AdminAddPerson() {
  const { me, path } = useAdmin();
  const [params] = useSearchParams();
  const requestId = params.get('request') || '';
  const owner = canDo(me.role, 'salary_approve');
  const [team, setTeam] = useState(null);
  const [asked, setAsked] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState({
    name: '', email: '', phone: '', level: 'Executive', department: 'calling', depts: [], reportsTo: '', area: '',
    shiftStart: '', shiftEnd: '', weeklyOff: '0', mustTrain: true, base: '', joined: istDate(), why: '',
  });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([salesTeam(), requestId ? requestsList(false) : Promise.resolve([])]).then(([t, reqs]) => {
      if (!alive) return;
      setTeam(t);
      const r = reqs.find((x) => x.id === requestId && x.kind === 'person');
      if (r) {
        const d = r.details || {};
        setAsked(r);
        setF((v) => ({
          ...v, name: d.name || '', email: d.email || '', phone: d.phone || '', level: d.level === 'lead' ? 'Team lead' : 'Executive',
          department: d.department || 'calling', reportsTo: d.reports_to || '', joined: d.start_on || v.joined,
          why: `Asked by ${r.name}${d.why ? `: ${d.why}` : ''}`.slice(0, 200),
        }));
      } else if (requestId) setErr('That request is not waiting any more. You can still add the person here.');
    }).catch((x) => alive && setErr(x.message));
    return () => { alive = false; };
  }, [requestId]);

  const people = useMemo(() => team?.people || [], [team]);
  const manager = f.level === 'Manager';
  // A manager runs the ticked departments (none: every department); the first is their department.
  const dept = manager ? (f.depts[0] || null) : (f.department || 'calling');
  const role = manager ? 'manager' : deptOf(dept)?.role || 'caller';
  const bosses = bossesFor(people, dept);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  if (!canDo(me.role, 'people')) return <Notice kind="warn">Adding people is for the Owner and Admin.</Notice>;
  if (!team && !err) return <Spinner />;

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    // Blank = the usual 10:00 to 18:30 (the database's default).
    if (!shiftOk(f.shiftStart || '10:00', f.shiftEnd || '18:30')) { setErr('The shift must end after it starts (use 19:00 for 7 pm).'); setBusy(false); return; }
    if (owner && (f.base || '').trim() && !f.joined) { setErr('Pick the joining day for the salary.'); setBusy(false); return; }
    try {
      const r = await crmAddPerson({
        name: f.name.trim(), email: f.email.trim(), phone: f.phone, role, department: dept, teamLead: f.level === 'Team lead',
        reportsTo: f.reportsTo || null, area: f.area, shiftStart: f.shiftStart, shiftEnd: f.shiftEnd, weeklyOff: Number(f.weeklyOff),
        mustTrain: !manager && f.mustTrain, requestId: asked?.id || null,
      }, f.why.trim());
      let pay = '';
      let runs = '';
      if (manager && f.depts.length > 1) {
        try { await managerDepartmentsSet(r.user_id, f.depts, f.why.trim() || 'Added as a manager'); } catch (x) { runs = x.message; }
      }
      if (owner && Number(f.base) > 0) {
        try {
          await payrollPersonSave(r.user_id, { base: Number(f.base), joined: f.joined, employeeNo: '', payTo: null, profTax: 'none', active: true }, f.why.trim());
          pay = 'saved';
        } catch (x) { pay = x.message; }
      }
      setDone({ ...r, name: f.name.trim(), email: f.email.trim().toLowerCase(), pay, runs });
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };

  if (done) {
    const first = done.name.split(' ')[0];
    return (
      <div className="space-y-5 max-w-[760px]">
        <Link to={path('team')} className={`inline-flex items-center gap-1.5 text-[13.5px] font-semibold no-underline ${muted} hover:text-white`}><Icon name="back" size={16} />Sales team</Link>
        <h1 className="m-0 text-[26px] font-extrabold">{done.name} is added</h1>
        {done.restored && <Notice kind="ok">They were deleted earlier; their past work is back on record.</Notice>}
        <Panel title={done.password ? 'Send them these, once' : 'How they sign in'}>
          <div className="p-4 space-y-3 text-[14px]">
            <p className="m-0">Website: <b>crm.pocketlink.store</b></p>
            <p className="m-0">Email: <b>{done.email}</b></p>
            {done.password ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span>Temporary password:</span>
                  <code className="px-3 py-2 rounded-lg bg-[#0a0f0c] text-[18px] font-bold tracking-wider">{done.password}</code>
                  <button type="button" className={btn.small} onClick={() => { navigator.clipboard?.writeText(done.password).catch(() => {}); }}>Copy</button>
                </div>
                <p className={`m-0 text-[13px] ${muted}`}>It is not shown again. On first sign-in {first} sees the welcome screen and sets their own password. Lost it? Sales team › {first} › Change › New password.</p>
              </>
            ) : <p className={`m-0 text-[13px] ${muted}`}>This email already had a login, so {first} signs in with their existing password.</p>}
          </div>
        </Panel>
        {done.pay === 'saved' && <Notice kind="ok">Salary and joining day saved.</Notice>}
        {done.pay && done.pay !== 'saved' && <Notice kind="warn">The person is added, but the salary was not saved: {done.pay}. Set it in Salary › Salary setup.</Notice>}
        {!owner && <Notice kind="warn">The Owner sets {first}’s salary and joining day in Salary › Salary setup.</Notice>}
        {done.warning && <Notice kind="warn">{done.warning}</Notice>}
        {done.runs && <Notice kind="warn">They are added as a manager of {deptOf(f.depts[0])?.label}, but the other departments were not saved: {done.runs}. Set them in Sales team › Change.</Notice>}
        <div className="flex flex-wrap gap-2">
          <Link to={path('team')} className={btn.primary}>Back to the team</Link>
          <button type="button" className={btn.ghost} onClick={() => { setDone(null); setAsked(null); setF((v) => ({ ...v, name: '', email: '', phone: '', area: '', base: '', why: '' })); }}>Add another person</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5 max-w-[900px]">
      <Link to={path('team')} className={`inline-flex items-center gap-1.5 text-[13.5px] font-semibold no-underline ${muted} hover:text-white`}><Icon name="back" size={16} />Sales team</Link>
      <div>
        <h1 className="m-0 text-[26px] font-extrabold">Add a person</h1>
        <p className={`m-0 mt-1 text-[14px] ${muted}`}>They get a CRM login with a temporary password, shown once on the next screen.</p>
      </div>
      {asked && <Notice kind="ok">Filled in from {asked.name}’s request. Adding the person approves it.</Notice>}
      {err && <Notice>{err}</Notice>}

      <Panel title="Who">
        <div className="p-4 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
          <div><label className={label} htmlFor="np-n">Name</label><input id="np-n" className={input} required maxLength={80} value={f.name} onChange={set('name')} /></div>
          <div><label className={label} htmlFor="np-e">Email (they sign in with it)</label><input id="np-e" type="email" className={input} required value={f.email} onChange={set('email')} /></div>
          <div><label className={label} htmlFor="np-m">Mobile</label><input id="np-m" inputMode="tel" className={input} value={f.phone} onChange={set('phone')} /></div>
          <div><label className={label} htmlFor="np-a">Area or list (optional)</label><input id="np-a" className={input} maxLength={120} value={f.area} onChange={set('area')} placeholder="e.g. Solapur city" /></div>
        </div>
      </Panel>

      <Panel title="Where they work">
        <div className="p-4 space-y-4">
          <div><span className={label}>Role</span>
            <Pick name="Role" value={f.level} onChange={(v) => setF({ ...f, level: v, reportsTo: '', department: f.department || 'calling', depts: v === 'Manager' && !f.depts.length ? [f.department || 'calling'] : f.depts })} options={LEVELS.map(([t, sub]) => [t, t, sub])} /></div>
          {manager ? (
            <div><span className={label}>Departments they run (tick one or more)</span><ManagerDepts value={f.depts} onChange={(v) => setF({ ...f, depts: v, reportsTo: '' })} /></div>
          ) : (
            <div><span className={label}>Department</span>
              <Pick name="Department" value={dept} onChange={(v) => setF({ ...f, department: v, reportsTo: '' })}
                options={DEPARTMENTS.map((d) => [d.key, d.label, d.sub, d.color])} /></div>
          )}
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div><label className={label} htmlFor="np-r">Reports to</label>
              <select id="np-r" className={input} value={f.reportsTo} onChange={set('reportsTo')}>
                <option value="">Nobody (top of the department)</option>
                {bosses.map((b) => <option key={b.user_id} value={b.user_id}>{b.name} · {levelOf(b)}</option>)}
              </select></div>
            <div><label className={label} htmlFor="np-o">Weekly off</label>
              <select id="np-o" className={input} value={f.weeklyOff} onChange={set('weeklyOff')}>{WEEK.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></div>
            <div><label className={label} htmlFor="np-s">Shift starts (blank = usual)</label><input id="np-s" type="time" className={input} value={f.shiftStart} onChange={set('shiftStart')} /></div>
            <div><label className={label} htmlFor="np-x">Shift ends (blank = usual)</label><input id="np-x" type="time" className={input} value={f.shiftEnd} onChange={set('shiftEnd')} /></div>
          </div>
          {!manager && (
            <label className="flex items-center gap-2.5 text-[14px] cursor-pointer">
              <input type="checkbox" className="w-4 h-4 accent-emerald-500" checked={f.mustTrain} onChange={(e) => setF({ ...f, mustTrain: e.target.checked })} />
              Training first: they get leads after passing the training and the manager’s sign-off
            </label>
          )}
        </div>
      </Panel>

      <Panel title="Salary" right={<span className={`text-[12.5px] ${muted}`}>{owner ? 'optional, Owner only' : 'Owner only'}</span>}>
        {owner ? (
          <div className="p-4 grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div><label className={label} htmlFor="np-b">Salary a month (₹)</label><input id="np-b" inputMode="numeric" className={input} value={f.base} onChange={(e) => setF({ ...f, base: e.target.value.replace(/\D/g, '') })} placeholder="Leave blank to set later" /></div>
            <div><label className={label} htmlFor="np-j">Joining day</label><input id="np-j" type="date" className={input} value={f.joined} onChange={set('joined')} /></div>
            <p className={`m-0 col-span-full text-[12.5px] ${muted}`}>No salary is counted before the joining day. Bank, UPI and tax are in Salary › Salary setup.</p>
          </div>
        ) : <p className={`m-0 p-4 text-[13.5px] ${muted}`}>The Owner sets the salary and joining day in Salary › Salary setup after you add them.</p>}
      </Panel>

      <div><label className={label} htmlFor="np-w">Reason (goes in the audit log)</label>
        <input id="np-w" className={input} required minLength={3} maxLength={200} value={f.why} onChange={set('why')} placeholder="e.g. Second caller for Pune shops" /></div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btn.primary} disabled={busy || f.why.trim().length < 3}>{busy ? 'Adding…' : `Add ${f.name.trim().split(' ')[0] || 'person'}`}</button>
        <Link to={path('team')} className={btn.ghost}>Cancel</Link>
      </div>
    </form>
  );
}
