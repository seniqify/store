// A guest's stay at a hotel: pocketlink.store/stay/<token>. The link is the key
// (stay_booking / stay_change). Before coming: the booking and what is to pay;
// once the desk has checked them in: the room page (food, towels, the bill);
// after leaving: the bill to keep, and the stars. Food is ordered on the menu
// page of the room itself (pages/TablePage.jsx) and lands on this bill.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, ChevronLeft, MapPin, MessageCircle, Phone, Printer, Star } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { loadBusiness } from '../utils/BusinessLoader';
import { checkBookingPaid, payBooking } from '../utils/bookingService';
import { stayBooking, stayChange } from '../utils/stayService';
import { waTo } from '../utils/booking';
import { ASKS, ETAS, clock, dayNear, dayText, firstName, hotelAddress, hotelMap, many, nightsBetween, outText, people, roomsText, stayRules, stayUpi, stayVars, typeOf } from '../utils/stay';
import { BillLines, GuestSheet, Picks, RoomKey } from '../components/stay/GuestParts';
import { TOKEN, keepStay, useStayFonts } from '../components/stay/guestKit';
import '../components/stay/guest.css';

const LEAVE = ['Now', 'In an hour', 'Tomorrow morning'];

export default function StayPage() {
  const { token = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [b, setB] = useState(TOKEN.test(token) ? undefined : null);
  const [config, setConfig] = useState(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [fresh, setFresh] = useState(params.get('new') === '1');   // the "it is yours" screen
  const [sheet, setSheet] = useState('');             // 'cancel' | 'leave'
  const [other, setOther] = useState('');
  const [why, setWhy] = useState('');
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState('');
  const asked = useRef(false);
  useStayFonts();

  const load = useCallback(() => stayBooking(token).then((x) => { setB(x || null); setOffline(false); return x; }, () => { setOffline(true); return null; }), [token]);
  useEffect(() => { if (TOKEN.test(token)) load(); }, [token, load]);
  const slug = b?.shop?.slug;
  useEffect(() => {
    if (!slug) return undefined;
    let alive = true;
    const got = (c) => { if (alive && c) setConfig(c); };
    loadBusiness(slug, { onFresh: got }).then(got, () => {});
    keepStay(slug, { token });
    return () => { alive = false; };
  }, [slug, token]);

  // The page stays open on the guest's phone: look again while it is on.
  const over = b && (b.st === 'cancelled' || (b.st === 'out' && !(b.bill.due > 0)));
  useEffect(() => {
    if (!b || over) return undefined;
    const look = () => { if (!document.hidden) load(); };
    const id = setInterval(look, b.st === 'booked' ? 30000 : 15000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [b?.st, over, load]); // eslint-disable-line react-hooks/exhaustive-deps -- only the status sets the pace
  useEffect(() => { if (b?.shop?.name) document.title = `${b.st === 'in' ? roomsText(b.rooms) : 'Your booking'}, ${b.shop.name}`; return () => { document.title = 'PocketLink'; }; }, [b?.shop?.name, b?.st]); // eslint-disable-line react-hooks/exhaustive-deps -- the rooms come with the status

  const act = useCallback(async (key, fn) => {
    setBusy(key); setError('');
    try { const x = await fn(); if (x?.no) setB(x); return x || true; } catch (e) { setError(e.message); load(); return null; } finally { setBusy(''); }
  }, [load]);
  const say = (action, p) => act(action, () => stayChange(token, action, p));

  const vars = useMemo(() => stayVars(config), [config]);
  const color = vars['--act'];
  const pay = useCallback(async () => {
    const was = b.st;
    const x = await act('pay', async () => {
      const paid = await payBooking({ token, stay: true, name: b.name, phone: b.phone, shopName: b.shop.name, color });
      let y = await stayBooking(token);
      // The money is taken a moment before our records say so.
      if (paid && y?.rzWait) { await checkBookingPaid(token, true); y = await stayBooking(token); }
      return y;
    });
    if (was === 'unpaid' && x?.st === 'booked') setFresh(true);
  }, [act, token, b, color]);

  // Came straight from booking: open the payment. Came back after closing the
  // page while paying: ask whether that payment went through.
  useEffect(() => {
    if (!b || asked.current) return;
    asked.current = true;
    if (params.get('pay') || params.get('new')) setParams({}, { replace: true });
    if (params.get('pay') && b.st === 'unpaid' && b.shop.online) setTimeout(pay, 0);
    else if (b.rzWait && (['unpaid', 'cancelled'].includes(b.st) || b.bill.due > 0)) checkBookingPaid(token, true).then((paid) => { if (paid) load(); });
  }, [b, params, setParams, pay, load, token]);

  if (b === undefined) return <div className="min-h-screen grid place-items-center bg-white">{offline ? <p className="p-6 text-center text-[16px] text-gray-800">No internet. <button type="button" className="font-bold underline" onClick={load}>Try again</button></p> : <div role="status" aria-label="Loading" className="w-8 h-8 rounded-full border-4 border-gray-200 border-t-gray-700 animate-spin" />}</div>;
  if (b === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-white p-6 text-center">
        <div><p className="text-[20px] font-extrabold text-gray-900">Booking not found</p><p className="mt-1 text-[16px] text-gray-700">Please check the link, or ask the hotel to send it again.</p></div>
      </div>
    );
  }

  const { shop, bill } = b;
  const rules = stayRules(config || {});
  const known = !config || rules.pickKey || b.st === 'in' || b.st === 'out';   // may the guest know the number yet?
  const what = known ? roomsText(b.rooms) : [...new Set(b.rooms.map((r) => typeOf(rules, r)?.name || 'Room'))].join(', ');
  const is = b.rooms.length === 1 ? 'is' : 'are';
  const n = nightsBetween(b.from, b.to);
  const wa = waTo(shop.phone, `Hello! This is ${b.name}, booking ${b.no}${b.st === 'in' ? `, ${roomsText(b.rooms).toLowerCase()}` : ''}.`);
  const tel = `tel:+${String(shop.phone || '').replace(/\D/g, '')}`;
  const map = config ? hotelMap(config) : ''; const place = config ? hotelAddress(config) : '';
  const firstDue = b.st === 'booked' && !(bill.paid > 0) && b.advDue > 0;       // a hotel without online payment
  const due = firstDue ? Math.min(b.advDue, bill.due) : bill.due;
  const upi = stayUpi({ upi: shop.upi, name: shop.name, amount: due, no: b.no });
  const again = `/${shop.slug}`;

  if (fresh && b.st === 'booked') {
    return (
      <div className="hs hs-done hs-dots" style={vars}>
        {known ? <div className="keys">{b.rooms.slice(0, 3).map((r) => <RoomKey key={r} room={r} />)}</div> : null}
        <h1>{what} {known ? `${is} yours` : 'is booked'}, {firstName(b.name)}</h1>
        <p>{firstDue && upi ? `Pay the first ${formatINR(due)} by UPI on the next page.` : 'Your room is kept. Keep this page: it becomes your room page when you come.'}</p>
        <dl>
          <div><dt>Come</dt><dd>{dayNear(b.from, b.today)}{rules.out24 ? '' : `, after ${rules.inAt}`}</dd></div>
          <div><dt>Leave</dt><dd>{dayText(b.to)}, {outText(rules)}</dd></div>
          <div><dt>Paid</dt><dd>{formatINR(bill.paid)}</dd></div>
          <div><dt>Pay at the hotel</dt><dd>{formatINR(bill.due)}</dd></div>
        </dl>
        <div className="row"><button type="button" className="hs-btn white" onClick={() => { setFresh(false); window.scrollTo(0, 0); }}>Open my booking<ArrowRight size={19} /></button></div>
      </div>
    );
  }

  const head = {
    unpaid: [`Pay to keep ${what.toLowerCase()}`, `We keep it for you until ${clock(b.hold)}`],
    booked: [`${what} ${is} kept for you`, `${dayNear(b.from, b.today)} to ${dayText(b.to)}, ${many(n, 'night')}, ${people(b.guests)}`],
    in: [what, b.to <= b.today ? `You leave today, ${outText(rules)}` : `You stay till ${dayText(b.to)}, ${outText(rules)}`],
    out: [`Thank you, ${firstName(b.name)}`, `${what}, ${dayText(b.from)} to ${dayText(b.to)}`],
    cancelled: [b.by === 'time' ? 'This room was not kept' : 'Booking cancelled', b.by === 'time' ? 'It was not paid in time. Please choose your room again.' : `${what}, ${dayText(b.from)} to ${dayText(b.to)}`],
  }[b.st];

  const payCard = due > 0 && ['unpaid', 'booked', 'in', 'out'].includes(b.st) && (shop.online || upi) ? (
    <section className="hs-pay hs-noprint">
      <p>{b.st === 'unpaid' || firstDue ? 'First part, to keep your room' : b.st === 'booked' ? (bill.paid > 0 ? 'Pay the rest now, if you like' : 'Pay now, if you like') : 'To pay'}</p><b>{formatINR(b.st === 'unpaid' ? b.advDue : due)}</b>
      {b.saidAt ? <p>You said you paid {formatINR(b.saidAmt)}. The hotel will check it.</p>
        : shop.online ? <button type="button" className="hs-btn" disabled={busy === 'pay'} onClick={pay}>{busy === 'pay' ? 'Opening…' : `Pay ${formatINR(b.st === 'unpaid' ? b.advDue : due)}`}</button>
          : <><a className="hs-btn" href={upi}>Pay by UPI</a><p>On a computer, pay to <strong className="select-all break-all">{shop.upi}</strong></p><button type="button" className="hs-link" disabled={!!busy} onClick={() => say('said', { amt: due })}>I have paid</button></>}
      {b.st === 'unpaid' || firstDue ? <small>The rest, {formatINR(bill.due - (b.st === 'unpaid' ? b.advDue : due))}, is paid at the hotel.</small> : null}
    </section>
  ) : null;

  const contact = <><a className="hs-btn line" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={19} />Message the hotel</a></>;
  const openFood = () => { try { localStorage.setItem('pl_dine_guest', JSON.stringify({ name: b.name, phone: b.phone })); } catch { /* private mode */ } };
  const waiting = (b.asks || []).filter((a) => !a.done); const isAsked = (t) => waiting.find((a) => a.t === t);
  const toggleAsk = (t) => { const a = isAsked(t); return say(a ? 'unask' : 'ask', a ? { k: a.k } : { t }); };

  return (
    <div className="hs hs-my" style={vars}>
      <header className="hs-wrap hs-dots">
        <nav><a href={again}><ChevronLeft size={22} />{shop.name}</a><a className="hs-round" href={tel} aria-label="Call the hotel"><Phone size={20} /></a></nav>
        <div className="top">{known && b.st !== 'cancelled' ? <RoomKey room={b.rooms[0]} /> : null}<div><h1>{head[0]}</h1><p>{head[1]}</p></div></div>
      </header>
      <div className="hs-wrap cols">
        <div>
          {error ? <p className="hs-problem" role="alert">{error}</p> : null}
          {b.st === 'unpaid' ? payCard : null}
          {b.st === 'in' && b.menu.length ? (
            <section className="hs-noprint" style={{ marginBottom: 40 }}>
              {b.menu.map((m) => <a key={m.code} className="hs-order" onClick={openFood} href={`/${shop.slug}/t/${encodeURIComponent(m.label)}-${m.code}?stay=${token}`}><span>{b.menu.length > 1 ? `Order food to room ${m.room}` : 'Order food to your room'}<small>It goes on your room bill</small></span><ArrowRight size={26} /></a>)}
            </section>
          ) : null}
          {b.st === 'cancelled' ? (
            <section>
              {bill.paid > 0 ? <><h2>Your money</h2><BillLines bill={bill} />{bill.back > 0 ? <p className="hs-note" style={{ marginTop: 14 }}>The hotel gives you back {formatINR(bill.back)}. Ask them on WhatsApp if it takes long.</p> : null}</> : b.why && b.by !== 'time' ? <p className="hs-note">Reason: {b.why}</p> : null}
              <div className="row"><a className="hs-btn" href={again}>See rooms again</a>{contact}</div>
            </section>
          ) : (
            <section>
              <h2>{b.st === 'out' ? (bill.due > 0 ? 'Your bill' : 'Your bill, paid') : b.st === 'in' ? 'My bill' : 'Your booking'}</h2>
              <BillLines bill={bill} tax={b.gstRate > 0} hideRooms={known ? '' : 'Room'} />
              {bill.gst > 0 ? <p className="hs-soft" style={{ marginTop: 6 }}>GST in this bill: {formatINR(bill.gst)}</p> : null}
              <div className="hs-print"><p>{shop.name}{place ? `, ${place}` : ''}</p>{config?.gst ? <p>GST number {config.gst}</p> : null}<p>Booking {b.no}, {b.name}, {b.phone}. {dayText(b.from)} to {dayText(b.to)}, {people(b.guests)}.</p></div>
              {b.st === 'out' ? <div className="row hs-noprint"><button type="button" className="hs-btn line" onClick={() => window.print()}><Printer size={19} />Print or save the bill</button></div> : null}
            </section>
          )}
          {b.st === 'booked' || b.st === 'in' || b.st === 'out' ? <div style={{ marginTop: 24 }}>{b.st === 'in' && b.to > b.today && !b.leaveAt ? null : payCard}</div> : null}
          {b.st === 'in' ? <section className="hs-noprint" style={{ marginTop: 24 }}>{b.leaveAt ? <p className="hs-note">The desk is making your final bill. Please bring the key.</p> : <button type="button" className="hs-btn line" onClick={() => setSheet('leave')}>I am leaving, make my bill</button>}</section> : null}
        </div>

        <div className="hs-noprint">
          {b.st === 'booked' ? (
            <>
              <section><h2>When you come</h2>
                <p className="hs-note">{rules.out24 ? 'Come at any time' : `Come after ${rules.inAt}`} with an ID for every adult. When the desk checks you in, this page becomes your room page: food, towels and your bill.</p>
                {place ? <p style={{ marginTop: 14 }}>{place}</p> : null}
                <div className="row">{map ? <a className="hs-btn" href={map} target="_blank" rel="noopener noreferrer"><MapPin size={19} />Show me the way</a> : null}{contact}</div>
              </section>
              <section><h2>When will you reach?</h2><Picks list={ETAS} on={(t) => b.eta === t} disabled={busy === 'eta'} onPick={(t) => say('eta', { eta: t })} /></section>
            </>
          ) : null}
          {b.st === 'in' ? (
            <>
              <section><h2>Need something?</h2>
                <Picks list={[...ASKS, ...waiting.map((a) => a.t).filter((t) => !ASKS.includes(t))]} on={isAsked} disabled={busy === 'ask' || busy === 'unask'} onPick={toggleAsk} />
                <form style={{ display: 'flex', gap: 8, marginTop: 10 }} onSubmit={async (e) => { e.preventDefault(); if (other.trim().length > 1 && await say('ask', { t: other.trim() })) setOther(''); }}>
                  <label className="hs-field" style={{ flex: 1, margin: 0 }}><input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Something else" aria-label="Something else" maxLength={80} /></label>
                  <button type="submit" className="hs-btn" disabled={other.trim().length < 2 || busy === 'ask'}>Ask</button>
                </form>
                {waiting.length ? <p className="hs-soft" style={{ marginTop: 10 }}>The desk has it. Tap once more to take it back.</p> : null}
              </section>
              {b.wifi?.name ? <section><h2>Wi-Fi</h2><p>{b.wifi.name}{b.wifi.pass ? <>, password <b className="select-all">{b.wifi.pass}</b></> : null}</p></section> : null}
              <section>{contact}</section>
            </>
          ) : null}
          {b.st === 'out' ? (
            <section>
              <h2>{b.stars ? 'Thank you for your stars' : 'How was it?'}</h2>
              {b.stars ? <div className="hs-stars" role="img" aria-label={many(b.stars, 'star')}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={34} fill={i <= b.stars ? '#d8920c' : 'none'} color={i <= b.stars ? '#d8920c' : '#a9b6b9'} />)}</div> : b.canReview ? (
                <form onSubmit={(e) => { e.preventDefault(); if (stars) say('review', { stars, words: words.trim() }); }}>
                  <div className="hs-stars">{[1, 2, 3, 4, 5].map((i) => <button key={i} type="button" className={i <= stars ? 'on' : ''} aria-label={many(i, 'star')} aria-pressed={i === stars} onClick={() => setStars(i)}><Star size={38} fill="currentColor" /></button>)}</div>
                  {stars ? <><label className="hs-field"><span>A few words for other guests <em>(if you like)</em></span><textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={1000} /></label><button type="submit" className="hs-btn" style={{ marginTop: 14 }} disabled={busy === 'review'}>Send my review</button></> : null}
                </form>
              ) : <p className="hs-soft">We hope you slept well.</p>}
              <div className="row"><a className={b.canReview && stars ? 'hs-btn line' : 'hs-btn'} href={again}>Book again</a></div>
            </section>
          ) : null}
          {b.canCancel ? <section style={{ marginTop: 28 }}><button type="button" className="hs-link hs-soft" onClick={() => setSheet('cancel')}>Cancel this booking</button></section> : null}
        </div>
      </div>

      {sheet === 'cancel' ? (
        <GuestSheet label="Cancel the booking" vars={vars} onClose={() => setSheet('')} foot={<><button type="button" className="hs-btn line" onClick={() => setSheet('')}>Keep it</button><button type="button" className="hs-btn" disabled={busy === 'cancel'} onClick={async () => { await say('cancel', { why }); setSheet(''); window.scrollTo(0, 0); }}>Yes, cancel</button></>}>
          <h2>Cancel your booking?</h2>
          <p>{bill.paid <= 0 ? 'You have paid nothing, so there is nothing to give back.' : b.keep > 0 ? `It is late, so the hotel keeps ${formatINR(b.keep)}. You get back ${formatINR(bill.paid - b.keep)}.` : `You get back ${formatINR(bill.paid)}, all you have paid.`}</p>
          <Picks list={['My plan changed', 'Found another place', 'Wrong days', 'Other']} on={(t) => why === t} onPick={(t) => setWhy(why === t ? '' : t)} />
        </GuestSheet>
      ) : null}
      {sheet === 'leave' ? (
        <GuestSheet label="Leaving" vars={vars} onClose={() => setSheet('')} foot={<button type="button" className="hs-btn line" onClick={() => setSheet('')}>Not yet</button>}>
          <h2>When do you leave?</h2><p>The desk makes your bill ready, so you do not wait.</p>
          <Picks list={LEAVE} on={() => false} disabled={busy === 'leave'} onPick={async (t) => { if (await say('leave', { t: t.toLowerCase() })) setSheet(''); }} />
        </GuestSheet>
      ) : null}
    </div>
  );
}
