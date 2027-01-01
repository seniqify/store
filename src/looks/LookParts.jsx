import { useEffect, useRef, useState } from 'react';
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
import { managePath, pocketlinkPath } from '../utils/storeUrls';
import { bigLines, biggestSaving, budgets, categoryPhotos, heroPhoto, heroWords, photoOf, shopFacts, withPhoto } from './looks.mjs';
import './looks.css';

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

function Sec({ tone = '', edge = '', pat = false, id, className = '', children }) {
  return (
    <section id={id} className={['lks', className].join(' ')} data-tone={tone || undefined} data-edge={edge || undefined}>
      {pat && <span className="lk-pat" aria-hidden="true" />}
      <div className="lkw">{children}</div>
    </section>
  );
}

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
  const over = look.header === 'split';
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
    <header ref={ref} className={`lks lkh lkh-${look.header}`} data-over={over || undefined} data-solid={(over && solid) || undefined} data-still={still || undefined}>
      <div className="lkh-ann">
        {status && <span className="lkh-open" data-open={status.open || undefined}>{status.label}</span>}
        <span className="lkh-say">{promoText || (delivery.sub ? `${delivery.title} ${delivery.sub.charAt(0).toLowerCase()}${delivery.sub.slice(1)}` : delivery.title)}</span>
      </div>
      <div className="lkh-bar">
        <div className="lkw lkh-row">
          {(look.header === 'centre' || over) && <><div className="lkh-side"><span className="lkh-ph">{find}</span><span className="lkh-dk">{nav(3)}</span></div>{brand}<div className="lkh-side lkh-end"><span className="lkh-dk">{find}</span><span className="lkh-dk">{chat}</span>{bag}</div></>}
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

function Hero({ s }) {
  const { config, look } = s;
  const words = heroWords(config, look); const photo = heroPhoto(config, look, s.products); const name = config.businessName;
  const tap = photo?.id !== undefined && photo?.id !== null && s.open ? () => s.open(photo.id) : undefined;
  const go = <button type="button" className="lk-btn" onClick={s.toProducts}>{look.id === 'vitrine' ? 'Enter the shop' : look.id === 'mul' ? 'See everything' : 'Shop now'}</button>;

  if (look.id === 'paithani' || look.id === 'mul') {
    const arch = look.id === 'paithani';
    return (
      <Sec tone={arch ? 'brand' : 'soft'} edge={arch ? 'bottom' : ''} pat={arch} className="lk-top">
        <div className="lk-split">
          <div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div>
          <button type="button" tabIndex={-1} className={arch ? 'lk-arch' : 'lk-square'} onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        </div>
      </Sec>
    );
  }
  if (look.id === 'vitrine') {
    return (
      <section className="lks lk-case" data-wide={photo?.wide || undefined}>
        <div className="lk-casein">
          <Pic photo={photo} name={name} className="lk-casepic" />
          <div className="lkw lk-casew"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
        </div>
      </section>
    );
  }
  if (look.id === 'sprint') {
    // A long tagline does not fit in letters this size: then the name is big and the line stands under it.
    const long = words.title.length > 34; const big = bigLines(long ? name : words.title);
    const sub = long ? words.title : words.sub;
    return (
      <Sec className="lk-top lk-bigt">
        <div className="lk-bigrow">
          <h1 className="lk-big" style={{ '--z': big.size }}>{big.lines.map((l, i) => <span key={i}>{l}{i < big.lines.length - 1 ? ' ' : ''}</span>)}</h1>
          <button type="button" tabIndex={-1} className="lk-tilt" onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        </div>
        {sub && <p className="lk-lead">{sub}</p>}
        {go}
      </Sec>
    );
  }
  if (look.id === 'circuit') {
    return (
      <section className="lks lk-side" data-tone="soft">
        <button type="button" tabIndex={-1} className="lk-sidepic" onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        <div className="lkw"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
      </section>
    );
  }
  return <Offers s={s} words={words} photo={photo} />;
}

// Bazaar: three cards. The shop's line, its delivery, its biggest category.
function Offers({ s, words, photo }) {
  const cats = categoryPhotos(s.config, s.products).filter((c) => c.src && c.src !== photo?.src).sort((a, b) => b.n - a.n);
  const [delivery] = s.facts;
  const Icon = ICON[delivery.icon];
  return (
    <Sec className="lk-top">
      <div className="lk-of">
        <button type="button" onClick={s.toProducts}><span><Title words={words} className="lk-ofh" />{words.sub && <small>{words.sub}</small>}</span>{photo && <img src={photo.src} alt="" />}</button>
        <button type="button" onClick={s.toProducts}><span><b className="lk-ofh">{delivery.title}</b><small>{delivery.sub}</small></span><i className="lk-ofi"><Icon size={46} strokeWidth={1.6} /></i></button>
        {cats[0] && <button type="button" onClick={() => s.category(cats[0].id)}><span><b className="lk-ofh">{cats[0].label}</b><small>{cats[0].n} {cats[0].n === 1 ? 'product' : 'products'}</small></span><img src={cats[0].src} alt="" loading="lazy" /></button>}
      </div>
    </Sec>
  );
}

/* ── sections ───────────────────────────────────────────────────────────── */

function Circles({ s, arch }) {
  const cats = categoryPhotos(s.config, s.products);
  if (cats.length < 2) return null;
  return (
    <Sec>
      <Head>Shop by category</Head>
      <div className="lk-rail lk-bleed lk-circ" data-arch={arch || undefined}>
        {cats.map((c) => <button key={c.id} type="button" onClick={() => s.category(c.id)}><span>{c.src ? <img src={c.src} alt="" loading="lazy" /> : <i>{c.emoji || c.label.charAt(0)}</i>}</span>{c.label}</button>)}
      </div>
    </Sec>
  );
}

function Tiles({ s, colour }) {
  const cats = categoryPhotos(s.config, s.products).slice(0, 8);
  if (cats.length < 2) return null;
  return (
    <Sec>
      <Head>Shop by category</Head>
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

function Loved({ s, rail = false, n = 4, title = 'Most loved', skip = [] }) {
  const items = s.mostLoved.filter((p) => !skip.includes(p.id)).slice(0, rail ? 8 : n);
  if (items.length < 2) return null;
  return <Sec><Head more="See all" onMore={s.toProducts}>{title}</Head>{rail ? <Rail items={items} s={s} /> : <Cards items={items} s={s} />}</Sec>;
}

// Four photos of products that are not above already, each with its name and price.
function Wall({ s }) {
  const top = new Set(s.mostLoved.slice(0, 4).map((p) => p.id));
  const items = withPhoto(s.products).filter((p) => !top.has(p.id) && !isSoldOut(p)).slice(0, 4);
  if (items.length < 4) return null;
  return (
    <Sec>
      <div className="lk-wall">
        {items.map((p) => <button key={p.id} type="button" onClick={() => s.open(p.id)}><img src={photoOf(p)} alt={p.name} loading="lazy" /><span><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></span></button>)}
      </div>
    </Sec>
  );
}

function Strip({ s }) {
  const items = withPhoto(s.products).slice(4, 14);
  if (items.length < 4) return null;
  return <Sec><div className="lk-rail lk-bleed lk-strip">{items.map((p) => <button key={p.id} type="button" onClick={() => s.open(p.id)} aria-label={p.name}><img src={photoOf(p)} alt={p.name} loading="lazy" /></button>)}</div></Sec>;
}

// One product, large. Its label is its real sales, or nothing.
function One({ s, p, off, tone, title }) {
  if (!p) return null;
  const now = shown(p); const proof = s.salesMap ? proofFor(s.salesMap.get(p.name)) : null; const was = Number(now.mrp) > Number(now.price) ? now.mrp : null;
  const options = hasAnyOptions(p);
  return (
    <Sec tone={tone}>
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

function Ticker({ s }) {
  const facts = [...new Set([...s.facts.map((f) => [f.title, f.icon === 'truck' && f.sub !== 'On every order' ? f.sub.charAt(0).toLowerCase() + f.sub.slice(1) : ''].filter(Boolean).join(' ')), s.config.city ? `From ${s.config.city}` : ''])].filter(Boolean);
  const row = [...facts, ...facts, ...facts];
  return <div className="lk-tick"><p className="sr-only">{facts.join(', ')}</p><div aria-hidden="true">{[0, 1].map((k) => <span key={k}>{row.map((f, i) => <i key={i}>{f}</i>)}</span>)}</div></div>;
}

function Facts({ s }) {
  if (s.facts.length < 2) return null;
  return (
    <Sec className="lk-tight">
      <ul className="lk-facts">{s.facts.map((f) => { const I = ICON[f.icon]; return <li key={f.title}>{f.emoji ? <i aria-hidden="true">{f.emoji}</i> : <I size={23} strokeWidth={1.8} />}<span><b>{f.title}</b>{f.sub && <small>{f.sub}</small>}</span></li>; })}</ul>
    </Sec>
  );
}

function Budget({ s }) {
  const steps = budgets(s.products);
  if (!steps.length) return null;
  return <Sec><Head>Shop by budget</Head><div className="lk-bud">{steps.map((n) => <button key={n} type="button" onClick={() => s.under(n)}><b>{formatINR(n)}</b>and below</button>)}</div></Sec>;
}

// Only when real sales say so.
function Top5({ s }) {
  const items = s.salesMap?.size ? s.products.filter((p) => !isSoldOut(p)).map((p) => ({ p, n: s.salesMap.get(p.name)?.sold || 0 })).filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 5) : [];
  if (items.length < 5) return null;
  return (
    <Sec tone="accent">
      <Head>Five best sellers</Head>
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

function AskBand({ s }) {
  if (!s.config.whatsappNumber) return null;
  return (
    <Sec>
      <div className="lk-ask"><i><MessageCircle size={27} /></i><span><b className="lk-h3">Want to ask something first?</b><small>Send a message, a photo or a voice note.</small></span>
        <a className="lk-btn lk-green" href={s.waLink} target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a></div>
    </Sec>
  );
}

const mapLink = (c) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([c.businessName, c.address].filter(Boolean).join(', '))}`;

function Visit({ s }) {
  const { address, phone, coverImage } = s.config;
  if (!address) return null;
  const status = getStoreStatus(s.config.hours);
  const pic = heroPhoto(s.config, s.look, s.products)?.src === coverImage ? photoOf(withPhoto(s.products)[1]) : coverImage || photoOf(withPhoto(s.products)[1]);
  return (
    <Sec>
      <div className="lk-visit" data-plain={pic ? undefined : true}>
        {pic && <img src={pic} alt="" loading="lazy" />}
        <div className="lk-words"><h2 className="lk-h2">Visit our shop</h2>
          <p className="lk-line1"><MapPin size={19} /><span>{address}</span></p>
          {status && <p className="lk-line1"><Store size={19} /><span>{status.label}{status.detail ? `, ${status.detail}` : ''}</span></p>}
          <div className="lk-btns"><a className="lk-btn lk-line" href={mapLink(s.config)} target="_blank" rel="noopener noreferrer"><Navigation size={16} />Show the way</a>{phone && <a className="lk-btn lk-line" href={`tel:${phone}`}><Phone size={16} />Call</a>}</div>
        </div>
      </div>
    </Sec>
  );
}

/* ── what comes before and after the product list ───────────────────────── */

const withFacts = (s) => ({ ...s, facts: shopFacts(s.config, { payOnline: onlineOnly(s.config.payments) }) });

// "Most loved" and the product that stands alone never show the same one twice.
const star = (s) => s.mostLoved.find((p) => photoOf(p));

export function LookTop({ s: given, sale = null, short = false }) {
  const s = withFacts(given); const { id } = s.look; const lone = star(s); const save = id === 'circuit' ? biggestSaving(s.products) : null;
  const first = { paithani: <Circles s={s} />, mul: <Circles s={s} arch />, circuit: <Facts s={s} />, bazaar: <Tiles s={s} colour />, sprint: <Ticker s={s} />, vitrine: null }[id];
  if (short) return <><Hero s={s} />{first}{id !== 'bazaar' && <Loved s={s} rail={id === 'sprint' || id === 'circuit'} />}</>;
  return (
    <>
      <Hero s={s} />
      {sale && <div className="lk-sale">{sale}</div>}
      {first}
      {id === 'paithani' && <><Loved s={s} /><Wall s={s} /></>}
      {id === 'vitrine' && <><Loved s={s} /><Strip s={s} /></>}
      {id === 'mul' && <Loved s={s} />}
      {id === 'sprint' && <><Loved s={s} rail skip={[lone?.id]} /><One s={s} p={lone} tone="dark" /></>}
      {id === 'circuit' && <><Tiles s={s} /><Loved s={s} rail skip={[save?.p.id]} />{save && <One s={s} p={save.p} off={save.off} tone="soft" title="Biggest saving today" />}</>}
      {id === 'bazaar' && <Budget s={s} />}
    </>
  );
}

/** The product list's own section: its title, the categories, and the list (children). */
export function LookProducts({ s, children }) {
  const { categories = [] } = s.config; const cats = categories.filter((c) => c.id !== 'all'); const now = cats.find((c) => c.id === s.active);
  return (
    <Sec id="products" className="lk-all">
      <Head>{now ? now.label : s.max ? `${formatINR(s.max)} and below` : s.look.id === 'bazaar' ? 'Everyday needs' : 'All products'}</Head>
      {(cats.length > 1 || s.max) && (
        <div className="lk-rail lk-bleed lk-chips">
          {s.max ? <button type="button" aria-pressed="true" onClick={() => s.under(null)}>{formatINR(s.max)} and below<X size={15} /></button> : null}
          <button type="button" aria-pressed={!now && !s.max} onClick={() => { s.under(null); s.category('all'); }}>All</button>
          {cats.map((c) => <button key={c.id} type="button" aria-pressed={now?.id === c.id} onClick={() => s.category(c.id)}>{c.label}</button>)}
        </div>
      )}
      {children}
    </Sec>
  );
}

export function LookAfter({ s: given }) {
  const s = withFacts(given); const { id } = s.look;
  return (
    <>
      {id === 'paithani' && <Facts s={s} />}
      {id === 'mul' && <><Facts s={s} /><Visit s={s} /></>}
      {id === 'vitrine' && <Visit s={s} />}
      {id === 'sprint' && <AskBand s={s} />}
      {id === 'bazaar' && <><Top5 s={s} /><AskBand s={s} /></>}
      {id === 'circuit' && <AskBand s={s} />}
    </>
  );
}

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

  return (
    <footer className={`lks lkf lkf-${look.footer}`} data-tone={look.footer === 'bigname' ? 'dark' : undefined}>
      <div className="lkw">
        {look.footer === 'simple' ? (
          <div className="lkf-mid"><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}{links}{reach}{money}</div>
        ) : (
          <div className="lkf-cols" data-n={money ? 4 : 3}><div><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}</div>{links}{reach}{money}</div>
        )}
        {look.footer === 'bigname' && <p className="lkf-big" aria-hidden="true" style={{ '--n': Math.max(4, big.length) }}>{big}</p>}
        <div className="lkf-end">
          <span>© {new Date().getFullYear()} {name}</span>
          <span><a href={pocketlinkPath('/terms')} target="_blank" rel="noopener noreferrer">Terms</a><a href={pocketlinkPath('/privacy')} target="_blank" rel="noopener noreferrer">Privacy</a>{slug && <a href={managePath(slug)}>Manage</a>}</span>
        </div>
        {showBrandBadge(effectivePlan(config)) && <p className="lkf-made"><a href="https://www.pocketlink.store" target="_blank" rel="noopener noreferrer">Made with PocketLink<ArrowRight size={13} /></a></p>}
      </div>
    </footer>
  );
}
