// The page of a service shop that takes bookings (config.booking.mode): choose
// the work, a free time, your details; or, in a shop that quotes, the date and
// what you like, and the price comes (AskFlow). Free times, prices and the
// booking itself come from the database (svc_*); nothing here decides who is
// free or what it costs. Mockup BSpJX275KfnnkhHrVUZ8CD, approved 26 December
// 2026. A service shop without a mode keeps the old page (ServiceTemplate).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, CalendarDays, Check, ChevronRight, Clock, FileText, MapPin, MessageCircle, Phone, Star, Users } from 'lucide-react';
import { useBusinessConfig } from '../contexts/BusinessContext';
import { whatsappLink } from '../utils/theme';
import { fetchReviews, reviewStats } from '../utils/reviewService';
import { openServiceInquiry } from '../utils/whatsappEngine';
import { saveLead } from '../utils/orderService';
import { formatINR } from '../utils/currency';
import { hostMode } from '../utils/hostMode';
import { svcBook, svcBooking, svcQuote, svcShop } from '../utils/bookingService';
import { PAGE, STATUS, asksPrice, bookingParts, bookingRules, brandVars, canDo, dayLong, dayName, dayNum, dayShort, durText, firstName, hoursText, isShown, leftOn, monthShort, priceKind, priceText, shopPlace, serviceMins, timeText, todayIndia, weekendDays } from '../utils/booking';
import PromoBanner from '../components/PromoBanner';
import AskFlow from '../components/booking/AskFlow';
import { PhotoPick } from '../components/booking/photos';
import { sendPhotos } from '../components/booking/sendPhotos';
import { Btn, Face, Field, Problem, Sheet, Step, TimePicker } from '../components/booking/parts';
import { cx } from '../components/booking/ui';
import { useShopApps } from '../apps/context.js';
import { tellOthers } from '../utils/metaPixel';
import PageSlot from '../looks/PageSlot.jsx';

// This customer's own details and last booking here, kept on their phone.
const memory = (slug) => `pl_booking_${slug}`;
const remember = (slug) => { try { return JSON.parse(localStorage.getItem(memory(slug))) || {}; } catch { return {}; } };
const keep = (slug, v) => { try { localStorage.setItem(memory(slug), JSON.stringify({ ...remember(slug), ...v })); } catch { /* private mode */ } };

const HOW = {
  visit: [['Choose the work and a time', 'You see only the times when we are free.'], ['We come to you', 'You see who is coming, and when they are on the way.'], ['Pay after the work', 'Anything extra is done only after your yes.']],
  shop: [['Choose the service and a time', 'You see only the times when we are free.'], ['Come at your time', 'Your place is kept for you, no waiting.'], ['Pay after the service', 'The bill opens on your phone.']],
  event: [['Tell us the event', 'Date, guests and what you like.'], ['Get your price', 'Every item listed, on WhatsApp.'], ['Lock your date', 'Pay a small part now, the rest later.']],
  work: [['Tell us the work', 'The day and what you need.'], ['Get your price', 'Every item listed, on WhatsApp.'], ['Say yes, and it is fixed', 'Pay a small part now, the rest after the work.']],
};
const REQUEST = { ask: 'price is coming', sent: 'price is ready', late: 'ask for a new price', paying: 'pay to lock your date' };

// `dress`: a theme from the App store ({ look, parts }): it draws the page, all else is here.
export default function BookingTemplate({ onCartCountChange, dress = null }) {
  const config = useBusinessConfig();
  const { slug, businessName, tagline, logo, logoEmoji, coverImage, whatsappNumber, theme, city } = config;
  const rules = useMemo(() => bookingRules(config), [config]);
  const visit = rules.mode === 'visit'; const quote = rules.mode === 'quote';
  const quotesOn = bookingParts(config).quotes;
  const vars = useMemo(() => brandVars(theme?.primary, theme?.primaryDark, theme?.mode === 'dark'), [theme]);
  const services = useMemo(() => (config.products || []).filter((s) => s?.name && isShown(s)), [config.products]);
  const navigate = useNavigate();
  const apps = useShopApps();   // null for a shop with nothing from the App store

  const [shop, setShop] = useState(undefined);         // undefined: asking; null: no answer
  const [rating, setRating] = useState(null);
  const [mine, setMine] = useState(null);              // a booking made on this phone
  const [request, setRequest] = useState(null);        // a price asked for on this phone
  const [cat, setCat] = useState('');
  // ?again=<service>: the link in "it is time for your next service".
  const [params, setParams] = useSearchParams();
  const repeat = services.find((s) => String(s.id) === params.get('again')) || null;
  const [cart, setCart] = useState(() => (repeat && !asksPrice(repeat, rules.mode) ? [String(repeat.id)] : []));
  const [draft, setDraft] = useState(() => ({ service: repeat && asksPrice(repeat, rules.mode) ? String(repeat.id) : '', d: null, guests: 100, wants: [], budget: '', note: '', photos: [] }));
  const [photos, setPhotos] = useState([]);
  const [who, setWho] = useState(null);
  const [time, setTime] = useState(null);
  const [again, setAgain] = useState(0);
  const [form, setForm] = useState(() => { const m = remember(slug); return { name: m.name || '', phone: m.phone || '', addr: m.addr || '', note: '' }; });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(null);          // a service without a price
  const list = useRef(null);

  // The step is in the address, so the phone's Back button goes one step back.
  const step = cart.length ? params.get('book') || (repeat ? 'when' : null) : null;
  const asks = params.get('ask') || (repeat && draft.service && !cart.length ? '1' : null);
  const to = (k, v) => setParams((p) => { const n = new URLSearchParams(p); ['book', 'ask', 'again'].forEach((x) => n.delete(x)); if (v) n.set(k, v); return n; });
  const go = (v) => to('book', v);
  const back = () => (repeat || !(window.history.state?.idx > 0) ? to('book', null) : navigate(-1));

  useEffect(() => { onCartCountChange?.(0); }, [onCartCountChange]);
  useEffect(() => { document.title = `${businessName}: ${quote ? 'get a price' : 'book a time'}`; return () => { document.title = 'PocketLink'; }; }, [businessName, quote]);
  useEffect(() => {
    if (!slug) return undefined;
    let alive = true;
    svcShop(slug).then((s) => { if (alive) setShop(s); }, () => { if (alive) setShop(null); });
    fetchReviews(slug).then((r) => { if (alive) setRating(reviewStats(r)); }).catch(() => {});
    const { token, ask } = remember(slug);
    const see = (t) => svcBooking(t).then((b) => { if (alive && b && !['cancelled', 'expired'].includes(b.st) && !(b.st === 'done' && !b.toPay)) setMine({ token: t, b }); }).catch(() => {});
    if (token) see(token);
    if (ask) {
      svcQuote(ask, true).then((q) => {
        if (!alive || !q) return;
        if (REQUEST[q.st]) setRequest({ token: ask, st: q.st }); else if (q.st === 'yes' && q.booking) see(q.booking);
      }).catch(() => {});
    }
    return () => { alive = false; };
  }, [slug]);

  const cats = useMemo(() => {
    const used = new Set(services.map((s) => s.category).filter(Boolean));
    return (config.categories || []).filter((c) => c.id !== 'all' && used.has(c.id));
  }, [services, config.categories]);
  const shown = cat ? services.filter((s) => s.category === cat) : services;
  const chosen = cart.map((id) => services.find((s) => String(s.id) === id)).filter(Boolean);
  const total = chosen.reduce((a, s) => a + (Number(s.price) || 0), 0);
  const mins = chosen.reduce((a, s) => a + serviceMins(s), 0);
  const plus = chosen.some((s) => ['s', 'v'].includes(priceKind(s)));
  const adv = shop?.online ? Math.min(rules.adv, total) : 0;
  const team = shop?.team || [];
  const able = team.filter((w) => canDo(w, cart));
  const person = able.find((w) => w.id === who) || null;

  function ask(s, d = null) {
    setDraft((q) => ({ ...q, service: s ? String(s.id) : q.service, d: d || q.d }));
    to('ask', '1');
  }
  function toggle(s) {
    if (asksPrice(s, rules.mode)) { if (quotesOn) ask(s); else setAsking(s); return; }
    const id = String(s.id);
    setTime(null); setError('');
    setCart((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 8 ? [...c, id] : c));
  }

  // These pages live on PocketLink, also for a shop with its own domain.
  function open(path) {
    if (hostMode().mode === 'merchant') window.location.assign(PAGE + path);
    else if (apps) window.location.assign(path);   // Google or Clarity must not follow to the customer's own page
    else navigate(path);
  }
  const openBooking = (token, more = '') => open(`/booking/${token}${more}`);

  async function book() {
    setBusy(true); setError('');
    try {
      const b = await svcBook(slug, { ids: cart, ...time, worker: person?.id || null, name: form.name, phone: form.phone, addr: visit ? form.addr : '', note: form.note });
      keep(slug, { name: form.name.trim(), phone: form.phone, addr: form.addr.trim(), token: b.token });
      tellOthers('Purchase', { value: total, currency: 'INR' }, String(b.no || ''));
      const sent = await sendPhotos({ by: 'booking', key: b.token }, photos);
      const q = [b.st === 'unpaid' ? 'pay=1' : '', sent ? '' : 'photos=0'].filter(Boolean).join('&');
      openBooking(b.token, q ? `?${q}` : '');
    } catch (e) {
      setError(e.message);
      if (e.taken) { setTime(null); setAgain((n) => n + 1); go('when'); }
      setBusy(false);
    }
  }

  const wa = whatsappLink(whatsappNumber, businessName, config.waMessage || `Hello! I have a question about a booking at ${businessName}.`);
  const next = shop?.next;
  const phoneOk = /^[6-9]\d{9}$/.test(form.phone);
  const ready = form.name.trim().length > 1 && phoneOk && (!visit || form.addr.trim().length > 7);
  const input = (k) => ({ value: form[k], onChange: (e) => setForm((f) => ({ ...f, [k]: k === 'phone' ? e.target.value.replace(/\D/g, '').slice(-10) : e.target.value })) });
  const round = 'w-11 h-11 rounded-full grid place-items-center bg-white text-gray-900 shadow';
  const today = todayIndia();
  const fair = quote && rules.event ? weekendDays(shop?.days, today, 6) : [];
  const faq = [...rules.faq.map((x) => [x.q, x.a]), ...(quote ? [
    ['How do I keep my date?', shop?.online ? 'Say yes to the price and pay the small part shown there. Your date is locked at once.' : 'Say yes to the price. Your date is locked at once, and the page shows how to pay the small part.'],
    ['When do I pay the rest?', 'After the work is done.'],
    ['What if something extra is needed?', 'We send you the price first. It is done only if you say yes.'],
  ] : [
    ['Can I change or cancel my time?', `Yes, on your booking page, ${rules.change ? `up to ${rules.change} ${rules.change === 1 ? 'hour' : 'hours'} before` : 'until your time starts'}. After that, please call us.`],
    ['When do I pay?', adv || (rules.adv && shop?.online) ? `${formatINR(rules.adv)} when you book, the rest after the ${visit ? 'work' : 'service'}.` : `After the ${visit ? 'work' : 'service'} is done.`],
    ['What if something extra is needed?', 'We send you the price first. It is done only if you say yes.'],
  ])];

  const page = dress && {
    config, look: dress.look, rules, quote, visit, services, shown, cats, cat, setCat, cart, toggle, ask, go, team, fair, faq, rating, wa, shop, next,
    how: HOW[quote ? (rules.event ? 'event' : 'work') : rules.mode],
    toList: () => document.getElementById('services')?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    request: request && { text: REQUEST[request.st], open: () => open(`/quote/${request.token}`) },
    mine: mine && { text: mine.b.toPay && mine.b.st === 'done' ? 'please pay' : (STATUS[mine.b.st]?.label || '').toLowerCase(), open: () => openBooking(mine.token) },
  };
  // What a theme's team added to the page, and the widgets that stand before the list.
  const more = page && { steps: page.how.map(([t, s]) => ({ t, s })), stepsTitle: 'How it works', faq: faq.map(([q, a]) => ({ q, a })), category: (id) => { setCat(id); page.toList(); }, toProducts: quote ? () => ask(null) : page.toList, toWord: quote ? 'Get a price' : 'See our services' };
  const slot = (part) => <PageSlot part={part} dress={dress} apps={apps} config={config} more={more} />;
  if (page) Object.assign(page, { mid: slot('mid'), end: slot('end') });

  return (
    <div className="w-full bg-white" style={vars}>
      {slot('first')}<PromoBanner maxWidth="max-w-5xl" />
      {dress ? <dress.parts.ServicePage s={page} /> : <>

      {/* ── The top: photo, name, rating ── */}
      <header className={cx('relative text-white', coverImage ? 'pt-[212px] sm:pt-[260px]' : 'pt-[92px]')} style={{ background: 'var(--deep)' }}>
        {coverImage ? (
          <>
            <img src={coverImage} alt="" className="absolute inset-x-0 top-0 w-full h-[250px] sm:h-[320px] object-cover" />
            <div className="absolute inset-x-0 top-0 h-[251px] sm:h-[321px]" style={{ background: 'linear-gradient(180deg, transparent 45%, var(--deep) 100%)' }} />
          </>
        ) : null}
        <div className="absolute top-4 inset-x-0"><div className="max-w-5xl mx-auto px-5 flex items-center gap-2">
          {logo ? <img src={logo} alt="" className="w-11 h-11 rounded-xl object-contain bg-white" />
            : <span className="w-11 h-11 rounded-xl grid place-items-center text-xl bg-white/15 font-extrabold">{logoEmoji || String(businessName || '?').charAt(0)}</span>}
          <span className="flex-1" />
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp" className={round}><MessageCircle size={19} /></a>
          <a href={`tel:+${String(whatsappNumber || '').replace(/\D/g, '')}`} aria-label="Call the shop" className={round}><Phone size={19} /></a>
        </div></div>
        <div className="relative max-w-5xl mx-auto px-5 pb-12">
          <h1 className="text-[32px] sm:text-[44px] leading-[1.06] font-extrabold tracking-tight">{businessName}</h1>
          {tagline ? <p className="text-[15px] sm:text-[17px] text-white/90 mt-1.5 max-w-2xl">{tagline}</p> : null}
          <p className="mt-2.5 text-[14px] font-semibold flex flex-wrap items-center gap-x-3.5 gap-y-1">
            {rating?.count > 0 ? <a href="#reviews" className="inline-flex items-center gap-1"><Star size={14} className="fill-amber-400 text-amber-400" />{rating.avg} ({rating.count})</a> : null}
            {city ? <span className="inline-flex items-center gap-1"><MapPin size={14} />{city}</span> : null}
          </p>
        </div>
      </header>

      <div className="relative -mt-7 rounded-t-[28px] bg-white pt-5"><div className="max-w-5xl mx-auto px-5">
        {quote ? (
          <div>
            {fair.length ? (
              <>
                <p className="text-[17px] font-extrabold text-gray-900">Is your date free?</p>
                <div className="mt-3 mb-4 flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5">
                  {fair.map((d) => {
                    const n = leftOn(shop.days, d);
                    return (
                      <button key={d} type="button" disabled={!n} onClick={() => ask(null, d)} aria-label={`${dayLong(d)}, ${n === 0 ? 'booked' : n === 1 ? '1 team left' : 'free'}`}
                        className={cx('w-[86px] shrink-0 rounded-2xl py-3 text-center border', n === 0 ? 'bg-gray-50 border-gray-200 text-gray-600' : n === 1 ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900')}>
                        <span className="block text-[13px]">{dayShort(d)}</span><b className="block text-[19px] leading-tight">{dayNum(d)}</b><span className="block text-[13px]">{monthShort(d)}</span>
                        <span className="block text-[12.5px] font-bold mt-1">{n === 0 ? 'Booked' : n === 1 ? '1 team left' : 'Free'}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : null}
            <Btn size="lg" className="w-full" disabled={!services.length} onClick={() => ask(null)}>Get a price</Btn>
          </div>
        ) : <button type="button" onClick={() => (cart.length ? go('when') : list.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))}
          className="w-full text-left rounded-2xl p-4 flex items-center gap-3.5 bg-[var(--tint)]">
          <span className="w-11 h-11 rounded-full grid place-items-center bg-[var(--bt)] text-white shrink-0"><Clock size={20} /></span>
          <span className="flex-1">
            <span className="block text-[13.5px] text-gray-700">Next free time</span>
            <b className="block text-[17px] leading-tight text-gray-900">{next ? `${dayName(next.d)}, ${timeText(next.m)}` : shop === undefined ? 'Looking' : 'Ask us on WhatsApp'}</b>
          </span>
          <ChevronRight size={19} className="text-gray-700" />
        </button>}
        {request ? (
          <button type="button" onClick={() => open(`/quote/${request.token}`)} className="mt-3 w-full rounded-2xl border border-gray-200 p-3.5 flex items-center gap-3 text-left">
            <FileText size={19} className="text-[var(--tx)]" />
            <span className="flex-1 text-[15px] font-bold text-gray-900">Your request: {REQUEST[request.st]}</span>
            <ChevronRight size={17} className="text-gray-700" />
          </button>
        ) : null}
        {mine ? (
          <button type="button" onClick={() => openBooking(mine.token)}
            className="mt-3 w-full rounded-2xl border border-gray-200 p-3.5 flex items-center gap-3 text-left">
            <CalendarDays size={19} className="text-[var(--tx)]" />
            <span className="flex-1 text-[15px] font-bold text-gray-900">Your booking: {mine.b.toPay && mine.b.st === 'done' ? 'please pay' : (STATUS[mine.b.st]?.label || '').toLowerCase()}</span>
            <ChevronRight size={17} className="text-gray-700" />
          </button>
        ) : null}

        {slot('mid')}
        {/* ── Services ── */}
        <div ref={list} className="scroll-mt-4 pt-6">
          <h2 className="text-[20px] font-extrabold text-gray-900">What we do</h2>
          {cats.length > 1 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5">
              {[{ id: '', label: 'All' }, ...cats].map((c) => (
                <button key={c.id} type="button" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}
                  className={cx('h-10 px-4 rounded-full text-[14.5px] font-bold shrink-0', cat === c.id ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-800')}>{c.label}</button>
              ))}
            </div>
          ) : null}
          <ul className="grid md:grid-cols-2 md:gap-x-10">
            {shown.map((s) => {
              const on = cart.includes(String(s.id)); const price = asksPrice(s, rules.mode);
              return (
                <li key={s.id} className="flex gap-3.5 py-4 border-b border-gray-100 last:border-b-0 md:last:border-b">
                  {s.image ? <img src={s.image} alt="" loading="lazy" className="w-[92px] h-[92px] rounded-2xl object-cover shrink-0" /> : null}
                  <div className="flex-1 min-w-0 flex flex-col">
                    <p className="text-[16.5px] font-bold leading-tight text-gray-900">{s.name}</p>
                    {s.description ? <p className="text-[14px] text-gray-600 leading-snug mt-1 line-clamp-3">{s.description}</p> : null}
                    <div className="flex items-end gap-2 mt-auto pt-2">
                      <div className="flex-1">
                        <p className="text-[15.5px] font-extrabold leading-tight text-gray-900">{quote && priceKind(s) === 'f' ? 'From ' : ''}{priceText(s)}</p>
                        {price ? null : <p className="text-[13px] text-gray-600">{durText(serviceMins(s))}</p>}
                      </div>
                      <button type="button" aria-pressed={price ? undefined : on} aria-label={`${on ? 'Remove' : price ? 'Get a price for' : 'Add'} ${s.name}`} onClick={() => toggle(s)}
                        className={cx('min-h-[42px] px-4 rounded-xl text-[14.5px] font-extrabold inline-flex items-center gap-1.5', on ? 'bg-[var(--bt)] text-white' : 'bg-[var(--tint)] text-[var(--tx)]')}>
                        {on ? <><Check size={16} strokeWidth={3} />Added</> : price ? 'Get price' : 'Add'}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {services.length === 0 ? <p className="py-8 text-[15px] text-gray-700">The services are coming soon. Please ask on WhatsApp.</p> : null}
        </div>
      </div></div>

      {/* ── Work photos and how it works ── */}
      <div className="mt-4 text-white" style={{ background: 'var(--deep)' }}><div className="max-w-5xl mx-auto px-5 py-8">
        {(config.booking?.photos || []).length ? (
          <div className="mb-9">
            <h2 className="text-[24px] font-extrabold leading-tight">Our work</h2>
            <div className="mt-4 flex gap-3 overflow-x-auto scrollbar-hide -mx-5 px-5">
              {config.booking.photos.map((u) => <img key={u} src={u} alt="Our work" loading="lazy" className="w-[190px] h-[236px] rounded-2xl object-cover shrink-0" />)}
            </div>
          </div>
        ) : null}
        <h2 className="text-[24px] font-extrabold leading-tight">How it works</h2>
        <ol className="mt-4 grid gap-4 sm:grid-cols-3">
          {HOW[quote ? (rules.event ? 'event' : 'work') : rules.mode].map(([t, d], i) => (
            <li key={t} className="flex gap-3.5"><span className="w-9 h-9 rounded-full bg-white/15 grid place-items-center font-extrabold shrink-0">{i + 1}</span>
              <span><b className="block text-[16px]">{t}</b><span className="block text-[14.5px] text-white/85">{d}</span></span></li>
          ))}
        </ol>
      </div></div>

      <div className="max-w-5xl mx-auto px-5 pt-7 pb-6 grid gap-7 sm:grid-cols-2 text-gray-900">
        {rules.mode !== 'shop' && rules.areas.length ? <div><h2 className="text-[20px] font-extrabold">{quote ? 'Areas we work in' : 'Areas we visit'}</h2><p className="mt-2 text-[15.5px] text-gray-700">{rules.areas.join(', ')}</p></div> : null}
        {!visit && config.address ? <div><h2 className="text-[20px] font-extrabold">Where we are</h2><p className="mt-2 text-[15.5px] text-gray-700">{shopPlace(config.address, city)}</p></div> : null}
        <div><h2 className="text-[20px] font-extrabold">Open</h2><p className="mt-2 text-[15.5px] text-gray-700">{hoursText(rules)}</p></div>
        <div className="sm:col-span-2"><h2 className="text-[20px] font-extrabold">Questions</h2>
          {faq.map(([q, a]) => (
            <details key={q} className="border-b border-gray-200 py-3.5"><summary className="text-[15.5px] font-bold cursor-pointer">{q}</summary><p className="mt-2 text-[15px] text-gray-700 whitespace-pre-line">{a}</p></details>
          ))}
        </div>
      </div>

      </>}

      {/* ── What is chosen, always in reach ── */}
      {chosen.length ? (
        <>
          <div className="h-[92px]" />
          <div data-book-bar="" className="fixed inset-x-0 bottom-0 z-40 bg-white border-t border-gray-200 shadow-[0_-10px_30px_rgba(0,0,0,.08)]" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
            <div className="max-w-5xl mx-auto p-3.5 px-5 flex items-center gap-3">
              <div className="flex-1"><p className="text-[18px] font-extrabold leading-tight text-gray-900">{plus ? 'From ' : ''}{formatINR(total)}</p><p className="text-[13.5px] text-gray-600">{chosen.length === 1 ? '1 service' : `${chosen.length} services`}, {durText(mins)}</p></div>
              <Btn size="lg" onClick={() => go('when')}>Choose a time</Btn>
            </div>
          </div>
        </>
      ) : null}

      {step === 'when' ? (
        <Step title="Choose a time" vars={vars} onBack={back}
          foot={<Btn size="lg" className="w-full" disabled={!time} onClick={() => go('details')}>{time ? <>{dayName(time.d)}, {timeText(time.m)}<ArrowRight size={18} /></> : 'Pick a time'}</Btn>}>
          <p className="text-[15px] text-gray-700">{chosen.map((s) => s.name).join(' + ')} <b className="text-gray-900">({durText(mins)})</b></p>
          {error ? <div className="mt-3"><Problem>{error}</Problem></div> : null}
          {!visit && able.length > 1 ? (
            <div className="mt-5"><p className="text-[15px] font-extrabold mb-2.5">With whom?</p>
              <div className="flex gap-2.5 overflow-x-auto scrollbar-hide -mx-5 px-5">
                {[{ id: null, name: 'Anyone' }, ...able].map((w) => (
                  <button key={w.id || 'any'} type="button" aria-pressed={(person?.id || null) === w.id} onClick={() => { setWho(w.id); setTime(null); }}
                    className={cx('w-[92px] shrink-0 rounded-2xl border-2 py-3 flex flex-col items-center gap-1.5', (person?.id || null) === w.id ? 'border-[var(--bt)] bg-[var(--tint)]' : 'border-gray-200')}>
                    {w.id ? <Face name={w.name} size={44} /> : <span className="w-11 h-11 rounded-full bg-gray-100 grid place-items-center"><Users size={20} /></span>}
                    <b className="text-[14px] max-w-[80px] truncate">{firstName(w.name)}</b>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="mt-5"><TimePicker slug={slug} ids={cart} worker={person?.id || null} value={time} onChange={(t) => { setTime(t); setError(''); }} ahead={rules.ahead} again={again} /></div>
        </Step>
      ) : null}

      {step === 'details' && time ? (
        <Step title="Your details" vars={vars} onBack={back}
          foot={<Btn size="lg" className="w-full" busy={busy} disabled={!ready} onClick={book}>{adv ? `Pay ${formatINR(adv)} and book` : 'Book now'}</Btn>}>
          <div className="rounded-2xl p-4 text-white" style={{ background: 'var(--deep)' }}>
            <p className="text-[19px] font-extrabold leading-tight">{dayLong(time.d)}, {timeText(time.m)}</p>
            <p className="text-[14.5px] text-white/85 mt-1">{chosen.map((s) => s.name).join(' + ')}{person ? `, with ${firstName(person.name)}` : ''}</p>
          </div>
          <div className="mt-5 space-y-4">
            <Problem>{error}</Problem>
            <Field id="bk-name" label="Name" autoComplete="name" maxLength={60} {...input('name')} />
            <Field id="bk-phone" label="WhatsApp number" inputMode="numeric" autoComplete="tel-national" placeholder="10 digits" {...input('phone')} />
            {visit ? <Field id="bk-addr" label="Address" area autoComplete="street-address" maxLength={300} placeholder="House or flat, building, area" {...input('addr')} /> : null}
            <Field id="bk-note" label="Anything we should know? (optional)" area maxLength={300} {...input('note')} />
            {visit ? <PhotoPick photos={photos} onChange={setPhotos} label="Add a photo of the problem" /> : null}
          </div>
          <div className="mt-6 border-t border-gray-200 pt-4 space-y-2 text-[15.5px]">
            {chosen.map((s) => <div key={s.id} className="flex gap-3 text-gray-700"><span className="flex-1">{s.name}</span><span>{priceText(s)}</span></div>)}
            {adv ? <div className="flex pt-2"><span className="flex-1">Pay now online</span><b>{formatINR(adv)}</b></div> : null}
            <div className="flex"><span className="flex-1">Pay after the {visit ? 'work' : 'service'}</span><b>{plus ? 'From ' : ''}{formatINR(total - adv)}</b></div>
            {plus ? <p className="text-[13.5px] text-gray-600">The final price is told to you first. Nothing extra is done without your yes.</p> : null}
          </div>
        </Step>
      ) : null}

      {asks && quotesOn && (asks === '1' || draft.service) ? (
        <AskFlow step={asks} go={(v) => to('ask', v)} back={back} slug={slug} rules={rules} shop={shop} vars={vars} form={form} input={input} draft={draft} setDraft={setDraft}
          services={services.filter((s) => asksPrice(s, rules.mode))} guests={rules.event && config.booking?.guests !== false}
          onSent={(token, ok) => { keep(slug, { name: form.name.trim(), phone: form.phone, addr: form.addr.trim(), ask: token }); open(`/quote/${token}${ok ? '' : '?photos=0'}`); }} />
      ) : null}
      {slot('over')}
      {asking ? <AskSheet service={asking} services={services} config={config} vars={vars} form={form} input={input} onClose={() => setAsking(null)} /> : null}
    </div>
  );
}

/** A service without a fixed price: the request goes to the shop's list and WhatsApp, as on the quote page. */
function AskSheet({ service, config, vars, form, input, onClose }) {
  const [what, setWhat] = useState('');
  const [sent, setSent] = useState(false);
  const ok = form.name.trim().length > 1 && /^[6-9]\d{9}$/.test(form.phone);
  function send() {
    const f = { name: form.name, phone: form.phone, services: [service.name], budget: '', notes: [form.addr, what].filter((x) => x?.trim()).join('. ') };
    if (config.demo) { setSent(true); return; }   // a theme or a widget is only being tried on
    saveLead(f, config);
    openServiceInquiry(f, config);
    setSent(true);
  }
  return (
    <Sheet title={sent ? 'Request sent' : `Get a price: ${service.name}`} vars={vars} onClose={onClose}
      foot={sent ? <Btn className="flex-1" onClick={onClose}>Done</Btn> : <Btn className="flex-1" disabled={!ok} onClick={send}>Ask for the price</Btn>}>
      {sent ? <p className="text-[16px]">{config.businessName} will send you the price on WhatsApp.</p> : (
        <div className="space-y-4">
          <Field id="ask-name" label="Name" autoComplete="name" maxLength={60} {...input('name')} />
          <Field id="ask-phone" label="WhatsApp number" inputMode="numeric" autoComplete="tel-national" placeholder="10 digits" {...input('phone')} />
          <Field id="ask-what" label="What do you need?" area maxLength={400} value={what} onChange={(e) => setWhat(e.target.value)} />
        </div>
      )}
    </Sheet>
  );
}
