/**
 * The App store's widgets and connectors: what each one is, and its settings.
 *
 * A widget is a small thing on the shop page (a heart, a size guide); a connector
 * links the shop to another tool (Google Analytics, a Google Sheet). Both are
 * bought in Manage > App store and kept in config.apps = { id: { on, ...settings } },
 * written only by the database for a thing the shop owns (app_store_app in
 * supabase/app-store-2-forward.sql). Addresses that orders are sent to are secret
 * and are never in config.
 *
 * Everything shown is the shop's own: its words, coupons, photos and rules. A
 * widget whose settings are not complete is simply not shown.
 *
 * Pure: no React, no network. Prices are in the database, never here.
 */
import { shopSort } from '../utils/shopSort.js';
import { isCouponLive } from '../utils/offers.js';
import { shopCoupons } from '../../shared/plan-stage.mjs';
import { codTurnedOff } from '../utils/codChoice.js';
import { PAGES } from '../looks/pages.mjs';

const EVERY = ['product', 'restaurant', 'hotel', 'service', 'service-plain'];
const W = (id, name, fits, line, about, gives) => Object.freeze({ id, kind: 'widget', name, fits: Object.freeze(fits), line, about, gives: Object.freeze(gives) });
const C = (id, name, fits, line, about, gives) => Object.freeze({ id, kind: 'connector', name, fits: Object.freeze(fits), line, about, gives: Object.freeze(gives) });

export const APPS = Object.freeze(Object.fromEntries([
  W('saved', 'Save for later', ['product'], 'A heart on every product',
    'Customers tap the heart on things they like. Their list waits for them when they come back, and they can send it to you or to family on WhatsApp.',
    ['A heart on every photo', 'The list stays on the customer’s phone', 'Send the whole list on WhatsApp']),
  W('offer-card', 'Offer pop-up', ['product'], 'A small offer that opens by itself',
    'A card with your offer opens a few seconds after a customer comes in. You choose the words, the coupon and how often the same person sees it.',
    ['Your own words and one of your coupons', 'You choose when it opens', 'Never twice in the same visit']),
  W('scratch', 'Scratch card', ['product'], 'Scratch and win one of your coupons',
    'A silver card waits on your shop page. The customer scratches it with a finger and finds one of your own coupons under it.',
    ['Up to three of your coupons inside', 'One card for each person, as often as you allow', 'The prize is always a coupon that works']),
  W('arrival', 'Delivery date', ['product'], 'The day a parcel reaches, not “3 to 7 days”',
    'The customer writes a PIN code on the product page and sees the day the parcel will reach, from the number of days you set.',
    ['The real day, for the customer’s own PIN code', 'Different days for your city, your state and far away', 'Knows your weekly holiday and your closing time for the day']),
  W('sizes', 'Size guide', ['product'], 'Fewer wrong sizes, fewer returns',
    'A “Which size?” button on the product page opens your size table. Start from a ready table for shoes, shirts, kurtis, rings, bangles or bedsheets and change any number.',
    ['Six ready tables to start from', 'Show each table only on the right categories', 'Every number can be changed']),
  W('festive', 'Festival dress', EVERY, 'Toran, diyas, kites and more',
    'Your page dresses up for the festival and goes back to normal by itself when the festival is over. One price for every festival, every year.',
    ['Toran, diyas, lights, kites, colours, flags and snow', 'A greeting in your own words', 'Comes and goes on the dates you choose']),
  W('videos', 'Video corner', EVERY, 'Your YouTube videos on your page',
    'Put your YouTube videos and Shorts in a row on your page. They play right there, so people stay with you.',
    ['Up to eight videos', 'Shorts and long videos, both', 'Loads only when somebody presses play']),
  W('questions', 'Questions and answers', ['product', 'restaurant'], 'Answer once, not fifty times',
    'The questions people ask every day, answered on your page: delivery, payment, exchange. We start you with answers made from your own settings.',
    ['Up to twelve questions', 'First answers already written from your settings', 'Opens one at a time, easy on a phone']),
  W('before-after', 'Before and after', ['service', 'service-plain'], 'Slide to see the difference',
    'Two photos of the same place, one on top of the other. The customer slides a finger and sees what your work did.',
    ['Up to six jobs', 'Works with a finger and a mouse', 'Your own photos and words']),
  W('day-plan', 'A day with us', ['hotel'], 'The day at your place, hour by hour',
    'Morning tea, a walk, lunch, a fire in the evening: show guests what a day at your place feels like before they book.',
    ['Up to twelve moments with their time', 'Shows what is happening right now', 'Made for resorts, farm stays and hotels']),
  W('story', 'Our story', EVERY, 'Who is behind the shop',
    'A photo and a few lines about you: who started it, since when, and what you care about. People buy from people.',
    ['One photo and your own words', 'The year you started', 'Your name at the end']),

  C('google-analytics', 'Google Analytics', EVERY, 'See who comes and what they do',
    'Connects your page to your own Google Analytics: visits, products people open, carts and orders with their value.',
    ['Visits, product views, carts and orders', 'In your own Google account', 'Only your number is needed']),
  C('google-ads', 'Google Ads', EVERY, 'Tell Google which ads bring orders',
    'When somebody orders, Google Ads is told the value. Google then shows your ads to more people like that.',
    ['Every order with its value', 'Works for bookings too', 'Only your conversion number is needed']),
  C('clarity', 'Microsoft Clarity', EVERY, 'Watch how people use your page',
    'Recordings and heat maps from Microsoft: where people tap, how far they scroll and where they give up. What customers type is always hidden.',
    ['Recordings of real visits', 'Maps of where people tap', 'Names, numbers and addresses are never recorded']),
  C('google-search', 'Google Search Console', EVERY, 'Prove to Google that the page is yours',
    'Google Search Console shows which words bring people to you from Google. It first asks for proof that the page is yours: this puts the proof there.',
    ['The words people search to find you', 'Ask Google to read your page again', 'Paste one line, nothing else']),
  C('product-feed', 'Google and Instagram shop list', ['product'], 'Your products on Google Shopping and Instagram',
    'One address with all your products, prices and stock, always up to date. Give it to Google Merchant Center or Meta once, and they read it every day.',
    ['All products with photo, price and stock', 'New products join by themselves', 'One address for Google and for Meta']),
  C('orders-sheet', 'Orders to Google Sheets', ['product', 'restaurant'], 'Every order becomes a line in your sheet',
    'A new order is written into your own Google Sheet in a few seconds: name, phone, address, items, total and how it is paid.',
    ['New line for every order', 'Your own sheet, shared with whom you like', 'Tries again by itself if Google is slow']),
  C('orders-zapier', 'Orders to Zapier, Make or Pabbly', ['product', 'restaurant'], 'Start anything when an order comes',
    'Sends every new order to Zapier, Make, Pabbly Connect, n8n or Integrately. From there it can go to your accounts, your courier sheet, Telegram or anywhere else.',
    ['Every order with all its details', 'Works with the five well-known tools', 'Tries again by itself if the tool is slow']),
  ...PAGES.map((p) => Object.freeze({ id: p.id, kind: 'widget', page: true, name: p.name, fits: Object.freeze(['product']), line: p.line, about: p.about, gives: p.gives })),
].map((a) => [a.id, a])));

/* ── small cleaners ─────────────────────────────────────────────────────── */
export const text = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
export const para = (v, n) => (typeof v === 'string' ? v.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v, lo, hi, d) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : d; };
const pick = (v, all, d) => (all.includes(v) ? v : d);
/** A photo of the shop's own: an address on https, or one of our own files. */
export const photo = (v) => (typeof v === 'string' && v.length < 600 && (/^https:\/\/[^\s"'<>]+$/.test(v) || /^\/[^\s"'<>/][^\s"'<>]*$/.test(v)) ? v : '');
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

/** The video's id from any YouTube link, and whether it stands up (a Short). */
export function youtube(link) {
  const s = String(link || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { id: s, tall: false };
  const m = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|(shorts)\/|embed\/|live\/))([\w-]{11})(?![\w-])/i);
  return m ? { id: m[2], tall: Boolean(m[1]) } : null;
}

/** The coupons of this shop that work today, by code. */
const liveCoupons = (config, now) => shopCoupons(config, +now).filter((c) => c?.code && isCouponLive(c, now));
const findCoupon = (config, code, now) => liveCoupons(config, now).find((c) => String(c.code).toUpperCase() === String(code || '').toUpperCase()) || null;

/* ── each one's settings, checked. null = not complete, so it is not shown ─ */
const CLEAN = {
  ...Object.fromEntries(PAGES.map((p) => [p.id, (s) => ({ at: Number(s.at) || 0 })])),
  saved: () => ({}),
  'offer-card': (s, c, now) => {
    const code = text(s.code, 24).toUpperCase(); const coupon = code ? findCoupon(c, code, now) : null;
    const title = text(s.title, 60);
    if (!title || (code && !coupon)) return null;
    return { title, text: text(s.text, 160), coupon, button: text(s.button, 24), wait: num(s.wait, 2, 60, 6), again: num(s.again, 1, 60, 7) };
  },
  scratch: (s, c, now) => {
    const coupons = [...new Set(list(s.codes).map((x) => text(x, 24).toUpperCase()))].slice(0, 3).map((x) => findCoupon(c, x, now)).filter(Boolean);
    return coupons.length ? { title: text(s.title, 50) || 'Scratch and win', coupons, again: num(s.again, 1, 90, 30) } : null;
  },
  arrival: (s) => {
    const pin = String(s.pin || '').replace(/\D/g, '');
    if (!/^[1-9]\d{5}$/.test(pin)) return null;
    return { pin, city: num(s.city, 0, 30, 1), state: num(s.state, 1, 30, 3), rest: num(s.rest, 1, 45, 6), cut: num(s.cut, 0, 24, 16), off: [...new Set(list(s.off).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 6) };
  },
  sizes: (s) => {
    const tables = list(s.tables).slice(0, 6).map((t) => {
      const head = list(t?.head).slice(0, 6).map((x) => text(x, 24)); const w = head.length;
      const rows = list(t?.rows).slice(0, 16).map((r) => Array.from({ length: w }, (_, i) => text(String(list(r)[i] ?? ''), 20))).filter((r) => r.some(Boolean));
      return { title: text(t?.title, 50), note: text(t?.note, 160), cats: list(t?.cats).map(String).slice(0, 40), head, rows };
    }).filter((t) => t.title && t.head.length > 1 && t.rows.length);
    return tables.length ? { tables } : null;
  },
  festive: (s, c, now) => {
    const art = pick(s.art, ARTS.map((a) => a[0]), ''); const day = indiaDay(now);
    if (!art || !isDay(s.from) || !isDay(s.to) || day < s.from || day > s.to) return null;
    return { art, say: text(s.say, 70) };
  },
  videos: (s) => {
    const all = list(s.list).slice(0, 8).map((v) => { const y = youtube(v?.u); return y ? { ...y, tall: typeof v.tall === 'boolean' ? v.tall : y.tall, t: text(v.t, 70) } : null; }).filter(Boolean);
    return all.length ? { title: text(s.title, 50) || 'Watch us', list: all } : null;
  },
  questions: (s) => {
    const all = list(s.list).slice(0, 12).map((x) => ({ q: text(x?.q, 120), a: para(x?.a, 500) })).filter((x) => x.q && x.a);
    return all.length ? { list: all } : null;
  },
  'before-after': (s) => {
    const all = list(s.list).slice(0, 6).map((x) => ({ a: photo(x?.a), b: photo(x?.b), t: text(x?.t, 80) })).filter((x) => x.a && x.b);
    return all.length ? { title: text(s.title, 50) || 'Before and after', list: all } : null;
  },
  'day-plan': (s) => {
    const all = list(s.list).slice(0, 12).map((x) => ({ m: num(x?.m, 0, 1439, -1), t: text(x?.t, 50), d: text(x?.d, 140) })).filter((x) => x.m >= 0 && x.t).sort((a, b) => a.m - b.m);
    return all.length > 1 ? { title: text(s.title, 50) || 'A day with us', list: all } : null;
  },
  story: (s) => {
    const words = para(s.text, 900); const since = String(s.since || '');
    return words.length > 19 ? { title: text(s.title, 60) || 'Our story', text: words, photo: photo(s.photo), since: /^(18|19|20)\d{2}$/.test(since) ? since : '', sign: text(s.sign, 50) } : null;
  },
  'google-analytics': (s) => { const id = text(s.id, 20).toUpperCase(); return /^G-[A-Z0-9]{6,14}$/.test(id) ? { id } : null; },
  'google-ads': (s) => {
    const m = /^(AW-\d{8,13})(?:\/([\w-]{6,40}))?$/.exec(text(s.id, 70)); const label = m?.[2] || text(s.label, 40);
    return m && /^[\w-]{6,40}$/.test(label) ? { id: m[1], label } : null;
  },
  clarity: (s) => { const id = text(s.id, 20).toLowerCase(); return /^[a-z0-9]{8,14}$/.test(id) ? { id } : null; },
  // The whole line Google gives can be pasted, or only the code in it.
  'google-search': (s) => { const t = text(s.token, 300); const v = /content=["']([^"']+)["']/i.exec(t)?.[1] || t; return /^[\w-]{20,100}$/.test(v) ? { token: v } : null; },
  'product-feed': () => ({}),
  'orders-sheet': () => ({}),
  'orders-zapier': () => ({}),
};

/** One app's settings as the page uses them, or null: off, not complete, or not now. */
export function cleanApp(id, set, config = {}, now = new Date()) {
  if (!Object.hasOwn(APPS, id) || !set || typeof set !== 'object') return null;
  return CLEAN[id](set, config, now);
}

/**
 * What this shop's page shows: { id: settings } of everything that is on, fits
 * this kind of shop and is complete. `tried`: { id, set } being tried on in Manage.
 */
export function appsOf(config, { tried = null, now = new Date(), own = null } = {}) {
  const sort = shopSort(config); const out = {};
  const on = { ...(config?.apps && typeof config.apps === 'object' ? config.apps : {}), ...(tried ? { [tried.id]: { ...tried.set, on: true } } : {}) };
  for (const [id, set] of Object.entries(on)) {
    // A widget made in PocketLink Studio brings its design with it (looks/widget.mjs).
    if (id.startsWith('sw-')) { const ok = own && set?.on === true ? own(set, sort, indiaDay(now)) : null; if (ok) out[id] = ok; continue; }
    if (!Object.hasOwn(APPS, id) || set?.on !== true || !APPS[id].fits.includes(sort)) continue;
    const ok = cleanApp(id, set, config, now);
    if (ok) out[id] = ok;
  }
  return out;
}
export const isWidget = (id) => APPS[id]?.kind === 'widget';
/** Widgets and connectors for this shop, in the store's order. A design for the page of a product is a widget with `page`. */
export const appsFor = (config, kind) => { const sort = shopSort(config); return Object.values(APPS).filter((a) => a.kind === kind && a.fits.includes(sort)); };
/** Do these settings work, whatever the day is? For the owner's form. */
export function readyApp(id, set, config = {}) {
  if (id === 'festive') return Boolean(pick(set?.art, ARTS.map((a) => a[0]), '') && isDay(set?.from) && isDay(set?.to) && set.from <= set.to);
  return Boolean(cleanApp(id, set || {}, config));
}

/* ── festivals ──────────────────────────────────────────────────────────── */
export const ARTS = Object.freeze([['toran', 'Toran'], ['diyas', 'Diyas'], ['lights', 'Lights'], ['kites', 'Kites'], ['colours', 'Colours'], ['flags', 'Flags'], ['snow', 'Snow']]);
// Name, first and last day, decoration, words. The days of 2027; the owner can change them.
export const FESTIVALS = Object.freeze([
  ['Makar Sankranti', '2027-01-08', '2027-01-16', 'kites', 'Til gul ghya, god god bola'],
  ['Republic Day', '2027-01-22', '2027-01-26', 'flags', 'Happy Republic Day'],
  ['Holi', '2027-03-15', '2027-03-23', 'colours', 'Happy Holi'],
  ['Gudi Padwa and Ugadi', '2027-04-01', '2027-04-08', 'toran', 'A new year, a new beginning'],
  ['Independence Day', '2027-08-10', '2027-08-15', 'flags', 'Happy Independence Day'],
  ['Raksha Bandhan', '2027-08-08', '2027-08-17', 'toran', 'Happy Raksha Bandhan'],
  ['Ganesh Chaturthi', '2027-08-28', '2027-09-14', 'toran', 'Ganpati Bappa Morya'],
  ['Navratri and Dussehra', '2027-09-30', '2027-10-09', 'toran', 'Happy Navratri'],
  ['Diwali', '2027-10-18', '2027-10-31', 'diyas', 'Shubh Deepavali'],
  ['Christmas and New Year', '2027-12-18', '2028-01-01', 'snow', 'Merry Christmas'],
  ['Shop birthday or a big sale', '', '', 'lights', 'Our big sale is on'],
].map((f) => Object.freeze(f)));
/** The next festivals from today, the nearest first. The last one has no date of its own. */
export const nextFestivals = (today) => FESTIVALS.filter(([, , to]) => !to || to >= today).sort((a, b) => (a[1] || '9').localeCompare(b[1] || '9'));

/* ── the day a parcel reaches ───────────────────────────────────────────── */
const IST = 330 * 60000;
export const indiaDay = (now = new Date()) => new Date(now.getTime() + IST).toISOString().slice(0, 10);
const indiaHour = (now) => new Date(now.getTime() + IST).getUTCHours();
// The first digits of a PIN code name the state (a few small neighbours share one).
const STATES = [['11', '11', 'DL'], ['12', '13', 'HR'], ['14', '16', 'PB'], ['17', '17', 'HP'], ['18', '19', 'JK'], ['20', '28', 'UP'], ['30', '34', 'RJ'], ['36', '39', 'GJ'], ['40', '44', 'MH'], ['45', '48', 'MP'], ['49', '49', 'CG'], ['50', '50', 'TS'], ['51', '53', 'AP'], ['56', '59', 'KA'], ['60', '66', 'TN'], ['67', '69', 'KL'], ['70', '74', 'WB'], ['75', '77', 'OD'], ['78', '78', 'AS'], ['79', '79', 'NE'], ['80', '85', 'BR']];
export function pinState(pin) {
  const p = String(pin); if (!/^[1-9]\d{5}$/.test(p)) return '';
  if (p.startsWith('403')) return 'GA';
  if (/^(246|248|249|263)/.test(p)) return 'UK';
  if (/^(81[4-9]|82[5-9]|83)/.test(p)) return 'JH';
  return STATES.find(([a, b]) => p.slice(0, 2) >= a && p.slice(0, 2) <= b)?.[2] || '';
}
/** { day: 'YYYY-MM-DD', zone } for a PIN code, or null when it is not one. Holidays of the shop are not counted. */
export function arrivalDay(set, pin, now = new Date()) {
  const p = String(pin || '').replace(/\D/g, '');
  const state = pinState(p); if (!state) return null;
  const zone = p.slice(0, 3) === set.pin.slice(0, 3) ? 'city' : state === pinState(set.pin) ? 'state' : 'rest';
  let left = set[zone]; let t = Date.parse(`${indiaDay(now)}T00:00:00Z`);
  const closed = () => set.off.includes(new Date(t).getUTCDay());
  // After the closing time, or on a holiday, the parcel leaves on the next working day.
  if (indiaHour(now) >= set.cut) t += 864e5;
  for (let i = 0; i < 14 && closed(); i += 1) t += 864e5;
  for (let i = 0; i < 400 && left > 0; i += 1) { t += 864e5; if (!closed()) left -= 1; }
  return { day: new Date(t).toISOString().slice(0, 10), zone };
}
export const dayWords = (d, long = true) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC' });

/* ── ready size tables ──────────────────────────────────────────────────── */
export const SIZE_TABLES = Object.freeze([
  { key: 'shoes-men', title: 'Men’s shoes', note: 'Stand on a paper, mark the heel and the longest toe, and measure between them.', match: /shoe|foot|sandal|chappal|slipper/i, head: ['India / UK', 'EU', 'US', 'Foot length (cm)'], rows: [['6', '40', '7', '25'], ['7', '41', '8', '26'], ['8', '42', '9', '27'], ['9', '43', '10', '28'], ['10', '44', '11', '29'], ['11', '45', '12', '30']] },
  { key: 'shoes-women', title: 'Women’s shoes', note: 'Measure your foot in the evening. Between two sizes, take the bigger one.', match: /ladies|women|girl|heel/i, head: ['India / UK', 'EU', 'US', 'Foot length (cm)'], rows: [['3', '36', '5', '22.5'], ['4', '37', '6', '23.5'], ['5', '38', '7', '24'], ['6', '39', '8', '25'], ['7', '40', '9', '25.5'], ['8', '41', '10', '26.5']] },
  { key: 'shirts-men', title: 'Men’s shirts and kurtas', note: 'Measure round the fullest part of the chest. The cloth itself is 3 to 4 inches bigger.', match: /shirt|kurta|men/i, head: ['Size', 'Chest (in)', 'Waist (in)', 'Shoulder (in)'], rows: [['S', '36 to 38', '30 to 32', '17'], ['M', '38 to 40', '32 to 34', '17.5'], ['L', '40 to 42', '34 to 36', '18'], ['XL', '42 to 44', '36 to 38', '18.5'], ['XXL', '44 to 46', '38 to 40', '19']] },
  { key: 'kurtis', title: 'Women’s kurtis and tops', note: 'These are body measures, not the measure of the cloth.', match: /kurti|dress|top|women|ladies|suit/i, head: ['Size', 'Bust (in)', 'Waist (in)', 'Hip (in)'], rows: [['S', '34', '28', '37'], ['M', '36', '30', '39'], ['L', '38', '32', '41'], ['XL', '40', '34', '43'], ['XXL', '42', '36', '45']] },
  { key: 'bangles', title: 'Bangles', note: 'Measure the inside of a bangle that fits you, from edge to edge.', match: /bangle|kada|jewel/i, head: ['Size', 'Inside (cm)', 'Inside (in)'], rows: [['2.2', '5.4', '2.13'], ['2.4', '5.7', '2.25'], ['2.6', '6.0', '2.38'], ['2.8', '6.4', '2.50'], ['2.10', '6.7', '2.63']] },
  { key: 'beds', title: 'Bedsheets', note: 'Measure the mattress, not the bed.', match: /bed|sheet|linen|textile|blanket/i, head: ['Size', 'For a mattress of', 'Sheet (in)'], rows: [['Single', '36 x 72 in', '60 x 90'], ['Double', '48 x 72 in', '90 x 100'], ['Queen', '60 x 78 in', '90 x 108'], ['King', '72 x 78 in', '108 x 108']] },
]);
/** The size tables for one product: the ones of its category, and the ones for everything. */
export const sizesFor = (set, product) => (set?.tables || []).filter((t) => !t.cats.length || t.cats.includes(String(product?.category)));

/* ── first answers, from the shop's own settings ────────────────────────── */
export function firstQuestions(config) {
  const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`; const cart = config?.cart || {}; const fee = Number(cart.shippingCharge) || 0; const above = Number(cart.freeShippingAbove) || 0;
  const pickup = config?.delivery?.mode === 'pickup'; const online = codTurnedOff(config?.payments);
  return [
    pickup ? { q: 'Do you deliver?', a: `You order here and pick it up from the shop${config?.address ? `: ${text(config.address, 160)}` : ''}.` }
      : { q: 'How much is delivery?', a: fee > 0 ? (above > 0 ? `Delivery is ${inr(fee)}. On orders above ${inr(above)} it is free.` : `Delivery is ${inr(fee)} on every order.`) : 'Delivery is free.' },
    pickup ? null : { q: 'How do I pay?', a: online ? 'Online, when you order: UPI, card or net banking.' : 'Cash when it reaches you, or online where the order page offers it.' },
    config?.whatsappNumber ? { q: 'Can I ask something before I order?', a: 'Yes. Press the WhatsApp button and send us a message or a photo.' } : null,
    { q: 'How do I know my order is taken?', a: 'You see the order page at once, with a link that shows where your order is.' },
  ].filter(Boolean);
}
