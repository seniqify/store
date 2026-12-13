// A manager marks a late start present when it was for work (a client visit,
// calls from their own phone...). The day becomes Present and is paid in full;
// the reason is kept, the person sees it, and Admin sees it in the CRM manager
// log. The database decides who may (sales_day_set): only the person's manager,
// never their own day, never a month whose salary is approved.
import { useState } from 'react';
import { setDay } from './crmService.js';
import { EXCUSE_REASONS } from './crmLogic.js';
import { btn, input } from './crmStyles.js';

export default function MarkPresent({ person, day, onDone, label = 'Mark present' }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const first = String(person?.name || '').split(' ')[0];
  const save = async () => {
    setBusy(true); setErr('');
    try { await setDay(person.user_id, day, 'present', why.trim()); setOpen(false); setWhy(''); await onDone?.(); }
    catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };
  if (!open) return <button type="button" className={btn.small} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <div className="w-full space-y-2 pt-1">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Why ${first} was late`}>
        {EXCUSE_REASONS.map((r) => (
          <button key={r} type="button" aria-pressed={why === r} onClick={() => setWhy(r)}
            className={`h-8 px-2.5 rounded-full border text-[12.5px] font-bold ${why === r ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-200 bg-white text-gray-700'}`}>{r}</button>
        ))}
      </div>
      <input aria-label={`Reason ${first} sees`} className={`${input} h-10`} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Or write why (kept, and the person sees it)" />
      {err && <p role="alert" className="m-0 text-[13px] text-red-700 font-semibold">{err}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn.smallGreen} disabled={busy || why.trim().length < 3} onClick={save}>{busy ? 'Saving…' : 'Mark present'}</button>
        <button type="button" className={btn.small} disabled={busy} onClick={() => { setOpen(false); setWhy(''); setErr(''); }}>Cancel</button>
      </div>
    </div>
  );
}
