// Above Customers: who is due again. The shop sets "needed again after" on a
// service; svc_due finds everybody whose last time is that long ago.
import { useCallback, useEffect, useState } from 'react';
import { Check, MessageCircle, Plus, Send } from 'lucide-react';
import { atIndia, dueMessage, firstName, messageReady, monthShort, dayNum, priceKind, waTo } from '../../../utils/booking';
import { svcDue, svcDueSend, svcDueSent, svcMsgInfo } from '../../../utils/bookingService';
import { Btn, Card, Face, Field, Pill, Problem, Sheet, Switch } from '../../booking/parts';
import { inputCls } from '../../booking/ui';
import { useBook } from './ctx';

export default function DueCards() {
  const { slug, pin, services, shopName, pageUrl, go, say, parts, config, onSaveWith, vars, locked } = useBook();
  const [due, setDue] = useState(null);
  const [sent, setSent] = useState(() => new Set());
  const [all, setAll] = useState('');
  const [adding, setAdding] = useState(false);
  const [info, setInfo] = useState(null);             // Coins, and whether WhatsApp approved the words
  const [ask, setAsk] = useState(null);               // the service whose people get a reminder now
  const [busy, setBusy] = useState(false);
  const back = parts.back;
  const load = useCallback(() => svcDue(slug, pin).then((d) => setDue(Array.isArray(d) ? d : []), () => setDue([])), [slug, pin]);
  useEffect(() => { if (back) { load(); svcMsgInfo(slug, pin).then(setInfo, () => {}); } }, [load, back, slug, pin]);
  const ready = info ? messageReady(info, 'due', config.booking?.msg?.lang || 'en') !== 'no' : false;
  const auto = Boolean(config.booking?.msg?.due);
  async function sendAll() {
    setBusy(true);
    try {
      const r = await svcDueSend(slug, pin, ask.id);
      if (r.ok) { say(r.sent === 1 ? '1 reminder is going now.' : `${r.sent} reminders are going now.`); setAsk(null); await load(); } else if (r.why === 'coins') { say(`This needs ${r.need} Coins, you have ${r.have}. Add Coins in WhatsApp.`, true); setAsk(null); } else { say(r.why === 'template' ? 'WhatsApp has not approved these words yet. Send them one by one for now.' : 'Nobody can get this reminder now.', true); setAsk(null); }
    } catch (e) { say(e.message, true); }
    setBusy(false);
  }
  const on = services.some((s) => Number(s.again) > 0);
  // WhatsApp opens from the link itself; the database notes it, so the same
  // person is not shown again for 30 days.
  const note = (s, p) => { setSent((x) => new Set(x).add(`${s.id}|${p.phone}`)); svcDueSent(slug, pin, p.phone, s.id).catch(() => say('This reminder could not be noted. They may show again.', true)); };
  if (!back || due === null) return null;
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[200px]"><h2 className="text-[18px] font-extrabold leading-tight">Time to call them back</h2>
          <p className="text-[14px] text-gray-700 mt-0.5">{!on ? 'Set "Needed again after" on a service, and customers who are due show here.' : due.length ? 'One tap opens WhatsApp with the message ready.' : 'Nobody is due this week.'}</p></div>
        {on ? <Btn kind="line" size="sm" icon={Plus} onClick={() => setAdding(true)}>Old customer</Btn> : <Btn kind="line" size="sm" onClick={() => go('products')}>Open Services</Btn>}
      </div>
      {due.length ? (
        <div className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          {due.map((s) => (
            <Card key={s.id} className="overflow-hidden">
              <div className="p-5 text-white" style={{ background: 'linear-gradient(135deg,var(--bt),var(--deep))' }}><p className="text-[36px] font-extrabold leading-none">{s.people.length}</p><p className="mt-1.5 text-[16.5px] font-bold">{s.name}</p><p className="text-[14px] text-white/90">needed again after {s.months === 1 ? '1 month' : s.months === 12 ? '1 year' : `${s.months} months`}</p></div>
              <ul className="px-5 py-2 divide-y divide-gray-100">
                {(all === s.id ? s.people : s.people.slice(0, 5)).map((p) => {
                  const d = atIndia(p.last).d; const done = sent.has(`${s.id}|${p.phone}`);
                  return <li key={p.phone} className="py-2.5 flex items-center gap-3"><Face name={p.name} size={36} /><span className="flex-1 min-w-0"><b className="block text-[15px] truncate">{p.name}</b><span className="text-[13.5px] text-gray-600">last {dayNum(d)} {monthShort(d)} {d.slice(0, 4)}</span></span>
                    {done ? <span className="inline-flex items-center gap-1 text-[14px] font-bold text-emerald-700"><Check size={16} />Opened</span> : <Btn size="sm" icon={MessageCircle} href={waTo(p.phone, dueMessage(p, s, shopName, pageUrl))} onClick={() => note(s, p)}>Remind</Btn>}</li>;
                })}
              </ul>
              {ready && s.people.length > 1 ? <div className="px-5 pb-4 pt-1"><Btn icon={Send} className="w-full" onClick={() => setAsk(s)}>Send a reminder to {s.people.length}</Btn></div> : null}
              {s.people.length > 5 && all !== s.id ? <button type="button" onClick={() => setAll(s.id)} className="w-full min-h-[44px] border-t border-gray-100 text-[14.5px] font-bold text-[var(--tx)]">Show all {s.people.length}</button> : null}
            </Card>
          ))}
        </div>
      ) : null}
      {on ? (
        <Card className="mt-3.5 px-5 py-3 flex items-center gap-3">
          <div className="flex-1"><p className="text-[15.5px] font-bold">Send these by themselves</p><p className="text-[14px] text-gray-700">On the day the next service is due, 3 Coins each.{info && !ready ? ' Starts when WhatsApp approves the words.' : ''}</p></div>
          <Switch on={auto} disabled={busy || locked} label="Send reminders by themselves" onClick={async () => { setBusy(true); if (await onSaveWith({ booking: { ...config.booking, msg: { ...(config.booking?.msg || {}), due: !auto } } })) say(auto ? 'Switched off.' : 'Switched on.'); setBusy(false); }} />
        </Card>
      ) : null}
      {ask ? (
        <Sheet title={`Send a reminder to ${ask.people.length}`} vars={vars} onClose={() => setAsk(null)} foot={<><Btn kind="line" onClick={() => setAsk(null)}>Not now</Btn><Btn className="flex-1" busy={busy} onClick={sendAll}>Send, {Math.min(100, ask.people.length) * 3} Coins</Btn></>}>
          <p className="text-[15.5px]">Everyone who is due for <b>{ask.name}</b> gets one WhatsApp message with a button to choose a time. It costs 3 Coins each. You have {info?.coins ?? 0} Coins.</p>
          <p className="mt-2 text-[14px] text-gray-700">Nobody gets it twice in 30 days.</p>
        </Sheet>
      ) : null}
      {adding ? <OldSheet onClose={() => setAdding(false)} onSaved={load} /> : null}
    </div>
  );
}

/** A customer from before PocketLink, so their next reminder comes too. */
function OldSheet({ onClose, onSaved }) {
  const { services, vars, book, say, today } = useBook();
  const [f, setF] = useState({ name: '', phone: '' });
  const [ids, setIds] = useState([]);
  const [d, setD] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const list = services.filter((s) => Number(s.again) > 0 && priceKind(s) !== 'q');
  async function save() {
    setBusy(true); setError('');
    try { await book.add('old', { ...f, ids, d, m: 720 }); say(`${firstName(f.name)} saved.`); onSaved(); onClose(); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Sheet title="Add an old customer" vars={vars} onClose={onClose} foot={<Btn className="flex-1" busy={busy} disabled={f.name.trim().length < 2 || !/^[6-9]\d{9}$/.test(f.phone) || !ids.length || !d} onClick={save}>Save</Btn>}>
      <div className="space-y-4">
        <Problem>{error}</Problem>
        <p className="text-[15px] text-gray-700">You will be reminded when their next service is due.</p>
        <Field id="o-n" label="Name" maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Field id="o-p" label="WhatsApp number" inputMode="numeric" placeholder="10 digits" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '').slice(-10) })} />
        <div><p className="text-[13.5px] font-bold text-gray-800 mb-1.5">What was done?</p><div className="flex flex-wrap gap-2">{list.map((s) => { const id = String(s.id); const on = ids.includes(id); return <Pill key={id} on={on} onClick={() => setIds(on ? ids.filter((x) => x !== id) : [...ids, id])}>{s.name}</Pill>; })}</div></div>
        <div><label htmlFor="o-d" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">When, last time?</label><input id="o-d" type="date" max={today} value={d} onChange={(e) => setD(e.target.value)} className={inputCls} /></div>
      </div>
    </Sheet>
  );
}
