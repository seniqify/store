// Windows over the dashboard: write down a booking (a phone call, a walk-in) or a
// break, and move a booking to another time.
import { useState } from 'react';
import { canDo, dayName, durText, firstName, isShown, priceKind, serviceMins, timeText, whenText, workText } from '../../../utils/booking';
import { Btn, Field, Pill, Problem, Sheet, TimePicker } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useBook } from './ctx';

const Label = ({ children }) => <p className="text-[13.5px] font-bold text-gray-800 mb-1.5">{children}</p>;
const toMins = (v) => { const [h, m] = String(v).split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };

/** Free times of the calendar, or any day and time the owner types. */
function When({ ids, worker, token, value, onChange, taken }) {
  const { slug, rules, today } = useBook();
  const [own, setOwn] = useState(false);
  const [d, setD] = useState(value?.d || today);
  const [t, setT] = useState('');
  const type = (nd, nt) => { setD(nd); setT(nt); const m = toMins(nt); onChange(nd && m !== null ? { d: nd, m } : null); };
  return (
    <div>
      {own ? (
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="w-d" className="block text-[13.5px] font-bold mb-1.5">Day</label><input id="w-d" type="date" value={d} onChange={(e) => type(e.target.value, t)} className={inputCls} /></div>
          <div><label htmlFor="w-t" className="block text-[13.5px] font-bold mb-1.5">Time</label><input id="w-t" type="time" value={t} onChange={(e) => type(d, e.target.value)} className={inputCls} /></div>
        </div>
      ) : <TimePicker slug={slug} ids={ids} worker={worker} token={token} value={value} onChange={onChange} ahead={rules.ahead} again={taken} />}
      <button type="button" onClick={() => { setOwn(!own); onChange(null); }} className="mt-3 min-h-[40px] text-[14.5px] font-bold text-[var(--tx)]">{own ? 'Show the free times' : 'Write another time'}</button>
    </div>
  );
}

export function AddSheet({ at, onClose }) {
  const { services, rules, board, book, vars, run, show, today, setDay } = useBook();
  const visit = rules.mode === 'visit';
  const spot = at.worker && at.m !== undefined;            // an empty hour of the calendar was tapped
  const who = board.team.find((w) => w.id === at.worker);
  const [brk, setBrk] = useState(false);
  const [mins, setMins] = useState(60);
  const [f, setF] = useState({ name: '', phone: '', addr: '', note: '' });
  const [ids, setIds] = useState([]);
  const [when, setWhen] = useState(spot ? { d: at.d, m: at.m } : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState(0);
  const input = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: k === 'phone' ? e.target.value.replace(/\D/g, '').slice(-10) : e.target.value }) });
  const list = services.filter((s) => s.name && isShown(s) && priceKind(s) !== 'q' && (!spot || canDo(who, [String(s.id)])));
  const ok = brk ? spot : f.name.trim().length > 1 && ids.length && when && (!f.phone || /^[6-9]\d{9}$/.test(f.phone));
  async function save() {
    setBusy(true); setError('');
    try {
      const x = await book.add(brk ? 'break' : 'booking', brk ? { worker: at.worker, d: at.d, m: at.m, mins, note: f.note } : { ...f, ids, ...when, worker: at.worker || null });
      onClose();
      setDay(brk ? at.d : when.d);
      run(async () => true, brk ? 'Break added. Nobody can book this time.' : `Booking added for ${firstName(f.name)}.`);
      if (x.added && !spot) show(x.added);
    } catch (e) { setError(e.message); setTaken((n) => n + 1); setBusy(false); }
  }
  return (
    <Sheet title={brk ? 'Add a break' : 'Add a booking'} vars={vars} onClose={onClose}
      foot={<Btn className="flex-1" busy={busy} disabled={!ok} onClick={save}>{brk ? `Add a break of ${durText(mins)}` : 'Save booking'}</Btn>}>
      <div className="space-y-4">
        <Problem>{error}</Problem>
        {spot ? (
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-gray-100 p-1">
            {[[false, 'Booking'], [true, 'Break']].map(([v, l]) => <button key={l} type="button" aria-pressed={brk === v} onClick={() => setBrk(v)} className={cx('h-10 rounded-lg text-[14.5px] font-bold', brk === v && 'bg-white shadow')}>{l}</button>)}
          </div>
        ) : null}
        {spot ? <p className="text-[16px]"><b>{who?.name}</b>, {dayName(at.d, today)} at {timeText(at.m)}</p> : null}
        {brk ? (
          <>
            <div><Label>How long?</Label><div className="flex flex-wrap gap-2">{[30, 60, 90, 120, 240].map((m) => <Pill key={m} on={mins === m} onClick={() => setMins(m)}>{durText(m)}</Pill>)}</div></div>
            <Field id="a-w" label="What for? (optional)" maxLength={40} placeholder="Lunch" {...input('note')} />
          </>
        ) : (
          <>
            <Field id="a-n" label="Customer name" maxLength={60} {...input('name')} />
            <Field id="a-p" label="WhatsApp number (optional)" inputMode="numeric" placeholder="10 digits" {...input('phone')} />
            {visit ? <Field id="a-a" label="Address" area maxLength={300} {...input('addr')} /> : null}
            <div>
              <Label>Work</Label>
              {list.length ? <div className="flex flex-wrap gap-2">{list.map((s) => { const id = String(s.id); const on = ids.includes(id); return <Pill key={id} on={on} onClick={() => { setIds(on ? ids.filter((i) => i !== id) : [...ids, id]); if (!spot) setWhen(null); }}>{s.name}</Pill>; })}</div>
                : <p className="text-[15px] text-gray-700">Add a service with a price first, in Services.</p>}
              {ids.length ? <p className="mt-2 text-[14px] text-gray-700">Takes {durText(services.filter((s) => ids.includes(String(s.id))).reduce((a, s) => a + serviceMins(s), 0))}</p> : null}
            </div>
            {!spot && ids.length ? <div><Label>When</Label><When key={ids.join()} ids={ids} worker={at.worker || null} value={when} onChange={setWhen} taken={taken} /></div> : null}
            <Field id="a-o" label="Note (optional)" maxLength={300} {...input('note')} />
          </>
        )}
      </div>
    </Sheet>
  );
}

export function MoveSheet({ id, onClose }) {
  const { board, book, vars, run, today } = useBook();
  const b = board.bookings.find((x) => x.id === id);
  const [when, setWhen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [taken, setTaken] = useState(0);
  if (!b) return null;
  async function save() {
    setBusy(true); setError('');
    // The same person if they are free then, else whoever is.
    try {
      const one = b.worker?.id;
      try { await book.set(b.id, 'move', { ...when, worker: one }); } catch (e) {
        const other = e.code === 'P0001' && board.team.find((w) => w.id !== one && canDo(w, b.lines.map((l) => String(l.id))) && !(w.off || []).includes(when.d));
        if (!other || b.asked) throw e;
        await book.set(b.id, 'move', { ...when, worker: other.id });
      }
      onClose();
      run(async () => true, `Moved to ${dayName(when.d, today)}, ${timeText(when.m)}. Tell ${firstName(b.name)} on WhatsApp.`);
    } catch (e) { setError(e.message); setTaken((n) => n + 1); setBusy(false); }
  }
  return (
    <Sheet title={`New time for ${firstName(b.name)}`} vars={vars} onClose={onClose}
      foot={<Btn className="flex-1" busy={busy} disabled={!when} onClick={save}>{when ? `Move to ${dayName(when.d, today)}, ${timeText(when.m)}` : 'Pick a time'}</Btn>}>
      <p className="text-[15px] text-gray-700 mb-4">{workText(b)}. Now: <b className="text-gray-900">{whenText(b.start, today)}</b></p>
      {error ? <div className="mb-4"><Problem>{error}</Problem></div> : null}
      <When ids={b.lines.map((l) => String(l.id))} worker={b.asked ? b.worker?.id : null} token={b.token} value={when} onChange={setWhen} taken={taken} />
    </Sheet>
  );
}
