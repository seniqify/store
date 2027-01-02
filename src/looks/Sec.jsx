import { useContext, useId } from 'react';
import ProductCard from '../components/product/ProductCard';
import { proofFor } from '../utils/salesService';
import { boxOf, Here, ICON, Mark, qtyOf, wayTo } from './kit.js';

/** The pieces every part of a theme is made with: a section, its heading, products in a grid or a row. */
export function Sec({ deco = '', children, ...rest }) {
  return (
    <Shell {...rest} deco={deco}>
      {deco === 'toran' ? <Toran /> : deco === 'waves' ? <Leheriya /> : deco ? <span className="lk-pat" data-d={deco === 'buti' ? undefined : deco} aria-hidden="true" /> : null}
      <div className="lkw">{children}</div>
    </Shell>
  );
}
/** A section without the column its words stand in: a photo from edge to edge has its own. */
export function Shell({ tone = '', edge = '', deco = '', side, b, id, className = '', children, ...rest }) {
  const { a, style, pic, tone: own } = boxOf(b, useContext(Here));
  return (
    <section id={id} className={['lks', className].join(' ')} data-tone={own || tone || undefined} data-edge={(!pic && edge) || undefined} data-deco={deco && deco !== 'buti' ? deco : undefined} data-side={side || undefined} data-st={useContext(Mark)} {...rest} {...a} style={style}>
      {pic && <span className="lk-behind" data-light={b.light || undefined} aria-hidden="true"><img src={pic.src} alt="" loading="lazy" /></span>}
      {children}
    </section>
  );
}

export function Head({ children, more, onMore }) {
  return (
    <div className="lk-head">
      <h2 className="lk-h2">{children}</h2>
      {more && <button type="button" className="lk-more" onClick={onMore}>{more}</button>}
    </div>
  );
}

export function Card({ p, s }) {
  return (
    <ProductCard product={p} cartQty={qtyOf(s.cart, p.id)} onAddToCart={s.add} onIncrease={s.inc} onDecrease={s.dec} onSetQty={s.setQty} onOpen={s.open}
      proof={s.salesMap ? proofFor(s.salesMap.get(p.name)) : null} premium showUnit={s.look.unit} />
  );
}
export const Cards = ({ items, s }) => <div className="lk-grid">{items.map((p) => <Card key={p.id} p={p} s={s} />)}</div>;
// Another order is another row: a row that only changed would stay scrolled to where its first one went.
export const Rail = ({ items, s }) => <div key={items.map((p) => p.id).join()} className="lk-rail lk-bleed">{items.map((p) => <div key={p.id} className="lk-railcard"><Card p={p} s={s} /></div>)}</div>;

/** A button to the products, a category, WhatsApp, the phone or the map. Nothing when this shop has none of it, or to the products (`sure`). */
export function Go({ to = '', className, children, label, sure = false, ...rest }) {
  const s = useContext(Here); const way = wayTo(to, s) || (sure ? wayTo('', s) : null); if (!way) return null;
  const inside = children || way.word;
  return way.href ? <a className={className} href={way.href} aria-label={label} {...(way.out ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...rest}>{inside}</a> : <button type="button" className={className} aria-label={label} onClick={way.tap} {...rest}>{inside}</button>;
}
export function Icon({ k, size = 22, ...rest }) { const I = ICON[k]; return I ? <I size={size} {...rest} /> : null; }

/* drawings that take the theme's colours */

// Mango leaves and marigolds on a string, as long as the page is wide.
export function Toran() {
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

export function Petals() {
  return (
    <svg viewBox="-100 -100 200 200" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => <path key={i} transform={`rotate(${i * 15})`} d="M0-99c10 8 10 24 0 33-10-9-10-25 0-33z" fill={i % 2 ? '#ffd24a' : 'var(--lk-ac)'} />)}
    </svg>
  );
}

// Slanted waves of a leheriya dye.
export function Leheriya() {
  const id = useId();
  return (
    <svg className="lk-leher" aria-hidden="true" width="100%" height="100%">
      <defs><pattern id={id} width="120" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><path d="M0 13q15-11 30 0t30 0 30 0 30 0" fill="none" stroke="currentColor" strokeWidth="2.2" /></pattern></defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
