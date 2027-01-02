import { useContext, useEffect, useRef, useState } from 'react';
import { Check, Copy, MapPin, Play, Star, X } from 'lucide-react';
import { indiaDay } from '../apps/apps.mjs';
import { keep, kept, takeCode } from '../apps/saved.js';
import { useScrollLock } from '../hooks/useScrollLock';
import { shopCoupons } from '../../shared/plan-stage.mjs';
import { formatINR } from '../utils/currency';
import { isCouponLive } from '../utils/offers';
import { reviewStats } from '../utils/reviewService';
import { isSoldOut } from '../utils/stockCount';
import { getStoreStatus } from '../utils/storeHours';
import { inStudio, TRY_APP, tryingOn } from '../utils/tryOn.js';
import { onPhone } from './blocks.mjs';
import { dayEnd } from './clean.mjs';
import { Hours } from './Ends.jsx';
import { at, boxOf, Here, mapLink, Mark, photoAt, shown, spot } from './kit.js';
import { hoursOf, isNow, left, salesNow, useNow, useReviews } from './live.js';
import { biggestSaving, contrast, onColor, photoOf, withPhoto } from './looks.mjs';
import { Go, Head, Icon, Sec } from './Sec.jsx';
import './blocks.css';

/**
 * The small blocks of PocketLink Studio (blocks.mjs) on a page: in rows with
 * columns, on a free canvas, in a popup, in a banner. A widget made in Studio is
 * drawn with the same ones. A block the shop has nothing for is not drawn; in
 * Studio an empty box with its name stands there, so it can still be chosen.
 *
 * Every size is a number of units, `--u`: one pixel in columns and popups; on a
 * canvas as much as makes it exactly as wide as the page, so everything on it keeps
 * its place. The numbers for a phone stand next to those for a computer.
 */

/* ── how a block looks ──────────────────────────────────────────────────── */
const FILL = { main: 'var(--lk-br)', second: 'var(--lk-ac)', soft: 'var(--lk-sf)', words: 'var(--ink)', page: 'var(--lk-bg)', on: 'var(--lk-on)', white: '#ffffff', black: '#10140f' };
const ON = { main: 'var(--lk-on)', second: 'var(--lk-onac)', soft: 'var(--lk-ink)', words: 'var(--bg)', page: 'var(--lk-ink)', on: 'var(--lk-br)', white: '#17201c', black: '#ffffff' };
const fill = (v) => FILL[v] || v; const on = (v) => ON[v] || onColor(v);
const ink = (v) => (v === 'main' ? 'var(--lk-brt, var(--lk-br))' : fill(v));
const u = (n) => `calc(${n} * var(--u))`;
/** In a box where a button of the main colour would not be seen, the button takes the other one. */
const NAMED = { main: 'br', second: 'ac', soft: 'sf', words: 'ink', page: 'bg', on: 'on' };
function buttons(f, look) { const back = NAMED[f] ? look?.[NAMED[f]] : FILL[f] || f; return look && contrast(back, look.br) < 1.8 ? { '--bt': on(f), '--onbt': fill(f) } : {}; }

/** What stands behind it, its corners, its edge, its shadow. */
const shell = (x) => ({
  ...(x.f ? { background: fill(x.f) } : {}), ...(x.pd !== undefined ? { padding: u(x.pd) } : {}), ...(x.rd !== undefined ? { borderRadius: u(x.rd) } : {}),
  ...(x.bd ? { border: `${u(x.bd)} solid ${x.bc ? fill(x.bc) : 'currentColor'}` } : {}),
});
/** Its letters. */
const letters = (x) => ({
  ...(x.fs ? { '--fs': x.fs } : {}), ...(x.pf || x.fs ? { '--pf': x.pf || onPhone(x.fs) } : {}), ...(x.ff ? { fontFamily: `var(--lk-f${x.ff === 'h' ? 'h' : 'b'})` } : {}), ...(x.fw ? { fontWeight: x.fw } : {}), ...(x.it ? { fontStyle: 'italic' } : {}), ...(x.up ? { textTransform: 'uppercase' } : {}),
  ...(x.lh ? { lineHeight: x.lh } : {}), ...(x.ls ? { letterSpacing: `${x.ls}em` } : {}), ...(x.c ? { color: ink(x.c) } : x.f ? { color: on(x.f) } : {}),
});
/** These take the colour behind them on themselves, not on the box they stand in. */
const SELF = ['btn', 'photo', 'shape', 'video', 'product'];

/* ── one block ──────────────────────────────────────────────────────────── */
const Hole = ({ children }) => (inStudio ? <span className="bk-hole">{children}</span> : null);

// The outlines of the shapes, in a square of 100.
const PATH = {
  tri: 'M50 2 98 98H2z', star: 'M50 2l14.5 31.3L98.500 37.300 73.200 60.500 80 94.500 50 77.500 20 94.500 26.800 60.500 1.500 37.300 35.500 33.300z',
  blob: 'M78 15c16 13 23 36 17 55-6 20-26 29-46 28-20 0-40-9-46-28C-3 51 5 28 20 14 35 1 62 2 78 15z', wave: 'M0 62c12-26 25-26 37 0s26 26 38 0 19-22 25-14v52H0z',
};
const BURST = Array.from({ length: 32 }, (_, i) => { const r = i % 2 ? 40 : 49; const a = (i * Math.PI) / 16; return `${(50 + r * Math.sin(a)).toFixed(1)} ${(50 - r * Math.cos(a)).toFixed(1)}`; }).join('L');
function Shape({ x }) {
  const k = x.k || 'box'; const col = x.f ? fill(x.f) : 'var(--lk-br)'; const draw = PATH[k] || (k === 'burst' ? `M${BURST}z` : '');
  if (draw) return <svg className="bk-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" style={{ color: col }}><path d={draw} fill="currentColor" {...(x.bd ? { stroke: x.bc ? fill(x.bc) : 'var(--ink)', strokeWidth: x.bd, vectorEffect: 'non-scaling-stroke' } : {})} /></svg>;
  return <span className="bk-shape" aria-hidden="true" style={{ ...shell(x), ...(k === 'ring' ? { background: 'none', border: `${u(x.bd || 6)} solid ${col}` } : k === 'dots' ? { background: 'none', color: col } : { background: col }) }} />;
}

function Picture({ x, s }) {
  const pic = x.url ? { src: x.url } : photoAt(x.src || 'cover', s); if (!pic) return <Hole>Photo</Hole>;
  const img = <img src={pic.src} alt={pic.name || ''} loading="lazy" style={{ ...shell(x), ...(x.fit ? { objectFit: 'contain' } : {}), ...(x.ra ? { aspectRatio: x.ra } : {}) }} />;
  if (x.to) return <Go to={x.to} className="bk-pic" label={pic.name || 'See more'}>{img}</Go>;
  return x.go && pic.id !== undefined && s.open ? <button type="button" className="bk-pic" aria-label={pic.name} onClick={() => s.open(pic.id)}>{img}</button> : <span className="bk-pic">{img}</span>;
}

/** The product a block means: one chosen by the owner, the best seller, the biggest saving, or the third with a photo. */
function theOne(x, s) {
  const all = withPhoto(s.products); const can = all.filter((p) => !isSoldOut(p));
  if (x.pid) return all.find((p) => String(p.id) === String(x.pid)) || null;
  if (x.q === 'best') return (s.mostLoved || []).find((p) => photoOf(p)) || can[0];
  if (x.q === 'save') return biggestSaving(s.products)?.p || null;
  return can[Math.min(can.length, Number((x.q || 'p1').slice(1))) - 1];
}
function Product({ x, s }) {
  const p = theOne(x, s); if (!p) return <Hole>Product</Hole>;
  const now = s.priceOf ? null : shown(p); const price = Number(now?.price) || 0; const mrp = Number(now?.mrp) || 0; const words = s.priceOf ? s.priceOf(p) : price > 0 ? formatINR(price) : '';
  const cost = words ? <span className="bk-cost"><b>{words}</b>{mrp > price && <s>{formatINR(mrp)}</s>}</span> : null;
  const open = () => s.open?.(p.id); const style = { ...shell(x), ...(x.f ? { color: on(x.f) } : {}) };
  if (x.k === 'tag') return <button type="button" className="bk-tag" onClick={open} style={style}><i aria-hidden="true" /><span><b>{p.name}</b>{cost}</span></button>;
  return <button type="button" className={x.k === 'row' ? 'bk-prod bk-prow' : 'bk-prod'} onClick={open} style={style}><img src={photoOf(p)} alt="" loading="lazy" /><span><b>{p.name}</b>{cost}<em>{s.see || 'See it'}</em></span></button>;
}

function Film({ x }) {
  const [play, setPlay] = useState(false); if (!x.v) return <Hole>YouTube video</Hole>;
  return <span className="bk-film" style={shell(x)}>{play ? <iframe src={`https://www.youtube-nocookie.com/embed/${x.v}?autoplay=1&rel=0&playsinline=1`} title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
    : <button type="button" aria-label="Play the video" onClick={() => setPlay(true)}><img src={`https://i.ytimg.com/vi/${x.v}/hqdefault.jpg`} alt="" loading="lazy" /><i aria-hidden="true"><Play size={26} fill="currentColor" /></i></button>}</span>;
}

function Clock({ x, s }) {
  const [start] = useState(() => new Date()); const runs = Boolean(x.un) || salesNow(s.config, start).some((o) => o.end); const now = useNow(runs ? 1000 : 0);
  const end = x.un ? dayEnd(x.un) : salesNow(s.config, now).find((o) => o.end)?.end;
  if (!end || end <= now) return <Hole>{x.un ? 'This day is over' : 'Time left: shows while a sale with a last day runs'}</Hole>;
  const all = left(end, now); if (x.k === 'line') return <span className="bk-clock1" role="timer">{all.map(([n, w]) => (/^day/.test(w) ? `${n} ${w} ` : n)).join(':').replace(/ :/, ' ')}</span>;
  return <span className="bk-clock" role="timer">{all.map(([n, w]) => <span key={w}><b>{n}</b><small>{w}</small></span>)}</span>;
}

const codeOf = (s) => { const now = new Date(); return shopCoupons(s.config, +now).find((o) => o?.code && isCouponLive(o, now)); };
function Code({ s }) {
  const [took, setTook] = useState(false); const c = codeOf(s); if (!c) return <Hole>A code of the shop: this one has none that works today</Hole>;
  const off = c.discountType === 'flat' ? `${formatINR(Number(c.discountValue))} off` : `${c.discountValue}% off`;
  return <button type="button" className="bk-code" onClick={() => { if (!tryingOn) takeCode(s.config.slug, c.code); navigator.clipboard?.writeText(c.code).catch(() => {}); setTook(true); }}><b>{c.code}</b><span>{off}{c.minOrder ? ` above ${formatINR(Number(c.minOrder))}` : ''}</span><em>{took ? <><Check size={16} />Ready in your order</> : <><Copy size={15} />Take it</>}</em></button>;
}
function Stars({ s }) {
  const { avg, count } = reviewStats(useReviews(s.config.slug) || []); if (!count) return <Hole>Stars: this shop has no reviews yet</Hole>;
  return <span className="bk-stars"><span role="img" aria-label={`${avg} out of 5 stars`}>{[1, 2, 3, 4, 5].map((k) => <Star key={k} size="1.15em" fill={k <= Math.round(avg) ? 'currentColor' : 'none'} strokeWidth={1.6} />)}</span>{avg} from {count} {count === 1 ? 'review' : 'reviews'}</span>;
}
function Open({ s }) { useNow(60_000); const now = getStoreStatus(hoursOf(s.config)); return now ? <span className="bk-open" data-open={now.open || undefined}>{now.label}{now.detail ? `, ${now.detail.charAt(0).toLowerCase()}${now.detail.slice(1)}` : ''}</span> : <Hole>Open or closed</Hole>; }

/**
 * Words around something of the shop's say nothing when the shop has none of it: 'Our
 * opening times' without times, 'Take this code' without a code. Such a column, or
 * popup, stays away from a customer.
 */
const NEEDS = {
  hours: (x, s) => Boolean(hoursOf(s.config)?.enabled), address: (x, s) => Boolean(s.config.address), code: (x, s) => Boolean(codeOf(s)), product: (x, s) => Boolean(theOne(x, s)), video: (x) => Boolean(x.v),
  clock: (x, s) => { const now = new Date(); return x.un ? dayEnd(x.un) > now : salesNow(s.config, now).some((o) => o.end); },
};
const says = (list, s) => { const all = inStudio ? [] : list.filter((x) => Object.hasOwn(NEEDS, x.p)); return !all.length || all.some((x) => NEEDS[x.p](x, s)); };

const BTN = { '': 'lk-btn', line: 'lk-btn lk-line', word: 'bk-link', green: 'lk-btn lk-green', wide: 'lk-btn bk-wide' };
const DRAW = {
  head: (x) => { const H = !x.fs || x.fs >= 24 ? 'h2' : 'h3'; return x.t ? <H className="bk-h">{x.t}</H> : <Hole>Heading</Hole>; },
  text: (x) => (x.x ? <p className="bk-t">{x.x}</p> : <Hole>Your words</Hole>),
  list: (x) => (x.x ? <ul className="bk-list">{x.x.split('\n').filter((t) => t.trim()).map((t, i) => <li key={i}><Icon k={x.i || 'tick'} size="1.15em" />{t}</li>)}</ul> : <Hole>List</Hole>),
  icon: (x) => <span className="bk-ic"><Icon k={x.i || 'star'} size="1em" strokeWidth={1.7} />{x.t && <span>{x.t}</span>}</span>,
  btn: (x, s) => <Go to={x.to} sure className={BTN[x.k || '']} style={{ ...shell(x), ...(x.f ? { borderColor: x.bc ? undefined : fill(x.f), color: x.c ? ink(x.c) : on(x.f) } : x.c ? { color: ink(x.c) } : {}), ...(x.k === 'line' && x.c ? { borderColor: ink(x.c) } : {}) }}>{x.t || (x.to || s.toWord ? undefined : 'See all products')}</Go>,
  photo: (x, s) => <Picture x={x} s={s} />, shape: (x) => <Shape x={x} />, product: (x, s) => <Product x={x} s={s} />, video: (x) => <Film key={x.v} x={x} />, clock: (x, s) => <Clock x={x} s={s} />, code: (x, s) => <Code s={s} />,
  stars: (x, s) => <Stars s={s} />, open: (x, s) => <Open s={s} />, hours: (x, s) => <Hours config={s.config} hole={<Hole>Opening times</Hole>} />,
  address: (x, s) => (s.config.address ? <p className="bk-at"><MapPin size="1.2em" /><span>{s.config.address} <a href={mapLink(s.config)} target="_blank" rel="noopener noreferrer">Show the way</a></span></p> : <Hole>Address</Hole>),
  line: (x) => <hr className="bk-hr" style={x.c ? { background: ink(x.c) } : undefined} />, space: (x) => <span className="bk-gap" aria-hidden="true" style={{ height: u(x.n || 24) }} />,
};
/** A block: `st` is the name Studio knows it by, `own` its place on a canvas. */
export function Block({ x, s, st, own }) {
  const self = SELF.includes(x.p);
  const style = { ...(self ? letters({ ...x, c: '', f: '' }) : { ...shell(x), ...letters(x) }), ...(x.al ? { '--al': x.al } : {}), ...(x.op ? { opacity: x.op / 100 } : {}), ...(x.wd ? { '--wd': `${x.wd}%` } : {}), ...own?.style };
  return <div className={own ? 'bk bk-th' : 'bk'} data-p={x.p} data-k={x.k} data-al={x.al} data-fs={x.fs ? '' : undefined} data-pf={x.pf || x.fs ? '' : undefined} data-sd={x.sd} data-an={x.an} data-on={x.on} data-wd={x.wd ? '' : undefined} data-st={spot(st)} style={style} {...own?.a}>{DRAW[x.p](x, s)}</div>;
}
/** A few under each other, as in a column or a popup. `path`: what their place is called in Studio. */
export const Stack = ({ list, s, path }) => list.map((x, i) => <Block key={`${x.p}${i}`} x={x} s={s} st={path === undefined ? undefined : `${path}${i}`} />);

/* ── rows with columns ──────────────────────────────────────────────────── */
export function Cols({ s, o }) {
  const here = useContext(Mark); const rows = o.rows.map((r) => ({ ...r, c: r.c.filter((c) => says(c.bl, s)) })).filter((r) => r.c.length); const empty = rows.every((r) => r.c.every((c) => !c.bl.length && !c.src && !c.f)); if (empty && !inStudio) return null;
  return (
    <Sec {...at(o)} className="bk-sec bk-cols">{o.title && <Head>{o.title}</Head>}
      {rows.map((r, i) => (
        <div key={i} className="bk-row" data-ph={r.ph} data-rev={r.rev || undefined} data-n={r.c.length} data-st={spot(`${here}/${i}`)} style={{ '--cols': r.c.map((c) => `minmax(0, ${c.w}fr)`).join(' '), ...(r.g !== undefined ? { '--g': `${r.g}px` } : {}) }}>
          {r.c.map((c, j) => <Col key={j} c={c} s={s} path={inStudio ? `${here}/${i}.${j}` : undefined} />)}
        </div>
      ))}
    </Sec>
  );
}
function Col({ c, s, path }) {
  const pic = c.src ? photoAt(c.src, s) : null; const none = !c.bl.length && !pic && !c.f;
  return (
    <div className="bk-col" data-va={c.va} data-al={c.al} data-sd={c.sd} data-on={c.on} data-pic={pic ? '' : undefined} data-box={pic || c.f || c.bd ? '' : undefined} data-none={none && !inStudio ? '' : undefined} data-st={spot(path)}
      style={{ ...shell(c), ...(c.al ? { '--al': c.al } : {}), ...(c.g !== undefined ? { '--cg': `${c.g}px` } : {}), ...(c.mh ? { '--mh': `${c.mh}px` } : {}), ...(pic ? { color: '#fff', '--ink': '#fff', '--bg': '#15191a', '--mut': 'rgb(255 255 255 / .86)' } : c.f ? { color: on(c.f), '--ink': on(c.f), '--bg': fill(c.f), '--mut': `color-mix(in srgb, ${on(c.f)} 80%, ${fill(c.f)})`, '--lk-brt': on(c.f), ...buttons(c.f, s?.look) } : {}) }}>
      {pic && <span className="bk-behind" aria-hidden="true" style={{ '--dk': `${c.dk ?? 40}%` }}><img src={pic.src} alt="" loading="lazy" /></span>}
      {none ? <Hole>Empty column</Hole> : <Stack list={c.bl} s={s} path={path === undefined ? undefined : `${path}.`} />}
    </div>
  );
}

/* ── a free canvas ──────────────────────────────────────────────────────── */
const spotOf = (x) => ({ a: { 'data-ah': x.d[3] ? undefined : '', 'data-am': x.m[3] ? undefined : '', 'data-lock': inStudio && x.lock ? '' : undefined }, style: { '--dx': x.d[0], '--dy': x.d[1], '--dw': x.d[2], '--dh': x.d[3], '--mx': x.m[0], '--my': x.m[1], '--mw': x.m[2], '--mh': x.m[3], ...(x.r ? { rotate: `${x.r}deg` } : {}) } });
export function Free({ s, o }) {
  const here = useContext(Mark); if (!o.th.length && !inStudio) return null;
  return (
    <Sec {...at(o)} className={o.over ? 'bk-sec bk-freesec bk-over' : 'bk-sec bk-freesec'}>
      <div className="bk-free" data-free={spot(here)} style={{ '--h': o.h, '--ph': o.ph }}>
        {o.th.length ? o.th.map((x, i) => <Block key={`${x.p}${i}`} x={x} s={s} st={`${here}/${i}`} own={spotOf(x)} />) : <Hole>An empty canvas. Add something to it on the left.</Hole>}
      </div>
    </Sec>
  );
}

/* ── banners that come and go ───────────────────────────────────────────── */
/** A short name for what is in it: a new popup shows also to somebody who closed the old one. */
const sign = (o) => { let h = 5381; for (const c of JSON.stringify(o)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
/** The colours of a bar or a popup: one of the theme's, or its own. */
const dressOf = (o, s) => { const b = boxOf(o.col ? { col: o.col } : null, s); return { 'data-tone': o.col ? 'own' : o.tone, style: b.style }; };

function Ends({ day }) { const now = useNow(1000); const end = dayEnd(day); return end > now ? <b className="bk-clock1" role="timer">{left(end, now).map(([n, w]) => (/^day/.test(w) ? `${n} ${w} ` : n)).join(':').replace(/ :/, ' ')}</b> : null; }
function Bar({ o, s, st, onClose }) {
  const pic = o.src ? photoAt(o.src, s) : null; const box = dressOf(pic ? { col: '#15191a' } : o, s); const all = (o.x || '').split('\n').filter((t) => t.trim());
  if (!all.length && !inStudio) return null;
  const one = (t, i) => <span key={i}>{o.i && <Icon k={o.i} size={18} />}{t}</span>; const words = all.length ? all : ['Write the words of this banner'];
  return (
    <div className="lks bk-bar" data-at={o.at} data-k={o.k} data-z={o.z} data-on={o.on} data-pic={pic ? '' : undefined} data-st={spot(st)} {...box} style={{ ...box.style, ...(pic ? { '--pic': `url("${pic.src}")` } : {}) }}>
      <div>{o.k === 'move' ? <p className="bk-run" aria-label={words.join('. ')}><span aria-hidden="true">{[0, 1].map((n) => <span key={n}>{[...words, ...words, ...words].map(one)}</span>)}</span></p> : <p>{words.map(one)}</p>}
        {o.clock && o.to && !o.yr && <Ends day={o.to} />}{o.go && <Go to={o.goTo} className="bk-go">{o.go}</Go>}
        {onClose && <button type="button" className="bk-x" aria-label="Close" onClick={onClose}><X size={19} /></button>}</div>
    </div>
  );
}
function Foot({ o, s, st }) {
  const key = `bar-${sign(o)}`; const [shut, setShut] = useState(() => !tryingOn && kept(s.config.slug, key) === indiaDay());
  return shut ? null : <Bar o={o} s={s} st={st} onClose={o.stay ? undefined : () => { if (!tryingOn) keep(s.config.slug, key, indiaDay()); setShut(true); }} />;
}
/** The banners of one place that show today: over the header (''), under it, or at the foot of the screen. */
export function Bars({ list, place = '', s, path = 'bar:' }) {
  const all = (list || []).map((o, i) => [o, i]).filter(([o]) => (o.at || '') === place && isNow(o)); if (!all.length) return null;
  const One = place === 'foot' ? Foot : Bar; const inside = all.map(([o, i]) => <One key={i} o={o} s={s} st={`${path}${i}`} />);
  return <Here.Provider value={s}>{place === 'foot' ? <div className="bk-foot">{inside}</div> : inside}</Here.Provider>;
}

/* ── popups ─────────────────────────────────────────────────────────────── */
const busy = () => document.hidden || document.body.style.position === 'fixed' || Boolean(document.querySelector('dialog[open]'));
/** Opens the popup when its moment comes, and not again for as many days as it says. */
function useMoment(o, slug, key, setOpen) {
  const { when = '', s = 6, again = 7 } = o;
  useEffect(() => {
    if (inStudio || when === 'tap') return undefined;
    // While the owner tries it on it comes at once, whatever it waits for.
    const wait = tryingOn ? '' : when;
    const today = Math.floor(Date.now() / 864e5); const last = Number(kept(slug, key)) || 0;
    if (!tryingOn && last && (again === 0 ? false : today - last < again)) return undefined;
    let done = false; let timer = 0; const off = [];
    // It waits while the customer is in the cart, in a product or in another popup.
    const show = () => { if (done) return; if (busy()) { clearTimeout(timer); timer = setTimeout(show, 2500); return; } done = true; if (!tryingOn) keep(slug, key, today); setOpen(true); };
    const hear = (el, e, f) => { el.addEventListener(e, f, { passive: true }); off.push(() => el.removeEventListener(e, f)); };
    if (wait === 'half') hear(window, 'scroll', () => { if (window.scrollY + window.innerHeight > document.documentElement.scrollHeight * 0.5 && window.scrollY > 200) show(); });
    else if (wait === 'leave') {
      // On a computer the mouse goes up and out of the page; on a phone somebody comes back after looking away.
      hear(document.documentElement, 'mouseleave', (e) => { if (e.clientY <= 0) show(); }); let away = 0;
      hear(document, 'visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 3000) timer = setTimeout(show, 700); });
    } else timer = setTimeout(show, (tryingOn ? 1 : s) * 1000);
    return () => { clearTimeout(timer); off.forEach((f) => f()); };
  }, [when, s, again, slug, key, setOpen]);
}
/** The sheet of a popup, without what lies behind it. */
function PopIn({ o, s, st, onClose }) {
  const pic = o.src ? photoAt(o.src, s) : null; const behind = pic && o.sp === 'behind'; const look = dressOf(behind ? { col: '#15191a' } : o, s);
  return (
    <div className="lks bk-popin" {...look} data-sp={pic ? o.sp : undefined}>
      {pic && <span className={behind ? 'bk-behind' : 'bk-poppic'} style={behind ? { '--dk': `${o.dk ?? 45}%` } : undefined}><img src={pic.src} alt="" /></span>}
      <div className="bk-sec bk-popw" data-al={o.al} style={{ ...(o.al ? { '--al': o.al } : {}), ...(o.pd !== undefined ? { padding: o.pd } : {}), ...(o.g !== undefined ? { '--cg': `${o.g}px` } : {}) }}><Here.Provider value={s}>{o.bl.length ? <Stack list={o.bl} s={s} path={inStudio ? `${st}/` : undefined} /> : <Hole>An empty popup. Add something to it on the left.</Hole>}</Here.Provider></div>
      <button type="button" className="bk-x" aria-label="Close" onClick={onClose}><X size={21} /></button>
    </div>
  );
}
/** A popup or a banner as a picture, for the App store. */
export const Still = ({ pop, bar, s }) => (pop ? <div className="bk-pop" data-still="" style={{ ...(pop.w ? { '--pw': `${pop.w}px` } : {}), ...(pop.rd !== undefined ? { '--pr': `${pop.rd}px` } : {}) }}><PopIn o={pop} s={s} onClose={() => {}} /></div> : <Bar o={{ ...bar, on: '' }} s={s} />);
function PopBox({ o, s, st, onClose }) {
  const box = useRef(null); const shut = useRef(onClose); const beside = o.at === 'corner'; useScrollLock(!beside && !inStudio);
  useEffect(() => { shut.current = onClose; });
  useEffect(() => {
    const d = box.current; if (!d.open) { if (beside || inStudio) d.show(); else { d.showModal(); d.focus({ preventScroll: true }); } }
    const cancel = (e) => { e.preventDefault(); shut.current(); }; d.addEventListener('cancel', cancel); return () => { d.removeEventListener('cancel', cancel); if (d.open) d.close(); };
  }, [beside]);
  // The page is held still while a popup is open, so it is let go first.
  const then = (f) => (...a) => { onClose(); setTimeout(() => f?.(...a), 60); };
  const inside = { ...s, toProducts: then(s.toProducts), category: then(s.category), open: then(s.open) };
  return (
    <dialog ref={box} tabIndex={-1} className="bk-pop" data-at={o.at} data-studio={inStudio ? '' : undefined} data-st={spot(st)} aria-label={o.name || o.bl.find((x) => x.p === 'head')?.t || 'A message from the shop'} onClick={(e) => { if (e.target === box.current && !inStudio) onClose(); }} style={{ ...(o.w ? { '--pw': `${o.w}px` } : {}), ...(o.rd !== undefined ? { '--pr': `${o.rd}px` } : {}) }}>
      <PopIn o={o} s={inside} st={st} onClose={onClose} />
    </dialog>
  );
}
function Pop({ o, s, st }) {
  const [open, setOpen] = useState(false); useMoment(o, s.config.slug, `pop-${sign(o)}`, setOpen);
  // In Studio a popup is open while it, or something in it, is chosen.
  useEffect(() => { if (!inStudio) return undefined; const f = (e) => setOpen(e.detail === st); window.addEventListener('pl-pop', f); window.dispatchEvent(new CustomEvent('pl-pop?')); return () => window.removeEventListener('pl-pop', f); }, [st]);
  return (
    <>{o.when === 'tap' && !open && <div className="lks bk-tab" {...dressOf(o.col || o.tone ? o : { tone: 'brand' }, s)} data-side={o.side} data-on={o.on} data-st={spot(st)}><button type="button" onClick={() => setOpen(true)}>{o.i && <Icon k={o.i} size={18} />}{o.bt || 'Open'}</button></div>}
      {open && <PopBox o={o} s={s} st={st} onClose={() => setOpen(false)} />}</>
  );
}
/** The popups that may show today. */
export function Popups({ list, s, path = 'pop:' }) {
  if (TRY_APP && path === 'pop:') return null;   // a widget is being tried on, not this theme
  const all = (list || []).map((o, i) => [o, i]).filter(([o]) => isNow(o) && (inStudio || (o.bl.length && says(o.bl, s)))); if (!all.length) return null;
  return <Here.Provider value={s}>{all.map(([o, i]) => <Pop key={i} o={o} s={s} st={`${path}${i}`} />)}</Here.Provider>;
}
