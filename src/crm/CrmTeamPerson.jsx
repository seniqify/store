// Team › one person: everything about them in one place (founder, 2026-12-03:
// "set the full details of the employee through the manager, like salary and
// their bank account number"; mockup EfqGGjjiYHgsKVRR3Smg2k).
//
//   Personal + Work   the manager (sales_staff + sales_staff_private)
//   Documents         the manager: Aadhaar last 4 + photo, PAN, profile photo
//                     (private bucket sales-docs)
//   Pay & bank        only an Owner or Finance login, after their 2-step code;
//                     the Owner changes it, Finance can see it. Other managers
//                     see only whether it is set (sales_team_pay_status).
//   Training          sign-off, as before
//   Set a new password, Delete: as before (sales-staff edge function)
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCrm, initials, ROLE_LABEL } from './crmContext.js';
import {
  updateStaff, resetStaffPassword, signOff, deleteStaff, fetchPrivate, savePrivate, teamPayStatus, uploadDoc, removeDoc, docUrl,
  adminRole, crmTwoStepVerify, payrollPersonGet, payrollPersonSave, payrollBankSave, trainingDone, quizAttempts,
} from './crmService.js';
import { courseProgress } from './crmTraining.js';
import { KPI_DEFS, kpiTarget, kpiValue, phone10, profileChecklist, cleanPan } from './crmLogic.js';
import { PRICE } from '../utils/planLimits.js';
import { PROF_TAX, rupees, dateLabel, maskPayTo } from '../utils/payroll.js';
import { ifscLookup } from '../utils/ifsc.js';
import { Field, Notice, Spinner, Empty, Icon } from './ui.jsx';
import { btn, card, input } from './crmStyles.js';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAILY_LABEL = { field: 'Visits a day', ads: 'Leads checked a day' };
const chip = 'text-[12px] font-bold rounded-full px-2.5 py-0.5';

// ── Pay & bank ──────────────────────────────────────────────────────────────
function PayBank({ s, payStat, onSaved }) {
  const [adm, setAdm] = useState(undefined);
  const [row, setRow] = useState(undefined);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [f, setF] = useState(null);
  const [changeAcc, setChangeAcc] = useState(false);
  const payAccess = adm && ['owner', 'finance'].includes(adm.role);
  const owner = adm?.role === 'owner';

  const loadRow = useCallback(async () => {
    try {
      const r = await payrollPersonGet(s.user_id);
      setRow(r);
      setF({
        base: r ? String(r.base_monthly) : '', joined: r?.joined_on || '', employeeNo: r?.employee_no || '', profTax: r?.prof_tax || 'none',
        holder: r?.bank_holder || '', acc1: '', acc2: '', ifsc: r?.bank_ifsc || '', bankName: r?.bank_name || '', upi: r?.upi || '',
      });
      setChangeAcc(!r?.bank_account);
    } catch (x) { setMsg({ kind: 'error', text: x.message }); }
  }, [s.user_id]);
  useEffect(() => { let alive = true; adminRole().then((a) => { if (alive) setAdm(a); }); return () => { alive = false; }; }, []);
  useEffect(() => {
    if (!adm?.mfa || !['owner', 'finance'].includes(adm.role)) return;
    Promise.resolve().then(loadRow);
  }, [adm, loadRow]);

  const unlock = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try { await crmTwoStepVerify(code); setCode(''); setAdm(await adminRole()); }
    catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };
  const lookUp = async () => {
    if (f.bankName.trim()) return;
    const name = await ifscLookup(f.ifsc);
    if (name) setF((v) => ({ ...v, bankName: v.bankName.trim() ? v.bankName : name }));
  };
  const save = async (e) => {
    e.preventDefault(); setMsg(null);
    const acc = f.acc1.replace(/\s/g, '');
    if (!f.base || Number(f.base) <= 0) { setMsg({ kind: 'error', text: 'Write the monthly salary.' }); return; }
    if (!f.joined) { setMsg({ kind: 'error', text: 'Pick the joining date.' }); return; }
    if (changeAcc && acc && acc !== f.acc2.replace(/\s/g, '')) { setMsg({ kind: 'error', text: 'The two account numbers are not the same.' }); return; }
    setBusy(true);
    try {
      await payrollPersonSave(s.user_id, { ...f, active: row?.active ?? true }, row?.pay_to);
      const bankTyped = f.holder || f.ifsc || f.bankName || f.upi || acc || row?.bank_account || row?.upi;
      if (bankTyped) await payrollBankSave(s.user_id, { holder: f.holder, account: changeAcc ? acc : null, ifsc: f.ifsc, bankName: f.bankName, upi: f.upi });
      await loadRow(); await onSaved();
      setMsg({ kind: 'ok', text: 'Pay and bank saved. It is in the Admin log.' });
    } catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };

  return (
    <section className={`${card} p-5 space-y-3`} aria-label="Pay and bank">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2 className="m-0 font-extrabold text-lg">Pay &amp; bank</h2>
        <span className={`${chip} inline-flex items-center gap-1 bg-[#0f1f18] text-green-200`}><Icon name="shield" size={13} />Owner and Finance only</span>
      </div>
      {adm === undefined ? <p className="m-0 text-sm text-gray-500">Checking…</p> : !payAccess ? (
        <>
          <p className="m-0 text-[13.5px] text-gray-600">Salary and bank details are set by the Owner. You only see whether they are there.</p>
          <div className="flex flex-wrap gap-2">
            <span className={`${chip} ${payStat?.has_salary ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>{payStat?.has_salary ? 'Salary set' : 'Salary not set yet'}</span>
            <span className={`${chip} ${payStat?.has_bank ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-900'}`}>{payStat?.has_bank ? 'Bank or UPI added' : 'No bank or UPI yet'}</span>
          </div>
        </>
      ) : !adm.mfa ? (
        <form onSubmit={unlock} className="space-y-2">
          <p className="m-0 text-[13.5px] text-gray-600">To see and change pay, type the 6-digit code from your 2-step app (the one you use for Admin).</p>
          <div className="flex gap-2">
            <input aria-label="2-step code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={`${input} tracking-[0.3em] font-bold max-w-[160px]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" />
            <button type="submit" className={btn.primary} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Unlock'}</button>
          </div>
          <p className="m-0 text-[12px] text-gray-500">If this login is also open on another phone, that one may ask to sign in again.</p>
        </form>
      ) : row === undefined || !f ? <Spinner /> : !owner ? (
        row ? (
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
            <dt className="text-gray-600">Salary</dt><dd className="m-0 font-bold">{rupees(row.base_monthly)} a month</dd>
            <dt className="text-gray-600">Joined</dt><dd className="m-0 font-bold">{dateLabel(row.joined_on)}</dd>
            <dt className="text-gray-600">Bank</dt><dd className="m-0 font-bold break-all">{row.bank_account ? `${row.bank_account} · ${row.bank_ifsc || ''}` : '—'}</dd>
            <dt className="text-gray-600">Holder</dt><dd className="m-0 font-bold">{row.bank_holder || '—'}</dd>
            <dt className="text-gray-600">UPI</dt><dd className="m-0 font-bold break-all">{row.upi || '—'}</dd>
          </dl>
        ) : <p className="m-0 text-sm text-gray-600">No salary set yet. The Owner sets it.</p>
      ) : (
        <form onSubmit={save} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Monthly salary (₹)" htmlFor={`pb-b-${s.user_id}`}><input id={`pb-b-${s.user_id}`} inputMode="numeric" className={input} value={f.base} onChange={(e) => setF({ ...f, base: e.target.value.replace(/\D/g, '') })} placeholder="14000" /></Field>
            <Field label="Professional tax" htmlFor={`pb-t-${s.user_id}`}><select id={`pb-t-${s.user_id}`} className={input} value={f.profTax} onChange={(e) => setF({ ...f, profTax: e.target.value })}>{PROF_TAX.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></Field>
            <Field label="Joining date" htmlFor={`pb-j-${s.user_id}`} hint="Pay and attendance count from this day."><input id={`pb-j-${s.user_id}`} type="date" className={input} value={f.joined} onChange={(e) => setF({ ...f, joined: e.target.value })} /></Field>
            <Field label="Employee no. (optional)" htmlFor={`pb-e-${s.user_id}`}><input id={`pb-e-${s.user_id}`} maxLength={20} className={input} value={f.employeeNo} onChange={(e) => setF({ ...f, employeeNo: e.target.value })} placeholder="PL-007" /></Field>
            <div className="sm:col-span-2"><Field label="Account holder's name" htmlFor={`pb-h-${s.user_id}`}><input id={`pb-h-${s.user_id}`} maxLength={80} className={input} value={f.holder} onChange={(e) => setF({ ...f, holder: e.target.value })} /></Field></div>
            <div className="sm:col-span-2">
              {!changeAcc ? (
                <Field label="Bank account number" htmlFor={`pb-a-${s.user_id}`}>
                  <div className="flex gap-2"><input id={`pb-a-${s.user_id}`} readOnly className={`${input} tracking-wider bg-gray-50`} value={maskPayTo(row?.bank_account)} />
                    <button type="button" className={btn.ghost} onClick={() => setChangeAcc(true)}>Change</button></div>
                </Field>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label="Bank account number" htmlFor={`pb-a1-${s.user_id}`}><input id={`pb-a1-${s.user_id}`} inputMode="numeric" autoComplete="off" className={input} value={f.acc1} onChange={(e) => setF({ ...f, acc1: e.target.value.replace(/[^\d\s]/g, '') })} /></Field>
                  <Field label="Type it again" htmlFor={`pb-a2-${s.user_id}`}><input id={`pb-a2-${s.user_id}`} inputMode="numeric" autoComplete="off" className={input} value={f.acc2} onChange={(e) => setF({ ...f, acc2: e.target.value.replace(/[^\d\s]/g, '') })} onPaste={(e) => e.preventDefault()} /></Field>
                </div>
              )}
              <p className="mt-1 text-[12.5px] text-gray-500">After saving it shows only the last 4 digits here; Admin shows it in full when you pay.</p>
            </div>
            <Field label="IFSC" htmlFor={`pb-i-${s.user_id}`}><input id={`pb-i-${s.user_id}`} maxLength={11} className={`${input} uppercase`} value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} onBlur={lookUp} placeholder="SBIN0001234" /></Field>
            <Field label="Bank and branch" htmlFor={`pb-n-${s.user_id}`} hint="Filled in from the IFSC; you can change it."><input id={`pb-n-${s.user_id}`} maxLength={120} className={input} value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="UPI id (optional)" htmlFor={`pb-u-${s.user_id}`}><input id={`pb-u-${s.user_id}`} maxLength={100} className={input} value={f.upi} onChange={(e) => setF({ ...f, upi: e.target.value.trim() })} placeholder="name@okaxis" /></Field></div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={btn.primary} disabled={busy}>{busy ? 'Saving…' : 'Save pay and bank'}</button>
            <span className="text-[12.5px] text-gray-500">You pay by UPI or bank yourself; the CRM never sends money.</span>
          </div>
        </form>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
    </section>
  );
}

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
  const { me, staff, refreshStaff, path, go } = useCrm();
  const p = priv || {};
  const [f, setF] = useState({
    legal_name: p.legal_name || '', phone: s.phone || '', dob: p.dob || '', address: p.address || '',
    emergency_name: p.emergency_name || '', emergency_phone: p.emergency_phone || '', pan: p.pan || '', aadhaar_last4: p.aadhaar_last4 || '',
    role: s.role, area: s.area || '', reports_to: s.reports_to || '', daily_target: s.daily_target ?? '', monthly_target: s.monthly_target ?? '',
    shift_start: String(s.shift_start).slice(0, 5), shift_end: String(s.shift_end).slice(0, 5), weekly_off: s.weekly_off, active: s.active, must_train: !!s.must_train,
    targets: Object.fromEntries(Object.entries(s.targets || {}).map(([k, v]) => [k, String(v)])),
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  const self = s.user_id === me.user_id;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const onTeam = staff.filter((x) => !x.deleted_at);
  const managers = onTeam.filter((x) => x.role === 'manager' && x.active && x.user_id !== s.user_id);
  const leadOwners = onTeam.filter((x) => x.active && x.role !== 'ads' && x.user_id !== s.user_id);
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
    setBusy(true);
    try {
      await updateStaff(s.user_id, {
        role: f.role, area: f.area.trim() || null, phone: ph || null, reports_to: f.reports_to || null,
        daily_target: f.daily_target === '' ? null : Number(f.daily_target), monthly_target: f.monthly_target === '' ? null : Number(f.monthly_target),
        shift_start: f.shift_start, shift_end: f.shift_end, weekly_off: Number(f.weekly_off), active: f.active, must_train: f.must_train,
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
  const remove = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await deleteStaff(s.user_id, moveTo || null);
      const to = leadOwners.find((t) => t.user_id === moveTo)?.name;
      const leads = r.moved ? ` ${r.moved} open ${r.moved === 1 ? 'lead' : 'leads'} went ${to ? `to ${to}` : 'back to Assign'}.` : '';
      await refreshStaff();
      go(`team?gone=${encodeURIComponent(`${s.name} is deleted.${leads}${r.mode === 'removed' ? ' Their past work stays in reports and salary.' : ''}${r.warning ? ` ${r.warning}` : ''}`)}`);
    } catch (e) { setMsg({ kind: 'error', text: e.message }); setBusy(false); }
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
              <Field label="Role" htmlFor={`w-r-${s.user_id}`}>
                <select id={`w-r-${s.user_id}`} className={input} value={f.role} onChange={set('role')} disabled={self}>
                  <option value="manager">Manager</option><option value="caller">Calling executive</option><option value="field">Field executive</option><option value="ads">Ads &amp; leads executive</option>
                </select>
              </Field>
              <Field label="Reports to" htmlFor={`w-rt-${s.user_id}`}>
                <select id={`w-rt-${s.user_id}`} className={input} value={f.reports_to} onChange={set('reports_to')}>
                  <option value="">Nobody</option>{managers.map((m) => <option key={m.user_id} value={m.user_id}>{m.name}</option>)}
                </select>
              </Field>
              <Field label="Area or list" htmlFor={`w-a-${s.user_id}`}><input id={`w-a-${s.user_id}`} className={input} value={f.area} onChange={set('area')} placeholder="e.g. Solapur east" /></Field>
              <Field label="Weekly off" htmlFor={`w-w-${s.user_id}`}>
                <select id={`w-w-${s.user_id}`} className={input} value={f.weekly_off} onChange={set('weekly_off')}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select>
              </Field>
              <Field label="Shift starts" htmlFor={`w-s1-${s.user_id}`}><input id={`w-s1-${s.user_id}`} type="time" className={input} value={f.shift_start} onChange={set('shift_start')} /></Field>
              <Field label="Shift ends" htmlFor={`w-s2-${s.user_id}`}><input id={`w-s2-${s.user_id}`} type="time" className={input} value={f.shift_end} onChange={set('shift_end')} /></Field>
              <Field label="Joining date" htmlFor={`w-j-${s.user_id}`} hint="Set with pay by the Owner. Pay and attendance count from it."><input id={`w-j-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={payStat?.joined_on ? dateLabel(payStat.joined_on) : 'Not set yet'} /></Field>
              <Field label="Employee no." htmlFor={`w-no-${s.user_id}`}><input id={`w-no-${s.user_id}`} readOnly className={`${input} bg-gray-50 text-gray-600`} value={payStat?.employee_no || '—'} /></Field>
              <Field label={DAILY_LABEL[f.role] || 'Calls a day'} htmlFor={`w-d-${s.user_id}`}><input id={`w-d-${s.user_id}`} type="number" min="0" className={input} value={f.daily_target} onChange={set('daily_target')} placeholder={{ field: '8', ads: '40' }[f.role] || '80'} /></Field>
              <Field label={f.role === 'ads' ? 'Paid shops from checked leads a month' : 'Paid shops a month'} htmlFor={`w-m-${s.user_id}`}><input id={`w-m-${s.user_id}`} type="number" min="0" className={input} value={f.monthly_target} onChange={set('monthly_target')} placeholder={{ field: '8', ads: '4' }[f.role] || '10'} /></Field>
              {f.role !== 'manager' && (
                <Field label="Must pass training" htmlFor={`w-t-${s.user_id}`}>
                  <select id={`w-t-${s.user_id}`} className={input} value={f.must_train ? 'yes' : 'no'} onChange={(e) => setF({ ...f, must_train: e.target.value === 'yes' })}>
                    <option value="yes">Yes, before their work opens</option><option value="no">No</option>
                  </select>
                </Field>
              )}
              <Field label="Can sign in" htmlFor={`w-ac-${s.user_id}`}>
                <select id={`w-ac-${s.user_id}`} className={input} value={f.active ? 'yes' : 'no'} onChange={(e) => setF({ ...f, active: e.target.value === 'yes' })} disabled={self}>
                  <option value="yes">Yes</option><option value="no">No (left or paused)</option>
                </select>
              </Field>
            </div>
            {f.role !== 'manager' && (
              <div className="border-t border-gray-100 pt-3">
                <p className="m-0 text-[13px] font-extrabold text-gray-700">Score targets <span className="font-semibold text-gray-500">· a month unless it says a day or %. Empty = the usual target (shown in grey).</span></p>
                <div className="grid sm:grid-cols-2 gap-3 mt-2">
                  {(KPI_DEFS[f.role] || []).filter((d) => !d.column).map((d) => (
                    <Field key={d.key} label={`${d.label}${d.kind === 'pct' ? ' (%)' : d.kind === 'money' ? ' (₹)' : ''}`} htmlFor={`t-${d.key}-${s.user_id}`}>
                      <input id={`t-${d.key}-${s.user_id}`} type="number" min="0" className={input} value={f.targets[d.key] ?? ''}
                        placeholder={kpiValue(d.kind, kpiTarget(d, { ...s, role: f.role, targets: {}, daily_target: Number(f.daily_target) || null, monthly_target: Number(f.monthly_target) || null }, PRICE.monthly)).replace(/[₹,%]/g, '')}
                        onChange={(e) => setF({ ...f, targets: { ...f.targets, [d.key]: e.target.value } })} />
                    </Field>
                  ))}
                </div>
              </div>
            )}
            {f.role === 'ads' && s.role !== 'ads' && <Notice kind="warn">The Ads &amp; leads team owns no leads. Move this person’s open leads in Assign before you save.</Notice>}
          </section>
        </div>

        <div className="space-y-4">
          <PayBank s={s} payStat={payStat} onSaved={reload} />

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
        {!self && s.role !== 'manager' && !deleting && (
          <button type="button" className={`${btn.ghost} sm:ml-auto text-red-700 border-red-200`} disabled={busy} onClick={() => { setDeleting(true); setMsg(null); }}>Delete</button>
        )}
      </div>
      {deleting && (
        <div className="rounded-xl border-2 border-red-200 bg-red-50 p-4 space-y-3" role="group" aria-label={`Delete ${s.name}`}>
          <p className="m-0 font-extrabold text-red-900">Delete {s.name} from the CRM?</p>
          <ul className="list-disc pl-5 text-[13.5px] text-red-950 space-y-1 m-0">
            <li>They can never sign in to the CRM again.</li>
            <li>Their open leads move now, to the person you pick below.</li>
            <li>Their past calls, attendance, incentives and pay stay in reports and salary. Someone added by mistake, with nothing done yet, is erased completely.</li>
          </ul>
          {s.role !== 'ads' && (
            <Field label="Give their open leads to" htmlFor={`mv-${s.user_id}`}>
              <select id={`mv-${s.user_id}`} className={input} value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                <option value="">Nobody: back to Assign</option>
                {leadOwners.map((t) => <option key={t.user_id} value={t.user_id}>{t.name} · {ROLE_LABEL[t.role]}</option>)}
              </select>
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="inline-flex items-center justify-center h-11 px-4 rounded-xl bg-red-700 text-white text-sm font-bold disabled:opacity-50" disabled={busy} onClick={remove}>
              {busy ? 'Deleting…' : `Delete ${s.name}`}
            </button>
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => setDeleting(false)}>Cancel</button>
          </div>
        </div>
      )}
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
