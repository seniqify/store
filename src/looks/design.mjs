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
const list = (...a) => Object.freeze(a);
export const TONES = list('', 'soft', 'brand', 'dark', 'accent');
export const EDGES = list('', 'bottom', 'wave', 'zigzag', 'slant');
export const DECOS = list('', 'buti', 'waves', 'dots', 'checks', 'rays', 'toran');
export const HEADERS = list('centre', 'mast', 'bold', 'tworow', 'search', 'split', 'own');
export const ANNS = list('', 'ink', 'soft', 'accent');
export const HEROES = list('arch', 'square', 'case', 'big', 'side', 'petals', 'pages', 'fan', 'label', 'stitch', 'box', 'offers', 'banner', 'words');
export const CARDS = list('plain', 'outline', 'hair', 'hard', 'box', 'plus', 'ink', 'tint', 'packet', 'stitch');
export const HEADS = list('', 'line', 'stitch', 'centre', 'bar', 'tight');
export const BUTTONS = list('', 'line', 'hard', 'under');
export const CHIPS = list('', 'quiet', 'tabs');
export const RATIOS = list('1/1', '4/5', '3/4', '4/3');
export const CUTS = list('', 'arch', 'round');
export const GAPS = list('', 'close', 'airy');
export const FOOTERS = list('simple', 'columns', 'bigname', 'own');
export const LINES = list('wave', 'zigzag', 'scallop', 'diamonds', 'dots', 'stitch', 'petals');

/* what every part can have (b): space, size, place, and what lies behind it */
export const WIDTHS = list('', 'narrow', 'wide', 'full');
export const PLACES = list('', 'left', 'center', 'right');
export const UPS = list('', 'top', 'bottom');
export const SCREENS = list('', 'ph', 'dk');
/** Where a button goes. c1 to c6: the shop's first to sixth category. */
export const GOES = list('', 'offers', 'whatsapp', 'call', 'map', 'top', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6');
/** The same in words, for Studio; the owner reads the names of their own categories. */
export const GO_NAMES = Object.freeze([['', 'To all products'], ['offers', 'To the offers'], ['whatsapp', 'To WhatsApp'], ['call', 'Calls the shop'], ['map', 'To the map'], ['top', 'Back to the top'], ...[1, 2, 3, 4, 5, 6].map((n) => [`c${n}`, `To category ${n} of the shop`])]);
export const ICONS = list('truck', 'cash', 'card', 'chat', 'shop', 'tick', 'gift', 'star', 'heart', 'leaf', 'shield', 'clock', 'phone', 'pin', 'tag', 'spark', 'box', 'back', 'hand', 'home', 'flame', 'percent', 'medal', 'smile', 'gem', 'scissors', 'shirt', 'sun', 'flower', 'food', 'sofa', 'music');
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
  star: {}, saving: { title: 1 }, wall: {}, pages: {}, strip: {}, pair: {}, band: { title: 1, src: 1, go: 1 }, say: { title: 1 },
  ticker: { bare: 1 }, facts: {}, budget: { title: 1, pill: 1 }, top5: { title: 1 }, ask: {}, visit: { title: 1 }, line: { bare: 1, k: LINES },

  slider: { title: 1, n: [2, 8], k: list('', 'peek', 'three'), every: [0, 12], sh: PHOTO_SHAPES, own: 'slider' }, photo: { title: 90, x: 240, go: 1, src: 1, k: SPOTS, sh: PHOTO_SHAPES }, text: { title: 90, x: 700, go: 1, k: list('', 'big', 'small') },
  video: { title: 1, k: list('', 'big', 'grid'), v: 6, own: 'videos' }, gallery: { title: 1, n: [4, 12], k: list('', 'mosaic', 'round', 'swipe'), own: 'gallery' }, before: { title: 1, own: 'before-after' }, story: { title: 1, k: list('', 'right', 'middle'), own: 'story' },
  steps: { title: 1, k: list('', 'line', 'boxes'), items: 6 }, questions: { title: 1, k: list('', 'two'), own: 'questions' }, reviews: { title: 1, n: [2, 12], k: list('', 'grid', 'big') }, numbers: { title: 1 },
  tabs: { title: 1, n: [4, 12] }, seen: { title: 1 }, sale: { title: 1 }, clock: { title: 1, k: list('', 'line') }, coupon: { title: 1, k: list('', 'line'), own: 'coupon' },
  enquiry: { title: 1, x: 200 }, notice: { title: 120, go: 1, i: 1 }, gap: { bare: 1, n: [8, 240] },
});
/** Sections that may stand on a page more than once. */
export const MANY = list('line', 'say', 'photo', 'text', 'notice', 'gap');
export const MOST = 24;

/* ── a header, a footer and a cart made of small pieces ─────────────────── */
/**
 * in: where a piece can stand (h header, f footer, c cart). t: its words (the most
 * letters); k: its kinds; z: it has a size; n: how many; go, src, i as above.
 * must: it cannot be taken away, because a shop cannot sell without it.
 */
export const PIECES = Object.freeze({
  name: { in: 'hf', k: list('', 'mark', 'words'), z: 1 }, words: { in: 'hfc', t: 160, z: 1 }, menu: { in: 'hf', k: list('', 'pills', 'photos'), n: [1, 12] }, burger: { in: 'h' },
  search: { in: 'h', k: list('', 'line', 'white') }, find: { in: 'h' }, cart: { in: 'h', k: list('', 'word', 'pill'), must: 'h' },
  wa: { in: 'hfc', k: list('', 'button', 'words') }, call: { in: 'hfc', k: list('', 'button', 'words') }, open: { in: 'hf', k: list('', 'more') }, offer: { in: 'hc' }, fact: { in: 'hfc', k: list('', 'pay', 'all') },
  btn: { in: 'hfc', t: 28, go: 1, k: list('', 'line', 'word') }, photo: { in: 'hfc', src: 1, z: 1, go: 1 }, icon: { in: 'hfc', i: 1, t: 60 }, clock: { in: 'hc' }, line: { in: 'hfc' }, space: { in: 'hfc', z: 1 },
  big: { in: 'f' }, address: { in: 'f' }, hours: { in: 'f' }, money: { in: 'f' }, pays: { in: 'f' }, stars: { in: 'hf' }, photos: { in: 'f', n: [3, 10] }, gst: { in: 'f' }, tagline: { in: 'hf', z: 1 },
  head: { in: 'c', t: 30, must: 'c' }, free: { in: 'c' }, lines: { in: 'c', k: list('', 'big', 'names'), must: 'c' }, more: { in: 'c', t: 40, n: [2, 8] }, eta: { in: 'c' }, sum: { in: 'c', k: list('', 'short'), must: 'c' }, saved: { in: 'c' }, pay: { in: 'c', t: 24, k: list('', 'total'), must: 'c' }, keep: { in: 'c', t: 28 }, upi: { in: 'c' },
});
export const SIZES = list('', 's', 'l', 'xl');
export const INKS = list('', 'main', 'soft');
/** Each part that is made of pieces: its rows, the places in a row, and the most pieces. */
export const OWN = Object.freeze({ hd: { in: 'h', rows: 4, zones: [3, 3], most: 26 }, ft: { in: 'f', rows: 5, zones: [1, 5], most: 40 }, ct: { in: 'c', rows: 1, zones: [3, 3], most: 24 } });
export const STAYS = list('', 'last', 'no');
export const CART_AT = list('', 'left', 'bottom', 'middle', 'full');

const HEX = /^#[0-9a-f]{6}$/i;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);
const pick = (v, all, other = all[0]) => (all.includes(v) ? v : other);
const num = (v, least, most, other) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(most, Math.max(least, n)) : other; };
const whole = (v, least, most) => { const n = num(v, least, most); return n === undefined ? undefined : Math.round(n); };
export const words = (v, n) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
/** More than one line is allowed here. */
const lines = (v, n) => (typeof v === 'string' ? v.replace(/[<>\r]/g, '').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, n) : '');
const put = (o, k, v) => { if (v !== '' && v !== undefined && v !== null && v !== false) o[k] = v; };
/** 'cover', 'p1' to 'p12' (the shop's own photos), or 'f:' and the name of a file of the team. */
export const isPhoto = (v) => typeof v === 'string' && /^(cover|p([1-9]|1[0-2])|f:[a-z0-9-]{5,60}\.(jpg|png|webp))$/.test(v);
const photo = (v) => (isPhoto(v) ? v : '');
const video = (v) => typeof v === 'string' && /^[\w-]{11}$/.test(v);

/** What a part has for itself: { pt, pb, h, w, ta, va, fs, col, bg, dk, light, on }, or null when nothing is set. `little`: a thin part, that is only shown or not. */
export function cleanBox(given, little = false) {
  const o = obj(given); const out = {};
  if (!little) {
    put(out, 'pt', whole(o.pt, 0, 240)); put(out, 'pb', whole(o.pb, 0, 240)); put(out, 'h', whole(o.h, 0, 1000) || ''); put(out, 'w', pick(o.w, WIDTHS)); put(out, 'ta', pick(o.ta, PLACES)); put(out, 'va', pick(o.va, UPS));
    const fs = num(o.fs, 0.6, 1.8); if (fs !== undefined && fs !== 1) out.fs = Math.round(fs * 100) / 100;
    if (HEX.test(o.col)) out.col = o.col.toLowerCase();
    put(out, 'bg', photo(o.bg)); if (out.bg) { const dk = whole(o.dk, 0, 90); if (dk !== undefined && dk !== 50) out.dk = dk; if (o.light === true) out.light = true; }
  }
  put(out, 'on', pick(o.on, SCREENS));
  return Object.keys(out).length ? out : null;
}
const item = (given) => { const o = obj(given); const out = {}; put(out, 'i', ICONS.includes(o.i) ? o.i : ''); put(out, 't', words(o.t, 40)); put(out, 's', words(o.s, 120)); return out.t ? out : null; };

/** One section: { t, title?, n?, tone?, edge?, deco?, k?, pill?, x?, go?, to?, src?, sh?, every?, i?, v?, items?, b? }, or null. */
export function cleanSection(given) {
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
  const b = cleanBox(o.b, Boolean(may.bare)); if (b) out.b = b;
  return out;
}
const sections = (given, seen) => arr(given).map(cleanSection).filter((o) => o && (MANY.includes(o.t) || (!seen.has(o.t) && seen.add(o.t)))).slice(0, MOST);

/** One piece of a header (h), a footer (f) or a cart (c): { p, t?, k?, z?, n?, to?, src?, i?, c?, on? }, or null. */
export function cleanPiece(given, place) {
  const o = typeof given === 'string' ? { p: given } : obj(given);
  if (typeof o.p !== 'string' || !Object.hasOwn(PIECES, o.p) || !PIECES[o.p].in.includes(place)) return null;
  const may = PIECES[o.p]; const out = { p: o.p };
  if (may.t) put(out, 't', words(o.t, may.t)); if (may.k) put(out, 'k', pick(o.k, may.k)); if (may.z) put(out, 'z', pick(o.z, SIZES));
  if (may.n && typeof o.n === 'number') out.n = Math.round(num(o.n, may.n[0], may.n[1]));
  if (may.go) put(out, 'to', pick(o.to, GOES)); if (may.src) put(out, 'src', photo(o.src)); if (may.i) put(out, 'i', ICONS.includes(o.i) ? o.i : '');
  put(out, 'c', pick(o.c, INKS)); put(out, 'on', pick(o.on, SCREENS));
  return out;
}
/**
 * A header (hd), footer (ft) or cart (ct) made of pieces, or null. `rows`: each has its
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
    if (which !== 'ct') { put(out, 'h', whole(r.h, 0, 160) || ''); const g = whole(r.g, 0, 60); if (g !== undefined) out.g = g; if (r.ln === true) out.ln = true; if (r.full === true) out.full = true; put(out, 'on', pick(r.on, SCREENS)); put(out, 'al', pick(r.al, PLACES)); }
    return out;
  });
  if (!rows.length) return null;
  const out = { rows };
  if (which === 'hd') {
    put(out, 'st', pick(o.st, STAYS)); if (o.over === true) out.over = true;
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
  return out;
}

/**
 * A design with every value checked, or null when there is none. `base`: a theme for
 * services or rooms this one is made from; such a page keeps its own sections, and
 * colours, letters and corners are what changes.
 */
export function cleanDesign(given) {
  const d = obj(given); const c = obj(d.c);
  if (!HEX.test(c.br) || !HEX.test(c.ac) || !HEX.test(c.bg) || !HEX.test(c.sf) || !HEX.test(c.ink)) return null;
  const name = (v) => (/^[A-Za-z0-9 ]{2,40}$/.test(v || '') ? v : 'Mukta'); const h = obj(d.hero); const seen = new Set();
  const hero = { t: pick(h.t, HEROES, 'square') };
  put(hero, 'tone', pick(h.tone, TONES)); put(hero, 'edge', pick(h.edge, EDGES)); put(hero, 'deco', pick(h.deco, DECOS)); if (h.side === 'left') hero.side = 'left'; put(hero, 'go', words(h.go, 28)); put(hero, 'to', pick(h.to, GOES)); put(hero, 'b', cleanBox(h.b));
  const own = Object.fromEntries([['hd', d.header], ['ft', d.footer], ['ct', 'own']].map(([k, on]) => [k, on === 'own' && !d.base ? cleanOwn(d[k], k) : null]).filter(([, v]) => v));
  return {
    base: /^[a-z]{2,20}$/.test(d.base || '') ? d.base : '',
    c: Object.fromEntries(['br', 'ac', 'bg', 'sf', 'ink'].map((k) => [k, c[k].toLowerCase()])), dark: d.dark === true, shop: d.shop === true,
    fh: name(d.fh), fb: name(d.fb), font: /^[A-Za-z0-9+:;,.@&=]{2,255}$/.test(d.font || '') ? d.font : 'Mukta:wght@400;500;600;700',
    hs: num(d.hs, 0.7, 1.5, 1), hw: pick(d.hw, [400, 500, 600, 700, 800], 600), hc: pick(d.hc, ['none', 'uppercase']),
    r: Math.round(num(d.r, 0, 40, 12)), rb: Math.round(num(d.rb, 0, 99, 12)),
    header: own.hd || d.header !== 'own' ? pick(d.header, HEADERS) : 'centre', ann: pick(d.ann, ANNS), hero,
    top: sections(d.top, seen), list: words(d.list, 40), after: sections(d.after, seen),
    card: pick(d.card, CARDS), ratio: pick(d.ratio, RATIOS, '4/5'), cut: pick(d.cut, CUTS), align: pick(d.align, ['left', 'center']), names: pick(d.names, ['', 'text']), cols: pick(d.cols, [4, 3, 5]), gap: pick(d.gap, GAPS), unit: d.unit === true,
    heads: pick(d.heads, HEADS), btn: pick(d.btn, BUTTONS), chips: pick(d.chips, CHIPS),
    footer: own.ft || d.footer !== 'own' ? pick(d.footer, FOOTERS) : 'simple', foot: pick(d.foot, TONES), ...(cleanBox(d.lb) && !d.base ? { lb: cleanBox(d.lb) } : {}), ...own,
  };
}

/** The id of a theme made in Studio. */
export const isStudioId = (id) => typeof id === 'string' && /^st-[a-z0-9]{6,20}$/.test(id);
