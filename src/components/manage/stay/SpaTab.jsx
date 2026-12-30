// The spa's day: one column for each person who gives treatments. Tap a free
// time to book; tap a booking to finish or cancel it. Guests book from their
// room page and see only what is free here.
import { useState } from 'react';
import { formatINR } from '../../../utils/currency';
import { addDays, dayNear, dayText, firstName, tmText } from '../../../utils/stay';
import { spaPeople, spaTimes, spaWho } from '../../../utils/resort';
import { Btn, Card, Pill, Sheet, Spinner, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';
import { useDesk } from './ctx';
import { H, Note, Pills, Sub } from './pieces';
import { Who, whoArgs } from './Who';

const ROW = 46;
const SEX = { f: 'Lady', m: 'Man' };
export const Days = ({ today, day, setDay, n = 7 }) => <div className="flex gap-2 overflow-x-auto scrollbar-hide">{Array.from({ length: n }, (_, i) => addDays(today, i)).map((d) => <Pill key={d} on={day === d} onClick={() => setDay(d)}><span className="whitespace-nowrap">{dayNear(d, today)}</span></Pill>)}</div>;

export default function SpaTab() {
  const { team, today, openSheet, more, config, onSaveWith, saveStatus, say, go, can, me } = useDesk();
  const [day, setDay] = useState(today);
  if (!team?.serv) return <Spinner />;
  const spa = more.spa;
  if (!spa) return <Off what="spa" text="Write your treatments, their prices and the times. Guests then book from their room page, and it goes on their bill." />;
  const people = spaPeople(team.staff, team.serv, day); const rows = Math.ceil((spa.to - spa.from) / 30);
  const list = team.serv.filter((s) => s.k === 'spa' && s.d === day && s.st !== 'no');
  const sum = list.reduce((a, s) => a + s.price * s.n, 0);
  const past = (m) => day === today && m <= team.min - 60;
  const lunch = spa.l2 > spa.l1 && spa.l1 < spa.to && spa.l2 > spa.from;
  const toggle = async (id, on) => {
    const s = config.stay; const ok = await onSaveWith({ stay: { ...s, spa: { ...s.spa, items: s.spa.items.map((x) => (x.id === id ? { ...x, on } : x)) } } });
    say(ok ? (on ? 'Guests can book it again.' : 'Guests do not see it now.') : 'This could not be saved. Check your internet and try again.', !ok);
  };
  return (
    <div className="space-y-4">
      <Days today={today} day={day} setDay={setDay} />
      {people.length === 1 && !people[0].name ? <Note>Write the people who give treatments{can('staff') ? <> under <button type="button" onClick={() => go('staff')} className="font-bold text-[var(--tx)] underline underline-offset-2">Staff</button></> : ' under Staff'}. Until then the spa takes one guest at a time, and guests cannot choose a lady or a man.</Note> : null}
      <div className={cx('grid gap-4 items-start', me.role !== 'spa' && 'lg:grid-cols-[minmax(0,1fr)_330px]')}>
        <Card className="overflow-hidden">
          <H right={<span className="text-[14px] text-gray-700">{list.length ? `${list.length} booked, ${formatINR(sum)}` : 'Nothing booked'}</span>}>{dayNear(day, today)}</H>
          <div className="overflow-x-auto pb-3">
            <div className="grid" style={{ gridTemplateColumns: `62px repeat(${people.length}, minmax(${people.length > 2 ? 118 : 104}px, 1fr))`, minWidth: 62 + people.length * 104 }}>
              <span className="sticky left-0 z-10 bg-white" />
              {people.map((p) => <p key={p.name} className="px-2 pb-2 text-center text-[14.5px] font-extrabold leading-tight">{p.name || 'Spa'}<span className="block text-[12.5px] font-normal text-gray-600">{p.gone ? 'Not here now' : SEX[p.sex] || ''}</span></p>)}
              <div className="sticky left-0 z-10 bg-white text-right">{Array.from({ length: rows }, (_, i) => <span key={i} className="block pr-2 text-[12.5px] text-gray-600 -translate-y-2" style={{ height: ROW }}>{(spa.from + i * 30) % 60 ? '' : tmText(spa.from + i * 30).replace(':00', '')}</span>)}</div>
              {people.map((p) => (
                <div key={p.name} className="relative border-l border-gray-200" style={{ height: rows * ROW }}>
                  {Array.from({ length: rows }, (_, i) => { const m = spa.from + i * 30; const no = past(m) || p.gone || (m >= spa.l1 && m < spa.l2);
                    return <button key={m} type="button" disabled={no} tabIndex={no ? -1 : 0} aria-label={`${p.name || 'Spa'}, ${tmText(m)}, free`} onClick={() => openSheet({ k: 'spanew', who: p.name, s: m, day })} className={cx('block w-full border-t', m % 60 ? 'border-gray-100' : 'border-gray-200', no ? 'bg-gray-50' : 'hover:bg-[var(--tint)]')} style={{ height: ROW }} />; })}
                  {lunch ? <span className="absolute inset-x-0 grid place-items-center bg-gray-100 text-[13px] text-gray-700 pointer-events-none" style={{ top: ((spa.l1 - spa.from) / 30) * ROW, height: ((spa.l2 - spa.l1) / 30) * ROW }}>Lunch</span> : null}
                  {list.filter((s) => s.who === p.name).map((s) => (
                    <button key={s.id} type="button" onClick={() => openSheet({ k: 'serv', sid: s.id })} className={cx('absolute inset-x-1 rounded-lg px-2 py-1 text-left overflow-hidden', s.st === 'done' ? 'bg-gray-200 text-gray-800' : 'bg-[var(--bt)] text-white')} style={{ top: ((s.s - spa.from) / 30) * ROW + 2, height: (s.mins / 30) * ROW - 4 }}>
                      <b className="block text-[13px] leading-tight truncate">{s.room ? `${s.room} ` : ''}{firstName(s.name)}</b><span className="block text-[12px] leading-tight truncate">{s.t}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
        {me.role === 'spa' ? null : (
          <Card>
            <H>Treatments</H>
            <ul>{spa.items.map((x) => <li key={x.id} className="px-5 py-2.5 border-t border-gray-100 flex items-center gap-3"><span className="flex-1"><b className="block text-[14.5px] leading-snug">{x.t}</b><span className="text-[13.5px] text-gray-600">{x.mins} minutes, {formatINR(x.price)}</span></span>{onSaveWith ? <Switch on={x.on} label={`Guests can book ${x.t}`} disabled={saveStatus === 'saving'} onClick={() => toggle(x.id, !x.on)} /> : x.on ? null : <span className="text-[13px] text-gray-600">Off</span>}</li>)}</ul>
            {can('prices') ? <div className="px-5 py-3 border-t border-gray-100"><Btn size="sm" kind="line" onClick={() => go('prices:serv')}>Change prices and times</Btn></div> : null}
          </Card>
        )}
      </div>
    </div>
  );
}

/** The spa or the activities are not switched on yet. */
export function Off({ what, text }) {
  const { go, can } = useDesk();
  return <Card className="p-6 max-w-[560px]"><h2 className="text-[17px] font-extrabold">{what === 'spa' ? 'Do you have a spa?' : 'What can your guests do?'}</h2><p className="mt-1.5 text-[15px] text-gray-700">{text}</p>{can('prices') ? <Btn className="mt-4" onClick={() => go('prices:serv')}>Set it up</Btn> : <p className="mt-3 text-[14.5px] text-gray-700">The owner sets this up.</p>}</Card>;
}

export function SpaBookSheet({ at }) {
  const { vars, shut, team, teamDo, more, today } = useDesk();
  const items = more.spa.items.filter((x) => x.on);
  const [day, setDay] = useState(at.day || today);
  const [item, setItem] = useState(items[0]?.id || ''); const [s, setS] = useState(at.s ?? null); const [who, setWho] = useState(at.who ?? null);
  const [guest, setGuest] = useState({ b: at.b || '', name: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const i = items.find((x) => x.id === item); const people = (team?.staff || []).filter((x) => x.role === 'spa');
  const at2 = { spa: more.spa, staff: team?.staff, serv: team?.serv || [], day, today, min: team?.min || 0 };
  const free = i ? spaTimes(more.spa, i.mins).filter((m) => spaWho(at2, m, i.mins, { who: who || null }) !== null) : [];
  const time = free.includes(s) ? s : null; const g = whoArgs(guest);
  const save = async () => { setBusy(true); const x = await teamDo('spa.book', { item, day, s: time, ...(who ? { who } : {}), ...g }, `${i.t}, ${dayNear(day, today).toLowerCase() === 'today' ? 'today' : dayText(day)} ${tmText(time)}.${guest.b ? ' It is on the guest’s bill.' : ''}`); setBusy(false); if (x) shut(); };
  if (!items.length) return <Sheet title="Book a treatment" vars={vars} onClose={shut}><Note>All treatments are switched off.</Note></Sheet>;
  return (
    <Sheet title="Book a treatment" vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!i || time === null || !g} onClick={save}>{time === null ? 'Choose a time' : !g ? 'Who is it for?' : `Book, ${formatINR(i.price)}${guest.b ? ' on the bill' : ''}`}</Btn>}>
      <Sub>Who is it for?</Sub><Who value={guest} set={setGuest} />
      <Sub>Which treatment?</Sub><Pills list={items.map((x) => [x.id, `${x.t}, ${x.mins} min, ${formatINR(x.price)}`])} value={item} onPick={setItem} />
      {people.length > 1 ? <><Sub>Who gives it?</Sub><Pills list={[['', 'Anybody'], ...people.map((p) => [p.name, `${p.name}${p.sex ? ` (${SEX[p.sex].toLowerCase()})` : ''}`])]} value={who || ''} onPick={(v) => setWho(v || null)} /></> : null}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div><label htmlFor="sp-day" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">Day</label><select id="sp-day" className={inputCls} value={day} onChange={(e) => setDay(e.target.value)}>{Array.from({ length: 14 }, (_, k) => addDays(today, k)).map((d) => <option key={d} value={d}>{dayNear(d, today)}</option>)}</select></div>
        <div><label htmlFor="sp-time" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">Time</label><select id="sp-time" className={inputCls} value={time ?? ''} onChange={(e) => setS(e.target.value === '' ? null : Number(e.target.value))}><option value="">{free.length ? 'Choose' : 'Nothing free'}</option>{free.map((m) => <option key={m} value={m}>{tmText(m)}</option>)}</select></div>
      </div>
    </Sheet>
  );
}

const WHY = ['The guest cancelled', 'Did not come', 'Nobody is free'];
/** One treatment or activity of one guest: finish it, take the money, cancel it. */
export function ServSheet({ at }) {
  const { vars, shut, team, teamDo, today } = useDesk();
  const s = team?.serv?.find((x) => x.id === at.sid);
  const [no, setNo] = useState(false); const [why, setWhy] = useState(WHY[0]); const [busy, setBusy] = useState('');
  if (!s) return null;
  const go = async (key, action, p, ok) => { setBusy(key); const x = await teamDo(`${s.k}.${action}`, { id: s.id, ...p }, ok); setBusy(''); if (x) shut(); };
  const out = !s.b && s.price > 0; const open = out && !s.how;    // does not stay here: pays here
  const foot = no ? <><Btn size="lg" kind="line" onClick={() => setNo(false)}>Keep it</Btn><Btn size="lg" className="flex-1 !bg-red-700" busy={busy === 'no'} onClick={() => go('no', 'no', { why }, `${s.t} is cancelled${s.b && s.price ? ' and off the bill' : ''}.`)}>Cancel it</Btn></>
    : s.st === 'ok' && !open ? <Btn size="lg" className="flex-1" busy={busy === 'done'} onClick={() => go('done', 'done', {}, s.k === 'spa' ? 'Done.' : `${firstName(s.name)} has come.`)}>{s.k === 'spa' ? 'Treatment is done' : 'They have come'}</Btn>
      : <Btn size="lg" kind="line" className="flex-1" onClick={shut}>Close</Btn>;
  return (
    <Sheet title={s.t} vars={vars} onClose={shut} foot={foot}>
      <p className="text-[15.5px]"><b>{s.name}</b>{s.room ? `, room ${s.room}` : ', does not stay here'}{s.k === 'act' && s.n > 1 ? `, ${s.n} people` : ''}</p>
      <p className="mt-1 text-[15px] text-gray-700">{dayNear(s.d, today)}, {tmText(s.s)}{s.mins ? ` to ${tmText(s.s + s.mins)}` : ''}{s.who ? `, with ${s.who}` : ''}.</p>
      {s.price ? <p className="mt-1 text-[15px] text-gray-700">{formatINR(s.price * s.n)}{s.b ? ', on the room bill' : s.how ? `, paid by ${s.how === 'upi' ? 'UPI' : s.how}` : ''}</p> : null}
      {s.phone ? <Btn size="sm" kind="line" className="mt-3" href={`tel:+91${s.phone}`}>Call {s.phone}</Btn> : null}
      {no ? <><Sub>Why?</Sub><Pills list={WHY.map((w) => [w, w])} value={why} onPick={setWhy} /></> : (
        <>
          {open ? <><Sub>{formatINR(s.price * s.n)} to pay. Tap how they paid.</Sub><div className="grid grid-cols-3 gap-2">{[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, t]) => <Btn key={k} kind="soft" busy={busy === k} disabled={Boolean(busy)} onClick={() => go(k, 'paid', { how: k }, `${formatINR(s.price * s.n)} received.`)}>{t}</Btn>)}</div></> : null}
          <div className="mt-5 flex flex-wrap gap-2">
            {s.st === 'done' && !s.how ? <Btn kind="line" busy={busy === 'un'} onClick={() => go('un', 'undone', {}, 'Waiting again.')}>Not done yet</Btn> : null}
            {s.how ? null : <Btn kind="red" onClick={() => setNo(true)}>Cancel it</Btn>}
          </div>
        </>
      )}
    </Sheet>
  );
}
