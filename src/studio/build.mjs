/**
 * What the team builds by hand in Studio: rows with columns, a free canvas, popups
 * and banners, and the small blocks in them. Pure, like studioLogic.mjs; the rules
 * are in src/looks/blocks.mjs.
 *
 * A key says which thing is meant. 'top:2' is a section; in one with columns 'top:2/0'
 * is a row, 'top:2/0.1' its second column and 'top:2/0.1.3' the fourth block in that;
 * on a canvas 'top:2/4' is the fifth thing. 'pop:0' is a popup, 'pop:0/3' a block in
 * it, 'bar:0' a banner, 'un:0' a section under a product. In a widget they start with 'w-'.
 */
import { ASKS, BLOCKS, cleanBar, cleanPop, COLS, MOST_BARS, MOST_POPS, MOST_THINGS, onPhone, WIDE } from '../looks/blocks.mjs';
import { asked } from '../looks/design.mjs';

const LIST = { top: 'top', after: 'after', un: 'un', 'w-top': 'top', pop: 'po', 'w-pop': 'po', bar: 'ba', 'w-bar': 'ba' };
/** { list, in, i, path, head } of a key, or null. */
export function at(key) {
  const m = /^(top|after|un|w-top|pop|w-pop|bar|w-bar):(\d+)(?:\/([\d.]+))?$/.exec(key || ''); if (!m) return null;
  return { list: m[1], in: LIST[m[1]], i: Number(m[2]), path: m[3] === undefined ? [] : m[3].split('.').map(Number), head: `${m[1]}:${m[2]}` };
}
const pre = (d) => (d.wid ? 'w-' : '');
/** 'section', 'row', 'col', 'block', 'pop' or 'bar'; '' when there is nothing with that key. */
export function whatIs(d, key) {
  const a = at(key); const o = a && d[a.in]?.[a.i]; if (!o) return ''; const n = a.path.length;
  if (a.in === 'ba') return n ? '' : 'bar'; if (a.in === 'po') return !n ? 'pop' : n === 1 && o.bl[a.path[0]] ? 'block' : '';
  if (!n) return 'section'; if (o.t === 'free') return n === 1 && o.th[a.path[0]] ? 'block' : ''; if (o.t !== 'cols') return '';
  const r = o.rows[a.path[0]]; if (!r) return ''; if (n === 1) return 'row'; const c = r.c[a.path[1]]; if (!c) return ''; return n === 2 ? 'col' : n === 3 && c.bl[a.path[2]] ? 'block' : '';
}
/** The section or the popup that is being built, for anything chosen in it; '' for an ordinary section. */
export function builtOf(d, key) { const k = whatIs(d, key); const a = at(key); return !k || k === 'bar' ? '' : k === 'pop' || a.in === 'po' || ['cols', 'free'].includes(d[a.in][a.i].t) ? a.head : ''; }
export const isFree = (d, key) => { const a = at(key); return Boolean(a) && a.in !== 'po' && d[a.in]?.[a.i]?.t === 'free'; };
/** Where a new block goes: the column, the canvas or the popup that is chosen, or that what is chosen stands in. */
export function homeOf(d, key) {
  const k = whatIs(d, key); const a = at(key); if (!k || k === 'bar') return ''; if (a.in === 'po' || isFree(d, key)) return a.head;
  return k === 'section' ? (d[a.in][a.i].t === 'cols' ? `${key}/0.0` : '') : k === 'row' ? `${key}.0` : `${a.head}/${a.path[0]}.${a.path[1]}`;
}
const real = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false));
const edit = (d, a, f) => ({ ...d, [a.in]: d[a.in].map((o, i) => (i === a.i ? f(o) : o)) });
const editRow = (d, a, f) => edit(d, a, (o) => ({ ...o, rows: o.rows.map((r, i) => (i === a.path[0] ? f(r) : r)) }));
const editCol = (d, a, f) => editRow(d, a, (r) => ({ ...r, c: r.c.map((c, j) => (j === a.path[1] ? f(c) : c)) }));
const withBlocks = (d, home, f) => { const a = at(home); return a.in === 'po' ? edit(d, a, (o) => ({ ...o, bl: f(o.bl) })) : isFree(d, home) ? edit(d, a, (o) => ({ ...o, th: f(o.th) })) : editCol(d, a, (c) => ({ ...c, bl: f(c.bl) })); };
const inside = (home, i) => (home.includes('/') ? `${home}.${i}` : `${home}/${i}`);
export const thingAt = (d, key) => { const a = at(key); return (a && d[a.in]?.[a.i]) || null; };
export const blocksIn = (d, home) => { const a = at(home); const o = thingAt(d, home); return !o ? [] : a.in === 'po' ? o.bl : o.t === 'free' ? o.th : o.rows?.[a.path[0]]?.c[a.path[1]]?.bl || []; };
export const blockAt = (d, key) => (whatIs(d, key) === 'block' ? blocksIn(d, homeOf(d, key))[at(key).path.at(-1)] : null);
export const rowAt = (d, key) => thingAt(d, key)?.rows?.[at(key).path[0]] || null;
export const colAt = (d, key) => rowAt(d, key)?.c[at(key).path[1]] || null;
/** Which place a block stands in: f a canvas, p a popup, c a column. */
export const placeIn = (d, home) => (at(home)?.in === 'po' ? 'p' : isFree(d, home) ? 'f' : 'c');

/* ── blocks, in words ───────────────────────────────────────────────────── */
export const BLOCK_NAMES = Object.freeze({
  head: ['Heading', 'Large words'], text: ['Text', 'A few lines'], list: ['List', 'An icon before each line'], icon: ['Icon', 'With words, if you like'], btn: ['Button', 'Goes where you say'], photo: ['Photo', 'The shop’s, or ours'], shape: ['Shape', 'Circle, star, wave...'],
  product: ['Product', 'Opens with a tap'], video: ['Video', 'From YouTube'], clock: ['Time left', 'Of a sale, or to a day'], code: ['Coupon', 'The shop’s own code'], stars: ['Stars', 'From real reviews'], open: ['Open or closed', 'Right now'], hours: ['Opening times', 'All seven days'], address: ['Address', 'With the way to it'], line: ['Line', 'Between two blocks'], space: ['Empty space', 'Between two blocks'],
});
export const BLOCK_GROUPS = Object.freeze([['Words', ['head', 'text', 'list', 'btn', 'icon']], ['To look at', ['photo', 'shape', 'video']], ['To sell', ['product', 'clock', 'code', 'stars']], ['The shop', ['open', 'hours', 'address']], ['Between', ['line', 'space']]]);
/** What a new block says until somebody changes it. */
const FIRST = { head: { t: 'Your heading' }, text: { x: 'Write a few lines here.' }, list: { x: 'The first thing\nThe second thing\nThe third thing' }, icon: { i: 'star', t: 'Made by hand' }, btn: {}, photo: { src: 'p1' }, shape: { k: 'circle', f: 'second' }, product: { q: 'best' } };
/** How large it is on a new canvas: wide and high on a computer, then on a phone. */
const SIZE = { head: [560, 0, 330, 0], text: [420, 0, 330, 0], list: [380, 0, 330, 0], icon: [200, 0, 170, 0], btn: [220, 54, 200, 48], photo: [340, 420, 220, 280], shape: [220, 220, 140, 140], product: [270, 380, 180, 260], video: [600, 0, 350, 0], clock: [380, 0, 330, 0], stars: [300, 0, 260, 0], open: [280, 0, 260, 0] };
export const canAddBlock = (d, home, p) => { const w = placeIn(d, home); return Boolean(home) && BLOCKS[p].in.includes(w) && blocksIn(d, home).length < (w === 'f' ? MOST_THINGS : COLS.blocks); };
/** Roughly how high it is on a canvas, when nobody said. */
export function highOf(x, phone = false) {
  const [, , w, h] = phone ? x.m : x.d; if (h) return h; if (x.p === 'shape') return x.k === 'line' ? 3 : w; if (x.p === 'video') return Math.round((w * 9) / 16); if (x.p === 'photo') return Math.round(w * (x.ra ? x.ra.split('/').reduce((a, b) => b / a) : ['circle', 'blob'].includes(x.k) ? 1 : 1.25));
  const fs = (phone ? x.pf || (x.fs && onPhone(x.fs)) : x.fs) || (x.p === 'head' ? (phone ? 23 : 44) : x.p === 'icon' ? 38 : 16); const pad = 2 * (x.pd || 0); const words = x.t || x.x || ''; const per = Math.max(3, (w - pad) / (fs * 0.54));
  const n = words ? words.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / per)), 0) : 1;
  return Math.round(pad + n * fs * (x.lh || (x.p === 'head' ? 1.12 : 1.55)) + ({ btn: 24, clock: 42, product: x.k === 'tag' ? fs : x.k === 'row' ? 84 : w * 1.1 }[x.p] || 0));
}

/* ── changing blocks ────────────────────────────────────────────────────── */
export const setBlock = (d, key, patch) => { const h = homeOf(d, key); const i = at(key).path.at(-1); return blockAt(d, key) ? withBlocks(d, h, (l) => l.map((x, n) => (n === i ? real({ ...x, ...patch }) : x))) : d; };
const newId = (d) => { const taken = new Set(asked(d).map((a) => a.id)); let n = 1; while (taken.has(`a${n}`)) n += 1; return `a${n}`; };
/** In a widget: the owner fills this in themselves, and how they are asked for it. '' = no more. */
export const askFor = (d, key, ask) => { const x = whatIs(d, key) === 'bar' ? thingAt(d, key) : blockAt(d, key); const patch = ask ? { ask, id: x.id || newId(d) } : { ask: '', id: '' }; return whatIs(d, key) === 'bar' ? setThing(d, key, patch) : setBlock(d, key, patch); };
export const canAsk = (p) => Boolean(ASKS[p]);
/** A new block after the chosen one; on a canvas in the middle, in front of everything. Returns { d, key }. */
export function addBlock(d, key, p, more = {}) {
  const home = homeOf(d, key); if (!canAddBlock(d, home, p)) return { d, key }; const list = blocksIn(d, home); const x = { p, ...FIRST[p], ...more };
  if (placeIn(d, home) === 'f') {
    const o = thingAt(d, home); const [w, h, mw, mh] = SIZE[p]; let left = Math.round((WIDE.d - w) / 2), top = Math.max(0, Math.round((o.h - (h || 120)) / 2));
    while (list.some((b) => b.d[0] === left && b.d[1] === top)) { left += 24; top += 24; }
    const low = list.reduce((n, b) => Math.max(n, b.m[1] + highOf(b, true)), 0); const fit = low + 16 + (mh || 60) < o.ph; x.d = [left, top, w, h]; x.m = [Math.round((WIDE.m - mw) / 2), fit ? low + 16 : Math.max(0, Math.round((o.ph - (mh || 120)) / 2)), mw, mh];
    return { d: withBlocks(d, home, (l) => [...l, x]), key: inside(home, list.length) };
  }
  const i = whatIs(d, key) === 'block' ? at(key).path.at(-1) + 1 : list.length; return { d: withBlocks(d, home, (l) => [...l.slice(0, i), x, ...l.slice(i)]), key: inside(home, i) };
}
export function removeBlock(d, key) { const h = homeOf(d, key); const i = at(key).path.at(-1); return blockAt(d, key) ? withBlocks(d, h, (l) => l.filter((_, n) => n !== i)) : d; }
export function copyBlock(d, key) {
  const x = blockAt(d, key); const home = homeOf(d, key); if (!x || !canAddBlock(d, home, x.p)) return { d, key }; const i = at(key).path.at(-1); const { id, ...rest } = structuredClone(x); const y = id ? { ...rest, id: newId(d) } : rest;
  if (y.d) { y.d = [y.d[0] + 24, y.d[1] + 24, y.d[2], y.d[3]]; y.m = [y.m[0] + 12, y.m[1] + 12, y.m[2], y.m[3]]; delete y.lock; }
  const to = y.d ? blocksIn(d, home).length : i + 1; return { d: withBlocks(d, home, (l) => [...l.slice(0, to), y, ...l.slice(to)]), key: inside(home, to) };
}
/** Moves a block to another column (or another place in its own), before the one that is `to`-th there now. */
export function moveBlock(d, key, home, to = Infinity) {
  const from = homeOf(d, key); const x = blockAt(d, key); if (!x || !BLOCKS[x.p].in.includes(placeIn(d, home)) || (from !== home && !canAddBlock(d, home, x.p))) return { d, key };
  const i = at(key).path.at(-1); const out = withBlocks(d, from, (l) => l.filter((_, n) => n !== i)); let n = 0;
  return { d: withBlocks(out, home, (l) => { n = Math.max(0, Math.min(l.length, from === home && to > i ? to - 1 : to)); return [...l.slice(0, n), x, ...l.slice(n)]; }), key: inside(home, n) };
}
/** One step earlier (-1) or later (1), on to the next column and the next row; on a canvas one step behind or in front. Null when there is no further. */
export function stepBlock(d, key, by) {
  const home = homeOf(d, key); const i = at(key).path.at(-1); const n = blocksIn(d, home).length; if (by < 0 ? i > 0 : i < n - 1) return moveBlock(d, key, home, by < 0 ? i - 1 : i + 2); if (placeIn(d, home) !== 'c') return null;
  const a = at(home); const all = thingAt(d, home).rows.flatMap((r, y) => r.c.map((_, z) => `${a.head}/${y}.${z}`)); const next = all[all.indexOf(home) + by]; if (!next) return null; const r = moveBlock(d, key, next, by < 0 ? Infinity : 0); return r.d === d ? null : r;
}
export const toFront = (d, key) => moveBlock(d, key, homeOf(d, key)); export const toBack = (d, key) => moveBlock(d, key, homeOf(d, key), 0);

/* ── a section with columns ─────────────────────────────────────────────── */
/** How wide the columns of a row are, next to each other. */
export const LAYOUTS = Object.freeze([[1], [1, 1], [1, 2], [2, 1], [1, 1, 1], [1, 2, 1], [1, 1, 1, 1], [3, 1], [1, 1, 1, 1, 1, 1]].map((l) => Object.freeze(l)));
export const setRow = (d, key, patch) => editRow(d, at(key), (r) => real({ ...r, ...patch }));
export const setCol = (d, key, patch) => editCol(d, at(key), (c) => real({ ...c, ...patch }));
export const canAddRow = (d, head) => thingAt(d, head)?.rows.length < COLS.rows;
export function addRow(d, head, ws = [1, 1], after = Infinity) { if (!canAddRow(d, head)) return { d, key: head }; const n = Math.min(thingAt(d, head).rows.length, after + 1); const row = { c: ws.map((w) => ({ w, bl: [] })) }; return { d: edit(d, at(head), (o) => ({ ...o, rows: [...o.rows.slice(0, n), row, ...o.rows.slice(n)] })), key: `${head}/${n}` }; }
export const removeRow = (d, key) => { const a = at(key); return thingAt(d, key).rows.length < 2 ? d : edit(d, a, (o) => ({ ...o, rows: o.rows.filter((_, i) => i !== a.path[0]) })); };
const swap = (list, i, to) => { const l = [...list]; const [x] = l.splice(i, 1); l.splice(to, 0, x); return l; };
export function moveRow(d, key, by) { const a = at(key); const to = a.path[0] + by; if (to < 0 || to >= thingAt(d, key).rows.length) return { d, key }; return { d: edit(d, a, (o) => ({ ...o, rows: swap(o.rows, a.path[0], to) })), key: `${a.head}/${to}` }; }
export function copyRow(d, key) { const a = at(key); if (!canAddRow(d, a.head)) return { d, key }; const row = structuredClone(rowAt(d, key)); for (const c of row.c) c.bl = c.bl.map(({ id, ask, ...x }) => x); return { d: edit(d, a, (o) => ({ ...o, rows: [...o.rows.slice(0, a.path[0] + 1), row, ...o.rows.slice(a.path[0] + 1)] })), key: `${a.head}/${a.path[0] + 1}` }; }
/** Other columns for a row. What stood in one that goes away goes to the last one that stays. */
export const setLayout = (d, key, ws) => editRow(d, at(key), (r) => { const c = ws.map((w, i) => ({ bl: [], ...r.c[i], w })); const last = c.at(-1); last.bl = [...last.bl, ...r.c.slice(ws.length).flatMap((x) => x.bl)].slice(0, COLS.blocks); return { ...r, c }; });
export function moveCol(d, key, by) { const a = at(key); const to = a.path[1] + by; if (to < 0 || to >= rowAt(d, key).c.length) return { d, key }; return { d: editRow(d, a, (r) => ({ ...r, c: swap(r.c, a.path[1], to) })), key: `${a.head}/${a.path[0]}.${to}` }; }
export const removeCol = (d, key) => { const a = at(key); return rowAt(d, key).c.length < 2 ? d : editRow(d, a, (r) => ({ ...r, c: r.c.filter((_, j) => j !== a.path[1]) })); };

/* ── a free canvas ──────────────────────────────────────────────────────── */
/** A thing in a new place: which = d (computer) or m (phone), box = [left, top, wide, high]. */
export const setPlace = (d, key, which, box, r) => setBlock(d, key, { [which]: box.map(Math.round), ...(r === undefined ? {} : { r: Math.round(r) || '' }) });
/** Puts it at the left, in the middle... of its canvas. */
export function align(d, key, which, how) {
  const o = thingAt(d, key); const x = blockAt(d, key); const [l, t, w, h] = x[which]; const high = highOf(x, which === 'm'); const W = WIDE[which], H = which === 'm' ? o.ph : o.h;
  return setPlace(d, key, which, { left: [0, t, w, h], middle: [(W - w) / 2, t, w, h], right: [W - w, t, w, h], top: [l, 0, w, h], centre: [l, (H - high) / 2, w, h], bottom: [l, H - high, w, h], fill: [0, 0, W, H] }[how]);
}
/**
 * The phone canvas made from the one for a computer: what lies on each other stays
 * together and becomes smaller, the rest goes under each other, from above to below.
 * What covers the whole canvas stays behind everything.
 */
export function arrange(d, head) {
  const o = thingAt(d, head); const box = o.th.map((x) => [x.d[0], x.d[1], x.d[2], highOf(x)]); const all = o.th.map((_, i) => i); const back = all.filter((i) => box[i][2] >= WIDE.d * 0.94 && box[i][3] >= o.h * 0.8); const rest = all.filter((i) => !back.includes(i) && o.th[i].on !== 'dk');
  const meet = (a, b) => a[0] < b[0] + b[2] - 12 && b[0] < a[0] + a[2] - 12 && a[1] < b[1] + b[3] - 12 && b[1] < a[1] + a[3] - 12; const groups = [];
  for (const i of rest) { const hit = groups.filter((g) => g.some((j) => meet(box[i], box[j]))); const one = [i, ...hit.flat()]; for (const g of hit) groups.splice(groups.indexOf(g), 1); groups.push(one); }
  const edge = (g, k) => Math.min(...g.map((i) => box[i][k])); const end = (g, k) => Math.max(...g.map((i) => box[i][k] + box[i][k + 2]));
  // Two things in one line are read from the left; the rest from above.
  groups.sort((a, b) => (Math.abs(edge(a, 1) - edge(b, 1)) < 90 ? edge(a, 0) - edge(b, 0) : edge(a, 1) - edge(b, 1)));
  const room = WIDE.m - 40; const m = {}; const pf = {}; let y = 28; const is = (i) => o.th[i].p; const words = (i) => ['head', 'text', 'list'].includes(is(i)); const say = (i) => words(i) || ['btn', 'clock', 'icon', 'stars', 'open'].includes(is(i));
  const holds = (j, i) => ['shape', 'photo'].includes(is(j)) && box[j][0] <= box[i][0] + 4 && box[j][1] <= box[i][1] + 4 && box[j][0] + box[j][2] >= box[i][0] + box[i][2] - 4 && box[j][1] + box[j][3] >= box[i][1] + box[i][3] - 4;
  const tap = (x, wide) => [Math.min(wide, Math.max(160, x.d[2])), Math.max(46, Math.min(60, x.d[3] || 50))]; const small = (i) => { if (o.th[i].fs || is(i) === 'head') pf[i] = Math.min(onPhone(o.th[i].fs || 44), 56); };
  const alone = (i) => {
    const x = o.th[i]; if (is(i) === 'btn') { const [w, h] = tap(x, room); m[i] = [x.al === 'center' ? (WIDE.m - w) / 2 : 20, y, w, h]; y += h + 18; return; }
    const wide = words(i) ? room : Math.min(room, x.d[2], x.p === 'photo' || x.p === 'product' ? 300 : room); const k = wide / x.d[2]; const mid = x.al === 'center' || (!words(i) && box[i][0] + box[i][2] / 2 > WIDE.d * 0.35 && box[i][0] + box[i][2] / 2 < WIDE.d * 0.65);
    m[i] = [mid && !words(i) ? (WIDE.m - wide) / 2 : 20, y, wide, x.d[3] ? (words(i) ? x.d[3] : x.d[3] * k) : 0]; y += highOf({ ...x, m: m[i] }, true) + 18;
  };
  // Photos and shapes keep their places to each other, smaller, in the middle.
  const together = (g) => {
    if (!g.length) return; const x0 = edge(g, 0), y0 = edge(g, 1), w = end(g, 0) - x0, k = Math.min(1, room / w, 400 / (end(g, 1) - y0)); const left = (WIDE.m - w * k) / 2; let low = y;
    for (const i of g) { const x = o.th[i]; const [l, top, c, h] = box[i]; if (x.fs) pf[i] = Math.max(13, Math.round(x.fs * Math.max(k, 0.42))); m[i] = [left + (l - x0) * k, y + (top - y0) * k, c * k, x.d[3] ? h * k : 0]; low = Math.max(low, m[i][1] + highOf({ ...x, pf: pf[i], m: m[i] }, true)); }
    y = low + 20;
  };
  // Words go under each other, as wide as the screen; the box or the photo they stood on goes behind them.
  const under = (g, on) => {
    const from = y; const pad = on.length ? 22 : 0; y += pad;
    for (const i of g) { const x = o.th[i]; small(i); const wide = room - 2 * pad; const [w, h] = is(i) === 'btn' ? tap(x, wide) : [wide, x.d[3] && !words(i) ? x.d[3] : 0]; m[i] = [is(i) === 'btn' && x.al === 'center' ? (WIDE.m - w) / 2 : 20 + pad, y, w, h]; y += highOf({ ...x, pf: pf[i], m: m[i] }, true) + 14; }
    y += pad - 14; for (const j of on) m[j] = [20, from, room, y - from]; y += 20;
  };
  for (const g of groups) {
    if (g.length === 1) { alone(g[0]); continue; }
    const talk = g.filter(say).sort((a, b) => box[a][1] - box[b][1] || box[a][0] - box[b][0]); const on = g.filter((j) => !say(j) && talk.some((i) => holds(j, i))); const pics = g.filter((i) => !talk.includes(i) && !on.includes(i));
    const first = pics.length > 0 && talk.length > 0 && edge(talk, 1) < edge(pics, 1) - 60; if (first) under(talk, on); together(pics); if (talk.length && !first) under(talk, on);
  }
  const ph = Math.max(120, Math.min(3000, Math.round(y + 10)));
  return edit(d, at(head), (s) => ({ ...s, ph, th: s.th.map((x, i) => real({ ...x, m: (back.includes(i) ? [0, 0, WIDE.m, ph] : m[i] || x.m).map(Math.round), ...(pf[i] ? { pf: pf[i] } : {}) })) }));
}

/* ── popups and banners ─────────────────────────────────────────────────── */
/** Settings of a whole section, popup or banner. */
export const setThing = (d, key, patch) => edit(d, at(key), (o) => real({ ...o, ...patch }));
export const canAddPop = (d) => (d.po || []).length < MOST_POPS; export const canAddBar = (d) => (d.ba || []).length < MOST_BARS;
const grow = (d, k, x, word) => ({ d: { ...d, [k]: [...(d[k] || []), x] }, key: `${pre(d)}${word}:${(d[k] || []).length}` });
export const addPop = (d, o) => (canAddPop(d) ? grow(d, 'po', cleanPop(o), 'pop') : { d, key: '' });
export const addBar = (d, o) => (canAddBar(d) ? grow(d, 'ba', cleanBar(o), 'bar') : { d, key: '' });
/** Takes a popup or a banner away. Without any left, the design does not mention them. */
export function removeThing(d, key) { const a = at(key); const list = d[a.in].filter((_, i) => i !== a.i); const next = { ...d, [a.in]: list }; if (!list.length) delete next[a.in]; return next; }
export function copyThing(d, key) { const a = at(key); if (!(a.in === 'po' ? canAddPop(d) : canAddBar(d))) return { d, key }; const x = structuredClone(d[a.in][a.i]); if (x.name) x.name = `${x.name} 2`.slice(0, 40); return grow(d, a.in, x, a.in === 'po' ? 'pop' : 'bar'); }
export const popName = (o, i) => o.name || o.bl.find((x) => x.p === 'head')?.t || `Popup ${i + 1}`;
export const barName = (o, i) => (o.x || '').split('\n')[0] || `Banner ${i + 1}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (v, year) => `${Number(v.slice(8))} ${MONTHS[Number(v.slice(5, 7)) - 1]}${year ? ` ${v.slice(0, 4)}` : ''}`;
/** '8 to 16 Jan 2027', 'every year, 8 to 16 Jan', 'from 1 Mar 2027', or '' for always. */
export function daysText({ from, to, yr } = {}) {
  if (!from && !to) return ''; if (!to) return `from ${day(from, true)}`; if (!from) return `until ${day(to, true)}`;
  const same = from.slice(0, 7) === to.slice(0, 7); const a = same ? `${Number(from.slice(8))}` : day(from, !yr && from.slice(0, 4) !== to.slice(0, 4)); return `${yr ? 'every year, ' : ''}${from === to ? day(to, !yr) : `${a} to ${day(to, !yr)}`}`;
}

/* ── the name of anything that was built, and the step up from it ───────── */
export function builtName(d, key) {
  const k = whatIs(d, key); const a = at(key);
  return k === 'block' ? BLOCK_NAMES[blockAt(d, key).p][0] : k === 'col' ? `Column ${a.path[1] + 1}` : k === 'row' ? `Row ${a.path[0] + 1}` : k === 'pop' ? 'Popup' : k === 'bar' ? 'Banner' : '';
}
/** What is around it: a block stands in a column, that in a row, that in a section. */
export function upFrom(d, key) { const k = whatIs(d, key); const a = at(key); if (k === 'block') return homeOf(d, key); if (k === 'col') return `${a.head}/${a.path[0]}`; if (k === 'row') return a.head; return ''; }
/** What is wrong with what was built, in words for the list of checks: the first thing, or ''. */
const WORDS = ['head', 'text', 'list', 'btn', 'clock'];
/** Two things with words that lie over each other on a canvas, or null. Huge letters may: that is on purpose. */
function onEachOther(list, phone) {
  const box = list.filter((x) => WORDS.includes(x.p) && x.on !== (phone ? 'dk' : 'ph') && !x.r && (phone ? x.pf || onPhone(x.fs || 16) : x.fs || 16) < (phone ? 60 : 120)).map((x) => {
    const [l, t, w] = phone ? x.m : x.d; const fs = (phone ? x.pf || (x.fs && onPhone(x.fs)) : x.fs) || (x.p === 'head' ? (phone ? 23 : 44) : 16); const long = WORDS.indexOf(x.p) < 3 ? Math.max(...(x.t || x.x || '').split('\n').map((a) => a.length)) * fs * 0.54 + 2 * (x.pd || 0) : w; const wide = Math.min(w, long);
    return { x, l: l + (x.al === 'center' ? (w - wide) / 2 : x.al === 'right' ? w - wide : 0), t, w: wide, h: highOf(x, phone), line: fs * (x.lh || (x.p === 'head' ? 1.12 : 1.55)) };
  });
  for (const [i, a] of box.entries()) for (const b of box.slice(i + 1)) if (Math.min(a.l + a.w, b.l + b.w) - Math.max(a.l, b.l) > 12 && Math.min(a.t + a.h, b.t + b.h) - Math.max(a.t, b.t) > Math.max(8, (a.t <= b.t ? a : b).line / 2)) return [a.x, b.x];
  return null;
}
const short = (x) => { const w = (x.t || x.x || BLOCK_NAMES[x.p][0]).split('\n')[0]; return `“${w.length > 26 ? `${w.slice(0, 25).trim()}…` : w}”`; };
export function builtTrouble(d) {
  for (const o of [...(d.top || []), ...(d.after || []), ...(d.un || [])]) {
    if (o.t === 'free') {
      if (!o.th.length) return 'A free canvas is empty. Put something on it, or take it away'; const seen = o.th.filter((x) => x.on !== 'dk');
      const out = seen.find((x) => !['shape', 'photo'].includes(x.p) && (x.m[0] < -4 || x.m[0] + x.m[2] > WIDE.m + 4 || x.m[1] + highOf(x, true) > o.ph + 30)); if (out) return `“${BLOCK_NAMES[out.p][0]}” is cut off on a phone. Look at the canvas there, or let Studio arrange it`;
      if (seen.some((x) => (x.pf || (x.fs && onPhone(x.fs)) || 16) < 12 && ['head', 'text', 'list', 'btn'].includes(x.p))) return 'Some words on a canvas are too small to read on a phone';
    }
    if (o.t === 'free') for (const phone of [true, false]) { const two = onEachOther(o.th, phone); if (two) return `${short(two[0])} and ${short(two[1])} lie over each other on a ${phone ? 'phone' : 'computer'}`; }
    if (o.t === 'cols' && o.rows.every((r) => r.c.every((c) => !c.bl.length && !c.src))) return 'A section with columns is empty. Put something in it, or take it away';
  }
  if ((d.po || []).some((p) => !p.bl.length)) return 'A popup is empty. It does not show until something is in it'; if ((d.ba || []).some((b) => !b.x && !b.ask)) return 'A banner has no words yet';
  const soon = (d.po || []).filter((p) => p.when !== 'tap' && !p.from && !p.to); return soon.length > 1 ? `${soon.length} popups open by themselves, every day. One is enough for a customer` : '';
}
