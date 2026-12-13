// Team › one person: everything about them in one place (founder, 2026-12-03:
// "set the full details of the employee through the manager, like salary and
// their bank account number"; mockup EfqGGjjiYHgsKVRR3Smg2k).
//
//   Personal + Work   the manager (sales_staff + sales_staff_private)
//   Documents         the manager: Aadhaar last 4 + photo, PAN, profile photo
//                     (private bucket sales-docs)
//   Training          sign-off, as before
//   Set a new password: as before (sales-staff edge function)
//
// Founder, 2026-12-07: salary, bank, role, department, who they report to,
// switching off and deleting are Admin's only (admin.pocketlink.store › Sales
// team / Salary setup). Here they are shown, not changed; the database refuses
// a change from the CRM (sales_staff_guard).
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import {
  updateStaff, resetStaffPassword, signOff, fetchPrivate, savePrivate, teamPayStatus, uploadDoc, removeDoc, docUrl,
  trainingDone, quizAttempts,
} from './crmService.js';
import { courseProgress } from './crmTraining.js';
import { KPI_DEFS, kpiTarget, kpiValue, phone10, profileChecklist, cleanPan, DEPT_LABEL, shiftOk } from './crmLogic.js';
import { PRICE } from '../utils/planLimits.js';
import { dateLabel } from '../utils/payroll.js';
import { Field, Notice, Spinner, Empty } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAILY_LABEL = { field: 'Visits a day', ads: 'Leads checked a day' };
const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';

// ── Documents ───────────────────────────────────────────────────────────────
function DocRow({ s, kind, label, sub, path, url, accept, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { setErr('That file is over 8 MB.'); return; }
    setBusy(true); setErr('');
    try {
      const newPath = await uploadDoc(s.user_id, kind, file);
      await savePrivate(s.user_id, { [`${kind}_path`]: newPath });
      await removeDoc(path);
      await onChanged();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true); setErr('');
    try { await savePrivate(s.user_id, { [`${kind}_path`]: null }); await removeDoc(path); await onChanged(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const id = `doc-${kind}-${s.user_id}`;
  return (
    <div className={`rounded-xl border p-3 ${path ? 'border-gray-200' : 'border-amber-300 bg-amber-50'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 min-w-[140px]"><b className="block text-[14px]">{label}</b><span className="block text-[12.5px] text-gray-600">{sub}</span></span>
        {path && <span className={`${chip} bg-green-100 text-green-800`}>Added</span>}
        {path && url && <a href={url} target="_blank" rel="noreferrer" className={btn.small}>View</a>}
        <label htmlFor={id} className={`${path ? btn.small : btn.smallGreen} cursor-pointer`}>{busy ? 'Saving…' : path ? 'Change' : 'Add photo'}</label>
        <input id={id} type="file" accept={accept} className="sr-only" disabled={busy} onChange={pick} />
        {path && <button type="button" className={`${btn.small} text-red-700`} disabled={busy} onClick={remove}>Remove</button>}
      </div>
      {err && <div className="mt-2"><Notice>{err}</Notice></div>}
    </div>
  );
}

// ── The page ────────────────────────────────────────────────────────────────
function PersonPage({ s, priv, payStat, urls, training, reload }) {
  const { me, staff, refreshStaff, path } = useCrm();
  const p = priv || {};
  const [f, setF] = useState({
    legal_name: p.legal_name || '', phone: s.phone || '', dob: p.dob || '', address: p.address || '',
    emergency_name: p.emergency_name || '', emergency_phone: p.emergency_phone || '', pan: p.pan || '', aadhaar_last4: p.aadhaar_last4 || '',
    area: s.area || '', daily_target: s.daily_target ?? '', monthly_target: s.monthly_target ?? '',
    shift_start: String(s.shift_start).slice(0, 5), shift_end: String(s.shift_end).slice(0, 5), weekly_off: s.weekly_off, must_train: !!s.must_train,
    targets: Object.fromEntries(Object.entries(s.targets || {}).map(([k, v]) => [k, String(v)])),
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const self = s.user_id === me.user_id;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const onTeam = staff.filter((x) => !x.deleted_at);
  const reportsName = onTeam.find((x) => x.user_id === s.reports_to)?.name;
  const check = profileChecklist({ staff: s, priv, pay: payStat });
  const prog = ['caller', 'field', 'ads'].includes(s.role) && training ? courseProgress({ role: s.role, reads: training.reads, attempts: training.attempts }) : null;

  const save = async () => {
    setMsg(null);
    const ph = f.phone.trim() ? phone10(f.phone) : '';
    const eph = f.emergency_phone.trim() ? phone10(f.emergency_phone) : '';
    const pan = f.pan.trim() ? cleanPan(f.pan) : '';
    if (f.phone.trim() && !ph) { setMsg({ kind: 'error', text: 'The mobile needs 10 digits.' }); return; }
    if (f.emergency_phone.trim() && !eph) { setMsg({ kind: 'error', text: "The emergency contact's mobile needs 10 digits." }); return; }
    if (f.pan.trim() && !pan) { setMsg({ kind: 'error', text: 'PAN looks wrong: 5 letters, 4 digits, 1 letter (like ABCDE1234F).' }); return; }
    if (f.aadhaar_last4 && !/^\d{4}$/.test(f.aadhaar_last4)) { setMsg({ kind: 'error', text: 'For Aadhaar, write only the last 4 digits.' }); return; }
    if (!shiftOk(f.shift_start, f.shift_end)) { setMsg({ kind: 'error', text: 'The shift must end after it starts (use 18:30 for 6:30 pm).' }); return; }
    setBusy(true);
    try {
      await updateStaff(s.user_id, {
        area: f.area.trim() || null, phone: ph || null,
        daily_target: f.daily_target === '' ? null : Number(f.daily_target), monthly_target: f.monthly_target === '' ? null : Number(f.monthly_target),
        shift_start: f.shift_start, shift_end: f.shift_end, weekly_off: Number(f.weekly_off), must_train: f.must_train,
        targets: Object.fromEntries(Object.entries(f.targets).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])),
      });
      await savePrivate(s.user_id, {
        legal_name: f.legal_name.trim() || null, dob: f.dob || null, address: f.address.trim() || null,
        emergency_name: f.emergency_name.trim() || null, emergency_phone: eph || null, pan: pan || null, aadhaar_last4: f.aadhaar_last4 || null,
      });
      await Promise.all([refreshStaff(), reload()]);
      setMsg({ kind: 'ok', text: 'Saved.' });
    } catch (e) { setMsg({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const toggleSignOff = async () => {
    setBusy(true); setMsg(null);
    try { await signOff(s.user_id, !s.signed_off_at); setMsg({ kind: 'ok', text: s.signed_off_at ? 'Sign-off removed.' : `${s.name} is signed off.` }); await refreshStaff(); }
    catch (e) { setMsg({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };
  const newPassword = async () => {
    const pw = window.prompt(`New password for ${s.name} (at least 8 characters):`);
    if (!pw) return;
    setBusy(true); setMsg(null);
    try { await resetStaffPassword(s.user_id, pw); setMsg({ kind: 'ok', text: 'Password changed. Tell them the new one. They set their own the next time they open the CRM.' }); await refreshStaff(); }
    catch (e) { setMsg({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };

  return (
    <div className="px-4 lg:px-7 py-5 max-w-6xl space-y-4">
      <div className="text-[13px] text-gray-600"><Link to={path('team')} className="font-bold">Team &amp; targets</Link> › {s.name}</div>

      <section className={`${card} p-5 flex flex-wrap items-center gap-4`}>
        {urls.photo
          ? <img src={urls.photo} alt="" className="w-16 h-16 rounded-full object-cover" />
          : <span aria-hidden="true" className="w-16 h-16 rounded-full bg-blue-100 text-blue-800 grid place-items-center text-lg font-extrabold">{initials(s.name)}</span>}
        <div className="flex-1 min-w-[220px]">
          <h1 className="m-0 text-2xl font-extrabold">{s.name}{self ? ' (you)' : ''}</h1>
          <p className="m-0 text-[13.5px] text-gray-600">{[ROLE_LABEL[s.role], payStat?.employee_no, payStat?.joined_on && `joined ${dateLabel(payStat.joined_on)}`, reportsName && `reports to ${reportsName}`].filter(Boolean).join(' · ')}</p>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {s.role !== 'manager' && (s.signed_off_at ? <span className={`${chip} bg-green-100 text-green-800`}>Signed off</span>
              : s.qualified_at ? <span className={`${chip} bg-blue-100 text-blue-800`}>Passed · to sign off</span>
              : s.must_train ? <span className={`${chip} bg-amber-100 text-amber-900`}>In training</span> : null)}
            {s.must_change_password && s.active && <span className={`${chip} bg-amber-100 text-amber-900`}>Password not set yet</span>}
            <span className={`${chip} bg-gray-100 text-gray-800`}>Weekly off {DAYS[s.weekly_off]}</span>
            {!s.active && <span className={`${chip} bg-gray-200 text-gray-800`}>Switched off</span>}
          </div>
        </div>
        <div className="w-full sm:w-[300px]">
          <div className="flex justify-between text-[13px] font-bold"><span>Profile</span><span>{check.filled} of {check.total} filled</span></div>
          <div role="img" aria-label={`${check.filled} of ${check.total} filled`} className="h-2 rounded-full bg-gray-200 overflow-hidden my-1.5"><div className="h-full bg-green-700" style={{ width: `${Math.round((check.filled / check.total) * 100)}%` }} /></div>
          {check.missing.length > 0 && <p className="m-0 text-[12.5px] text-amber-800">Missing: {check.missing.join(', ')}</p>}
        </div>
      </section>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="space-y-4">
          <section className={`${card} p-5 space-y-3`} aria-label="Personal">
            <h2 className="m-0 font-extrabold text-lg">Personal</h2>
            <p className="m-0 text-[12.5px] text-gray-600">{s.name.split(' ')[0]} can add their own date of birth, address and emergency contact from My account.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2"><Field label="Full name (as on the bank account)" htmlFor={`p-n-${s.user_id}`}><input id={`p-n-${s.user_id}`} maxLength={80} className={input} value={f.legal_name} onChange={set('legal_name')} placeholder={s.name} /></Field></div>
              <Field label="Mobile" htmlFor={`p-m-${s.user_id}`}><input id={`p-m-${s.user_id}`} inputMode="tel" className={input} value={f.phone} onChange={set('phone')} /></Field>
              <Field label="Date of birth" htmlFor={`p-d-${s.user_id}`}><input id={`p-d-${s.user_id}`} type="date" min="1940-01-01" max="2015-12-31" className={input} value={f.dob} onChange={set('dob')} /></Field>
              <div className="sm:col-span-2"><Field label="Email (they sign in with it)" htmlFor={`p-e-${s.user_id}`} hint="Change the sign-in email in Admin › People."><input id={`p-e-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-500`} value={s.email || ''} /></Field></div>
              <div className="sm:col-span-2"><Field label="Home address" htmlFor={`p-a-${s.user_id}`}><input id={`p-a-${s.user_id}`} maxLength={300} className={input} value={f.address} onChange={set('address')} /></Field></div>
              <Field label="Emergency contact" htmlFor={`p-en-${s.user_id}`}><input id={`p-en-${s.user_id}`} maxLength={80} className={input} value={f.emergency_name} onChange={set('emergency_name')} placeholder="Name (relation)" /></Field>
              <Field label="Their mobile" htmlFor={`p-ep-${s.user_id}`}><input id={`p-ep-${s.user_id}`} inputMode="tel" className={input} value={f.emergency_phone} onChange={set('emergency_phone')} /></Field>
            </div>
          </section>

          <section className={`${card} p-5 space-y-3`} aria-label="Work">
            <h2 className="m-0 font-extrabold text-lg">Work</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Role" htmlFor={`w-r-${s.user_id}`} hint="Set in Admin › Sales team."><input id={`w-r-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={`${ROLE_LABEL[s.role]}${s.team_lead ? ' · team lead' : ''}`} /></Field>
              <Field label="Department" htmlFor={`w-dp-${s.user_id}`} hint="Set in Admin › Sales team."><input id={`w-dp-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={DEPT_LABEL[s.department] || (s.role === 'manager' ? 'Every department' : 'Not set yet')} /></Field>
              <Field label="Reports to" htmlFor={`w-rt-${s.user_id}`} hint="Set in Admin › Sales team."><input id={`w-rt-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={reportsName || 'Nobody'} /></Field>
              <Field label="Area or list" htmlFor={`w-a-${s.user_id}`}><input id={`w-a-${s.user_id}`} className={input} value={f.area} onChange={set('area')} placeholder="e.g. Solapur east" /></Field>
              <Field label="Weekly off" htmlFor={`w-w-${s.user_id}`}>
                <select id={`w-w-${s.user_id}`} className={input} value={f.weekly_off} onChange={set('weekly_off')}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
              </Field>
              <Field label="Shift starts" htmlFor={`w-s1-${s.user_id}`}><input id={`w-s1-${s.user_id}`} type="time" className={input} value={f.shift_start} onChange={set('shift_start')} /></Field>
              <Field label="Shift ends" htmlFor={`w-s2-${s.user_id}`}><input id={`w-s2-${s.user_id}`} type="time" className={input} value={f.shift_end} onChange={set('shift_end')} /></Field>
              <Field label="Joining date" htmlFor={`w-j-${s.user_id}`} hint="Set by the Owner in Admin › Salary setup. Pay and attendance count from it."><input id={`w-j-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={payStat?.joined_on ? dateLabel(payStat.joined_on) : 'Not set yet'} /></Field>
              <Field label="Employee no." htmlFor={`w-no-${s.user_id}`}><input id={`w-no-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={payStat?.employee_no || '—'} /></Field>
              <Field label={DAILY_LABEL[s.role] || 'Calls a day'} htmlFor={`w-d-${s.user_id}`}><input id={`w-d-${s.user_id}`} type="number" min="0" className={input} value={f.daily_target} onChange={set('daily_target')} placeholder={{ field: '8', ads: '40' }[s.role] || '80'} /></Field>
              <Field label={s.role === 'ads' ? 'Paid shops from checked leads a month' : 'Paid shops a month'} htmlFor={`w-m-${s.user_id}`}><input id={`w-m-${s.user_id}`} type="number" min="0" className={input} value={f.monthly_target} onChange={set('monthly_target')} placeholder={{ field: '8', ads: '4' }[s.role] || '10'} /></Field>
              {s.role !== 'manager' && (
                <Field label="Must pass training" htmlFor={`w-t-${s.user_id}`}>
                  <select id={`w-t-${s.user_id}`} className={input} value={f.must_train ? 'yes' : 'no'} onChange={(e) => setF({ ...f, must_train: e.target.value === 'yes' })}>
                    <option value="yes">Yes, before their work opens</option><option value="no">No</option>
                  </select>
                </Field>
              )}
              <Field label="Can sign in" htmlFor={`w-ac-${s.user_id}`} hint="Switched on or off in Admin › Sales team."><input id={`w-ac-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={s.active ? 'Yes' : 'No (left or paused)'} /></Field>
            </div>
            {s.role !== 'manager' && (
              <div className="border-t border-gray-100 pt-3">
                <p className="m-0 text-[13px] font-extrabold text-gray-700">Score targets <span className="font-semibold text-gray-500">· a month unless it says a day or %. Empty = the usual target (shown in grey).</span></p>
                <div className="grid sm:grid-cols-2 gap-3 mt-2">
                  {(KPI_DEFS[s.role] || []).filter((d) => !d.column).map((d) => (
                    <Field key={d.key} label={`${d.label}${d.kind === 'pct' ? ' (%)' : d.kind === 'money' ? ' (₹)' : ''}`} htmlFor={`t-${d.key}-${s.user_id}`}>
                      <input id={`t-${d.key}-${s.user_id}`} type="number" min="0" className={input} value={f.targets[d.key] ?? ''}
                        placeholder={kpiValue(d.kind, kpiTarget(d, { ...s, targets: {}, daily_target: Number(f.daily_target) || null, monthly_target: Number(f.monthly_target) || null }, PRICE.quarterly)).replace(/[₹,%]/g, '')}
                        onChange={(e) => setF({ ...f, targets: { ...f.targets, [d.key]: e.target.value } })} />
                    </Field>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className={`${card} p-5 space-y-3`} aria-label="Pay and bank">
            <h2 className="m-0 font-extrabold text-lg">Pay &amp; bank</h2>
            <div className="flex flex-wrap gap-1.5">
              <span className={`${chip} ${payStat?.has_salary ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>{payStat?.has_salary ? 'Salary set' : 'Salary not set yet'}</span>
              <span className={`${chip} ${payStat?.has_bank ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>{payStat?.has_bank ? 'Bank or UPI added' : 'No bank or UPI yet'}</span>
            </div>
            <p className="m-0 text-[13px] text-gray-600">Salary, bank account and joining day are set by the Owner in Admin › Salary setup. Advances, expenses and incentives are decided in Admin too. {self ? 'Your' : `${s.name.split(' ')[0]}’s`} own pay and payslips are in My pay.</p>
          </section>

          <section className={`${card} p-5 space-y-3`} aria-label="Documents">
            <h2 className="m-0 font-extrabold text-lg">Documents</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label="Aadhaar: last 4 digits only" htmlFor={`d-a-${s.user_id}`}><input id={`d-a-${s.user_id}`} inputMode="numeric" maxLength={4} className={input} value={f.aadhaar_last4} onChange={(e) => setF({ ...f, aadhaar_last4: e.target.value.replace(/\D/g, '') })} placeholder="1234" /></Field>
              <Field label="PAN" htmlFor={`d-p-${s.user_id}`}><input id={`d-p-${s.user_id}`} maxLength={10} className={`${input} uppercase`} value={f.pan} onChange={(e) => setF({ ...f, pan: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="ABCDE1234F" /></Field>
            </div>
            <DocRow s={s} kind="aadhaar" label="Aadhaar photo" sub="Both sides in one photo, or a PDF" path={p.aadhaar_path} url={urls.aadhaar} accept="image/*,application/pdf" onChanged={reload} />
            <DocRow s={s} kind="pan" label="PAN card photo" sub="Optional" path={p.pan_path} url={urls.pan} accept="image/*,application/pdf" onChanged={reload} />
            <DocRow s={s} kind="photo" label="Photo" sub="Shown on their profile" path={p.photo_path} url={urls.photo} accept="image/*" onChanged={reload} />
            <p className="m-0 text-[12px] text-gray-500">Private: only managers and {s.name.split(' ')[0]} can open these. The Aadhaar number is kept as its last 4 digits.</p>
          </section>

          {s.role !== 'manager' && (
            <section className={`${card} p-5 space-y-3`} aria-label="Training">
              <div className="flex justify-between items-center"><h2 className="m-0 font-extrabold text-lg">Training</h2>{prog && <span className="text-[13px] text-gray-600">{prog.passedCount} of 5 tests passed</span>}</div>
              {prog && (
                <ul className="m-0 p-0 list-none">
                  {prog.modules.map((m, k) => (
                    <li key={m.key} className="flex items-center gap-2 py-2 border-t border-gray-100 text-[13.5px]">
                      <span className="flex-1 min-w-0">{k + 1} · {m.title}</span>
                      <span className={`${chip} ${m.passed ? 'bg-green-100 text-green-800' : m.state === 'locked' ? 'bg-gray-100 text-gray-600' : 'bg-amber-100 text-amber-900'}`}>{m.passed ? `Passed ${m.best.score}/${m.best.total}` : m.state === 'locked' ? 'Locked' : m.tries ? `Not passed yet · ${m.tries} ${m.tries === 1 ? 'try' : 'tries'}` : `Reading ${m.read}/${m.lessons}`}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2 py-2 border-t border-gray-100 text-[13.5px]">
                    <span className="flex-1 min-w-0">Final exam (25 questions)</span>
                    <span className={`${chip} ${prog.final.passed ? 'bg-green-100 text-green-800' : prog.final.unlocked ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-600'}`}>{prog.final.passed ? `Passed ${prog.final.best.score}/${prog.final.best.total}` : prog.final.best ? `Best ${prog.final.best.score}/${prog.final.best.total} · ${prog.final.tries} ${prog.final.tries === 1 ? 'try' : 'tries'}` : prog.final.unlocked ? 'Open' : 'Locked'}</span>
                  </li>
                </ul>
              )}
              {s.qualified_at ? (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="m-0 flex-1 min-w-[220px] text-[13.5px] text-gray-700">{s.signed_off_at
                    ? <>Signed off on {new Date(s.signed_off_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ready to work on their own.</>
                    : <>Passed the final exam. Listen to a few of their calls, join a visit or watch them check leads, then sign them off.</>}</p>
                  <button type="button" className={s.signed_off_at ? btn.ghost : btn.dark} disabled={busy} onClick={toggleSignOff}>{s.signed_off_at ? 'Undo sign-off' : 'Sign off: ready to work'}</button>
                </div>
              ) : <p className="m-0 text-[13.5px] text-gray-600">{s.must_train ? 'Still in training. The sign-off opens when they pass the final exam.' : 'Training is not required for them.'}</p>}
            </section>
          )}
        </div>
      </div>

      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" className={btn.primary} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save changes'}</button>
        {!self && s.role !== 'manager' && <button type="button" className={btn.ghost} disabled={busy} onClick={newPassword}>Set a new password</button>}
        <span className="sm:ml-auto text-[12.5px] text-gray-500">Moving, switching off or deleting a person is done in Admin.</span>
      </div>
    </div>
  );
}

async function personData(userId) {
  const [priv, status, reads, attempts] = await Promise.all([fetchPrivate(userId), teamPayStatus(), trainingDone(), quizAttempts(userId)]);
  const [photo, aadhaar, pan] = await Promise.all([docUrl(priv?.photo_path), docUrl(priv?.aadhaar_path), docUrl(priv?.pan_path)]);
  return {
    priv, payStat: status.find((x) => x.user_id === userId) || null, urls: { photo, aadhaar, pan },
    training: { reads: reads.filter((d) => d.staff_id === userId).map((d) => d.module), attempts },
  };
}

export default function CrmTeamPerson() {
  const { userId } = useParams();
  const { staff, path } = useCrm();
  const s = staff.find((x) => x.user_id === userId && !x.deleted_at);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { setData(await personData(userId)); } catch (x) { setErr(x.message); }
  }, [userId]);
  useEffect(() => {
    let alive = true;
    personData(userId).then((d) => { if (alive) setData(d); }, (x) => { if (alive) setErr(x.message); });
    return () => { alive = false; };
  }, [userId]);

  if (!s) return <div className="px-4 lg:px-7 py-5 max-w-3xl space-y-3"><Link to={path('team')} className="text-sm font-bold">‹ Team &amp; targets</Link><Empty>This person is not on the team.</Empty></div>;
  if (err) return <div className="px-4 lg:px-7 py-5 max-w-3xl"><Notice>{err}</Notice></div>;
  if (!data) return <Spinner />;
  return <PersonPage key={userId} s={s} priv={data.priv} payStat={data.payStat} urls={data.urls} training={data.training} reload={load} />;
}
