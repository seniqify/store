import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, Banknote, CreditCard, MapPin, MessageCircle, Navigation, Phone, Plus, Search, ShoppingBag, Star, Store, Truck, Check, Copy, X } from 'lucide-react';
import ProductCard from '../components/product/ProductCard';
import QtyField from '../components/cart/QtyField';
import { formatINR } from '../utils/currency';
import { proofFor } from '../utils/salesService';
import { fetchReviews, reviewStats } from '../utils/reviewService';
import { isSoldOut, openOption, unitsLeft } from '../utils/stockCount';
import { hasAnyOptions, resolveSelection } from '../utils/variants';
import { getStoreStatus } from '../utils/storeHours';
import { onlineOnly } from '../utils/codChoice';
import { whatsappLink } from '../utils/theme';
import { isValidUpiVpa } from '../utils/upiLink';
import { showBrandBadge, effectivePlan } from '../utils/planLimits';
import { inStudio } from '../utils/tryOn.js';
import { managePath, pocketlinkPath } from '../utils/storeUrls';
import { bigLines, biggestSaving, budgets, categoryPhotos, heroPhoto, heroPhotos, heroWords, photoOf, shopFacts, withPhoto } from './looks.mjs';
import './looks.css';
import './more.css';
import './own.css';

/**
 * The parts of a shop page that wears a theme from the App store: header, top,
 * sections, footer. Loaded only for such a shop (and in Manage > App store).
 *
 * The products themselves, the cart, the checkout and the product page are the
 * same ones every shop has; looks.css gives them the theme's fonts, colours and
 * corners. Sections use container widths, not screen widths, so a small preview
 * inside the dashboard looks like a phone.
 *
 * `s` is what Home gives: products with today's prices, the cart, and what a tap
 * does. Everything shown comes from the shop: no invented words, numbers or offers.
 */

const ICON = { truck: Truck, cash: Banknote, card: CreditCard, chat: MessageCircle, shop: Store, tick: Check };

// Inside PocketLink Studio every part says which one it is, so a click on it finds
// its settings. On a shop's page this is empty and writes nothing.
const Mark = createContext(undefined);
const spot = (k) => (inStudio ? k : undefined);

function Sec({ tone = '', edge = '', deco = '', side, id, className = '', children }) {
  return (
    <section id={id} className={['lks', className].join(' ')} data-tone={tone || undefined} data-edge={edge || undefined} data-deco={deco && deco !== 'buti' ? deco : undefined} data-side={side || undefined} data-st={useContext(Mark)}>
      {deco === 'toran' ? <Toran /> : deco === 'waves' ? <Leheriya /> : deco ? <span className="lk-pat" data-d={deco === 'buti' ? undefined : deco} aria-hidden="true" /> : null}
      <div className="lkw">{children}</div>
    </section>
  );
}
// How a section stands on the page, as Studio set it.
const at = (o) => ({ tone: o?.tone, edge: o?.edge, deco: o?.deco });

function Head({ children, more, onMore }) {
  return (
    <div className="lk-head">
      <h2 className="lk-h2">{children}</h2>
      {more && <button type="button" className="lk-more" onClick={onMore}>{more}</button>}
    </div>
  );
}

const qtyOf = (cart, id) => cart.reduce((n, i) => (i.id === id || String(i.id).startsWith(`${id}::`) ? n + i.qty : n), 0);

function Card({ p, s }) {
  return (
    <ProductCard product={p} cartQty={qtyOf(s.cart, p.id)} onAddToCart={s.add} onIncrease={s.inc} onDecrease={s.dec} onSetQty={s.setQty} onOpen={s.open}
      proof={s.salesMap ? proofFor(s.salesMap.get(p.name)) : null} premium showUnit={s.look.unit} />
  );
}

const Cards = ({ items, s }) => <div className="lk-grid">{items.map((p) => <Card key={p.id} p={p} s={s} />)}</div>;
const Rail = ({ items, s }) => <div className="lk-rail lk-bleed">{items.map((p) => <div key={p.id} className="lk-railcard"><Card p={p} s={s} /></div>)}</div>;

// The price a card shows first: the first size that can be bought.
const shown = (p) => resolveSelection(p, openOption(p), []);

/* ── header ─────────────────────────────────────────────────────────────── */

export function LookHeader({ config, look, cartCount = 0, onCart, onSearch, onCategory, onAll, still = false }) {
  const { businessName: name, logo, logoEmoji, promoText } = config;
  const ref = useRef(null);
  const [solid, setSolid] = useState(false);
  const [, tick] = useState(0);
  // See-through over a top that is a photo from edge to edge.
  const over = look.header === 'split' && ['case', 'pages'].includes(look.hero.t);
  useEffect(() => {
    if (still) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    const onScroll = () => setSolid(window.scrollY > 90);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    // How much of the screen the fixed bar takes: a jump to the products stops under it.
    const bar = ref.current?.querySelector('.lkh-bar'); const root = document.documentElement;
    const size = new ResizeObserver(() => root.style.setProperty('--lk-head', `${bar.offsetHeight}px`));
    if (bar) size.observe(bar);
    return () => { clearInterval(t); window.removeEventListener('scroll', onScroll); size.disconnect(); root.style.removeProperty('--lk-head'); };
  }, [still]);

  const status = getStoreStatus(config.hours);
  const [delivery] = shopFacts(config);
  const cats = (config.categories || []).filter((c) => c.id !== 'all');
  const wa = whatsappLink(config.whatsappNumber, name, config.waMessage);
  const mark = logo ? <img src={logo} alt="" className="lkh-logo" /> : <i className="lkh-logo" aria-hidden="true">{logoEmoji || (name || 'S').charAt(0)}</i>;
  const brand = <button type="button" className="lkh-name" onClick={onAll ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : undefined}>{mark}<b>{name}</b></button>;
  const find = <button type="button" className="lkh-ib" onClick={onSearch} aria-label="Search"><Search size={21} /></button>;
  const box = <button type="button" className="lkh-box" onClick={onSearch}><Search size={18} /><span>Search products</span></button>;
  const chat = <a className="lkh-ib lkh-wa" href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp"><MessageCircle size={21} /></a>;
  const bag = (
    <button type="button" className="lkh-ib" onClick={onCart} aria-label={cartCount ? `Open cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}` : 'Open cart'}>
      <ShoppingBag size={21} />{cartCount > 0 && <em>{cartCount > 99 ? '99+' : cartCount}</em>}
    </button>
  );
  const nav = (n) => (
    <nav aria-label="Categories">
      <button type="button" onClick={onAll}>All products</button>
      {cats.slice(0, n).map((c) => <button key={c.id} type="button" onClick={() => onCategory?.(c.id)}>{c.label}</button>)}
    </nav>
  );

  return (
    <header ref={ref} className={`lks lkh lkh-${look.header}`} data-over={over || undefined} data-solid={(over && solid) || undefined} data-still={still || undefined} data-st={spot('header')}>
      <div className="lkh-ann">
        {status && <span className="lkh-open" data-open={status.open || undefined}>{status.label}</span>}
        <span className="lkh-say">{promoText || (delivery.sub ? `${delivery.title} ${delivery.sub.charAt(0).toLowerCase()}${delivery.sub.slice(1)}` : delivery.title)}</span>
      </div>
      <div className="lkh-bar">
        <div className="lkw lkh-row">
          {(look.header === 'centre' || look.header === 'split') && <><div className="lkh-side"><span className="lkh-ph">{find}</span><span className="lkh-dk">{nav(3)}</span></div>{brand}<div className="lkh-side lkh-end"><span className="lkh-dk">{find}</span><span className="lkh-dk">{chat}</span>{bag}</div></>}
          {look.header === 'mast' && <><div className="lkh-side">{find}</div>{brand}<div className="lkh-side lkh-end"><span className="lkh-dk">{chat}</span>{bag}</div>{cats.length > 0 && <span className="lkh-dk"><div className="lkh-mnav">{nav(6)}</div></span>}</>}
          {look.header === 'bold' && <>{brand}<span className="lkh-dk lkh-grow">{nav(4)}</span><div className="lkh-side lkh-end">{find}{chat}{bag}</div></>}
          {(look.header === 'tworow' || look.header === 'search') && <><div className="lkh-top">{brand}<span className="lkh-dk lkh-grow">{box}</span><div className="lkh-side lkh-end">{chat}{bag}</div></div><span className="lkh-ph">{box}</span>{look.header === 'tworow' && cats.length > 0 && <div className="lk-bleed lkh-cats">{nav(12)}</div>}</>}
        </div>
      </div>
    </header>
  );
}

/* ── the top of the page ────────────────────────────────────────────────── */

const Title = ({ words, className = 'lk-h1' }) => <h1 className={className} data-size={words.size}>{words.title}</h1>;

function Pic({ photo, name, className = '' }) {
  return photo ? <img src={photo.src} alt={name} className={className} fetchPriority="high" /> : <span className={`lk-nopic ${className}`}><ShoppingBag size={34} /></span>;
}

// Huge words that fit. A Studio theme may have wide letters: then they are made smaller until the longest line fits.
function useFit(fit, n) {
  const box = useRef(null);
  useLayoutEffect(() => {
    const el = box.current; if (!fit || !el) return undefined; let has = 1;
    const measure = () => {
      const wide = Math.max(...[...el.children].map((x) => x.offsetWidth)) / has; const next = wide > 0 ? Math.min(1, el.clientWidth / wide) : 1;
      if (Math.abs(next - has) > 0.004) { has = next; el.style.setProperty('--fit', next); }
    };
    measure(); const ro = new ResizeObserver(measure); for (const x of [el, ...el.children]) ro.observe(x);
    return () => ro.disconnect();
  }, [fit, n]);
  return box;
}
function Big({ lines, size, fit }) {
  const box = useFit(fit, lines.length);
  return <h1 ref={box} className="lk-big" style={{ '--z': size }}>{lines.map((l, i) => <span key={i}>{l}{i < lines.length - 1 ? ' ' : ''}</span>)}</h1>;
}

function Hero({ s }) {
  const { config, look } = s; const h = look.hero; const here = spot('hero');
  const words = heroWords(config, look); const photo = heroPhoto(config, look, s.products); const name = config.businessName;
  const tap = photo?.id !== undefined && photo?.id !== null && s.open ? () => s.open(photo.id) : undefined;
  const go = <button type="button" className="lk-btn" onClick={s.toProducts}>{h.go || 'Shop now'}</button>;

  if (h.t === 'arch' || h.t === 'square') {
    const arch = h.t === 'arch';
    return (
      <Sec {...at(h)} side={h.side} className="lk-top">
        <div className="lk-split">
          <div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div>
          <button type="button" tabIndex={-1} className={arch ? 'lk-arch' : 'lk-square'} onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        </div>
      </Sec>
    );
  }
  if (h.t === 'case') {
    return (
      <section className="lks lk-case" data-wide={photo?.wide || undefined} data-st={here}>
        <div className="lk-casein">
          <Pic photo={photo} name={name} className="lk-casepic" />
          <div className="lkw lk-casew"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
        </div>
      </section>
    );
  }
  if (h.t === 'big') {
    // A long tagline does not fit in letters this size: then the name is big and the line stands under it.
    const long = words.title.length > 34; const big = bigLines(long ? name : words.title);
    const sub = long ? words.title : words.sub;
    return (
      <Sec {...at(h)} className="lk-top lk-bigt">
        <div className="lk-bigrow">
          <Big lines={big.lines} size={big.size} fit={look.made} />
          <button type="button" tabIndex={-1} className="lk-tilt" onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        </div>
        {sub && <p className="lk-lead">{sub}</p>}
        {go}
      </Sec>
    );
  }
  if (h.t === 'side') {
    return (
      <section className="lks lk-side" data-tone={h.tone || undefined} data-side={h.side} data-st={here}>
        <button type="button" tabIndex={-1} className="lk-sidepic" onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        <div className="lkw"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
      </section>
    );
  }
  const pics = heroPhotos(config, look, s.products, h.t === 'box' ? 5 : 3);
  const shot = (p, className) => <button key={p.src} type="button" tabIndex={-1} className={className} onClick={p.id !== undefined && p.id !== null && s.open ? () => s.open(p.id) : undefined} aria-hidden="true"><Pic photo={p} name="" /></button>;
  const say = <div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div>;
  if (h.t === 'petals') {
    return (
      <Sec {...at(h)} deco={h.deco === 'toran' ? '' : h.deco} side={h.side} className="lk-top lk-mela">
        {h.deco === 'toran' && <Toran />}
        <div className="lk-split">{say}<div className="lk-petals"><Petals />{shot(photo || {}, 'lk-round')}</div></div>
      </Sec>
    );
  }
  if (h.t === 'pages') {
    return <section className="lks lk-pages3" data-n={pics.length} data-tone={h.tone || undefined} data-st={here}><div className="lk-p3">{pics.map((p) => shot(p))}</div><div className="lkw">{say}</div></section>;
  }
  if (h.t === 'fan') {
    return <Sec {...at(h)} side={h.side} className="lk-top lk-raat"><div className="lk-fan" data-n={pics.length}>{pics.map((p) => shot(p))}</div>{say}</Sec>;
  }
  if (h.t === 'label') {
    return <Sec {...at(h)} side={h.side} className="lk-top lk-packet"><div className="lk-label"><div className="lk-split">{say}<div className="lk-window">{shot(photo || {}, 'lk-round')}</div></div></div></Sec>;
  }
  if (h.t === 'stitch') {
    return <Sec {...at(h)} deco={h.deco === 'waves' ? '' : h.deco} side={h.side} className="lk-top lk-loom">{h.deco === 'waves' && <Leheriya />}<div className="lk-split">{say}<div className="lk-stitch">{shot(photo || {}, 'lk-cut')}</div></div></Sec>;
  }
  if (h.t === 'box') {
    return <Sec {...at(h)} side={h.side} className="lk-top lk-sweets"><div className="lk-split">{say}<div className="lk-box" data-n={pics.length}>{pics.map((p) => shot(p))}</div></div></Sec>;
  }
  if (h.t === 'words') return <Sec {...at(h)} className="lk-top lk-only">{say}</Sec>;
  if (h.t === 'banner') {
    return <Sec {...at(h)} side={h.side} className="lk-top lk-wide"><div className="lk-banner"><Pic photo={photo} name={name} />{say}</div></Sec>;
  }
  return <Offers s={s} words={words} photo={photo} at={at(h)} />;
}

/* drawings that take the theme's colours */

// Mango leaves and marigolds on a string, as long as the page is wide.
function Toran() {
  const id = useId();
  return (
    <svg className="lk-toran" aria-hidden="true" height="62" width="100%">
      <defs>
        <pattern id={id} width="86" height="62" patternUnits="userSpaceOnUse">
          <path d="M0 7Q43 17 86 7" fill="none" stroke="var(--lk-ac)" strokeWidth="2.5" />
          {[14, 72].map((x) => <path key={x} d={`M${x} 10c-8 12-8 26 0 40 8-14 8-28 0-40z`} fill="#2f8f4e" />)}
          {[30, 56].map((x) => <path key={x} d={`M${x} 12c-7 10-7 22 0 34 7-12 7-24 0-34z`} fill="#47a862" />)}
          <g fill="var(--lk-ac)"><circle cx="43" cy="17" r="8.5" /><circle cx="43" cy="32" r="7" /><circle cx="43" cy="44.5" r="5.5" /></g>
          <g fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.3"><circle cx="43" cy="17" r="4.6" /><circle cx="43" cy="32" r="3.6" /></g>
          <circle cx="0" cy="8" r="6.5" fill="#ffd24a" /><circle cx="86" cy="8" r="6.5" fill="#ffd24a" />
        </pattern>
      </defs>
      <rect width="100%" height="62" fill={`url(#${id})`} />
    </svg>
  );
}

function Petals() {
  return (
    <svg viewBox="-100 -100 200 200" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => <path key={i} transform={`rotate(${i * 15})`} d="M0-99c10 8 10 24 0 33-10-9-10-25 0-33z" fill={i % 2 ? '#ffd24a' : 'var(--lk-ac)'} />)}
    </svg>
  );
}

// Slanted waves of a leheriya dye.
function Leheriya() {
  const id = useId();
  return (
    <svg className="lk-leher" aria-hidden="true" width="100%" height="100%">
      <defs><pattern id={id} width="120" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><path d="M0 13q15-11 30 0t30 0 30 0 30 0" fill="none" stroke="currentColor" strokeWidth="2.2" /></pattern></defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

// Bazaar: three cards. The shop's line, its delivery, its biggest category.
function Offers({ s, words, photo, at: how }) {
  const cats = categoryPhotos(s.config, s.products).filter((c) => c.src && c.src !== photo?.src).sort((a, b) => b.n - a.n);
  const [delivery] = s.facts;
  const Icon = ICON[delivery.icon];
  return (
    <Sec {...how} className="lk-top">
      <div className="lk-of">
        <button type="button" onClick={s.toProducts}><span><Title words={words} className="lk-ofh" />{words.sub && <small>{words.sub}</small>}</span>{photo && <img src={photo.src} alt="" />}</button>
        <button type="button" onClick={s.toProducts}><span><b className="lk-ofh">{delivery.title}</b><small>{delivery.sub}</small></span><i className="lk-ofi"><Icon size={46} strokeWidth={1.6} /></i></button>
        {cats[0] && <button type="button" onClick={() => s.category(cats[0].id)}><span><b className="lk-ofh">{cats[0].label}</b><small>{cats[0].n} {cats[0].n === 1 ? 'product' : 'products'}</small></span><img src={cats[0].src} alt="" loading="lazy" /></button>}
      </div>
    </Sec>
  );
}

/* ── sections ───────────────────────────────────────────────────────────── */

const BY_KIND = 'Shop by category';
function Circles({ s, o, arch, shape }) {
  const cats = categoryPhotos(s.config, s.products);
  if (cats.length < 2) return null;
  return (
    <Sec {...at(o)}>
      <Head>{o.title || BY_KIND}</Head>
      <div className="lk-rail lk-bleed lk-circ" data-arch={arch || undefined} data-shape={shape}>
        {cats.map((c) => <button key={c.id} type="button" onClick={() => s.category(c.id)}><span>{c.src ? <img src={c.src} alt="" loading="lazy" /> : <i>{c.emoji || c.label.charAt(0)}</i>}</span>{c.label}</button>)}
      </div>
    </Sec>
  );
}

function Tiles({ s, o, colour }) {
  const cats = categoryPhotos(s.config, s.products).slice(0, o.n || 8);
  if (cats.length < 2) return null;
  return (
    <Sec {...at(o)}>
      <Head>{o.title || BY_KIND}</Head>
      <div className={colour ? 'lk-tiles lk-colour' : 'lk-tiles'}>
        {cats.map((c) => (
          <button key={c.id} type="button" onClick={() => s.category(c.id)}>
            {!colour && (c.src ? <img src={c.src} alt="" loading="lazy" /> : <span className="lk-nopic">{c.emoji}</span>)}
            <b>{c.label}</b><small>{c.n} {c.n === 1 ? 'product' : 'products'}</small>
            {colour && c.src && <img src={c.src} alt="" loading="lazy" />}
          </button>
        ))}
      </div>
    </Sec>
  );
}

function Loved({ s, o, rail = false, skip = [] }) {
  const items = s.mostLoved.filter((p) => !skip.includes(p.id)).slice(0, o.n || (rail ? 8 : 4));
  if (items.length < 2) return null;
  return <Sec {...at(o)}><Head more="See all" onMore={s.toProducts}>{o.title || 'Most loved'}</Head>{rail ? <Rail items={items} s={s} /> : <Cards items={items} s={s} />}</Sec>;
}

// Four photos of products that are not above already, each with its name and price.
function Wall({ s, o }) {
  const top = new Set(s.mostLoved.slice(0, 4).map((p) => p.id));
  const items = withPhoto(s.products).filter((p) => !top.has(p.id) && !isSoldOut(p)).slice(0, 4);
  if (items.length < 4) return null;
  return (
    <Sec {...at(o)}>
      <div className="lk-wall">
        {items.map((p) => <button key={p.id} type="button" onClick={() => s.open(p.id)}><img src={photoOf(p)} alt={p.name} loading="lazy" /><span><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></span></button>)}
      </div>
    </Sec>
  );
}

// Three photos of an uneven page, the words under each.
function Pages({ s, o }) {
  const seen = new Set([...s.mostLoved.slice(0, 4).map(photoOf), ...heroPhotos(s.config, s.look, s.products, 3).map((p) => p.src)]);
  const items = withPhoto(s.products).filter((p) => !seen.has(photoOf(p)) && !isSoldOut(p)).slice(0, 3);
  if (items.length < 3) return null;
  return <Sec {...at(o)}><div className="lk-uneven">{items.map((p) => <button key={p.id} type="button" onClick={() => s.open(p.id)}><img src={photoOf(p)} alt={p.name} loading="lazy" /><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></button>)}</div></Sec>;
}

function Strip({ s, o }) {
  const items = withPhoto(s.products).slice(4, 14);
  if (items.length < 4) return null;
  return <Sec {...at(o)}><div className="lk-rail lk-bleed lk-strip">{items.map((p) => <button key={p.id} type="button" onClick={() => s.open(p.id)} aria-label={p.name}><img src={photoOf(p)} alt={p.name} loading="lazy" /></button>)}</div></Sec>;
}

// One product, large. Its label is its real sales, or nothing.
function One({ s, o, p, off, tone, title }) {
  if (!p) return null;
  const now = shown(p); const proof = s.salesMap ? proofFor(s.salesMap.get(p.name)) : null; const was = Number(now.mrp) > Number(now.price) ? now.mrp : null;
  const options = hasAnyOptions(p);
  return (
    <Sec {...at(o)} tone={o.tone || tone}>
      <div className="lk-one">
        <button type="button" className="lk-onepic" onClick={() => s.open(p.id)} aria-label={p.name}><img src={photoOf(p)} alt="" loading="lazy" />{off ? <em>{off}% off</em> : null}</button>
        <div className="lk-words">
          {title ? <h2 className="lk-h2">{title}</h2> : proof && <span className="lk-tag">{proof.text}</span>}
          {title ? <h3 className="lk-h3">{p.name}</h3> : <h2 className="lk-h1" data-size={p.name.length <= 26 ? 'l' : 'm'}>{p.name}</h2>}
          {p.description && <p className="lk-lead lk-clamp">{p.description}</p>}
          <p className="lk-price"><b>{formatINR(now.price)}</b>{was && <s>{formatINR(was)}</s>}{was && <span>You save {formatINR(was - now.price)}</span>}</p>
          <div className="lk-btns">
            <button type="button" className="lk-btn" onClick={() => (options ? s.open(p.id) : s.add(p, 1))}>{options ? 'Choose and buy' : 'Add to cart'}</button>
            {!options && <button type="button" className="lk-btn lk-line" onClick={() => s.open(p.id)}>Details</button>}
          </div>
        </div>
      </div>
    </Sec>
  );
}

function Ticker({ s, o }) {
  const facts = [...new Set([...s.facts.map((f) => [f.title, f.icon === 'truck' && f.sub !== 'On every order' ? f.sub.charAt(0).toLowerCase() + f.sub.slice(1) : ''].filter(Boolean).join(' ')), s.config.city ? `From ${s.config.city}` : ''])].filter(Boolean);
  const row = [...facts, ...facts, ...facts];
  return <div className="lk-tick" data-tone={o.tone} data-st={useContext(Mark)}><p className="sr-only">{facts.join(', ')}</p><div aria-hidden="true">{[0, 1].map((k) => <span key={k}>{row.map((f, i) => <i key={i}>{f}</i>)}</span>)}</div></div>;
}

function Facts({ s, o }) {
  if (s.facts.length < 2) return null;
  return (
    <Sec {...at(o)} className="lk-tight">
      <ul className="lk-facts">{s.facts.map((f) => { const I = ICON[f.icon]; return <li key={f.title}>{f.emoji ? <i aria-hidden="true">{f.emoji}</i> : <I size={23} strokeWidth={1.8} />}<span><b>{f.title}</b>{f.sub && <small>{f.sub}</small>}</span></li>; })}</ul>
    </Sec>
  );
}

function Budget({ s, o }) {
  const steps = budgets(s.products);
  if (!steps.length) return null;
  return <Sec {...at(o)}><Head>{o.title || 'Shop by budget'}</Head><div className="lk-bud" data-pill={o.pill || undefined}>{steps.map((n) => <button key={n} type="button" onClick={() => s.under(n)}><b>{formatINR(n)}</b>and below</button>)}</div></Sec>;
}

// Only when real sales say so.
function Top5({ s, o }) {
  const items = s.salesMap?.size ? s.products.filter((p) => !isSoldOut(p)).map((p) => ({ p, n: s.salesMap.get(p.name)?.sold || 0 })).filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 5) : [];
  if (items.length < 5) return null;
  return (
    <Sec {...at(o)} tone={o.tone || 'accent'}>
      <Head>{o.title || 'Five best sellers'}</Head>
      <ol className="lk-top5">
        {items.map(({ p }, i) => {
          const now = shown(p); const qty = qtyOf(s.cart, p.id); const options = hasAnyOptions(p);
          return (
            <li key={p.id}>
              <em>{i + 1}</em>
              <button type="button" className="lk-t5" onClick={() => s.open(p.id)}>{photoOf(p) ? <img src={photoOf(p)} alt="" loading="lazy" /> : <span className="lk-nopic" />}<span><b>{p.name}</b><small>{formatINR(now.price)}{Number(now.mrp) > Number(now.price) && <s>{formatINR(now.mrp)}</s>}</small></span></button>
              {qty > 0 && !options
                ? <span className="lk-qty"><button type="button" onClick={() => s.dec(p.id)} aria-label="One less">−</button><QtyField qty={qty} onSetQty={(n) => s.setQty(p.id, n)} max={unitsLeft(p)} className="lk-qtyin" /><button type="button" onClick={() => s.inc(p.id)} aria-label="One more">+</button></span>
                : <button type="button" className="lk-plus" onClick={() => (options ? s.open(p.id) : s.add(p, 1))} aria-label={`Add ${p.name}`}><Plus size={19} strokeWidth={2.4} /></button>}
            </li>
          );
        })}
      </ol>
    </Sec>
  );
}

function AskBand({ s, o }) {
  if (!s.config.whatsappNumber) return null;
  return (
    <Sec {...at(o)}>
      <div className="lk-ask"><i><MessageCircle size={27} /></i><span><b className="lk-h3">Want to ask something first?</b><small>Send a message, a photo or a voice note.</small></span>
        <a className="lk-btn lk-green" href={s.waLink} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a></div>
    </Sec>
  );
}

const mapLink = (c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.businessName, c.address].filter(Boolean).join(', '))}`;

function Visit({ s, o }) {
  const { address, phone, coverImage } = s.config;
  if (!address) return null;
  const status = getStoreStatus(s.config.hours);
  const pic = heroPhoto(s.config, s.look, s.products)?.src === coverImage ? photoOf(withPhoto(s.products)[1]) : coverImage || photoOf(withPhoto(s.products)[1]);
  return (
    <Sec {...at(o)}>
      <div className="lk-visit" data-plain={pic ? undefined : true}>
        {pic && <img src={pic} alt="" loading="lazy" />}
        <div className="lk-words"><h2 className="lk-h2">{o.title || 'Visit our shop'}</h2>
          <p className="lk-line1"><MapPin size={19} /><span>{address}</span></p>
          {status && <p className="lk-line1"><Store size={19} /><span>{status.label}{status.detail ? `, ${status.detail}` : ''}</span></p>}
          <div className="lk-btns"><a className="lk-btn lk-line" href={mapLink(s.config)} target="_blank" rel="noopener noreferrer"><Navigation size={16} />Show the way</a>{phone && <a className="lk-btn lk-line" href={`tel:${phone}`}><Phone size={16} />Call</a>}</div>
        </div>
      </div>
    </Sec>
  );
}

/* sections only Studio themes use */

// What costs less than its own MRP today, the biggest cut first.
function Deals({ s, o }) {
  const cut = (p) => { const now = Number(p.price) || 0, mrp = Number(p.mrp) || 0; return now > 0 && mrp > now ? (mrp - now) / mrp : 0; };
  const items = s.products.filter((p) => !isSoldOut(p) && cut(p) >= 0.05 && cut(p) < 0.95).sort((a, b) => cut(b) - cut(a)).slice(0, o.n || 8);
  if (items.length < 2) return null;
  return <Sec {...at(o)}><Head more="See all" onMore={s.toProducts}>{o.title || 'Lower prices now'}</Head><Rail items={items} s={s} /></Sec>;
}

// The biggest categories, each with a row of its own.
const bigCats = (s) => categoryPhotos(s.config, s.products).sort((a, b) => b.n - a.n);
function Rows({ s, o }) {
  const inside = (c) => s.products.filter((p) => p.category === c.id && !isSoldOut(p)).slice(0, 8);
  return bigCats(s).map((c) => ({ c, items: inside(c) })).filter((x) => x.items.length > 1).slice(0, o.n || 3)
    .map(({ c, items }) => <Sec key={c.id} {...at(o)}><Head more="See all" onMore={() => s.category(c.id)}>{c.label}</Head><Rail items={items} s={s} /></Sec>);
}

function Pair({ s, o }) {
  const cats = bigCats(s).filter((c) => c.src).slice(0, 2);
  if (cats.length < 2) return null;
  return <Sec {...at(o)}><div className="lk-pair">{cats.map((c) => <button key={c.id} type="button" onClick={() => s.category(c.id)}><img src={c.src} alt="" loading="lazy" /><span><b>{c.label}</b><small>{c.n} {c.n === 1 ? 'product' : 'products'}</small></span></button>)}</div></Sec>;
}

// A photo from edge to edge, not the one at the top again.
function Band({ s, o }) {
  const here = useContext(Mark); const top = heroPhoto(s.config, s.look, s.products)?.src;
  const src = [s.config.coverImage, ...withPhoto(s.products).map(photoOf)].find((x) => x && x !== top);
  if (!src) return null;
  return (
    <section className="lks lk-band" data-tone={o.tone} data-edge={o.edge} data-st={here}><img src={src} alt="" loading="lazy" />
      <div className="lkw"><div className="lk-words"><h2 className="lk-h2">{o.title || s.config.tagline || s.config.businessName}</h2><button type="button" className="lk-btn" onClick={s.toProducts}>See all products</button></div></div></section>
  );
}

const Say = ({ s, o }) => <Sec {...at(o)} className="lk-say"><p className="lk-h1" data-size="m">{o.title || s.config.tagline || s.config.businessName}</p></Sec>;
const Line = ({ o }) => <div className="lk-hr" data-k={o.k} data-tone={o.tone} data-st={useContext(Mark)} aria-hidden="true" />;

/* ── what comes before and after the product list ───────────────────────── */

const withFacts = (s) => ({ ...s, facts: shopFacts(s.config, { payOnline: onlineOnly(s.config.payments) }) });

// "Most loved" and the product that stands alone never show the same one twice.
const star = (s) => s.mostLoved.find((p) => photoOf(p));

// A theme's page is a list of these (top, after, short in looks.mjs): a name, or what
// Studio set for it: { t, title, n, tone, edge, deco } (src/looks/design.mjs).
const PARTS = {
  circles: (s, o) => <Circles s={s} o={o} />, arches: (s, o) => <Circles s={s} o={o} arch />, swatches: (s, o) => <Circles s={s} o={o} shape="cut" />, diamonds: (s, o) => <Circles s={s} o={o} shape="diamond" />,
  tiles: (s, o) => <Tiles s={s} o={o} />, colour: (s, o) => <Tiles s={s} o={o} colour />,
  loved: (s, o) => <Loved s={s} o={o} />, rail: (s, o) => <Loved s={s} o={o} rail skip={[s.lone?.id ?? s.save?.p.id]} />,
  star: (s, o) => <One s={s} o={o} p={s.lone} tone={s.look.dark ? 'soft' : 'dark'} />, saving: (s, o) => s.save && <One s={s} o={o} p={s.save.p} off={s.save.off} tone="soft" title={o.title || 'Biggest saving today'} />,
  wall: (s, o) => <Wall s={s} o={o} />, strip: (s, o) => <Strip s={s} o={o} />, pages: (s, o) => <Pages s={s} o={o} />, ticker: (s, o) => <Ticker s={s} o={o} />, facts: (s, o) => <Facts s={s} o={o} />, budget: (s, o) => <Budget s={s} o={o} />, top5: (s, o) => <Top5 s={s} o={o} />,
  ask: (s, o) => <AskBand s={s} o={o} />, visit: (s, o) => <Visit s={s} o={o} />,
  deals: (s, o) => <Deals s={s} o={o} />, rows: (s, o) => <Rows s={s} o={o} />, pair: (s, o) => <Pair s={s} o={o} />, band: (s, o) => <Band s={s} o={o} />, say: (s, o) => <Say s={s} o={o} />, line: (s, o) => <Line o={o} />,
};
const part = (x) => (typeof x === 'string' ? { t: x } : x);
const draw = (given, s, where) => given.map(part).map((o, i) => <Mark.Provider key={`${o.t}${i}`} value={spot(`${where}:${i}`)}>{PARTS[o.t](s, o)}</Mark.Provider>);

export function LookTop({ s: given, sale = null, short = false }) {
  const { top, short: few } = given.look; const list = short ? few : top; const has = (t) => list.some((x) => part(x).t === t);
  const after = !short && given.look.made ? given.look.after : []; const any = (t) => has(t) || after.some((x) => x.t === t);
  const s = { ...withFacts(given), lone: any('star') ? star(given) : null, save: any('saving') ? biggestSaving(given.products) : null };
  return <><Mark.Provider value={spot('hero')}><Hero s={s} /></Mark.Provider>{sale && !short && <div className="lk-sale">{sale}</div>}{draw(list, s, 'top')}</>;
}

/** The product list's own section: its title, the categories, and the list (children). */
export function LookProducts({ s, children }) {
  const { categories = [] } = s.config; const cats = categories.filter((c) => c.id !== 'all'); const now = cats.find((c) => c.id === s.active);
  return (
    <Mark.Provider value={spot('products')}><Sec id="products" className="lk-all">
      <Head>{now ? now.label : s.max ? `${formatINR(s.max)} and below` : s.look.list || 'All products'}</Head>
      {(cats.length > 1 || s.max) && (
        <div className="lk-rail lk-bleed lk-chips">
          {s.max ? <button type="button" aria-pressed="true" onClick={() => s.under(null)}>{formatINR(s.max)} and below<X size={15} /></button> : null}
          <button type="button" aria-pressed={!now && !s.max} onClick={() => { s.under(null); s.category('all'); }}>All</button>
          {cats.map((c) => <button key={c.id} type="button" aria-pressed={now?.id === c.id} onClick={() => s.category(c.id)}>{c.label}</button>)}
        </div>
      )}
      {children}
    </Sec></Mark.Provider>
  );
}

export const LookAfter = ({ s }) => draw(s.look.after, { ...withFacts(s), lone: star(s), save: biggestSaving(s.products) }, 'after');

/* ── footer ─────────────────────────────────────────────────────────────── */

function CopyLine({ label, value }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return undefined; const t = setTimeout(() => setDone(false), 1500); return () => clearTimeout(t); }, [done]);
  return <li><span>{label}</span><b>{value}</b><button type="button" onClick={() => navigator.clipboard?.writeText(value).then(() => setDone(true))} aria-label={`Copy ${label}`}>{done ? <Check size={14} /> : <Copy size={14} />}</button></li>;
}

export function LookFooter({ config, look, onCategory, onAll }) {
  const { businessName: name, tagline, phone, address, gst, upi, bank, slug } = config;
  const cats = (config.categories || []).filter((c) => c.id !== 'all').slice(0, 6);
  const wa = whatsappLink(config.whatsappNumber, name, config.waMessage);
  const pay = [...(isValidUpiVpa(upi) ? [['UPI ID', upi]] : []), ...(bank?.accountNumber ? [['Name', bank.accountName], ['Account', bank.accountNumber], ['IFSC', bank.ifsc], ['Bank', bank.bankName]].filter(([, v]) => v) : [])];
  const links = <nav aria-label="Shop"><button type="button" onClick={onAll}>All products</button>{cats.map((c) => <button key={c.id} type="button" onClick={() => onCategory?.(c.id)}>{c.label}</button>)}</nav>;
  const reach = (
    <div className="lkf-reach">
      {address && <p><MapPin size={17} /><span>{address}</span></p>}
      {phone && <p><Phone size={17} /><a href={`tel:${phone}`}>{phone}</a></p>}
      {config.whatsappNumber && <p><MessageCircle size={17} /><a href={wa} target="_blank" rel="noopener noreferrer">Questions? Chat on WhatsApp</a></p>}
      {gst && <p className="lkf-gst">GST {gst}</p>}
    </div>
  );
  const money = pay.length > 0 && <div className="lkf-pay"><h3>Payment details</h3><ul>{pay.map(([l, v]) => <CopyLine key={l} label={l} value={String(v)} />)}</ul></div>;
  const [rating, setRating] = useState(null);
  useEffect(() => {
    if (!slug) return undefined;
    let alive = true;
    fetchReviews(slug).then((r) => { if (alive) setRating(reviewStats(r)); }).catch(() => {});
    return () => { alive = false; };
  }, [slug]);
  const stars = rating?.count > 0 && <p className="lkf-stars"><Star size={16} fill="currentColor" />{rating.avg} from {rating.count} {rating.count === 1 ? 'review' : 'reviews'}</p>;
  const first = (name || '').split(' ')[0]; const big = first.length >= 4 && first.length <= 11 ? first : name;
  const end = useFit(Boolean(look.made) && look.footer === 'bigname', big.length);

  return (
    <footer className={`lks lkf lkf-${look.footer}`} data-tone={look.foot || (look.footer === 'bigname' ? 'dark' : undefined)} data-st={spot('footer')}>
      <div className="lkw">
        {look.footer === 'simple' ? (
          <div className="lkf-mid"><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}{links}{reach}{money}</div>
        ) : (
          <div className="lkf-cols" data-n={money ? 4 : 3}><div><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}</div>{links}{reach}{money}</div>
        )}
        {look.footer === 'bigname' && <p ref={end} className="lkf-big" aria-hidden="true" style={{ '--n': Math.max(4, big.length) }}>{look.made ? <span>{big}</span> : big}</p>}
        <div className="lkf-end">
          <span>© {new Date().getFullYear()} {name}</span>
          <span><a href={pocketlinkPath('/terms')} target="_blank" rel="noopener noreferrer">Terms</a><a href={pocketlinkPath('/privacy')} target="_blank" rel="noopener noreferrer">Privacy</a>{slug && <a href={managePath(slug)}>Manage</a>}</span>
        </div>
        {showBrandBadge(effectivePlan(config)) && <p className="lkf-made"><a href="https://www.pocketlink.store" target="_blank" rel="noopener noreferrer">Made with PocketLink<ArrowRight size={13} /></a></p>}
      </div>
    </footer>
  );
}
