/**
 * What a theme made in PocketLink Studio may say (studio.pocketlink.store).
 *
 * A Studio theme is data, not code: colours, letters, corners, and which header,
 * top, sections, product cards and footer to use. A shop that wears one carries
 * the design in config.theme.look.d (written only by the database), and every
 * value passes through cleanDesign before it is drawn: a word that is not in the
 * lists below, a colour that is not a colour, a size out of range is left out.
 *
 * Pure: no React, no network.
 */
const list = (...a) => Object.freeze(a);
export const TONES = list('', 'soft', 'brand', 'dark', 'accent');
export const EDGES = list('', 'bottom', 'wave', 'zigzag', 'slant');
export const DECOS = list('', 'buti', 'waves', 'dots', 'checks', 'rays', 'toran');
export const HEADERS = list('centre', 'mast', 'bold', 'tworow', 'search', 'split');
export const ANNS = list('', 'ink', 'soft', 'accent');
export const HEROES = list('arch', 'square', 'case', 'big', 'side', 'petals', 'pages', 'fan', 'label', 'stitch', 'box', 'offers', 'banner', 'words');
export const CARDS = list('plain', 'outline', 'hair', 'hard', 'box', 'plus', 'ink', 'tint', 'packet', 'stitch');
export const HEADS = list('', 'line', 'stitch', 'centre', 'bar', 'tight');
export const BUTTONS = list('', 'line', 'hard', 'under');
export const CHIPS = list('', 'quiet', 'tabs');
export const RATIOS = list('1/1', '4/5', '3/4', '4/3');
export const CUTS = list('', 'arch', 'round');
export const GAPS = list('', 'close', 'airy');
export const FOOTERS = list('simple', 'columns', 'bigname');
export const LINES = list('wave', 'zigzag', 'scallop', 'diamonds', 'dots', 'stitch', 'petals');

/** The sections a page can have, and which settings each one takes: n = [least, most]. */
export const SECTIONS = Object.freeze({
  circles: { title: 1 }, arches: { title: 1 }, swatches: { title: 1 }, diamonds: { title: 1 }, tiles: { title: 1, n: [2, 12] }, colour: { title: 1, n: [2, 12] },
  loved: { title: 1, n: [2, 8] }, rail: { title: 1, n: [4, 12] }, deals: { title: 1, n: [2, 12] }, rows: { n: [1, 5] },
  star: {}, saving: { title: 1 }, wall: {}, pages: {}, strip: {}, pair: {}, band: { title: 1 }, say: { title: 1 },
  ticker: { bare: 1 }, facts: {}, budget: { title: 1, pill: 1 }, top5: { title: 1 }, ask: {}, visit: { title: 1 }, line: { bare: 1, k: LINES },
});
/** Sections that may stand on a page more than once. */
export const MANY = list('line', 'say');
export const MOST = 14;

const HEX = /^#[0-9a-f]{6}$/i;
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const pick = (v, all, other = all[0]) => (all.includes(v) ? v : other);
const num = (v, least, most, other) => { const n = typeof v === 'number' ? v : NaN; return Number.isFinite(n) ? Math.min(most, Math.max(least, n)) : other; };
export const words = (v, n) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n) : '');
const put = (o, k, v) => { if (v !== '' && v !== undefined && v !== null && v !== false) o[k] = v; };

/** One section: { t, title?, n?, tone?, edge?, deco?, k?, pill? }, or null. */
export function cleanSection(given) {
  const o = typeof given === 'string' ? { t: given } : obj(given);
  if (typeof o.t !== 'string' || !Object.hasOwn(SECTIONS, o.t)) return null;
  const may = SECTIONS[o.t]; const out = { t: o.t };
  if (may.title) put(out, 'title', words(o.title, 60));
  if (may.n && typeof o.n === 'number') put(out, 'n', Math.round(num(o.n, may.n[0], may.n[1])));
  put(out, 'tone', pick(o.tone, TONES));
  if (!may.bare) { put(out, 'edge', pick(o.edge, EDGES)); put(out, 'deco', pick(o.deco, DECOS)); }
  if (may.k) out.k = pick(o.k, may.k);
  if (may.pill && o.pill === true) out.pill = true;
  return out;
}
const sections = (given, seen) => (Array.isArray(given) ? given : []).map(cleanSection).filter((o) => o && (MANY.includes(o.t) || (!seen.has(o.t) && seen.add(o.t)))).slice(0, MOST);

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
  put(hero, 'tone', pick(h.tone, TONES)); put(hero, 'edge', pick(h.edge, EDGES)); put(hero, 'deco', pick(h.deco, DECOS)); if (h.side === 'left') hero.side = 'left'; put(hero, 'go', words(h.go, 28));
  return {
    base: /^[a-z]{2,20}$/.test(d.base || '') ? d.base : '',
    c: Object.fromEntries(['br', 'ac', 'bg', 'sf', 'ink'].map((k) => [k, c[k].toLowerCase()])), dark: d.dark === true, shop: d.shop === true,
    fh: name(d.fh), fb: name(d.fb), font: /^[A-Za-z0-9+:;,.@&=]{2,255}$/.test(d.font || '') ? d.font : 'Mukta:wght@400;500;600;700',
    hs: num(d.hs, 0.7, 1.5, 1), hw: pick(d.hw, [400, 500, 600, 700, 800], 600), hc: pick(d.hc, ['none', 'uppercase']),
    r: Math.round(num(d.r, 0, 40, 12)), rb: Math.round(num(d.rb, 0, 99, 12)),
    header: pick(d.header, HEADERS), ann: pick(d.ann, ANNS), hero,
    top: sections(d.top, seen), list: words(d.list, 40), after: sections(d.after, seen),
    card: pick(d.card, CARDS), ratio: pick(d.ratio, RATIOS, '4/5'), cut: pick(d.cut, CUTS), align: pick(d.align, ['left', 'center']), names: pick(d.names, ['', 'text']), cols: pick(d.cols, [4, 3, 5]), gap: pick(d.gap, GAPS), unit: d.unit === true,
    heads: pick(d.heads, HEADS), btn: pick(d.btn, BUTTONS), chips: pick(d.chips, CHIPS),
    footer: pick(d.footer, FOOTERS), foot: pick(d.foot, TONES),
  };
}

/** The id of a theme made in Studio. */
export const isStudioId = (id) => typeof id === 'string' && /^st-[a-z0-9]{6,20}$/.test(id);
