/**
 * The small blocks that stand in columns, on a free canvas, in a popup and in a
 * widget of PocketLink Studio, and what each may say. Data, like the rest of a
 * design (design.mjs): every value goes through cleanBlock before it is drawn.
 *
 * Pure: no React, no network.
 */
import { arr, cleanDays, HEX, isDay, lines, list, num, obj, photo, pick, put, video, whole, words } from './clean.mjs';
import { GOES, ICONS } from './words.mjs';

/** A colour of the theme, or one of its own (#rrggbb). `on`: what can be read on the main colour. */
export const PAINTS = list('', 'main', 'second', 'soft', 'words', 'page', 'on', 'white', 'black');
export const paint = (v) => (PAINTS.includes(v) ? v : typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : '');
export const SHAPES = list('box', 'circle', 'ring', 'line', 'arch', 'blob', 'star', 'burst', 'tri', 'wave', 'dots');
export const FRAMES = list('', 'circle', 'arch', 'blob', 'slant', 'none');
export const SHADOWS = list('', 'soft', 'deep', 'hard');
export const MOVES = list('', 'fade', 'up', 'left', 'right', 'zoom', 'float', 'turn');
export const WEIGHTS = list(300, 400, 500, 600, 700, 800, 900);
export const SIDES = list('', 'left', 'center', 'right');
export const PHOTO_RATIOS = list('', '1/1', '4/5', '3/4', '4/3', '16/9', '21/9');
/** Which product a block shows: the third with a photo, the best seller, the biggest saving. */
export const isWhich = (v) => typeof v === 'string' && /^(best|save|p([1-9]|1[0-2]))$/.test(v);

/**
 * in: where a block can stand (c columns, f free canvas, p popup, w a widget on the
 * product page). t, x: its words (the most letters; x may have lines); w: words with
 * their own letters; k: its kinds; go: where a tap goes; src: a photo; i: an icon.
 */
export const BLOCKS = Object.freeze({
  head: { in: 'cfp', t: 140, w: 1 }, text: { in: 'cfp', x: 700, w: 1 }, list: { in: 'cfp', x: 500, w: 1, i: 1 }, icon: { in: 'cfp', i: 1, w: 1, t: 60 },
  btn: { in: 'cfp', t: 28, go: 1, k: list('', 'line', 'word', 'green', 'wide') }, photo: { in: 'cfp', src: 1, go: 1, k: FRAMES }, shape: { in: 'f', k: SHAPES },
  product: { in: 'cfp', q: 1, k: list('', 'row', 'tag') }, video: { in: 'cf', v: 1 }, clock: { in: 'cfp', k: list('', 'line'), un: 1 }, code: { in: 'cp' },
  stars: { in: 'cfp', w: 1 }, open: { in: 'cfp', w: 1 }, hours: { in: 'c', w: 1 }, address: { in: 'cp', w: 1 }, line: { in: 'cp' }, space: { in: 'cp', n: [4, 200] },
});
/** A big letter is smaller on a phone when nobody said how big. */
export const onPhone = (fs) => (fs <= 20 ? fs : Math.round(20 + (fs - 20) * 0.5));
/** The most blocks in one canvas, in one row of columns together, and in one popup. */
export const MOST_THINGS = 40;
export const COLS = Object.freeze({ rows: 4, cols: 6, blocks: 12 });
/** How wide a canvas is in its own units: 1 unit is 1 pixel when it is exactly that wide. */
export const WIDE = Object.freeze({ d: 1200, m: 390 });

const tone = (o, out, k, from) => put(out, k, paint(o[from || k]));
/** What a block says about how it looks; the same for every block. */
function looks(o, out, may) {
  if (may.w) {
    put(out, 'fs', whole(o.fs, 9, 300)); put(out, 'pf', whole(o.pf, 9, 200)); put(out, 'ff', pick(o.ff, ['', 'h', 't'])); put(out, 'fw', WEIGHTS.includes(o.fw) ? o.fw : ''); if (o.it === true) out.it = true; if (o.up === true) out.up = true;
    const lh = num(o.lh, 0.8, 2.4); if (lh !== undefined) out.lh = Math.round(lh * 100) / 100; const ls = num(o.ls, -0.1, 0.6); if (ls !== undefined && ls !== 0) out.ls = Math.round(ls * 1000) / 1000;
  }
  put(out, 'al', pick(o.al, SIDES)); tone(o, out, 'c'); tone(o, out, 'f'); put(out, 'pd', whole(o.pd, 0, 120)); put(out, 'rd', whole(o.rd, 0, 600)); put(out, 'bd', whole(o.bd, 0, 20) || ''); if (out.bd) tone(o, out, 'bc');
  put(out, 'sd', pick(o.sd, SHADOWS)); const op = whole(o.op, 5, 100); if (op !== undefined && op !== 100) out.op = op; put(out, 'an', pick(o.an, MOVES)); put(out, 'on', pick(o.on, ['', 'ph', 'dk']));
}
/** Where a thing stands on a canvas: [from the left, from the top, wide, high]; high 0 = as high as what is in it. */
const place = (v, wide) => { const a = arr(v); if (a.length !== 4 || a.some((n) => typeof n !== 'number' || !Number.isFinite(n))) return null; return [whole(a[0], -wide, wide * 2), whole(a[1], -2000, 6000), whole(a[2], 8, wide * 3), whole(a[3], 0, 4000)]; };

/** One block, or null. `where`: c, f or p. `once`: the ids an owner's words are kept under, each only once. */
export function cleanBlock(given, where, once = new Set()) {
  const o = obj(given); if (typeof o.p !== 'string' || !Object.hasOwn(BLOCKS, o.p) || !BLOCKS[o.p].in.includes(where)) return null;
  const may = BLOCKS[o.p]; const out = { p: o.p };
  if (may.t) put(out, 't', words(o.t, may.t)); if (may.x) put(out, 'x', lines(o.x, may.x)); if (may.k) put(out, 'k', pick(o.k, may.k)); if (may.i) put(out, 'i', ICONS.includes(o.i) ? o.i : '');
  if (may.go) put(out, 'to', pick(o.to, GOES)); if (may.src) { put(out, 'src', photo(o.src)); put(out, 'ra', pick(o.ra, PHOTO_RATIOS)); if (o.fit === true) out.fit = true; if (o.go === true) out.go = true; }
  if (may.q) put(out, 'q', isWhich(o.q) ? o.q : ''); if (may.v) put(out, 'v', video(o.v) ? o.v : ''); if (may.un) put(out, 'un', isDay(o.un) ? o.un : ''); if (may.n) put(out, 'n', whole(o.n, may.n[0], may.n[1]));
  looks(o, out, may); if (where !== 'f') put(out, 'wd', whole(o.wd, 10, 100));
  if (where === 'f') { out.d = place(o.d, WIDE.d) || [60, 60, 400, 0]; const m = place(o.m, WIDE.m); out.m = m || [20, 20, 350, out.d[3]]; const r = whole(o.r, -180, 180); if (r) out.r = r; if (o.lock === true) out.lock = true; }
  // In a widget: what its owner fills in, and the name it is kept under.
  const ask = words(o.ask, 60); const id = typeof o.id === 'string' && /^a\d{1,2}$/.test(o.id) ? o.id : ''; if (ask && id && ASKS[o.p] && !once.has(id)) { once.add(id); out.ask = ask; out.id = id; }
  return out;
}
/** What an owner can fill in of a block, and how it is asked. */
export const ASKS = Object.freeze({ head: 'words', text: 'lines', list: 'lines', icon: 'words', btn: 'words', photo: 'photo', product: 'product', video: 'video', clock: 'day' });
export const blocks = (given, where, most, once) => arr(given).map((x) => cleanBlock(x, where, once)).filter(Boolean).slice(0, most);

/* ── rows with columns ──────────────────────────────────────────────────── */
export const ON_PHONE = list('', 'back', 'two', 'keep', 'swipe');
const TOPS = list('', 'middle', 'bottom', 'even');
function column(given, room, once) {
  const o = obj(given); const out = { w: whole(o.w, 1, 12) ?? 1, bl: blocks(o.bl, 'c', room.left, once) }; room.left -= out.bl.length;
  tone(o, out, 'f'); put(out, 'pd', whole(o.pd, 0, 120)); put(out, 'rd', whole(o.rd, 0, 200)); put(out, 'bd', whole(o.bd, 0, 20) || ''); if (out.bd) tone(o, out, 'bc'); put(out, 'sd', pick(o.sd, SHADOWS));
  put(out, 'va', pick(o.va, TOPS)); put(out, 'al', pick(o.al, SIDES)); put(out, 'g', whole(o.g, 0, 80)); put(out, 'src', photo(o.src)); if (out.src) { const dk = whole(o.dk, 0, 90); if (dk !== undefined && dk !== 40) out.dk = dk; } put(out, 'on', pick(o.on, ['', 'ph', 'dk'])); put(out, 'mh', whole(o.mh, 0, 900) || '');
  return out;
}
/** The rows of a section with columns: [{ c: [columns], g, ph, mh }]. At least one row with one column. */
export function cleanRows(given, once = new Set()) {
  const room = { left: MOST_THINGS * 2 };
  const rows = arr(given).slice(0, COLS.rows).map((r0) => {
    const r = obj(r0); const c = arr(r.c).slice(0, COLS.cols).map((x) => { const mine = { left: Math.min(COLS.blocks, room.left) }; const col = column(x, mine, once); room.left -= col.bl.length; return col; });
    const out = { c: c.length ? c : [{ w: 1, bl: [] }] }; put(out, 'g', whole(r.g, 0, 120)); put(out, 'ph', pick(r.ph, ON_PHONE)); if (r.rev === true) out.rev = true; return out;
  });
  return rows.length ? rows : [{ c: [{ w: 1, bl: [] }, { w: 1, bl: [] }] }];
}
/** The things on a free canvas, and how high it is on a computer and on a phone. */
export function cleanCanvas(given, once = new Set()) {
  const o = obj(given); return { h: whole(o.h, 60, 3000) ?? 560, ph: whole(o.ph, 60, 3000) ?? 560, th: blocks(o.th, 'f', MOST_THINGS, once), ...(o.over === true ? { over: true } : {}) };
}

/* ── popups, and banners that come and go ───────────────────────────────── */
/** When a popup comes: after some seconds, when somebody wants to leave, after half the page, or by a button of its own. */
export const WHEN = list('', 'leave', 'half', 'tap');
export const POP_AT = list('', 'bottom', 'corner', 'left', 'full');
export const POP_PHOTO = list('', 'top', 'left', 'right', 'behind');
export const MOST_POPS = 4;
export const TONED = list('', 'soft', 'brand', 'dark', 'accent');
export function cleanPop(given, once = new Set()) {
  const o = obj(given); const out = { bl: blocks(o.bl, 'p', COLS.blocks, once) };
  put(out, 'name', words(o.name, 40)); put(out, 'when', pick(o.when, WHEN)); const s = whole(o.s, 0, 120); if (s !== undefined && s !== 6) out.s = s; const again = whole(o.again, 0, 90); if (again !== undefined && again !== 7) out.again = again;
  if (out.when === 'tap') { put(out, 'bt', words(o.bt, 24)); put(out, 'i', ICONS.includes(o.i) ? o.i : ''); if (o.side === 'left') out.side = 'left'; }
  put(out, 'at', pick(o.at, POP_AT)); put(out, 'w', whole(o.w, 260, 960)); put(out, 'rd', whole(o.rd, 0, 60)); put(out, 'pd', whole(o.pd, 0, 100)); put(out, 'al', pick(o.al, SIDES)); put(out, 'g', whole(o.g, 0, 60));
  put(out, 'tone', pick(o.tone, TONED)); if (typeof o.col === 'string' && HEX.test(o.col)) out.col = o.col.toLowerCase();
  put(out, 'src', photo(o.src)); if (out.src) { out.sp = pick(o.sp, POP_PHOTO, 'top') || 'top'; const dk = whole(o.dk, 0, 90); if (dk !== undefined && dk !== 45) out.dk = dk; }
  put(out, 'on', pick(o.on, ['', 'ph', 'dk'])); return Object.assign(out, cleanDays(o));
}
/** Where a banner stands: over the header, under it, or at the foot of the screen. */
export const BAR_AT = list('', 'under', 'foot');
export const MOST_BARS = 6;
export function cleanBar(given, once = new Set()) {
  const o = obj(given); const out = {}; put(out, 'x', lines(o.x, 360)); put(out, 'i', ICONS.includes(o.i) ? o.i : ''); put(out, 'go', words(o.go, 24)); if (out.go) put(out, 'goTo', pick(o.goTo, GOES)); if (o.clock === true) out.clock = true;
  put(out, 'k', pick(o.k, ['', 'move'])); put(out, 'at', pick(o.at, BAR_AT)); put(out, 'tone', pick(o.tone, TONED)); if (typeof o.col === 'string' && HEX.test(o.col)) out.col = o.col.toLowerCase(); put(out, 'z', pick(o.z, ['', 'l', 's'])); if (o.stay === true) out.stay = true;
  put(out, 'src', photo(o.src)); put(out, 'on', pick(o.on, ['', 'ph', 'dk']));
  const ask = words(o.ask, 60); const id = typeof o.id === 'string' && /^a\d{1,2}$/.test(o.id) ? o.id : ''; if (ask && id && !once.has(id)) { once.add(id); out.ask = ask; out.id = id; }
  return Object.assign(out, cleanDays(o));
}
