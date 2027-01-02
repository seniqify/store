import { useContext, useEffect, useRef, useState } from 'react';
import { BadgeCheck, Check, ChevronLeft, ChevronRight, Copy, MessageCircle, Play, Plus, Star } from 'lucide-react';
import { formatINR } from '../utils/currency';
import { isSoldOut } from '../utils/stockCount';
import { reviewStats } from '../utils/reviewService';
import { takeCode, useKept } from '../apps/saved.js';
import { firstQuestions } from '../apps/apps.mjs';
import { inStudio, tryingOn } from '../utils/tryOn.js';
import { categoryPhotos, heroPhotos, photoChoices, photoOf, withPhoto } from './looks.mjs';
import { ownPart } from './ownParts.mjs';
import { at, Mark, photoAt, reaches, showing } from './kit.js';
import { Cards, Go, Head, Icon, Rail, Sec } from './Sec.jsx';
import { left, salesNow, useNow, useReviews } from './live.js';
import { Cols, Free } from './Blocks.jsx';

/**
 * The sections themes made in PocketLink Studio can have since 2 January 2027:
 * photos, a video, questions, offers... Each shows what the shop itself has, or what
 * its owner gave for it (ownParts.mjs). With nothing to show it is not on the page;
 * in Studio and while a theme is tried on, an example stands there and says so.
 */

const Example = ({ children = inStudio ? 'Example. Each shop shows its own here.' : 'Example. Your own comes here.' }) => <p className="lk-example">{children}</p>;
const mine = (id, s) => ownPart(id, s.look, s.config);

/* ── photos ─────────────────────────────────────────────────────────────── */

// One after the other, by a swipe, the arrows, the dots, or by itself every few seconds.
function Slides({ items, kind, shape, every }) {
  const box = useRef(null); const [i, setI] = useState(0); const [held, setHeld] = useState(false); const n = items.length;
  const go = (k) => { const el = box.current; const x = el?.children[(k + n) % n]; if (x) el.scrollTo({ left: x.offsetLeft - (el.clientWidth - x.offsetWidth) / 2, behavior: 'smooth' }); };
  const onScroll = () => { const el = box.current; const mid = el.scrollLeft + el.clientWidth / 2; let best = 0; [...el.children].forEach((x, k) => { if (Math.abs(x.offsetLeft + x.offsetWidth / 2 - mid) < Math.abs(el.children[best].offsetLeft + el.children[best].offsetWidth / 2 - mid)) best = k; }); setI(best); };
  const move = useRef(go); useEffect(() => { move.current = go; });
  useEffect(() => {
    if (!every || held || n < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setInterval(() => { if (!document.hidden) move.current(i + 1); }, every * 1000); return () => clearInterval(t);
  }, [every, held, n, i]);
  return (
    <div className="lk-slides" data-k={kind || undefined} data-sh={shape || undefined} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <div ref={box} className="lk-sl" onScroll={onScroll}>
        {items.map((x, k) => (
          <figure key={x.src + k} aria-label={`${k + 1} of ${n}`}>
            <img src={x.src} alt={x.t || ''} loading={k ? 'lazy' : undefined} />
            {(x.t || x.s || x.to !== undefined || x.tap) && <figcaption className="lk-words">{x.t && <h3 className="lk-h2">{x.t}</h3>}{x.s && <p className="lk-lead">{x.s}</p>}{x.tap ? <button type="button" className="lk-btn" onClick={x.tap}>{x.go || 'See them'}</button> : x.to !== undefined && <Go to={x.to} className="lk-btn">{x.go}</Go>}</figcaption>}
          </figure>
        ))}
      </div>
      {n > 1 && <><button type="button" className="lk-slb" onClick={() => go(i - 1)} aria-label="Photo before"><ChevronLeft size={24} /></button><button type="button" className="lk-slb" onClick={() => go(i + 1)} aria-label="Next photo"><ChevronRight size={24} /></button>
        <div className="lk-dots">{items.map((x, k) => <button key={k} type="button" aria-label={`Photo ${k + 1}`} aria-current={k === i || undefined} onClick={() => go(k)} />)}</div></>}
    </div>
  );
}
function Slider({ s, o }) {
  const own = mine('slider', s); const top = heroPhotos(s.config, s.look, s.products, 1)[0]?.src; const cover = s.config.coverImage;
  // Without photos of the owner: the cover, then the categories with a photo.
  // A place with rooms or services shows those.
  const auto = own ? [] : s.photos ? photoChoices(s.config).filter((p) => p.id !== 'cover').slice(0, o.n || 5).map((p) => ({ src: p.src, t: p.label === 'Our work' ? '' : p.label })) : [...(cover && cover !== top ? [{ src: cover, t: s.config.tagline || s.config.businessName, tap: s.toProducts, go: 'Shop now' }] : []), ...categoryPhotos(s.config, s.products).filter((c) => c.src).sort((a, b) => b.n - a.n).map((c) => ({ src: c.src, t: c.label, s: `${c.n} ${c.n === 1 ? 'product' : 'products'}`, tap: () => s.category(c.id), go: 'See them' }))].slice(0, o.n || 5);
  const items = own ? own.list : auto; if (items.length < 2) return null;
  const title = own?.title || o.title;
  return <Sec {...at(o)} className="lk-slider">{title && <Head>{title}</Head>}<Slides items={items} kind={o.k} shape={o.sh} every={o.every ?? 5} /></Sec>;
}

function Photo({ s, o }) {
  const pic = photoAt(o.src || 'cover', s); if (!pic) return null;
  const words = o.title || o.x || o.go; const whole = !words || (!o.go && o.to);
  return (
    <Sec {...at(o)} className="lk-photo">
      <figure className="lk-ph1" data-sh={o.sh} data-k={o.k} data-bare={words ? undefined : true}>
        <span className="lk-ph1p"><img src={pic.src} alt={o.title || ''} loading="lazy" /></span>
        {words && <figcaption className="lk-words">{o.title && <h2 className="lk-h1" data-size={o.title.length <= 26 ? 'm' : 's'}>{o.title}</h2>}{o.x && <p className="lk-lead">{o.x}</p>}{o.go && <Go to={o.to} className="lk-btn">{o.go}</Go>}</figcaption>}
        {whole && (o.to || pic.id !== undefined) && (o.to ? <Go to={o.to} className="lk-ph1a" label={o.title || undefined}>{' '}</Go> : <button type="button" className="lk-ph1a" aria-label={pic.name} onClick={() => s.open(pic.id)} />)}
      </figure>
    </Sec>
  );
}

function Gallery({ s, o }) {
  const own = mine('gallery', s); const n = o.n || (o.k === 'mosaic' ? 5 : 8);
  const seen = new Set(heroPhotos(s.config, s.look, s.products, 3).map((p) => p.src));
  const items = own ? own.list.slice(0, n).map((src) => ({ src })) : s.photos ? photoChoices(s.config).filter((p) => p.id !== 'cover').slice(0, n).map((p) => ({ src: p.src })) : withPhoto(s.products).filter((p) => !seen.has(photoOf(p)) && !isSoldOut(p)).slice(0, n).map((p) => ({ src: photoOf(p), id: p.id, name: p.name }));
  if (items.length < 3) return null;
  const title = own?.title || o.title;
  return (
    <Sec {...at(o)} className="lk-galsec">{title && <Head>{title}</Head>}
      <div className={o.k === 'swipe' ? 'lk-gal lk-rail lk-bleed' : 'lk-gal'} data-k={o.k} data-n={items.length} style={o.k === 'round' ? { '--n': items.length > 8 ? Math.ceil(items.length / 2) : items.length } : undefined}>{items.map((x) => (x.id === undefined ? <span key={x.src}><img src={x.src} alt="" loading="lazy" /></span> : <button key={x.src} type="button" onClick={() => s.open(x.id)} aria-label={x.name}><img src={x.src} alt={x.name} loading="lazy" /></button>))}</div>
    </Sec>
  );
}

function Before({ s, o }) {
  const own = mine('before-after', s); const pics = withPhoto(s.products).map(photoOf);
  const all = own?.list || (showing && pics.length > 1 ? [{ a: pics[0], b: pics[1], t: '' }] : []); if (!all.length) return null;
  return <Sec {...at(o)}><Head>{own?.title || o.title || 'Before and after'}</Head><div className="lk-ba" data-n={Math.min(3, all.length)}>{all.map((x) => <Wipe key={x.a + x.b} x={x} />)}</div>{!own && <Example />}</Sec>;
}
function Wipe({ x }) {
  const [cut, setCut] = useState(50);
  return (
    <figure style={{ '--cut': `${cut}%` }}>
      <div><img src={x.a} alt={`Before: ${x.t || 'the work'}`} loading="lazy" /><img src={x.b} alt={`After: ${x.t || 'the work'}`} loading="lazy" /><b>Before</b><b>After</b><i aria-hidden="true" />
        <input type="range" min="0" max="100" value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label={`Slide from before to after${x.t ? `: ${x.t}` : ''}`} /></div>
      {x.t && <figcaption>{x.t}</figcaption>}
    </figure>
  );
}

/* ── words and films ────────────────────────────────────────────────────── */

const paras = (t) => t.split(/\n+/).map((p, i) => <p key={i} className="lk-lead">{p}</p>);
function Text({ o }) {
  const none = !o.title && !o.x && !o.go; if (none && !inStudio) return null;
  return <Sec {...at(o)} className="lk-text"><div className="lk-words" data-k={o.k}>{none ? <><h2 className="lk-h2">Your heading</h2><p className="lk-lead">Write what you want to say here, on the right side of Studio.</p></> : <>{o.title && <h2 className={o.k === 'big' ? 'lk-h1' : 'lk-h2'} data-size={o.title.length <= 26 ? 'l' : 'm'}>{o.title}</h2>}{o.x && paras(o.x)}{o.go && <Go to={o.to} className="lk-btn">{o.go}</Go>}</>}</div></Sec>;
}

// Nothing is asked from YouTube until somebody presses play, apart from the small picture.
function Videos({ s, o }) {
  const own = mine('videos', s); const [on, setOn] = useState('');
  const all = own?.list || (o.v || []).map((id) => ({ id, tall: false, t: '' }));
  if (!all.length && !showing) return null;
  const one = (v) => (
    <figure key={v.id} data-tall={v.tall || undefined}>
      {on === v.id ? <iframe src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`} title={v.t || 'Video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
        : <button type="button" aria-label={`Play ${v.t || 'the video'}`} onClick={() => setOn(v.id)}><img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" /><i aria-hidden="true"><Play size={26} fill="currentColor" /></i></button>}
      {v.t && <figcaption>{v.t}</figcaption>}
    </figure>
  );
  return <Sec {...at(o)} className="lk-vidsec"><Head>{own?.title || o.title || 'Watch us'}</Head><div className="lk-vid" data-k={o.k} data-n={Math.max(1, all.length)}>{all.length ? all.map(one) : withPhoto(s.products).slice(0, o.k === 'big' ? 1 : 3).map((p) => <figure key={p.id}><button type="button"><img src={photoOf(p)} alt="" /><i aria-hidden="true"><Play size={26} fill="currentColor" /></i></button></figure>)}</div>{!all.length && <Example>{inStudio ? 'Example. Paste YouTube links on the right, or leave it to each shop.' : 'Example. Your own video comes here.'}</Example>}</Sec>;
}

const SAMPLE_STORY = 'We started with one small shelf and a few things we loved. Today families from many towns order from us, and we still pack every parcel ourselves.';
function Story({ s, o }) {
  const own = mine('story', s); if (!own && !showing) return null;
  const photo = own ? own.photo : photoOf(withPhoto(s.products)[2] || withPhoto(s.products)[0]);
  return (
    <Sec {...at(o)}>
      <div className="lk-story" data-k={o.k} data-plain={photo ? undefined : true}>{photo && <img src={photo} alt="" loading="lazy" />}
        <div className="lk-words"><h2 className="lk-h2">{own?.title || o.title || 'Our story'}</h2>{own?.since && <p className="lk-since">Since {own.since}</p>}{paras(own?.text || SAMPLE_STORY)}{own?.sign && <p className="lk-sign">{own.sign}</p>}</div></div>
      {!own && <Example />}
    </Sec>
  );
}

// Three steps that are true for every shop here, until the team writes its own.
function Steps({ s, o }) {
  const facts = s.facts || []; const pay = facts.find((f) => f.icon === 'cash' || f.icon === 'card'); const pickup = s.config.delivery?.mode === 'pickup'; const days = String(s.config.cart?.deliveryEstimate || '').trim();
  const all = o.items || s.steps || [{ i: 'heart', t: 'Choose what you like', s: 'Pick the size or colour and put it in the cart.' }, { i: 'pin', t: 'Tell us who and where', s: 'Your name, phone and address. No account is needed.' }, pickup ? { i: 'shop', t: 'Pick it up', s: s.config.city ? `From our shop in ${s.config.city}.` : 'From our shop.' } : { i: 'truck', t: pay?.icon === 'cash' ? 'Pay when it comes' : 'It comes to you', s: days ? `${reaches(days)}.` : 'You get a link that shows where your order is.' }];
  return <Sec {...at(o)}><Head>{o.title || s.stepsTitle || 'How to order'}</Head><ol className="lk-steps" data-k={o.k} data-n={all.length}>{all.map((x, i) => <li key={x.t + i}><span>{x.i ? <Icon k={x.i} size={24} strokeWidth={1.8} /> : i + 1}</span><div><b className="lk-h3">{x.t}</b>{x.s && <p>{x.s}</p>}</div></li>)}</ol></Sec>;
}

function Questions({ s, o }) {
  const own = mine('questions', s); const all = own?.list || s.faq || firstQuestions(s.config);
  return <Sec {...at(o)}><Head>{own?.title || o.title || 'Questions'}</Head><div className="lk-qa" data-k={o.k}>{all.map((x) => <details key={x.q}><summary>{x.q}<Plus size={20} /></summary><p>{x.a}</p></details>)}</div></Sec>;
}

function Notice({ s, o }) {
  const words = o.title || s.config.promoText || s.config.promoHeading; if (!words && !showing) return null;
  return <Sec {...at(o)} className="lk-notice"><p>{o.i && <Icon k={o.i} size={19} />}<span>{words || 'Write a short line here: a holiday, a new thing, a last day to order.'}</span>{o.go && <Go to={o.to} className="lk-nlink">{o.go}</Go>}</p></Sec>;
}
const Gap = ({ o }) => <div className="lk-gap" data-tone={o.tone} data-on={o.b?.on} data-st={useContext(Mark)} style={{ '--gap': `${o.n || 40}px` }} aria-hidden="true" />;

/* ── what others say, what is true ──────────────────────────────────────── */

const Stars = ({ n }) => <span className="lk-stars" role="img" aria-label={`${n} out of 5 stars`}>{[1, 2, 3, 4, 5].map((k) => <Star key={k} size={17} fill={k <= Math.round(n) ? 'currentColor' : 'none'} strokeWidth={1.6} />)}</span>;
function Reviews({ s, o }) {
  const all = useReviews(s.config.slug); const { avg, count } = reviewStats(all || []); const said = (all || []).filter((r) => r.comment).slice(0, o.n || 6);
  if (!said.length && !showing) return null;
  const one = (r, i) => <li key={r.id ?? i}><Stars n={r.rating} /><p>{r.comment}</p><b>{r.customer_name}{r.verified && <small><BadgeCheck size={15} />Bought here</small>}</b></li>;
  return (
    <Sec {...at(o)}><Head>{o.title || 'What our customers say'}</Head>
      {count > 0 && <p className="lk-avg"><b>{avg}</b><Stars n={avg} /><span>{count} {count === 1 ? 'review' : 'reviews'}</span></p>}
      <ul className={o.k ? 'lk-rev' : 'lk-rev lk-rail lk-bleed'} data-k={o.k}>{said.length ? said.map(one) : [0, 1, 2].map((k) => <li key={k} className="lk-blank"><Stars n={5} /><p /><p /><b /></li>)}</ul>
      {!said.length && <Example>Example. Real reviews of the shop come here by themselves.</Example>}
    </Sec>
  );
}

// Only what can be counted. Less than two things worth saying: no section.
function Numbers({ s, o }) {
  const all = useReviews(s.config.slug); const { avg, count } = reviewStats(all || []); const since = mine('story', s)?.since;
  const sold = s.salesMap?.size ? s.products.reduce((n, p) => n + (s.salesMap.get(p.name)?.sold || 0), 0) : 0; const round = (n) => { const step = n >= 1000 ? 100 : n >= 100 ? 50 : 10; return `${(Math.floor(n / step) * step).toLocaleString('en-IN')}+`; };
  const cats = categoryPhotos(s.config, s.products).length;
  const list = [sold >= 50 && [round(sold), 'sold'], s.products.length >= 12 && [s.products.length.toLocaleString('en-IN'), 'products'], count >= 3 && [avg, `from ${count} reviews`], since && [since, 'open since'], cats >= 3 && [String(cats), 'kinds of products']].filter(Boolean).slice(0, 4);
  if (list.length < 2) return showing ? <Sec {...at(o)}>{o.title && <Head>{o.title}</Head>}<Example>Numbers of the shop: how much was sold, how many products, its stars. This shop does not have enough yet.</Example></Sec> : null;
  return <Sec {...at(o)}>{o.title && <Head>{o.title}</Head>}<ul className="lk-nums" data-n={list.length}>{list.map(([n, t]) => <li key={t}><b>{n}</b><span>{t}</span></li>)}</ul></Sec>;
}

/* ── products ───────────────────────────────────────────────────────────── */

function Tabs({ s, o }) {
  const cats = categoryPhotos(s.config, s.products).sort((a, b) => b.n - a.n).slice(0, 6); const [at1, setAt] = useState('');
  const inside = (id) => { const l = s.products.filter((p) => p.category === id && !isSoldOut(p)).slice(0, o.n || 8); return l.length > 4 && l.length % 2 ? l.slice(0, -1) : l; }; // no card alone in a row
  const has = cats.filter((c) => inside(c.id).length > 1); if (has.length < 2) return null;
  const now = has.find((c) => c.id === at1) || has[0];
  return (
    <Sec {...at(o)}><Head more="See all" onMore={() => s.category(now.id)}>{o.title || 'Find your favourite'}</Head>
      <div className="lk-rail lk-bleed lk-chips" role="tablist">{has.map((c) => <button key={c.id} type="button" role="tab" aria-selected={c === now} aria-pressed={c === now} onClick={() => setAt(c.id)}>{c.label}</button>)}</div>
      <Cards items={inside(now.id)} s={s} />
    </Sec>
  );
}

function Seen({ s, o }) {
  const ids = useKept(s.config.slug, 'seen'); const by = new Map(s.products.map((p) => [String(p.id), p]));
  const all = (Array.isArray(ids) ? ids : []).map((id) => by.get(id)).filter((p) => p && p.id !== s.now).slice(0, 10); const items = all.length > 1 ? all : showing ? s.products.slice(0, 5) : [];
  if (!items.length) return null;
  return <Sec {...at(o)}><Head>{o.title || 'You looked at these'}</Head><Rail items={items} s={s} />{all.length < 2 && <Example>Example. A customer sees the products they opened.</Example>}</Sec>;
}

/* ── offers ─────────────────────────────────────────────────────────────── */

const Time = ({ end, now }) => <span className="lk-time" role="timer">{left(end, now).map(([n, w]) => <span key={w}><b>{n}</b><small>{w}</small></span>)}</span>;
const inTwoDays = (now) => new Date(now.getTime() + 2 * 864e5 - 5000);
function Sale({ s, o }) {
  const now = useNow(30_000); const all = salesNow(s.config, now).slice(0, 6); const list = all.length ? all : showing ? [{ id: 'x', name: 'Weekend sale', cut: '10% off', when: 'Every weekend', category: '' }] : [];
  if (!list.length) return null;
  return (
    <Sec {...at(o)}><Head>{o.title || 'Offers now'}</Head>
      <div className="lk-offers" data-sale data-n={Math.min(3, list.length)}>{list.map((x) => <button key={x.id} type="button" onClick={() => (x.category ? s.category(x.category) : s.toProducts())}><b>{x.cut}</b><span>{x.name}</span>{x.when && <small>{x.when}</small>}</button>)}</div>
      {!all.length && <Example>Example. The shop’s own offers come here while they run.</Example>}
    </Sec>
  );
}
function Clock({ s, o }) {
  const [start] = useState(() => new Date()); const live = salesNow(s.config, start).some((x) => x.end); const now = useNow(live || showing ? 1000 : 0);
  const real = salesNow(s.config, now).find((x) => x.end); const sale = real || (showing ? { name: 'Weekend sale', cut: '10% off', end: inTwoDays(start) } : null);
  if (!sale) return null;
  return <Sec {...at(o)} className="lk-clock"><div data-k={o.k} data-sale><div><h2 className="lk-h2">{o.title || sale.name}</h2><p className="lk-lead">{sale.cut}. It ends in</p></div><Time end={sale.end} now={now} /><button type="button" className="lk-btn" onClick={() => (sale.category ? s.category(sale.category) : s.toProducts())}>Shop the sale</button></div>{!real && <Example>Example. It shows only while an offer with a last day runs.</Example>}</Sec>;
}

function Ticket({ c, slug }) {
  const [took, setTook] = useState(false); const off = c.discountType === 'flat' ? `${formatINR(Number(c.discountValue))} off` : `${c.discountValue}% off`;
  const day = c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) : '';
  return <li><div><b>{off}</b><span>{[c.minOrder ? `On orders above ${formatINR(Number(c.minOrder))}` : 'On your order', day && `until ${day}`].filter(Boolean).join(', ')}</span></div><button type="button" onClick={() => { if (!tryingOn) takeCode(slug, c.code); navigator.clipboard?.writeText(c.code).catch(() => {}); setTook(true); }}><em>{c.code}</em><small>{took ? <><Check size={14} />Ready in your order</> : <><Copy size={14} />Take this code</>}</small></button></li>;
}
function Coupons({ s, o }) {
  const own = mine('coupon', s); if (!own && !showing) return null;
  return <Sec {...at(o)}><Head>{own?.title || o.title || 'A code for you'}</Head><ul className="lk-tickets" data-k={o.k} data-n={own?.list.length || 1}>{(own?.list || [{ code: 'SAMPLE10', discountType: 'percent', discountValue: 10 }]).map((c) => <Ticket key={c.code} c={c} slug={s.config.slug} />)}</ul>{!own && <Example>{inStudio ? 'Example. The owner chooses which codes stand here.' : 'Example. You choose which of your codes stand here.'}</Example>}</Sec>;
}

// Nothing is saved here: the words open in the customer's own WhatsApp.
function Enquiry({ s, o }) {
  const [name, setName] = useState(''); const [want, setWant] = useState(''); const to = s.config.whatsappNumber; if (!to) return null;
  const send = (e) => { e.preventDefault(); if (tryingOn || !want.trim()) return; window.open(`https://wa.me/${to}?text=${encodeURIComponent(`Hello ${s.config.businessName || ''},\n${want.trim()}${name.trim() ? `\n\n${name.trim()}` : ''}`)}`, '_blank', 'noopener'); };
  return (
    <Sec {...at(o)}>
      <div className="lk-enq"><div className="lk-words"><h2 className="lk-h2">{o.title || 'Tell us what you need'}</h2><p className="lk-lead">{o.x || 'Write it here and it opens in your WhatsApp, ready to send.'}</p></div>
        <form onSubmit={send}><label>Your name<input value={name} maxLength={60} autoComplete="name" onChange={(e) => setName(e.target.value)} /></label><label>What are you looking for?<textarea rows={3} required value={want} maxLength={500} onChange={(e) => setWant(e.target.value)} /></label><button type="submit" className="lk-btn lk-green"><MessageCircle size={18} />Send on WhatsApp</button></form></div>
    </Sec>
  );
}

/** By the name a design has for them (design.mjs, SECTIONS). */
const ALL = { slider: Slider, photo: Photo, text: Text, video: Videos, gallery: Gallery, before: Before, story: Story, steps: Steps, questions: Questions, reviews: Reviews, numbers: Numbers, tabs: Tabs, seen: Seen, sale: Sale, clock: Clock, coupon: Coupons, enquiry: Enquiry, notice: Notice, gap: Gap, cols: Cols, free: Free };
export function More({ s, o }) { const Part = ALL[o.t]; return Part ? <Part s={s} o={o} /> : null; }
