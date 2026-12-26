// Windows of a shop that quotes: one date, writing down an event by hand, and
// moving one to another date.
import { useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { addDays, atIndia, dayLong, firstName, freeTeams, isLive, isShown, suggestAdvance, weekday, workText } from '../../../utils/booking';
import Month from '../../booking/Month';
import { Btn, Field, Pill, Problem, Sheet } from '../../booking/parts';
import { useBook } from './ctx';

const digits = (v, n = 7) => v.replace(/\D/g, '').slice(0, n);

export function DateSheet({ d, onClose }) {
  const { board, today, vars, event, rules, show, showQuote, setSheet } = useBook();
  const jobs = board.bookings.filter((b) => (isLive(b) || ['done', 'unpaid'].includes(b.st)) && atIndia(b.start).d === d);
  const asked = board.quotes.filter((q) => q.d === d && ['ask', 'sent', 'late'].includes(q.st));
  const free = freeTeams(board, d); const shut = rules.off.includes(weekday(d));
  const card = 'w-full text-left rounded-2xl border p-3.5 flex gap-3 items-center';
  return (
    <Sheet title={dayLong(d)} vars={vars} onClose={onClose}
      foot={d >= today && free ? <Btn className="flex-1" icon={Plus} onClick={() => setSheet({ k: 'event', d })}>{event ? 'Add an event on this date' : 'Add a job on this date'}</Btn> : null}>
      <ul className="space-y-2.5">
        {jobs.map((b) => <li key={b.id}><button type="button" onClick={() => { onClose(); show(b.id); }} className={`${card} border-gray-200`}><span className="flex-1 min-w-0"><b className="block text-[15.5px]">{b.name}, {workText(b)}</b><span className="text-[14px] text-gray-600">{[b.addr, b.worker?.name || 'No team yet'].filter(Boolean).join('. ')}</span></span><b>{formatINR(b.total)}</b></button></li>)}
        {asked.map((q) => <li key={q.id}><button type="button" onClick={() => { onClose(); showQuote(q.id); }} className={`${card} border-amber-300 bg-amber-50`}><FileText size={19} className="shrink-0" /><span className="flex-1 min-w-0"><b className="block text-[15.5px]">{q.name} {q.st === 'ask' ? 'asked for a price' : 'has your price'}</b><span className="text-[14px] text-gray-700">{q.service}</span></span></button></li>)}
      </ul>
      <p className={`${jobs.length || asked.length ? 'mt-3 ' : ''}text-[15px] text-gray-700`}>{d < today ? (jobs.length ? '' : 'Nothing on this date.') : `${shut ? 'You are closed on this day. ' : ''}${free === 0 ? 'All teams are booked. Customers see this date as booked.' : free === 1 ? '1 team is free on this date.' : `${free} teams are free on this date.`}`}</p>
    </Sheet>
  );
}

export function EventSheet({ d: first, onClose }) {
  const { board, book, today, vars, event, rules, services, run, show, wide } = useBook();
  const [d, setD] = useState(first || null);
  const [pick, setPick] = useState(!first);
  const [f, setF] = useState({ name: '', phone: '', title: '', service: '', price: '', adv: '', addr: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = (k, fix = (v) => v) => ({ value: f[k], onChange: (e) => setF((x) => ({ ...x, [k]: fix(e.target.value) })) });
  const price = Number(f.price) || 0; const adv = Number(f.adv) || 0;
  const ok = f.name.trim().length > 1 && f.title.trim().length > 1 && f.price !== '' && d && adv <= price && (!f.phone || /^[6-9]\d{9}$/.test(f.phone));
  async function save() {
    setBusy(true); setError('');
    try {
      const x = await book.event({ ...f, d, price, adv });
      onClose();
      run(async () => true, `Added for ${firstName(f.name)}. The date is locked.`);
      if (x.added) show(x.added);
    } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Sheet title={event ? 'Add an event' : 'Add a job'} vars={vars} onClose={onClose} foot={<Btn className="flex-1" busy={busy} disabled={!ok} onClick={save}>Save booking</Btn>}>
      <div className="space-y-4">
        <Problem>{error}</Problem>
        <div>
          <div className="flex items-center"><p className="flex-1 text-[15px]">Date: <b>{d ? dayLong(d) : 'choose one'}</b></p>{pick ? null : <button type="button" onClick={() => setPick(true)} className="min-h-[40px] text-[14.5px] font-bold text-[var(--tx)]">Change</button>}</div>
          {pick ? <div className="mt-2"><FreeDays value={d} onPick={(x) => { setD(x); setPick(false); }} /></div> : null}
        </div>
        <Field id="e-n" label="Customer name" maxLength={60} {...input('name')} />
        <Field id="e-p" label="WhatsApp number (optional)" inputMode="numeric" placeholder="10 digits" {...input('phone', (v) => v.replace(/\D/g, '').slice(-10))} />
        <div>
          <Field id="e-t" label="What to do" maxLength={80} placeholder={event ? 'For example: haldi swing and seating' : 'For example: painting, 2 rooms'} {...input('title')} />
          <div className="mt-2 flex flex-wrap gap-2">{services.filter((s) => s.name && isShown(s)).slice(0, 8).map((s) => { const id = String(s.id); return <Pill key={id} on={f.service === id} onClick={() => setF((x) => (x.service === id ? { ...x, service: '' } : { ...x, service: id, title: s.name }))}>{s.name}</Pill>; })}</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field id="e-r" label="Price in ₹" inputMode="numeric" {...input('price', digits)} />
          <Field id="e-a" label="Advance (optional)" inputMode="numeric" placeholder={price ? formatINR(suggestAdvance(price)) : '₹0'} {...input('adv', digits)} />
        </div>
        {adv > price ? <p className="text-[14px] text-red-700">The advance is more than the price.</p> : null}
        <Field id="e-w" label={rules.event ? 'Hall or home' : 'Address'} maxLength={300} {...input('addr')} />
        {wide || board.team.length < 2 ? null : <p className="text-[14px] text-gray-700">A free team gets it. You can change the team later.</p>}
        {today === d ? <p className="text-[14px] text-gray-700">This is today.</p> : null}
      </div>
    </Sheet>
  );
}

/** Dates with a free team; `skip` is a booking that is being moved. */
export function FreeDays({ value, onPick, skip = null }) {
  const { board, today, rules } = useBook();
  const seen = skip ? { ...board, bookings: board.bookings.filter((b) => b.id !== skip) } : board;
  return (
    <Month today={today} value={value} onPick={onPick} last={addDays(today, 365)} look={(d) => {
      if (d < today) return { off: true, cls: 'text-gray-500' };
      const n = freeTeams(seen, d);
      if (!n) return { t: 'Full', off: true, cls: 'text-gray-500' };
      return rules.off.includes(weekday(d)) ? { t: 'Closed', cls: 'bg-gray-50 text-gray-700 hover:bg-gray-100' } : { t: n < board.team.length ? `${n} left` : '', cls: 'hover:bg-gray-100' };
    }} />
  );
}

export function MoveDaySheet({ b, onClose }) {
  const { book, vars, run, today } = useBook();
  const now = atIndia(b.start);
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save() {
    setBusy(true); setError('');
    try { await book.set(b.id, 'move', { d, m: now.m }); onClose(); run(async () => true, `Moved to ${dayLong(d)}. Tell ${firstName(b.name)} on WhatsApp.`); } catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <Sheet title={`New date for ${firstName(b.name)}`} vars={vars} onClose={onClose} foot={<Btn className="flex-1" busy={busy} disabled={!d || d === now.d} onClick={save}>{d && d !== now.d ? `Move to ${dayLong(d)}` : 'Pick a date'}</Btn>}>
      <p className="text-[15px] text-gray-700 mb-4">{workText(b)}. Now: <b className="text-gray-900">{dayLong(now.d)}</b></p>
      {error ? <div className="mb-4"><Problem>{error}</Problem></div> : null}
      <FreeDays value={d || (now.d >= today ? now.d : null)} onPick={setD} skip={b.id} />
    </Sheet>
  );
}
