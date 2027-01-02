import { useEffect, useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, MessageCircle, ShoppingBag } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { isSoldOut } from '../utils/stockCount';
import { Head, Sec, Shell } from './Sec.jsx';
import { at, ICON, opening, shown } from './kit.js';
import { biggestSaving, categoryPhotos, heroPhoto, photoOf, withPhoto } from './looks.mjs';

/**
 * The tops and the sections of the premium themes (premium.mjs), which PocketLink
 * Studio can use too: a jewellery box, a hanging pallu, a perfume bottle, frosted
 * glass, light through a jaali, a stage to swipe; a velvet tray, a shelf, a wall of
 * glass tiles. Each is drawn round the shop's own photos, names and prices.
 */

const Pic = ({ photo, name = '', ...rest }) => (photo?.src ? <img src={photo.src} alt={name} fetchPriority="high" {...rest} /> : <span className="lk-nopic"><ShoppingBag size={34} /></span>);
const Tap = ({ photo, s, className, children }) => <button type="button" tabIndex={-1} aria-hidden="true" className={className} onClick={photo?.id !== undefined && photo?.id !== null && s.open ? () => s.open(photo.id) : undefined}>{children || <Pic photo={photo} />}</button>;
const many = (n, one = 'product', more = 'products') => `${n} ${n === 1 ? one : more}`;

/* ── drawings in the theme's colours ────────────────────────────────────── */

/** The woven border of a saree: temple teeth, a row of diamonds, and two lines of zari. */
export function Zari({ className = '' }) {
  const id = useId();
  return (
    <svg className={`lk-zari ${className}`} aria-hidden="true" width="100%" height="34">
      <defs>
        <pattern id={id} width="26" height="34" patternUnits="userSpaceOnUse">
          <path d="M0 2.5h26M0 31.5h26" stroke="var(--lk-ac)" strokeWidth="2" />
          <path d="M0 5h26" stroke="var(--lk-ac)" strokeWidth=".8" opacity=".7" />
          <path d="M13 9l6.5 7-6.5 7-6.5-7z" fill="var(--lk-ac)" /><path d="M13 12.6l3.2 3.4-3.2 3.4-3.2-3.4z" fill="var(--zb, var(--lk-br))" />
          <path d="M0 12.5l3.2 3.5L0 19.5zM26 12.5L22.8 16l3.2 3.5z" fill="var(--lk-ac)" opacity=".85" />
          <path d="M0 30.5l6.5-6.5 6.5 6.5zM13 30.5l6.5-6.5 6.5 6.5z" fill="var(--lk-ac)" opacity=".8" />
        </pattern>
      </defs>
      <rect width="100%" height="34" fill="var(--zb, var(--lk-br))" /><rect width="100%" height="34" fill={`url(#${id})`} />
    </svg>
  );
}
/** The knotted threads at the end of it. */
function Tassels() {
  const id = useId();
  return (
    <svg className="lk-tassel" aria-hidden="true" width="100%" height="46">
      <defs>
        <pattern id={id} width="21" height="46" patternUnits="userSpaceOnUse">
          <path d="M10.5 0v11" stroke="var(--lk-ac)" strokeWidth="2.4" /><circle cx="10.5" cy="12.5" r="3.6" fill="var(--lk-ac)" />
          <path d="M8 15c-1 9-2 18-3.4 29M9.4 15.6c-.3 9-.6 19-1 29.6M11.6 15.6c.3 9 .6 19 1 29.6M13 15c1 9 2 18 3.4 29" fill="none" stroke="var(--tc, var(--lk-br))" strokeWidth="1.5" strokeLinecap="round" />
        </pattern>
      </defs>
      <rect width="100%" height="46" fill={`url(#${id})`} />
    </svg>
  );
}
/** Light that comes through a carved stone screen: what is drawn is the light, not the stone. */
function Jaali() {
  const id = useId();
  return (
    <svg className="lk-sun" aria-hidden="true" viewBox="0 0 420 560" preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="70" height="70" patternUnits="userSpaceOnUse">
          <path d="M35 8l7.2 9.8 12-1.9-1.9 12L62 35l-9.7 7.1 1.9 12-12-1.9L35 62l-7.2-9.8-12 1.9 1.9-12L8 35l9.7-7.1-1.9-12 12 1.9z" fill="#fff" />
          <path d="M0-11L9 0 0 11-9 0zM70-11L79 0l-9 11-9-11zM0 59l9 11-9 11-9-11zM70 59l9 11-9 11-9-11z" fill="#fff" />
        </pattern>
        <mask id={`${id}m`}><path d="M10 560V210C10 90 120 10 210 10s200 80 200 200v350z" fill={`url(#${id})`} /></mask>
      </defs>
      <rect width="420" height="560" fill="var(--sun, #fff5df)" mask={`url(#${id}m)`} />
    </svg>
  );
}

/* ── tops ───────────────────────────────────────────────────────────────── */

/** `p`: { s, h, photo, say (the words and the button), title (only the words) } from Hero in LookParts.jsx. */
const TOPS = {
  // The box a jeweller gives: the shop's name in foil inside the lid, the best piece on the cushion.
  jewel: ({ s, h, photo, say }) => (
    <Sec {...at(h)} side={h.side} className="lk-top lk-jewel">
      <div className="lk-split">{say}
        <div className="lk-jb"><div className="lk-jlid" aria-hidden="true"><b style={{ '--n': Math.max(8, s.config.businessName?.length || 8) }}>{s.config.businessName}</b></div><div className="lk-jbase"><Tap photo={photo} s={s} className="lk-jpic" /></div></div>
      </div>
    </Sec>
  ),
  pallu: ({ s, h, photo, say }) => (
    <Sec {...at(h)} side={h.side} className="lk-top lk-pallu">
      <div className="lk-split">{say}<div className="lk-hang"><Zari /><Tap photo={photo} s={s} className="lk-cloth" /><Zari /><Tassels /></div></div>
    </Sec>
  ),
  bottle: ({ s, h, photo, say }) => (
    <Sec {...at(h)} side={h.side} className="lk-top lk-attar">
      <span className="lk-mist" aria-hidden="true"><i /><i /></span>
      <div className="lk-split">{say}<div className="lk-bot"><span className="lk-bcap" aria-hidden="true" /><span className="lk-bneck" aria-hidden="true" /><Tap photo={photo} s={s} className="lk-bbody" /></div></div>
    </Sec>
  ),
  glass: ({ s, h, photo, say }) => (
    <Shell tone={h.tone} side={h.side} b={h.b} className="lk-top lk-kaanch">
      <span className="lk-amb" aria-hidden="true">{photo?.src && <img src={photo.src} alt="" />}</span>
      <div className="lkw"><div className="lk-gl">{say}<Tap photo={photo} s={s} className="lk-glpic" /></div></div>
    </Shell>
  ),
  jaali: ({ s, h, photo, say }) => (
    <Sec {...at(h)} side={h.side} className="lk-top lk-wallt">
      <Jaali /><span className="lk-ledge" aria-hidden="true" />
      <div className="lk-split">{say}<div className="lk-hung"><Tap photo={photo} s={s} className="lk-frame" /></div></div>
    </Sec>
  ),
  stage: (p) => <Stage {...p} />,
};
export const isTop = (t) => Object.hasOwn(TOPS, t);
export const Top = (p) => TOPS[p.h.t](p);

/** One product after the other on coloured paper, the one in the middle a step forward. */
function Stage({ s, h, photo, say }) {
  const rail = useRef(null); const [end, setEnd] = useState({ l: true, r: false });
  const all = withPhoto(s.products).filter((p) => !isSoldOut(p)); const first = all.find((p) => p.id === photo?.id); const items = [...(first ? [first] : []), ...all.filter((p) => p !== first && photoOf(p) !== photo?.src)].slice(0, 6);
  useEffect(() => {
    const el = rail.current; if (!el) return undefined; const f = () => setEnd({ l: el.scrollLeft < 8, r: el.scrollLeft > el.scrollWidth - el.clientWidth - 8 });
    f(); el.addEventListener('scroll', f, { passive: true }); const ro = new ResizeObserver(f); ro.observe(el); return () => { el.removeEventListener('scroll', f); ro.disconnect(); };
  }, [items.length]);
  const by = (n) => () => { const el = rail.current; el.scrollBy({ left: n * (el.firstElementChild?.offsetWidth || 300), behavior: 'smooth' }); };
  return (
    <Shell tone={h.tone} b={h.b} className="lk-top lk-stage">
      <div className="lkw lk-sthead">{say}{items.length > 2 && <span className="lk-arrows"><button type="button" aria-label="Before" disabled={end.l} onClick={by(-1)}><ChevronLeft size={22} /></button><button type="button" aria-label="Next" disabled={end.r} onClick={by(1)}><ChevronRight size={22} /></button></span>}</div>
      {items.length > 0 && <div ref={rail} className="lk-strail">{items.map((p) => <button key={p.id} type="button" {...opening(s, p)}><span><img src={photoOf(p)} alt="" /></span><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></button>)}</div>}
    </Shell>
  );
}

/* ── sections ───────────────────────────────────────────────────────────── */

// What sells most first, then the rest, without the one at the top of the page.
const pieces = (s, n) => { const top = heroPhoto(s.config, s.look, s.products)?.src; const now = s.now; return [...s.mostLoved, ...withPhoto(s.products)].filter((p, i, all) => photoOf(p) && !isSoldOut(p) && p.id !== now && photoOf(p) !== top && all.findIndex((x) => x.id === p.id) === i).slice(0, n); };

/** A velvet tray with a place for every piece. */
export function Tray({ s, o }) {
  const items = pieces(s, o.n || 8); if (items.length < 4) return null;
  return (
    <Sec {...at(o)}><Head more="See all" onMore={s.toProducts}>{o.title || 'Pick from the tray'}</Head>
      <div className="lk-tray">{items.map((p) => <button key={p.id} type="button" {...opening(s, p)}><span><img src={photoOf(p)} alt="" loading="lazy" /></span><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></button>)}</div>
    </Sec>
  );
}
/** Photos that stand on a shelf, a little card with the price under each. */
export function Shelf({ s, o }) {
  const items = pieces(s, o.n || 6); if (items.length < 3) return null;
  return (
    <Sec {...at(o)}><Head more="See all" onMore={s.toProducts}>{o.title || 'On the shelf'}</Head>
      <div className="lk-shelf lk-bleed">{items.map((p) => <button key={p.id} type="button" {...opening(s, p)}><span><img src={photoOf(p)} alt="" loading="lazy" /></span><i aria-hidden="true" /><b>{p.name}</b><small>{formatINR(shown(p).price)}</small></button>)}</div>
    </Sec>
  );
}
/** Glass tiles: what sells most, the biggest real saving, two categories, the delivery and WhatsApp. */
export function Bento({ s, o }) {
  const [best] = pieces(s, 1); const save = biggestSaving(s.products.filter((p) => p.id !== best?.id)); const used = new Set([best, save?.p].filter(Boolean).map(photoOf)); const cats = categoryPhotos(s.config, s.products).filter((c) => c.src && !used.has(c.src)).sort((a, b) => b.n - a.n).slice(0, 2); const [fact] = s.facts; const F = fact && ICON[fact.icon];
  if (!best) return null; const now = shown(best);
  return (
    <Sec {...at(o)}>{o.title && <Head>{o.title}</Head>}
      <div className="lk-bento" data-n={[best, save, ...cats, fact, s.config.whatsappNumber].filter(Boolean).length}>
        <button type="button" className="lk-bt1" {...opening(s, best)}><img src={photoOf(best)} alt="" loading="lazy" /><span><b>{best.name}</b><small>{formatINR(now.price)}{Number(now.mrp) > Number(now.price) && <s>{formatINR(now.mrp)}</s>}</small></span></button>
        {save && <button type="button" className="lk-bt2" {...opening(s, save.p)}><span><em>{save.off}% off</em><b>{save.p.name}</b><small>You save {formatINR(save.saving)}</small></span><img src={photoOf(save.p)} alt="" loading="lazy" /></button>}
        {cats.map((c) => <button key={c.id} type="button" className="lk-bt3" onClick={() => s.category(c.id)}><img src={c.src} alt="" loading="lazy" /><span><b>{c.label}</b><small>{many(c.n)}</small></span></button>)}
        {fact && <div className="lk-bt4"><F size={26} strokeWidth={1.7} /><span><b>{fact.title}</b>{fact.sub && <small>{fact.sub}</small>}</span></div>}
        {s.config.whatsappNumber && s.waLink && <a className="lk-bt4" href={s.waLink} target="_blank" rel="noopener noreferrer"><MessageCircle size={26} strokeWidth={1.7} /><span><b>Ask on WhatsApp</b><small>Send a message or a photo</small></span></a>}
      </div>
    </Sec>
  );
}
