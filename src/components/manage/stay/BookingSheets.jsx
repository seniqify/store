// Everything about one booking: the card itself, check in, money, the bill, the
// dates, another room, the details, cancelling. Check out is in BillSheets.jsx.
import { useState } from 'react';
import { Ban, BedDouble, CalendarDays, CalendarPlus, Check, IndianRupee, LogIn, LogOut, MessageCircle, Pencil, Phone, Plus, ReceiptText, Undo2 } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { SOURCES, addDays, clock, dayNear, dayText, firstName, freeRooms, inRoom, isFree, isLive, isSite, keyProblem, many, nightPrice, nightsBetween, people, roomState, roomsText, takenOf, when } from '../../../utils/stay';
import { PART, askState, partNames, servWords } from '../../../utils/resort';
import { Btn, Field, Pill, Sheet } from '../../booking/parts';
import { Said } from './BillSheets';
import { num, useDesk } from './ctx';
import { Back, Bill, DateIn, IdBox, Note, Pills, Rs, StChip, Stepper, Sub, Tick, Ways } from './pieces';

const what = (b) => roomsText(b.rooms);
/** One action, with a spinner; `then` runs when it worked. */
function useGo(b) {
  const { act } = useDesk();
  const [busy, setBusy] = useState(false);
  return [busy, async (action, p, ok, then) => { setBusy(true); const x = await act(b.id, action, p, ok); setBusy(false); if (x) then?.(x); return x; }];
}

export function BookingSheet({ b }) {
  const { vars, shut, openSheet, wa, today, act, more, can, go } = useDesk();
  const live = b.st === 'booked' || b.st === 'in'; const asks = (b.asks || []).filter((a) => !a.done);
  const bills = b.bills || []; const serv = (b.serv || []).filter((s) => s.st === 'ok'); const here = b.st === 'in';
  const cook = here ? b.bill.lines.filter((l) => l.k === 'food' && l.cook > 0) : [];
  const to = (k, more) => () => openSheet({ k, id: b.id, ...more });
  const facts = [
    ['Stay', `${dayText(b.from)} to ${dayText(b.to)}, ${many(nightsBetween(b.from, b.to), 'night')}`], ['People', `${b.guests}${b.others ? `: ${b.others}` : ''}`],
    b.city && ['From', b.city], ['Booked through', SOURCES[b.src] || 'Phone'], b.eta && b.st === 'booked' && ['Reaches', b.eta], b.pick && ['Pick up', `From ${b.pick}`],
    b.inAt && ['Came', when(b.inAt)], b.outAt && ['Left', when(b.outAt)], (b.kyc || b.st === 'in') && ['ID', b.kyc ? `${b.kyc.t}${b.kyc.no ? `, ends in ${b.kyc.no}` : ''}` : 'Missing'],
    b.note && ['Note', b.note], b.why && ['Why cancelled', b.why], b.stars && ['Stars', `${b.stars} of 5`],
  ].filter(Boolean);
  const msg = { booked: ['booked', 'Send the booking'], in: ['room', 'Send the room page'], out: ['bill', 'Send the bill'], cancelled: ['cancelled', 'Tell them'] }[b.st];
  const foot = here ? <Btn size="lg" icon={LogOut} className="flex-1" onClick={to('out', { from: 'bk' })}>Check out</Btn>
    : b.st === 'booked' && b.from <= today ? <Btn size="lg" icon={LogIn} className="flex-1" onClick={to('in')}>Check in</Btn>
      : b.bill.back > 0 ? <Btn size="lg" className="flex-1" onClick={to('money', { back: true })}>Give back {formatINR(b.bill.back)}</Btn>
        : b.st === 'out' && bills.length ? <Btn size="lg" className="flex-1" onClick={to('out', { from: 'bk' })}>{b.bill.due > 0 ? `Take ${formatINR(b.bill.due)}` : bills.length > 1 ? 'See the bills' : 'See the bill'}</Btn>
        : b.st === 'out' && b.bill.due > 0 ? <Btn size="lg" className="flex-1" onClick={to('money')}>Take {formatINR(b.bill.due)}</Btn> : null;
  return (
    <Sheet title={b.name} vars={vars} onClose={shut} foot={foot}>
      <div className="flex flex-wrap items-center gap-2"><b className="text-[15.5px]">{what(b)}</b><StChip st={b.st} /><span className="text-[13.5px] text-gray-600">Booking {b.no}</span></div>
      {b.phone ? <div className="mt-3 flex flex-wrap gap-2"><Btn size="sm" kind="line" icon={Phone} href={`tel:+91${b.phone}`}>{b.phone}</Btn>{msg ? <Btn size="sm" kind="line" icon={MessageCircle} href={wa(b, msg[0])}>{msg[1]}</Btn> : null}{live && b.bill.due > 0 ? <Btn size="sm" kind="line" icon={MessageCircle} href={wa(b, 'pay')}>Ask to pay</Btn> : null}</div> : null}
      {b.saidAt ? <Said b={b} /> : null}
      {b.st === 'booked' && b.advDue > 0 && b.bill.paid <= 0 && !b.saidAt ? <div className="mt-3"><Note warn>The first part of {formatINR(b.advDue)} is not paid yet.</Note></div> : null}
      {asks.length || serv.length || cook.length ? (
        <>
          <Sub>Going on now</Sub>
          <ul className="space-y-2">
            {cook.map((l, i) => <Now key={`f${i}`} t={`Food${l.table ? ` at table ${l.table}` : ''}: ${l.t}`} sub="The kitchen is on it">{can('tables') ? <Btn size="sm" kind="line" onClick={() => { shut(); go('tables'); }}>Kitchen</Btn> : null}</Now>)}
            {asks.map((a) => <Now key={a.k} warn={!a.who && !a.go} t={a.t} sub={`${askState(a)[0]}, ${clock(a.at)}${a.amt ? `. ${formatINR(a.amt)} on the bill` : ''}`}><Btn size="sm" onClick={() => act(b.id, 'askdone', { k: a.k }, 'Done. The guest sees it on their page.')}>Done</Btn></Now>)}
            {serv.map((s) => <Now key={s.id} t={s.t} sub={`${servWords(s, today).slice(s.t.length + 2)}${s.price ? `, ${formatINR(s.price * s.n)}` : ''}`}><Btn size="sm" kind="line" onClick={() => openSheet({ k: 'serv', sid: s.id })}>Open</Btn></Now>)}
          </ul>
        </>
      ) : null}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">{facts.map(([t, d]) => <div key={t} className={String(d).length > 34 ? 'col-span-2' : ''}><dt className="text-[13px] text-gray-600">{t}</dt><dd className="text-[14.5px] font-semibold break-words">{d}</dd></div>)}</dl>
      {bills.length ? <><Sub>{bills.length > 1 ? 'Bills' : 'Bill'}</Sub><ul className="space-y-2">{bills.map((x) => <li key={x.no}><button type="button" onClick={to('paper', { no: x.no })} className="w-full rounded-xl border border-gray-200 px-4 py-2.5 flex items-center gap-3 text-left hover:bg-gray-50"><span className="flex-1 text-[14.5px]"><b>Bill {x.no}</b><span className="block text-[13.5px] text-gray-600">{partNames(x)}{x.gst ? `, ${x.name}` : ''}</span></span><span className="text-right text-[14.5px] font-bold tabular-nums">{formatINR(x.total)}<span className={`flex items-center justify-end gap-1 text-[13px] ${x.due > 0 ? 'text-amber-800' : 'text-emerald-800'}`}>{x.due > 0 ? `${formatINR(x.due)} to pay` : x.due < 0 ? `Give back ${formatINR(-x.due)}` : <><Check size={13} strokeWidth={3} aria-hidden="true" />Paid</>}</span></span></button></li>)}</ul></> : null}
      <Sub>{bills.length ? 'Everything of this stay' : 'Bill'}</Sub>
      <Bill bill={b.bill} pays={b.pays} onLine={live ? (l) => act(b.id, 'uncharge', { id: l.id }, `${l.t} is off the bill.`) : undefined} onPay={live ? (i) => act(b.id, 'unmoney', { i }, 'That payment is taken off.') : undefined} />
      {live ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Btn kind="line" icon={IndianRupee} onClick={to('money')}>Take money</Btn>
          <Btn kind="line" icon={Plus} onClick={to('charge')}>Add to the bill</Btn>
          {here ? <Btn kind="line" icon={ReceiptText} onClick={to('out', { from: 'bk' })}>Make a bill</Btn> : null}
          {here && more.spa && can('spa') ? <Btn kind="line" icon={CalendarPlus} onClick={() => openSheet({ k: 'spanew', b: b.id })}>Book the spa</Btn> : null}
          {here && more.act && can('act') ? <Btn kind="line" icon={CalendarPlus} onClick={() => openSheet({ k: 'actnew', b: b.id })}>Book an activity</Btn> : null}
          <Btn kind="line" icon={CalendarDays} onClick={to('dates')}>{b.st === 'in' ? 'More nights' : 'Change dates'}</Btn>
          <Btn kind="line" icon={BedDouble} onClick={to('move')}>Change room</Btn>
          <Btn kind="line" icon={Pencil} onClick={to('edit')}>{b.kyc || b.st !== 'in' ? 'Change details' : 'Write the ID'}</Btn>
          {b.st === 'booked' ? <Btn kind="red" icon={Ban} onClick={to('cancel')}>Cancel booking</Btn> : b.bill.food || bills.length || b.serv?.length ? null : <Btn kind="line" icon={Undo2} onClick={() => act(b.id, 'notin', {}, 'Check-in taken back. The booking waits again.')}>Not here yet</Btn>}
        </div>
      ) : null}
      {b.log?.length ? <details className="mt-4"><summary className="min-h-[44px] flex items-center text-[14px] font-bold text-gray-700 cursor-pointer">What happened</summary><ul className="space-y-1.5 text-[13.5px] text-gray-700">{[...b.log].reverse().map((l, i) => <li key={i}>{when(l.at)}: {l.what}{l.who && l.who !== 'Hotel' ? ` (${l.who.toLowerCase()})` : ''}</li>)}</ul></details> : null}
    </Sheet>
  );
}

/** One thing that is being done for this guest. */
const Now = ({ t, sub, warn = false, children }) => <li className={`rounded-xl pl-4 pr-2 py-2 flex items-center gap-3 ${warn ? 'bg-amber-50' : 'bg-gray-50'}`}><span className="flex-1 text-[14.5px]"><b>{t}</b><span className="block text-[13.5px]">{sub}</span></span>{children}</li>;

export function CheckInSheet({ b }) {
  const { vars, shut, board, openSheet, stay, run, show, say } = useDesk();
  const [id, setId] = useState({ t: b.kyc?.t || 'Aadhaar', no: b.kyc?.no || '', city: b.city || '' });
  const [f, setF] = useState({ guests: b.guests, others: b.others || '', amt: b.bill.due ? String(b.bill.due) : '', how: 'cash' });
  const [busy, setBusy] = useState(false);
  const stop = keyProblem(board, b);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const amt = Math.min(num(f.amt), b.bill.due);
  async function go(withId) {
    if (withId && id.no.length < 4) { say('Write the last 4 of the ID.', true); document.getElementById('st-id')?.focus(); return; }
    setBusy(true);
    const ok = await run(() => stay.set(b.id, 'in', { city: id.city, others: f.others, guests: f.guests, ...(withId ? { kyc: { t: id.t, no: id.no } } : {}) }));
    // The key is given: a payment that fails now is said, and can be written from the booking.
    if (ok && amt) await run(() => stay.set(b.id, 'money', { how: f.how, amt }));
    setBusy(false);
    if (ok) openSheet({ k: 'done', id: b.id, what: 'in' });
  }
  const clean = () => run(() => stay.room(stop.room, 'clean'), `Room ${stop.room} is ready.`);
  if (stop) {
    return (
      <Sheet title={`Check in ${firstName(b.name)}`} vars={vars} onClose={shut}>
        <Note warn>{stop.text}</Note>
        <div className="mt-4 flex flex-wrap gap-2">
          {stop.why === 'dirty' ? <Btn onClick={clean}>It is clean now</Btn> : stop.why === 'guest' ? <Btn onClick={() => openSheet({ k: 'out', id: stop.b.id })}>Check out {firstName(stop.b.name)}</Btn> : <Btn onClick={() => run(() => stay.room(stop.room, 'open'), `Room ${stop.room} is open again.`)}>Open the room again</Btn>}
          <Btn kind="line" onClick={() => openSheet({ k: 'move', id: b.id, room: stop.room })}>Give another room</Btn>
          <Btn kind="plain" onClick={() => show(b.id)}>Back to the booking</Btn>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet title={`Check in ${firstName(b.name)}`} vars={vars} onClose={shut}
      foot={<Btn size="lg" className="flex-1" busy={busy} onClick={() => go(true)}>{amt ? `Got ${formatINR(amt)}, give the key` : 'Give the key'}</Btn>}>
      <p className="text-[15px]"><b>{what(b)}</b> till {dayText(b.to)}, {many(nightsBetween(b.from, b.to), 'night')}.{b.note ? ` Note: ${b.note}` : ''}</p>
      <Sub>ID of {firstName(b.name)}</Sub>
      <IdBox v={id} set={(p) => setId((x) => ({ ...x, ...p }))} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Stepper label="People" text={people(f.guests)} noLess={f.guests <= 1} noMore={f.guests >= 60} onLess={() => set({ guests: f.guests - 1 })} onMore={() => set({ guests: f.guests + 1 })} />
        {f.guests > 1 ? <Field id="ci-others" label="Names of the others" maxLength={300} value={f.others} onChange={(e) => set({ others: e.target.value })} /> : null}
      </div>
      {b.bill.due > 0 ? <><Sub>{formatINR(b.bill.due)} is left to pay</Sub><div className="max-w-[240px] mb-3"><Rs id="ci-amt" label="Taking now" value={f.amt} placeholder="0" onChange={(v) => set({ amt: v })} hint="Write 0 if they pay when they leave." /></div><Ways value={f.how} onPick={(how) => set({ how })} /></> : <div className="mt-4"><Note>Everything is paid.</Note></div>}
      <button type="button" disabled={busy} onClick={() => go(false)} className="mt-5 min-h-[44px] text-[14.5px] font-bold text-[var(--tx)] disabled:opacity-50">Give the key now, write the ID later</button>
    </Sheet>
  );
}

/** Money that came online goes back the same way. */
const Online = ({ b }) => (b.pays.some((p) => p.how === 'online') ? <div className="mt-3"><Note>They paid online. Send it back in your Razorpay account (Transactions, then Refund), and write it here too.</Note></div> : null);

export function MoneySheet({ b, at }) {
  const { vars, shut, show } = useDesk();
  const [back, setBack] = useState(Boolean(at.back));
  const [amt, setAmt] = useState(String((at.back ? b.bill.back : b.bill.due) || ''));
  const [how, setHow] = useState('cash');
  const [busy, go] = useGo(b);
  const n = num(amt);
  const save = () => go('money', { how, amt: back ? -n : n }, back ? `${formatINR(n)} given back.` : `${formatINR(n)} received.`, () => show(b.id));
  return (
    <Sheet title={back ? `Give money back to ${firstName(b.name)}` : `Take money from ${firstName(b.name)}`} vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!n} onClick={save}>{back ? `${formatINR(n)} given back` : `${formatINR(n)} received`}</Btn>}>
      <Back onClick={() => show(b.id)} />
      <p className="mb-4 text-[15px]"><b>{what(b)}</b>. {b.bill.back > 0 ? `${formatINR(b.bill.back)} to give back.` : b.bill.due > 0 ? `${formatINR(b.bill.due)} to pay.` : 'Everything is paid.'}</p>
      <div className="max-w-[240px] mb-3"><Rs id="mo-amt" label="How much?" value={amt} onChange={setAmt} /></div>
      <Ways value={how} onPick={setHow} site={isSite(b.src) && !back} />
      {back ? <Online b={b} /> : null}
      {b.bill.paid > 0 && !at.back ? <button type="button" onClick={() => { setBack(!back); setAmt(back ? String(b.bill.due || '') : ''); }} className="mt-5 min-h-[44px] text-[14.5px] font-bold text-[var(--tx)]">{back ? 'Take money instead' : 'Give money back'}</button> : null}
    </Sheet>
  );
}

// What the desk adds most, and the bill it belongs to.
const QUICK = [['Laundry', 'serv'], ['Taxi', 'serv'], ['Room heater', 'serv'], ['Water bottle', 'serv'], ['Late leaving', 'room'], ['Early check-in', 'room'], ['Extra bed', 'room'], ['Something broken', 'serv']];
export function ChargeSheet({ b, at }) {
  const { vars, shut, show, openSheet, more } = useDesk();
  const [part, setPart] = useState('serv');
  const [t, setT] = useState(''); const [amt, setAmt] = useState(''); const [less, setLess] = useState(false);
  const [busy, go] = useGo(b);
  const back = () => (at.out ? openSheet({ k: 'out', id: b.id }) : show(b.id));
  const save = () => go('charge', { t: t.trim() || 'Discount', amt: less ? -num(amt) : num(amt), part }, less ? 'Discount given. The guest sees it on their bill.' : 'Added. The guest sees it on their bill.', back);
  return (
    <Sheet title={less ? 'Give a discount' : 'Add to the bill'} vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!num(amt) || (!less && t.trim().length < 2)} onClick={save}>{less ? 'Give the discount' : 'Add'}</Btn>}>
      <Back onClick={back} />
      <Pills list={[[false, 'Add an amount'], [true, 'Discount']]} value={less} onPick={(v) => { setLess(v); setT(''); setPart(v ? 'room' : 'serv'); }} />
      {less ? null : <div className="mt-4 flex flex-wrap gap-2">{QUICK.map(([q, p]) => <button key={q} type="button" onClick={() => { setT(q); setPart(p); }} className={`min-h-[42px] px-3.5 rounded-full border text-[14px] font-bold ${t === q ? 'border-[var(--ac)] bg-[var(--tint)] text-[var(--tx)]' : 'border-gray-300 bg-white'}`}>{q}</button>)}</div>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><Field id="ch-t" label={less ? 'Why (if you like)' : 'What is it?'} maxLength={60} value={t} onChange={(e) => setT(e.target.value)} /><Rs id="ch-amt" label="How much?" max={6} value={amt} onChange={setAmt} /></div>
      <Sub>{less ? 'Off which bill?' : 'On which bill?'}</Sub>
      <Pills list={['room', 'serv', ...(more.kind === 'lodge' ? [] : ['food', 'bar'])].map((p) => [p, PART[p]])} value={part} onPick={setPart} />
      {less || more.kind === 'lodge' ? null : <p className="mt-4 text-[14px] text-gray-600">Food ordered from the room comes on the bill by itself.</p>}
    </Sheet>
  );
}

export function DatesSheet({ b }) {
  const { vars, shut, show, board, today, rules } = useDesk();
  const here = b.st === 'in';
  const [from, setFrom] = useState(here || b.from >= today ? b.from : today);
  const [n, setN] = useState(Math.max(1, nightsBetween(b.from, b.to)) + (here ? 1 : 0));
  const [rate, setRate] = useState('');
  const [busy, go] = useGo(b);
  const to = addDays(from, n); const taken = takenOf(board, b.id); const start = here ? (b.to < to ? b.to : to) : from;
  const busyRooms = start < to ? b.rooms.filter((r) => !isFree(taken, r, start < today ? today : start, to)) : [];
  const price = here && start < to && !b.rate ? b.rooms.reduce((a, r) => a + nightPrice(rules, rules.types.find((t) => t.rooms.includes(r)), start), 0) : 0;
  const save = () => go('dates', { from, to, ...(num(rate) ? { rate: num(rate) } : {}) }, `${what(b)} ${b.rooms.length > 1 ? 'are' : 'is'} kept till ${dayText(to)}.`, () => show(b.id));
  return (
    <Sheet title={here ? 'More or fewer nights' : 'Change dates'} vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={busyRooms.length > 0 || (from === b.from && to === b.to && !num(rate))} onClick={save}>Save, leaves {dayNear(to, today).toLowerCase() === 'today' ? 'today' : dayText(to)}</Btn>}>
      <Back onClick={() => show(b.id)} />
      <p className="mb-4 text-[15px]"><b>{what(b)}</b>, now {dayText(b.from)} to {dayText(b.to)}.</p>
      <div className="grid grid-cols-2 gap-3">
        {here ? null : <DateIn id="dt-from" label="Comes" value={from} min={today} onChange={(e) => e.target.value && setFrom(e.target.value)} />}
        <Stepper label="Stays" text={many(n, 'night')} noLess={n <= 1 || (here && addDays(from, n - 1) < today)} noMore={n >= 200} onLess={() => setN(n - 1)} onMore={() => setN(n + 1)} />
      </div>
      {busyRooms.length ? <div className="mt-4"><Note warn>{roomsText(busyRooms)} {busyRooms.length > 1 ? 'are' : 'is'} booked by somebody else then. Change the room first, or choose other days.</Note></div> : null}
      <div className="mt-4 max-w-[300px]"><Rs id="dt-rate" label="Another price for these nights" value={rate} placeholder={b.rate ? String(b.rate) : price ? String(Math.round(price / b.rooms.length)) : 'Your usual price'} onChange={setRate} hint={b.rate ? 'Empty: the price you agreed before.' : 'Empty: your usual price.'} /></div>
    </Sheet>
  );
}

export function MoveSheet({ b, at }) {
  const { vars, shut, show, board, rules, today, openSheet } = useDesk();
  const [old, setOld] = useState(at.room || b.rooms[0]);
  const [next, setNext] = useState('');
  const [keep, setKeep] = useState(false);
  const [busy, go] = useGo(b);
  const here = b.st === 'in'; const start = here ? today : b.from; const end = b.to > start ? b.to : addDays(start, 1);
  const taken = takenOf(board, b.id); const now = here || b.from <= today;
  const can = (r) => !b.rooms.includes(r) && freeRooms(taken, [r], start < today ? today : start, end).length > 0 && (!now || (!inRoom(board, r) && !['dirty', 'shut'].includes(roomState(board, r))));
  const groups = rules.types.map((t) => [t, t.rooms.filter(can)]).filter((x) => x[1].length);
  const save = () => go('move', { a: old, b: next, keep }, `Moved from ${old} to ${next}.${here ? ` Room ${old} is on the cleaning list.` : ''}`, () => (at.room ? openSheet({ k: 'in', id: b.id }) : show(b.id)));
  return (
    <Sheet title="Change room" vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={!next} onClick={save}>{next ? `Move to room ${next}` : 'Tap the new room'}</Btn>}>
      <Back onClick={() => show(b.id)} />
      {b.rooms.length > 1 ? <><Sub>Which room do you change?</Sub><Pills list={b.rooms.map((r) => [r, r])} value={old} onPick={setOld} /></> : <p className="text-[15px]"><b>{b.name}</b>, now room {old}.</p>}
      {groups.map(([t, list]) => <div key={t.id}><Sub>{t.name}, {formatINR(nightPrice(rules, t, start))}</Sub><div className="flex flex-wrap gap-2">{list.map((r) => <Pill key={r} on={next === r} onClick={() => setNext(r)}>{r}</Pill>)}</div></div>)}
      {groups.length ? <div className="mt-5"><Tick on={keep} onClick={() => setKeep(!keep)} sub="For example when the AC is not working and you give a better room.">Keep the old price</Tick></div> : <div className="mt-4"><Note warn>No other clean room is free for all these nights.</Note></div>}
    </Sheet>
  );
}

export function EditSheet({ b }) {
  const { vars, shut, show, rules } = useDesk();
  const [f, setF] = useState({ name: b.name, phone: b.phone, others: b.others || '', guests: b.guests, eta: b.eta || '', note: b.note || '', bf: Boolean(b.bf) });
  const [id, setId] = useState({ t: b.kyc?.t || 'Aadhaar', no: b.kyc?.no || '', city: b.city || '' });
  const [busy, go] = useGo(b);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = () => go('edit', { ...f, city: id.city, bf: rules.bf > 0 ? f.bf : undefined, ...(id.no.length === 4 ? { kyc: { t: id.t, no: id.no } } : {}) }, 'Saved.', () => show(b.id));
  return (
    <Sheet title="Details" vars={vars} onClose={shut} foot={<Btn size="lg" className="flex-1" busy={busy} disabled={f.name.trim().length < 2} onClick={save}>Save</Btn>}>
      <Back onClick={() => show(b.id)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ed-name" label="Name" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} />
        <Field id="ed-phone" label="WhatsApp number" inputMode="numeric" value={f.phone} onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').slice(-10) })} />
        <Stepper label="People" text={people(f.guests)} noLess={f.guests <= 1} noMore={f.guests >= 60} onLess={() => set({ guests: f.guests - 1 })} onMore={() => set({ guests: f.guests + 1 })} />
        <Field id="ed-others" label="Names of the others" maxLength={300} value={f.others} onChange={(e) => set({ others: e.target.value })} />
      </div>
      <Sub>ID</Sub>
      <IdBox v={id} set={(p) => setId((x) => ({ ...x, ...p }))} />
      {rules.bf > 0 ? <div className="mt-4"><Tick on={f.bf} onClick={() => set({ bf: !f.bf })} sub={`${formatINR(rules.bf)} for each person, every morning`}>Breakfast</Tick></div> : null}
      <Field id="ed-note" className="mt-4" area label="Note for the desk" maxLength={300} value={f.note} onChange={(e) => set({ note: e.target.value })} />
    </Sheet>
  );
}

const WHY = ['The guest cancelled', 'Did not come', 'We have no room', 'Wrong booking'];
export function CancelSheet({ b }) {
  const { vars, shut, show, openSheet, rules, today } = useDesk();
  const paid = b.bill.paid;
  // Late: the rule on the hotel's page says the first part stays with the hotel.
  const late = rules.cancel > 0 && nightsBetween(today, b.from) < rules.cancel;
  const [why, setWhy] = useState('');
  const [keep, setKeep] = useState(String(late ? Math.min(paid, b.advDue || paid) : 0));
  const [how, setHow] = useState('');
  const [busy, go] = useGo(b);
  const back = Math.max(0, paid - num(keep));
  const save = () => go('cancel', { why, keep: num(keep), ...(back && how ? { how } : {}) }, '', () => openSheet({ k: 'done', id: b.id, what: 'cancel' }));
  return (
    <Sheet title="Cancel the booking" vars={vars} onClose={shut} foot={<><Btn size="lg" kind="line" onClick={() => show(b.id)}>Keep it</Btn><Btn size="lg" className="flex-1 !bg-red-700" busy={busy} disabled={!why.trim()} onClick={save}>Cancel the booking</Btn></>}>
      <p className="text-[15px]"><b>{b.name}</b>, {what(b).toLowerCase()}, {dayText(b.from)} to {dayText(b.to)}.</p>
      <Sub>Why?</Sub>
      <Pills list={WHY.map((w) => [w, w])} value={why} onPick={setWhy} />
      {paid > 0 ? (
        <>
          <Sub>{formatINR(paid)} is paid</Sub>
          <div className="max-w-[240px]"><Rs id="cn-keep" label="You keep" value={keep} onChange={(v) => setKeep(String(Math.min(num(v), paid)))} hint={back ? `You give back ${formatINR(back)}.` : 'You give nothing back.'} /></div>
          {back ? <div className="mt-3"><p className="text-[13.5px] font-bold mb-1.5">Given back now?</p><Pills list={[['cash', 'Yes, cash'], ['upi', 'Yes, UPI'], ['', 'Not yet']]} value={how} onPick={setHow} /></div> : null}
          {back ? <Online b={b} /> : null}
        </>
      ) : null}
      {isLive(b) ? null : <Note warn>This booking is over.</Note>}
    </Sheet>
  );
}
