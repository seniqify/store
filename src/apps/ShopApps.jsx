import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronRight, Copy, Gift, Heart as HeartIcon, MessageCircle, Ruler, Share2, Truck, X } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { describeCoupon } from '../utils/offers';
import { shopPath } from '../utils/storeUrls';
import { resolveSelection } from '../utils/variants';
import { useScrollLock } from '../hooks/useScrollLock';
import { useShopApps } from './context';
import { arrivalDay, dayWords, sizesFor } from './apps.mjs';
import { keep, kept, takeCode, useKept, useSaved } from './saved';
import { tryingOn } from '../utils/tryOn.js';
import './apps.css';

/**
 * The widgets of the App store on a shop's page. This file is loaded only for a
 * shop that has one of them (live.js, useApps.js). Everything here is under .ap, and takes
 * its colours and letters from the shop's theme.
 */
const photoOf = (p) => (Array.isArray(p?.images) ? p.images.find(Boolean) : null) || p?.image || null;
const priceOf = (p) => resolveSelection(p, p?.variants?.options?.[0]?.name, []).price;
const prize = (c) => (c.discountType === 'flat' ? `${formatINR(c.discountValue)} off` : `${c.discountValue}% off`);
const rule = (c) => describeCoupon(c).split(' · ').slice(1).map((x) => x.replace(/^min /, 'on orders from ')).join(', ');
const today = () => Math.floor(Date.now() / 864e5);

/** A sheet from below on a phone, in the middle on a computer. */
export function Sheet({ title, onClose, children, foot, small }) {
  useScrollLock(true);
  const box = useRef(null); const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const d = box.current; if (!d.open) d.showModal();
    const cancel = (e) => { e.preventDefault(); close.current(); };
    d.addEventListener('cancel', cancel);
    return () => { d.removeEventListener('cancel', cancel); if (d.open) d.close(); };
  }, []);
  return (
    <dialog ref={box} className={`ap ap-sheet${small ? ' small' : ''}`} aria-label={title} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <header><h2>{title}</h2><button type="button" aria-label="Close" onClick={onClose}><X size={21} /></button></header>
      <div className="ap-in">{children}</div>
      {foot ? <footer>{foot}</footer> : null}
    </dialog>
  );
}

/* ── Save for later ─────────────────────────────────────────────────────── */
export function Heart({ product, big = false }) {
  const { config } = useShopApps(); const [list, flip] = useSaved(config.slug); const on = list.includes(String(product.id));
  return (
    <button type="button" className={`ap ap-heart${big ? ' big' : ''}`} aria-pressed={on} aria-label={on ? `Take ${product.name} out of your list` : `Save ${product.name} for later`} onClick={(e) => { e.stopPropagation(); flip(product.id); }}>
      <HeartIcon size={big ? 22 : 18} fill={on ? 'currentColor' : 'none'} strokeWidth={2.2} />
    </button>
  );
}
function SavedSheet({ products, flip, onClose }) {
  const { config } = useShopApps(); const navigate = useNavigate();
  const link = (p) => `${window.location.origin}${shopPath(config, { productId: p.id })}`;
  const words = (first) => encodeURIComponent(`${first}\n${products.slice(0, 20).map((p) => `• ${p.name}, ${formatINR(priceOf(p))}\n${link(p)}`).join('\n')}`);
  return (
    <Sheet title={products.length === 1 ? '1 thing you like' : `${products.length} things you like`} onClose={onClose}
      foot={products.length ? <><a className="ap-btn" href={`https://wa.me/${String(config.whatsappNumber || '').replace(/\D/g, '')}?text=${words('Hello! I like these:')}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />Ask the shop</a><a className="ap-btn line" href={`https://wa.me/?text=${words(`I like these at ${config.businessName}:`)}`} target="_blank" rel="noopener noreferrer"><Share2 size={18} />Send to family</a></> : null}>
      {products.length ? (
        <ul className="ap-list">
          {products.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onClose(); navigate(shopPath(config, { productId: p.id })); }}>{photoOf(p) ? <img src={photoOf(p)} alt="" /> : <i aria-hidden="true" />}<span><b>{p.name}</b>{p.inStock === false ? 'Sold out now' : formatINR(priceOf(p))}</span></button>
              <button type="button" aria-label={`Take ${p.name} out of the list`} onClick={() => flip(p.id)}><X size={18} /></button>
            </li>
          ))}
        </ul>
      ) : <p>Your list is empty. Tap the heart on a product to keep it here.</p>}
    </Sheet>
  );
}

/* ── a coupon, in words and ready to use ────────────────────────────────── */
function Code({ coupon }) {
  const { config } = useShopApps(); const [done, setDone] = useState(false);
  const copy = async () => { takeCode(config.slug, coupon.code); try { await navigator.clipboard.writeText(coupon.code); } catch { /* it waits in the order page anyway */ } setDone(true); };
  return (
    <>
      <button type="button" className="ap-code" onClick={copy} aria-label={`Use the code ${coupon.code}`}><b>{coupon.code}</b>{done ? <><Check size={17} />Kept</> : <><Copy size={16} />Use it</>}</button>
      <p className="ap-soft" role="status">{done ? 'It waits for you in the coupon box when you order.' : [prize(coupon), rule(coupon)].filter(Boolean).join(' ')}</p>
    </>
  );
}

/* ── Offer pop-up ───────────────────────────────────────────────────────── */
function OfferCard({ o }) {
  const { config } = useShopApps(); const { slug } = config; const [open, setOpen] = useState(false);
  useEffect(() => {
    const last = Number(kept(slug, 'offer')) || 0;
    if (!tryingOn && last && today() - last < o.again) return undefined;
    // It waits while the customer is in the cart, in a product or in the order page.
    let id = setTimeout(function look() {
      if (document.hidden || document.body.style.position === 'fixed') { id = setTimeout(look, 2500); return; }
      if (!tryingOn) keep(slug, 'offer', today());
      setOpen(true);
    }, (tryingOn ? 1 : o.wait) * 1000);
    return () => clearTimeout(id);
  }, [slug, o.again, o.wait]);
  if (!open) return null;
  const close = () => setOpen(false);
  return (
    <Sheet small title={o.title} onClose={close} foot={<button type="button" className="ap-btn" onClick={() => { if (o.coupon) takeCode(slug, o.coupon.code); close(); document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' }); }}>{o.button || 'See the products'}</button>}>
      {o.text ? <p className="ap-say">{o.text}</p> : null}
      {o.coupon ? <Code coupon={o.coupon} /> : null}
    </Sheet>
  );
}

/* ── Scratch card ───────────────────────────────────────────────────────── */
function Silver({ onDone }) {
  const box = useRef(null); const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    const c = box.current; const g = c.getContext('2d', { willReadFrequently: true }); const k = Math.min(2, window.devicePixelRatio || 1);
    const draw = () => {
      const w = c.clientWidth, h = c.clientHeight;
      c.width = w * k; c.height = h * k; g.scale(k, k);
      const f = g.createLinearGradient(0, 0, w, h); [['0', '#c9ced6'], ['.35', '#eef1f5'], ['.6', '#b4bac4'], ['1', '#dfe3e9']].forEach(([a, b]) => f.addColorStop(Number(a), b)); g.fillStyle = f; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(70,78,92,.16)'; for (let y = 8; y < h; y += 18) for (let x = (y % 36 ? 8 : 17); x < w; x += 18) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
      g.fillStyle = '#3c4452'; g.font = '600 19px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Scratch here', w / 2, h / 2 + 7);
      g.globalCompositeOperation = 'destination-out'; g.lineWidth = 42; g.lineCap = 'round'; g.lineJoin = 'round';
    };
    // The card opens after this runs: the silver is laid as soon as it has a size.
    const sized = new ResizeObserver(() => { if (c.clientWidth && c.width !== Math.floor(c.clientWidth * k)) draw(); }); sized.observe(c);
    let last = null; let n = 0;
    const at = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const move = (e) => {
      if (!last || !c.width) return; const p = at(e); g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; n += 1;
      if (n % 9) return;
      const d = g.getImageData(0, 0, c.width, c.height).data; let gone = 0, all = 0; for (let i = 3; i < d.length; i += 4 * 97) { all += 1; if (d[i] < 40) gone += 1; }
      if (gone / all > 0.46) { last = null; done.current(); }
    };
    const down = (e) => { last = at(e); c.setPointerCapture?.(e.pointerId); n = 8; move(e); }; const up = () => { last = null; };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    return () => { sized.disconnect(); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); };
  }, []);
  return <canvas ref={box} className="ap-silver" aria-hidden="true" />;
}
function ScratchSheet({ o, coupon, won, onWon, onClose }) {
  return (
    <Sheet small title={won ? 'You won' : o.title} onClose={onClose}>
      <div className="ap-card"><div>{won ? null : <small>Your prize</small>}<strong>{prize(coupon)}</strong>{rule(coupon) ? <small>{rule(coupon)}</small> : null}</div>{won ? null : <Silver onDone={onWon} />}</div>
      {won ? <Code coupon={coupon} /> : <button type="button" className="ap-link" onClick={onWon}>Show my prize</button>}
    </Sheet>
  );
}

/* ── the small buttons that wait at the edge of the page ────────────────── */
function Dock() {
  const { set, config } = useShopApps(); const { slug } = config; const [list, flip] = useSaved(slug); const card = useKept(slug, 'scratch'); const [open, setOpen] = useState('');
  const close = useCallback(() => setOpen(''), []);
  const liked = set.saved ? list.map((id) => (config.products || []).find((p) => String(p?.id) === id)).filter(Boolean) : [];
  const o = set.scratch; const mine = o && card && today() - card.day < o.again ? o.coupons.find((c) => c.code === card.code) : null;
  const play = () => { if (!mine) keep(slug, 'scratch', { code: o.coupons[Math.floor(Math.random() * o.coupons.length)].code, day: today(), won: false }); setOpen('scratch'); };
  useEffect(() => { if (tryingOn && o) keep(slug, 'scratch', null); }, [o, slug]);
  return (
    <>
      <div className="ap ap-dock">
        {o ? <button type="button" onClick={play}><Gift size={19} />{mine?.code && card.won ? mine.code : o.title}</button> : null}
        {liked.length ? <button type="button" onClick={() => setOpen('saved')}><HeartIcon size={19} fill="currentColor" />{liked.length} saved</button> : null}
      </div>
      {open === 'saved' ? <SavedSheet products={liked} flip={flip} onClose={close} /> : null}
      {open === 'scratch' && mine ? <ScratchSheet o={o} coupon={mine} won={card.won} onWon={() => keep(slug, 'scratch', { ...card, won: true })} onClose={close} /> : null}
    </>
  );
}

/** Everything that stands over the page. */
export function Over() {
  const { set, parts } = useShopApps();
  return <>{set.saved || set.scratch ? <Dock /> : null}{set['offer-card'] ? <OfferCard o={set['offer-card']} /> : null}{parts.OwnOver ? <parts.OwnOver /> : null}</>;
}

/* ── the product page: the day it arrives, and which size ───────────────── */
function Arrival({ o }) {
  const pin = useKept('all', 'pin') || ''; const [now] = useState(() => new Date());
  const found = pin.length === 6 ? arrivalDay(o, pin, now) : null;
  return (
    <div className="ap ap-when" data-app="arrival"><Truck size={21} />
      <label><span>{found ? <>Reaches you by <b>{dayWords(found.day)}</b></> : pin.length === 6 ? 'We do not know this PIN code. Please check it.' : 'When will it reach you?'}</span>
        <input value={pin} onChange={(e) => keep('all', 'pin', e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="postal-code" placeholder="PIN code" aria-label="Your PIN code" /></label>
    </div>
  );
}
function Sizes({ tables }) {
  const [open, setOpen] = useState(false); const [at, setAt] = useState(0); const t = tables[at] || tables[0];
  return (
    <>
      <button type="button" className="ap ap-size" data-app="sizes" onClick={() => setOpen(true)}><Ruler size={19} />Which size fits me?<ChevronRight size={18} /></button>
      {open ? (
        <Sheet title={t.title} onClose={() => setOpen(false)}>
          {tables.length > 1 ? <div className="ap-tabs">{tables.map((x, i) => <button key={x.title} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{x.title}</button>)}</div> : null}
          <div className="ap-table"><table><thead><tr>{t.head.map((h, i) => <th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{t.rows.map((r, i) => <tr key={i}>{r.map((c, j) => (j ? <td key={j}>{c}</td> : <th key={j} scope="row">{c}</th>))}</tr>)}</tbody></table></div>
          {t.note ? <p className="ap-soft">{t.note}</p> : null}
        </Sheet>
      ) : null}
    </>
  );
}
export function OnProduct({ product }) {
  const { set, parts } = useShopApps(); const tables = sizesFor(set.sizes, product);
  return <>{tables.length ? <Sizes tables={tables} /> : null}{set.arrival ? <Arrival o={set.arrival} /> : null}{parts.OwnOnProduct ? <parts.OwnOnProduct /> : null}</>;
}
