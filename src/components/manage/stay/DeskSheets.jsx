// Windows of the front desk that are not about one booking: a new booking, one
// room, and what to send after something was done.
import { useState } from 'react';
import { ExternalLink, LogIn, MessageCircle, Wrench } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { ETAS, SOURCES, addDays, dayText, draftBill, firstName, freeRooms, isSite, lineText, many, nightPrice, nightsBetween, people, roomFor, roomState, roomsText, stayLink, takenOf, typeOf, typeTotal } from '../../../utils/stay';
import { Btn, Field, Pill, Sheet } from '../../booking/parts';
import { inputCls } from '../../booking/ui';
import { num, useDesk } from './ctx';
import { DateIn, IdBox, Note, Rs, Stepper, Sub, Tick, Ways } from './pieces';

/** A call, a travel site, or somebody at the desk (now: they get the key at once). */
export function AddSheet({ at }) {
  const { board, rules, today, vars, stay, run, shut, openSheet } = useDesk();
  const now = Boolean(at.now);
  const [f, setF] = useState({ from: at.from || today, n: 1, guests: 2, rooms: at.rooms || [], rate: '', name: '', phone: '', src: now ? 'walkin' : 'phone', how: 'cash', amt: '', eta: '', note: '', others: '', bf: false, pick: false });
  const [id, setId] = useState({ t: 'Aadhaar', no: '', city: '' });
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState('');
  const set = (p) => { setBad(''); setF((x) => ({ ...x, ...p })); };
  const to = addDays(f.from, f.n);
  const taken = takenOf(board);
  // A guest who came days ago needs the room only from today on.
  const start = f.from < today ? today : f.from;
  const free = (r) => freeRooms(taken, [r], start, to > start ? to : addDays(start, 1)).length > 0 && (!now || roomState(board, r) === 'free');
  const rooms = f.rooms.filter(free);
  const holds = roomFor(rules, rooms); const site = isSite(f.src);
  const bill = draftBill(rules, { rooms, from: f.from, to, guests: f.guests, bf: f.bf, pick: f.pick, rate: num(f.rate) });
  const usual = rooms.length === 1 ? Math.round(typeTotal(rules, typeOf(rules, rooms[0]), f.from, to) / f.n) : 0;
  const groups = rules.types.map((t) => [t, t.rooms.filter(free)]).filter((x) => x[1].length);
  async function save() {
    const m = !rooms.length ? 'Tap a room.' : holds < f.guests ? `${people(holds)} can stay in this. Tap one more room.` : f.name.trim().length < 2 ? 'Write the guest’s name.' : f.phone && num(f.phone) < 6e9 ? 'The mobile number needs 10 digits.' : now && id.no.length < 4 ? 'Write the last 4 of the ID.' : '';
    if (m) { setBad(m); return; }
    setBusy(true);
    const b = await run(() => stay.add({ src: f.src, name: f.name, phone: f.phone, city: id.city, others: f.others, guests: f.guests, from: f.from, to, rooms, bf: f.bf, pick: f.pick, eta: f.eta, note: f.note,
      ...(num(f.rate) ? { rate: num(f.rate) } : {}), ...(num(f.amt) ? { pay: { how: f.how, amt: num(f.amt) } } : {}), ...(now ? { in: true, kyc: { t: id.t, no: id.no } } : {}) }));
    setBusy(false);
    if (b) openSheet({ k: 'done', id: b.added, what: now ? 'in' : 'booked' });
  }
  return (
    <Sheet title={now ? 'Guest at the desk' : 'New booking'} vars={vars} onClose={shut}
      foot={<div className="w-full">{bad ? <p role="alert" className="mb-2.5 text-[14.5px] font-bold text-red-700">{bad}</p> : null}<div className="flex items-center gap-4"><span className="text-[13.5px] text-gray-600">Total<b className="block text-[19px] text-gray-900 tabular-nums leading-tight">{formatINR(bill.total)}</b></span><Btn size="lg" className="flex-1" busy={busy} onClick={save}>{now ? 'Check in, give the key' : 'Save the booking'}</Btn></div></div>}>
      <div className="grid grid-cols-2 gap-3">
        <DateIn id="ad-from" label={now ? 'Came on' : 'Comes'} value={f.from} min={now ? addDays(today, -60) : today} max={now ? today : addDays(today, 500)} onChange={(e) => e.target.value && set({ from: e.target.value, n: now ? Math.max(f.n, nightsBetween(e.target.value, today) + 1) : f.n })} />
        <Stepper label="Stays" text={many(f.n, 'night')} noLess={f.n <= 1 || (now && addDays(f.from, f.n - 1) < today)} noMore={f.n >= 200} onLess={() => set({ n: f.n - 1 })} onMore={() => set({ n: f.n + 1 })} />
        <Stepper label="People" text={people(f.guests)} noLess={f.guests <= 1} noMore={f.guests >= 60} onLess={() => set({ guests: f.guests - 1 })} onMore={() => set({ guests: f.guests + 1 })} />
        <div><p className="text-[13.5px] font-bold text-gray-800 mb-1.5">Leaves</p><p className="min-h-[46px] flex items-center text-[15px] font-bold">{dayText(to)}</p></div>
      </div>
      <Sub>Room</Sub>
      {groups.length ? groups.map(([t, list]) => (
        <div key={t.id} className="mb-3"><p className="text-[13.5px] text-gray-600 mb-1.5">{t.name}, {formatINR(nightPrice(rules, t, f.from))}, up to {people(t.max)}</p>
          <div className="flex flex-wrap gap-2">{list.map((r) => <Pill key={r} on={rooms.includes(r)} onClick={() => set({ rooms: rooms.includes(r) ? rooms.filter((x) => x !== r) : [...rooms, r] })}>{r}</Pill>)}</div></div>
      )) : <Note warn>{now ? 'No clean room is free for these nights.' : 'No room is free for these nights.'}</Note>}
      {rooms.length && holds < f.guests ? <Note warn>{people(holds)} can stay in this. Tap one more room.</Note> : null}
      <div className="mt-3"><Rs id="ad-rate" label="Price of a room for one night" value={f.rate} placeholder={usual ? String(usual) : 'Your usual price'} onChange={(rate) => set({ rate })} hint={num(f.rate) ? 'Your own price: extra beds are inside it.' : 'Leave empty for your usual price.'} /></div>
      {rules.bf > 0 || rules.pick ? <div className="mt-3 space-y-2">{rules.bf > 0 ? <Tick on={f.bf} onClick={() => set({ bf: !f.bf })} sub={`${formatINR(rules.bf)} for each person, every morning`}>Breakfast</Tick> : null}{rules.pick ? <Tick on={f.pick} onClick={() => set({ pick: !f.pick })} sub={formatINR(rules.pick.price)}>Pick up from {rules.pick.from}</Tick> : null}</div> : null}
      <Sub>Guest</Sub>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ad-name" label="Name" autoComplete="off" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field id="ad-phone" label="WhatsApp number" inputMode="numeric" autoComplete="off" value={f.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(-10) })} hint={f.phone ? '' : 'Needed to send them their booking.'} />
      </div>
      {now ? <><Sub>ID</Sub><IdBox v={id} set={(p) => { setBad(''); setId((x) => ({ ...x, ...p })); }} /></> : null}
      {f.guests > 1 && now ? <Field id="ad-others" className="mt-3" label="Names of the others (if you like)" maxLength={300} value={f.others} onChange={(e) => set({ others: e.target.value })} /> : null}
      <div className="mt-3"><label htmlFor="ad-src" className="block text-[13.5px] font-bold text-gray-800 mb-1.5">How did they come to you?</label>
        <select id="ad-src" className={inputCls} value={f.src} onChange={(e) => set({ src: e.target.value, how: isSite(e.target.value) ? 'site' : f.how === 'site' ? 'cash' : f.how })}>{Object.entries(SOURCES).filter(([k]) => k !== 'page').map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
      {now ? null : <><Sub>When do they reach?</Sub><div className="flex flex-wrap gap-2">{ETAS.map((t) => <Pill key={t} on={f.eta === t} onClick={() => set({ eta: f.eta === t ? '' : t })}>{t}</Pill>)}</div></>}
      <Sub>Money</Sub>
      <div className="max-w-[240px] mb-3"><Rs id="ad-amt" label={site ? 'Already paid' : 'Taking now'} value={f.amt} placeholder="0" onChange={(amt) => set({ amt })} /></div>
      <Ways site={site} value={f.how} onPick={(how) => set({ how })} />
      <Field id="ad-note" className="mt-4" label="Note for the desk (if you like)" maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} />
      {rooms.length ? <ul className="mt-4 rounded-xl bg-gray-50 px-4 py-2.5 text-[14px] space-y-1">{bill.lines.map((l, i) => <li key={i} className="flex gap-3"><span className="flex-1">{lineText(l)}</span><b className="tabular-nums">{formatINR(l.amt)}</b></li>)}</ul> : null}
    </Sheet>
  );
}

const WHYS = ['Repair work', 'Bathroom repair', 'Painting', 'AC repair', 'Kept for us'];
/** A room with nobody in it: free, to clean, or closed. */
export function RoomSheet({ room }) {
  const { board, rules, today, vars, stay, run, shut, openSheet, show } = useDesk();
  const [off, setOff] = useState(null);               // { why, till } while closing it
  const [busy, setBusy] = useState(false);
  const st = roomState(board, room); const t = typeOf(rules, room); const x = board.rooms.find((y) => y.r === room);
  const next = board.bookings.filter((b) => b.st === 'booked' && b.rooms.includes(room) && b.to > today).sort((a, b) => a.from.localeCompare(b.from))[0];
  const act = async (a, p, ok) => { setBusy(true); const done = await run(() => stay.room(room, a, p), ok); setBusy(false); if (done) shut(); };
  const foot = off ? <><Btn kind="plain" onClick={() => setOff(null)}>Back</Btn><Btn size="lg" className="flex-1" busy={busy} disabled={!off.why.trim()} onClick={() => act('shut', { why: off.why, ...(off.till ? { till: off.till } : {}) }, `Room ${room} is closed, on your page too.`)}>Close the room</Btn></>
    : st === 'dirty' ? <Btn size="lg" className="flex-1" busy={busy} onClick={() => act('clean', {}, `Room ${room} is ready.`)}>It is clean</Btn>
      : st === 'shut' ? <Btn size="lg" className="flex-1" busy={busy} onClick={() => act('open', {}, `Room ${room} is open again.`)}>Open the room again</Btn>
        : <Btn size="lg" icon={LogIn} className="flex-1" onClick={() => openSheet({ k: 'add', now: true, rooms: [room] })}>Check in a guest now</Btn>;
  return (
    <Sheet title={`Room ${room}`} vars={vars} onClose={shut} foot={foot}>
      {off ? (
        <div>
          <p className="text-[15px] mb-3">Nobody can book the room while it is closed.</p>
          <div className="flex flex-wrap gap-2">{WHYS.map((w) => <Pill key={w} on={off.why === w} onClick={() => setOff({ ...off, why: w })}>{w}</Pill>)}</div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2"><Field id="rm-why" label="Why?" maxLength={60} value={off.why} onChange={(e) => setOff({ ...off, why: e.target.value })} /><DateIn id="rm-till" label="Open again on (if you know)" min={addDays(today, 1)} value={off.till} onChange={(e) => setOff({ ...off, till: e.target.value })} /></div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[15px] text-gray-700">{t?.name}. {st === 'dirty' ? 'The last guest has left. Change the sheets and towels, then tap the button.' : st === 'shut' ? `Closed: ${x?.why || 'no reason written'}.${x?.till ? ` Opens by itself on ${dayText(x.till)}.` : ''}` : `Free tonight for ${formatINR(nightPrice(rules, t, today))}, up to ${people(t?.max || 2)}.`}</p>
          {next ? <button type="button" onClick={() => show(next.id)} className="w-full text-left rounded-xl bg-gray-50 px-3.5 py-3 text-[14.5px]"><b>Next: {next.name}</b><span className="block text-gray-700">{dayText(next.from)} to {dayText(next.to)}{next.eta ? `, ${next.eta.toLowerCase()}` : ''}</span></button> : <Note>No booking is waiting for this room.</Note>}
          {st === 'free' ? <div className="flex flex-wrap gap-2"><Btn kind="line" onClick={() => openSheet({ k: 'add', rooms: [room] })}>Book it for later</Btn><Btn kind="line" icon={Wrench} onClick={() => setOff({ why: '', till: '' })}>Close for repair</Btn><Btn kind="line" onClick={() => act('dirty', {}, `Room ${room} is on the cleaning list.`)}>It needs cleaning</Btn></div> : null}
        </div>
      )}
    </Sheet>
  );
}

const DONE = {
  booked: ['Booking saved', (b) => `${roomsText(b.rooms)} ${b.rooms.length > 1 ? 'are' : 'is'} kept for ${b.name} from ${dayText(b.from)}.`, 'booked', 'Send the booking on WhatsApp', 'They get the dates, your address and a link to their booking.'],
  in: ['Checked in', (b) => `${firstName(b.name)} has the key of ${roomsText(b.rooms).toLowerCase()} till ${dayText(b.to)}.`, 'room', 'Send the room page on WhatsApp', 'On it they order food, ask for towels and see their bill.'],
  out: ['Checked out', (b) => `${firstName(b.name)} has left. ${roomsText(b.rooms)} ${b.rooms.length > 1 ? 'are' : 'is'} on the cleaning list.`, 'bill', 'Send the bill on WhatsApp', 'They can also give you stars there.'],
  cancel: ['Booking cancelled', (b) => `${roomsText(b.rooms)} ${b.rooms.length > 1 ? 'are' : 'is'} free again.${b.bill.back > 0 ? ` Give back ${formatINR(b.bill.back)}.` : ''}`, 'cancelled', 'Tell them on WhatsApp', 'The message is ready.'],
};
/** Done: the one message that helps now. */
export function DoneSheet({ b, at }) {
  const { vars, shut, wa } = useDesk();
  const [title, words, kind, label, why] = DONE[at.what]; const link = wa(b, kind);
  return (
    <Sheet title={title} vars={vars} onClose={shut} foot={<Btn size="lg" kind={link ? 'line' : 'main'} className="flex-1" onClick={shut}>Close</Btn>}>
      <p className="text-[16px] leading-relaxed">{words(b)}</p>
      {link ? <><Btn size="lg" icon={MessageCircle} href={link} className="mt-5 w-full">{label}</Btn><p className="mt-2 text-[14px] text-gray-600">{why}</p></> : <div className="mt-4"><Note>No WhatsApp number is written for this guest, so nothing can be sent.</Note></div>}
      {at.what === 'out' ? <a href={stayLink(b.token, window.location.origin)} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex min-h-[44px] items-center gap-2 text-[14.5px] font-bold text-[var(--tx)]"><ExternalLink size={16} aria-hidden="true" />Open the bill to print it</a> : null}
    </Sheet>
  );
}
