// Housekeeping: rooms to clean, what guests ask for, and work the desk adds.
// The desk taps a name to give the work; the person sees it on their own phone.
import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { allRooms, clock, firstName } from '../../../utils/stay';
import { cardArgs, houseBoard } from '../../../utils/resort';
import { Btn, Card, Field, Pill, Sheet, Spinner } from '../../booking/parts';
import { inputCls } from '../../booking/ui';
import { useDesk } from './ctx';
import { H, Note, Sub, Tag } from './pieces';

function Work({ c, crew }) {
  const { teamDo, me } = useDesk();
  const [busy, setBusy] = useState(''); const [sure, setSure] = useState(false);
  const own = me.role === 'house'; const clean = c.what === 'clean';
  const go = async (key, action, p, ok) => { setBusy(key); await teamDo(`house.${action}`, { ...cardArgs(c), ...p }, ok); setBusy(''); setSure(false); };
  const done = <Btn size="sm" icon={Check} busy={busy === 'done'} disabled={Boolean(busy)} onClick={() => go('done', 'done', {}, clean ? `Room ${c.room} is ready.` : `Room ${c.room}: ${c.t} is done.`)}>{clean ? 'Room is ready' : 'Done'}</Btn>;
  const off = clean ? null : sure
    ? <><Btn size="sm" kind="red" busy={busy === 'no'} onClick={() => go('no', 'no', {}, c.amt ? 'Taken off, also from the bill.' : 'Taken off the list.')}>Yes, take it off</Btn><Btn size="sm" kind="plain" onClick={() => setSure(false)}>No</Btn></>
    : <button type="button" onClick={() => setSure(true)} className="min-h-[40px] px-1 text-[13.5px] font-semibold text-gray-600 underline underline-offset-2">Cannot be done</button>;
  return (
    <li className="px-4 py-3.5 border-t border-gray-100 flex gap-3">
      {c.room ? <Tag r={c.room} className={clean ? '!bg-gray-600' : ''} /> : null}
      <div className="flex-1 min-w-0">
        <b className="block text-[15px] leading-snug">{c.t}</b>
        <p className="text-[13.5px] text-gray-600">{[clean ? c.sub : `${c.sub ? `${firstName(c.sub)}, ` : ''}${clock(c.at)}`, c.amt ? `${formatINR(c.amt)} on the bill` : ''].filter(Boolean).join('. ')}</p>
        {c.done ? <p className="mt-1 text-[13.5px] font-semibold text-emerald-800">{c.who || 'Done'}, {clock(c.done)}</p> : (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {c.who || c.go ? (
              <>
                <span className="inline-flex items-center rounded-full bg-[var(--tint)] text-[var(--tx)] px-3 min-h-[36px] text-[13.5px] font-bold">{c.who || 'Somebody'}{c.go ? `, since ${clock(c.go)}` : ''}</span>
                {own && !c.go ? <Btn size="sm" kind="line" busy={busy === 'start'} onClick={() => go('start', 'start', {}, 'The guest and the desk see that you are on it.')}>I start now</Btn> : null}
                {done}
                {own ? null : <button type="button" disabled={Boolean(busy)} onClick={() => go('give', 'give', { who: '' })} className="min-h-[40px] px-1 text-[13.5px] font-semibold text-gray-600 underline underline-offset-2">Somebody else</button>}
              </>
            ) : own ? <><Btn size="sm" busy={busy === 'start'} disabled={Boolean(busy)} onClick={() => go('start', 'start', {}, 'It is yours.')}>I do it</Btn>{done}</>
              : crew.length ? crew.map((w) => <Btn key={w.name} size="sm" kind="line" busy={busy === w.name} disabled={Boolean(busy)} onClick={() => go(w.name, 'give', { who: w.name }, `${w.name} has it.`)}>{w.name}</Btn>) : done}
            {off}
          </div>
        )}
      </div>
    </li>
  );
}

/** Work for a room: from the hotel's list (it may cost something), or in own words. */
export function WorkSheet({ at }) {
  const { vars, shut, team, teamDo, rules, more, me } = useDesk();
  const [room, setRoom] = useState(at.room || ''); const [item, setItem] = useState(''); const [t, setT] = useState(''); const [who, setWho] = useState(me.role === 'house' ? me.name : '');
  const [busy, setBusy] = useState(false);
  const crew = (team?.staff || []).filter((x) => x.role === 'house');
  const i = more.house.find((x) => x.id === item); const guest = team?.guests.find((g) => g.rooms.includes(room));
  const ok = i || t.trim().length > 1;
  const save = async () => { setBusy(true); const x = await teamDo('house.add', { room, ...(i ? { item: i.id } : { t: t.trim() }), who }, `${room ? `Room ${room}: ` : ''}${i ? i.t : t.trim()} is on the list.`); setBusy(false); if (x) shut(); };
  return (
    <Sheet title="Add work" vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!ok} onClick={save}>{i?.price && guest ? `Add, ${formatINR(i.price)} on the bill` : 'Add'}</Btn>}>
      <label htmlFor="wk-room" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">Room</label>
      <select id="wk-room" className={inputCls} value={room} onChange={(e) => setRoom(e.target.value)}><option value="">No room, somewhere else</option>{allRooms(rules).map((r) => { const g = team?.guests.find((x) => x.rooms.includes(r)); return <option key={r} value={r}>{r}{g ? `, ${g.name}` : ''}</option>; })}</select>
      <Sub>What?</Sub>
      <div className="flex flex-wrap gap-2">{more.house.map((x) => <Pill key={x.id} on={item === x.id} onClick={() => { setItem(item === x.id ? '' : x.id); setT(''); }}>{x.t}{x.price ? `, ${formatINR(x.price)}` : ''}</Pill>)}</div>
      <Field id="wk-t" className="mt-3" label="Something else" maxLength={80} value={t} onChange={(e) => { setT(e.target.value); setItem(''); }} />
      {crew.length && me.role !== 'house' ? <><Sub>Who does it?</Sub><div className="flex flex-wrap gap-2">{[['', 'Decide later'], ...crew.map((w) => [w.name, w.name])].map(([k, n]) => <Pill key={k} on={who === k} onClick={() => setWho(k)}>{n}</Pill>)}</div></> : null}
      {i?.price && !guest ? <div className="mt-4"><Note>{room ? 'Nobody stays in this room, so it goes on no bill.' : 'Choose the room to put it on a bill.'}</Note></div> : null}
    </Sheet>
  );
}

export default function HouseTab() {
  const { team, today, openSheet, me, go, can } = useDesk();
  const [only, setOnly] = useState('');
  if (!team?.house) return <Spinner />;
  const crew = team.staff.filter((x) => x.role === 'house'); const own = me.role === 'house';
  const all = houseBoard(team.house, today); const L = houseBoard(team.house, today, own ? me.name : only);
  const cols = [['todo', 'To do', 'Nothing to do.', crew.length && !own ? 'Tap a name to give the work.' : ''], ['doing', own ? 'Yours' : 'Doing now', own ? 'You have nothing now.' : 'Nobody is working on anything.', ''], ['done', 'Done today', 'Nothing yet.', '']];
  // On the housekeeper's own phone their work comes first.
  const order = own ? [cols[1], cols[0], cols[2]] : cols;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {own ? null : <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto scrollbar-hide">{[['', 'Everybody', 0], ...crew.map((w) => [w.name, w.name, all.doing.filter((c) => c.who === w.name).length])].map(([k, t, n]) => <Pill key={k} on={only === k} onClick={() => setOnly(k)}><span className="whitespace-nowrap">{t}{n ? ` ${n}` : ''}</span></Pill>)}</div>}
        <Btn icon={Plus} onClick={() => openSheet({ k: 'work' })}>Add work</Btn>
      </div>
      {!crew.length && !own ? <Note>Write the names of your housekeeping people{can('staff') ? <> under <button type="button" onClick={() => go('staff')} className="font-bold text-[var(--tx)] underline underline-offset-2">Staff</button></> : ' under Staff'}. Then you tap a name to give the work, and they see it on their own phone.</Note> : null}
      <div className="grid gap-4 items-start lg:grid-cols-3">
        {order.map(([k, title, none, hint]) => (
          <Card key={k}>
            <H right={<span className="text-[15px] font-bold text-gray-600 tabular-nums">{L[k].length}</span>}>{title}</H>
            {hint && L[k].length ? <p className="px-5 -mt-1.5 pb-2 text-[13.5px] text-gray-600">{hint}</p> : null}
            {L[k].length ? <ul>{L[k].map((c) => <Work key={c.key} c={c} crew={crew} />)}</ul> : <p className="px-5 pb-5 text-[14.5px] text-gray-700">{none}</p>}
          </Card>
        ))}
      </div>
    </div>
  );
}
