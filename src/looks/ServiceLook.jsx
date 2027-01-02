import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronRight, FileText, MapPin, MessageCircle, Phone, Star } from 'lucide-react';
import { asksPrice, bookingRules, dayLong, dayName, dayNum, dayShort, durText, firstName, hoursText, isShown, leftOn, monthShort, priceKind, priceText, serviceMins, shopPlace, timeText, todayIndia, weekendDays } from '../utils/booking';
import { svcShop } from '../utils/bookingService';
import { heroWords, pagePhoto } from './looks.mjs';
import './service.css';

/**
 * The page of a service shop that wears a theme: Haazir, Aaina or Mandap. Only the
 * page is drawn here. What is free, what is chosen and every step of the booking
 * belong to templates/BookingTemplate.jsx, which gives all of it as `s`.
 * Loaded only for such a shop, and in Manage > App store.
 */

const face = (name) => String(name || '?').trim().charAt(0).toUpperCase();

function Bar({ s, children }) {
  const { businessName: name, logo, logoEmoji, whatsappNumber } = s.config;
  return (
    <div className="sv-bar sv-w">
      <span className="sv-brand">{logo ? <img src={logo} alt="" /> : logoEmoji ? <i aria-hidden="true">{logoEmoji}</i> : null}<b>{name}</b></span>
      {children}
      <a href={s.wa} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp"><MessageCircle size={20} /></a>
      <a href={`tel:+${String(whatsappNumber || '').replace(/\D/g, '')}`} aria-label="Call the shop"><Phone size={19} /></a>
    </div>
  );
}

const Facts = ({ s, said = '' }) => (
  <p className="sv-facts">
    {s.rating?.count > 0 && <a href="#reviews"><Star size={15} fill="currentColor" />{s.rating.avg} from {s.rating.count} {s.rating.count === 1 ? 'review' : 'reviews'}</a>}
    {s.config.city && !said.includes(s.config.city) && <span><MapPin size={15} />{s.config.city}</span>}
  </p>
);

// A booking or a price request made on this phone.
function Notes({ s }) {
  if (!s.request && !s.mine) return null;
  return (
    <div className="sv-w sv-notes">
      {s.request && <button type="button" onClick={s.request.open}><FileText size={19} /><b>Your request: {s.request.text}</b><ChevronRight size={17} /></button>}
      {s.mine && <button type="button" onClick={s.mine.open}><CalendarDays size={19} /><b>Your booking: {s.mine.text}</b><ChevronRight size={17} /></button>}
    </div>
  );
}

const Cats = ({ s }) => (s.cats.length > 1 ? (
  <div className="sv-cats">{[{ id: '', label: 'All' }, ...s.cats].map((c) => <button key={c.id} type="button" aria-pressed={s.cat === c.id} onClick={() => s.setCat(c.id)}>{c.label}</button>)}</div>
) : null);

const cost = (s, x) => `${s.quote && priceKind(x) === 'f' ? 'From ' : ''}${priceText(x)}`;
const isOn = (s, x) => s.cart.includes(String(x.id));
const say = (s, x) => `${isOn(s, x) ? 'Remove' : asksPrice(x, s.rules.mode) ? 'Get a price for' : 'Add'} ${x.name}`;
function Pick({ s, x }) {
  const on = isOn(s, x); const price = asksPrice(x, s.rules.mode);
  return <button type="button" className="sv-pick" aria-pressed={price ? undefined : on} aria-label={say(s, x)} onClick={() => s.toggle(x)}>{on ? <><Check size={16} strokeWidth={3} />Added</> : price ? 'Get price' : 'Add'}</button>;
}

const Empty = ({ s }) => (s.services.length ? null : <p className="sv-soft">The services are coming soon. Please ask on WhatsApp.</p>);
const main = (s) => (s.quote ? () => s.ask(null) : s.cart.length ? () => s.go('when') : s.toList);
const freeAt = (s) => (s.next ? <>{dayName(s.next.d)}, <span className="whitespace-nowrap">{timeText(s.next.m)}</span></> : s.shop === undefined ? 'Looking' : 'Ask us on WhatsApp');

function Dates({ s, big }) {
  if (!s.fair.length) return null;
  return (
    <div className={big ? 'sv-dates sv-big' : 'sv-dates'}>
      {s.fair.map((d) => {
        const n = leftOn(s.shop?.days, d); const word = n === 0 ? 'Booked' : n === 1 ? '1 team left' : 'Free';
        return <button key={d} type="button" disabled={!n} data-n={Math.min(n, 2)} onClick={() => s.ask(null, d)} aria-label={`${dayLong(d)}, ${word.toLowerCase()}`}><small>{dayShort(d)}</small><b>{dayNum(d)}</b><small>{monthShort(d)}</small><em>{word}</em></button>;
      })}
    </div>
  );
}

/** Parts of the page that the team left out, because a section of the theme says it. */
const without = (s, part) => Boolean(s.look.off?.includes(part));
function How({ s }) {
  if (without(s, 'how')) return null;
  return (
    <section className="sv-how"><div className="sv-w"><h2>How it works</h2>
      <ol>{s.how.map(([t, d], i) => <li key={t}><i aria-hidden="true">{i + 1}</i><span><b>{t}</b><small>{d}</small></span></li>)}</ol>
    </div></section>
  );
}

function Rest({ s }) {
  const { rules, config } = s;
  return (
    <section className="sv-rest"><div className="sv-w">
      {rules.mode !== 'shop' && rules.areas.length > 0 && <div><h2>{s.quote ? 'Areas we work in' : 'Areas we visit'}</h2><ul className="sv-areas">{rules.areas.map((a) => <li key={a}>{a}</li>)}</ul></div>}
      {rules.mode !== 'visit' && config.address && <div><h2>Where we are</h2><p>{shopPlace(config.address, config.city)}</p></div>}
      <div><h2>Open</h2><p>{hoursText(rules)}</p></div>
      {!without(s, 'faq') && <div className="sv-faq"><h2>Questions</h2>{s.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>}
    </div></section>
  );
}

/* ── Haazir: the next free time, then every service as a tile ───────────── */
function Haazir({ s }) {
  const words = heroWords(s.config, s.look); const photo = pagePhoto(s.config, s.look); const work = s.config.booking?.photos || [];
  return (
    <>
      <header className="hz-top"><Bar s={s} />
        <div className="sv-w hz-row">
          <div className="hz-say"><h1 data-size={words.size}>{words.title}</h1>{words.sub && <p>{words.sub}</p>}<Facts s={s} said={words.sub} /></div>
          {photo && <img className="hz-pic" src={photo} alt="" fetchPriority="high" />}
        </div>
      </header>
      <div className="sv-w hz-time">
        {s.quote
          ? <div className="hz-ticket hz-ask"><div><small>{s.fair.length ? 'Is your date free?' : 'Tell us the work, get your price'}</small><Dates s={s} /></div><button type="button" className="sv-go" disabled={!s.services.length} onClick={main(s)}>Get a price<ArrowRight size={20} /></button></div>
          : <button type="button" className="hz-ticket" onClick={main(s)}><span><small>{s.visit ? 'We can come' : 'Next free time'}</small><b>{freeAt(s)}</b></span><i><ArrowRight size={26} /></i></button>}
      </div>
      <Notes s={s} />{s.mid}
      <section className="sv-list" id="services"><div className="sv-w"><h2>What we do</h2><Cats s={s} />
        <ul className="hz-tiles">
          {s.shown.map((x) => (
            <li key={x.id} data-on={isOn(s, x) || undefined}>{x.image ? <img src={x.image} alt="" loading="lazy" /> : null}
              <div><h3>{x.name}</h3>{x.description && <p>{x.description}</p>}<p className="hz-cost"><b>{cost(s, x)}</b>{asksPrice(x, s.rules.mode) ? null : <small>{durText(serviceMins(x))}</small>}</p><Pick s={s} x={x} /></div></li>
          ))}
        </ul><Empty s={s} />
      </div></section>
      <How s={s} />
      {work.length > 0 && !without(s, 'work') && <section className="sv-list"><div className="sv-w"><h2>Our work</h2><div className="sv-rail hz-work">{work.map((u) => <img key={u} src={u} alt="Our work" loading="lazy" />)}</div></div></section>}
      {s.end}<Rest s={s} />
    </>
  );
}

/* ── Aaina: a lit mirror, the team, a rate card ─────────────────────────── */
function Aaina({ s }) {
  const words = heroWords(s.config, s.look); const photo = pagePhoto(s.config, s.look); const work = s.config.booking?.photos || [];
  const groups = s.cats.length > 1 ? s.cats.map((c) => [c.label, s.services.filter((x) => x.category === c.id)]) : [['', s.services]];
  const rest = s.cats.length > 1 ? s.services.filter((x) => !s.cats.some((c) => c.id === x.category)) : [];
  return (
    <>
      <header className="an-top"><Bar s={s} />
        <div className="sv-w an-row">
          <div className="an-mirror"><span>{photo ? <img src={photo} alt="" fetchPriority="high" /> : null}</span></div>
          <div className="an-say"><h1 data-size={words.size}>{words.title}</h1>{words.sub && <p>{words.sub}</p>}<Facts s={s} said={words.sub} />
            <button type="button" className="sv-go" disabled={!s.services.length} onClick={main(s)}>{s.quote ? 'Get a price' : 'Book a time'}</button>
            {!s.quote && <p className="an-next">Next free time: <b>{freeAt(s)}</b></p>}
            {s.quote && <Dates s={s} />}
          </div>
        </div>
      </header>
      <Notes s={s} />
      {s.team.length > 1 && !without(s, 'team') && <section className="sv-w an-team"><h2>Who you meet</h2><ul>{s.team.slice(0, 8).map((w) => <li key={w.id}><i aria-hidden="true">{face(w.name)}</i>{firstName(w.name)}</li>)}</ul></section>}{s.mid}
      <section className="sv-list" id="services"><div className="sv-w">
        <div className="an-card"><h2>Rate card</h2>
          <div className="an-groups">
            {[...groups, ...(rest.length ? [['More', rest]] : [])].filter(([, l]) => l.length).map(([label, l]) => (
              <div key={label}>{label && <h3>{label}</h3>}
                <ul>{l.map((x) => { const on = isOn(s, x); const price = asksPrice(x, s.rules.mode); return (
                  <li key={x.id}><button type="button" aria-pressed={price ? undefined : on} aria-label={`${say(s, x)}, ${cost(s, x)}`} onClick={() => s.toggle(x)}>
                    <i className="an-tick" aria-hidden="true">{on ? <Check size={15} strokeWidth={3.2} /> : null}</i>
                    <span><b><span>{x.name}</span><u aria-hidden="true" /><em>{cost(s, x)}</em></b><small>{[price ? 'Tell us what you like, get the price' : durText(serviceMins(x)), x.description].filter(Boolean).join('. ')}</small></span></button></li>
                ); })}</ul>
              </div>
            ))}
          </div><Empty s={s} />
        </div>
      </div></section>
      {work.length > 0 && !without(s, 'work') && <section className="sv-w an-work"><h2>Our work</h2><div data-n={Math.min(work.length, 6)}>{work.slice(0, 6).map((u) => <img key={u} src={u} alt="Our work" loading="lazy" />)}</div></section>}
      <How s={s} />{s.end}<Rest s={s} />
    </>
  );
}

/* ── Mandap: the best event fills the screen, the dates stand under it ──── */
function Mandap({ s }) {
  const words = heroWords(s.config, s.look); const photo = pagePhoto(s.config, s.look); const work = (s.config.booking?.photos || []).filter((u) => u !== photo);
  return (
    <>
      <header className="md-top" data-plain={photo ? undefined : true}>{photo && <img src={photo} alt="" fetchPriority="high" />}<Bar s={s} />
        <div className="sv-w md-say"><h1 data-size={words.size}>{words.title}</h1>{words.sub && <p>{words.sub}</p>}<Facts s={s} said={words.sub} /></div>
        <span className="md-string" aria-hidden="true" />
      </header>
      <section className="md-dates"><div className="sv-w">
        {s.quote
          ? <><div><h2>{s.fair.length ? 'Is your date free?' : 'Tell us the day, get your price'}</h2><Dates s={s} big /></div><button type="button" className="sv-go" disabled={!s.services.length} onClick={main(s)}>Get a price</button></>
          : <><div><h2>Next free time</h2><p className="md-free">{freeAt(s)}</p></div><button type="button" className="sv-go" disabled={!s.services.length} onClick={main(s)}>Book a time</button></>}
      </div></section>
      <Notes s={s} />{s.mid}
      <section className="sv-list" id="services"><div className="sv-w"><h2>What we do</h2><Cats s={s} />
        <ul className="md-cards" data-n={s.shown.length}>
          {s.shown.map((x) => (
            <li key={x.id} data-bare={x.image ? undefined : true} data-on={isOn(s, x) || undefined}>{x.image ? <img src={x.image} alt="" loading="lazy" /> : null}
              <div><h3>{x.name}</h3>{x.description && <p>{x.description}</p>}<p className="md-cost"><b>{cost(s, x)}</b>{asksPrice(x, s.rules.mode) ? null : <small>{durText(serviceMins(x))}</small>}<Pick s={s} x={x} /></p></div></li>
          ))}
        </ul><Empty s={s} />
      </div></section>
      {work.length > 0 && !without(s, 'work') && <section className="sv-w md-album"><h2>Our work</h2><div>{work.slice(0, 12).map((u) => <img key={u} src={u} alt="Our work" loading="lazy" />)}</div></section>}
      <How s={s} />{s.end}<Rest s={s} />
    </>
  );
}

const PAGES = { haazir: Haazir, aaina: Aaina, mandap: Mandap };
export function ServicePage({ s }) {
  const Page = PAGES[s.look.plan];
  return <div className="sv" data-sv={s.look.plan}><Page s={s} /></div>;
}

/* ── the same page, still, for Manage > App store ───────────────────────── */
const asked = {};
const nothing = () => {};
export function LookPreview({ config, look }) {
  const [shop, setShop] = useState(undefined);
  useEffect(() => {
    let alive = true;
    (asked[config.slug] ||= svcShop(config.slug)).then((x) => { if (alive) setShop(x); }, () => { if (alive) setShop(null); });
    return () => { alive = false; };
  }, [config.slug]);
  const rules = bookingRules(config); const services = (config.products || []).filter((x) => x?.name && isShown(x)); const quote = rules.mode === 'quote';
  const s = { config, look, rules, quote, visit: rules.mode === 'visit', services, shown: services, cats: (config.categories || []).filter((c) => c.id !== 'all' && services.some((x) => x.category === c.id)), cat: '', setCat: nothing, cart: [], toggle: nothing, ask: nothing, go: nothing, toList: nothing,
    shop, next: shop?.next, team: shop?.team || [], fair: quote && rules.event ? weekendDays(shop?.days, todayIndia(), 6) : [], rating: null, mine: null, request: null, wa: '#', how: [], faq: [] };
  return <ServicePage s={s} />;
}
