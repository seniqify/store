import { Fragment, useContext, useEffect, useRef, useState } from 'react';
import { MapPin, MessageCircle, Navigation, Phone, Plus, Search, ShoppingBag, Store, X } from 'lucide-react';
import QtyField from '../components/cart/QtyField';
import { formatINR } from '../utils/currency';
import { proofFor } from '../utils/salesService';
import { isSoldOut, unitsLeft } from '../utils/stockCount';
import { getStoreStatus } from '../utils/storeHours';
import { onlineOnly } from '../utils/codChoice';
import { whatsappLink } from '../utils/theme';
import { isValidUpiVpa } from '../utils/upiLink';
import { Cards, Go, Head, Leheriya, Petals, Rail, Sec, Shell, Toran } from './Sec.jsx';
import { at, Here, ICON, mapLink, Mark, opening, photoAt, qtyOf, shown, spot, withOptions } from './kit.js';
import { More } from './MoreParts.jsx';
import { BigName, EndLines, Money, Rating } from './Ends.jsx';
import { useFit } from './useFit.js';
import { OwnFooter, OwnHeader } from './Pieces.jsx';
import { isNow } from './live.js';
import { Bars } from './Blocks.jsx';
import { Bento, isTop, Shelf, Top, Tray, Zari } from './Tops.jsx';
import { bigLines, biggestSaving, budgets, categoryPhotos, heroPhoto, heroPhotos, heroWords, photoOf, shopFacts, underHeader, withPhoto } from './looks.mjs';
import './looks.css';
import './more.css';
import './own.css';
import './build.css';
import './pieces.css';
import './premium.css';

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

/* ── header ─────────────────────────────────────────────────────────────── */

export function LookHeader(props) {
  const { config, look, onCategory, onAll } = props; const own = look.hd ? <OwnHeader {...props} /> : <ReadyHeader {...props} />; if (!look.ba) return own;
  const s = { config, look, products: config.products || [], category: onCategory, toProducts: onAll };
  return <><Bars list={look.ba} s={s} />{own}<Bars list={look.ba} place="under" s={s} /></>;
}
function ReadyHeader({ config, look, cartCount = 0, onCart, onSearch, onCategory, onAll, still = false }) {
  const { businessName: name, logo, logoEmoji, promoText } = config;
  const ref = useRef(null);
  const [solid, setSolid] = useState(false);
  const [, tick] = useState(0);
  // See-through over a top that is a photo from edge to edge.
  const under = look.header === 'split' && underHeader(look, isNow); const over = Boolean(under) && !under.flat && (look.hero.t === 'none' || ['case', 'pages'].includes(look.hero.t));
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

function Big({ lines, size, fit }) {
  const box = useFit(fit, lines.length);
  return <h1 ref={box} className="lk-big" style={{ '--z': size }}>{lines.map((l, i) => <span key={i}>{l}{i < lines.length - 1 ? ' ' : ''}</span>)}</h1>;
}

function Hero({ s }) {
  const { config, look } = s; const h = look.hero;
  const words = heroWords(config, look); const photo = heroPhoto(config, look, s.products); const name = config.businessName;
  // The first section opens the page: what the page is about is still there, for who cannot see it and for a search.
  if (h.t === 'none') return <h1 className="sr-only">{words.title}</h1>;
  const tap = photo?.id !== undefined && photo?.id !== null && s.open ? () => s.open(photo.id) : undefined;
  const go = <Go to={h.to} sure className="lk-btn">{h.go}</Go>;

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
      <Shell b={h.b} className="lk-case" data-wide={photo?.wide || undefined}>
        <div className="lk-casein">
          <Pic photo={photo} name={name} className="lk-casepic" />
          <div className="lkw lk-casew"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
        </div>
      </Shell>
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
      <Shell tone={h.tone} side={h.side} b={h.b} className="lk-side">
        <button type="button" tabIndex={-1} className="lk-sidepic" onClick={tap} aria-hidden="true"><Pic photo={photo} name="" /></button>
        <div className="lkw"><div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div></div>
      </Shell>
    );
  }
  const pics = heroPhotos(config, look, s.products, h.t === 'box' ? 5 : 3);
  const shot = (p, className) => <button key={p.src} type="button" tabIndex={-1} className={className} onClick={p.id !== undefined && p.id !== null && s.open ? () => s.open(p.id) : undefined} aria-hidden="true"><Pic photo={p} name="" /></button>;
  const say = <div className="lk-words"><Title words={words} />{words.sub && <p className="lk-lead">{words.sub}</p>}{go}</div>;
  if (isTop(h.t)) return <Top s={s} h={h} photo={photo} say={say} />;
  if (h.t === 'petals') {
    return (
      <Sec {...at(h)} deco={h.deco === 'toran' ? '' : h.deco} side={h.side} className="lk-top lk-mela">
        {h.deco === 'toran' && <Toran />}
        <div className="lk-split">{say}<div className="lk-petals"><Petals />{shot(photo || {}, 'lk-round')}</div></div>
      </Sec>
    );
  }
  if (h.t === 'pages') {
    return <Shell tone={h.tone} b={h.b} className="lk-pages3" data-n={pics.length}><div className="lk-p3">{pics.map((p) => shot(p))}</div><div className="lkw">{say}</div></Shell>;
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
        {items.map((p) => <button key={p.id} type="button" {...opening(s, p)}><img src={photoOf(p)} alt={p.name} loading="lazy" /><span><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></span></button>)}
      </div>
    </Sec>
  );
}

// Three photos of an uneven page, the words under each.
function Pages({ s, o }) {
  const seen = new Set([...s.mostLoved.slice(0, 4).map(photoOf), ...heroPhotos(s.config, s.look, s.products, 3).map((p) => p.src)]);
  const items = withPhoto(s.products).filter((p) => !seen.has(photoOf(p)) && !isSoldOut(p)).slice(0, 3);
  if (items.length < 3) return null;
  return <Sec {...at(o)}><div className="lk-uneven">{items.map((p) => <button key={p.id} type="button" {...opening(s, p)}><img src={photoOf(p)} alt={p.name} loading="lazy" /><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></button>)}</div></Sec>;
}

function Strip({ s, o }) {
  const items = withPhoto(s.products).slice(4, 14);
  if (items.length < 4) return null;
  return <Sec {...at(o)}><div className="lk-rail lk-bleed lk-strip">{items.map((p) => <button key={p.id} type="button" {...opening(s, p)} aria-label={p.name}><img src={photoOf(p)} alt={p.name} loading="lazy" /></button>)}</div></Sec>;
}

// One product, large. Its label is its real sales, or nothing.
function One({ s, o, p, off, tone, title }) {
  if (!p) return null;
  const now = shown(p); const proof = s.salesMap ? proofFor(s.salesMap.get(p.name)) : null; const was = Number(now.mrp) > Number(now.price) ? now.mrp : null;
  const options = withOptions(p);
  return (
    <Sec {...at(o)} tone={o.tone || tone}>
      <div className="lk-one">
        <button type="button" className="lk-onepic" {...opening(s, p)} aria-label={p.name}><img src={photoOf(p)} alt="" loading="lazy" />{off ? <em>{off}% off</em> : null}</button>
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
  return <div className="lk-tick" data-tone={o.tone} data-on={o.b?.on} data-st={useContext(Mark)}><p className="sr-only">{facts.join(', ')}</p><div aria-hidden="true">{[0, 1].map((k) => <span key={k}>{row.map((f, i) => <i key={i}>{f}</i>)}</span>)}</div></div>;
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
          const now = shown(p); const qty = qtyOf(s.cart, p.id); const options = withOptions(p);
          return (
            <li key={p.id}>
              <em>{i + 1}</em>
              <button type="button" className="lk-t5" {...opening(s, p)}>{photoOf(p) ? <img src={photoOf(p)} alt="" loading="lazy" /> : <span className="lk-nopic" />}<span><b>{p.name}</b><small>{formatINR(now.price)}{Number(now.mrp) > Number(now.price) && <s>{formatINR(now.mrp)}</s>}</small></span></button>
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
  const top = heroPhoto(s.config, s.look, s.products)?.src;
  const src = photoAt(o.src, s)?.src || [s.config.coverImage, ...withPhoto(s.products).map(photoOf)].find((x) => x && x !== top);
  if (!src) return null;
  return (
    <Shell tone={o.tone} edge={o.edge} b={o.b} className="lk-band"><img src={src} alt="" loading="lazy" />
      <div className="lkw"><div className="lk-words"><h2 className="lk-h2">{o.title || s.config.tagline || s.config.businessName}</h2><Go to={o.to} sure className="lk-btn">{o.go || (o.to ? null : 'See all products')}</Go></div></div></Shell>
  );
}

const Say = ({ s, o }) => <Sec {...at(o)} className="lk-say"><p className="lk-h1" data-size="m">{o.title || s.config.tagline || s.config.businessName}</p></Sec>;
const Line = ({ o }) => <div className="lk-hr" data-k={o.k} data-tone={o.tone} data-on={o.b?.on} data-st={useContext(Mark)} aria-hidden="true">{o.k === 'zari' && <Zari />}</div>;

/* ── what comes before and after the product list ───────────────────────── */

const withFacts = (s) => ({ ...s, facts: shopFacts(s.config, { payOnline: onlineOnly(s.config.payments) }) });

// "Most loved" and the product that stands alone never show the same one twice.
const star = (s) => { const all = s.mostLoved.filter((p) => photoOf(p)); const top = s.look.premium && heroPhoto(s.config, s.look, s.products)?.src; return all.find((p) => photoOf(p) !== top) || all[0]; };

// A theme's page is a list of these (top, after, short in looks.mjs): a name, or what
// Studio set for it: { t, title, n, tone, edge, deco } (src/looks/design.mjs). The ones not here are in MoreParts.jsx.
const PARTS = {
  circles: (s, o) => <Circles s={s} o={o} />, arches: (s, o) => <Circles s={s} o={o} arch />, swatches: (s, o) => <Circles s={s} o={o} shape="cut" />, diamonds: (s, o) => <Circles s={s} o={o} shape="diamond" />,
  tiles: (s, o) => <Tiles s={s} o={o} />, colour: (s, o) => <Tiles s={s} o={o} colour />,
  loved: (s, o) => <Loved s={s} o={o} />, rail: (s, o) => <Loved s={s} o={o} rail skip={[s.lone?.id ?? s.save?.p.id]} />,
  star: (s, o) => <One s={s} o={o} p={s.lone} tone={s.look.dark ? 'soft' : 'dark'} />, saving: (s, o) => s.save && <One s={s} o={o} p={s.save.p} off={s.save.off} tone="soft" title={o.title || 'Biggest saving today'} />,
  wall: (s, o) => <Wall s={s} o={o} />, strip: (s, o) => <Strip s={s} o={o} />, pages: (s, o) => <Pages s={s} o={o} />, ticker: (s, o) => <Ticker s={s} o={o} />, facts: (s, o) => <Facts s={s} o={o} />, budget: (s, o) => <Budget s={s} o={o} />, top5: (s, o) => <Top5 s={s} o={o} />,
  ask: (s, o) => <AskBand s={s} o={o} />, visit: (s, o) => <Visit s={s} o={o} />,
  tray: (s, o) => <Tray s={s} o={o} />, shelf: (s, o) => <Shelf s={s} o={o} />, bento: (s, o) => <Bento s={s} o={o} />,
  deals: (s, o) => <Deals s={s} o={o} />, rows: (s, o) => <Rows s={s} o={o} />, pair: (s, o) => <Pair s={s} o={o} />, band: (s, o) => <Band s={s} o={o} />, say: (s, o) => <Say s={s} o={o} />, line: (s, o) => <Line o={o} />,
};
const part = (x) => (typeof x === 'string' ? { t: x } : x);
/** Sections by their days: one that is not for today is not on the page. */
const drawn = ({ given, s, where }) => given.map(part).map((o, i) => isNow(o.b) && <Mark.Provider key={`${o.t}${i}`} value={spot(`${where}:${i}`)}>{PARTS[o.t] ? PARTS[o.t](s, o) : <More s={s} o={o} />}</Mark.Provider>);

/** `then`: what stands after the first of them. */
export const Sections = ({ then, ...p }) => { const all = drawn(p); if (then) all.splice(1, 0, <Fragment key="then">{then}</Fragment>); return all; };

export function LookTop({ s: given, sale = null, short = false }) {
  const { top, short: few } = given.look; const list = short ? few : top; const has = (t) => list.some((x) => part(x).t === t && isNow(part(x).b));
  const after = !short && given.look.made ? given.look.after : []; const any = (t) => has(t) || after.some((x) => x.t === t && isNow(x.b));
  const s = { ...withFacts(given), lone: any('star') ? star(given) : null, save: any('saving') ? biggestSaving(given.products) : null };
  const strip = sale && !short && !has('sale') && !has('clock') && <div className="lk-sale">{sale}</div>; const bare = s.look.hero.t === 'none';
  return <Here.Provider value={s}><Mark.Provider value={spot('hero')}><Hero s={s} /></Mark.Provider>{!bare && strip}<Sections given={list} s={s} where="top" then={bare && strip} /></Here.Provider>;
}

/** The product list's own section: its title, the categories, and the list (children). */
export function LookProducts({ s, children }) {
  const { categories = [] } = s.config; const cats = categories.filter((c) => c.id !== 'all'); const now = cats.find((c) => c.id === s.active);
  return (
    <Here.Provider value={s}><Mark.Provider value={spot('products')}><Sec id="products" className="lk-all" b={s.look.lb}>
      <Head>{now ? now.label : s.max ? `${formatINR(s.max)} and below` : s.look.list || 'All products'}</Head>
      {(cats.length > 1 || s.max) && (
        <div className="lk-rail lk-bleed lk-chips">
          {s.max ? <button type="button" aria-pressed="true" onClick={() => s.under(null)}>{formatINR(s.max)} and below<X size={15} /></button> : null}
          <button type="button" aria-pressed={!now && !s.max} onClick={() => { s.under(null); s.category('all'); }}>All</button>
          {cats.map((c) => <button key={c.id} type="button" aria-pressed={now?.id === c.id} onClick={() => s.category(c.id)}>{c.label}</button>)}
        </div>
      )}
      {children}
    </Sec></Mark.Provider></Here.Provider>
  );
}

export function LookAfter({ s: given }) {
  const s = { ...withFacts(given), lone: star(given), save: biggestSaving(given.products) };
  return <Here.Provider value={s}><Sections given={s.look.after} s={s} where="after" /></Here.Provider>;
}

/* ── footer ─────────────────────────────────────────────────────────────── */

export function LookFooter(props) { return props.look.ft ? <OwnFooter {...props} /> : <ReadyFooter {...props} />; }
function ReadyFooter({ config, look, onCategory, onAll }) {
  const { businessName: name, tagline, phone, address, gst, upi, bank, slug } = config;
  const cats = (config.categories || []).filter((c) => c.id !== 'all').slice(0, 6);
  const wa = whatsappLink(config.whatsappNumber, name, config.waMessage);
  const links = <nav aria-label="Shop"><button type="button" onClick={onAll}>All products</button>{cats.map((c) => <button key={c.id} type="button" onClick={() => onCategory?.(c.id)}>{c.label}</button>)}</nav>;
  const reach = (
    <div className="lkf-reach">
      {address && <p><MapPin size={17} /><span>{address}</span></p>}
      {phone && <p><Phone size={17} /><a href={`tel:${phone}`}>{phone}</a></p>}
      {config.whatsappNumber && <p><MessageCircle size={17} /><a href={wa} target="_blank" rel="noopener noreferrer">Questions? Chat on WhatsApp</a></p>}
      {gst && <p className="lkf-gst">GST {gst}</p>}
    </div>
  );
  const paid = isValidUpiVpa(upi) || Boolean(bank?.accountNumber); const money = paid && <Money config={config} />; const stars = <Rating slug={slug} />;

  return (
    <footer className={`lks lkf lkf-${look.footer}`} data-tone={look.foot || (look.footer === 'bigname' ? 'dark' : undefined)} data-st={spot('footer')}>
      <div className="lkw">
        {look.footer === 'simple' ? (
          <div className="lkf-mid"><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}{links}{reach}{money}</div>
        ) : (
          <div className="lkf-cols" data-n={money ? 4 : 3}><div><b className="lk-h3">{name}</b>{tagline && <p>{tagline}</p>}{stars}</div>{links}{reach}{money}</div>
        )}
        {look.footer === 'bigname' && <BigName name={name} made={look.made} />}
        <EndLines config={config} />
      </div>
    </footer>
  );
}
