// Every booking: the list with its filters, and one booking in full.
import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, Phone, Plus, Search } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { FILTERS, HOW, advanceWaits, allDay, atIndia, bookWhen, canDo, clockText, dayName, findBookings, firstName, isLive, mapLink, personState, sortBookings, stepLabel, stepsOf, untilText, whenText, workText } from '../../../utils/booking';
import { PhotoAdd, PhotoStrip } from '../../booking/photos';
import { Btn, Card, Face, Field, Sheet, Stars, StatusChip } from '../../booking/parts';
import { cx, inputCls, useInView } from '../../booking/ui';
import { useBook } from './ctx';
import { AdvanceBox, Discount, Empty, ExtraBox, Lines, MessageBtn, StepBtn } from './pieces';

const PAGE = 40;

export default function BookingsTab() {
  const { board, today, filter, setFilter, open, setOpen, setSheet, wide, seed, act, quoting, event } = useBook();
  const [q, setQ] = useState('');
  const [n, setN] = useState(PAGE);
  // Text typed in the dashboard's own search box lands here (once per hand-off).
  const [seen, setSeen] = useState(null);
  if (seed?.q && seed !== seen) { setSeen(seed); setQ(seed.q); }
  const strip = useInView(filter);
  const f = FILTERS.find((x) => x[0] === filter) || FILTERS[0];
  const list = useMemo(() => sortBookings(findBookings(board.bookings.filter((b) => f[2](b, today)), q)), [board, f, q, today]);
  const b = board.bookings.find((x) => x.id === open) || (wide ? list[0] : null);

  // Opened: what the customer did is seen, and the number on Bookings goes down.
  const unread = b?.news && b.id === open ? b.id : null;
  useEffect(() => { if (unread) act({ id: unread }, 'seen'); }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps -- once per booking

  // On a phone the booking replaces the list: start at its top.
  useEffect(() => { if (!wide && open) window.scrollTo({ top: 0 }); }, [wide, open]);

  if (!wide && b) {
    return <div><button type="button" onClick={() => setOpen(null)} className="min-h-[44px] mb-2 inline-flex items-center gap-1 text-[15px] font-bold text-gray-800"><ChevronLeft size={19} />All bookings</button><Detail key={b.id} b={b} /></div>;
  }
  return (
    <div>
      <div className="flex gap-2.5">
        <div className="relative flex-1"><Search size={18} className="absolute left-3.5 top-3.5 text-gray-500" /><input aria-label="Find a booking" placeholder="Name, phone, work or number" value={q} onChange={(e) => { setQ(e.target.value); setN(PAGE); }} className={cx(inputCls, 'pl-11')} /></div>
        <Btn icon={Plus} onClick={() => setSheet({ k: quoting ? 'event' : 'add' })}>{!wide ? 'Add' : event ? 'Add event' : 'Add booking'}</Btn>
      </div>
      <div ref={strip} className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 lg:mx-0 lg:px-0">
        {FILTERS.map(([k, l, g]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setOpen(null); setN(PAGE); }} className={cx('h-10 px-3.5 rounded-full text-[14px] font-bold shrink-0', filter === k ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-800')}>{l} <span className="opacity-75">{board.bookings.filter((x) => g(x, today)).length}</span></button>)}
      </div>
      <div className="mt-4 grid gap-4 items-start lg:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)]">
        <div>
          <ul className="space-y-2.5">
            {list.slice(0, n).map((x) => (
              <li key={x.id}>
                <button type="button" aria-pressed={b?.id === x.id} onClick={() => setOpen(x.id)} className={cx('w-full text-left bg-white rounded-2xl p-3.5 border', wide && b?.id === x.id ? 'border-[var(--ac)] ring-1 ring-[var(--ac)]' : 'border-gray-200/80')}>
                  <span className="flex items-start gap-2"><b className="flex-1 text-[15px] leading-snug">{x.name}</b><StatusChip st={x.st} event={event} /></span>
                  <span className="block mt-1 text-[14px] text-gray-800">{workText(x)}</span>
                  <span className="flex mt-1.5 text-[13.5px] text-gray-600"><span className="flex-1">{bookWhen(x, today)}</span><b className={x.st === 'done' && x.toPay > 0 ? 'text-red-700' : 'text-gray-900'}>{x.st === 'done' && x.toPay > 0 ? `Collect ${formatINR(x.toPay)}` : formatINR(x.total)}</b></span>
                  {advanceWaits(x) && !x.news ? <span className="block mt-1.5 text-[13.5px] font-bold text-amber-800">Advance of {formatINR(x.advDue)} not received</span> : null}
                  {x.news ? <span className="block mt-1.5 text-[13.5px] font-bold text-amber-800">{x.news}</span> : null}
                </button>
              </li>
            ))}
          </ul>
          {list.length > n ? <Btn kind="line" className="w-full mt-3" onClick={() => setN(n + PAGE)}>Show more ({list.length - n})</Btn> : null}
          {list.length ? null : <Empty>{q ? 'Nothing found.' : filter === 'all' ? 'No bookings yet. Share your page, or add a phone booking.' : 'Nothing here.'}</Empty>}
        </div>
        {wide && b ? <Detail key={b.id} b={b} /> : null}
      </div>
    </div>
  );
}

const Row = ({ t, children, more, top }) => <div className={`flex gap-3 ${top ? 'items-start' : 'items-baseline'}`}><dt className="w-[64px] shrink-0 text-gray-600">{t}</dt><dd className="flex-1 min-w-0">{children}</dd>{more}</div>;

function Detail({ b }) {
  const { board, today, act, setSheet, event, vars, book, say, run, showQuote } = useBook();
  const [cancel, setCancel] = useState(false);
  const [why, setWhy] = useState('');
  const [log, setLog] = useState(false);
  // Kept while the booking is open, though it counts as seen from now on.
  const [news, setNews] = useState(b.news);
  if (b.news && b.news !== news) setNews(b.news);
  const steps = [...stepsOf(b.mode), 'paid'];
  const at = b.paidAt ? steps.length - 1 : steps.indexOf(b.st);
  const closed = ['cancelled', 'expired', 'unpaid'].includes(b.st);
  const owe = b.st === 'done' && b.toPay > 0;
  const early = ['new', 'confirmed'].includes(b.st);
  const ids = b.lines.map((l) => String(l.id));
  const able = board.team.filter((w) => canDo(w, ids) || w.id === b.worker?.id);
  const cashWith = b.cashWith && !b.cashGot ? board.team.find((w) => w.id === b.cashWith)?.name || 'your team' : '';
  return (
    <Card className="overflow-hidden">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <Face name={b.name} size={46} />
          <div className="flex-1 min-w-0"><h2 className="text-[19px] font-extrabold leading-tight">{b.name}</h2><p className="text-[14px] text-gray-600 mt-0.5">#{b.no}, {b.src === 'page' ? 'booked on your page' : 'added by you'}</p></div>
          <StatusChip st={b.st} event={event} />
        </div>
        {news && !(b.paidAt && /paid/.test(news)) ? <p className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[15px] font-bold">{news}</p> : null}
        {b.st === 'unpaid' ? <p className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[15px]">Paying the advance of {formatINR(b.advDue)} now. The time is kept until {clockText(b.hold)}.</p> : null}
        {closed || b.st === 'new' ? null : (
          <ol className="mt-5 grid" style={{ gridTemplateColumns: `repeat(${steps.length},minmax(0,1fr))` }}>
            {steps.map((k, i) => (
              <li key={k} className="relative text-center">
                {i ? <span className="absolute top-[10px] h-[3px] left-0 right-1/2" style={{ background: at >= i ? 'var(--bt)' : '#e5e7eb' }} /> : null}
                {i < steps.length - 1 ? <span className="absolute top-[10px] h-[3px] left-1/2 right-0" style={{ background: at > i ? 'var(--bt)' : '#e5e7eb' }} /> : null}
                <span className={cx('relative mx-auto w-6 h-6 rounded-full grid place-items-center', at >= i ? 'text-white' : 'bg-gray-200')} style={at >= i ? { background: 'var(--bt)' } : undefined}>{at >= i ? <Check size={13} strokeWidth={3.4} /> : null}</span>
                <span className="block mt-1 text-[12.5px] sm:text-[13px] text-gray-800">{k === 'paid' ? 'Paid' : stepLabel(k, event)}</span>
              </li>
            ))}
          </ol>
        )}
        {owe && b.said ? <p className="mt-4 rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[15px]">{firstName(b.name)} says it is paid {b.saidHow === 'upi' ? 'by UPI' : 'in cash'}. Check, then tap how it came.</p> : null}
        <div className="mt-5 flex flex-wrap gap-2.5">
          <StepBtn b={b} />
          {owe ? <><Btn kind="line" onClick={() => act(b, 'paid', { how: 'upi' }, 'Money received by UPI.')}>UPI</Btn><Btn kind="line" onClick={() => act(b, 'paid', { how: 'card' }, 'Money received by card.')}>Card</Btn></> : null}
          <MessageBtn b={b} />
          {b.phone ? <Btn kind="line" icon={Phone} href={`tel:+91${b.phone}`}>Call</Btn> : null}
        </div>
      </div>
      <dl className="border-t border-gray-100 px-5 py-4 space-y-4 text-[15px]">
        <Row t="When" more={early ? <button type="button" onClick={() => setSheet({ k: 'move', id: b.id })} className="py-1.5 -my-1.5 font-bold text-[var(--tx)]">Change</button> : null}><b>{bookWhen(b, today)}</b><span className="text-gray-600">{allDay(b) ? ', the whole day' : ` to ${untilText(b.start, b.mins)}`}</span></Row>
        {closed ? null : (
          <Row t="Who">
            <select aria-label="Who does this work" value={b.worker?.id || ''} disabled={!early} onChange={(e) => e.target.value && act(b, 'move', { worker: e.target.value }, 'Changed who does the work.')} className={cx(inputCls, 'font-bold disabled:bg-gray-50 disabled:opacity-100')}>
              {b.worker ? null : <option value="">Choose a person</option>}
              {b.worker && !able.some((w) => w.id === b.worker.id) ? <option value={b.worker.id}>{b.worker.name}</option> : null}
              {able.map((w) => <option key={w.id} value={w.id}>{w.name}{w.id === b.worker?.id ? '' : ` (${personState(w, b, board)})`}</option>)}
            </select>
            {b.asked ? <span className="block mt-1 text-[13.5px] text-gray-600">The customer chose this person.</span> : null}
          </Row>
        )}
        {b.addr ? <Row t="Where" more={<a href={mapLink(b.addr)} target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--tx)]">Map</a>}><b>{b.addr}</b></Row> : null}
        {b.note ? <Row t="Note">{b.note}</Row> : null}
        {b.photos?.length || isLive(b) || b.st === 'done' ? (
          <Row t="Photos" top>
            <PhotoStrip photos={b.photos} names vars={vars} onRemove={(p) => run(() => book.photoOff(b.id, p.u), 'Photo removed.')} />
            {b.st !== 'cancelled' && (b.photos || []).filter((p) => p.by === 'shop').length < 10 ? <PhotoAdd who={book.photoBy(b.id)} kind={b.st === 'done' || b.st === 'working' ? 'after' : 'before'} onDone={book.reload} onError={(t) => say(t, true)} className={cx('min-h-[40px] text-[14.5px] font-bold text-[var(--tx)]', b.photos?.length && 'mt-1')}>Add a photo</PhotoAdd> : null}
          </Row>
        ) : null}
        {b.quote ? <Row t="Price"><button type="button" onClick={() => showQuote(b.quote)} className="font-bold text-[var(--tx)]">See what was asked and agreed</button></Row> : null}
        {b.st === 'cancelled' ? <Row t="Why">{b.why || 'No reason given'}, cancelled by {b.by === 'shop' ? 'you' : 'the customer'}</Row> : null}
      </dl>
      <div className="border-t border-gray-100 px-5 py-4">
        <Lines b={b} />
        <Discount b={b} />
        {b.advPaid > 0 ? <div className="mt-2 flex text-[15px] text-emerald-800"><span className="flex-1">Advance {b.advHow && b.advHow !== 'online' ? `received, ${HOW[b.advHow]}` : 'paid online'}</span><b>{formatINR(b.advPaid)}</b></div> : null}
        <AdvanceBox b={b} />
        {b.paidAt && b.total > b.advPaid ? <div className="mt-2 flex text-[15px] text-emerald-800"><span className="flex-1">Paid by {HOW[b.how]}, {dayName(atIndia(b.paidAt).d, today).toLowerCase()}</span><b>{formatINR(b.total - b.advPaid)}</b></div> : null}
        {b.toPay > 0 && !closed ? <div className="mt-3 flex items-baseline rounded-xl bg-[var(--tint)] px-4 py-3"><b className="flex-1 text-[15px]">{b.st === 'done' ? 'To collect' : 'To collect after the work'}</b><b className="text-[21px]">{formatINR(b.toPay)}</b></div> : null}
        {cashWith ? <div className="mt-3 flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-2 text-[14.5px]"><span className="flex-1">Cash is with {cashWith}</span><Btn size="sm" kind="line" onClick={() => act(b, 'cashgot', {}, 'Cash received.')}>Got it</Btn></div> : null}
        {b.st === 'cancelled' && b.advPaid > 0 ? (b.advBack ? <p className="mt-3 text-[14.5px] text-gray-700">You marked the advance as given back.</p>
          : <div className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[14.5px]"><p>The advance of {formatINR(b.advPaid)} is still with you.{b.advHow && b.advHow !== 'online' ? '' : ' To give it back, open Razorpay and refund it there.'}</p><Btn size="sm" kind="line" className="mt-2" onClick={() => act(b, 'advback', {}, 'Marked as given back.')}>I gave it back</Btn></div>) : null}
        <ExtraBox b={b} />
      </div>
      {b.stars ? <div className="border-t border-gray-100 px-5 py-4 flex items-center gap-3 text-[15px]"><Stars n={b.stars} />Their review is on your page</div> : null}
      <div className="border-t border-gray-100 px-5 py-2 flex flex-wrap gap-x-6">
        {['new', 'confirmed', 'going', 'working'].includes(b.st) ? <button type="button" onClick={() => setCancel(true)} className="min-h-[44px] text-[14.5px] font-bold text-red-700">Cancel this booking</button> : null}
        {b.log?.length ? <button type="button" aria-expanded={log} onClick={() => setLog(!log)} className="min-h-[44px] text-[14.5px] font-bold text-gray-700">{log ? 'Hide history' : 'History'}</button> : null}
      </div>
      {log ? <ul className="px-5 pb-4 space-y-2 text-[14px] text-gray-700">{[...b.log].reverse().map((l, i) => <li key={i} className="flex gap-3"><span className="w-[132px] shrink-0 text-gray-600">{whenText(l.at, today)}</span><span className="flex-1"><b>{l.who}:</b> {l.what}</span></li>)}</ul> : null}
      {cancel ? <CancelSheet b={b} why={why} setWhy={setWhy} onClose={() => setCancel(false)} /> : null}
    </Card>
  );
}

function CancelSheet({ b, why, setWhy, onClose }) {
  const { act, vars, today } = useBook();
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="Cancel this booking?" vars={vars} onClose={onClose}
      foot={<><Btn kind="line" className="flex-1" onClick={onClose}>Keep it</Btn><Btn kind="red" className="flex-1" busy={busy} onClick={async () => { setBusy(true); if (await act(b, 'cancel', { why }, `Cancelled. Tell ${firstName(b.name)} on WhatsApp.`)) onClose(); else setBusy(false); }}>Yes, cancel</Btn></>}>
      <p className="text-[15.5px]">{b.name}, {workText(b)}, {bookWhen(b, today)}</p>
      {b.advPaid > 0 ? <p className="mt-2 text-[15px] text-gray-700">{formatINR(b.advPaid)} advance is paid.{b.advHow && b.advHow !== 'online' ? ' Decide what you give back.' : ' Refund it in Razorpay after cancelling.'}</p> : null}
      <Field className="mt-4" id="d-why" label="Why? The customer sees this (optional)" maxLength={120} value={why} onChange={(e) => setWhy(e.target.value)} />
    </Sheet>
  );
}
