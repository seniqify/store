// Manager: who works in the CRM. Each person opens their own page
// (CrmTeamPerson: personal, work, documents, training, password).
// Founder, 2026-12-07: people are added, moved, switched off and deleted only
// in Admin. A manager asks Admin for a new person here (sales_request_person);
// Admin adds them from the request (admin.pocketlink.store › Requests).
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import { fetchAllPrivate, teamPayStatus, myRequests, askPerson, cancelRequest } from './crmService.js';
import { profileChecklist, istDate, DEPT_LABEL, managerDepts } from './crmLogic.js';
import { Field, Notice, Icon } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';
const ASK_STATUS = {
  pending: ['Waiting for Admin', 'bg-amber-100 text-amber-900'], approved: ['Added', 'bg-green-100 text-green-800'],
  rejected: ['Not approved', 'bg-red-100 text-red-800'], cancelled: ['Cancelled', 'bg-gray-100 text-gray-700'],
};
const EMPTY = { name: '', phone: '', email: '', level: 'executive', department: '', reportsTo: '', start: '', why: '' };

// One person on the list: who they are, where they stand, how complete their
// profile is. Everything else is on their own page (CrmTeamPerson).
function PersonRow({ s, me, priv, pay }) {
  const { path } = useCrm();
  const self = s.user_id === me.user_id;
  const check = profileChecklist({ staff: s, priv, pay });
  return (
    <Link to={path(`team/${s.user_id}`)} className={`${card} p-4 flex items-center gap-3 no-underline text-gray-900 hover:border-green-300 ${s.active ? '' : 'opacity-70'}`}>
      <span aria-hidden="true" className="w-10 h-10 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-[12px] font-extrabold flex-shrink-0">{initials(s.name)}</span>
      <span className="flex-1 min-w-0"><span className="block font-bold">{s.name}{self ? ' (you)' : ''}</span>
        <span className="block text-[12.5px] text-gray-500 truncate">{s.email || ''}</span></span>
      <span className="hidden md:flex flex-wrap justify-end gap-1.5">
        {s.ref_code && <span className="text-[12px] font-extrabold tracking-widest rounded-md px-2 py-0.5 bg-gray-900 text-white" title="Own sign-up code">{s.ref_code}</span>}
        {s.role !== 'manager' && (s.signed_off_at ? <span className={`${chip} bg-green-100 text-green-800`}>Signed off</span>
          : s.qualified_at ? <span className={`${chip} bg-blue-100 text-blue-800`}>Passed · to sign off</span>
          : s.must_train ? <span className={`${chip} bg-amber-100 text-amber-900`}>In training</span> : null)}
        {s.must_change_password && s.active && <span className="text-[12px] font-bold rounded-full px-2.5 py-0.5 bg-amber-100 text-amber-900" title="Still on the password Admin gave them. They set their own when they open the CRM.">Password not set yet</span>}
        {s.department && <span className={`${chip} bg-gray-50 text-gray-700 border border-gray-200`}>{DEPT_LABEL[s.department]}</span>}
      </span>
      <span className={`${chip} bg-gray-100 text-gray-800`}>{s.team_lead ? 'Team lead' : ROLE_LABEL[s.role]}{s.active ? '' : ' · off'}</span>
      <span title={check.missing.length ? `Missing: ${check.missing.join(', ')}` : 'Profile complete'} className={`${chip} ${check.missing.length ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-green-100 text-green-800'}`}>{check.filled}/{check.total}</span>
      <Icon name="back" size={16} className="rotate-180 text-gray-400" />
    </Link>
  );
}

// Ask Admin for a new person: a department manager asks for their own
// department; a manager for every department picks one.
function AskPerson({ me, onTeam, asks, reload }) {
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // Part 10: a manager of one department asks for it; of several, picks one of theirs; of every department, any.
  const mine = managerDepts(me);
  const dept = mine?.length === 1 ? mine[0] : f.department;
  const bosses = onTeam.filter((m) => m.active && dept
    && ((m.role === 'manager' && (!m.department || (managerDepts(m) || []).includes(dept))) || (m.team_lead && m.department === dept)));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      await askPerson({ ...f, department: dept });
      setMsg({ kind: 'ok', text: `Sent. Admin adds ${f.name.split(' ')[0]} and gives them their login; you see it here when it is done.` });
      setF(EMPTY); await reload();
    } catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };
  const cancel = async (id) => { setMsg(null); try { await cancelRequest(id); await reload(); } catch (x) { setMsg({ kind: 'error', text: x.message }); } };
  return (
    <section className={`${card} p-5 space-y-3`} aria-label="Ask Admin for a new person">
      <div>
        <h2 className="m-0 font-extrabold text-lg">Ask Admin for a new person</h2>
        <p className="m-0 mt-0.5 text-[13px] text-gray-600">Admin checks it, adds them and makes their login. Salary and joining are set there too.</p>
      </div>
      <form onSubmit={send} className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Full name" htmlFor="ap-n"><input id="ap-n" className={input} maxLength={80} required value={f.name} onChange={set('name')} /></Field>
          <Field label="Mobile" htmlFor="ap-m"><input id="ap-m" inputMode="tel" className={input} required value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Email (for their login)" htmlFor="ap-e"><input id="ap-e" type="email" className={input} required value={f.email} onChange={set('email')} /></Field>
          <Field label="As" htmlFor="ap-l">
            <select id="ap-l" className={input} value={f.level} onChange={set('level')}><option value="executive">Executive</option><option value="lead">Team lead</option></select>
          </Field>
          {mine?.length === 1 ? (
            <Field label="Department" htmlFor="ap-d"><input id="ap-d" readOnly className={`${input} bg-gray-50 text-gray-600`} value={DEPT_LABEL[mine[0]]} /></Field>
          ) : (
            <Field label="Department" htmlFor="ap-d">
              <select id="ap-d" className={input} required value={f.department} onChange={(e) => setF({ ...f, department: e.target.value, reportsTo: '' })}>
                <option value="">Pick one</option>{Object.entries(DEPT_LABEL).filter(([k]) => !mine || mine.includes(k)).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </Field>
          )}
          <Field label="Reports to" htmlFor="ap-r">
            <select id="ap-r" className={input} value={f.reportsTo} onChange={set('reportsTo')} disabled={!dept}>
              <option value="">{dept ? 'Let Admin decide' : 'Pick the department first'}</option>
              {bosses.map((b) => <option key={b.user_id} value={b.user_id}>{b.name}{b.user_id === me.user_id ? ' (you)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Can start on (optional)" htmlFor="ap-s"><input id="ap-s" type="date" min={istDate()} className={input} value={f.start} onChange={set('start')} /></Field>
          <div className="sm:col-span-2"><Field label="Why you need them" htmlFor="ap-w"><input id="ap-w" className={input} maxLength={300} required value={f.why} onChange={set('why')} placeholder="e.g. 300 new leads a week from Pune ads, one caller cannot reach them" /></Field></div>
        </div>
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        <button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Sending…' : 'Send to Admin'}</button>
      </form>
      {asks.length > 0 && (
        <div className="border-t border-gray-100 pt-3">
          <h3 className="m-0 text-[13px] font-extrabold text-gray-700">What you asked for</h3>
          <ul className="m-0 mt-1 p-0 list-none divide-y divide-gray-100">
            {asks.map((r) => {
              const [word, cls] = ASK_STATUS[r.status] || ASK_STATUS.pending;
              return (
                <li key={r.id} className="py-2.5 flex flex-wrap items-center gap-2 text-[13.5px]">
                  <span className="flex-1 min-w-[200px]"><b>{r.details?.name}</b> · {r.details?.level === 'lead' ? 'team lead' : 'executive'}, {DEPT_LABEL[r.details?.department] || ''}
                    {r.decide_note && <span className="block text-[12.5px] text-gray-600">Admin: “{r.decide_note}”</span>}</span>
                  <span className={`${chip} ${cls}`}>{word}</span>
                  {r.status === 'pending' && <button type="button" className={btn.small} onClick={() => cancel(r.id)}>Cancel</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function CrmTeam() {
  const { me, staff, path } = useCrm();
  const [params] = useSearchParams();
  const gone = params.get('gone') || '';
  const [extra, setExtra] = useState({ priv: [], pay: [] });
  const [asks, setAsks] = useState([]);
  useEffect(() => {
    let alive = true;
    Promise.all([fetchAllPrivate(), teamPayStatus()]).then(([priv, pay]) => { if (alive) setExtra({ priv, pay }); });
    return () => { alive = false; };
  }, [staff]);
  const loadAsks = useCallback(async () => setAsks((await myRequests()).filter((r) => r.kind === 'person' && r.staff_id === me.user_id).slice(0, 20)), [me.user_id]);
  useEffect(() => { Promise.resolve().then(loadAsks); }, [loadAsks]);
  // Deleted people leave the Team list; their names stay on their past work.
  const onTeam = staff.filter((s) => !s.deleted_at);

  return (
    <div className="px-4 lg:px-7 py-5 max-w-5xl space-y-4">
      <h1 className="text-2xl font-extrabold">Team &amp; targets</h1>
      <p className="text-sm text-gray-600">Callers and field executives see only their own leads. The Ads &amp; leads executive sees leads from ads and the website, checks them and adds new ones, but owns none and sees nobody else’s score or incentive. Nobody in the CRM can see shops, orders or the Console.</p>
      {gone && <Notice kind="ok">{gone}</Notice>}
      <div className="space-y-2.5">{onTeam.map((s) => (
        <PersonRow key={s.user_id} s={s} me={me} priv={extra.priv.find((x) => x.user_id === s.user_id)} pay={extra.pay.find((x) => x.user_id === s.user_id)} />
      ))}</div>
      <p className="text-[12.5px] text-gray-500">Open a person to change their details, shift, targets, documents and training sign-off. Adding, moving, switching off and deleting people, salary, advances, expenses and incentives are done by Admin. The number on the right is how much of their profile is filled in.</p>
      <p className="text-[13px] text-gray-600">Team targets, score weights, shifts and holidays are in <Link to={path('settings')} className="font-bold">Settings</Link>.</p>
      <AskPerson me={me} onTeam={onTeam} asks={asks} reload={loadAsks} />
    </div>
  );
}
