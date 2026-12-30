// Activities: who comes at what time, how many seats are left, and stopping one
// for the day (rain). Guests take seats from their room page.
import { useState } from 'react';
import { Check, UserPlus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { addDays, dayNear, dayText, firstName, many, people, tmText } from '../../../utils/stay';
import { STOP_WHY, seatsLeft, seatsOf } from '../../../utils/resort';
import { Btn, Card, Field, Pill, Sheet, Spinner } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useDesk, whoArgs } from './ctx';
import { Note, Pills, Stepper, Sub } from './pieces';
import { Days, Off } from './SpaTab';
import { Who } from './Who';

function Activity({ a, day }) {
  const { team, today, openSheet, teamDo, me } = useDesk();
  const [busy, setBusy] = useState('');
  const stop = team.stops.find((x) => x.item === a.id && x.d === day);
  const came = async (s) => {
    if (!s.b && s.price > 0) { openSheet({ k: 'serv', sid: s.id }); return; }        // pays here: open it
    setBusy(s.id); await teamDo(`act.${s.st === 'done' ? 'undone' : 'done'}`, { id: s.id }, s.st === 'done' ? `${firstName(s.name)} has not come yet.` : `${firstName(s.name)} has come.`); setBusy('');
  };
  const any = a.times.some((m) => seatsOf(team.serv, a.id, day, m).length);
  return (
    <Card className="overflow-hidden flex flex-col">
      {a.photo ? <img src={a.photo} alt="" loading="lazy" className="w-full h-[150px] object-cover" /> : null}
      <div className="p-5 flex-1 flex flex-col">
        <h2 className="text-[17px] font-extrabold leading-snug">{a.t}</h2>
        <p className="text-[14px] text-gray-600">{a.price ? `${formatINR(a.price)} a person` : 'Free'}, {many(a.seats, 'seat')} each time{a.on ? '' : '. Switched off for guests'}</p>
        {stop ? (
          <>
            <div className="mt-3"><Note warn>Stopped{stop.why ? `: ${stop.why.toLowerCase()}` : ''}. Guests who had a seat see it on their page, and the money is off their bill.</Note></div>
            <Btn kind="line" className="mt-3 w-full" busy={busy === 'open'} onClick={async () => { setBusy('open'); await teamDo('act.open', { item: a.id, day }, `${a.t} takes place again. Guests can book.`); setBusy(''); }}>Start again</Btn>
          </>
        ) : (
          <>
            <ul className="mt-2 flex-1">{a.times.map((m) => { const list = seatsOf(team.serv, a.id, day, m); const n = list.reduce((x, s) => x + s.n, 0); const over = day === today && m <= team.min;
              return (
                <li key={m} className={cx('py-3 border-t border-gray-100 first:border-0', over && !list.length && 'opacity-60')}>
                  <div className="flex items-center gap-3"><b className="w-[74px] text-[14.5px] tabular-nums">{tmText(m)}</b><span className="flex-1 h-2 rounded-full bg-gray-200 overflow-hidden" aria-hidden="true"><i className="block h-full rounded-full bg-[var(--bt)]" style={{ width: `${Math.min(100, (n / a.seats) * 100)}%` }} /></span><span className="text-[13.5px] text-gray-700 tabular-nums">{n} of {a.seats}</span></div>
                  {list.length ? <div className="mt-2 flex flex-wrap gap-1.5">{list.map((s) => <button key={s.id} type="button" disabled={busy === s.id} aria-pressed={s.st === 'done'} onClick={() => came(s)} className={cx('min-h-[40px] px-3 rounded-full border text-[13.5px] font-bold inline-flex items-center gap-1.5', s.st === 'done' ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : !s.b && s.price > 0 && !s.how ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-gray-300 bg-white')}>{s.st === 'done' ? <Check size={14} strokeWidth={3} aria-hidden="true" /> : null}{s.room ? `${s.room} ` : ''}{firstName(s.name)}{s.n > 1 ? `, ${s.n}` : ''}</button>)}</div> : null}
                </li>
              ); })}</ul>
            <div className="mt-2 grid grid-cols-2 gap-2"><Btn kind="line" icon={UserPlus} onClick={() => openSheet({ k: 'actnew', item: a.id, day })}>Add a guest</Btn><Btn kind="red" onClick={() => openSheet({ k: 'actstop', item: a.id, day })}>Stop {dayNear(day, today).toLowerCase() === 'today' ? 'today' : 'that day'}</Btn></div>
            {any ? <button type="button" onClick={() => openSheet({ k: 'actlist', item: a.id, day })} className="mt-1.5 self-start min-h-[40px] text-[13.5px] font-semibold text-gray-600 underline underline-offset-2">{me.role === 'act' ? 'Change a booking' : 'Cancel somebody’s seats'}</button> : null}
          </>
        )}
      </div>
    </Card>
  );
}

export default function ActTab() {
  const { team, today, more, go, can } = useDesk();
  const [day, setDay] = useState(today);
  if (!team?.serv) return <Spinner />;
  if (!more.act) return <Off what="act" text="A boat ride, a bonfire, a morning walk, the pool. Write the times, the seats and the price: guests take their seats from the room page, and it goes on their bill." />;
  const list = more.act.items.filter((a) => a.on || team.serv.some((s) => s.k === 'act' && s.item === a.id && s.d === day && s.st !== 'no'));
  return (
    <div className="space-y-4">
      <Days today={today} day={day} setDay={setDay} />
      {list.length ? <p className="text-[14px] text-gray-700">Tap a name when the guest has come.</p> : <Note>All activities are switched off.</Note>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.map((a) => <Activity key={a.id} a={a} day={day} />)}</div>
      {can('prices') ? <Btn size="sm" kind="line" onClick={() => go('prices:serv')}>Change activities, prices and times</Btn> : null}
    </div>
  );
}

export function ActBookSheet({ at }) {
  const { vars, shut, team, teamDo, more, today } = useDesk();
  const [item, setItem] = useState(at.item || more.act.items.find((x) => x.on)?.id);
  const a = more.act.items.find((x) => x.id === item);
  const [day, setDay] = useState(at.day || today); const [guest, setGuest] = useState({ b: at.b || '', name: '', phone: '' });
  const [s, setS] = useState(null); const [n, setN] = useState(2); const [busy, setBusy] = useState(false);
  const stop = team.stops.some((x) => x.item === a?.id && x.d === day);
  const times = stop || !a ? [] : a.times.filter((m) => day > today || m > team.min - 60).map((m) => [m, seatsLeft(team.serv, a, day, m)]);
  const pick = times.find(([m]) => m === s); const g = whoArgs(guest);
  const save = async () => { setBusy(true); const x = await teamDo('act.book', { item: a.id, day, s, n, ...g }, `${people(n)} for ${a.t}, ${tmText(s)}.`); setBusy(false); if (x) shut(); };
  if (!a) return <Sheet title="Book an activity" vars={vars} onClose={shut}><Note>All activities are switched off.</Note></Sheet>;
  return (
    <Sheet title={at.item ? a.t : 'Book an activity'} vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!pick || pick[1] < n || !g} onClick={save}>{!g ? 'Who comes?' : !pick ? 'Choose a time' : pick[1] < n ? `Only ${many(pick[1], 'seat')} left` : a.price ? `Add, ${formatINR(a.price * n)}${guest.b !== 'new' ? ' on the bill' : ''}` : 'Add'}</Btn>}>
      {at.item ? null : <><Sub>Which activity?</Sub><Pills list={more.act.items.filter((x) => x.on).map((x) => [x.id, x.t])} value={item} onPick={(v) => { setItem(v); setS(null); }} /></>}
      <Sub>Who comes?</Sub><Who value={guest} set={setGuest} />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div><label htmlFor="ac-day" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">Day</label><select id="ac-day" className={inputCls} value={day} onChange={(e) => setDay(e.target.value)}>{Array.from({ length: 14 }, (_, k) => addDays(today, k)).map((d) => <option key={d} value={d}>{dayNear(d, today)}</option>)}</select></div>
        <Stepper label="People" text={people(n)} noLess={n <= 1} noMore={n >= Math.min(60, a.seats)} onLess={() => setN(n - 1)} onMore={() => setN(n + 1)} />
      </div>
      <Sub>Time</Sub>
      {times.length ? <div className="flex flex-wrap gap-2">{times.map(([m, left]) => <Pill key={m} on={s === m} disabled={!left} onClick={() => setS(m)}>{tmText(m)}, {left ? `${left} free` : 'full'}</Pill>)}</div> : <Note>{stop ? 'It is stopped that day.' : 'No more times that day.'}</Note>}
    </Sheet>
  );
}

export function ActStopSheet({ at }) {
  const { vars, shut, team, teamDo, more, today } = useDesk();
  const a = more.act.items.find((x) => x.id === at.item); const [why, setWhy] = useState(''); const [busy, setBusy] = useState(false);
  const list = team.serv.filter((s) => s.k === 'act' && s.item === a.id && s.d === at.day && s.st === 'ok'); const n = list.reduce((x, s) => x + s.n, 0);
  const when = dayNear(at.day, today).toLowerCase() === 'today' ? 'today' : dayText(at.day);
  const out = list.filter((s) => !s.b && s.phone);
  return (
    <Sheet title={`Stop ${a.t} ${when}?`} vars={vars} onClose={shut} foot={<><Btn size="lg" kind="line" onClick={shut}>Keep it</Btn><Btn size="lg" className="flex-1 !bg-red-700" busy={busy} onClick={async () => { setBusy(true); const x = await teamDo('act.stop', { item: a.id, day: at.day, why }, `${a.t} is stopped ${when}.`); setBusy(false); if (x) shut(); }}>Stop it</Btn></>}>
      <p className="text-[15px]">{n ? `${people(n)} ${n === 1 ? 'has a seat' : 'have seats'}. They see it on their room page, and the money goes off their bill by itself.` : 'Nobody has a seat yet. Guests cannot book it any more for that day.'}</p>
      <Sub>Why?</Sub><Pills list={STOP_WHY.map((w) => [w, w])} value={why} onPick={setWhy} />
      <Field id="as-why" className="mt-3" label="Or in your words" maxLength={60} value={STOP_WHY.includes(why) ? '' : why} onChange={(e) => setWhy(e.target.value)} />
      {out.length ? <div className="mt-4"><Note warn>These guests do not stay here, please call them: {out.map((s) => `${firstName(s.name)} ${s.phone}`).join(', ')}.</Note></div> : null}
    </Sheet>
  );
}

/** Everybody who has seats that day, to open one of them. */
export function ActListSheet({ at }) {
  const { vars, shut, team, openSheet, more } = useDesk();
  const a = more.act.items.find((x) => x.id === at.item);
  const list = team.serv.filter((s) => s.k === 'act' && s.item === a.id && s.d === at.day && s.st !== 'no');
  return (
    <Sheet title={`${a.t}: who comes`} vars={vars} onClose={shut}>
      <ul>{list.map((s) => <li key={s.id} className="py-2.5 border-t border-gray-100 first:border-0 flex items-center gap-3"><span className="flex-1 text-[15px]"><b>{s.room ? `${s.room} ` : ''}{s.name}</b><span className="block text-[13.5px] text-gray-600">{tmText(s.s)}, {people(s.n)}{s.st === 'done' ? ', has come' : ''}</span></span><Btn size="sm" kind="line" onClick={() => openSheet({ k: 'serv', sid: s.id })}>Open</Btn></li>)}</ul>
      {list.length ? null : <Note>Nobody has a seat.</Note>}
    </Sheet>
  );
}
