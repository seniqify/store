// Check out: tick what goes on the bill, generate it, take the money; the rest
// goes on another bill. Each bill has its own number, name and lines, so a
// company bill holds only what the guest wants on it.
import { useState } from 'react';
import { Check, ExternalLink, MessageCircle, Plus } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { PAID_BY, dayText, firstName, hotelAddress, many, nightsBetween, roomsText, stayLink } from '../../../utils/stay';
import { billMoney, billParts, billText, cutLeft, partNames, servWords, stillBooked } from '../../../utils/resort';
import { waTo } from '../../../utils/booking';
import { Btn, Field, Sheet } from '../../booking/parts';
import { cx } from '../../booking/ui';
import BillPaper from '../../stay/BillPaper';
import { useDesk } from './ctx';
import { Back, Note, Pills, Sub, Tick } from './pieces';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}$/;
const billWa = (b, x, hotel) => (b.phone ? waTo(b.phone, billText(b, x, { hotel, link: stayLink(b.token) })) : '');

/** One finished bill: who it is for, what is paid, and what to do with it. */
function BillCard({ b, x, from }) {
  const { act, openSheet, hotel } = useDesk();
  const [busy, setBusy] = useState('');
  const [sure, setSure] = useState(false);
  const mine = (b.pays || []).map((p, i) => ({ ...p, i })).filter((p) => p.bill === x.no);
  const last = [...mine].reverse().find((p) => p.how !== 'online');
  const go = async (key, action, p, ok) => { setBusy(key); await act(b.id, action, p, ok); setBusy(''); };
  const pay = (how) => go(how, 'money', { n: x.no, how, amt: x.due }, x.due > 0 ? `${formatINR(x.due)} received, ${PAID_BY[how]}.` : `${formatINR(-x.due)} given back.`);
  const wa = billWa(b, x, hotel);
  return (
    <li className="rounded-2xl border border-gray-200 p-4">
      <div className="flex gap-3"><b className="flex-1 text-[16px]">Bill {x.no}</b><b className="text-[17px] tabular-nums">{formatINR(x.total)}</b></div>
      <p className="text-[14px] text-gray-600">{partNames(x)}</p>
      <p className="mt-1.5 text-[14.5px]">{x.name}{x.gst ? `, GST ${x.gst}` : ''}.{x.before > 0 ? ` ${formatINR(x.before)} was paid before.` : ''}</p>
      {b.saidAt && b.saidBill === x.no ? <Said b={b} /> : null}
      {x.due ? (
        <div className="mt-3">
          <p className="mb-2 text-[14.5px] font-bold">{x.due > 0 ? `${formatINR(x.due)} to pay. Tap how they paid.` : `Give back ${formatINR(-x.due)}. Tap how.`}</p>
          <div className="grid grid-cols-3 gap-2">{[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']].map(([k, t]) => <Btn key={k} kind="soft" busy={busy === k} disabled={Boolean(busy)} onClick={() => pay(k)}>{t}</Btn>)}</div>
        </div>
      ) : (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[14.5px] font-bold text-emerald-800"><Check size={17} strokeWidth={3} aria-hidden="true" />Paid{mine.length ? `, ${[...new Set(mine.map((p) => PAID_BY[p.how] || p.how))].join(' and ')}` : ''}
          {last && b.st === 'in' ? <button type="button" disabled={Boolean(busy)} onClick={() => go('off', 'unmoney', { i: last.i }, 'That payment is taken off.')} className="min-h-[36px] px-1 text-[13.5px] font-semibold text-gray-600 underline underline-offset-2">Not right? Take it off</button> : null}</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Btn kind="line" onClick={() => openSheet({ k: 'paper', id: b.id, no: x.no, from })}>See the bill</Btn>
        {wa ? <Btn kind="line" icon={MessageCircle} href={wa}>WhatsApp</Btn> : <Btn kind="line" disabled>No number</Btn>}
      </div>
      {b.st === 'in' && !last ? (sure
        ? <div className="mt-3 flex items-center gap-2"><span className="flex-1 text-[14px]">Delete Bill {x.no}?</span><Btn size="sm" kind="red" busy={busy === 'del'} onClick={() => go('del', 'unbill', { n: x.no }, `Bill ${x.no} is deleted.`)}>Yes, delete</Btn><Btn size="sm" kind="plain" onClick={() => setSure(false)}>No</Btn></div>
        : <button type="button" onClick={() => setSure(true)} className="mt-1.5 min-h-[40px] text-[13.5px] font-semibold text-gray-600 underline underline-offset-2">Wrong bill? Delete it</button>) : null}
    </li>
  );
}
/** The guest wrote on their page that a UPI payment is made. */
export function Said({ b }) {
  const { act } = useDesk();
  return <div className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[14.5px]"><p>{firstName(b.name)} says <b>{formatINR(b.saidAmt)}</b> is paid by UPI{b.saidBill ? ` for Bill ${b.saidBill}` : ''}. Check your UPI app.</p><div className="mt-2.5 flex gap-2"><Btn size="sm" onClick={() => act(b.id, 'got', {}, 'Written on the bill.')}>It came</Btn><Btn size="sm" kind="line" onClick={() => act(b.id, 'notgot', {}, 'The guest sees that it is still to pay.')}>Not yet</Btn></div></div>;
}

/** The bills already made; without any, the boxes to tick. */
export function CheckOutSheet({ b, at }) {
  const { vars, shut, show, today, openSheet, stay, run, act, more, go, can, teamDo } = useDesk();
  const [another, setAnother] = useState(false);           // making one more bill
  const [off, setOff] = useState([]);                      // the boxes without a tick
  const [some, setSome] = useState(true);                  // leaving early: bill only the nights they stayed
  const [name, setName] = useState(b.name); const [gst, setGst] = useState('');
  const [later, setLater] = useState(false); const [back, setBack] = useState('');
  const [busy, setBusy] = useState(false); const [bad, setBad] = useState('');
  const bills = b.bills || []; const here = b.st === 'in';
  const cut = here ? cutLeft(b, today) : null;
  const parts = billParts(b, { kind: more.kind, lines: cut && some ? cut.lines : b.left });
  const open = parts.filter((p) => p.lines.some((l) => Number(l.amt) !== 0));
  const making = here && open.length > 0 && (!bills.length || another);
  const picked = open.filter((p) => !off.includes(p.id)); const rest = open.filter((p) => off.includes(p.id));
  const sum = picked.reduce((a, p) => a + p.sum, 0);
  const wait = here && b.bill.lines.some((l) => l.k === 'food' && l.wait > 0);
  const soon = here ? stillBooked(b) : [];
  const m = billMoney(b);

  async function generate() {
    const g = gst.trim().toUpperCase();
    if (g && !GSTIN.test(g)) { setBad('A GST number has 15 letters and digits, for example 27ABCDE1234F1Z5.'); document.getElementById('bl-gst')?.focus(); return; }
    setBusy(true); setBad('');
    const x = await act(b.id, 'bill', { parts: picked.map((p) => p.id), amt: Math.round(sum * 100) / 100, name: name.trim(), gst: g, ...(cut && some && picked.some((p) => p.id === 'room') ? { bill: 'stayed' } : {}) }, 'The bill is ready.');
    setBusy(false);
    if (x) { setAnother(false); setOff([]); setName(b.name); setGst(''); } else stay.reload();
  }
  async function leave() {
    setBusy(true);
    const x = await run(() => stay.set(b.id, 'out', { ...(m.due > 0 && later ? { later: true } : {}), ...(m.pool > 0 && back ? { how: back } : {}) }));
    setBusy(false);
    if (x) openSheet({ k: 'done', id: b.id, what: 'out' }); else stay.reload();
  }

  const stop = !here ? '' : open.length ? `${open.map((p) => p.name.replace(' bill', '')).join(', ')}: not on a bill yet` : m.over ? `Give back ${formatINR(-m.over.due)} on Bill ${m.over.no} first` : m.due > 0 && !later ? `${formatINR(m.due)} is still to pay` : '';
  const foot = making ? <Btn size="lg" className="flex-1" busy={busy} disabled={!picked.length || (wait && picked.some((p) => p.id === 'food' || p.id === 'bar'))} onClick={generate}>{picked.length ? `Generate bill, ${formatINR(sum)}` : 'Tick at least one'}</Btn>
    : here ? <div className="w-full">{stop ? <p className="mb-2 text-center text-[14px] font-semibold text-amber-900">{stop}</p> : null}<Btn size="lg" className="w-full" busy={busy} disabled={Boolean(stop) || wait} onClick={leave}>{m.pool > 0 && back ? `Gave back ${formatINR(m.pool)}, check out` : 'Check out'}</Btn></div>
      : <Btn size="lg" kind="line" className="flex-1" onClick={shut}>Close</Btn>;

  return (
    <Sheet title={!here ? `Bills of ${firstName(b.name)}` : making && bills.length ? 'Generate another bill' : `Check out ${firstName(b.name)}`} vars={vars} onClose={shut} foot={foot}>
      {making && bills.length ? <button type="button" onClick={() => setAnother(false)} className="-mt-2 mb-3 min-h-[40px] text-[14px] font-bold text-[var(--tx)]">Back to the bills</button> : !here || at?.from === 'bk' ? <Back onClick={() => show(b.id)} /> : null}
      <p className="text-[15px]"><b>{roomsText(b.rooms)}</b>, {here ? 'here since' : 'was here from'} {dayText(b.from)}{here ? '' : ` to ${dayText(b.to)}`}.{b.leaveT && here ? ` Wants to leave ${b.leaveT}.` : ''}</p>
      {wait ? <div className="mt-3 space-y-2"><Note warn>A food order from this room waits {can('tables') ? 'for your OK. Accept or cancel it first, then make the bill.' : 'for the OK of the waiter or the owner. After that you can make the food bill.'}</Note>{can('tables') ? <Btn size="sm" kind="line" onClick={() => { shut(); go('tables'); }}>Open the kitchen</Btn> : null}</div> : null}
      {soon.length ? <div className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[14.5px] text-amber-950"><p>{soon.some((s) => !s.bill) ? 'Booked, but not over yet. Cancel it if they are not staying for it.' : 'Booked, but not over yet. To cancel it, delete the bill first.'}</p><ul className="mt-1.5 space-y-1">{soon.map((s) => <li key={s.id} className="flex items-center gap-3"><b className="flex-1">{servWords(s, today)}</b>{s.bill ? <span className="flex-none">On Bill {s.bill}</span> : <Btn size="sm" kind="line" onClick={() => teamDo(`${s.k}.no`, { id: s.id, why: 'Cancelled at check-out' }, `${s.t} is cancelled and off the bill.`)}>Cancel it</Btn>}</li>)}</ul></div> : null}

      {making ? (
        <>
          {cut ? <><Sub>{firstName(b.name)} booked till {dayText(b.to)}</Sub><Pills list={[[true, `Bill ${many(cut.n, 'night')}`], [false, `Bill all ${many(nightsBetween(b.from, b.to), 'night')}`]]} value={some} onPick={setSome} /></> : null}
          <Sub>What goes on this bill?</Sub>
          <div className="space-y-2">{parts.map((p) => {
            const left = open.includes(p); const on = left && !off.includes(p.id);
            return (
              <button key={p.id} type="button" role="checkbox" aria-checked={on} disabled={!left} onClick={() => setOff(on ? [...off, p.id] : off.filter((x) => x !== p.id))}
                className={cx('w-full min-h-[62px] rounded-xl border-2 px-3.5 py-2.5 flex items-center gap-3.5 text-left', on ? 'border-[var(--bt)] bg-[var(--tint)]' : left ? 'border-gray-300 bg-white' : 'border-gray-100 bg-gray-50 text-gray-600')}>
                <span aria-hidden="true" className={cx('w-6 h-6 rounded-md border-2 grid place-items-center text-white shrink-0', on ? 'bg-[var(--bt)] border-[var(--bt)]' : left ? 'border-gray-400' : 'border-gray-300')}>{on ? <Check size={16} strokeWidth={3.5} /> : null}</span>
                <span className="flex-1 min-w-0"><b className="block text-[15px]">{p.name}</b><span className="block text-[13.5px] text-gray-600">{left ? `${p.sub}${p.on.length ? ', new since the last bill' : ''}` : p.on.length ? `Already on Bill ${p.on.join(' and ')}` : 'Nothing taken'}</span></span>
                {left ? <b className="text-[15.5px] tabular-nums">{formatINR(p.sum)}</b> : null}
              </button>
            );
          })}</div>
          {picked.length && rest.length ? <p className="mt-2.5 rounded-xl bg-[var(--tint)] px-3.5 py-2.5 text-[14px]">{rest.map((p) => `${p.name.replace(' bill', '')}, ${formatINR(p.sum)}`).join(' and ')}, stays for the next bill.</p> : null}
          <button type="button" onClick={() => openSheet({ k: 'charge', id: b.id, out: true })} className="mt-1 min-h-[44px] text-[14.5px] font-bold text-[var(--tx)]">Add something, or give a discount</button>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Field id="bl-name" label="Name on the bill" maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} hint="The guest, or their company." />
            <Field id="bl-gst" label="Company GST number, if they need it" maxLength={15} autoComplete="off" value={gst} onChange={(e) => { setBad(''); setGst(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '')); }} />
          </div>
          {bad ? <p role="alert" className="mt-2 text-[14px] font-semibold text-red-700">{bad}</p> : null}
        </>
      ) : (
        <>
          {b.saidAt && !b.saidBill ? <Said b={b} /> : null}
          {bills.length ? <ul className="mt-4 space-y-3">{bills.map((x) => <BillCard key={x.no} b={b} x={x} from="out" />)}</ul> : <div className="mt-4"><Note>There is nothing to pay.</Note></div>}
          {here && open.length ? (
            <div className="mt-3 rounded-2xl border-2 border-dashed border-gray-300 p-4">
              <div className="flex gap-3"><b className="flex-1 text-[15.5px]">Not on a bill yet</b><b className="tabular-nums">{formatINR(open.reduce((a, p) => a + p.sum, 0))}</b></div>
              <p className="text-[14px] text-gray-600">{open.map((p) => p.name.replace(' bill', '')).join(', ')}</p>
              <Btn icon={Plus} className="mt-3 w-full" onClick={() => { setOff([]); setAnother(true); }}>Generate another bill</Btn>
            </div>
          ) : null}
          {here && !open.length && m.due > 0 ? <div className="mt-3"><Tick on={later} onClick={() => setLater(!later)} sub="It stays on your Needs you list till the money comes.">They pay {formatINR(m.due)} later</Tick></div> : null}
          {here && !open.length && m.pool > 0 ? <><Sub>{firstName(b.name)} paid {formatINR(m.pool)} too much. Given back?</Sub><Pills list={[['cash', 'Yes, cash'], ['upi', 'Yes, UPI'], ['', 'Not yet']]} value={back} onPick={setBack} /></> : null}
          {here ? <button type="button" onClick={() => openSheet({ k: 'charge', id: b.id, out: true })} className="mt-1 min-h-[44px] text-[14.5px] font-bold text-[var(--tx)]">Add something, or give a discount</button> : null}
        </>
      )}
    </Sheet>
  );
}

/** The bill as the guest gets it. */
export function PaperSheet({ b, at }) {
  const { vars, shut, show, openSheet, config, hotel } = useDesk();
  const x = (b.bills || []).find((y) => y.no === at.no);
  if (!x) return null;
  const back = () => (at.from === 'out' ? openSheet({ k: 'out', id: b.id }) : show(b.id));
  const wa = billWa(b, x, hotel);
  return (
    <Sheet title={`Bill ${x.no}: ${partNames(x)}`} vars={vars} onClose={shut} foot={<>
      <Btn size="lg" kind={wa ? 'line' : 'main'} icon={ExternalLink} className="flex-1" href={`${stayLink(b.token, window.location.origin)}?bill=${x.no}`}>Print or save</Btn>
      {wa ? <Btn size="lg" icon={MessageCircle} className="flex-1" href={wa}>WhatsApp</Btn> : null}</>}>
      <button type="button" onClick={back} className="-mt-2 mb-3 min-h-[40px] text-[14px] font-bold text-[var(--tx)]">Back</button>
      <BillPaper shop={{ name: hotel, address: hotelAddress(config), gst: config.gst }} b={b} x={x} />
    </Sheet>
  );
}
