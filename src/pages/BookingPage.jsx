// A customer's booking at a service shop: pocketlink.store/booking/<token>.
// The link is the key (svc_booking / svc_change): follow the work, change the
// time, answer extra work, pay, review. Prices and rules come from the database.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Camera, Check, MapPin, MessageCircle, Phone } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { checkBookingPaid, payBooking, removePhoto, svcBooking, svcChange } from '../utils/bookingService';
import { advanceWaits, allDay, atIndia, bookWhen, brandVars, clockText, dayLong, extraWaiting, firstName, mapLink, shopPlace, stepLabel, stepsOf, timeText, untilText, upiLink, waTo, whenText, workText } from '../utils/booking';
import { PhotoAdd, PhotoStrip } from '../components/booking/photos';
import { Btn, Face, Field, Problem, Sheet, Spinner, Stars, Step, TimePicker } from '../components/booking/parts';
import { cx } from '../components/booking/ui';

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function headline(b) {
  const { d, m } = atIndia(b.start);
  const day = allDay(b);
  const time = day ? dayLong(d) : `${dayLong(d)}, ${timeText(m)}`;
  if (day && b.st === 'expired') return ['This date was not kept', 'The advance was not paid in time. Open your price to try again.'];
  if (day && b.st === 'unpaid') return ['Pay to lock your date', time];
  if (day && b.st === 'confirmed') return ['Your date is locked', time];
  if (day && b.st === 'working' && b.shop.rules.event) return ['Setting up your event', b.worker?.name || ''];
  if (b.st === 'expired') return ['This time was not kept', 'The advance was not paid in time. Please choose a time again.'];
  if (b.st === 'cancelled') return ['Booking cancelled', b.why || (b.by === 'shop' ? 'The shop cancelled this booking.' : 'You can book again any time.')];
  if (b.st === 'unpaid') return ['Pay to lock your time', time];
  if (b.st === 'new') return ['Booking sent', 'The shop will confirm it soon.'];
  if (b.st === 'confirmed') return ['Your booking is confirmed', time];
  if (b.st === 'going') return [b.worker?.name ? `${firstName(b.worker.name)} is on the way` : 'We are on the way', `Your time: ${timeText(m)}`];
  if (b.st === 'working') return ['Work has started', b.worker?.name ? `By ${b.worker.name}` : ''];
  return b.toPay > 0 ? ['The work is done', 'Please check it and pay.'] : ['All done and paid', `Thank you, ${firstName(b.name)}.`];
}

export default function BookingPage() {
  const { token = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [b, setB] = useState(TOKEN.test(token) ? undefined : null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState(params.get('photos') === '0' ? 'Your booking is with the shop, but a photo did not go through. Please add it again below.' : '');
  const [busy, setBusy] = useState('');
  const [sheet, setSheet] = useState('');            // 'move' | 'cancel'
  const [time, setTime] = useState(null);
  const [again, setAgain] = useState(0);
  const [why, setWhy] = useState('');
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState('');
  const asked = useRef(false);

  const load = useCallback(() => svcBooking(token).then((x) => { setB(x || null); setOffline(false); return x; }, () => { setOffline(true); return null; }), [token]);

  // The page stays open on the customer's phone: look again while it is on.
  const over = b && (b.st === 'cancelled' || (b.st === 'done' && !b.toPay));
  useEffect(() => {
    if (!TOKEN.test(token)) return undefined;
    load();
    return undefined;
  }, [token, load]);
  useEffect(() => {
    if (!b || over) return undefined;
    const look = () => { if (!document.hidden) load(); };
    const id = setInterval(look, b.st === 'confirmed' ? 30000 : 12000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [b?.st, over, load]); // eslint-disable-line react-hooks/exhaustive-deps -- only the status sets the pace
  useEffect(() => { if (b?.shop?.name) document.title = `Your booking at ${b.shop.name}`; return () => { document.title = 'PocketLink'; }; }, [b?.shop?.name]);

  const act = useCallback(async (key, fn) => {
    setBusy(key); setError('');
    try { const x = await fn(); if (x?.no) setB(x); return true; }
    catch (e) { setError(e.message); if (e.taken) { setTime(null); setAgain((n) => n + 1); } else load(); return false; }
    finally { setBusy(''); }
  }, [load]);

  const pay = useCallback(() => act('pay', async () => {
    const paid = await payBooking({ token, name: b.name, phone: b.phone, shopName: b.shop.name, color: b.shop.color });
    let x = await svcBooking(token);
    // The money is taken a moment before our records say so.
    if (paid && (x?.st === 'unpaid' || x?.toPay > 0) && x?.rzWait) { await checkBookingPaid(token); x = await svcBooking(token); }
    return x;
  }), [act, token, b]);

  // Came straight from booking: open the payment. Came back after closing the
  // page while paying: ask whether that payment went through.
  useEffect(() => {
    if (!b || asked.current) return;
    asked.current = true;
    if (params.get('pay')) {
      setParams({}, { replace: true });
      if (b.st === 'unpaid' && b.shop.online) setTimeout(pay, 0);
    } else if (b.rzWait && (['unpaid', 'expired'].includes(b.st) || b.toPay > 0)) {
      checkBookingPaid(token).then((paid) => { if (paid) load(); });
    }
  }, [b, params, setParams, pay, load, token]);

  const vars = useMemo(() => brandVars(b?.shop?.color, b?.shop?.dark), [b?.shop?.color, b?.shop?.dark]);

  if (b === undefined) return <div className="min-h-screen grid place-items-center bg-white">{offline ? <p className="p-6 text-center text-[16px] text-gray-800">No internet. <button type="button" className="font-bold underline" onClick={load}>Try again</button></p> : <Spinner />}</div>;
  if (b === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-white p-6 text-center">
        <div><p className="text-[20px] font-extrabold text-gray-900">Booking not found</p><p className="mt-1 text-[15px] text-gray-700">Please check the link, or ask the shop to send it again.</p></div>
      </div>
    );
  }

  const { shop } = b;
  const visit = b.mode === 'visit';
  const { d, m } = atIndia(b.start);
  const steps = stepsOf(b.mode); const at = steps.indexOf(b.st);
  const [title, sub] = headline(b);
  const extra = extraWaiting(b);
  const owe = b.st === 'done' && b.toPay > 0;
  const closed = b.st === 'cancelled' || b.st === 'expired';
  const day = allDay(b);
  const adv = advanceWaits(b) && b.st !== 'unpaid';
  const upi = upiLink({ upi: shop.upi, name: shop.name, amount: adv ? b.advDue : b.toPay, no: b.no });
  const mayRemove = (p) => p.by === 'customer' && !closed && b.st !== 'done';
  const place = b.mode === 'shop' ? shopPlace(shop.address, shop.city) : b.addr;
  const wa = (text) => waTo(shop.phone, text);
  const ids = b.lines.map((l) => l.id);

  return (
    <div className="min-h-screen bg-gray-100 sm:py-8 text-gray-900" style={vars}>
      <main className="mx-auto w-full max-w-[520px] bg-white min-h-screen sm:min-h-0 sm:rounded-3xl sm:shadow-xl overflow-hidden">
        <div className="px-5 pt-3 pb-6 text-white" style={{ background: closed ? '#374151' : 'var(--deep)' }}>
          <a href={`/${shop.slug}`} className="h-11 -ml-2 px-2 inline-flex items-center gap-1.5 text-[14.5px] font-bold text-white/90"><ArrowLeft size={18} />{shop.name}</a>
          <h1 className="mt-3 text-[28px] leading-[1.1] font-extrabold tracking-tight">{title}</h1>
          {sub ? <p className="mt-1.5 text-[16px] text-white/90">{sub}</p> : null}
          {at >= 0 || b.st === 'new' ? (
            <ol className="mt-6 grid" style={{ gridTemplateColumns: `repeat(${steps.length},minmax(0,1fr))` }}>
              {steps.map((k, i) => (
                <li key={k} className="text-center relative" aria-current={at === i ? 'step' : undefined}>
                  {i > 0 ? <span className={cx('absolute top-[12px] h-[3px] left-0 right-1/2', at >= i ? 'bg-white' : 'bg-white/25')} /> : null}
                  {i < steps.length - 1 ? <span className={cx('absolute top-[12px] h-[3px] right-0 left-1/2', at > i ? 'bg-white' : 'bg-white/25')} /> : null}
                  <span className={cx('relative mx-auto w-7 h-7 rounded-full grid place-items-center', at >= i ? 'bg-white text-gray-900' : 'border-2 border-white/35')} style={at >= i ? undefined : { background: 'var(--deep)' }}>{at >= i ? <Check size={15} strokeWidth={3.2} /> : null}</span>
                  <span className="block mt-1.5 text-[13px] font-semibold">{stepLabel(k, shop.rules.event)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>

        <div className="px-5 py-5 space-y-5">
          <Problem>{error}</Problem>

          {b.st === 'unpaid' ? (
            <div className="rounded-2xl bg-[var(--tint)] p-4">
              <p className="text-[14.5px] text-gray-700">Advance, to keep your {day ? 'date' : 'time'}</p>
              <p className="text-[34px] font-extrabold leading-none mt-1">{formatINR(b.advDue)}</p>
              <Btn size="lg" className="w-full mt-4" busy={busy === 'pay'} onClick={pay}>Pay {formatINR(b.advDue)}</Btn>
              <p className="mt-2.5 text-[14px] text-gray-700">Your {day ? 'date' : 'time'} is kept until {clockText(b.hold)}. The rest is paid after the {visit || day ? 'work' : 'service'}.</p>
            </div>
          ) : null}

          {adv ? (
            <div className="rounded-2xl bg-[var(--tint)] p-4">
              <p className="text-[14.5px] text-gray-700">Advance to pay now</p>
              <p className="text-[34px] font-extrabold leading-none mt-1">{formatINR(b.advDue)}</p>
              {b.advSaid ? <p className="mt-3 text-[15px]">You said you paid it. The shop will check it.</p> : shop.online ? <Btn size="lg" className="w-full mt-4" busy={busy === 'pay'} onClick={pay}>Pay {formatINR(b.advDue)}</Btn> : (
                <div className="mt-4">
                  {upi ? <><Btn size="lg" className="w-full" href={upi}>Pay by UPI</Btn><p className="mt-2 text-[14px] text-gray-700">On a computer, pay to <b className="select-all break-all">{shop.upi}</b></p></> : <p className="text-[15px]">The shop will tell you how to pay it.</p>}
                  <button type="button" disabled={!!busy} onClick={() => act('saidadv', () => svcChange(token, 'saidadv'))} className="mt-1 w-full min-h-[46px] text-[15px] font-bold text-[var(--tx)]">I paid the advance</button>
                </div>
              )}
            </div>
          ) : null}

          {extra ? (
            <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4">
              <p className="text-[16.5px] font-extrabold">Extra work needs your yes</p>
              <p className="mt-1 text-[15.5px]">{extra.name}: <b>{formatINR(extra.price)}</b></p>
              <div className="mt-3 flex gap-2.5">
                <button type="button" disabled={!!busy} onClick={() => act('extra', () => svcChange(token, 'extra', { k: extra.k, yes: true }))} className="flex-1 min-h-[48px] rounded-xl bg-gray-900 text-white font-extrabold text-[15px] disabled:opacity-60">Yes, do it</button>
                <button type="button" disabled={!!busy} onClick={() => act('extra', () => svcChange(token, 'extra', { k: extra.k, yes: false }))} className="min-h-[48px] px-6 rounded-xl bg-white border border-gray-300 font-bold text-[15px] disabled:opacity-60">No</button>
              </div>
            </div>
          ) : null}

          {owe ? (
            <div className="rounded-2xl bg-[var(--tint)] p-4">
              <p className="text-[14.5px] text-gray-700">To pay</p>
              <p className="text-[34px] font-extrabold leading-none mt-1">{formatINR(b.toPay)}</p>
              {b.said ? <p className="mt-3 text-[15px]">You said you paid {b.saidHow === 'upi' ? 'by UPI' : 'in cash'}. The shop will check it and close the bill.</p> : (
                <>
                  {shop.online ? <Btn size="lg" className="w-full mt-4" busy={busy === 'pay'} onClick={pay}>Pay now</Btn>
                    : upi ? (
                      <div className="mt-4">
                        <Btn size="lg" className="w-full" href={upi}>Pay by UPI</Btn>
                        <p className="mt-2 text-[14px] text-gray-700">On a computer, pay to <b className="select-all break-all">{shop.upi}</b></p>
                        <button type="button" disabled={!!busy} onClick={() => act('said', () => svcChange(token, 'said', { how: 'upi' }))} className="mt-1 w-full min-h-[46px] text-[15px] font-bold text-[var(--tx)]">I paid by UPI</button>
                      </div>
                    ) : null}
                  <button type="button" disabled={!!busy} onClick={() => act('said', () => svcChange(token, 'said', { how: 'cash' }))} className="mt-1 w-full min-h-[46px] text-[15px] font-bold text-[var(--tx)]">I paid in cash</button>
                </>
              )}
            </div>
          ) : null}

          {b.canReview || b.stars ? (
            <div className="rounded-2xl border border-gray-200 p-4 text-center">
              {b.stars ? <><Stars n={b.stars} size={26} /><p className="mt-1.5 text-[16px] font-extrabold">Thank you for the review</p></> : (
                <>
                  <p className="text-[17px] font-extrabold">How was the work?</p>
                  <div className="mt-1"><Stars n={stars} size={32} onPick={setStars} /></div>
                  {stars ? (
                    <div className="mt-2 text-left">
                      <Field id="bk-words" label="A few words (optional)" area maxLength={1000} value={words} onChange={(e) => setWords(e.target.value)} />
                      <Btn className="w-full mt-3" busy={busy === 'review'} onClick={() => act('review', () => svcChange(token, 'review', { stars, words }))}>Send review</Btn>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {!closed && b.st !== 'done' ? (
            <div className="rounded-2xl bg-[var(--tint)] p-4 space-y-2.5 text-[15.5px]">
              <p className="flex gap-3 font-bold"><CalendarDays size={20} className="shrink-0 text-[var(--tx)]" />{dayLong(d)}{day ? '' : `, ${timeText(m)} to ${untilText(b.start, b.mins)}`}</p>
              {place ? <p className="flex gap-3"><MapPin size={20} className="shrink-0 text-[var(--tx)]" /><span className="flex-1">{place}</span></p> : null}
              {b.mode === 'shop' && shop.address ? <a className="inline-block text-[15px] font-bold text-[var(--tx)] underline underline-offset-2 ml-8" href={mapLink(`${shop.name}, ${place}`)} target="_blank" rel="noopener noreferrer">See the way</a> : null}
            </div>
          ) : null}

          {b.worker && !closed && b.st !== 'unpaid' ? (
            <div className="flex items-center gap-3.5">
              <Face name={b.worker.name} size={52} />
              <div className="flex-1"><p className="text-[16.5px] font-bold">{b.worker.name}</p><p className="text-[14px] text-gray-600">{b.worker.job || shop.name}</p></div>
              {shop.phone ? <a href={`tel:+${String(shop.phone).replace(/\D/g, '')}`} aria-label={`Call ${shop.name}`} className="w-12 h-12 rounded-full bg-[var(--tint)] text-[var(--tx)] grid place-items-center"><Phone size={20} /></a> : null}
            </div>
          ) : null}

          <div className="space-y-2.5 text-[15.5px]">
            {b.title ? <p className="text-[16.5px] font-extrabold">{b.title}</p> : null}
            {b.lines.map((l, i) => <div key={`l${i}`} className="flex gap-3"><span className="flex-1">{l.name}</span><b>{formatINR(l.price)}</b></div>)}
            {b.extras.filter((x) => x.ok).map((x) => <div key={x.k} className="flex gap-3"><span className="flex-1">{x.name}<span className="block text-[13.5px] text-gray-600">Extra, you said yes</span></span><b>{formatINR(x.price)}</b></div>)}
            {b.disc > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Discount</span><b>−{formatINR(b.disc)}</b></div> : null}
            <div className="flex border-t border-gray-200 pt-2.5"><span className="flex-1 font-extrabold">Total</span><b>{formatINR(b.total)}</b></div>
            {b.advPaid > 0 ? <div className="flex text-emerald-800"><span className="flex-1">Advance paid</span><b>{formatINR(b.advPaid)}</b></div> : null}
            {b.paidAt && b.total > b.advPaid ? <div className="flex text-emerald-800"><span className="flex-1">Paid {{ cash: 'in cash', upi: 'by UPI', card: 'by card', online: 'online' }[b.how]}</span><b>{formatINR(b.total - b.advPaid)}</b></div> : null}
            {!closed && b.st !== 'done' && b.toPay > 0 ? <div className="flex text-gray-700"><span className="flex-1">Pay after the {visit || day ? 'work' : 'service'}</span><b>{formatINR(b.st === 'unpaid' || adv ? b.total - b.advDue : b.toPay)}</b></div> : null}
            {b.st === 'cancelled' && b.advPaid > 0 ? <p className="text-[14.5px] text-gray-700">{b.advBack ? `Your advance of ${formatINR(b.advPaid)} was given back.` : `The shop will talk to you about your advance of ${formatINR(b.advPaid)}.`}</p> : null}
            <p className="text-[13.5px] text-gray-600">Booking no. {b.no}{b.quote ? <>. <a className="font-bold underline underline-offset-2" href={`/quote/${b.quote}`}>See the price you said yes to</a></> : null}</p>
          </div>

          {b.photos?.length || b.canPhoto ? (
            <div>
              <p className="text-[15.5px] font-extrabold mb-2.5">Photos</p>
              <PhotoStrip photos={b.photos} names vars={vars} canRemove={mayRemove} onRemove={(p) => act('photo', async () => { await removePhoto({ by: 'booking', key: token }, p.u); return svcBooking(token); })} />
              {b.canPhoto ? <PhotoAdd who={{ by: 'booking', key: token }} kind="problem" onDone={load} onError={setError} className={cx('w-full min-h-[48px] rounded-2xl border-2 border-dashed border-gray-300 text-[15px] font-bold text-gray-700 inline-flex items-center justify-center gap-2', b.photos?.length && 'mt-3')}><Camera size={18} />Add a photo</PhotoAdd> : null}
            </div>
          ) : null}

          {b.canChange ? (
            <div>
              <div className="flex gap-2.5">
                {b.canMove ? <Btn kind="line" className="flex-1" onClick={() => { setTime(null); setError(''); setSheet('move'); }}>Change time</Btn> : null}
                <Btn kind="red" className="flex-1" onClick={() => { setError(''); setSheet('cancel'); }}>Cancel booking</Btn>
              </div>
              {b.canMove ? null : <p className="mt-2 text-[14px] text-gray-700">For another date, please ask the shop.</p>}
            </div>
          ) : ['new', 'confirmed'].includes(b.st) ? <p className="text-[14.5px] text-gray-700">To change or cancel now, please call the shop.</p> : null}
          {closed || (b.st === 'done' && !b.toPay) ? <Btn kind="soft" className="w-full" href={day && b.st === 'expired' && b.quote ? `/quote/${b.quote}` : `/${shop.slug}${b.lines[0]?.id ? `?again=${encodeURIComponent(b.lines[0].id)}` : ''}`}>{!day ? 'Book again' : b.st === 'expired' && b.quote ? 'Open your price' : 'Ask for a price again'}</Btn> : null}
          {shop.phone && !closed ? (
            <div className="flex gap-2.5">
              <Btn kind="line" size="sm" icon={MessageCircle} className="flex-1" href={wa(`Hello ${shop.name}, about my booking no. ${b.no} (${workText(b)}, ${bookWhen(b)}): `)}>Ask the shop</Btn>
            </div>
          ) : null}
        </div>
      </main>

      {sheet === 'move' ? (
        <Step title="Choose a new time" vars={vars} onBack={() => setSheet('')}
          foot={<Btn size="lg" className="w-full" busy={busy === 'move'} disabled={!time} onClick={async () => { if (await act('move', () => svcChange(token, 'move', time))) setSheet(''); }}>{time ? `Change to ${dayLong(time.d).split(',')[0]}, ${timeText(time.m)}` : 'Pick a time'}</Btn>}>
          <p className="text-[15px] text-gray-700 mb-4">{workText(b)}. Now: <b className="text-gray-900">{whenText(b.start)}</b></p>
          {error ? <div className="mb-4"><Problem>{error}</Problem></div> : null}
          <TimePicker slug={shop.slug} ids={ids} worker={b.asked ? b.worker?.id : null} token={token} value={time} onChange={setTime} ahead={shop.rules.ahead} again={again} />
        </Step>
      ) : null}
      {sheet === 'cancel' ? (
        <Sheet title="Cancel this booking?" vars={vars} onClose={() => setSheet('')}
          foot={<><Btn kind="line" className="flex-1" onClick={() => setSheet('')}>Keep it</Btn><Btn kind="red" className="flex-1" busy={busy === 'cancel'} onClick={async () => { await act('cancel', () => svcChange(token, 'cancel', { why })); setSheet(''); }}>Yes, cancel</Btn></>}>
          <p className="text-[15.5px]">{workText(b)}, {bookWhen(b)}</p>
          {b.advPaid > 0 ? <p className="mt-2 text-[15px] text-gray-700">You paid {formatINR(b.advPaid)} in advance. The shop decides about giving it back.</p> : null}
          <Field className="mt-4" id="bk-why" label="Why? (optional)" area maxLength={120} value={why} onChange={(e) => setWhy(e.target.value)} />
        </Sheet>
      ) : null}
    </div>
  );
}
