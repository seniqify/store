// Calls: who called and was missed (first), and every call of the last days
// with its talk time and recording. A caller sees their own calls and their
// leads' calls; the database decides.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCrm } from './crmContext.js';
import { listCalls } from './crmService.js';
import { istDate, istInstant, addDays, istTime, shortDay, prettyPhone, secondsLabel, telHref } from './crmLogic.js';
import { callStatus, missedWaiting } from '../../shared/agentive.mjs';
import { PlayCall } from './CrmVoiceCall.jsx';
import { Icon, Spinner, Empty, Notice } from './ui.jsx';
import { btn, card } from './crmStyles.js';

const TABS = [['missed', 'Call back'], ['in', 'They called us'], ['out', 'We called'], ['all', 'All']];
const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days']];

export default function CrmCalls() {
  const { me, nameOf, path, voice } = useCrm();
  const [days, setDays] = useState(7);
  const [calls, setCalls] = useState(null);
  const [tab, setTab] = useState('missed');
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setErr('');
    try { setCalls(await listCalls(new Date(istInstant(addDays(istDate(), 1 - days))).toISOString())); }
    catch (e) { setErr(e.message); setCalls([]); }
  }, [days]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => clearInterval(t);
  }, [load]);

  const waiting = useMemo(() => missedWaiting(calls || []), [calls]);
  const shown = !calls ? [] : tab === 'missed' ? waiting : tab === 'all' ? calls : calls.filter((c) => c.direction === tab);
  const talk = (calls || []).reduce((n, c) => n + c.talk_sec, 0);
  const kpis = [
    ['Calls', (calls || []).length], ['Spoken to', (calls || []).filter((c) => c.talk_sec > 0).length],
    ['Talk time', talk ? secondsLabel(talk) : '0'], ['To call back', waiting.length],
  ];

  return (
    <div className="px-4 lg:px-7 py-5 space-y-4">
      <header className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px]"><h1 className="text-2xl font-extrabold">Calls</h1><p className="text-sm text-gray-500">{me.role === 'manager' ? 'Every call on the office number' : 'Your calls, and calls from your leads'}</p></div>
        <div className="flex gap-1.5" role="group" aria-label="Days">
          {RANGES.map(([n, label]) => (
            <button key={n} type="button" aria-pressed={days === n} onClick={() => { setCalls(null); setDays(n); }}
              className={`h-9 px-3 rounded-lg border text-[13px] font-bold ${days === n ? 'border-green-700 bg-green-50 text-green-900' : 'border-gray-200 bg-white text-gray-700'}`}>{label}</button>
          ))}
        </div>
      </header>
      {voice && !voice.on && <Notice kind="warn">Calling from the CRM is switched off. A manager switches it on in Settings › Calling.</Notice>}
      {err && <Notice>{err}</Notice>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {kpis.map(([label, v]) => (
          <div key={label} className={`${card} px-4 py-2.5`}>
            <div className="text-[11.5px] font-bold uppercase tracking-wide text-gray-500">{label}</div>
            <div className={`text-xl font-extrabold ${label === 'To call back' && v > 0 ? 'text-amber-700' : ''}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}
            className={`h-9 px-3.5 rounded-full border text-[13px] font-bold ${tab === k ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-700'}`}>
            {label}{k === 'missed' && waiting.length ? ` · ${waiting.length}` : ''}</button>
        ))}
      </div>
      {!calls ? <Spinner /> : !shown.length ? <div className={card}><Empty>{tab === 'missed' ? 'Nobody is waiting for a call back.' : 'No calls in these days.'}</Empty></div> : (
        <ul className={`${card} divide-y divide-gray-100 m-0 p-0 list-none`}>
          {shown.map((c) => {
            const s = callStatus(c);
            const missed = c.direction === 'in' && c.outcome === 'missed';
            const mine = Boolean(c.lead_id && c.sales_leads);
            const name = c.sales_leads?.shop_name || prettyPhone(c.phone || '') || 'Hidden number';
            return (
              <li key={c.id} className="px-4 py-3 flex flex-wrap items-center gap-3">
                <span aria-hidden="true" className={`w-9 h-9 rounded-full grid place-items-center shrink-0 ${missed ? 'bg-amber-100 text-amber-800' : c.talk_sec > 0 ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                  <Icon name={c.direction === 'in' ? 'callin' : 'callout'} size={16} /></span>
                <div className="flex-1 min-w-[190px]">
                  <div className="font-bold text-[14.5px]">{mine ? <Link to={path(`leads/${c.lead_id}`)} className="text-gray-900">{name}</Link> : name}</div>
                  <div className="text-[12.5px] text-gray-600">
                    {[c.direction === 'in' ? 'Called us' : 'We called', s.text, c.talk_sec > 0 ? secondsLabel(c.talk_sec) : '', c.handled_by || nameOf(c.staff_id)].filter(Boolean).join(' · ')}</div>
                </div>
                <span className="text-[12.5px] text-gray-500">{shortDay(istDate(Date.parse(c.started_at)))} {istTime(c.started_at)}</span>
                {c.has_recording && c.talk_sec > 0 && <PlayCall callId={c.id} />}
                {missed && tab === 'missed' && (mine
                  ? <Link to={path(`leads/${c.lead_id}`)} className={btn.smallGreen}><Icon name="phone" size={14} />Call back</Link>
                  : <a href={telHref(c.phone)} className={btn.small}><Icon name="phone" size={14} />Call</a>)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
