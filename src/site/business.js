// The parts a visitor can try on the home, business and price pages. What is on
// the screen comes from play.mjs (the build drew the first state with it); this
// file keeps the state and answers the taps. Without it every page still reads
// and every link still works.
import './business.css';
import * as play from './play.mjs';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 1000px)');
const lang = document.documentElement.lang;             // 'mr' on the Marathi pages: the parts to try speak it too

/** Draw one part again. Someone using the keyboard stays where they were. */
function put(sel, html) {
  const el = $(sel), at = document.activeElement;
  const mine = el.contains(at) && at !== el;
  const same = mine && (at.id ? `#${at.id}` : [...at.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}="${a.value}"]`).join(''));
  el.innerHTML = html;
  if (!mine) return;
  const next = (same && $(same, el)) || $('button:not(:disabled)', el) || el;
  if (next === el) el.tabIndex = -1;
  next.focus({ preventScroll: true });
}
const press = (sel, on) => { for (const b of $$(sel)) b.setAttribute('aria-pressed', String(b === on)); };
const ring = (el) => { el.classList.remove('ring'); void el.offsetWidth; el.classList.add('ring'); };
/** On a phone the other side is below: bring it into view. */
const see = (el) => { if (narrow.matches) el.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' }); };
/** The picture of what was added jumps into the cart. */
function fly(img, to) {
  if (!img || calm.matches) return;
  const a = img.getBoundingClientRect(), b = to.getBoundingClientRect(), f = img.cloneNode();
  f.className = 'fly'; f.alt = '';
  Object.assign(f.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
  document.body.append(f);
  f.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${b.left + 34 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(.16)`, opacity: .9 }], { duration: 480, easing: 'cubic-bezier(.5,-.2,.8,.6)' }).onfinish = () => f.remove();
}
/** `on(name, fn)`: a tap on [data-name] runs fn(value, button). */
const taps = {};
const on = (name, fn) => { taps[name] = fn; };
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  for (const [name, fn] of Object.entries(taps)) if (b.hasAttribute(`data-${name}`)) { fn(b.getAttribute(`data-${name}`), b); return; }
});
const pair = (value) => value.split(',').map(Number);

// ── Home: the four owners, and one tap seen from both sides ─────────────────
const lift = (e) => { const c = e.target.closest?.('.dk'); if (c) for (const x of $$('.dk')) x.classList.toggle('on', x === c); };
if ($('.deck')) {
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') lift(e); });
  document.addEventListener('focusin', lift);
}
if ($('#demo')) {
  const words = JSON.parse($('#words').textContent);
  let which = 0, step = 0;
  const draw = () => {
    put('#steps', play.demoSteps(words.demo[which], step));
    put('#demo', play.demoPhones(which, words.demo[which], words.play, step));
    if (step === 1) see($('#mine'));
  };
  on('which', (v, b) => { which = Number(v); step = 0; press('[data-which]', b); draw(); });
  on('demo', (v) => { step = Number(v); draw(); });
}

// ── Shop ────────────────────────────────────────────────────────────────────
if ($('#shelf')) {
  let x = play.shopStart(undefined, lang);
  const shelf = () => { put('#shelf', play.shelf(x)); $('#cart').classList.toggle('off', !play.cartOf(x).n); put('#cart', play.cart(x)); };
  const phone = () => put('#mine', play.ownerPhone(x));
  on('trade', (v, b) => {
    x = play.shopStart(v, lang); press('[data-trade]', b);
    for (const el of [$('#shopw'), $('#mine')]) el.style.setProperty('--b', play.TRADE[v].c);
    put('#shopn', play.shopName(x)); shelf(); phone();
  });
  on('q', (v, b) => {
    const [i, by] = pair(v);
    if (by > 0) fly($('img', b.closest('.pr')), $('#cart'));
    x = { ...x, cart: play.change(x.cart, i, by) }; shelf();
  });
  on('place', () => { x = play.placed(x); shelf(); phone(); ring($('#mine')); see($('#mine')); });
  on('shop', (v) => { x = { ...x, at: v }; phone(); if (v === 'open') see($('#shelf')); });
  on('courier', (v) => { x = { ...x, at: 'gone', by: v }; phone(); });
}

// ── Restaurant ──────────────────────────────────────────────────────────────
if ($('#dishes')) {
  let x = play.foodStart(lang);
  const menu = () => { put('#dishes', play.dishes(x)); $('#food').classList.toggle('off', !play.foodOf(x).n); put('#food', play.foodCart(x)); };
  const kitchen = () => put('#kitchen', play.kitchen(x));
  const floor = () => { put('#tables', play.tables(x)); put('#bill', play.tableBill(x)); };
  on('to', (v, b) => { x = { ...x, to: v }; press('[data-to]', b); $('#where').textContent = play.place(x); });
  on('lang', (v, b) => { x = { ...x, lang: Number(v) }; press('[data-lang]', b); menu(); });
  on('dish', (v, b) => {
    const [i, by] = pair(v);
    if (by > 0) fly($('img', b.closest('.dish')), $('#food'));
    x = { ...x, cart: play.change(x.cart, i, by) }; menu();
  });
  on('cook', () => { x = play.cooked(x); menu(); kitchen(); see($('#kitchen')); });
  on('slip', (v) => { x = play.ready(x, Number(v)); kitchen(); });
  on('table', (v) => { x = { ...x, table: Number(v) }; floor(); });
  on('pay', (v) => { x = { ...x, paid: [...x.paid, Number(v)] }; floor(); });
}

// ── Hotel ───────────────────────────────────────────────────────────────────
if ($('#rooms')) {
  let x = play.stayStart(lang);
  const draw = () => {
    $('#nights').textContent = play.nightsText(x); $('#guests').textContent = play.guestsText(x);
    put('#rooms', play.rooms(x)); put('#keys', play.keys(x)); put('#arrival', play.arrival(x));
  };
  const between = (n, most) => Math.min(most, Math.max(1, n));
  on('night', (v) => { x = { ...x, nights: between(x.nights + Number(v), 9) }; draw(); });
  on('guest', (v) => { x = { ...x, guests: between(x.guests + Number(v), 4) }; draw(); });
  on('room', (v) => { x = { ...x, room: Number(v), inside: false }; draw(); ring($('#desk')); see($('#desk')); });
  on('key', () => { x = { ...x, inside: true }; draw(); });
  on('ask', (v) => put('#asked', play.roomAsk(Number(v), lang)));
}

// ── Services ────────────────────────────────────────────────────────────────
if ($('#works')) {
  let x = play.workStart(undefined, lang);
  const draw = () => { put('#works', play.works(x)); put('#times', play.times(x)); put('#day', play.day(x)); put('#daynote', play.dayNote(x)); };
  const price = () => put('#quote', play.quote(x));
  on('job', (v, b) => { x = play.pick(x, { job: v, work: 0, time: null }); press('[data-job]', b); draw(); });
  on('work', (v) => { x = play.pick(x, { work: Number(v) }); draw(); });
  on('time', (v) => { x = play.pick(x, { time: Number(v) }); draw(); see($('.day')); });
  on('yes', () => { x = { ...x, yes: true }; draw(); });
  on('part', (v) => { x = { ...x, quote: x.quote.map((q, i) => (i === Number(v) ? 1 - q : q)) }; price(); });
  on('quote', (v) => { x = { ...x, sent: v === 'send' }; price(); });
}

// ── Prices: 3, 6 or 12 months ───────────────────────────────────────────────
on('month', (v, b) => { press('[data-month]', b); for (const el of $$('[data-for-month]')) el.hidden = el.dataset.forMonth !== v; });
