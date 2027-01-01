// The sign-in of the team's apps: PocketLink Admin and PocketLink Studio. Email and
// password, then a code from an authenticator app. `app` is what the screens say:
// { name, host, who, why, no, ask }.
import { useEffect, useState } from 'react';
import { adminSignIn, adminSignOut, twoStepEnroll, twoStepState, twoStepVerify } from './adminService.js';
import { Notice, Spinner } from './ui.jsx';
import { btn, input, label } from './adminStyles.js';

export function Frame({ app, children }) {
  return (
    <div className={`min-h-screen bg-[#0a0f0c] text-[#e7efe9] flex items-center justify-center px-4 py-10`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="w-full max-w-[400px] bg-[#131c17] border border-[#1f2b24] rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-2.5">
          <span aria-hidden="true" className="w-9 h-9 rounded-xl bg-emerald-500 text-[#052e1f] grid place-items-center font-extrabold text-[13px]">PL</span>
          <div><div className="font-extrabold">{app.name}</div><div className="text-[12px] text-[#8fa69a]">{app.host}</div></div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Login({ app }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await adminSignIn(email, password); } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Frame app={app}>
      <form onSubmit={submit} className="space-y-4">
        <div><h1 className="m-0 text-[22px] font-extrabold">Sign in</h1><p className="m-0 mt-1 text-[13.5px] text-[#8fa69a]">{app.who}</p></div>
        <div><label className={label} htmlFor="ae">Email</label><input id="ae" type="email" autoComplete="username" required className={input} value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className={label} htmlFor="ap">Password</label><input id="ap" type="password" autoComplete="current-password" required className={input} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {err && <Notice>{err}</Notice>}
        <button type="submit" className={`${btn.primary} w-full h-11`} disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </Frame>
  );
}

// 2-step sign-in: add an authenticator app the first time, then a code each time.
export function TwoStep({ app, onDone }) {
  const [state, setState] = useState(null);
  const [enroll, setEnroll] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    twoStepState().then(async (s) => {
      if (!alive) return;
      setState(s);
      if (!s.verified.length) {
        try { const e = await twoStepEnroll(app.name); if (alive) setEnroll(e); } catch (x) { if (alive) setErr(x.message); }
      }
    }).catch((x) => alive && setErr(x.message));
    return () => { alive = false; };
  }, [app]);
  const factorId = enroll?.factorId || state?.verified?.[0]?.id;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { await twoStepVerify(factorId, code); await onDone(); } catch (x) { setErr(x.message); setCode(''); } finally { setBusy(false); }
  };
  return (
    <Frame app={app}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <h1 className="m-0 text-[22px] font-extrabold">{enroll ? 'Set up 2-step sign-in' : '2-step sign-in'}</h1>
          <p className="m-0 mt-1 text-[13.5px] text-[#8fa69a]">{enroll
            ? `${app.why} Scan this with Google Authenticator or Microsoft Authenticator, then type the 6-digit code it shows.`
            : 'Type the 6-digit code from your authenticator app.'}</p>
        </div>
        {enroll?.qr && (
          <div className="space-y-2">
            <div className="bg-white rounded-xl p-3 w-fit mx-auto"><img src={enroll.qr} alt={`QR code to add ${app.name} to your authenticator app`} width="180" height="180" /></div>
            <p className="m-0 text-[12px] text-[#8fa69a] text-center break-all">Cannot scan? Type this key in the app: <b className="text-[#e7efe9]">{enroll.secret}</b></p>
          </div>
        )}
        {!state && !err && <Spinner label="Getting ready…" />}
        {(enroll || state?.verified?.length > 0) && (
          <div><label className={label} htmlFor="code">6-digit code</label>
            <input id="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required className={`${input} tracking-[0.4em] text-center text-lg`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></div>
        )}
        {err && <Notice>{err}</Notice>}
        <button type="submit" className={`${btn.primary} w-full h-11`} disabled={busy || code.length !== 6 || !factorId}>{busy ? 'Checking…' : 'Continue'}</button>
        <button type="button" className="w-full text-[13px] font-semibold text-[#8fa69a] hover:text-white bg-transparent border-0 cursor-pointer" onClick={() => adminSignOut()}>Sign out</button>
      </form>
    </Frame>
  );
}

export function NotOnTeam({ app }) {
  return (
    <Frame app={app}>
      <h1 className="m-0 text-[20px] font-extrabold">{app.no}</h1>
      <p className="m-0 text-[13.5px] text-[#8fa69a]">{app.ask}</p>
      <button type="button" className={`${btn.ghost} w-full`} onClick={() => adminSignOut()}>Sign out</button>
    </Frame>
  );
}
