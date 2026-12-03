// Manager: who works in the CRM. Each person opens their own page
// (CrmTeamPerson: personal, work, pay & bank, documents, training, password,
// delete). Adding a person creates their login (sales-staff edge function).
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import { addStaff, fetchAllPrivate, teamPayStatus } from './crmService.js';
import { profileChecklist } from './crmLogic.js';
import { Field, Notice, Icon } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';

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
        {s.must_change_password && s.active && <span className="text-[12px] font-bold rounded-full px-2.5 py-0.5 bg-amber-100 text-amber-900" title="Still on the password you gave them. They set their own when they open the CRM.">Password not set yet</span>}
      </span>
      <span className={`${chip} bg-gray-100 text-gray-800`}>{ROLE_LABEL[s.role]}{s.active ? '' : ' · off'}</span>
      <span title={check.missing.length ? `Missing: ${check.missing.join(', ')}` : 'Profile complete'} className={`${chip} ${check.missing.length ? 'bg-amber-50 text-amber-900 border border-amber-200' : 'bg-green-100 text-green-800'}`}>{check.filled}/{check.total}</span>
      <Icon name="back" size={16} className="rotate-180 text-gray-400" />
    </Link>
  );
}

export default function CrmTeam() {
  const { me, staff, refreshStaff, path } = useCrm();
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'caller', phone: '', area: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [params] = useSearchParams();
  const gone = params.get('gone') || '';
  const [extra, setExtra] = useState({ priv: [], pay: [] });
  useEffect(() => {
    let alive = true;
    Promise.all([fetchAllPrivate(), teamPayStatus()]).then(([priv, pay]) => { if (alive) setExtra({ priv, pay }); });
    return () => { alive = false; };
  }, [staff]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // Deleted people leave the Team list; their names stay on their past work.
  const onTeam = staff.filter((s) => !s.deleted_at);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await addStaff(f);
      const back = r.restored ? ' (back after being deleted; their past work is still on record)' : '';
      setMsg({ kind: 'ok', text: r.existing ? `${f.name} added${back}. They sign in with their existing password.` : `${f.name} added${back}. Send them crm.pocketlink.store, their email and this password. They set their own password the first time they sign in.` });
      setF({ name: '', email: '', password: '', role: 'caller', phone: '', area: '' });
      await refreshStaff();
    } catch (err) { setMsg({ kind: 'error', text: err.message }); } finally { setBusy(false); }
  };

  return (
    <div className="px-4 lg:px-7 py-5 max-w-5xl space-y-4">
      <h1 className="text-2xl font-extrabold">Team &amp; targets</h1>
      <p className="text-sm text-gray-600">Callers and field executives see only their own leads. The Ads &amp; leads executive sees leads from ads and the website, checks them and adds new ones, but owns none and sees nobody else’s score or incentive. Managers see everything. Nobody in the CRM can see shops, orders or the Console.</p>
      {gone && <Notice kind="ok">{gone}</Notice>}
      <div className="space-y-2.5">{onTeam.map((s) => (
        <PersonRow key={s.user_id} s={s} me={me} priv={extra.priv.find((x) => x.user_id === s.user_id)} pay={extra.pay.find((x) => x.user_id === s.user_id)} />
      ))}</div>
      <p className="text-[12.5px] text-gray-500">Open a person to change their details, pay and bank (Owner), documents, training sign-off and password. The number on the right is how much of their profile is filled in.</p>
      <p className="text-[13px] text-gray-600">The incentive rule, team targets, score weights, shifts and holidays are in <Link to={path('settings')} className="font-bold">Settings</Link>.</p>
      <form onSubmit={add} className={`${card} p-5 space-y-3`}>
        <h2 className="font-extrabold text-lg">Add a person</h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Name" htmlFor="tn"><input id="tn" className={input} value={f.name} onChange={set('name')} required /></Field>
          <Field label="Role" htmlFor="tr">
            <select id="tr" className={input} value={f.role} onChange={set('role')}>
              <option value="caller">Calling executive</option><option value="field">Field executive</option><option value="ads">Ads &amp; leads executive</option><option value="manager">Manager</option>
            </select>
          </Field>
          <Field label="Email (they sign in with it)" htmlFor="te"><input id="te" type="email" className={input} value={f.email} onChange={set('email')} required /></Field>
          <Field label="Starting password" htmlFor="tp" hint="At least 8 characters. They set their own the first time they sign in."><input id="tp" className={input} value={f.password} onChange={set('password')} required minLength={8} /></Field>
          <Field label="Mobile" htmlFor="tm"><input id="tm" inputMode="tel" className={input} value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Area or list" htmlFor="ta"><input id="ta" className={input} value={f.area} onChange={set('area')} /></Field>
        </div>
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        <button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Adding…' : 'Add person'}</button>
      </form>
    </div>
  );
}
