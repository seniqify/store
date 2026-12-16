// Settings › Calling: switch calling on, and match each person in Agentive to
// the same person in the CRM (by email, or by hand when the emails differ).
import { useCallback, useEffect, useState } from 'react';
import { useCrm } from './crmContext.js';
import { voiceSetup, voiceMatch, voiceCatchUp, saveSetting } from './crmService.js';
import { matchMembers } from '../../shared/agentive.mjs';
import { Icon, Notice, Spinner } from './ui.jsx';
import { btn, input } from './crmStyles.js';

export default function CrmVoiceSettings() {
  const { allStaff, refreshStaff, settings, refreshSettings, refreshVoice } = useCrm();
  const on = settings?.voice?.on === true;
  const [acc, setAcc] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr('');
    try { setAcc(await voiceSetup()); } catch (e) { setErr(e.message); setAcc({ members: [] }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const people = allStaff.filter((s) => s.active && !s.deleted_at);
  const rows = matchMembers(acc?.members, people);
  const saved = rows.filter((r) => r.how === 'saved').length;
  const byMail = rows.filter((r) => r.how === 'email');
  const run = async (fn, text) => {
    setBusy(true); setMsg(null);
    try {
      const t = await fn();
      await Promise.all([refreshStaff(), refreshSettings(), refreshVoice()]);
      setMsg({ kind: 'ok', text: typeof t === 'string' ? t : text });
    } catch (e) { setMsg({ kind: 'error', text: e.message }); } finally { setBusy(false); }
  };

  if (!acc) return <Spinner />;
  const checks = [
    [acc.click_to_call, 'Agentive is connected and Click to call is on', 'Click to call is not on for the Agentive account. Ask Agentive to switch it on'],
    [acc.webhook, 'Incoming calls reach the CRM', 'Incoming calls do not reach the CRM yet: the webhook is not set up'],
    [saved > 0, `${saved} ${saved === 1 ? 'person' : 'people'} can call from the CRM`, 'Nobody is matched yet, so nobody can call'],
  ];
  return (
    <div className="space-y-3">
      {err ? <Notice>{err}</Notice> : (
        <ul className="m-0 p-0 list-none space-y-1.5 text-[14px]">
          {checks.map(([good, yes, no]) => (
            <li key={no} className="flex items-start gap-2">
              <span aria-hidden="true" className={`mt-0.5 w-5 h-5 rounded-full grid place-items-center shrink-0 ${good ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}><Icon name={good ? 'check' : 'x'} size={12} /></span>
              <span>{good ? yes : no}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && (
        <div className="space-y-2">
          <p className="text-[13px] font-bold text-gray-700">Who is who</p>
          {rows.map(({ member: m, user_id, how }) => (
            <div key={m.id} className="grid sm:grid-cols-2 gap-2 items-center rounded-xl border border-gray-200 p-3">
              <div className="min-w-0">
                <div className="font-bold text-[14px] truncate">{m.name}</div>
                <div className="text-[12.5px] text-gray-500 truncate">{m.email} · in Agentive{m.can_call ? '' : ' · cannot make calls yet'}</div>
              </div>
              <select aria-label={`${m.name} in the CRM`} className={input} disabled={busy} value={how === 'saved' ? user_id : ''}
                onChange={(e) => run(() => voiceMatch(m.id, e.target.value), e.target.value ? 'Matched.' : 'Removed.')}>
                <option value="">{how === 'email' ? `Same email: ${people.find((p) => p.user_id === user_id)?.name}` : 'Pick the person in the CRM'}</option>
                {people.map((p) => <option key={p.user_id} value={p.user_id}>{p.name}</option>)}
              </select>
            </div>
          ))}
          {byMail.length > 0 && (
            <button type="button" className={btn.small} disabled={busy}
              onClick={() => run(async () => { for (const r of byMail) await voiceMatch(r.member.id, r.user_id); }, 'Matched by email.')}>
              <Icon name="check" size={14} />Match {byMail.length} by email</button>
          )}
          <p className="text-[12.5px] text-gray-500">Missing someone? Add them in Agentive › Team Members first. Each one uses a seat there.</p>
        </div>
      )}
      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={on ? btn.ghost : btn.primary} disabled={busy || (!on && (!acc.click_to_call || !saved))}
          onClick={() => run(() => saveSetting('voice', { on: !on }), on ? 'Calling is off. Call buttons use each person’s own phone again.' : 'Calling is on.')}>
          {on ? 'Switch calling off' : 'Switch calling on'}</button>
        <button type="button" className={btn.ghost} disabled={busy || !acc.click_to_call}
          onClick={() => run(async () => { const r = await voiceCatchUp(14); return `Read ${r.calls} calls from the last 14 days. New leads: ${r.leads}.`; })}>
          Bring in the last 14 days of calls</button>
      </div>
      <p className="text-[12.5px] text-gray-500">Agentive’s rule: no cold calls, not even by hand. Call works for sign-ups, ad and website leads, people who called us and paid shops. Leads the team added need “they asked us to call” ticked once. Imported lists always use the person’s own phone.</p>
    </div>
  );
}
