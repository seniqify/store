/**
 * PocketLink Studio: what a theme can be made of, in words for the team, and what
 * the editor does to it. Pure: no React, no network. The rules a design must keep
 * are in src/looks/design.mjs; this file never lets one through that breaks them.
 */
import { cleanAny, cleanDesign, MANY, MOST, MOST_UNDER, ON_PAGES, ON_PRODUCT, SECTIONS, WIDGET_FITS, WIDGET_PARTS } from '../looks/design.mjs';
import { contrast, designOf, LOOKS, mix, onColor } from '../looks/looks.mjs';
import { builtName, builtTrouble } from './build.mjs';
import { areaOf, ownName, takeApart, tooFull } from './pieces.mjs';

/* ── letters ────────────────────────────────────────────────────────────── */
// [name, weights it has, Marathi and Hindi too, optical sizes]. All are on Google Fonts.
const F = (rows) => rows.map(([f, ws, mr = false, opsz = '']) => Object.freeze({ f, ws, mr, opsz }));
export const HEAD_FONTS = Object.freeze([
  ['Grand', F([['Rozha One', [400], true], ['Bodoni Moda', [500, 600, 700], false, '6..96'], ['Playfair Display', [500, 600, 700, 800]], ['Abril Fatface', [400]], ['DM Serif Display', [400]], ['Yeseva One', [400]], ['Gloock', [400]], ['Cinzel', [500, 600, 700]], ['Marcellus', [400]], ['Italiana', [400]], ['Cormorant Garamond', [500, 600, 700]]])],
  ['Calm', F([['Newsreader', [400, 500, 600], false, '6..72'], ['Fraunces', [400, 500, 600, 700], false, '9..144'], ['Instrument Serif', [400]], ['Young Serif', [400]], ['Halant', [400, 500, 600, 700], true], ['Vesper Libre', [400, 500, 700], true], ['Eczar', [400, 500, 600, 700, 800], true], ['Tiro Devanagari Marathi', [400], true], ['Laila', [500, 600, 700], true], ['Gotu', [400], true], ['Zilla Slab', [500, 600, 700]]])],
  ['Clear', F([['Sora', [600, 700, 800]], ['Manrope', [500, 600, 700, 800]], ['Poppins', [500, 600, 700, 800], true], ['Anek Devanagari', [500, 600, 700, 800], true], ['Archivo', [500, 600, 700, 800]], ['Space Grotesk', [500, 600, 700]], ['Syne', [600, 700, 800]], ['Bricolage Grotesque', [500, 600, 700, 800], false, '12..96'], ['Rubik', [500, 600, 700, 800]], ['Josefin Sans', [500, 600, 700]], ['Khand', [500, 600, 700], true], ['Oswald', [500, 600, 700]]])],
  ['Loud', F([['Anton', [400]], ['Bebas Neue', [400]], ['Archivo Black', [400]], ['Alfa Slab One', [400]], ['Unbounded', [500, 600, 700, 800]]])],
  ['Friendly', F([['Baloo 2', [500, 600, 700, 800], true], ['Fredoka', [500, 600, 700]], ['Lilita One', [400]], ['Righteous', [400]], ['Yatra One', [400], true], ['Kalam', [400, 700], true], ['Arima', [500, 600, 700]], ['Caveat', [500, 600, 700]], ['Pacifico', [400]]])],
]);
export const TEXT_FONTS = Object.freeze(F([['Mukta', [400, 500, 600, 700], true], ['Hind', [400, 500, 600, 700], true], ['Poppins', [400, 500, 600, 700], true], ['Noto Sans Devanagari', [400, 500, 600, 700], true],
  ...['Figtree', 'Inter', 'DM Sans', 'Outfit', 'Manrope', 'Nunito', 'Nunito Sans', 'Work Sans', 'Karla', 'Plus Jakarta Sans', 'Public Sans', 'Albert Sans', 'Hanken Grotesk', 'Mulish', 'Source Serif 4', 'Lora'].map((f) => [f, [400, 500, 600, 700]]), ['Lato', [400, 700]]]));
const heads = HEAD_FONTS.flatMap(([, list]) => list);
export const headFont = (f) => heads.find((x) => x.f === f) || null;
const spec = ({ f, opsz }, ws) => `${f.replace(/ /g, '+')}${ws.length === 1 && ws[0] === 400 ? '' : `:${opsz ? 'opsz,' : ''}wght@${ws.map((w) => (opsz ? `${opsz},${w}` : w)).join(';')}`}`;
/** What to ask Google Fonts for: the heading letters, then the text letters. */
export function fontQuery(fh, fb) {
  const h = headFont(fh) || TEXT_FONTS.find((x) => x.f === fh); const t = TEXT_FONTS.find((x) => x.f === fb) || TEXT_FONTS[0];
  if (!h) return spec(t, t.ws);
  if (h.f === t.f) return spec(h, [...new Set([...t.ws, ...h.ws])].sort());
  return `${spec(h, h.ws)}&family=${spec(t, t.ws)}`;
}
/** New letters for a design. A weight the letters do not have becomes the nearest one they have. */
export function withFonts(d, { fh = d.fh, fb = d.fb, hw = d.hw, hs = d.hs, hc = d.hc }) {
  const ws = (headFont(fh) || { ws: [400, 500, 600, 700] }).ws;
  return { ...d, fh, fb, hs, hc, hw: ws.reduce((best, w) => (Math.abs(w - hw) < Math.abs(best - hw) ? w : best), ws[0]), font: fontQuery(fh, fb) };
}
export const PAIRS = Object.freeze([
  ['Grand', 'Rozha One', 400, 1.12, 'Mukta'], ['Jewel', 'Bodoni Moda', 600, 1.1, 'Figtree'], ['Magazine', 'Playfair Display', 700, 1.05, 'DM Sans'], ['Carved', 'Cinzel', 600, 0.98, 'Mukta'],
  ['Calm', 'Newsreader', 500, 1.12, 'Figtree'], ['Old book', 'Halant', 600, 1.12, 'Hind'], ['Soft', 'Fraunces', 600, 1.04, 'Nunito Sans'], ['Quiet', 'Instrument Serif', 400, 1.22, 'Inter'],
  ['Clear', 'Sora', 700, 0.95, 'DM Sans'], ['Modern', 'Manrope', 700, 1, 'Manrope'], ['Wide', 'Unbounded', 700, 0.82, 'Figtree'], ['Tall', 'Khand', 700, 1.25, 'Hind'],
  ['Poster', 'Anton', 400, 1.3, 'Inter', 'uppercase'], ['Shout', 'Archivo Black', 400, 0.96, 'Work Sans', 'uppercase'], ['Friendly', 'Baloo 2', 800, 0.98, 'Mukta'], ['Round', 'Fredoka', 600, 1.04, 'Nunito'],
  ['Festival', 'Yatra One', 400, 1.06, 'Mukta'], ['Handwritten', 'Kalam', 700, 1.08, 'Hind'], ['Cloth', 'Laila', 600, 1.02, 'Hind'], ['Marathi book', 'Tiro Devanagari Marathi', 400, 1.14, 'Mukta'],
].map(([name, fh, hw, hs, fb, hc = 'none']) => Object.freeze({ name, fh, hw, hs, fb, hc })));

/* ── colours ────────────────────────────────────────────────────────────── */
const P = (name, br, ac, bg, sf, ink) => Object.freeze({ name, c: Object.freeze({ br: `#${br}`, ac: `#${ac}`, bg: `#${bg}`, sf: `#${sf}`, ink: `#${ink}` }) });
export const PALETTES = Object.freeze([
  P('Magenta and zari', '8a1250', 'c9982e', 'fffdfb', 'f9ecf1', '2c0a1c'), P('Lotus', 'c2185b', '2f8f4e', 'fff9fb', 'fde7ef', '3a0a20'), P('Rose', 'b3375f', 'f2b8a0', 'fffafb', 'fbeaef', '35101d'), P('Brick', '9b2c1f', 'e0a458', 'fffdfa', 'f8ece6', '2c100b'),
  P('Tomato', 'd8361f', '1e7a46', 'fffefb', 'fdeee9', '2d0f09'), P('Turmeric', 'a14a06', 'f4b400', 'ffffff', 'fdf3df', '2a1804'), P('Coffee', '5a3a28', 'c98b4e', 'fffdfb', 'f3ebe4', '24160e'), P('Pistachio', '5c7a29', 'd96c47', 'fdfef8', 'eff4e0', '1f2a0d'),
  P('Banana leaf', '0a7d3b', 'ffd21f', 'ffffff', 'eaf6ee', '10241a'), P('Eucalyptus', '3f5d4c', 'c77f5a', 'fbfcfa', 'e9efe8', '1f2d25'), P('Mint', '0f766e', 'f59e0b', 'ffffff', 'e6f4f2', '0b2b28'), P('Peacock', '0b5e6b', 'e2a93b', 'fbfefe', 'e3f1f2', '06282e'),
  P('Sea and coral', '0a6c8a', 'ff6f52', 'ffffff', 'e8f4f7', '08323f'), P('Sky', '1f5fd0', 'ffb020', 'ffffff', 'eaf1ff', '0c1f44'), P('Indigo', '27306b', 'd1432f', 'fbfbf9', 'e9ebf5', '171b3c'), P('Jamun', '5b2a6e', 'f0b53a', 'fefcff', 'f3ebf7', '240f2d'),
  P('Steel', '334155', 'f97316', 'ffffff', 'eef2f6', '0f172a'), P('Ink', '111111', 'd9d9d6', 'ffffff', 'f3f3f1', '111111'),
  P('Glass case', 'd9c08a', '8fb7a5', '122019', '1c2e25', 'f3efe2'), P('Forest night', '9ad19c', 'f2c14e', '10231b', '1a3328', 'eef7f0'), P('Blue night', '8fbcff', 'f6c177', '0f1830', '1a2646', 'eef3ff'), P('Jamun night', 'd9a7f2', 'f5c04a', '22122e', '321c42', 'f8f0fd'),
  P('Wine', 'e9a5b5', 'd8b36a', '2a0f1a', '3b1a27', 'fdf0f2'), P('Coal and orange', 'ff7a3d', 'f2f2ee', '191817', '272523', 'f7f6f2'),
]);
export const COLOURS = Object.freeze([['br', 'Main colour', 'Buttons, links and coloured parts'], ['ac', 'Second colour', 'Tags and small touches'], ['bg', 'The page', 'Behind everything'], ['sf', 'Soft parts', 'Quiet boxes and sections'], ['ink', 'Words', 'All the text']]);
/** A theme is dark when white can be read on its page better than black. */
/** A widget has no colours of its own: these stand in for the shop's in the settings. */
export const PLAIN = Object.freeze({ br: '#15803d', ac: '#f2b544', sf: '#eaf3ed', ink: '#17201c', bg: '#ffffff' });
export const isDark = (c) => onColor(c.bg) === '#ffffff';
export const withColours = (d, c) => ({ ...d, c, dark: isDark(c) });

/* ── the parts, in words ────────────────────────────────────────────────── */
export const TONE_NAMES = Object.freeze([['', 'The page'], ['soft', 'Soft'], ['brand', 'Main'], ['dark', 'Dark'], ['accent', 'Second']]);
export const EDGE_NAMES = Object.freeze([['', 'Straight'], ['bottom', 'Scallops'], ['wave', 'Waves'], ['zigzag', 'Zigzag'], ['slant', 'Slant']]);
export const DECO_NAMES = Object.freeze([['', 'Plain'], ['buti', 'Buti'], ['dots', 'Dots'], ['checks', 'Checks'], ['waves', 'Leheriya'], ['rays', 'Rays'], ['toran', 'Toran']]);
export const LINE_NAMES = Object.freeze([['wave', 'Wave'], ['zigzag', 'Zigzag'], ['scallop', 'Scallops'], ['diamonds', 'Diamonds'], ['dots', 'Dots'], ['stitch', 'Stitch'], ['petals', 'Flowers'], ['zari', 'Zari border']]);
export const HEADER_NAMES = Object.freeze([['centre', 'Name in the middle'], ['mast', 'Big name above'], ['bold', 'Name at the left'], ['tworow', 'Two rows'], ['search', 'Big search'], ['split', 'Clear, over the photo'], ['own', 'Your own']]);
export const ANN_NAMES = Object.freeze([['', 'Main'], ['ink', 'Dark'], ['soft', 'Soft'], ['accent', 'Second']]);
// [what it is called, which settings do something there]
export const HERO_NAMES = Object.freeze({
  square: ['Words and photo', 'tone edge deco side'], arch: ['Photo in an arch', 'tone edge deco side'], banner: ['Wide photo', 'tone edge deco side'], words: ['Only words', 'tone edge deco'], case: ['Photo fills the screen', ''], side: ['Photo to the edge', 'tone side'],
  big: ['Huge letters', 'tone edge deco'], pages: ['Three tall photos', 'tone'], fan: ['Fan of photos', 'tone edge deco side'], box: ['Gift box', 'tone edge deco side'], label: ['Packet label', 'tone edge deco side'], stitch: ['Stitched cloth', 'tone edge deco side'],
  jewel: ['Velvet box', 'tone edge deco side'], pallu: ['Hanging pallu', 'tone edge deco side'], bottle: ['Perfume bottle', 'tone edge deco side'], glass: ['Frosted glass', 'tone side'], jaali: ['Sun through a screen', 'tone edge side'], stage: ['Paper stage', 'tone'],
  petals: ['Ring of flowers', 'tone edge deco side'], offers: ['Three cards', 'tone edge deco'], none: ['Your first section', ''],
});
export const heroTakes = (t, what) => (HERO_NAMES[t]?.[1] || '').split(' ').includes(what);
export const CARD_NAMES = Object.freeze([['plain', 'Simple'], ['outline', 'Thin button'], ['hair', 'Hairline'], ['tint', 'Soft button'], ['ink', 'Only words'], ['box', 'In a box'], ['hard', 'Hard border'], ['plus', 'Plus on the photo'], ['packet', 'Packet'], ['stitch', 'Stitched'], ['mat', 'In a mount'], ['panel', 'Soft panel'], ['paper', 'On coloured paper']]);
export const HEADING_NAMES = Object.freeze([['', 'Plain'], ['centre', 'In the middle'], ['line', 'Line under it'], ['bar', 'Bar at the left'], ['stitch', 'Stitched'], ['tight', 'Close letters']]);
export const BUTTON_NAMES = Object.freeze([['', 'Full'], ['line', 'Outline'], ['under', 'Underlined'], ['hard', 'Hard shadow']]);
export const CHIP_NAMES = Object.freeze([['', 'Pills'], ['quiet', 'Words'], ['tabs', 'Tabs']]);
export const FOOTER_NAMES = Object.freeze([['simple', 'Simple'], ['columns', 'Columns'], ['bigname', 'Big name'], ['own', 'Your own']]);
/** The sections, in the groups of the Add panel: [type, name, what it shows]. */
export const ADD = Object.freeze([
  ['Categories', [['circles', 'Round photos', 'Your categories in circles'], ['arches', 'Arched photos', 'Your categories in arches'], ['swatches', 'Cloth samples', 'Your categories, cut with zigzag scissors'], ['diamonds', 'Diamonds', 'Your categories in diamonds'], ['tiles', 'Photo tiles', 'Large photos with the name on them'], ['colour', 'Coloured tiles', 'Small tiles in the theme’s colours'], ['pair', 'Two big photos', 'The two biggest categories'], ['rows', 'A row for each', 'Products of the biggest categories']]],
  ['Products', [['loved', 'Most loved', 'What sells most, in a grid'], ['rail', 'Most loved, to swipe', 'What sells most, in one row'], ['top5', 'Five best sellers', 'A list with numbers'], ['star', 'The best seller, big', 'One product with its photo'], ['tray', 'Jeweller’s tray', 'A place for every piece, in velvet'], ['shelf', 'Wooden shelf', 'Products that stand in a row'], ['bento', 'Wall of tiles', 'Best seller, saving and delivery'], ['deals', 'Lower prices', 'Everything below its MRP'], ['saving', 'Biggest saving', 'One product and what is saved'], ['budget', 'By budget', 'Under ₹199, under ₹499...'], ['tabs', 'Products in tabs', 'A tab for each big category'], ['seen', 'Seen before', 'What this customer opened']]],
  ['Offers', [['clock', 'Countdown', 'The time left of a sale'], ['sale', 'All offers now', 'The shop’s running sales'], ['coupon', 'Coupon', 'A code to take with one tap']]],
  ['Photos and video', [['slider', 'Photo slider', 'Large photos, one after the other'], ['photo', 'One photo', 'With your words and a button on it'], ['video', 'Video', 'From YouTube, plays on the page'], ['gallery', 'Gallery', 'Squares, circles or a mosaic'], ['before', 'Before and after', 'Two photos with a slider'], ['wall', 'Photo wall', 'Product photos side by side'], ['strip', 'Photo strip', 'Photos to swipe'], ['pages', 'Uneven photos', 'Like a magazine page'], ['band', 'Photo across the page', 'With your line on it']]],
  ['Words', [['say', 'Large words', 'One line in big letters'], ['text', 'Text', 'A heading, some lines, a button'], ['notice', 'Notice', 'One short line across the page'], ['questions', 'Questions', 'They open with a tap'], ['steps', 'How to order', 'Three steps with icons'], ['ask', 'Ask on WhatsApp', 'A question, one tap'], ['enquiry', 'Write to us', 'A form that opens WhatsApp']]],
  ['Why to trust the shop', [['facts', 'Delivery and payment', 'The shop’s own rules, with icons'], ['reviews', 'Reviews', 'Real ones, with stars'], ['numbers', 'Numbers', 'Sold, products, stars'], ['story', 'Our story', 'Who is behind the shop'], ['visit', 'Visit the shop', 'Address, hours and the way']]],
  ['Build it yourself', [['cols', 'Rows and columns', 'Any blocks, side by side'], ['free', 'Free canvas', 'Anything, anywhere, over each other']]],
  ['Between the parts', [['ticker', 'Moving strip', 'Delivery and payment, moving'], ['line', 'Border', 'A line of shapes between parts'], ['gap', 'Empty space', 'As high as you want']]],
]);
const NAMES = Object.freeze(Object.fromEntries(ADD.flatMap(([, list]) => list.map(([t, name]) => [t, name]))));
export const sectionName = (t) => NAMES[t] || t;
const LISTED = Object.freeze({ product: 'All products', service: 'The services', hotel: 'The rooms' });
/** The name of a part of the page, from its key: 'hero', 'top:1', 'top:1/0.2', 'pop:0', 'products'... */
export function partName(d, key) {
  if (d.wid) { const o = partAt(d, key); return o ? sectionName(o.t) : builtName(d, key); }
  if (key === 'hero') return d.base ? '' : 'Top'; if (key === 'products') return LISTED[kindOf(d)]; if (areaOf(key) && !under(key)) return d.base ? '' : ownName(d, key);
  const o = partAt(d, key); return o ? sectionName(o.t) : builtName(d, key);
}

/* ── changing the page ──────────────────────────────────────────────────── */
/** A section under a product: it is on the page of a product, not on the page of the shop. */
export const under = (key) => String(key).startsWith('un:');
const spot = (key) => { const m = /^(w-)?(top|after|un):(\d+)$/.exec(key); return m ? { list: m[2], i: Number(m[3]) } : null; };
export const partAt = (d, key) => { const s = spot(key); return s ? d[s.list]?.[s.i] || null : null; };
/** A widget has one list of sections, and no products in the middle of it. */
export const isWidget = (d) => Boolean(d.wid);
/** Every section in its order, with "products" where the product list stands. With a key of a section under a product: those of that page. */
export const order = (d, key = '') => (under(key) ? (d.un || []).map((o, i) => ({ key: `un:${i}`, o })) : d.wid ? (d.top || []).map((o, i) => ({ key: `w-top:${i}`, o })) : [...d.top.map((o, i) => ({ key: `top:${i}`, o })), { key: 'products', o: null }, ...d.after.map((o, i) => ({ key: `after:${i}`, o }))]);
function put(d, rows, key) { if (under(key)) { const { un, ...rest } = d; return rows.length ? { ...rest, un: rows.map((r) => r.o) } : rest; } if (d.wid) return { ...d, top: rows.map((r) => r.o) }; const at = rows.findIndex((r) => !r.o); return { ...d, top: rows.slice(0, at).map((r) => r.o), after: rows.slice(at + 1).map((r) => r.o) }; }
const keyOf = (rows, row, d, key) => { if (under(key)) return `un:${rows.indexOf(row)}`; if (d.wid) return `w-top:${rows.indexOf(row)}`; const at = rows.findIndex((r) => !r.o), i = rows.indexOf(row); return i === at ? 'products' : i < at ? `top:${i}` : `after:${i - at - 1}`; };
/** Moves a part to another place in the order. Returns { d, key }: the part's new key. */
export function move(d, key, to) {
  const rows = order(d, key); const from = rows.findIndex((r) => r.key === key); if (from < 0) return { d, key };
  const [row] = rows.splice(from, 1); rows.splice(Math.max(0, Math.min(rows.length, to)), 0, row);
  return { d: put(d, rows, key), key: keyOf(rows, row, d, key) };
}
/** Can this section still be added? Most of them make sense once on a page. `to`: 'un' for the page of a product. */
export const mayHave = (d, t, to = '') => (to ? ON_PRODUCT : d.wid ? WIDGET_PARTS : d.base ? ON_PAGES : Object.keys(SECTIONS)).includes(t);
export const canAdd = (d, t, to = '') => mayHave(d, t, to) && (to ? (d.un || []).length < MOST_UNDER && (MANY.includes(t) || !(d.un || []).some((o) => o.t === t)) : (d.wid ? d.top.length < 6 : d.top.length + d.after.length < MOST) && (MANY.includes(t) || ![...d.top, ...(d.after || [])].some((o) => o.t === t)));
/** Adds a section after the part with this key (after the top when nothing is chosen). While the page of a product is open it comes under the product. */
export function add(given, t, after = '', ready = null) {
  const to = areaOf(after) === 'pp' && !given.wid ? 'un' : ''; if (!canAdd(given, t, to)) return { d: given, key: after };
  const d = to ? takeApart(given, 'pp') : given; const list = to && 'un:'; const rows = order(d, list); const at = rows.findIndex((r) => r.key === String(after).split('/')[0]); const row = { o: ready || { t, ...(t === 'line' ? { k: 'wave' } : t === 'cols' ? { rows: [{ c: [{ w: 1, bl: [] }, { w: 1, bl: [] }] }] } : t === 'free' ? { h: 560, ph: 560, th: [] } : {}) } };
  rows.splice(at < 0 ? (to || areaOf(after) === 'ft' ? rows.length : after === 'hero' || areaOf(after) === 'hd' ? 0 : d.top.length) : at + 1, 0, row);
  // The ready page has questions of its own, which say the same: they make room.
  const twice = t === 'questions' && d.base && !d.off?.includes('faq'); const next = put(d, rows, list);
  return { d: twice ? { ...next, off: [...(d.off || []), 'faq'] } : next, key: keyOf(rows, row, d, list) };
}
export const remove = (d, key) => put(d, order(d, key).filter((r) => !r.o || r.key !== key), key);
/** The same section once more, under it. Only for sections a page may have twice. */
export function copyPart(d, key) { const o = partAt(d, key); return o && MANY.includes(o.t) ? add(d, o.t, key, JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' || k === 'ask' ? undefined : v)))) : { d, key }; }
/** Changes the settings of one section; an empty value takes the setting away. */
export function setPart(d, key, patch) {
  const s = spot(key); if (!s || !d[s.list][s.i]) return d;
  const next = Object.fromEntries(Object.entries({ ...d[s.list][s.i], ...patch }).filter(([, v]) => v !== '' && v !== undefined && v !== false && v !== null));
  return { ...d, [s.list]: d[s.list].map((o, i) => (i === s.i ? next : o)) };
}
export const takes = (t, what) => { const may = SECTIONS[t] || {}; return what === 'tone' ? true : ['edge', 'deco'].includes(what) ? !may.bare : Boolean(may[what]); };
export const countOf = (t) => SECTIONS[t]?.n || null;

/* ── starting, and a surprise ───────────────────────────────────────────── */
export const newId = (rand = (n) => crypto.getRandomValues(new Uint8Array(n)), pre = 'st') => `${pre}-${[...rand(4)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
const WORDS = Object.freeze({ name: '', suits: '', line: '', about: '', gives: Object.freeze([]), match: '' });
/** The draft of a widget: its design is made in starts.mjs. */
export const widgetDoc = (d, name = '') => ({ ...WORDS, gives: [], name, d: cleanAny(d) });
/** An empty page: a name, one line of words and the products. Everything else is added. */
export const emptyDoc = () => ({ ...WORDS, gives: [], d: cleanDesign(withFonts({ base: '', c: PALETTES.find((p) => p.name === 'Ink').c, shop: true, fh: 'Manrope', fb: 'Manrope', hs: 1, hw: 700, hc: 'none', r: 12, rb: 12, header: 'bold', hero: { t: 'words' }, top: [], after: [], card: 'plain', ratio: '4/5', footer: 'simple', font: '' }, {})) });
/** A copy of a ready theme (or of another Studio theme's design), to change. */
export const docFrom = (look) => ({ ...WORDS, gives: [], d: typeof look === 'string' ? designOf(LOOKS[look]) : cleanAny(look) });
/** Service and hotel themes: a ready page whose colours, letters and corners change. */
export const isPage = (d) => Boolean(d.base);
/** What a page for services or rooms has of its own, and can leave out: [[key, name]]. */
export const PAGE_PARTS = Object.freeze({ service: [['work', 'Photos of the work'], ['how', 'How it works'], ['team', 'The team'], ['faq', 'Questions']], hotel: [['acts', 'What to do here'], ['far', 'How far things are'], ['house', 'In the house'], ['spa', 'Spa'], ['food', 'The restaurant'], ['facts', 'Good to know'], ['said', 'What guests say'], ['faq', 'Questions']] });
/** Its own pop-in name for the top: a widget and a ready page have none. */
export const WIDGET_KINDS = Object.freeze([['page', 'In the page', 'A section before or after the products'], ['product', 'With every product', 'Under the button to buy'], ['pop', 'As a popup', 'Opens over the page'], ['bar', 'As a banner', 'A line at the top or the foot']]);
export const FIT_NAMES = Object.freeze(WIDGET_FITS.map((k) => [k, { product: 'Shops with products', service: 'Services', hotel: 'Hotels and resorts', restaurant: 'Restaurants' }[k]]));

const one = (list, rnd) => list[Math.floor(rnd() * list.length)];
/** Another whole look on the same sections. */
export function surprise(d, rnd = Math.random) {
  const pal = one(PALETTES.filter((p) => p.c.br !== d.c.br), rnd); const pair = one(PAIRS.filter((p) => p.fh !== d.fh), rnd); const [r, rb] = one([[0, 0], [4, 2], [10, 99], [16, 12], [22, 99], [28, 16]], rnd);
  const next = withFonts(withColours({ ...d, r, rb }, { ...pal.c }), pair);
  if (isPage(d)) return cleanDesign(next);
  const t = d.hero.t === 'none' ? 'none' : one(Object.keys(HERO_NAMES).filter((k) => k !== d.hero.t && k !== 'none'), rnd); const tone = one(['', 'soft', 'brand', 'brand', 'dark'], rnd); const hero = { t, ...(d.hero.go ? { go: d.hero.go } : {}), ...(d.hero.to ? { to: d.hero.to } : {}) }; const keep = (k) => d[k] === 'own';
  if (heroTakes(t, 'tone')) hero.tone = tone; if (heroTakes(t, 'edge') && tone) hero.edge = one(['', '', 'bottom', 'wave', 'slant'], rnd); if (heroTakes(t, 'deco') && tone) hero.deco = one(['', '', 'buti', 'dots', 'waves', 'rays'], rnd); if (heroTakes(t, 'side') && rnd() > 0.7) hero.side = 'left';
  return cleanDesign({ ...next, hero, header: keep('header') ? 'own' : ['case', 'pages'].includes(t) ? one(['split', 'centre', 'mast'], rnd) : one(['centre', 'mast', 'bold', 'tworow', 'search'], rnd), card: one(CARD_NAMES, rnd)[0], ratio: one(['1/1', '4/5', '4/5', '3/4'], rnd), cut: one(['', '', '', 'arch'], rnd), align: one(['left', 'center'], rnd),
    heads: one(HEADING_NAMES, rnd)[0], btn: one(['', '', '', 'line', 'hard'], rnd), chips: one(CHIP_NAMES, rnd)[0], gap: one(['', '', 'airy', 'close'], rnd), footer: keep('footer') ? 'own' : one(FOOTER_NAMES.slice(0, 3), rnd)[0], foot: one(['', 'soft', 'brand', 'dark'], rnd) });
}

/** The sections that can open the page in place of the ready top. */
export const OPENS = Object.freeze(['free', 'cols', 'photo', 'slider', 'video', 'text']);
/** This section first, and no ready top over it; or the ready top back. { d, key } */
export function opens(d, key, on) { if (!on) return { d: { ...d, hero: { t: 'words' } }, key }; const r = move(d, key, 0); return { d: { ...r.d, hero: { t: 'none' } }, key: r.key }; }
/** Does this section open the page now? */
export const isFirst = (d, key) => d.hero?.t === 'none' && key === 'top:0';

/* ── a part's own box ───────────────────────────────────────────────────── */
export const WIDTH_NAMES = Object.freeze([['narrow', 'Narrow'], ['', 'Normal'], ['wide', 'Wide'], ['full', 'To the edges']]);
export const PLACE_NAMES = Object.freeze([['', 'As it is'], ['left', 'Left'], ['center', 'Middle'], ['right', 'Right']]);
export const UP_NAMES = Object.freeze([['top', 'Top'], ['', 'Middle'], ['bottom', 'Bottom']]);
/** New settings of a box: what is empty goes away, and nothing at all is no box. 0 is a setting too. */
export function boxWith(b, patch) { const next = Object.fromEntries(Object.entries({ ...b, ...patch }).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false)); return Object.keys(next).length ? next : undefined; }
/** put(patch of a box, key) for a part that keeps its box in `b`; write(the new box, key). */
export const boxPut = (b, write) => (patch, key) => write(boxWith(b, patch), key);
/** Where a button can go, in words. */
export { GO_NAMES } from '../looks/design.mjs';
export const SPOT_NAMES = Object.freeze([['tl', 'Above, left'], ['top', 'Above'], ['tr', 'Above, right'], ['left', 'Left'], ['', 'Middle'], ['right', 'Right'], ['bl', 'Below, left'], ['bottom', 'Below'], ['br', 'Below, right'], ['under', 'Under the photo']]);
export const SHAPE_NAMES = Object.freeze([['', 'Normal'], ['strip', 'Low'], ['square', 'Square'], ['tall', 'Tall'], ['screen', 'The whole screen'], ['whole', 'As it is']]);
/** The kinds of a section: what its choice is called, and [[value, name]]. */
export const KINDS = Object.freeze({
  line: ['Shape', LINE_NAMES], slider: ['On a computer', [['', 'One'], ['peek', 'One, the next peeks in'], ['three', 'Three']]], text: ['Letters', [['small', 'Small'], ['', 'Normal'], ['big', 'Big']]], video: ['On a computer', [['', 'To swipe'], ['big', 'One large'], ['grid', 'All at once']]],
  gallery: ['Like', [['', 'Squares'], ['mosaic', 'Mosaic'], ['round', 'Circles'], ['swipe', 'To swipe']]], story: ['Photo', [['', 'Left'], ['right', 'Right'], ['middle', 'Above']]], steps: ['Like', [['', 'Simple'], ['line', 'On a line'], ['boxes', 'In boxes']]], questions: ['On a computer', [['', 'One column'], ['two', 'Two columns']]],
  reviews: ['Like', [['', 'To swipe'], ['grid', 'All at once'], ['big', 'Large words']]], clock: ['Like', [['', 'A box'], ['line', 'One line']]], coupon: ['Like', [['', 'A ticket'], ['line', 'One line']]],
});
/** How many a section shows when nothing is set. */
export const usualCount = (o) => ({ loved: 4, rows: 3, slider: 5, reviews: 6, gap: 40, gallery: o.k === 'mosaic' ? 5 : 8 })[o.t] || 8;
/** The sections an owner fills in after buying the theme, and what they are asked for. */
export const ASKED = Object.freeze({ slider: 'their own photos', gallery: 'their own photos', before: 'two photos of the same work', story: 'their story and a photo', questions: 'their own questions and answers', coupon: 'which of their codes to show', video: 'their own YouTube links' });

/* ── is it good? ────────────────────────────────────────────────────────── */
const toRead = (c) => { const both = (k) => Math.min(contrast(k, c.bg), contrast(k, c.sf)); if (both(c.ink) >= 4.5) return c; const end = isDark(c) ? '#ffffff' : '#101412'; for (let t = 0.1; t <= 1; t += 0.1) { const k = mix(c.ink, end, t); if (both(k) >= 7) return { ...c, ink: k }; } return { ...c, ink: end, sf: mix(c.sf, c.bg, 0.6) }; };
const toSee = (c) => { let k = c.br; for (let t = 0.1; t <= 1 && contrast(k, c.bg) < 3; t += 0.1) k = mix(c.br, c.ink, t); return { ...c, br: k }; };
// A photo behind words needs a veil over it: at least a third.
function weakPhoto(d) {
  const weak = (b) => b?.bg && (b.dk ?? 50) < 35; const strong = (b) => boxWith(b, { dk: 45 });
  if (weak(d.hero.b) && !['case', 'pages'].includes(d.hero.t)) return { name: 'Top', fix: { ...d, hero: { ...d.hero, b: strong(d.hero.b) } } }; if (weak(d.lb)) return { name: 'All products', fix: { ...d, lb: strong(d.lb) } };
  const r = [...order(d), ...order(d, 'un:')].find((x) => weak(x.o?.b)); return r ? { name: sectionName(r.o.t), fix: setPart(d, r.key, { b: strong(r.o.b) }) } : null;
}
/** What to look at before others see it: [{ ok, text, fix? }]; fix = the same design with that put right. */
export function checks(d) {
  const built = builtTrouble(d); if (d.wid) return [built ? { ok: false, text: built } : { ok: true, text: 'Nothing is empty or cut off' }, d.fits.length > 0 ? { ok: true, text: `For ${d.fits.map((k) => FIT_NAMES.find(([x]) => x === k)[1].toLowerCase()).join(', ')}` } : { ok: false, text: 'Say for which shops it is' }];
  const { c } = d; const long = (list) => list.filter((o) => !SECTIONS[o.t]?.bare && o.t !== 'notice' && o.b?.on !== 'dk').length; const n = long(d.top); const all = n + long(d.after); const dim = weakPhoto(d); const full = tooFull(d); const word = Math.min(contrast(c.ink, c.bg), contrast(c.ink, c.sf)); const button = contrast(c.br, c.bg);
  return [
    word >= 4.5 ? { ok: true, text: 'Words are easy to read' } : { ok: false, text: 'Words are hard to read on these colours', fix: withColours(d, toRead(c)) },
    button >= 1.8 ? { ok: true, text: 'Buttons stand out from the page' } : { ok: false, text: 'Buttons are almost the colour of the page', fix: withColours(d, toSee(c)) },
    ...(built ? [{ ok: false, text: built }] : []),
    ...(isPage(d) ? [] : [
      n <= 6 ? { ok: true, text: 'Products come soon on a phone' } : { ok: false, text: `${n} sections stand before the products. Move some under them` },
      all <= 10 ? { ok: true, text: 'The page is not too long' } : { ok: false, text: `${all} sections make a long page. Six to eight is enough` },
      ...(dim ? [{ ok: false, text: `Words on the photo of “${dim.name}” can be hard to read`, fix: dim.fix }] : []),
      ...(full ? [{ ok: false, text: full }] : []),
    ]),
  ];
}
/** What is missing before it can be sold, in words. */
export function missing(doc) {
  const out = [];
  if ((doc.name || '').trim().length < 2 || ['New theme', 'New widget'].includes(doc.name.trim())) out.push('its name'); if ((doc.suits || '').trim().length < 3) out.push('who it is for');
  if ((doc.about || '').trim().length < 20) out.push('what it is, in a sentence or two'); if ((doc.gives || []).filter((g) => g.trim()).length < 2) out.push('at least two things a shop gets');
  const d = doc.d || {}; const some = (o) => (o.t === 'free' ? o.th.length > 0 : o.t === 'cols' ? o.rows.some((r) => r.c.some((c) => c.bl.length || c.src)) : true);
  if (d.wid && !(d.top?.some(some) || d.po?.[0]?.bl.length || d.ba?.[0]?.x || d.ba?.[0]?.ask)) out.push('something in it'); return out;
}
/** '4 minutes ago', 'yesterday', '12 Jan'. */
export function ago(at, now = Date.now()) {
  const t = new Date(at).getTime(); const min = Math.max(0, Math.round((now - t) / 60000)); if (!Number.isFinite(t)) return '';
  if (min < 1) return 'just now'; if (min < 60) return `${min} ${min === 1 ? 'minute' : 'minutes'} ago`; if (min < 24 * 60) { const h = Math.round(min / 60); return `${h} ${h === 1 ? 'hour' : 'hours'} ago`; }
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/* ── the same or not ────────────────────────────────────────────────────── */
/** A design as one string; the database gives its keys back in another order. */
export const designText = (d) => JSON.stringify(cleanAny(d));
/** Do two versions of a theme say and show the same? */
export const sameDoc = (a, b) => Boolean(a && b) && ['name', 'suits', 'line', 'about', 'match'].every((k) => (a[k] || '').trim() === (b[k] || '').trim()) && JSON.stringify((a.gives || []).filter(Boolean)) === JSON.stringify((b.gives || []).filter(Boolean)) && designText(a.d) === designText(b.d);

/* ── our own shops, to look at a theme with ─────────────────────────────── */
export const SHOPS = Object.freeze({
  product: [['jewellery-demo', 'Jewellery shop'], ['textiles-demo', 'Bedsheets and towels'], ['footwear-demo', 'Shoe shop'], ['electronics-demo', 'Electronics shop'], ['kirana-demo', 'Kirana shop'], ['showme', 'Showme']],
  service: [['salon-demo', 'Salon'], ['homeservice-demo', 'Home services'], ['decorator-demo', 'Decorator']], hotel: [['hotel-demo', 'Resort']], restaurant: [['swad-demo', 'Restaurant']],
});
/** product, service or hotel: for which kind of shop this design is. */
export const kindOf = (d) => (d.wid ? (['service', 'hotel'].includes(d.fits[0]) ? d.fits[0] : 'product') : (d.base && LOOKS[d.base]?.fits[0]) || 'product');
/** Our shops a widget can be looked at with: one of every kind it is for. */
export const shopsFor = (d) => (d.wid ? d.fits.flatMap((k) => SHOPS[k]) : SHOPS[kindOf(d)]);
