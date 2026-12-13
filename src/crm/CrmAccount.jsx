// My account (founder, 2026-12-03: "the profile section looks very empty";
// mockup EfqGGjjiYHgsKVRR3Smg2k): who I am and my work, what I can fill in
// myself (date of birth, address, emergency contact), my pay and bank as the
// Owner set them (read-only, account as its last 4 digits), this month so far,
// training, documents, my sign-up link, my password, sign out.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import { crmSetPassword, crmSignOut, markPasswordChanged, fetchPrivate, saveMyProfile, docUrl, trainingDone, quizAttempts } from './crmService.js';
import { courseProgress } from './crmTraining.js';
import { prettyPhone, phone10, profileChecklist } from './crmLogic.js';
import { useMyPay, usePayEstimate } from './useMyPay.js';
import { rupees, dateLabel, dayLabel, monthLabel, monthOf, PROF_TAX, payoutOf } from '../utils/payroll.js';
import { Field, Notice, Icon } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';
import MyLinkCard from './CrmMyLink.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Row({ k, children, warn }) {
  return (
    <div className="flex justify-between gap-3 py-2 border-t border-gray-100 text-[14px]">
      <span className="text-gray-600">{k}</span>
      <b className={`text-right ${warn ? 'text-amber-700' : ''}`}>{children}</b>
    </div>
  );
}

function AboutMe({ me, priv, onSaved }) {
  const p = priv || {};
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ dob: p.dob || '', address: p.address || '', emergencyName: p.emergency_name || '', emergencyPhone: p.emergency_phone || '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault(); setMsg(null);
    if (f.emergencyPhone.trim() && !phone10(f.emergencyPhone)) { setMsg({ kind: 'error', text: "Your emergency contact's mobile needs 10 digits." }); return; }
    setBusy(true);
    try {
      await saveMyProfile({ ...f, emergencyPhone: f.emergencyPhone.trim() ? phone10(f.emergencyPhone) : '' });
      await onSaved(); setEdit(false); setMsg({ kind: 'ok', text: 'Saved.' });
    } catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };
  return (
    <section className={`${card} p-4`} aria-label="About me">
      <div className="flex justify-between items-center mb-1">
        <h2 className="m-0 text-[16px] font-extrabold">About me</h2>
        {!edit && <button type="button" className={btn.small} onClick={() => { setEdit(true); setMsg(null); }}>Edit</button>}
      </div>
      {!edit ? (
        <>
          <Row k="Mobile">{me.phone ? prettyPhone(me.phone) : '—'}</Row>
          <Row k="Email">{me.email || '—'}</Row>
          <Row k="Date of birth" warn={!p.dob}>{p.dob ? dateLabel(p.dob) : 'Add'}</Row>
          <Row k="Address" warn={!p.address}>{p.address || 'Add'}</Row>
          <Row k="Emergency contact" warn={!p.emergency_name || !p.emergency_phone}>{p.emergency_name ? `${p.emergency_name}${p.emergency_phone ? ` · ${prettyPhone(p.emergency_phone)}` : ' · add mobile'}` : 'Add'}</Row>
          <p className="m-0 mt-2 text-[12px] text-gray-500">You can change these yourself. Your name and mobile: ask your manager.</p>
        </>
      ) : (
        <form onSubmit={save} className="space-y-3 mt-2">
          <Field label="Date of birth" htmlFor="me-dob"><input id="me-dob" type="date" min="1940-01-01" max="2015-12-31" className={input} value={f.dob} onChange={(e) => setF({ ...f, dob: e.target.value })} /></Field>
          <Field label="Home address" htmlFor="me-addr"><input id="me-addr" maxLength={300} className={input} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="House, street, area, city, PIN" /></Field>
          <Field label="Emergency contact" htmlFor="me-en"><input id="me-en" maxLength={80} className={input} value={f.emergencyName} onChange={(e) => setF({ ...f, emergencyName: e.target.value })} placeholder="Name (relation)" /></Field>
          <Field label="Their mobile" htmlFor="me-ep"><input id="me-ep" inputMode="tel" className={input} value={f.emergencyPhone} onChange={(e) => setF({ ...f, emergencyPhone: e.target.value })} /></Field>
          <div className="flex gap-2"><button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className={btn.ghost} onClick={() => setEdit(false)}>Cancel</button></div>
        </form>
      )}
      {msg && <div className="mt-2"><Notice kind={msg.kind}>{msg.text}</Notice></div>}
    </section>
  );
}

function Password() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState({ a: '', b: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const save = async (e) => {
    e.preventDefault();
    setMsg(null);
    if (pw.a.length < 8) { setMsg({ kind: 'error', text: 'Use at least 8 characters.' }); return; }
    if (pw.a !== pw.b) { setMsg({ kind: 'error', text: 'The two passwords are not the same.' }); return; }
    setBusy(true);
    try {
      await crmSetPassword(pw.a);
      markPasswordChanged().catch(() => {});
      setPw({ a: '', b: '' });
      setMsg({ kind: 'ok', text: 'Password changed. Use the new one next time you sign in.' });
    } catch (err) {
      setMsg({ kind: 'error', text: /different from the old/i.test(err.message) ? 'The new password must be different from the old one.' : err.message });
    } finally { setBusy(false); }
  };
  if (!open) return <button type="button" className={btn.ghost} onClick={() => setOpen(true)}>Change my password</button>;
  return (
    <form onSubmit={save} className={`${card} p-5 space-y-3 w-full`}>
      <h2 className="font-extrabold text-lg m-0">Change my password</h2>
      <Field label="New password" htmlFor="np1" hint="At least 8 characters.">
        <input id="np1" type={show ? 'text' : 'password'} autoComplete="new-password" className={input} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
      </Field>
      <Field label="New password again" htmlFor="np2">
        <input id="np2" type={show ? 'text' : 'password'} autoComplete="new-password" className={input} value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
      </Field>
      <label className="flex items-center gap-2 text-[13px] font-semibold text-gray-700">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="w-4 h-4 accent-green-700" />Show the password
      </label>
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="flex gap-2">
        <button type="submit" className={btn.primary} disabled={busy || !pw.a || !pw.b}>{busy ? 'Saving…' : 'Save new password'}</button>
        <button type="button" className={btn.ghost} onClick={() => setOpen(false)}>Close</button>
      </div>
    </form>
  );
}

export default function CrmAccount() {
  const { me, staff, settings, path } = useCrm();
  const [priv, setPriv] = useState(undefined);
  const [photo, setPhoto] = useState('');
  const { d } = useMyPay(me);
  const est = usePayEstimate(d, me, settings);
  useEffect(() => {
    let alive = true;
    fetchPrivate(me.user_id).then(async (p) => {
      const url = await docUrl(p?.photo_path);
      if (alive) { setPriv(p); setPhoto(url); }
    }, () => { if (alive) setPriv(null); });
    return () => { alive = false; };
  }, [me.user_id]);
  const reloadPriv = async () => setPriv(await fetchPrivate(me.user_id));
  const [prog, setProg] = useState(null);
  useEffect(() => {
    if (!['caller', 'field', 'ads'].includes(me.role)) return undefined;
    let alive = true;
    Promise.all([trainingDone(), quizAttempts(me.user_id)]).then(([reads, attempts]) => {
      if (alive) setProg(courseProgress({ role: me.role, reads: reads.filter((r) => r.staff_id === me.user_id).map((r) => r.module), attempts }));
    });
    return () => { alive = false; };
  }, [me.role, me.user_id]);
  const nextMod = prog?.modules.find((m) => !m.passed);

  const person = d?.pay?.person || null;
  const out = payoutOf(person);
  const manager = staff.find((s) => s.user_id === me.reports_to)?.name;
  const check = profileChecklist({ staff: me, priv, pay: { joined_on: person?.joined_on, has_salary: !!person, has_bank: out.has } });
  const others = check.missing.filter((m) => !check.missingMine.includes(m));
  const p = priv || {};
  const joinedThisMonth = person?.joined_on && d && monthOf(person.joined_on) === d.month;
  const c = est?.days;

  return (
    <div className="px-4 lg:px-7 py-5 max-w-5xl space-y-4">
      <h1 className="text-2xl font-extrabold m-0">My account</h1>

      <section className={`${card} p-5 flex flex-wrap items-center gap-4`}>
        {photo
          ? <img src={photo} alt="" className="w-16 h-16 rounded-full object-cover" />
          : <span aria-hidden="true" className="w-16 h-16 rounded-full bg-amber-100 text-amber-800 grid place-items-center font-extrabold text-xl">{initials(me.name)}</span>}
        <div className="flex-1 min-w-[220px]">
          <div className="text-xl font-extrabold">{me.name}</div>
          <div className="text-[13.5px] text-gray-600">{[ROLE_LABEL[me.role], person?.employee_no, person?.joined_on && `with PocketLink since ${dayLabel(person.joined_on)}`].filter(Boolean).join(' · ')}</div>
          {(manager || me.area) && <div className="text-[13.5px] text-gray-600">{[manager && `Your manager: ${manager}`, me.area].filter(Boolean).join(' · ')}</div>}
        </div>
        {priv !== undefined && check.missing.length > 0 && (
          <div className="w-full sm:w-[320px] rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3">
            <div className="flex justify-between text-[13px] font-bold text-amber-900"><span>Your profile</span><span>{check.filled} of {check.total}</span></div>
            <div role="img" aria-label={`${check.filled} of ${check.total} filled`} className="h-1.5 rounded-full bg-amber-200 overflow-hidden my-1.5"><div className="h-full bg-amber-700" style={{ width: `${Math.round((check.filled / check.total) * 100)}%` }} /></div>
            {check.missingMine.length > 0 && <div className="text-[12.5px] text-amber-900">Add: {check.missingMine.join(', ').toLowerCase()} (in About me).</div>}
            {others.length > 0 && <div className="text-[12.5px] text-amber-900">Your manager adds: {others.join(', ').toLowerCase()}.</div>}
          </div>
        )}
      </section>

      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
        <section className={`${card} p-4`} aria-label="My work">
          <h2 className="m-0 mb-1 text-[16px] font-extrabold">My work</h2>
          <Row k="Role">{ROLE_LABEL[me.role]}</Row>
          {person?.employee_no && <Row k="Employee no.">{person.employee_no}</Row>}
          {person?.joined_on && <Row k="Joined">{dayLabel(person.joined_on)}</Row>}
          <Row k="Reports to">{manager || '—'}</Row>
          <Row k="Shift">{String(me.shift_start).slice(0, 5)} – {String(me.shift_end).slice(0, 5)}</Row>
          <Row k="Weekly off">{DAYS[me.weekly_off]}</Row>
          {me.area && <Row k="Area or list">{me.area}</Row>}
        </section>

        {priv !== undefined && <AboutMe me={me} priv={priv} onSaved={reloadPriv} />}

        <section className={`${card} p-4`} aria-label="Pay and bank">
          <h2 className="m-0 mb-1 text-[16px] font-extrabold">Pay &amp; bank</h2>
          {!d ? <p className="m-0 text-sm text-gray-500">Loading…</p> : !person ? (
            <p className="m-0 text-sm text-gray-600">Your salary is not set up here yet. Ask your manager.</p>
          ) : (
            <>
              <Row k="Monthly salary">{rupees(person.base_monthly)}</Row>
              <Row k="Paid to" warn={!out.has}>{out.has ? out.masked : 'Not added yet'}</Row>
              {person.bank?.ifsc && <Row k="IFSC">{person.bank.ifsc}</Row>}
              {person.bank?.upi && person.bank?.account && <Row k="UPI">{person.bank.upi}</Row>}
              <Row k="Professional tax">{(PROF_TAX.find(([k]) => k === person.prof_tax) || PROF_TAX[0])[1]}</Row>
              <Link to={path('pay')} className="mt-2 flex items-center justify-between rounded-xl bg-[#0f1f18] text-white px-3.5 py-2.5 no-underline">
                <span><span className="block text-[12.5px] font-bold text-green-200">{`${monthLabel(d.month).split(' ')[0]} so far`}</span><b className="text-[18px]">{est ? rupees(est.lines.filter((l) => l.amount > 0).reduce((a, l) => a + l.amount, 0)) : '—'}</b></span>
                <span className="text-green-200 font-bold text-[13.5px]">My pay ›</span>
              </Link>
              <p className="m-0 mt-2 text-[12px] text-gray-500">Something wrong here? Tell the Owner; only they change pay and bank.</p>
            </>
          )}
        </section>

        <section className={`${card} p-4`} aria-label="This month">
          <div className="flex justify-between items-center mb-2"><h2 className="m-0 text-[16px] font-extrabold">This month</h2><Link to={path('attendance')} className="text-[13.5px] font-bold">Attendance ›</Link></div>
          {c ? (
            <>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-xl bg-green-50 py-2"><b className="block text-xl text-green-800">{(c.present || 0) + (c.late || 0) + (c.precrm || 0)}</b><span className="text-[12px] text-gray-600">present</span></div>
                <div className="rounded-xl bg-amber-50 py-2"><b className="block text-xl text-amber-800">{c.late || 0}</b><span className="text-[12px] text-gray-600">late</span></div>
                <div className="rounded-xl bg-blue-50 py-2"><b className="block text-xl text-blue-800">{(c.off || 0) + (c.holiday || 0)}</b><span className="text-[12px] text-gray-600">off</span></div>
                <div className="rounded-xl bg-gray-100 py-2"><b className="block text-xl text-gray-700">{(c.leave_paid || 0) + (c.leave_unpaid || 0)}</b><span className="text-[12px] text-gray-600">leave</span></div>
              </div>
              {joinedThisMonth && <p className="m-0 mt-2 text-[12.5px] text-gray-600">Counted from {dayLabel(person.joined_on)}, your joining day.</p>}
            </>
          ) : <p className="m-0 text-sm text-gray-600">See your days in Attendance.</p>}
        </section>

        {me.role !== 'manager' && (
          <section className={`${card} p-4`} aria-label="Training">
            <div className="flex justify-between items-center mb-1"><h2 className="m-0 text-[16px] font-extrabold">Training</h2><Link to={path('training')} className="text-[13.5px] font-bold">Training ›</Link></div>
            {prog && (
              <div className="flex gap-1.5 my-2" role="img" aria-label={`${prog.passedCount} of 5 tests passed`}>
                {prog.modules.map((m) => <span key={m.key} className={`flex-1 h-2 rounded-full ${m.passed ? 'bg-green-600' : m.state === 'locked' ? 'bg-gray-200' : 'bg-amber-400'}`} />)}
              </div>
            )}
            <p className="m-0 text-[14px]">{me.signed_off_at ? 'Done and signed off by your manager.' : me.qualified_at ? 'Final exam passed. Your manager signs you off next.'
              : prog ? <><b>{prog.passedCount} of 5 tests passed.</b> {nextMod ? `Next: ${nextMod.title}.` : 'The final exam is open.'}</> : me.must_train ? 'In training: finish the modules and pass the tests.' : 'Read the modules any time.'}</p>
          </section>
        )}

        {priv !== undefined && (
          <section className={`${card} p-4`} aria-label="Documents">
            <h2 className="m-0 mb-1 text-[16px] font-extrabold">Documents</h2>
            <Row k="Aadhaar" warn={!p.aadhaar_last4 && !p.aadhaar_path}>{p.aadhaar_last4 ? `Added · XXXX ${p.aadhaar_last4}` : p.aadhaar_path ? 'Added' : 'Give it to your manager'}</Row>
            <Row k="PAN" warn={!p.pan}>{p.pan ? 'Added' : 'Give it to your manager'}</Row>
            <Row k="Photo" warn={!p.photo_path}>{p.photo_path ? 'Added' : 'Your manager adds it'}</Row>
          </section>
        )}
      </div>

      <MyLinkCard />

      <div className="flex flex-wrap gap-2">
        <Password />
        <button type="button" className={`${btn.ghost} text-red-700`} onClick={() => crmSignOut()}><Icon name="out" size={16} />Sign out</button>
      </div>
    </div>
  );
}
