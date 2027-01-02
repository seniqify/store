// The page of a hotel or lodge (a restaurant shop with rooms, config.stay.on):
// choose the days, take a key from the board, book. Which rooms are free, the
// price and the booking itself come from the database (stay_*); nothing here
// decides them. Mockup LTQbwPedvBToxJcNypfhBW, approved 26 December 2026. The
// food menu of the same shop stays at ?menu (TemplateRenderer).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, MapPin, MessageCircle, Phone, Plus, Star } from 'lucide-react';
import { useBusinessConfig } from '../contexts/BusinessContext';
import { fetchReviews, reviewStats } from '../utils/reviewService';
import { formatINR } from '../utils/currency';
import { hostMode } from '../utils/hostMode';
import { managePath, pocketlinkPath, isAbsoluteUrl, shopPath } from '../utils/storeUrls';
import { restaurantModes } from '../utils/dine';
import { PAGE, waTo } from '../utils/booking';
import { isValidUpiVpa } from '../utils/upiLink';
import { stayBook, stayBooking, stayShop } from '../utils/stayService';
import { ETAS, addDays, allRooms, dayNear, dayText, draftBill, eachNight, firstPart, freeRooms, hotelAddress, hotelMap, isDate, kmText, many, nextOpen, nightPrice, nightsBetween, outText, people, roomFor, roomsText, stayFaq, stayPage, stayRules, stayToday, stayVars, tmText, typeTotal } from '../utils/stay';
import { roomPageWords, serviceRules } from '../utils/resort';
import { BillLines, Counter, DatePick, GuestSheet, Option, Photos, Picks, RoomKey } from '../components/stay/GuestParts';
import { keepStay, rememberStay, useStayFonts } from '../components/stay/guestKit';
import { useShopApps } from '../apps/context.js';
import PageSlot from '../looks/PageSlot.jsx';
import { tellOthers } from '../utils/metaPixel';
import '../components/stay/guest.css';

const SmallLink = ({ to, children }) => (isAbsoluteUrl(to) ? <a href={to}>{children}</a> : <Link to={to}>{children}</Link>);
const STEPS = ['add', 'who', 'pay'];

// `dress`: a theme from the App store ({ look, parts }), its first screen and its shapes.
export default function HotelTemplate({ onCartCountChange, dress = null }) {
  const config = useBusinessConfig();
  const { slug, businessName, tagline, logo, coverImage, whatsappNumber, city, gst } = config;
  const rules = useMemo(() => stayRules(config), [config]);
  const extra = useMemo(() => stayPage(config), [config]);
  const has = useMemo(() => serviceRules(config), [config]);   // housekeeping, spa, activities
  const vars = useMemo(() => (dress ? dress.parts.stayLookVars(dress.look) : stayVars(config)), [config, dress]);
  const apps = useShopApps();   // null for a hotel with nothing from the App store
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  useStayFonts(!dress);

  const [shop, setShop] = useState(undefined);         // undefined: asking; null: no answer
  const [reviews, setReviews] = useState([]);
  const [allSaid, setAllSaid] = useState(false);
  const [mine, setMine] = useState(null);              // a booking made on this phone
  const [when, setWhen] = useState(() => {
    const t = stayToday(); const f = params.get('from'); const z = params.get('to');
    return isDate(f) && f >= t && isDate(z) && z > f && nightsBetween(f, z) <= 30 ? { from: f, to: z } : { from: t, to: addDays(t, 1) };
  });
  const [half, setHalf] = useState(null);              // the days while they are being chosen
  const [guests, setGuests] = useState(() => Math.min(30, Math.max(1, parseInt(params.get('guests'), 10) || 2)));
  const [keys, setKeys] = useState([]);                // the rooms this guest took
  const [want, setWant] = useState({});                // or how many of a type, when the hotel gives the numbers
  const [form, setForm] = useState(() => { const m = rememberStay(slug); return { bf: false, pick: false, eta: '', name: m.name || '', phone: m.phone || '', city: m.city || '', note: '', pay: 'part' }; });
  const [wrong, setWrong] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const list = useRef(null);

  const today = shop?.today || stayToday();
  const taken = useMemo(() => shop?.taken || [], [shop]);
  const { from, to } = when; const n = nightsBetween(from, to);
  const rooms = useMemo(() => allRooms(rules), [rules]);
  const open = useMemo(() => new Set(freeRooms(taken, rooms, from, to)), [taken, rooms, from, to]);

  // The step is in the address, so the phone's Back button goes one step back.
  const step = params.get('book');
  const put = (v) => setParams((p) => { const q = new URLSearchParams(p); if (v) q.set('book', v); else q.delete('book'); return q; }, { preventScrollReset: true });
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : put(null));

  const load = useCallback(() => stayShop(slug).then((s) => { setShop(s); return s; }, () => { setShop((x) => x || null); return null; }), [slug]);
  useEffect(() => { onCartCountChange?.(0); }, [onCartCountChange]);
  useEffect(() => { document.title = `${businessName}: rooms and prices`; return () => { document.title = 'PocketLink'; }; }, [businessName]);
  useEffect(() => {
    if (!slug) return undefined;
    let alive = true;
    load();
    fetchReviews(slug).then((r) => { if (alive) setReviews(r); });
    const { token } = rememberStay(slug);
    if (token) stayBooking(token).then((b) => { if (alive && b && (['booked', 'in', 'unpaid'].includes(b.st) || b.bill.due > 0)) setMine({ token, st: b.st }); }).catch(() => {});
    return () => { alive = false; };
  }, [slug, load]);
  // Somebody else may take a room while this page is open.
  useEffect(() => {
    const look = () => { if (!document.hidden) load(); };
    const id = setInterval(look, 60000); document.addEventListener('visibilitychange', look);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [load]);
  useEffect(() => { if (!toast) return undefined; const id = setTimeout(() => setToast(''), 3600); return () => clearTimeout(id); }, [toast]);

  // The chosen rooms, only while they are still free. When the hotel gives the
  // numbers, the first free ones stand in for the price.
  const chosen = useMemo(() => (rules.pickKey ? keys.filter((r) => open.has(r)) : rules.types.flatMap((t) => t.rooms.filter((r) => open.has(r)).slice(0, want[t.id] || 0))), [rules, keys, want, open]);
  const lost = rules.pickKey && shop ? keys.find((r) => !open.has(r)) : null;
  const news = lost ? `Room ${lost} was just taken. Please take another key.` : toast;

  const bill = draftBill(rules, { rooms: chosen, from, to, guests, bf: form.bf, pick: form.pick });
  const part = firstPart(rules, bill.total); const cap = roomFor(rules, chosen);
  const online = !!shop?.online; const upi = !online && isValidUpiVpa(config.upi) && part > 0;
  const ways = online ? [...(part > 0 && part < bill.total ? ['part'] : []), 'all', ...(rules.atHotel ? ['desk'] : [])] : ['desk'];
  const pay = ways.includes(form.pay) ? form.pay : ways[0];
  const sheet = step === 'dates' ? 'dates' : STEPS.includes(step) && chosen.length && cap >= guests ? step : null;

  const toRooms = () => list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const take = (r) => { if (chosen.includes(r)) setKeys(chosen.filter((x) => x !== r)); else if (chosen.length >= 6) setToast('For more than 6 rooms please call us.'); else setKeys([...chosen, r]); };
  const openDates = () => { setHalf(when); put('dates'); };
  const doneDates = () => { setWhen(half.to ? half : { from: half.from, to: addDays(half.from, 1) }); setKeys([]); setWant({}); back(); setTimeout(toRooms, 60); };
  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setWrong((w) => ({ ...w, [k]: '' })); };

  function next() {
    setError('');
    if (step === 'add') return put('who');
    if (step === 'who') {
      const w = { name: form.name.trim().length < 2 ? 'Please write your name.' : '', phone: /^[6-9]\d{9}$/.test(form.phone) ? '' : form.phone ? 'The number needs 10 digits.' : 'Please write your WhatsApp number.' };
      setWrong(w);
      if (w.name || w.phone) { document.getElementById(w.name ? 'hs-name' : 'hs-phone')?.focus(); return undefined; }
      return put('pay');
    }
    return book();
  }

  async function book() {
    setBusy(true);
    try {
      const b = await stayBook(slug, { from, to, guests, ...(rules.pickKey ? { rooms: chosen } : { types: Object.entries(want).filter(([, x]) => x > 0).map(([id, x]) => ({ id, n: x })) }),
        bf: form.bf, pick: form.pick, eta: form.eta, name: form.name.trim(), phone: form.phone, city: form.city.trim(), note: form.note.trim(), pay, total: bill.total });
      keepStay(slug, { name: form.name.trim(), phone: form.phone, city: form.city.trim(), token: b.token });
      // The booking's page is on PocketLink, also for a hotel with its own domain.
      const path = `/stay/${b.token}?${b.st === 'unpaid' ? 'pay' : 'new'}=1`;
      tellOthers('Purchase', { value: bill.total, currency: 'INR' }, String(b.no || ''));
      // With Google or Clarity on this page it opens as a new page: they must not follow to the guest's own page.
      if (hostMode().mode === 'merchant') window.location.assign(PAGE + path); else if (apps) window.location.assign(path); else navigate(path);
    } catch (e) {
      setBusy(false);
      if (e.why === 'taken') { setKeys([]); setWant({}); put(null); setToast(e.message); load(); setTimeout(toRooms, 60); return; }
      setError(e.why === 'price' ? `${e.message} Open the page again to see it.` : e.message);
    }
  }

  const wa = waTo(whatsappNumber, `Hello! I have a question about a room at ${businessName}.`);
  const tel = `tel:+${String(whatsappNumber || '').replace(/\D/g, '')}`;
  const long = String(businessName || '').length > 13 ? ' long' : '';
  const place = hotelAddress(config); const map = hotelMap(config);
  const stats = reviewStats(reviews); const said = reviews.filter((r) => r.comment.trim());
  const lodge = has.kind === 'lodge'; const spa = (has.spa?.items || []).filter((x) => x.on); const acts = (has.act?.items || []).filter((x) => x.on);
  const food = lodge || config.stay?.food === false ? [] : (config.products || []).filter((p) => p?.name && p.inStock !== false && !p.bar && Number(p.price) > 0);
  const foodPhoto = food.find((p) => p.image)?.image; const sends = restaurantModes(config).some((m) => m !== 'dinein');
  const farMax = Math.max(1, ...extra.far.map((x) => x.km));
  const closed = shop && !shop.open;
  const names = rules.pickKey ? roomsText(chosen) : many(chosen.length, 'room');

  const myBooking = mine && <Link className="mine inline-flex items-center" to={hostMode().mode === 'merchant' ? `${PAGE}/stay/${mine.token}` : `/stay/${mine.token}`} reloadDocument={hostMode().mode === 'merchant'}>{mine.st === 'in' ? 'My room' : 'My booking'}</Link>;

  // A theme from the App store draws the first screen and may bring one of these two before the rooms.
  const first = dress?.parts.firstPart(dress.look);
  const shows = (part) => !dress?.look.off?.includes(part);   // what a theme's team left out, because a section of its own says it
  const slot = (part) => <PageSlot part={part} dress={dress} apps={apps} config={config} more={dress && { toProducts: toRooms, open: toRooms, category: toRooms, faq: stayFaq(config, rules) }} />;
  const actsPart = acts.length && shows('acts') ? (
    <section className="hs-band hs-wrap"><h2>Things to do</h2>
      <div className="hs-acts">{acts.map((x) => <article key={x.id} className={x.photo ? '' : 'bare'}>{x.photo ? <div className="img"><img src={x.photo} alt="" loading="lazy" /></div> : null}<h3>{x.t}</h3><p>{x.price ? `${formatINR(x.price)} a person` : 'Free for our guests'}{x.times.length ? `, ${x.times.slice(0, 4).map(tmText).join(', ')}` : ''}</p></article>)}</div>
    </section>
  ) : null;
  const farPart = extra.far.length > 1 && shows('far') ? (
    <section className="hs-band hs-wrap hs-far"><h2>How far is it?</h2>
      <ol>{extra.far.map((x) => <li key={x.t} style={{ '--at': Math.round(Math.sqrt(x.km / farMax) * 100) }}><b className="whitespace-nowrap">{kmText(x.km)}</b>{x.t}</li>)}</ol>
    </section>
  ) : null;

  return (
    <div className="hs" data-look={dress?.look.plan} style={vars}>
      {slot('first')}
      {/* ── First screen ── */}
      {dress ? <dress.parts.StayHero s={{ config, look: dress.look, today, from, to, guests, setGuests, openDates, toRooms, stats, wa, tel, mine: mine && myBooking }} /> : <section className={`hs-hero ${coverImage ? 'photo' : 'hs-dots'}`}>
        {coverImage ? <div className="pic"><img src={coverImage} alt="" fetchPriority="high" /></div> : <div className={`hs-wall${long}`} aria-hidden="true">{rooms.slice(0, 3).map((r) => <RoomKey key={r} room={r} />)}</div>}
        <div className="hs-wrap hs-top">
          <p>{logo ? <img src={logo} alt="" /> : null}{city}</p>
          <div>
            {mine ? myBooking : <a className="hs-round" href={wa} target="_blank" rel="noopener noreferrer" aria-label="Message on WhatsApp"><MessageCircle size={21} /></a>}
            <a className="hs-round" href={tel} aria-label="Call the hotel"><Phone size={20} /></a>
          </div>
        </div>
        <div className={`hs-wrap hs-name${long}`}>
          <h1>{businessName}</h1>
          {tagline ? <p>{tagline}</p> : null}
          {stats.count > 0 ? <a className="stars" href="#said"><Star size={19} fill="#e3b24a" color="#e3b24a" />{stats.avg} from {many(stats.count, 'review')}</a> : null}
        </div>
        <div className="hs-ask">
          <button type="button" onClick={openDates}><small>Come</small><b>{dayNear(from, today)}</b></button>
          <button type="button" onClick={openDates}><small>Leave</small><b>{dayNear(to, today)}</b></button>
          <div className="who"><div><small>Guests</small><b>{people(guests)}</b></div><Counter n={guests} lo={1} hi={30} onChange={setGuests} less="One guest less" more="One guest more" /></div>
          <button type="button" className="hs-btn" onClick={toRooms}>See free rooms</button>
        </div>
      </section>}
      {first === 'acts' ? actsPart : first === 'far' ? farPart : null}
      {slot('mid')}

      {/* ── Rooms ── */}
      <section className="hs-wrap hs-rooms" ref={list}>
        <div className="head">
          <h2>{shop === undefined ? 'Rooms' : closed ? 'Please call to book' : open.size ? `${many(open.size, 'room')} free` : 'No room free'}</h2>
          <p>{closed ? 'This hotel is not taking bookings here right now.' : `${dayText(from)} to ${dayText(to)}, ${many(n, 'night')}`}</p>
          {closed ? <a className="hs-link" href={tel}>Call the hotel</a> : <button type="button" className="hs-link" onClick={openDates}>Change dates</button>}
        </div>
        {shop === null ? <p className="hs-problem" role="alert">We could not see which rooms are free. Check your internet. <button type="button" className="hs-link" onClick={load}>Try again</button></p> : null}
        {rules.types.map((t) => {
          if (!t.rooms.length) return null;
          const free = t.rooms.filter((r) => open.has(r)); const each = eachNight(from, to).map((d) => nightPrice(rules, t, d)); const lo = Math.min(...each); const hi = Math.max(...each);
          const later = shop && !free.length ? nextOpen(taken, t.rooms, from, n) : null; const mineHere = want[t.id] || 0;
          return (
            <article key={t.id} className={`hs-rm${t.photos.length ? '' : ' bare'}`}>
              {t.photos.length ? <Photos list={t.photos} name={t.name} /> : null}
              <div className="txt">
                <div><h3>{t.name}</h3>{t.about ? <p>{t.about}</p> : null}<p>For {people(t.base)}{t.max > t.base ? `, up to ${t.max}${rules.bed ? ' with an extra bed' : ''}` : ''}</p></div>
                <div className="cost"><b>{formatINR(typeTotal(rules, t, from, to))}</b><span>{n === 1 ? 'for one night' : `for ${n} nights`}</span>{n > 1 ? <span>{lo === hi ? formatINR(lo) : `${formatINR(lo)} to ${formatINR(hi)}`} a night</span> : null}{rules.gst ? <span>Tax included</span> : null}</div>
              </div>
              {closed || !shop ? null : (
                <div className="hs-board hs-dots">
                  <p><span>{!free.length ? 'No key left for these dates' : rules.pickKey ? 'Tap a key to take the room' : 'We give you the room number at the desk'}</span>{free.length ? <span>{free.length} free</span> : null}</p>
                  {free.length && rules.pickKey ? (
                    <div className="hs-hooks">
                      {t.rooms.map((r) => (open.has(r)
                        ? <button key={r} type="button" className="hs-hook" aria-pressed={keys.includes(r)} aria-label={`Room ${r}, free`} onClick={() => take(r)}><RoomKey room={r} /></button>
                        : <span key={r} className="hs-hook none" role="img" aria-label={`Room ${r}, taken`}><em>{r}</em></span>))}
                    </div>
                  ) : null}
                  {free.length && !rules.pickKey ? (
                    <div className="take">
                      {mineHere ? <><b>{many(mineHere, 'room')} for you</b><Counter n={mineHere} lo={0} hi={Math.min(6, free.length)} onChange={(x) => setWant({ ...want, [t.id]: x })} less="One room less" more="One room more" /></> : <button type="button" className="hs-btn white" onClick={() => setWant({ ...want, [t.id]: 1 })}>Take this room</button>}
                    </div>
                  ) : null}
                  {later ? <button type="button" className="hs-btn white" onClick={() => { setWhen({ from: later, to: addDays(later, n) }); setKeys([]); setWant({}); }}>Show {dayText(later)} to {dayText(addDays(later, n))}</button> : null}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* ── Spa, things to do, housekeeping of a lodge ── */}
      {spa.length && shows('spa') ? (
        <section className="hs-spa">
          <div className="img"><img src={spa.find((x) => x.photo)?.photo || '/site/stay/spa.webp'} alt="" loading="lazy" /></div>
          <div className="txt">
            <h2>Spa</h2><p>Choose the treatment and the time on your room page. You see only the times that are free.</p>
            <ul>{spa.map((x) => <li key={x.id}><span>{x.t}<small>{x.mins} minutes</small></span><b>{x.price ? formatINR(x.price) : 'Free'}</b></li>)}</ul>
          </div>
        </section>
      ) : null}
      {first === 'acts' ? null : actsPart}
      {lodge && has.house.length && shows('house') ? (
        <section className="hs-house">
          <div className="img"><img src="/site/stay/towels.webp" alt="" loading="lazy" /></div>
          <div className="txt">
            <h2>Ask from your room</h2><p>Your room page opens on your phone when you check in. Tap what you need, and our housekeeping sees it at once.</p>
            <ul>{has.house.filter((x) => !/not coming/i.test(x.t)).slice(0, 10).map((x) => <li key={x.id}><span>{x.t}</span><b>{x.price ? formatINR(x.price) : 'Free'}</b></li>)}</ul>
          </div>
        </section>
      ) : null}

      {/* ── Food, distances, facts ── */}
      {food.length && shows('food') ? (
        <section className={`hs-food${foodPhoto ? ' two' : ''}`}>
          {foodPhoto ? <div className="img"><img src={foodPhoto} alt="" loading="lazy" /></div> : null}
          <div className="txt">
            <h2>Food comes to your room</h2>
            <p>Your room page opens on your phone when you check in. Tap what you want, and it goes on your room bill.</p>
            <ul>{food.slice(0, 5).map((p) => <li key={p.id}><span>{p.name}</span><b>{formatINR(p.price)}</b></li>)}</ul>
            {sends ? <Link className="hs-btn white" to={`${shopPath(config)}?menu=1`}>See the full menu<ArrowRight size={18} /></Link> : null}
          </div>
        </section>
      ) : null}
      {first === 'far' ? null : farPart}
      {extra.facts.length && shows('facts') ? (
        <section className="hs-band hs-wrap hs-have"><h2>{lodge ? 'In the lodge' : 'In the hotel'}</h2>
          <dl>{extra.facts.map((x) => <div key={x.t}><dt>{x.t}</dt><dd>{x.d}</dd></div>)}</dl>
        </section>
      ) : null}
      {said.length && shows('said') ? (
        <section className="hs-band hs-wrap hs-say" id="said"><h2>What guests say</h2>
          <ul>{said.slice(0, allSaid ? 60 : 3).map((r) => <li key={r.id}><p>{r.comment}</p><footer>{r.customer_name}, {many(r.rating, 'star')}</footer>{r.reply ? <p className="reply">{r.reply}</p> : null}</li>)}</ul>
          {said.length > 3 && !allSaid ? <button type="button" className="hs-link" style={{ marginTop: 28 }} onClick={() => setAllSaid(true)}>Show all {said.length} reviews</button> : null}
        </section>
      ) : <span id="said" />}

      {slot('end')}
      {apps && <apps.parts.Sections />}

      <section className="hs-band hs-wrap hs-two">
        <div><h2>Before you come</h2>
          <ol className="hs-steps">
            <li><div><b>{rules.out24 ? 'Come at any time' : `Come after ${rules.inAt}`}</b><p>{rules.out24 ? 'You can stay for 24 hours, then the next day starts.' : `Leave before ${rules.outAt} on the last day.`}</p></div></li>
            <li><div><b>Bring an ID for every adult</b><p>We look at it at the desk and write only the last 4 digits.</p></div></li>
            <li><div><b>Take your key</b><p>Your room page opens on your phone, for {roomPageWords(has, config).replace('your bill', 'the bill')}.</p></div></li>
          </ol>
        </div>
        {shows('faq') ? <div><h2>Questions</h2>{stayFaq(config, rules).map((x) => <details key={x.q}><summary>{x.q}<Plus size={22} /></summary><p>{x.a}</p></details>)}</div> : null}
      </section>

      <footer className="hs-end hs-wrap">
        <p className={`big${long}`}>{businessName}</p>
        <div className="end">
          <div>{place ? <p>{place}</p> : null}{gst ? <p>GST number {gst}</p> : null}</div>
          <div>{map ? <a className="hs-link" href={map} target="_blank" rel="noopener noreferrer"><MapPin size={19} />&nbsp;Open the map</a> : null}</div>
          <div className="go"><a className="hs-btn white" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={20} />Message on WhatsApp</a></div>
        </div>
        <small><SmallLink to={pocketlinkPath('/terms')}>Terms</SmallLink><SmallLink to={pocketlinkPath('/privacy')}>Privacy</SmallLink><SmallLink to={managePath(slug)}>Manage</SmallLink><a href={PAGE} target="_blank" rel="noopener noreferrer">Made with PocketLink</a></small>
      </footer>

      {/* ── The chosen keys ── */}
      <div className={`hs-stick${chosen.length && !sheet ? ' on' : ''}`}>
        <div className="hs-fobs">
          {rules.pickKey ? chosen.slice(0, 3).map((r) => <i key={r}>{r}</i>) : null}
          <div>{cap < guests ? <><b>Room for {cap}</b><span>Take one more</span></> : <><b>{formatINR(bill.total)}</b><span>{many(n, 'night')}</span></>}</div>
        </div>
        <button type="button" className="hs-btn" disabled={cap < guests} onClick={() => { setError(''); put('add'); }}>Book</button>
      </div>
      {news ? <div className="hs-toast" role="status">{news}</div> : null}
      {slot('over')}

      {sheet === 'dates' ? (
        <GuestSheet label="Choose your days" vars={vars} onClose={back} foot={<button type="button" className="hs-btn" disabled={!half?.to} onClick={doneDates}>{half?.to ? `Show rooms for ${many(nightsBetween(half.from, half.to), 'night')}` : 'Tap the last day'}</button>}>
          <h2>When do you come?</h2><p>{half && !half.to ? 'Now tap the day you leave.' : 'Tap the day you come, then the day you leave.'}</p>
          <DatePick today={today} ahead={rules.ahead} from={(half || when).from} to={half ? half.to : to} full={(d) => !freeRooms(taken, rooms, d, addDays(d, 1)).length} onChange={(a, z) => setHalf({ from: a, to: z })} />
        </GuestSheet>
      ) : null}

      {sheet && sheet !== 'dates' ? (
        <GuestSheet label="Book your room" vars={vars} step={STEPS.indexOf(sheet)} onBack={back} onClose={() => { if (!busy) navigate(-(STEPS.indexOf(sheet) + 1)); }}
          foot={<>{sheet === 'pay' ? null : <div><b>{formatINR(bill.total)}</b><span>{many(n, 'night')}</span></div>}
            <button type="button" className="hs-btn" disabled={busy} onClick={next}>{busy ? 'Booking…' : sheet !== 'pay' ? 'Next' : pay === 'desk' ? 'Book the room' : `Pay ${formatINR(pay === 'all' ? bill.total : part)} and book`}</button></>}>
          {sheet === 'add' ? (
            <>
              <h2>Anything to add?</h2><p>{names}, {many(n, 'night')}, {people(guests)}</p>
              {bill.beds ? <p className="hs-note" style={{ marginBottom: 12 }}>You are {guests}, so we add {many(bill.beds, 'extra bed')}{rules.bed ? `: ${formatINR(bill.beds * rules.bed)} a night.` : ', free.'}</p> : null}
              {rules.bf === 0 ? <p className="hs-note" style={{ marginBottom: 12 }}>Breakfast is included.</p> : null}
              {rules.bf > 0 ? <Option on={form.bf} title="Breakfast" sub={`For ${people(guests)}, every morning`} price={formatINR(rules.bf * guests * n)} onClick={() => set('bf', !form.bf)} /> : null}
              {rules.pick ? <Option on={form.pick} title={`Pick up from ${rules.pick.from}`} sub="We come and take you to the hotel" price={rules.pick.price ? formatINR(rules.pick.price) : 'Free'} onClick={() => set('pick', !form.pick)} /> : null}
              <h3>When will you reach?</h3><Picks list={ETAS} on={(t) => form.eta === t} onPick={(t) => set('eta', form.eta === t ? '' : t)} />
            </>
          ) : null}
          {sheet === 'who' ? (
            <>
              <h2>Who is coming?</h2><p>One name is enough now. We take the other names at the desk.</p>
              <label className="hs-field"><span>Your name</span><input id="hs-name" value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={60} /></label>{wrong.name ? <p className="hs-err" role="alert">{wrong.name}</p> : null}
              <label className="hs-field"><span>WhatsApp number</span><input id="hs-phone" value={form.phone} onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(-10))} inputMode="numeric" autoComplete="tel-national" /></label>{wrong.phone ? <p className="hs-err" role="alert">{wrong.phone}</p> : null}
              <label className="hs-field"><span>Your city <em>(if you like)</em></span><input value={form.city} onChange={(e) => set('city', e.target.value)} autoComplete="address-level2" maxLength={60} /></label>
              <label className="hs-field"><span>A message for the hotel <em>(if you like)</em></span><textarea value={form.note} onChange={(e) => set('note', e.target.value)} maxLength={300} /></label>
              <h3>Your booking</h3><BillLines bill={bill} paid={false} tax={rules.gst > 0} hideRooms={rules.pickKey ? '' : 'Room'} />
            </>
          ) : null}
          {sheet === 'pay' ? (
            <>
              <h2>How do you pay?</h2><p>{names}, {dayText(from)} to {dayText(to)}: {formatINR(bill.total)}{rules.gst ? ', tax included' : ''}</p>
              {error ? <p className="hs-problem" role="alert">{error}</p> : null}
              {ways.includes('part') ? <Option one on={pay === 'part'} title="Pay a part now" sub={`The other ${formatINR(bill.total - part)} at the hotel`} price={formatINR(part)} onClick={() => set('pay', 'part')} /> : null}
              {ways.includes('all') ? <Option one on={pay === 'all'} title="Pay all now" sub="Nothing to pay at the desk" price={formatINR(bill.total)} onClick={() => set('pay', 'all')} /> : null}
              {ways.includes('desk') ? <Option one on={pay === 'desk'} title="Pay at the hotel" sub={upi ? `Your booking page shows how to pay the first ${formatINR(part)} by UPI` : 'Your room is kept as soon as you book'} price={formatINR(online ? 0 : bill.total)} onClick={() => set('pay', 'desk')} /> : null}
              <p className="hs-soft" style={{ marginTop: 14 }}><Check size={17} style={{ display: 'inline', verticalAlign: '-3px' }} /> {rules.cancel ? `Free to cancel up to ${many(rules.cancel, 'day')} before you come.` : 'Free to cancel until you check in.'} Leave {outText(rules)}.</p>
            </>
          ) : null}
        </GuestSheet>
      ) : null}
    </div>
  );
}
