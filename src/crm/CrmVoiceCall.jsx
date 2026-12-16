// Calling from the CRM through Agentive. useLeadCall keeps one lead's phone
// call; CallButton rings the person's own phone first, then the lead, and
// CallStrip shows where the call is. When calling is off, when the person is
// not matched to the phone system, or when the lead came from a list (no cold
// calls), the button is the plain phone link it always was.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useCrm } from './crmContext.js';
import { startVoiceCall, checkVoiceCall, getCall, listLeadCalls, markCallOk, playVoiceCall } from './crmService.js';
import { prettyPhone, telHref, secondsLabel } from './crmLogic.js';
import { callRule, callStatus, resultFor, worthSaving } from '../../shared/agentive.mjs';
import { startCallTimer } from './crmCallTimer.js';
import { Icon, Notice } from './ui.jsx';
import { btn } from './crmStyles.js';

const POLL_MS = 2500;

/** My phone call on this lead: the live one, or the last one whose result is not saved yet. */
export function useLeadCall(lead) {
  const { me, voice } = useCrm();
  const id = lead?.id;
  const on = Boolean(voice?.on && voice?.me);
  const [call, setCall] = useState(null);
  const [err, setErr] = useState('');
  const [starting, setStarting] = useState(false);
  const polls = useRef(0);

  // Coming back to a lead in the middle of a call, or before saving its result.
  useEffect(() => {
    setCall(null); setErr('');
    if (!on || !id) return undefined;
    let alive = true;
    listLeadCalls(id).then((xs) => {
      const c = xs.find((x) => x.staff_id === me.user_id && !x.activity_id && Date.parse(x.started_at) > Date.now() - 2 * 3600000);
      if (alive && c && (c.state !== 'ended' || worthSaving(c))) setCall((was) => was || c);
    });
    return () => { alive = false; };
  }, [id, on, me.user_id]);

  const live = Boolean(call) && call.state !== 'ended';
  const callId = call?.id;
  useEffect(() => {
    if (!live || !callId) return undefined;
    let alive = true;
    polls.current = 0;
    const t = setInterval(async () => {
      polls.current += 1;
      // Our own copy moves with Agentive's events; every fourth look asks the phone system itself.
      const c = polls.current % 4 === 0 ? await checkVoiceCall(callId).catch(() => null) : await getCall(callId);
      if (alive && c) setCall((was) => (was?.id === c.id ? c : was));
    }, POLL_MS);
    return () => { alive = false; clearInterval(t); };
  }, [live, callId]);

  const start = useCallback(async () => {
    setErr(''); setStarting(true);
    try { setCall(await startVoiceCall(id)); } catch (e) { setErr(e.message); } finally { setStarting(false); }
  }, [id]);
  const clear = useCallback(() => { setCall(null); setErr(''); }, []);
  const done = call && !live && worthSaving(call) ? call : null;
  return { on, call, live, err, starting, start, clear, done, talkSecs: done && done.talk_sec > 0 ? done.talk_sec : null, suggest: resultFor(done) };
}

function Talking({ since }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((now - Date.parse(since)) / 1000));
  return <b>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b>;
}

const TONE = {
  wait: 'bg-amber-50 border-amber-200 text-amber-900', live: 'bg-green-50 border-green-200 text-green-900',
  ok: 'bg-gray-50 border-gray-200 text-gray-800', bad: 'bg-gray-50 border-gray-200 text-gray-800',
};

/** Where the call is, what went wrong, and "they asked us to call". Sits under the buttons. */
export function CallStrip({ lead, vc, onOk }) {
  const [busy, setBusy] = useState(false);
  const [okErr, setOkErr] = useState('');
  if (!vc.on) return null;
  const rule = callRule(lead);
  const own = <a href={telHref(lead.phone)} onClick={() => startCallTimer(lead.id)} className="font-bold underline">Use my own phone</a>;
  if (rule === 'no') return <p className="text-[12.5px] text-gray-500">This lead came from a list. Agentive allows no cold calls, so Call uses your own phone here.</p>;
  if (rule === 'ask') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 space-y-2 text-[13.5px] text-amber-900">
        <p className="m-0"><b>Did they ask us to call, or agree to it?</b> The office number is only for people who did.</p>
        {okErr && <Notice>{okErr}</Notice>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={btn.small} disabled={busy} onClick={async () => {
            setBusy(true); setOkErr('');
            try { await markCallOk(lead.id); await onOk?.(); } catch (e) { setOkErr(e.message); } finally { setBusy(false); }
          }}><Icon name="check" size={14} />Yes, they asked</button>
          {own}
        </div>
      </div>
    );
  }
  if (vc.err) return <Notice>{vc.err} {own}</Notice>;
  if (!vc.call) return null;
  const s = callStatus(vc.call);
  return (
    <div role="status" className={`rounded-xl border px-3 py-2.5 text-[13.5px] flex flex-wrap items-center gap-2 ${TONE[s.tone]}`}>
      {s.live && <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full ${s.tone === 'live' ? 'bg-green-600' : 'bg-amber-500'} animate-pulse`} />}
      <span className="flex-1 min-w-[180px]">
        {s.text}
        {s.tone === 'live' && vc.call.answered_at ? <> · <Talking since={vc.call.answered_at} /></> : vc.talkSecs ? <> · <b>{secondsLabel(vc.talkSecs)}</b></> : null}
        {vc.done ? '. Save how it went below.' : ''}
      </span>
      {!s.live && <button type="button" aria-label="Close" onClick={vc.clear} className="w-8 h-8 grid place-items-center rounded-lg"><Icon name="x" size={15} /></button>}
    </div>
  );
}

/** The Call button: through Agentive when it can, else the phone link. */
export function CallButton({ lead, vc, className = btn.primary, label = 'Call', size = 18 }) {
  const rule = vc.on ? callRule(lead) : 'off';
  if (rule === 'off' || rule === 'no') {
    return <a href={telHref(lead.phone)} onClick={() => startCallTimer(lead.id)} className={className}><Icon name="phone" size={size} />{label}</a>;
  }
  return (
    <button type="button" className={className} disabled={rule === 'ask' || vc.starting || vc.live} onClick={vc.start} title={`Call ${prettyPhone(lead.phone)} from the office number`}>
      <Icon name="phone" size={size} />{vc.starting ? 'Starting…' : vc.live ? 'On a call' : label}
    </button>
  );
}

/** Play a call's recording. The link lasts 10 minutes, so it is asked for on tap. */
export function PlayCall({ callId }) {
  const [url, setUrl] = useState('');
  const [state, setState] = useState('');   // '' | 'busy' | error text
  if (url) {
    return <audio controls autoPlay src={url} aria-label="Call recording" className="h-9 w-full max-w-[280px]"
      onError={() => { setUrl(''); setState('The recording could not be played. Tap Play again.'); }} />;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" className={btn.small} disabled={state === 'busy'} onClick={async () => {
        setState('busy');
        try {
          let r = await playVoiceCall(callId);
          for (let i = 0; i < 4 && !r.ready; i++) {
            await new Promise((done) => setTimeout(done, 2500));
            r = await playVoiceCall(callId);
          }
          setUrl(r.url); setState('');
        } catch (e) { setState(e.message); }
      }}><Icon name="play" size={13} />{state === 'busy' ? 'Opening…' : 'Play'}</button>
      {state && state !== 'busy' && <span className="text-[12px] text-red-700">{state}</span>}
    </span>
  );
}
