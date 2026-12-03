// First sign-in (founder, 2026-12-02): "a welcome greeting when someone logs in
// the first time, and they should change the password the first time".
//
// Shown instead of the CRM while sales_staff.must_change_password is on: a new
// person still on the starting password their manager gave them, or someone
// whose password a manager just set again. They are greeted, set a password
// only they know, and then the CRM opens (training first, when it is due).
// The server clears the mark only when the password really changed
// (sales_password_changed, crm-first-login-forward.sql).
//
// Same look as the sign-in screen: the dark green panel beside a white form.
import { useState } from 'react';
import { ROLE_LABEL } from './crmContext.js';
import { crmSetPassword, crmSignOut, markPasswordChanged } from './crmService.js';
import { Icon, Field, Notice } from './ui.jsx';
import { passwordProblem } from './crmLogic.js';
import { btn, input, AURORA } from './crmStyles.js';

/** What each role does here: [icon, title, line]. */
const WHAT = {
  manager: [
    ['assign', 'Give out leads', 'Leads from ads and the website, to callers and field executives'],
    ['team', 'Your team', 'Add people, set targets, sign off their training'],
    ['chart', 'Scores and incentives', 'Calls, visits and wins for every person'],
    ['report', 'Reports and salary', 'Attendance, pay and the daily report'],
  ],
  caller: [
    ['phone', 'Your call queue', 'Who to call now, with the script and the follow-up'],
    ['calendar', 'Follow-ups', 'Every call-back, on time'],
    ['chart', 'Your score and incentive', 'Wins count when the shop pays'],
    ['wallet', 'Your pay', 'Attendance, salary slips and incentives'],
  ],
  field: [
    ['pin', 'Shop visits', 'Check in with a photo and the place'],
    ['leads', 'Your leads', 'The shops given to you, and their follow-ups'],
    ['chart', 'Your score and incentive', 'Wins count when the shop pays'],
    ['wallet', 'Your pay', 'Attendance, salary slips and incentives'],
  ],
  ads: [
    ['shield', 'Check leads', 'New leads from ads and the website, checked fast'],
    ['plus', 'Add leads', 'Put in the leads you find'],
    ['bolt', 'Lead sources', 'Your own sign-up link, and where leads come from'],
    ['chart', 'Your score and incentive', 'Wins count when the shop pays'],
  ],
};
const OPENS = { caller: 'your call queue opens', field: 'check-ins open', ads: 'Check leads opens' };

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const wide = () => typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1024px)').matches;

function WhatList({ role, dark }) {
  return (
    <ul className={dark ? 'space-y-[18px]' : 'space-y-3.5'}>
      {(WHAT[role] || WHAT.caller).map(([icon, t, x]) => (
        <li key={t} className="flex items-center gap-3.5">
          <span className={dark
            ? 'w-[42px] h-[42px] rounded-xl bg-emerald-400/10 border border-emerald-400/20 flex items-center justify-center flex-shrink-0 text-emerald-300'
            : 'w-10 h-10 rounded-xl bg-green-50 border border-green-100 flex items-center justify-center flex-shrink-0 text-green-700'}><Icon name={icon} size={20} /></span>
          <span className="min-w-0">
            <span className={`block font-semibold ${dark ? 'text-[15px]' : 'text-[14.5px] text-gray-900'}`}>{t}</span>
            <span className={`block text-[13px] ${dark ? 'text-[#9cc2b3]' : 'text-gray-600'}`}>{x}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function CrmWelcome({ me, needsTraining, onSaved, onDone }) {
  const first = !me.password_changed_at;          // never set their own: the full greeting
  const name = firstName(me.name);
  const role = ROLE_LABEL[me.role] || 'Sales team';
  const [step, setStep] = useState(() => (first && !wide() ? 'hi' : 'pw'));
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
      if (!(await markPasswordChanged())) throw new Error('Choose a different password from the one your manager gave you.');
      onSaved?.();
      setPw({ a: '', b: '' });
      setStep('done');
    } catch (err) {
      setMsg({ kind: 'error', text: passwordProblem(err.message) });
    } finally {
      setBusy(false);
    }
  };

  const open = async () => {
    setBusy(true);
    try { await onDone(needsTraining ? 'training' : ''); } finally { setBusy(false); }
  };

  const hello = first ? `Welcome to the team, ${name}` : `Welcome back, ${name}`;

  return (
    <div className="min-h-screen bg-white lg:bg-[#f8faf9] lg:flex">
      <aside className="hidden lg:flex w-[540px] flex-shrink-0 flex-col gap-10 px-14 py-12 text-white" style={AURORA}>
        <img src="/pocketlink-logo.svg" alt="PocketLink" className="h-8 w-auto self-start brightness-0 invert" />
        <div className="space-y-4 mt-7">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-emerald-300">Sales CRM</p>
          <h2 className="text-[40px] leading-[1.12] font-extrabold tracking-tight">{hello}.</h2>
          <p className="text-base leading-relaxed text-[#b6d3c7]">You are on PocketLink’s sales team as <b className="text-white">{role}</b>. Here is what you do in the CRM.</p>
        </div>
        <WhatList role={me.role} dark />
        <div className="mt-auto flex items-start gap-2.5 px-4 py-3.5 rounded-[14px] bg-white/5 border border-white/10">
          <span className="text-emerald-300 mt-px"><Icon name="shield" size={18} /></span>
          <p className="text-[13px] leading-normal text-[#b6d3c7]">Keep your password to yourself. Your calls, visits and wins are counted against your name.</p>
        </div>
      </aside>

      <header className="lg:hidden h-[200px] px-4 pt-5 text-white" style={AURORA}>
        <div className="flex items-center justify-center"><img src="/pocketlink-logo.svg" alt="PocketLink" className="h-[22px] w-auto brightness-0 invert" /></div>
        <p className="mt-5 text-center text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300">Sales CRM</p>
      </header>

      <main className="relative flex-1 min-w-0 lg:flex lg:items-center lg:justify-center lg:p-10">
        <div className="relative -mt-16 lg:mt-0 rounded-t-[28px] lg:rounded-none bg-white lg:bg-transparent px-6 pt-8 pb-10 lg:p-0 w-full lg:w-[392px] mx-auto">
          {step === 'hi' && (
            <div className="space-y-5">
              <div className="text-center">
                <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">{hello}!</h1>
                <p className="mt-1.5 text-[14.5px] text-gray-600">You are on PocketLink’s sales team as <b className="text-gray-900">{role}</b>. Here is what you do in the CRM.</p>
              </div>
              <WhatList role={me.role} />
              <button type="button" className={`${btn.primary} w-full h-12 text-[15px]`} onClick={() => setStep('pw')}>Next: set your password</button>
            </div>
          )}

          {step === 'pw' && (
            <form onSubmit={save} className="space-y-4">
              <div className="text-center lg:text-left">
                <h1 className="text-2xl lg:text-[28px] font-extrabold tracking-tight text-gray-900">{first ? 'Set your own password' : 'Set a new password'}</h1>
                <p className="mt-1.5 text-[14.5px] text-gray-600">{first
                  ? 'Your manager gave you a starting password. Choose one only you know. You sign in with it from now on.'
                  : 'Your manager set a new password for you. Choose your own before you carry on.'}</p>
              </div>
              <Field label="New password" htmlFor="wpw1" hint="At least 8 characters.">
                <div className="relative">
                  <input id="wpw1" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={8}
                    className={`${input} pr-12`} value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} />
                  <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
                    className="absolute right-1 top-1 w-9 h-9 grid place-items-center text-gray-500 hover:text-gray-900"><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
                </div>
              </Field>
              <Field label="Type it again" htmlFor="wpw2">
                <input id="wpw2" type={show ? 'text' : 'password'} autoComplete="new-password" required
                  className={input} value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
              </Field>
              {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
              <button type="submit" className={`${btn.primary} w-full h-12 text-[15px]`} disabled={busy || !pw.a || !pw.b}>
                {busy ? 'Saving…' : 'Save and continue'}
              </button>
              <div className="flex items-center justify-between gap-3 pt-1">
                {first && !wide()
                  ? <button type="button" className="text-[13.5px] font-bold text-gray-600 hover:text-gray-900 py-1" onClick={() => { setStep('hi'); setMsg(null); }}>Back</button>
                  : <span />}
                <button type="button" className="text-[13.5px] font-bold text-gray-600 hover:text-gray-900 py-1" onClick={() => crmSignOut()}>Not {name}? Sign out</button>
              </div>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-5 text-center lg:text-left">
              <div className="w-14 h-14 rounded-full bg-green-100 text-green-700 grid place-items-center mx-auto lg:mx-0"><Icon name="check" size={28} /></div>
              <div>
                <h1 className="text-2xl lg:text-[28px] font-extrabold tracking-tight text-gray-900">You are all set, {name}</h1>
                <p className="mt-1.5 text-[14.5px] text-gray-600">Your password is saved. Use it every time you sign in at crm.pocketlink.store.</p>
              </div>
              {needsTraining && (
                <div className="flex items-start gap-3 text-left rounded-2xl border border-amber-200 bg-amber-50 p-4">
                  <span className="w-9 h-9 rounded-full bg-amber-100 text-amber-800 grid place-items-center flex-shrink-0"><Icon name="book" size={18} /></span>
                  <p className="text-[13.5px] text-amber-950"><b>Next: a short training for your role.</b> Read the modules and pass the exam. Then {OPENS[me.role] || 'your work opens'} for you.</p>
                </div>
              )}
              <button type="button" className={`${btn.primary} w-full h-12 text-[15px]`} disabled={busy} onClick={open}>
                {busy ? 'Opening…' : needsTraining ? 'Start my training' : 'Open my CRM'}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
