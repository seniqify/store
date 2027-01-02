/**
 * The header, the footer and the cart made of small pieces, as the team sees them in
 * Studio: names, ready starts, and what the editor does to them. Pure, like
 * studioLogic.mjs. The rules (what may stand where, how many) are in src/looks/design.mjs.
 *
 * A key says which thing is meant: 'header', 'hd:0' (its first row), 'hd:0:2:1' (the
 * second piece at the right of that row); the same with 'footer'/'ft' and 'cart'/'ct'.
 */
import { cleanOwn, OWN, PIECES } from '../looks/design.mjs';
import { PAGES } from '../looks/pages.mjs';

export const AREAS = Object.freeze({ hd: Object.freeze({ key: 'header', name: 'Header' }), ft: Object.freeze({ key: 'footer', name: 'Footer' }), ct: Object.freeze({ key: 'cart', name: 'Cart' }), pp: Object.freeze({ key: 'product', name: 'Product page' }) });
/** Made of pieces or the ordinary one; the header and the footer also have ready ones with a name. */
export const solo = (w) => w === 'ct' || w === 'pp';
/** 'hd', 'ft', 'ct' or 'pp' for a key of a header, a footer, a cart or the page of a product (also of a section under it, 'un:0'); '' for a section of the page itself. */
export const areaOf = (key) => { const w = String(key).split(':')[0]; if (w === 'un') return 'pp'; return OWN[w] ? w : Object.keys(AREAS).find((a) => AREAS[a].key === w) || ''; };
export const areaOn = (d, w) => Boolean(d[w]) && (solo(w) || d[AREAS[w].key] === 'own');
export const zoneNames = (w, n = 3) => (w === 'hd' ? ['Left', 'Middle', 'Right'] : w === 'ct' ? ['Top, always seen', 'Middle, it scrolls', 'End, always seen'] : w === 'pp' ? ['With the photos', 'The words', 'Under both'] : Array.from({ length: n }, (_, i) => `Column ${i + 1}`));

/* ── the pieces, in words ───────────────────────────────────────────────── */
// [name, what it shows]
export const PIECE_NAMES = Object.freeze({
  name: ['Shop name', 'With its logo'], words: ['Your words', 'A line you write'], menu: ['Categories', 'One tap to each'], burger: ['Menu button', 'Opens all categories'], search: ['Search box', 'Wide, to tap'], find: ['Search button', 'Only the icon'], cart: ['Cart button', 'With the number in it'],
  wa: ['WhatsApp', 'Opens a chat'], call: ['Call', 'The shop’s number'], open: ['Open or closed', 'Right now'], offer: ['Offer line', 'The shop’s own'], fact: ['Delivery and payment', 'The shop’s own rules'], btn: ['Button', 'Goes where you say'], photo: ['Photo', 'A small one'], icon: ['Icon with words', 'Made in Kolhapur...'],
  clock: ['Time left of a sale', 'While one runs'], line: ['Line', 'Between two pieces'], space: ['Empty space', 'Between two pieces'], big: ['Giant name', 'As wide as the page'], address: ['Address', 'With the way to it'], hours: ['Opening times', 'All seven days'], money: ['UPI and bank', 'With copy buttons'],
  pays: ['Ways to pay', 'Cash, UPI, cards'], stars: ['Stars', 'From real reviews'], photos: ['Product photos', 'Small squares'], gst: ['GST number', 'When the shop has one'], tagline: ['The shop’s line', 'Under its name'],
  head: ['Title and close', 'Your cart, 2 items'], free: ['Free delivery bar', 'How much is missing'], lines: ['What is in it', 'Photo, number, price'], more: ['You may also like', 'Products to add'], eta: ['When it comes', 'The shop’s own time'], sum: ['The bill', 'Delivery, GST, total'], saved: ['You save', 'Against the MRP'], pay: ['Checkout button', 'To the order'], keep: ['Keep shopping', 'Closes the cart'], upi: ['UPI ID', 'To pay at once'],
  pics: ['Photos', 'All photos of the product'], shots: ['More photos', 'The ones after the first'], title: ['Name', 'With the veg sign for food'], price: ['Price', 'With the MRP'], opts: ['Sizes and choices', 'The customer picks one'], buy: ['Button to buy', 'Puts it in the cart'], kind: ['Category', 'One tap to the others'], rate: ['Stars', 'Of the product, or the shop'], sold: ['How many were sold', 'When there are enough'],
  about: ['About it', 'The shop’s own text'], attrs: ['Details', 'Cloth, size, weight'], comes: ['When it comes', 'Delivery and payment'], ask: ['Ask on WhatsApp', 'With the name of the product'], share: ['Share', 'Sends the link'], said: ['Reviews', 'Of this product'], like: ['You may also like', 'Others of the same kind'],
});
/** What the picker shows for each place, in groups. */
export const PIECE_GROUPS = Object.freeze({
  hd: [['The shop', ['name', 'tagline', 'open', 'stars']], ['Find and buy', ['menu', 'burger', 'search', 'find', 'cart']], ['Talk', ['wa', 'call']], ['Say something', ['words', 'btn', 'offer', 'clock', 'fact', 'icon', 'photo']], ['Between', ['line', 'space']]],
  ft: [['The shop', ['name', 'tagline', 'address', 'hours', 'stars', 'gst', 'big']], ['Find and buy', ['menu', 'photos', 'btn']], ['Talk', ['wa', 'call', 'open']], ['Pay', ['pays', 'money', 'fact']], ['Say something', ['words', 'icon', 'photo']], ['Between', ['line', 'space']]],
  ct: [['Always there', ['head', 'lines', 'sum', 'pay']], ['Sell more', ['free', 'more', 'saved', 'offer', 'clock']], ['Make it sure', ['eta', 'fact', 'icon', 'wa', 'call', 'upi']], ['Say something', ['words', 'btn', 'photo', 'keep']], ['Between', ['line', 'space']]],
  pp: [['Always there', ['pics', 'title', 'price', 'opts', 'buy']], ['About the product', ['about', 'shots', 'attrs', 'kind', 'comes']], ['Make it sure', ['rate', 'sold', 'said', 'fact', 'pays', 'icon', 'ask']], ['Sell more', ['like', 'offer', 'clock']], ['Say something', ['words', 'btn', 'photo', 'wa', 'call', 'share']], ['Between', ['line', 'space']]],
});
const reach = (w) => (w === 'hd' ? [['', 'Icon'], ['button', 'Button'], ['words', 'Words']] : [['', 'Words'], ['button', 'Button']]);
/** The kinds of a piece in this place: [[value, name]], or null. */
export function kindsOf(w, p) {
  if (p === 'wa' || p === 'call') return reach(w);
  return {
    name: [['', 'Logo and name'], ['mark', 'Logo'], ['words', 'Name']], menu: [['', 'Words'], ['pills', 'Buttons'], ['photos', 'With photos']], search: [['', 'Filled'], ['line', 'Outline'], ['white', 'White']], cart: [['', 'Icon'], ['word', 'Icon and word'], ['pill', 'Button']],
    open: [['', 'Short'], ['more', 'With the time']], fact: [['', 'Delivery'], ['pay', 'Payment'], ['all', 'All']], btn: [['', 'Full'], ['line', 'Outline'], ['word', 'Words']], lines: [['', 'Small photo'], ['big', 'Big photo'], ['names', 'No photo']], sum: [['', 'Every line'], ['short', 'Only the total']], pay: [['', 'Word'], ['total', 'With the total']],
    pics: [['', 'To swipe'], ['thumbs', 'Small ones under it'], ['side', 'Small ones beside it'], ['grid', 'All at once'], ['one', 'Only the first']], shots: [['', 'One below the other'], ['two', 'Two in a row'], ['row', 'To swipe']], price: [['', 'With what is saved'], ['line', 'In one line'], ['short', 'Without the percent']], opts: [['', 'Buttons'], ['boxes', 'With the price'], ['list', 'A list to open']], buy: [['', 'One button'], ['price', 'With the price on it'], ['two', 'Also “Buy now”']], about: [['', 'Open'], ['fold', 'Opens with a tap']], attrs: [['', 'With ticks'], ['table', 'A table'], ['chips', 'Small boxes']],
  }[p] || null;
}
export const SIZE_NAMES = Object.freeze([['s', 'Small'], ['', 'Normal'], ['l', 'Large'], ['xl', 'Huge']]);
export const INK_NAMES = Object.freeze([['', 'Normal'], ['main', 'Main colour'], ['soft', 'Quiet']]);
/** Only on the page of a product: the shape of its photos, the colour of its button, what lies round a piece. */
export const PICS_SHAPES = Object.freeze([['', 'Like the cards'], ['1/1', 'Square'], ['4/5', 'Tall'], ['3/4', 'Taller'], ['4/3', 'Wide'], ['whole', 'The whole photo']]);
export const BUTTON_INKS = Object.freeze([['', 'Main'], ['accent', 'Second'], ['dark', 'Dark']]);
export const BOX_NAMES = Object.freeze([['', 'Nothing'], ['soft', 'Soft colour'], ['line', 'A line']]);
export const SCREEN_NAMES = Object.freeze([['', 'Everywhere'], ['ph', 'Phone'], ['dk', 'Computer']]);
/** How many a piece shows when nothing is set. */
export const USUAL = Object.freeze({ hd: { menu: 5 }, ft: { menu: 6, photos: 6 }, ct: { more: 4 }, pp: { said: 3, like: 6, shots: 4 } });
/** The words a button of a piece says by itself. */
export const SAYS = Object.freeze({ head: 'Your cart', pay: 'Checkout', keep: 'Keep shopping', more: 'You may also like', btn: 'See the offers', icon: 'Made by hand', words: 'Free exchange in 7 days', buy: 'Add to cart', about: 'About this product', attrs: 'Details', ask: 'Ask about it on WhatsApp', said: 'What buyers say', like: 'You may also like' });

/* ── ready starts ───────────────────────────────────────────────────────── */
const ph = (p, o) => ({ p, on: 'ph', ...o }); const dk = (p, o) => ({ p, on: 'dk', ...o }); const P = (p, o) => ({ p, ...o });
const strip = (tone = 'brand') => ({ z: [[], [P('offer')], []], tone, h: 36 });
/** The six ready headers, as pieces: a start that looks like what was there. */
const AS_PIECES = {
  hd: {
    centre: { rows: [strip(), { z: [[P('burger'), dk('find')], [P('name')], [ph('find'), dk('wa'), P('cart')]], h: 74, ln: true }] },
    mast: { rows: [strip(), { z: [[ph('burger')], [P('name', { z: 'xl', k: 'words' })], [ph('cart')]], h: 92 }, { z: [[], [dk('menu', { n: 7 })], [dk('find')]], h: 50, ln: true }] },
    bold: { rows: [strip('dark'), { z: [[ph('burger'), P('name')], [dk('menu', { n: 5 })], [P('find'), dk('wa'), P('cart')]], tone: 'brand', h: 74 }] },
    tworow: { rows: [strip(), { z: [[ph('burger'), P('name')], [dk('search')], [ph('find'), dk('wa', { k: 'button' }), P('cart')]], h: 78, ln: true }, { z: [[dk('menu', { n: 8 })], [], [dk('open')]], h: 48, ln: true }] },
    search: { rows: [{ z: [[P('name')], [dk('search', { k: 'white' })], [dk('wa'), P('cart', { k: 'word' })]], tone: 'brand', h: 76 }, { z: [[], [ph('search', { k: 'white' })], []], tone: 'brand', h: 62 }] },
    split: { over: true, rows: [{ z: [[ph('burger'), dk('menu', { n: 3 })], [P('name', { k: 'words' })], [P('find'), P('cart')]], h: 78 }] },
  },
  ft: {
    simple: { rows: [{ z: [[P('name'), P('address'), P('wa'), P('call')], [P('pays'), P('money'), P('gst')]], h: 46 }] },
    columns: { rows: [{ z: [[P('name'), P('tagline'), P('address')], [P('menu')], [P('wa'), P('call'), P('hours')], [P('pays'), P('money')]], h: 54 }] },
    bigname: { rows: [{ z: [[P('tagline'), P('address')], [P('menu')], [P('wa'), P('call'), P('pays')]], h: 54 }, { z: [[P('big')]], h: 16 }] },
  },
};
/** The ordinary cart and the ordinary page of a product, as pieces: what a click on one of their parts starts with. */
const ORDINARY = {
  ct: { rows: [{ z: [[P('head')], [P('lines')], [P('sum'), P('pay')]] }] },
  pp: { lay: 'one', rows: [{ z: [[P('pics')], [P('rate'), P('title'), P('price'), P('fact', { k: 'all' }), P('opts'), P('buy'), P('about'), P('attrs')], [P('said', { n: 5 })]] }] },
};
/** More starts: [id, name, the design, and for the page of a product the sections under it]. */
export const STARTS = Object.freeze({
  hd: [
    ['little', 'Name and cart', { rows: [{ z: [[P('name')], [], [P('cart')]], h: 72, ln: true }] }],
    ['three', 'Three rows', { rows: [{ z: [[P('fact')], [], [dk('open'), dk('call', { k: 'words' })]], tone: 'dark', h: 36 }, { z: [[ph('burger'), P('name')], [dk('search')], [ph('find'), dk('wa', { k: 'button' }), P('cart')]], h: 84 }, { z: [[], [P('menu', { k: 'photos', n: 8 })], []], tone: 'soft', h: 64 }] }],
    ['talk', 'WhatsApp first', { rows: [strip('accent'), { z: [[P('name')], [], [dk('search', { k: 'line' }), ph('find'), dk('wa', { k: 'button' }), ph('wa'), P('cart')]], h: 78, ln: true }] }],
    ['last', 'Only the last row stays', { st: 'last', rows: [{ z: [[], [P('name', { z: 'xl' })], []], h: 104 }, { z: [[P('burger')], [dk('menu', { n: 6 })], [P('find'), P('cart')]], h: 56, tone: 'soft' }] }],
  ],
  ft: [
    ['middle', 'All in the middle', { rows: [{ al: 'center', z: [[P('name', { z: 'xl' }), P('tagline'), P('menu', { k: 'pills' }), P('wa', { k: 'button' }), P('pays')]], h: 64 }] }],
    ['photos', 'Photos and a giant name', { rows: [{ z: [[P('photos', { n: 8 })]], h: 30, full: true }, { z: [[P('name'), P('address')], [P('menu')], [P('wa'), P('call'), P('pays')]], h: 48 }, { z: [[P('big')]], h: 14 }] }],
    ['visit', 'Come and visit', { rows: [{ z: [[P('words', { t: 'Come and see it yourself', z: 'xl' }), P('address'), P('btn', { t: 'Show the way', to: 'map' })], [P('hours')]], h: 64 }, { z: [[P('name')], [P('pays')]], h: 26, ln: true }] }],
  ],
  ct: [
    ['now', 'Like the ordinary one', ORDINARY.ct],
    ['little', 'Only what is needed', { rows: [{ z: [[P('head')], [P('lines')], [P('sum', { k: 'short' }), P('pay')]] }] }],
    ['more', 'Sell more', { rows: [{ z: [[P('head'), P('free')], [P('lines'), P('more', { n: 6 })], [P('sum'), P('saved'), P('pay', { k: 'total' }), P('keep')]] }] }],
    ['trust', 'Make it sure', { rows: [{ z: [[P('head')], [P('lines', { k: 'big' }), P('line'), P('fact', { k: 'all' })], [P('eta'), P('sum'), P('pay'), P('wa')]] }] }],
    ['sheet', 'From below', { at: 'bottom', w: 560, ht: 'brand', rows: [{ z: [[P('head')], [P('lines', { k: 'names' })], [P('sum', { k: 'short' }), P('pay', { k: 'total' })]] }] }],
  ],
  pp: [
    ['now', 'Like the ordinary one', ORDINARY.pp],
    ['usual', 'Photos, then words', { rows: [{ z: [[P('pics', { k: 'thumbs' })], [P('title'), P('rate'), P('price'), P('opts'), P('buy'), P('comes'), P('about', { k: 'fold' }), P('attrs', { k: 'table' })], [P('said'), P('like')]] }] }],
    ['big', 'All photos, large', { w: 62, wide: true, rows: [{ z: [[P('pics', { k: 'grid' })], [P('kind'), P('title', { z: 'l' }), P('price', { k: 'line' }), P('about'), P('opts', { k: 'boxes' }), P('buy', { k: 'price' }), P('ask')], [P('attrs', { k: 'chips' }), P('like')]] }] }],
    ['sure', 'Make it sure', { rows: [{ tone: 'soft', z: [[P('pics', { k: 'side' }), P('said', { n: 4 })], [P('title'), P('sold'), P('price'), P('opts'), P('buy', { k: 'two' }), P('fact', { k: 'all' }), P('line'), P('attrs'), P('about'), P('ask')], [P('like')]] }] }],
    ['one', 'One below the other', { lay: 'one', bar: 'all', rows: [{ z: [[P('pics')], [P('kind'), P('title', { z: 'xl' }), P('price'), P('opts'), P('buy'), P('about'), P('attrs', { k: 'table' }), P('comes')], [P('said'), P('like')]] }] }],
    ...PAGES.map((p) => [p.id, p.name, p.pp, p.un]),   // the ones sold on their own in the App store
  ],
});
const wear = (d, w, own) => ({ ...d, ...(solo(w) ? {} : { [AREAS[w].key]: 'own' }), [w]: cleanOwn(own, w) });
/** What the team put under the product itself stays. */
export function startWith(d, w, id) { const [, , own, un] = STARTS[w].find(([k]) => k === id) || STARTS[w][0]; const next = wear(d, w, own); return un && !d.un?.length ? { ...next, un: [...un] } : next; }
/** What is on the page now, as pieces. */
export const takeApart = (d, w) => (areaOn(d, w) ? d : solo(w) ? startWith(d, w, 'now') : wear(d, w, AS_PIECES[w][d[AREAS[w].key]] || STARTS[w][0][2]));
/** A ready one again (for the cart and the product page: the ordinary one). The pieces go; undo brings them back. */
export function readyOne(d, w, name) { const { [w]: gone, ...rest } = d; if (w === 'pp') delete rest.un; return solo(w) ? rest : { ...rest, [AREAS[w].key]: name }; }

/** A click on a part of the ordinary cart or product page ('pp?price'): it becomes the theme's own, and that part is chosen. Returns { d, key }. */
export function makeOwn(d, key) {
  const [w, p] = String(key).split('?'); const next = takeApart(d, w); let out = AREAS[w].key;
  next[w].rows.forEach((r, i) => r.z.forEach((z, j) => z.forEach((x, k) => { if (x.p === p) out = `${w}:${i}:${j}:${k}`; }))); return { d: next, key: out };
}

/* ── changing them ──────────────────────────────────────────────────────── */
const at = (key) => { const [w, r, z, i] = String(key).split(':'); return OWN[w] && r !== undefined ? { w, r: Number(r), z: z === undefined ? -1 : Number(z), i: i === undefined ? -1 : Number(i) } : null; };
const real = (patch) => Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false));
const rowsOf = (d, w) => d[w]?.rows || [];
const withRows = (d, w, rows) => ({ ...d, [w]: { ...d[w], rows } });
const inRow = (d, a, f) => withRows(d, a.w, rowsOf(d, a.w).map((r, n) => (n === a.r ? f(r) : r)));
const inZone = (d, a, f) => inRow(d, a, (r) => ({ ...r, z: r.z.map((z, n) => (n === a.z ? f(z) : z)) }));
export const isPiece = (key) => (at(key)?.i ?? -1) >= 0;
export const isRow = (key) => { const a = at(key); return Boolean(a) && a.z < 0 && !solo(a.w); };
export const rowAt = (d, key) => { const a = at(key); return (a && rowsOf(d, a.w)[a.r]) || null; };
export const pieceAt = (d, key) => { const a = at(key); return (a && a.i >= 0 && rowsOf(d, a.w)[a.r]?.z[a.z]?.[a.i]) || null; };
export const placeOf = at;
export const allPieces = (d, w) => rowsOf(d, w).flatMap((r) => r.z.flat());
export const mustStay = (w, p) => PIECES[p]?.must === OWN[w].in;

/** Settings of the whole header, footer or cart. */
export const setOwn = (d, w, patch) => { const { rows, ...rest } = d[w]; return { ...d, [w]: { ...real({ ...rest, ...patch }), rows } }; };
export const setRow = (d, key, patch) => { const a = at(key); return a ? inRow(d, a, ({ z, ...r }) => ({ ...real({ ...r, ...patch }), z: patch.z || z })) : d; };
export const setPiece = (d, key, patch) => { const a = at(key); return a ? inZone(d, a, (z) => z.map((x, n) => (n === a.i ? real({ ...x, ...patch }) : x))) : d; };

export const canAddPiece = (d, w, p) => PIECES[p]?.in.includes(OWN[w].in) && allPieces(d, w).length < OWN[w].most && !(mustStay(w, p) && allPieces(d, w).some((x) => x.p === p));
/** Adds a piece at the end of a place ('hd:0:2'). Returns { d, key }. */
export function addPiece(d, zone, p) {
  const a = at(zone); if (!a || !canAddPiece(d, a.w, p)) return { d, key: zone }; let i = 0;
  const x = { p, ...(p === 'btn' ? { to: 'offers' } : p === 'icon' ? { i: 'star' } : {}) };
  return { d: inZone(d, a, (z) => { i = z.length; return [...z, x]; }), key: `${a.w}:${a.r}:${a.z}:${i}` };
}
export function removePiece(d, key) { const a = at(key); const x = pieceAt(d, key); return !x || mustStay(a.w, x.p) ? d : inZone(d, a, (z) => z.filter((_, n) => n !== a.i)); }
/** Moves a piece to a place, before the piece that is `to`-th there now. Returns { d, key }. */
export function movePiece(d, key, zone, to = Infinity) {
  const a = at(key), b = at(zone); const x = pieceAt(d, key); if (!x || !b || a.w !== b.w || !rowsOf(d, b.w)[b.r]?.z[b.z]) return { d, key };
  const same = a.r === b.r && a.z === b.z; const out = inZone(d, a, (z) => z.filter((_, n) => n !== a.i)); let i = 0;
  return { d: inZone(out, b, (z) => { i = Math.max(0, Math.min(z.length, same && to > a.i ? to - 1 : to)); return [...z.slice(0, i), x, ...z.slice(i)]; }), key: `${b.w}:${b.r}:${b.z}:${i}` };
}
/** One step earlier (-1) or later (1), on to the next place and the next row. Null when there is no further. */
export function stepPiece(d, key, by) {
  const a = at(key); const rows = rowsOf(d, a.w); const n = rows[a.r]?.z[a.z]?.length; if (n === undefined) return null;
  if (by < 0 ? a.i > 0 : a.i < n - 1) return movePiece(d, key, `${a.w}:${a.r}:${a.z}`, by < 0 ? a.i - 1 : a.i + 2);
  const places = rows.flatMap((r, i) => r.z.map((_, j) => `${a.w}:${i}:${j}`)); const next = places[places.indexOf(`${a.w}:${a.r}:${a.z}`) + by];
  return next ? movePiece(d, key, next, by < 0 ? Infinity : 0) : null;
}

export const canAddRow = (d, w) => !solo(w) && rowsOf(d, w).length < OWN[w].rows;
export function addRow(d, w) { if (!canAddRow(d, w)) return { d, key: '' }; const rows = rowsOf(d, w); return { d: withRows(d, w, [...rows, { z: w === 'hd' ? [[], [], []] : [[], []], h: w === 'hd' ? 56 : 40 }]), key: `${w}:${rows.length}` }; }
/** Why a row cannot go, or '' when it can. */
export function keepsRow(d, key) {
  const a = at(key); const r = rowAt(d, key); if (!r) return 'gone'; const must = r.z.flat().find((x) => mustStay(a.w, x.p));
  return rowsOf(d, a.w).length < 2 ? 'It is the only row.' : must ? `“${PIECE_NAMES[must.p][0]}” is in it. Move that to another row first.` : '';
}
export const removeRow = (d, key) => { const a = at(key); return keepsRow(d, key) ? d : withRows(d, a.w, rowsOf(d, a.w).filter((_, n) => n !== a.r)); };
export function moveRow(d, key, by) { const a = at(key); const rows = [...rowsOf(d, a.w)]; const to = a.r + by; if (to < 0 || to >= rows.length) return { d, key }; const [r] = rows.splice(a.r, 1); rows.splice(to, 0, r); return { d: withRows(d, a.w, rows), key: `${a.w}:${to}` }; }
/** One column more or less in a row of the footer; what stood in the last one goes to the one before it. */
export function setColumns(d, key, n) {
  const r = rowAt(d, key); const [least, most] = OWN.ft.zones; const to = Math.max(least, Math.min(most, n)); if (!r || at(key).w !== 'ft') return d; const z = r.z.slice(0, to); while (z.length < to) z.push([]);
  z[to - 1] = [...z[to - 1], ...r.z.slice(to).flat()]; return setRow(d, key, { z });
}

/** The name of a part of the header, the footer or the cart. */
export function ownName(d, key) {
  const a = at(key); const w = areaOf(key); if (!w || String(key).startsWith('un:')) return ''; if (!a) return AREAS[w].name;
  const x = pieceAt(d, key); if (x) return PIECE_NAMES[x.p][0]; return rowAt(d, key) && a.z < 0 ? `${AREAS[w].name}, row ${a.r + 1}` : '';
}
/** What is too much for a phone: the first such row, in words, or ''. */
export function tooFull(d) {
  if (!areaOn(d, 'hd')) return '';
  const WIDE = { name: 2, search: 2, menu: 1, offer: 2, words: 2, fact: 2, clock: 2, tagline: 2, icon: 2, btn: 2, space: 0.5, line: 0.2 }; const size = (x) => (['wa', 'call'].includes(x.p) ? (x.k ? 2 : 1) : x.p === 'cart' && x.k === 'pill' ? 1.6 : WIDE[x.p] || 1);
  const i = d.hd.rows.findIndex((r) => r.on !== 'dk' && r.z.flat().filter((x) => x.on !== 'dk').reduce((n, x) => n + size(x), 0) > 5.5);
  return i < 0 ? '' : `Row ${i + 1} of the header is too full for a phone. Show some of it only on a computer`;
}
