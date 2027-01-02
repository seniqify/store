/**
 * What a theme made in PocketLink Studio may say (studio.pocketlink.store).
 *
 * A Studio theme is data, not code: colours, letters, corners, and which header,
 * top, sections, product cards and footer to use. A shop that wears one carries
 * the design in config.theme.look.d (written only by the database), and every
 * value passes through cleanDesign before it is drawn: a word that is not in the
 * lists below, a colour that is not a colour, a size out of range is left out.
 * A photo is one of the shop's own or a file the team put in our own storage; an
 * address of somebody else's site cannot be written in a design at all.
 *
 * Pure: no React, no network.
 */
import { arr, cleanDays, HEX, lines, list, num, obj, photo, pick, put, video, whole, words } from './clean.mjs';
import { cleanBar, cleanCanvas, cleanPop, cleanRows, MOST_BARS, MOST_POPS } from './blocks.mjs';
import { GOES, ICONS } from './words.mjs';

export { GOES, GO_NAMES, ICONS } from './words.mjs';
export { isPhoto, words } from './clean.mjs';
export const TONES = list('', 'soft', 'brand', 'dark', 'accent');
export const EDGES = list('', 'bottom', 'wave', 'zigzag', 'slant');
export const DECOS = list('', 'buti', 'waves', 'dots', 'checks', 'rays', 'toran');
export const HEADERS = list('centre', 'mast', 'bold', 'tworow', 'search', 'split', 'own');
export const ANNS = list('', 'ink', 'soft', 'accent');
export const HEROES = list('arch', 'square', 'case', 'big', 'side', 'petals', 'pages', 'fan', 'label', 'stitch', 'box', 'offers', 'banner', 'words', 'jewel', 'pallu', 'bottle', 'glass', 'jaali', 'stage', 'none');
export const CARDS = list('plain', 'outline', 'hair', 'hard', 'box', 'plus', 'ink', 'tint', 'packet', 'stitch', 'mat', 'panel', 'paper');
export const HEADS = list('', 'line', 'stitch', 'centre', 'bar', 'tight');
export const BUTTONS = list('', 'line', 'hard', 'under');
export const CHIPS = list('', 'quiet', 'tabs');
export const RATIOS = list('1/1', '4/5', '3/4', '4/3');
export const CUTS = list('', 'arch', 'round');
export const GAPS = list('', 'close', 'airy');
export const FOOTERS = list('simple', 'columns', 'bigname', 'own');
export const LINES = list('wave', 'zigzag', 'scallop', 'diamonds', 'dots', 'stitch', 'petals', 'zari');

/* what every part can have (b): space, size, place, and what lies behind it */
export const WIDTHS = list('', 'narrow', 'wide', 'full');
export const PLACES = list('', 'left', 'center', 'right');
export const UPS = list('', 'top', 'bottom');
export const SCREENS = list('', 'ph', 'dk');
/** Where words stand on a photo; 'under': below it, not on it. */
export const SPOTS = list('', 'tl', 'top', 'tr', 'left', 'right', 'bl', 'bottom', 'br', 'under');
export const PHOTO_SHAPES = list('', 'strip', 'square', 'tall', 'screen', 'whole');

/**
 * The sections a page can have, and which settings each one takes. title: 1, or its
 * most letters; n = [least, most]; k: its kinds; x: more words (the most letters);
 * go: a button; src: a photo; own: what the shop's owner fills in (ownParts.mjs).
 */
export const SECTIONS = Object.freeze({
  circles: { title: 1 }, arches: { title: 1 }, swatches: { title: 1 }, diamonds: { title: 1 }, tiles: { title: 1, n: [2, 12] }, colour: { title: 1, n: [2, 12] },
  loved: { title: 1, n: [2, 8] }, rail: { title: 1, n: [4, 12] }, deals: { title: 1, n: [2, 12] }, rows: { n: [1, 5] },
  tray: { title: 1, n: [4, 12] }, shelf: { title: 1, n: [3, 10] }, bento: { title: 1 },
  star: {}, saving: { title: 1 }, wall: {}, pages: {}, strip: {}, pair: {}, band: { title: 1, src: 1, go: 1 }, say: { title: 1 },
  ticker: { bare: 1 }, facts: {}, budget: { title: 1, pill: 1 }, top5: { title: 1 }, ask: {}, visit: { title: 1 }, line: { bare: 1, k: LINES },

  slider: { title: 1, n: [2, 8], k: list('', 'peek', 'three'), every: [0, 12], sh: PHOTO_SHAPES, own: 'slider' }, photo: { title: 90, x: 240, go: 1, src: 1, k: SPOTS, sh: PHOTO_SHAPES }, text: { title: 90, x: 700, go: 1, k: list('', 'big', 'small') },
  video: { title: 1, k: list('', 'big', 'grid'), v: 6, own: 'videos' }, gallery: { title: 1, n: [4, 12], k: list('', 'mosaic', 'round', 'swipe'), own: 'gallery' }, before: { title: 1, own: 'before-after' }, story: { title: 1, k: list('', 'right', 'middle'), own: 'story' },
  steps: { title: 1, k: list('', 'line', 'boxes'), items: 6 }, questions: { title: 1, k: list('', 'two'), own: 'questions' }, reviews: { title: 1, n: [2, 12], k: list('', 'grid', 'big') }, numbers: { title: 1 },
  tabs: { title: 1, n: [4, 12] }, seen: { title: 1 }, sale: { title: 1 }, clock: { title: 1, k: list('', 'line') }, coupon: { title: 1, k: list('', 'line'), own: 'coupon' },
  enquiry: { title: 1, x: 200 }, notice: { title: 120, go: 1, i: 1 }, gap: { bare: 1, n: [8, 240] },
  cols: { title: 1, rows: 1 }, free: { canvas: 1 },
});
/** Sections that may stand on a page more than once. */
export const MANY = list('line', 'say', 'photo', 'text', 'notice', 'gap', 'cols', 'free');
/** What may be added under a product, on the page every product opens: [cleanDesign], `un`. */
export const ON_PRODUCT = list('video', 'photo', 'text', 'questions', 'steps', 'gallery', 'slider', 'before', 'story', 'reviews', 'loved', 'rail', 'tray', 'shelf', 'deals', 'top5', 'seen', 'facts', 'ticker', 'numbers', 'coupon', 'clock', 'notice', 'say', 'band', 'ask', 'enquiry', 'visit', 'line', 'gap', 'cols', 'free');
export const MOST_UNDER = 10;
/** What may be added to a ready page for services or rooms: nothing that needs products, prices or a cart. */
export const ON_PAGES = list('slider', 'photo', 'text', 'video', 'gallery', 'before', 'story', 'steps', 'questions', 'reviews', 'notice', 'gap', 'line', 'say', 'band', 'enquiry', 'visit', 'cols', 'free');
/** The page's own parts that can be left out, because a section of the theme takes their place. */
export const PAGE_OFF = list('team', 'work', 'how', 'faq', 'far', 'acts', 'spa', 'house', 'food', 'facts', 'said');
export const MOST = 24;

/* ── a header, a footer and a cart made of small pieces ─────────────────── */
/**
 * in: where a piece can stand (h header, f footer, c cart, p the page of one product). t: its words (the most
 * letters); k: its kinds; z: it has a size; n: how many; go, src, i as above.
 * must: it cannot be taken away, because a shop cannot sell without it. sh: the shape of its photos; f: the colour
 * of its button; t2: the words on its second button. On the page of a product every piece also has bx, al and mt.
 */
export const PIECES = Object.freeze({
  name: { in: 'hf', k: list('', 'mark', 'words'), z: 1 }, words: { in: 'hfcp', t: 160, z: 1 }, menu: { in: 'hf', k: list('', 'pills', 'photos'), n: [1, 12] }, burger: { in: 'h' },
  search: { in: 'h', k: list('', 'line', 'white') }, find: { in: 'h' }, cart: { in: 'h', k: list('', 'word', 'pill'), must: 'h' },
  wa: { in: 'hfcp', k: list('', 'button', 'words') }, call: { in: 'hfcp', k: list('', 'button', 'words') }, open: { in: 'hf', k: list('', 'more') }, offer: { in: 'hcp' }, fact: { in: 'hfcp', k: list('', 'pay', 'all') },
  btn: { in: 'hfcp', t: 28, go: 1, k: list('', 'line', 'word') }, photo: { in: 'hfcp', src: 1, z: 1, go: 1 }, icon: { in: 'hfcp', i: 1, t: 60 }, clock: { in: 'hcp' }, line: { in: 'hfcp' }, space: { in: 'hfcp', z: 1 },
  big: { in: 'f' }, address: { in: 'f' }, hours: { in: 'f' }, money: { in: 'f' }, pays: { in: 'fp' }, stars: { in: 'hf' }, photos: { in: 'f', n: [3, 10] }, gst: { in: 'f' }, tagline: { in: 'hf', z: 1 },
  head: { in: 'c', t: 30, must: 'c' }, free: { in: 'c' }, lines: { in: 'c', k: list('', 'big', 'names'), must: 'c' }, more: { in: 'c', t: 40, n: [2, 8] }, eta: { in: 'c' }, sum: { in: 'c', k: list('', 'short'), must: 'c' }, saved: { in: 'c' }, pay: { in: 'c', t: 24, k: list('', 'total'), must: 'c' }, keep: { in: 'c', t: 28 }, upi: { in: 'c' },
  pics: { in: 'p', k: list('', 'thumbs', 'side', 'grid', 'one'), sh: list('', '1/1', '4/5', '3/4', '4/3', 'whole'), must: 'p' }, shots: { in: 'p', k: list('', 'two', 'row'), n: [1, 6] }, title: { in: 'p', z: 1, must: 'p' }, price: { in: 'p', k: list('', 'line', 'short'), z: 1, must: 'p' }, opts: { in: 'p', k: list('', 'boxes', 'list'), must: 'p' }, buy: { in: 'p', t: 24, t2: 24, k: list('', 'price', 'two'), f: list('', 'accent', 'dark'), must: 'p' },
  kind: { in: 'p' }, rate: { in: 'p' }, sold: { in: 'p' }, about: { in: 'p', t: 40, k: list('', 'fold') }, attrs: { in: 'p', t: 40, k: list('', 'table', 'chips') }, comes: { in: 'p' }, ask: { in: 'p', t: 40 }, share: { in: 'p' }, said: { in: 'p', t: 40, n: [1, 10] }, like: { in: 'p', t: 40, n: [2, 8] },
});
export const SIZES = list('', 's', 'l', 'xl');
export const INKS = list('', 'main', 'soft');
/** What lies behind a piece on the page of a product: nothing, a soft colour, or a line round it. */
export const BOXES = list('', 'soft', 'line');
/** Each part that is made of pieces: its rows, the places in a row, and the most pieces. */
export const OWN = Object.freeze({ hd: { in: 'h', rows: 4, zones: [3, 3], most: 26 }, ft: { in: 'f', rows: 5, zones: [1, 5], most: 40 }, ct: { in: 'c', rows: 1, zones: [3, 3], most: 24 }, pp: { in: 'p', rows: 1, zones: [3, 3], most: 32 } });
export const STAYS = list('', 'last', 'no');
export const CART_AT = list('', 'left', 'bottom', 'middle', 'full');
/** How the photos and the words of a product stand on a computer; what is under both goes across. rise: the photos fill their side, and on a phone the words come up over them. */
export const PP_LAY = list('', 'flip', 'one', 'rise');
/** The price and the button at the foot of the screen: on a phone, always, never. */
export const PP_BAR = list('', 'all', 'no');
/** What its top line says: the shop's name, the product's, or nothing. */
export const PP_TOP = list('', 'item', 'none');

/** What a part has for itself: { pt, pb, h, w, ta, va, fs, col, bg, dk, light, on, from, to, yr }, or null when nothing is set. `little`: a thin part, that is only shown or not. */
export function cleanBox(given, little = false) {
  const o = obj(given); const out = {};
  if (!little) {
    put(out, 'pt', whole(o.pt, 0, 240)); put(out, 'pb', whole(o.pb, 0, 240)); put(out, 'h', whole(o.h, 0, 1000) || ''); put(out, 'w', pick(o.w, WIDTHS)); put(out, 'ta', pick(o.ta, PLACES)); put(out, 'va', pick(o.va, UPS));
    const fs = num(o.fs, 0.6, 1.8); if (fs !== undefined && fs !== 1) out.fs = Math.round(fs * 100) / 100;
    if (HEX.test(o.col)) out.col = o.col.toLowerCase();
    put(out, 'bg', photo(o.bg)); if (out.bg) { const dk = whole(o.dk, 0, 90); if (dk !== undefined && dk !== 50) out.dk = dk; if (o.light === true) out.light = true; }
  }
  put(out, 'on', pick(o.on, SCREENS)); Object.assign(out, cleanDays(o));
  return Object.keys(out).length ? out : null;
}
const item = (given) => { const o = obj(given); const out = {}; put(out, 'i', ICONS.includes(o.i) ? o.i : ''); put(out, 't', words(o.t, 40)); put(out, 's', words(o.s, 120)); return out.t ? out : null; };

/** One section: { t, title?, n?, tone?, edge?, deco?, k?, pill?, x?, go?, to?, src?, sh?, every?, i?, v?, items?, rows? | h, ph, th?, b? }, or null. `once`: see cleanBlock. */
export function cleanSection(given, once = new Set()) {
  const o = typeof given === 'string' ? { t: given } : obj(given);
  if (typeof o.t !== 'string' || !Object.hasOwn(SECTIONS, o.t)) return null;
  const may = SECTIONS[o.t]; const out = { t: o.t };
  if (may.title) put(out, 'title', words(o.title, may.title === 1 ? 60 : may.title));
  if (may.n && typeof o.n === 'number') put(out, 'n', Math.round(num(o.n, may.n[0], may.n[1])));
  put(out, 'tone', pick(o.tone, TONES));
  if (!may.bare) { put(out, 'edge', pick(o.edge, EDGES)); put(out, 'deco', pick(o.deco, DECOS)); }
  if (may.k) put(out, 'k', pick(o.k, may.k));
  if (may.pill && o.pill === true) out.pill = true;
  if (may.x) put(out, 'x', lines(o.x, may.x));
  if (may.go) { put(out, 'go', words(o.go, 28)); put(out, 'to', pick(o.to, GOES)); }
  if (may.src) put(out, 'src', photo(o.src));
  if (may.sh) put(out, 'sh', pick(o.sh, may.sh));
  if (may.every) { const e = whole(o.every, may.every[0], may.every[1]); if (e !== undefined && e !== 5) out.every = e; }
  if (may.i) put(out, 'i', ICONS.includes(o.i) ? o.i : '');
  if (may.v) { const v = [...new Set(arr(o.v).filter(video))].slice(0, may.v); if (v.length) out.v = v; }
  if (may.items) { const all = arr(o.items).map(item).filter(Boolean).slice(0, may.items); if (all.length) out.items = all; }
  if (may.rows) out.rows = cleanRows(o.rows, once); if (may.canvas) Object.assign(out, cleanCanvas(o, once));
  const b = cleanBox(o.b, Boolean(may.bare)); if (b) out.b = b;
  return out;
}
const sections = (given, seen, once, may) => arr(given).map((o) => cleanSection(o, once)).filter((o) => o && (!may || may.includes(o.t)) && (MANY.includes(o.t) || (!seen.has(o.t) && seen.add(o.t)))).slice(0, MOST);

/** One piece of a header (h), a footer (f), a cart (c) or the page of a product (p): { p, t?, k?, z?, n?, to?, src?, i?, c?, on? }, or null. */
export function cleanPiece(given, place) {
  const o = typeof given === 'string' ? { p: given } : obj(given);
  if (typeof o.p !== 'string' || !Object.hasOwn(PIECES, o.p) || !PIECES[o.p].in.includes(place)) return null;
  const may = PIECES[o.p]; const out = { p: o.p };
  if (may.t) put(out, 't', words(o.t, may.t)); if (may.k) put(out, 'k', pick(o.k, may.k)); if (may.z) put(out, 'z', pick(o.z, SIZES));
  if (may.n && typeof o.n === 'number') out.n = Math.round(num(o.n, may.n[0], may.n[1]));
  if (may.go) put(out, 'to', pick(o.to, GOES)); if (may.src) put(out, 'src', photo(o.src)); if (may.i) put(out, 'i', ICONS.includes(o.i) ? o.i : '');
  if (may.sh) put(out, 'sh', pick(o.sh, may.sh)); if (may.f) put(out, 'f', pick(o.f, may.f)); if (may.t2) put(out, 't2', words(o.t2, may.t2));
  if (place === 'p') { put(out, 'bx', pick(o.bx, BOXES)); put(out, 'al', pick(o.al, PLACES)); put(out, 'mt', whole(o.mt, 0, 120) || ''); }
  put(out, 'c', pick(o.c, INKS)); put(out, 'on', pick(o.on, SCREENS));
  return out;
}
/**
 * A header (hd), footer (ft), cart (ct) or product page (pp) made of pieces, or null. `rows`: each has its
 * places `z` (left, middle, right; columns; or the top, middle and end of the cart) with
 * the pieces in them. What a shop cannot sell without is put back when it is missing.
 */
export function cleanOwn(given, which) {
  const o = obj(given); const how = OWN[which]; let left = how.most; const once = new Set();
  const rows = arr(o.rows).slice(0, how.rows).map((r0) => {
    const r = obj(r0); const z = arr(r.z).slice(0, how.zones[1]).map((zone) => arr(zone).map((x) => cleanPiece(x, how.in)).filter((x) => {
      if (!x || left <= 0 || (PIECES[x.p].must === how.in && (once.has(x.p) || !once.add(x.p)))) return false;
      left -= 1; return true;
    }));
    while (z.length < how.zones[0]) z.push([]);
    const out = { z }; put(out, 'tone', pick(r.tone, TONES)); if (HEX.test(r.col)) out.col = r.col.toLowerCase();
    if (!['ct', 'pp'].includes(which)) { put(out, 'h', whole(r.h, 0, 160) || ''); const g = whole(r.g, 0, 60); if (g !== undefined) out.g = g; if (r.ln === true) out.ln = true; if (r.full === true) out.full = true; put(out, 'on', pick(r.on, SCREENS)); put(out, 'al', pick(r.al, PLACES)); }
    return out;
  });
  if (!rows.length) return null;
  const out = { rows };
  if (which === 'hd') {
    put(out, 'st', pick(o.st, STAYS)); if (o.over === true) out.over = true; if (o.fl === true) out.fl = true;
    const cart = rows.flatMap((r) => r.z.flat()).find((x) => x.p === 'cart');
    if (!cart) { const r = rows.find((x) => !x.on) || rows[0]; delete r.on; r.z[2].push({ p: 'cart' }); } else { delete cart.on; for (const r of rows) if (r.z.flat().includes(cart)) delete r.on; }
  }
  if (which === 'ct') {
    const [top, mid, end] = rows[0].z; const all = () => [...top, ...mid, ...end]; const has = (p) => all().some((x) => x.p === p);
    if (!has('head')) top.unshift({ p: 'head' }); if (!has('lines')) mid.unshift({ p: 'lines' }); if (!has('sum')) end.push({ p: 'sum' }); if (!has('pay')) end.push({ p: 'pay' });
    for (const x of all()) if (PIECES[x.p].must) delete x.on;
    put(out, 'at', pick(o.at, CART_AT)); const w = whole(o.w, 320, 640); if (w !== undefined) out.w = w; const r = whole(o.r, 0, 40); if (r !== undefined) out.r = r; put(out, 'ht', pick(o.ht, TONES)); put(out, 'et', pick(o.et, TONES));
    if (!['', 'soft'].includes(rows[0].tone || '')) delete rows[0].tone; delete rows[0].col;
  }
  if (which === 'pp') {
    // Photos first, then name, price, sizes and the button: in this order when one of them was missing.
    const [left, right, under] = rows[0].z; const all = () => [...left, ...right, ...under]; const has = (p) => all().some((x) => x.p === p);
    if (!has('pics')) left.unshift({ p: 'pics' }); ['title', 'price', 'opts', 'buy'].forEach((p, i) => { if (!has(p)) right.splice(i, 0, { p }); });
    for (const x of all()) if (PIECES[x.p].must) delete x.on;
    put(out, 'lay', pick(o.lay, PP_LAY)); const w = whole(o.w, 35, 65); if (w !== undefined && w !== 52) out.w = w; const g = whole(o.g, 8, 60); if (g !== undefined && g !== 18) out.g = g; put(out, 'bar', pick(o.bar, PP_BAR)); put(out, 'tb', pick(o.tb, PP_TOP)); if (o.wide === true) out.wide = true; if (o.move === true) out.move = true; if (o.amb === true) out.amb = true;
  }
  return out;
}

/** Popups and banners: [cleanPop], [cleanBar]. Nothing at all when there are none. */
function extras(d, once) {
  const po = arr(d.po).slice(0, MOST_POPS).map((x) => cleanPop(x, once)); const ba = arr(d.ba).slice(0, MOST_BARS).map((x) => cleanBar(x, once));
  return { ...(po.length ? { po } : {}), ...(ba.length ? { ba } : {}) };
}

/**
 * A design with every value checked, or null when there is none. `base`: a theme for
 * services or rooms this one is made from. Such a page keeps its own parts; its
 * colours, letters and corners change, sections can be added before (top) and after
 * its list, and some of its own parts can be left out (off).
 */
export function cleanDesign(given) {
  const d = obj(given); const c = obj(d.c);
  if (!HEX.test(c.br) || !HEX.test(c.ac) || !HEX.test(c.bg) || !HEX.test(c.sf) || !HEX.test(c.ink)) return null;
  const name = (v) => (/^[A-Za-z0-9 ]{2,40}$/.test(v || '') ? v : 'Mukta'); const h = obj(d.hero); const seen = new Set(); const once = new Set(); const may = d.base ? ON_PAGES : null;
  const hero = { t: pick(h.t, HEROES, 'square') };
  put(hero, 'tone', pick(h.tone, TONES)); put(hero, 'edge', pick(h.edge, EDGES)); put(hero, 'deco', pick(h.deco, DECOS)); if (h.side === 'left') hero.side = 'left'; put(hero, 'go', words(h.go, 28)); put(hero, 'to', pick(h.to, GOES)); put(hero, 'b', cleanBox(h.b));
  const own = Object.fromEntries([['hd', d.header], ['ft', d.footer], ['ct', 'own'], ['pp', 'own']].map(([k, on]) => [k, on === 'own' && !d.base ? cleanOwn(d[k], k) : null]).filter(([, v]) => v));
  // Sections of its own under the product, when that page is the theme's own. What is on the home page may be here too.
  const un = own.pp ? sections(d.un, new Set(), once, ON_PRODUCT).slice(0, MOST_UNDER) : [];
  const off = d.base ? PAGE_OFF.filter((k) => arr(d.off).includes(k)) : [];
  return {
    base: /^[a-z]{2,20}$/.test(d.base || '') ? d.base : '',
    c: Object.fromEntries(['br', 'ac', 'bg', 'sf', 'ink'].map((k) => [k, c[k].toLowerCase()])), dark: d.dark === true, shop: d.shop === true,
    fh: name(d.fh), fb: name(d.fb), font: /^[A-Za-z0-9+:;,.@&=]{2,255}$/.test(d.font || '') ? d.font : 'Mukta:wght@400;500;600;700',
    hs: num(d.hs, 0.7, 1.5, 1), hw: pick(d.hw, [400, 500, 600, 700, 800], 600), hc: pick(d.hc, ['none', 'uppercase']),
    r: Math.round(num(d.r, 0, 40, 12)), rb: Math.round(num(d.rb, 0, 99, 12)),
    header: own.hd || d.header !== 'own' ? pick(d.header, HEADERS) : 'centre', ann: pick(d.ann, ANNS), hero,
    top: sections(d.top, seen, once, may), list: words(d.list, 40), after: sections(d.after, seen, once, may),
    card: pick(d.card, CARDS), ratio: pick(d.ratio, RATIOS, '4/5'), cut: pick(d.cut, CUTS), align: pick(d.align, ['left', 'center']), names: pick(d.names, ['', 'text']), cols: pick(d.cols, [4, 3, 5]), gap: pick(d.gap, GAPS), unit: d.unit === true, ...(d.fill === true ? { fill: true } : {}),
    heads: pick(d.heads, HEADS), btn: pick(d.btn, BUTTONS), chips: pick(d.chips, CHIPS),
    footer: own.ft || d.footer !== 'own' ? pick(d.footer, FOOTERS) : 'simple', foot: pick(d.foot, TONES), ...(cleanBox(d.lb) && !d.base ? { lb: cleanBox(d.lb) } : {}), ...own, ...(un.length ? { un } : {}), ...extras(d, once), ...(off.length ? { off } : {}),
  };
}

/* ── a widget made in Studio ────────────────────────────────────────────── */
/** Where a widget shows: in the page, on the page of every product, as a popup, or as a banner. */
export const WIDGET_AT = list('page', 'product', 'pop', 'bar');
export const WIDGET_FITS = list('product', 'service', 'hotel', 'restaurant');
export const WIDGET_PARTS = list('cols', 'free', 'photo', 'text', 'notice', 'steps', 'line', 'gap');
/**
 * The design of a widget, or null. It has no colours of its own: it takes those of the
 * shop it is on. { wid, fits, top: [sections] } or { wid: 'pop', po: [one] } or
 * { wid: 'bar', ba: [one] }; days: the owner chooses from and until when.
 */
export function cleanWidget(given) {
  const d = obj(given); if (!WIDGET_AT.includes(d.wid)) return null; const once = new Set();
  const fits = WIDGET_FITS.filter((k) => arr(d.fits).includes(k)); const out = { wid: d.wid, fits: d.wid === 'product' ? ['product'] : fits.length ? fits : ['product'] }; if (d.days === true) out.days = true;
  if (d.wid === 'pop') out.po = [cleanPop(arr(d.po)[0], once)];
  else if (d.wid === 'bar') out.ba = [cleanBar(arr(d.ba)[0], once)];
  else out.top = arr(d.top).map((o) => cleanSection(o, once)).filter((o) => o && WIDGET_PARTS.includes(o.t)).slice(0, 6);
  return out;
}
export const isWidgetId = (id) => typeof id === 'string' && /^sw-[a-z0-9]{6,20}$/.test(id);
/** A theme or a widget, whichever it is, checked. */
export const cleanAny = (d) => (obj(d).wid ? cleanWidget(d) : cleanDesign(d));

/** Every block and banner in a design that its owner fills in: [{ id, ask, p, x }], in the order of the page. */
export function asked(d) {
  const out = []; const take = (x, p = x.p) => { if (x.ask) out.push({ id: x.id, ask: x.ask, p, x }); };
  for (const b of d?.ba || []) take(b, 'bar');
  for (const o of [...(d?.top || []), ...(d?.after || []), ...(d?.un || [])]) { for (const r of o.rows || []) for (const col of r.c) col.bl.forEach((x) => take(x)); (o.th || []).forEach((x) => take(x)); }
  for (const p of d?.po || []) p.bl.forEach((x) => take(x));
  return out;
}

/** The id of a theme made in Studio. */
export const isStudioId = (id) => typeof id === 'string' && /^st-[a-z0-9]{6,20}$/.test(id);
