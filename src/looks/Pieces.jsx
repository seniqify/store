import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, MapPin, Menu, MessageCircle, Minus, Navigation, Phone, Plus, Search, ShoppingBag, Star, Trash2, Truck, X } from 'lucide-react';
import QtyField from '../components/cart/QtyField';
import { calcCartTotals, formatINR } from '../utils/currency';
import { useScrollLock } from '../hooks/useScrollLock';
import { nudgeText } from '../utils/cartWords';
import { isSoldOut } from '../utils/stockCount';
import { DAY_FULL, DAY_ORDER, formatTime, getStoreStatus, normaliseHours } from '../utils/storeHours';
import { onlineOnly } from '../utils/codChoice';
import { onlinePayOffered } from '../utils/domainPayments';
import { hostMode } from '../utils/hostMode';
import { whatsappLink } from '../utils/theme';
import { isValidUpiVpa } from '../utils/upiLink';
import { inStudio } from '../utils/tryOn.js';
import { categoryPhotos, photoOf, shopFacts, withPhoto } from './looks.mjs';
import { BigName, EndLines, Money, Rating } from './Ends.jsx';
import { Go, Icon } from './Sec.jsx';
import { colours, Here, ICON, mapLink, photoAt, reaches, sampleCart, shown, spot, withOptions } from './kit.js';
import { left, salesNow, useNow } from './live.js';

/**
 * A header, a footer and a cart made of small pieces in PocketLink Studio
 * (design.mjs, PIECES and OWN): rows with places, and in every place its pieces.
 * A piece the shop has nothing for (no address, no offer) is not drawn; in Studio an
 * empty box with its name stands there, so it can still be chosen.
 */

/* ── one piece ──────────────────────────────────────────────────────────── */

const Hole = ({ children }) => (inStudio ? <span className="lkp-hole">{children}</span> : null);
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
const oneLine = (f) => (f.sub && f.icon === 'truck' ? `${f.title} ${lower(f.sub)}` : f.title);

function Name({ x, g }) {
  const { businessName: name, logo, logoEmoji } = g.config;
  const mark = x.k !== 'words' && (logo ? <img src={logo} alt={x.k === 'mark' ? name : ''} className="lkh-logo" /> : <i className="lkh-logo" aria-hidden={x.k === 'mark' ? undefined : true}>{logoEmoji || (name || 'S').charAt(0)}</i>);
  return <button type="button" className="lkh-name" aria-label={x.k === 'mark' ? name : undefined} onClick={g.home}>{mark}{x.k !== 'mark' && <b>{name}</b>}</button>;
}
function MenuOf({ x, g }) {
  const cats = categoryPhotos(g.config, g.config.products).slice(0, x.n || (g.in === 'f' ? 6 : 5)); if (!cats.length) return <Hole>Categories</Hole>;
  return <nav aria-label="Categories" className="lkp-menu" data-k={x.k}>{x.k !== 'photos' && <button type="button" onClick={g.onAll}>All products</button>}{cats.map((c) => <button key={c.id} type="button" onClick={() => g.onCategory?.(c.id)}>{x.k === 'photos' && (c.src ? <img src={c.src} alt="" loading="lazy" /> : <i aria-hidden="true">{c.emoji || c.label.charAt(0)}</i>)}{c.label}</button>)}</nav>;
}
// All categories and how to reach the shop, in a panel from the left.
function Burger({ g }) {
  const [open, setOpen] = useState(false); const { config } = g; const cats = categoryPhotos(config, config.products); useScrollLock(open && !inStudio);
  useEffect(() => { if (!open) return undefined; const key = (e) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [open]);
  // The page is held still while the panel is open, so it is let go first.
  const then = (f) => () => { setOpen(false); setTimeout(() => f?.(), 60); };
  return (
    <>
      <button type="button" className="lkh-ib" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={22} /></button>
      {open && createPortal(
        <div className="lkp-side" role="dialog" aria-modal="true" aria-label="Menu"><button type="button" className="lkp-veil" aria-label="Close the menu" onClick={() => setOpen(false)} />
          <div className="lks"><p><b className="lk-h3">{config.businessName}</b><button type="button" className="lkh-ib" aria-label="Close the menu" onClick={() => setOpen(false)}><X size={22} /></button></p>
            <nav aria-label="Categories"><button type="button" onClick={then(g.onAll)}>All products</button>{cats.map((c) => <button key={c.id} type="button" onClick={then(() => g.onCategory?.(c.id))}>{c.src ? <img src={c.src} alt="" loading="lazy" /> : <i aria-hidden="true">{c.emoji || c.label.charAt(0)}</i>}{c.label}<small>{c.n}</small></button>)}</nav>
            <div>{config.whatsappNumber && <a className="lk-btn lk-green" href={g.chat} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />Ask on WhatsApp</a>}{config.phone && <a className="lk-btn lk-line" href={`tel:${config.phone}`}><Phone size={17} />Call</a>}</div></div></div>, document.body)}
    </>
  );
}
function Open({ x, g }) {
  const [, tick] = useState(0); useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60_000); return () => clearInterval(t); }, []);
  const s = getStoreStatus(g.config.hours); return s ? <span className="lkh-open" data-open={s.open || undefined}>{s.label}{x.k === 'more' && s.detail ? `, ${s.detail}` : ''}</span> : <Hole>Open or closed</Hole>;
}
function Clock({ g }) {
  const [start] = useState(() => new Date()); const live = salesNow(g.config, start).some((o) => o.end); const now = useNow(live ? 1000 : 0); const sale = salesNow(g.config, now).find((o) => o.end);
  return sale ? <span className="lkp-clock" role="timer"><b>{sale.cut}</b> ends in <em>{left(sale.end, now).map(([n, w]) => (w === 'days' || w === 'day' ? `${n} ${w} ` : n)).join(':').replace(/ :/, ' ')}</em></span> : <Hole>Time left of a sale</Hole>;
}
function Reach({ x, g }) {
  const wa = x.p === 'wa'; const { config } = g; const no = wa ? !config.whatsappNumber : !config.phone; if (no) return <Hole>{wa ? 'WhatsApp' : 'Phone'}</Hole>;
  const way = wa ? { href: g.chat, target: '_blank', rel: 'noopener noreferrer' } : { href: `tel:${config.phone}` }; const I = wa ? MessageCircle : Phone; const words = wa ? 'Ask on WhatsApp' : config.phone;
  if (x.k === 'button') return <a {...way} className={wa ? 'lk-btn lk-green' : 'lk-btn lk-line'}><I size={17} />{wa ? 'WhatsApp' : words}</a>;
  return x.k === 'words' || (g.in !== 'h' && !x.k) ? <a {...way} className="lkp-link"><I size={17} />{words}</a> : <a {...way} className="lkh-ib" aria-label={wa ? 'Chat on WhatsApp' : `Call ${config.phone}`}><I size={21} /></a>;
}
function Fact({ x, g }) {
  const all = shopFacts(g.config, { payOnline: onlineOnly(g.config.payments) }); const some = x.k === 'all' ? all : x.k === 'pay' ? all.filter((f) => f.icon === 'cash' || f.icon === 'card').slice(0, 1) : all.slice(0, 1);
  return some.length ? <span className="lkp-facts">{some.map((f) => { const I = ICON[f.icon]; return <span key={f.title}>{f.emoji ? <i aria-hidden="true">{f.emoji}</i> : <I size={18} strokeWidth={1.8} />}{oneLine(f)}</span>; })}</span> : <Hole>Payment</Hole>;
}
function Hours({ g }) {
  const [today] = useState(() => new Date(Date.now() + 198e5).getUTCDay()); const h = normaliseHours(g.config.hours); if (!h.enabled) return <Hole>Opening times</Hole>;
  const say = (d) => (d.closed ? 'Closed' : `${formatTime(d.open)} to ${formatTime(d.close)}`);
  return <div className="lkp-hours"><h3>Opening times</h3><ul>{DAY_ORDER.map((d) => <li key={d} data-now={d === today || undefined}><span>{DAY_FULL[d]}</span><b>{say(h.days[d])}</b></li>)}</ul></div>;
}
function Pays({ g }) {
  const { payments, upi, delivery } = g.config; const online = onlinePayOffered(payments, hostMode()); const list = [!onlineOnly(payments) && (delivery?.mode === 'pickup' ? 'Pay at the shop' : 'Cash on delivery'), (online || isValidUpiVpa(upi)) && 'UPI', online && 'Cards', online && 'Net banking'].filter(Boolean);
  return <ul className="lkp-pays" aria-label="Ways to pay">{list.map((t) => <li key={t}>{t}</li>)}</ul>;
}
function Photos({ x, g }) {
  const all = withPhoto(g.config.products).slice(0, x.n || 6); return all.length > 2 ? <div className="lkp-photos" style={{ '--n': all.length }}>{all.map((p) => <img key={p.id} src={photoOf(p)} alt={p.name} loading="lazy" />)}</div> : <Hole>Photos</Hole>;
}
function Picture({ x }) {
  const s = useContext(Here); const pic = photoAt(x.src || 'cover', s); if (!pic) return <Hole>Photo</Hole>; const img = <img className="lkp-pic" src={pic.src} alt="" />;
  return x.to ? <Go to={x.to} className="lkp-picb" label={pic.name || 'See more'}>{img}</Go> : img;
}
const Reply = { '': 'lk-btn', line: 'lk-btn lk-line', word: 'lkp-link' };

/** Every piece by its name in a design. `g`: what the place it stands in gives it. */
const DRAW = {
  name: (x, g) => <Name x={x} g={g} />, words: (x) => (x.t ? <p className="lkp-words">{x.t}</p> : <Hole>Your words</Hole>), tagline: (x, g) => (g.config.tagline ? <p className="lkp-words">{g.config.tagline}</p> : <Hole>The shop’s line</Hole>),
  menu: (x, g) => <MenuOf x={x} g={g} />, burger: (x, g) => <Burger g={g} />,
  search: (x, g) => <button type="button" className="lkh-box" data-k={x.k} onClick={g.onSearch}><Search size={18} /><span>Search products</span></button>, find: (x, g) => <button type="button" className="lkh-ib" onClick={g.onSearch} aria-label="Search"><Search size={21} /></button>,
  cart: (x, g) => { const n = g.cartCount; const label = n ? `Open cart, ${n} ${n === 1 ? 'item' : 'items'}` : 'Open cart'; return x.k === 'pill' ? <button type="button" className="lk-btn lkp-pill" onClick={g.onCart} aria-label={label}><ShoppingBag size={18} />{n ? `${n} ${n === 1 ? 'item' : 'items'}` : 'Cart'}</button> : <button type="button" className={x.k ? 'lkp-link lkp-bag' : 'lkh-ib'} onClick={g.onCart} aria-label={label}><ShoppingBag size={21} />{x.k ? 'Cart' : null}{n > 0 && <em>{n > 99 ? '99+' : n}</em>}</button>; },
  wa: (x, g) => <Reach x={x} g={g} />, call: (x, g) => <Reach x={x} g={g} />, open: (x, g) => <Open x={x} g={g} />, clock: (x, g) => <Clock g={g} />, fact: (x, g) => <Fact x={x} g={g} />,
  offer: (x, g) => { const t = g.config.promoText || g.config.promoHeading; return t ? <span className="lkp-offer">{t}</span> : <Hole>The shop’s offer line</Hole>; },
  btn: (x) => <Go to={x.to} sure className={Reply[x.k || '']}>{x.t}</Go>, photo: (x) => <Picture x={x} />, icon: (x) => <span className="lkp-ic"><Icon k={x.i || 'star'} size={20} strokeWidth={1.8} />{x.t}</span>,
  line: () => <hr aria-hidden="true" />, space: () => <span className="lkp-space" aria-hidden="true" />,
  big: (x, g) => <BigName most={1.6} name={g.config.businessName} made />, address: (x, g) => (g.config.address ? <p className="lkp-at"><MapPin size={17} /><span>{g.config.address}<a href={mapLink(g.config)} target="_blank" rel="noopener noreferrer"><Navigation size={14} />Show the way</a></span></p> : <Hole>Address</Hole>),
  hours: (x, g) => <Hours g={g} />, money: (x, g) => <Money config={g.config} />, pays: (x, g) => <Pays g={g} />, stars: (x, g) => <Rating slug={g.config.slug} />, photos: (x, g) => <Photos x={x} g={g} />, gst: (x, g) => (g.config.gst ? <p className="lkf-gst">GST {g.config.gst}</p> : <Hole>GST number</Hole>),
};
const Piece = ({ x, g, at }) => <div className="lkp" data-p={x.p} data-k={x.k} data-z={x.z} data-c={x.c} data-on={x.on} data-st={spot(at)}>{(g.draw?.[x.p] || DRAW[x.p])(x, g)}</div>;
/** A place with nothing for a phone (or a computer) in it takes no room there. */
const only = (list) => { const on = list[0]?.on; return on && list.every((x) => x.on === on) ? on : undefined; };
const Zone = ({ list, g, at, ...rest }) => <div className="lkp-z" data-on={only(list)} {...rest}>{list.map((x, i) => <Piece key={`${x.p}${i}`} x={x} g={g} at={`${at}:${i}`} />)}</div>;
const scene = (config, look, onCategory, onAll) => ({ config, look, products: config.products || [], category: onCategory, toProducts: onAll });
const gear = (props, place) => ({ ...props, in: place, home: props.onAll ? () => window.scrollTo({ top: 0, behavior: 'smooth' }) : undefined, chat: whatsappLink(props.config.whatsappNumber, props.config.businessName, props.config.waMessage) });

/* ── header ─────────────────────────────────────────────────────────────── */

/** May the header lie over the top of the page? Only on a photo from edge to edge. */
const onPhoto = (look) => ['case', 'pages'].includes(look.hero.t) || Boolean(look.hero.b?.bg);

export function OwnHeader(props) {
  const { config, look, still = false, onCategory, onAll } = props; const { hd } = look; const ref = useRef(null); const [solid, setSolid] = useState(false); const over = Boolean(hd.over) && onPhoto(look); const stay = hd.st || '';
  const last = hd.rows.length - 1;
  // How high it is now: what it covers of a photo, what scrolls away, where a jump to the products stops.
  useLayoutEffect(() => {
    // On a shop the colours hang on <html>, which gets its name only after this runs.
    const el = ref.current; const page = el.closest('div[data-look]') || document.documentElement;
    const measure = () => { const all = el.offsetHeight; const keep = el.lastElementChild?.offsetHeight || 0; el.style.setProperty('--up', `${stay === 'last' ? all - keep : 0}px`); el.style.setProperty('--tall', `${all}px`); page.style.setProperty('--lk-over', over ? `${all}px` : '0px'); if (!still) page.style.setProperty('--lk-head', `${stay === 'no' ? 0 : stay === 'last' ? keep : all}px`); };
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); for (const x of el.children) ro.observe(x);
    return () => { ro.disconnect(); page.style.removeProperty('--lk-over'); if (!still) page.style.removeProperty('--lk-head'); };
  }, [stay, over, still, last]);
  useEffect(() => { if (still || !over) return undefined; const f = () => setSolid(window.scrollY > 60); f(); window.addEventListener('scroll', f, { passive: true }); return () => window.removeEventListener('scroll', f); }, [still, over]);
  const g = gear(props, 'h');
  return (
    <Here.Provider value={scene(config, look, onCategory, onAll)}>
      <header ref={ref} className="lkh lkh-own" data-over={over ? (look.hero.b?.light ? 'light' : 'dark') : undefined} data-solid={(over && solid) || undefined} data-still={still || undefined} data-stay={stay || undefined} data-st={spot('header')}>
        {hd.rows.map((r, i) => {
          const wide = r.z.findIndex((z) => z.some((x) => x.p === 'search')); const mid = r.z[1].length > 0; const all = r.z.flat();
          return (
            <div key={i} className="lks lkp-row" data-tone={r.col ? 'own' : r.tone} data-plain={r.tone || r.col ? undefined : ''} data-ln={r.ln || undefined} data-full={r.full || undefined} data-on={r.on || only(all)} data-st={spot(`hd:${i}`)} style={{ ...(r.h ? { '--rh': `${r.h}px` } : {}), ...(r.g !== undefined ? { '--g': `${r.g}px` } : {}), ...(r.col ? colours(r.col, look) : {}) }}>
              <div className="lkp-in" data-mid={wide < 0 && mid ? '' : undefined}>{r.z.map((z, j) => <Zone key={j} list={z} g={g} at={`hd:${i}:${j}`} data-side={['l', 'm', 'r'][j]} data-wide={j === wide || undefined} data-none={z.length ? undefined : ''} />)}</div>
            </div>
          );
        })}
      </header>
    </Here.Provider>
  );
}

/* ── footer ─────────────────────────────────────────────────────────────── */

export function OwnFooter(props) {
  const { config, look, onCategory, onAll } = props; const g = gear(props, 'f'); const { rows } = look.ft; const end = rows[rows.length - 1];
  const tone = (r) => (r.col ? 'own' : r.tone || look.foot || undefined);
  return (
    <Here.Provider value={scene(config, look, onCategory, onAll)}>
      <footer data-st={spot('footer')}>
        {rows.map((r, i) => (
          <div key={i} className="lks lkf lkp-frow" data-tone={tone(r)} data-ln={r.ln || undefined} data-full={r.full || undefined} data-al={r.al} data-on={r.on || only(r.z.flat())} data-st={spot(`ft:${i}`)} style={{ ...(r.h ? { '--rh': `${r.h}px` } : {}), ...(r.g !== undefined ? { '--g': `${r.g}px` } : {}), ...(r.col ? colours(r.col, look) : {}) }}>
            <div className="lkp-in" data-n={r.z.length}>{r.z.map((z, j) => <Zone key={j} list={z} g={g} at={`ft:${i}:${j}`} />)}</div>
          </div>
        ))}
        <div className="lks lkf lkp-fend" data-tone={tone(end)} style={end.col ? colours(end.col, look) : undefined}><div className="lkp-in"><EndLines config={config} /></div></div>
      </footer>
    </Here.Provider>
  );
}

/* ── cart ───────────────────────────────────────────────────────────────── */

function CartLines({ x, c }) {
  return (
    <ul className="lkc-lines" data-k={x.k}>
      {c.cart.map((i) => {
        const free = c.deal?.freeByLine?.[i.id] || 0; const max = c.limitOf ? c.limitOf(i) : null; const chips = [...(i.variantSelections?.length ? i.variantSelections.map((v) => `${v.label}: ${v.name}`) : i.variant ? [`${i.variantLabel ? `${i.variantLabel}: ` : ''}${i.variant}`] : []), i.size, i.gsm && `${i.gsm} GSM`].filter(Boolean);
        return (
          <li key={i.id}>{x.k !== 'names' && (i.image ? <img src={i.image} alt="" loading="lazy" /> : <span className="lk-nopic" />)}
            <div><p><b>{i.name}</b><button type="button" onClick={() => c.onRemove(i.id)} aria-label={`Remove ${i.name}`}><Trash2 size={16} /></button></p>
              {chips.length > 0 && <small>{chips.join(', ')}</small>}<small>{formatINR(i.price)} each{i.unit ? `, ${i.unit}` : ''}</small>{max !== null && i.qty >= max && <small className="lkc-few">Only {max} left</small>}
              <div><span className="lkc-qty"><button type="button" onClick={() => c.onDecrease(i.id)} aria-label="One less"><Minus size={14} strokeWidth={2.5} /></button><QtyField qty={i.qty} onSetQty={(n) => c.onSetQty(i.id, n)} max={max} className="lkc-n" /><button type="button" disabled={max !== null && i.qty >= max} onClick={() => c.onIncrease(i.id)} aria-label="One more"><Plus size={14} strokeWidth={2.5} /></button></span>
                <span className="lkc-sum"><b>{formatINR(i.price * (i.qty - free))}</b>{free > 0 && <small><s>{formatINR(i.price * i.qty)}</s> {free} free</small>}</span></div></div></li>
        );
      })}
      {(c.deal?.gifts || []).map((f) => <li key={`gift-${f.id}`}>{x.k !== 'names' && (f.image ? <img src={f.image} alt="" /> : <span className="lk-nopic"><Icon k="gift" size={22} /></span>)}<div><p><b>{f.name}</b></p><small>Free gift × {f.qty}, {f.offerName}</small><div><span /><span className="lkc-sum"><b>Free</b><small><s>{formatINR(f.mrp * f.qty)}</s></small></span></div></div></li>)}
      {c.deal?.nudge && <li className="lkc-nudge"><Icon k="gift" size={19} /><span>{nudgeText(c.deal.nudge)}</span>{c.deal.nudge.lineId != null && c.onAddFree && <button type="button" onClick={() => c.onAddFree(c.deal.nudge.lineId, c.deal.nudge.add)}>{c.deal.nudge.kind === 'gift' ? 'Add' : c.deal.nudge.add === 1 ? 'Add free one' : `Add ${c.deal.nudge.add}`}</button>}</li>}
    </ul>
  );
}
function More({ x, c }) {
  const inside = new Set(c.cart.map((i) => String(i.id).split('::')[0])); const rest = [...c.mostLoved, ...c.products].filter((p, i, all) => photoOf(p) && !isSoldOut(p) && !inside.has(String(p.id)) && all.findIndex((y) => y.id === p.id) === i).slice(0, x.n || 4);
  return rest.length ? <div className="lkc-more"><h3>{x.t || 'You may also like'}</h3><div className="lk-rail">{rest.map((p) => <div key={p.id}><button type="button" onClick={() => c.see(p.id)}><img src={photoOf(p)} alt="" loading="lazy" /><b>{p.name}</b></button><p><span>{formatINR(shown(p).price)}</span><button type="button" aria-label={`Add ${p.name}`} onClick={() => (withOptions(p) ? c.see(p.id) : c.add(p, 1))}><Plus size={17} strokeWidth={2.4} /></button></p></div>)}</div></div> : null;
}
function Sum({ x, c }) {
  const t = c.totals; const n = c.count;
  if (x.k === 'short') return <div className="lkc-total"><span>Total<small>{c.pickup ? 'You pick it up' : t.shipping === 0 ? 'Delivery is free' : `With delivery ${formatINR(t.shipping)}`}</small></span><b>{formatINR(t.total)}</b></div>;
  return <dl className="lkc-rows"><div><dt>Subtotal ({n} {n === 1 ? 'item' : 'items'})</dt><dd>{formatINR(t.subtotal)}</dd></div>{t.tax > 0 && <div><dt>GST{t.taxUniformPct != null ? ` (${t.taxUniformPct}%)` : ''}{t.taxInclusive ? ', included' : ''}</dt><dd>{formatINR(t.tax)}</dd></div>}{t.packaging > 0 && <div><dt>Packaging</dt><dd>{formatINR(t.packaging)}</dd></div>}{!c.pickup && <div><dt>Delivery</dt><dd>{t.shipping === 0 ? 'Free' : formatINR(t.shipping)}</dd></div>}<div className="lkc-total"><dt>Total</dt><dd>{formatINR(t.total)}</dd></div></dl>;
}
/** The pieces only a cart has. `g.cart`: the lines, the totals and what a tap does. */
const IN_CART = {
  head: (x, { cart: c }) => <div className="lkc-head"><h2 className="lk-h3">{x.t || 'Your cart'}{c.count > 0 && <small>{c.count} {c.count === 1 ? 'item' : 'items'}</small>}</h2><button type="button" className="lkh-ib" onClick={c.onClose} aria-label="Close cart"><X size={21} /></button></div>,
  free: (x, { cart: c }) => { const { above, got } = c.free; if (!above) return <Hole>Free delivery bar: this shop has no such offer</Hole>; const need = above - got; return <div className="lkc-free"><p><Truck size={18} />{need > 0 ? <span>Add <b>{formatINR(need)}</b> more for free delivery</span> : <span>Your delivery is free</span>}</p><i style={{ '--w': `${Math.min(100, Math.round((got / above) * 100))}%` }} /></div>; },
  lines: (x, { cart: c }) => <CartLines x={x} c={c} />, more: (x, { cart: c }) => <More x={x} c={c} />, sum: (x, { cart: c }) => <Sum x={x} c={c} />,
  eta: (x, { cart: c }) => <p className="lkp-ic">{c.pickup ? <><Icon k="shop" size={19} />Pick it up at the counter</> : <><Truck size={19} strokeWidth={1.8} />{reaches(c.days)}</>}</p>,
  saved: (x, { cart: c }) => (c.totals.savings > 0 ? <p className="lkc-saved"><Check size={17} />You save {formatINR(c.totals.savings)}</p> : <Hole>You save: when something costs less</Hole>),
  pay: (x, { cart: c }) => <button type="button" className="lk-btn lkc-pay" onClick={c.onCheckout}>{x.t || c.ctaLabel || 'Checkout'}{x.k === 'total' && <b>{formatINR(c.totals.total)}</b>}</button>,
  keep: (x, { cart: c }) => <button type="button" className="lkc-keep" onClick={c.onClose}>{x.t || 'Keep shopping'}</button>,
  upi: (x, { config }) => (isValidUpiVpa(config.upi) ? <p className="lkp-ic"><Star size={18} strokeWidth={1.8} /><span>Pay by UPI: <b>{config.upi}</b></span></p> : <Hole>UPI ID</Hole>),
};

/**
 * The cart of a theme. The lines, the prices and the way to the order are the same as in
 * the ordinary cart (components/cart/CartSidebar.jsx); only where things stand is new.
 */
export function OwnCart(props) {
  const { cart: real, deal: realDeal, isOpen, onClose, pickup = false, config, look, products, mostLoved, open, add, category, toProducts } = props; const { ct } = look; const [top, mid, end] = ct.rows[0].z;
  useScrollLock(isOpen && !inStudio);
  useEffect(() => { if (!isOpen) return undefined; const key = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); }, [isOpen, onClose]);
  // In Studio an empty cart shows two products of the shop, so there is something to see.
  const play = inStudio && !real.length; const cart = play ? sampleCart(products) : real;
  const deal = play ? null : realDeal; const how = pickup ? { ...config.cart, shippingCharge: 0, freeShippingAbove: 0 } : config.cart; const totals = calcCartTotals(deal ? deal.lines : cart, how);
  const count = cart.reduce((n, i) => n + i.qty, 0); const above = Number(how?.freeShippingAbove) > 0 && Number(how?.shippingCharge) > 0 ? Number(how.freeShippingAbove) : 0;
  const go = (f) => (...a) => { onClose(); setTimeout(() => f?.(...a), 60); };
  const c = { ...props, cart, deal, totals, count, free: { above, got: totals.subtotal }, days: String(how?.deliveryEstimate || (config.businessType === 'restaurant' ? '30 to 45 minutes' : '3 to 5 days')).trim(), see: go(open), add, products, mostLoved };
  const g = { ...gear({ config, look }, 'c'), cart: c, draw: IN_CART }; const head = top.filter((x) => x.p === 'head');
  const style = { '--cw': `${ct.w || 416}px`, '--cr': `${ct.r ?? look.r}px` };
  return (
    <Here.Provider value={{ config, look, products, category: go(category), toProducts: go(toProducts) }}>
      <div className="lkc-veil" data-open={isOpen || undefined} onClick={onClose} aria-hidden="true" />
      <aside className="lkc" role="dialog" aria-modal="true" aria-label="Shopping cart" data-at={ct.at} data-open={isOpen || undefined} data-tone={ct.rows[0].tone} data-st={spot('cart')} style={style}>
        {cart.length === 0 ? (
          <><div className="lks lkc-z" data-tone={ct.ht}><div className="lkp-z">{head.map((x, i) => <Piece key={i} x={x} g={g} at="cart" />)}</div></div>
            <div className="lks lkc-z lkc-mid" data-tone={ct.rows[0].tone}><div className="lkc-none"><ShoppingBag size={40} strokeWidth={1.4} /><b className="lk-h3">Your cart is empty</b><p>Put something in it and it waits for you here.</p><button type="button" className="lk-btn" onClick={onClose}>Start shopping</button></div></div></>
        ) : (
          <>{top.length > 0 && <div className="lks lkc-z" data-tone={ct.ht}><Zone list={top} g={g} at="ct:0:0" /></div>}
            <div className="lks lkc-z lkc-mid" data-tone={ct.rows[0].tone}><Zone list={mid} g={g} at="ct:0:1" /></div>
            {end.length > 0 && <div className="lks lkc-z lkc-end" data-tone={ct.et}><Zone list={end} g={g} at="ct:0:2" /></div>}</>
        )}
      </aside>
    </Here.Provider>
  );
}
