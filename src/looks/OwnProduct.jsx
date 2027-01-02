import { ArrowLeft, BadgeCheck, Check, ChevronDown, MessageCircle, Share2, ShoppingBag, Star } from 'lucide-react';
import FoodMark from '../components/product/FoodMark';
import { useProduct } from '../components/product/useProduct.js';
import { useShopApps } from '../apps/context.js';
import { useScrollLock } from '../hooks/useScrollLock';
import { onlineOnly } from '../utils/codChoice';
import { formatINR } from '../utils/currency';
import { proofFor } from '../utils/salesService';
import { isSoldOut, optionSoldOut } from '../utils/stockCount';
import { shopPath } from '../utils/storeUrls';
import { whatsappLink } from '../utils/theme';
import { inStudio } from '../utils/tryOn.js';
import { colours, gear, Here, reaches, spot } from './kit.js';
import { photoOf, shopFacts } from './looks.mjs';
import { Hole, Zone } from './Pieces.jsx';
import { Icon, Rail } from './Sec.jsx';
import { Sections } from './LookParts.jsx';

/**
 * The page of one product as the team designed it in PocketLink Studio (design.mjs,
 * `pp`): photos on one side, the words on the other, and what goes under both; then
 * sections of its own (`un`), the same for every product. The
 * sizes, the prices, the stock and the cart are those of the ordinary page
 * (components/product/useProduct.js); only where things stand is new.
 */

const Five = ({ n }) => <span className="lk-stars" role="img" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((k) => <Star key={k} size={16} fill={k <= Math.round(n) ? 'currentColor' : 'none'} strokeWidth={1.6} />)}</span>;

function Photos({ x, g }) {
  const { d, product, apps, page } = g; const { gallery, galleryRef: strip, onGalleryScroll, imgIdx, off, outOfStock } = d; const kind = x.k || ''; const list = kind === 'one' ? gallery.slice(0, 1) : gallery; const many = list.length > 1;
  const to = (i) => { const el = strip.current; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }); };
  return (
    <div className="lkd-pics" data-k={kind || undefined} data-n={list.length} data-sh={x.sh === 'whole' ? x.sh : undefined} style={x.sh ? { '--lk-ratio': x.sh === 'whole' ? '1' : x.sh } : undefined}>
      <div className="lkd-big">
        {list.length ? <div ref={strip} onScroll={onGalleryScroll} className="lkd-sl">{list.map((src, i) => <img key={src} src={src} alt={`${page.title}, photo ${i + 1}`} />)}</div> : <span className="lk-nopic">{page.title.charAt(0)}</span>}
        {off > 0 && <em className="lkd-off">{off}% off</em>}{apps?.set.saved && <apps.parts.Heart product={product} big />}{outOfStock && <span className="lkd-gone">Sold out</span>}
        {many && kind !== 'thumbs' && <span className="lkd-dots" aria-hidden="true">{list.map((src, i) => <i key={src} data-now={i === imgIdx || undefined} />)}</span>}
      </div>
      {many && (kind === 'thumbs' || kind === 'side') && <div className="lkd-th">{list.map((src, i) => <button key={src} type="button" aria-label={`Photo ${i + 1}`} aria-current={i === imgIdx || undefined} onClick={() => to(i)}><img src={src} alt="" /></button>)}</div>}
    </div>
  );
}
/** Its photos after the first, large, somewhere under it. Nothing for a product with one photo. */
function Shots({ x, g: { d, page } }) {
  const list = d.gallery.slice(1, 1 + (x.n || 4)); if (!list.length) return <Hole>More photos: this product has one</Hole>;
  return <div className="lkd-shots" data-k={x.k} data-n={list.length}>{list.map((src, i) => <img key={src} src={src} alt={`${page.title}, photo ${i + 2}`} loading="lazy" />)}</div>;
}
function Price({ x, g: { d, product } }) {
  const was = d.mrp && d.mrp > d.price;
  return (
    <div className="lkd-price" data-k={x.k}><b>{formatINR(d.price)}</b>{was && <s>{formatINR(d.mrp)}</s>}{x.k !== 'short' && d.off > 0 && <em>{d.off}% off</em>}
      {!x.k && d.saving > 0 && <span>You save {formatINR(d.saving)}</span>}{product._bxgy && <span>{product._bxgy.label}: {product._bxgy.text}</span>}{d.lowText && <span className="lkd-low">{d.lowText}</span>}</div>
  );
}
function Options({ x, g: { d, product } }) {
  const groups = [...(d.hasVariants ? [{ label: d.variants.label, now: d.selVariant, pick: d.setSelVariant, all: d.variants.options.map((o) => ({ name: o.name, gone: optionSoldOut(product, o.name), price: Number(o.price) || 0 })) }] : []),
    ...d.extras.map((e, i) => ({ label: e.label, now: d.selExtras[i] ?? e.options.find((o) => o.name)?.name, pick: (n) => d.pickExtra(i, n), all: e.options.filter((o) => o.name).map((o) => ({ name: o.name, plus: Number(o.addPrice) || 0 })) }))];
  if (!groups.length) return <Hole>Sizes and colours: this product has none</Hole>;
  return groups.map((r, k) => (
    <div key={`${r.label}${k}`} className="lkd-opt" data-k={x.k}><p id={`lkd-o${k}`}>{r.label}</p>
      {x.k === 'list' ? <span className="lkd-sel"><select aria-labelledby={`lkd-o${k}`} value={r.now ?? ''} onChange={(e) => r.pick(e.target.value)}>{r.all.map((o) => <option key={o.name} value={o.name} disabled={o.gone}>{o.name}{o.gone ? ', sold out' : o.plus ? `, ${formatINR(o.plus)} more` : ''}</option>)}</select><ChevronDown size={18} /></span>
        : <div role="group" aria-labelledby={`lkd-o${k}`}>{r.all.map((o) => <button key={o.name} type="button" disabled={o.gone} aria-pressed={o.name === r.now} onClick={() => r.pick(o.name)}>{o.name}{o.gone ? <small>Sold out</small> : x.k === 'boxes' && o.price > 0 ? <small>{formatINR(o.price)}</small> : o.plus ? <small>{formatINR(o.plus)} more</small> : null}</button>)}</div>}</div>
  ));
}
function Buy({ x, g, low = false }) {
  const { d, onViewCart } = g; const say = d.outOfStock ? 'Sold out' : d.added ? <><Check size={18} />In your cart</> : x.t || 'Add to cart'; const now = () => { d.handleAdd(); setTimeout(() => onViewCart?.(), 80); };
  return (
    <div className="lkd-buy" data-k={x.k} data-f={x.f}><button type="button" className={x.k === 'two' ? 'lk-btn lk-line' : 'lk-btn'} onClick={d.handleAdd} disabled={d.outOfStock}>{say}{x.k === 'price' && !low && !d.outOfStock && !d.added && <b>{formatINR(d.price)}</b>}</button>
      {x.k === 'two' && !d.outOfStock && <button type="button" className="lk-btn" onClick={now}>{x.t2 || 'Buy now'}</button>}</div>
  );
}
function Said({ x, g: { d } }) {
  const list = d.reviews.slice(0, x.n || 3); if (!list.length) return <Hole>Reviews of this product: it has none yet</Hole>;
  return <div className="lkd-said"><h2 className="lk-h3">{x.t || 'What buyers say'}</h2><p className="lk-avg"><b>{d.rating.avg}</b><Five n={d.rating.avg} /><span>{d.rating.count} {d.rating.count === 1 ? 'review' : 'reviews'}</span></p>
    <ul>{list.map((r) => <li key={r.id}><Five n={r.rating} />{r.comment && <p>{r.comment}</p>}<b>{r.customer_name}<small><BadgeCheck size={15} />Bought here</small></b>{r.reply && <p className="lkd-reply">{r.reply}</p>}</li>)}</ul></div>;
}
function Alike({ x, g: { s, product } }) {
  const can = (s.products || []).filter((p) => p.id !== product.id && photoOf(p) && !isSoldOut(p)); const same = can.filter((p) => p.category && p.category === product.category); const list = (same.length > 1 ? same : can).slice(0, x.n || 6);
  return list.length > 1 ? <div className="lkd-like"><h2 className="lk-h3">{x.t || 'You may also like'}</h2><Rail items={list} s={s} /></div> : <Hole>More products: this shop has too few</Hole>;
}
/** When it comes and how it is paid, in the shop's own words. */
function Comes({ g: { config } }) {
  const days = String(config.cart?.deliveryEstimate || '').trim(); const pickup = config.delivery?.mode === 'pickup'; const [first, pay] = shopFacts(config, { payOnline: onlineOnly(config.payments) });
  return <ul className="lkd-comes">{!pickup && days && <li><Icon k="truck" size={20} strokeWidth={1.8} /><span>{reaches(days)}</span></li>}<li><Icon k={pickup ? 'shop' : 'box'} size={20} strokeWidth={1.8} /><span>{first.title}{first.sub ? `, ${first.sub.charAt(0).toLowerCase()}${first.sub.slice(1)}` : ''}</span></li>{!pickup && pay && <li><Icon k={pay.icon} size={20} strokeWidth={1.8} /><span>{pay.title}</span></li>}</ul>;
}
const Words = ({ x, title, children }) => (x.k === 'fold' ? <details className="lkd-fold"><summary>{title}<ChevronDown size={19} /></summary>{children}</details> : <div className="lkd-about"><h2 className="lk-h3">{title}</h2>{children}</div>);

/** The pieces only the page of a product has. */
const ON_PAGE = {
  pics: (x, g) => <Photos x={x} g={g} />, shots: (x, g) => <Shots x={x} g={g} />, price: (x, g) => <Price x={x} g={g} />, opts: (x, g) => <Options x={x} g={g} />,
  title: (x, { page, product, d }) => <div className="lkd-title">{product.foodType && <FoodMark type={product.foodType} />}<h1 className="lk-h1" data-size={x.z === 'xl' ? 'l' : x.z === 'l' ? 'm' : 's'}>{page.title}</h1>{product.unit && !d.hasVariants && <p>{product.unit}</p>}</div>,
  // What a widget of the shop shows with a product (the day it arrives, sizes, one made in Studio) always comes after the button.
  buy: (x, g) => <><Buy x={x} g={g} />{g.apps && <g.apps.parts.OnProduct product={g.product} />}</>,
  kind: (x, { s, config, product }) => { const c = (config.categories || []).find((k) => k.id === product.category && k.id !== 'all'); return c ? <button type="button" className="lkp-link" onClick={() => s.category(c.id)}>{c.label}</button> : <Hole>Category</Hole>; },
  rate: (x, { d, rating }) => { const r = d.rating.count ? d.rating : rating; return r?.count > 0 ? <p className="lkd-rate"><Five n={r.avg} /><b>{r.avg}</b><span>{r.count} {r.count === 1 ? 'review' : 'reviews'}{d.rating.count ? '' : ' of the shop'}</span></p> : <Hole>Stars: no reviews yet</Hole>; },
  sold: (x, { s, product }) => { const p = proofFor(s.salesMap?.get(product.name)); return p ? <p className="lkp-ic"><Icon k={p.hot ? 'flame' : 'tick'} size={19} />{p.text}</p> : <Hole>How many were sold: too few yet</Hole>; },
  about: (x, { page }) => (page.about ? <Words x={x} title={x.t || 'About this product'}><p className="lkd-text">{page.about}</p></Words> : <Hole>About the product: nothing written yet</Hole>),
  attrs: (x, { d }) => { if (!d.attrs.length) return <Hole>Details: this product has none</Hole>; return <div className="lkd-attrs" data-k={x.k}><h2 className="lk-h3">{x.t || 'Details'}</h2><ul>{d.attrs.map((a, i) => <li key={`${a.key || a.label}${i}`}>{!x.k && <Check size={18} strokeWidth={2.4} />}{a.label && <span>{a.label}</span>}<b>{a.value}</b></li>)}</ul></div>; },
  comes: (x, g) => <Comes g={g} />,
  ask: (x, { config, page, product }) => (config.whatsappNumber ? <a className="lk-btn lk-green" href={whatsappLink(config.whatsappNumber, config.businessName, `Hello! I have a question about ${page.title}:\n${window.location.origin}${shopPath(config, { productId: product.id })}`)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} />{x.t || 'Ask about it on WhatsApp'}</a> : <Hole>WhatsApp</Hole>),
  share: (x, { d }) => <button type="button" className="lkp-link" onClick={d.handleShare}>{d.shared ? <Check size={17} /> : <Share2 size={17} />}{d.shared ? 'Link copied' : 'Share'}</button>,
  said: (x, g) => <Said x={x} g={g} />, like: (x, g) => <Alike x={x} g={g} />,
};

/** Photos and words side by side on a computer: w is the share of the photos. */
const sides = (w = 52, flip) => { const a = `minmax(0, ${w}fr)`, b = `minmax(0, ${100 - w}fr)`; return flip ? `${b} ${a}` : `${a} ${b}`; };
export function OwnProduct({ product, shown = null, onClose, onAddToCart, onViewCart, rating, itemCount = 0, config, look, s, still = false }) {
  const { pp } = look; const row = pp.rows[0]; const [left, right, under] = row.z; const apps = useShopApps(); useScrollLock(!inStudio && !still);   // `still`: only a picture of it
  const d = useProduct({ product, config, onAddToCart }); const page = { title: shown?.name || product.name, about: shown?.about || product.description };
  const buy = row.z.flat().find((x) => x.p === 'buy'); const scene = { ...s, now: product.id, mostLoved: (s.mostLoved || []).filter((p) => p.id !== product.id), facts: shopFacts(config, { payOnline: onlineOnly(config.payments) }), category: (id) => { onClose(); setTimeout(() => s.category(id), 80); }, toProducts: () => { onClose(); setTimeout(() => s.toProducts(), 80); } };
  const g = { ...gear({ config, look }, 'p'), product, page, d, s: scene, apps, rating, onViewCart, draw: ON_PAGE };
  return (
    <Here.Provider value={scene}>
      <div className="lks lkd" role="dialog" aria-label={page.title} data-tone={row.col ? 'own' : row.tone} data-bar={pp.bar} data-lay={pp.lay === 'rise' ? pp.lay : undefined} data-amb={pp.amb || undefined} data-st={spot('product')} data-item={spot(product.id)} style={row.col ? colours(row.col, look) : undefined}>
        {pp.amb && <span className="lkd-amb" aria-hidden="true">{d.gallery[0] && <img src={d.gallery[0]} alt="" />}</span>}
        <div className="lkd-top"><button type="button" className="lkh-ib" onClick={onClose} aria-label="Back"><ArrowLeft size={22} /></button><b>{pp.tb === 'item' ? page.title : pp.tb ? null : config.businessName}</b>
          <button type="button" className="lkh-ib" onClick={d.handleShare} aria-label={d.shared ? 'Link copied' : 'Share this product'}>{d.shared ? <Check size={20} /> : <Share2 size={20} />}</button>
          <button type="button" className="lkh-ib" onClick={onViewCart} aria-label={itemCount ? `Open cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}` : 'Open cart'}><ShoppingBag size={21} />{itemCount > 0 && <em>{itemCount > 99 ? '99+' : itemCount}</em>}</button></div>
        <div className="lkd-scroll">
          <div className="lkd-in" data-lay={pp.lay} data-wide={pp.wide || undefined} data-move={pp.move || undefined} style={{ '--cols': sides(pp.w, pp.lay === 'flip'), ...(pp.g !== undefined ? { '--g': `${pp.g}px` } : {}) }}>
            <div className="lkd-two"><Zone list={left} g={g} at="pp:0:0" data-side="l" /><Zone list={right} g={g} at="pp:0:1" data-side="r" /></div>{under.length > 0 && <Zone list={under} g={g} at="pp:0:2" data-side="u" />}
          </div>
          {look.un?.length > 0 && <div className="lkd-more"><Sections given={look.un} s={scene} where="un" /></div>}
        </div>
        {pp.bar !== 'no' && <div className="lkd-bar"><span><b>{formatINR(d.price)}</b>{d.mrp > d.price && <s>{formatINR(d.mrp)}</s>}</span><Buy x={{ ...buy, k: '' }} g={g} low /></div>}
      </div>
    </Here.Provider>
  );
}
