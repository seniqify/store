// PocketLink Studio, parts 3 and 4: rows and columns, the free canvas, the product
// page, popups, banners with days, and widgets with what their owner fills in. All pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as B from '../src/studio/build.mjs';
import * as D from '../src/looks/design.mjs';
import * as K from '../src/looks/blocks.mjs';
import * as L from '../src/studio/studioLogic.mjs';
import * as P from '../src/studio/pieces.mjs';
import * as T from '../src/studio/starts.mjs';
import * as W from '../src/looks/widget.mjs';
import { dayOn, cleanDays } from '../src/looks/clean.mjs';
import { given, keepMade, madeApp, madeFits, stateMade } from '../src/apps/made.mjs';
import { keepOwn } from '../src/looks/ownParts.mjs';
import { designOf, LOOKS, lookOf, underHeader } from '../src/looks/looks.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ALL = ['product', 'service', 'hotel', 'restaurant']; const empty = () => L.emptyDoc().d;
const same = (d, what) => assert.deepEqual(d.wid ? D.cleanWidget(d) : D.cleanDesign(d), d, what);
const cols = (id = 'half') => L.add(empty(), 'cols', '', T.sectionFrom('cols', id)); const free = (id = 'poster') => L.add(empty(), 'free', '', T.sectionFrom('free', id));
const kindsIn = (d, home) => B.blocksIn(d, home).map((x) => x.p);

test('every start is a design the page takes as it is, and nothing in it is in the way of selling it', () => {
  for (const [t, all] of [['cols', T.COL_STARTS], ['free', T.FREE_STARTS]]) for (const [id, name] of all) { const { d } = L.add(empty(), t, '', T.sectionFrom(t, id)); same(d, name); if (!/^(empty|canvas|none|one)/.test(id)) assert.doesNotMatch(B.builtTrouble(d), /cut off|too small/, name); }
  for (const [id, name] of T.POP_STARTS) same(B.addPop(empty(), T.popFrom(id)).d, name); for (const [id, name, o] of T.BAR_STARTS) { same(B.addBar(empty(), o).d, name); assert.ok(id); }
  for (const [wid, all] of Object.entries(T.WIDGET_STARTS)) for (const [id, name] of all) { const d = T.widgetFrom(wid, id, wid === 'product' ? ['product'] : ALL); same(d, `${wid} ${name}`); assert.equal(d.wid, wid); }
});

test('every block has a name, a place in the picker, a drawing and a size on a canvas', () => {
  const page = read('src/looks/Blocks.jsx'), side = read('src/studio/BlockSide.jsx'); assert.deepEqual(Object.keys(B.BLOCK_NAMES).sort(), Object.keys(K.BLOCKS).sort()); assert.deepEqual(B.BLOCK_GROUPS.flatMap(([, l]) => l).sort(), Object.keys(K.BLOCKS).sort());
  for (const [p, x] of Object.entries(K.BLOCKS)) { assert.match(page, new RegExp(`\\b${p}: \\(`), `${p} is drawn`); assert.ok(x.in.length); if (x.in.includes('f')) { const r = B.addBlock(free('empty').d, free('empty').key, p); assert.ok(B.blockAt(r.d, r.key)?.d, p); same(r.d, p); } }
  for (const p of Object.keys(K.ASKS)) assert.ok(K.BLOCKS[p], p); assert.match(side, /The owner fills this in/);
});

test('what a stranger writes into a design never reaches the page', () => {
  const bad = { p: 'head', t: 'Hi <img src=x>', fs: 9999, c: 'red;background:url(x)', f: 'javascript:1', rd: -4, op: 400, an: 'explode', id: '../a', ask: 'Name', wd: 500, style: 'x' };
  const x = K.cleanBlock(bad, 'c'); assert.doesNotMatch(JSON.stringify(x), /[<>]|url|javascript|explode|style/); assert.ok(!x.fs || x.fs <= 300); assert.equal(x.id, undefined);
  for (const junk of [null, 7, 'x', [], {}, { p: 'script' }, { p: 'constructor' }, { p: ['head'] }]) assert.equal(K.cleanBlock(junk, 'c'), null);
  for (const junk of [null, 7, [], { wid: 'x', fits: ALL }]) assert.equal(D.cleanWidget(junk), null, JSON.stringify(junk)); assert.deepEqual(D.cleanWidget({ wid: 'page', fits: ['bank'], top: [{ t: 'script' }] }), { wid: 'page', fits: ['product'], top: [] });
  const photo = K.cleanBlock({ p: 'photo', src: 'https://evil.example/x.jpg' }, 'c'); assert.equal(photo.src, undefined); assert.equal(K.cleanBlock({ p: 'btn', to: 'https://evil.example' }, 'c').to, undefined);
  const many = D.cleanDesign({ ...empty(), top: [{ t: 'free', h: 500, ph: 500, th: Array.from({ length: 200 }, () => ({ p: 'head', t: 'x', d: [0, 0, 99999, NaN], m: ['a', 1, 2, 3] })) }], po: Array.from({ length: 30 }, () => T.popFrom('code')), ba: Array.from({ length: 30 }, () => ({ x: 'Hi' })) });
  assert.equal(many.top[0].th.length, K.MOST_THINGS); assert.equal(many.po.length, K.MOST_POPS); assert.equal(many.ba.length, K.MOST_BARS); assert.ok(many.top[0].th.every((o) => o.d.length === 4 && o.m.every(Number.isFinite)));
});

test('rows and columns: add, move, copy, other widths, and nothing is lost', () => {
  let { d, key } = cols(); const a = `${key}/0.0`, b = `${key}/0.1`; const n = kindsIn(d, a).length + kindsIn(d, b).length; let r = B.addBlock(d, a, 'text'); assert.equal(B.blocksIn(r.d, a).at(-1).p, 'text'); same(r.d);
  r = B.moveBlock(r.d, r.key, b, 0); assert.equal(kindsIn(r.d, b)[0], 'text'); assert.equal(r.key, `${b}.0`); const back = B.stepBlock(r.d, r.key, -1); assert.equal(B.homeOf(back.d, back.key), a, 'one step back is the column before');
  const one = B.setLayout(r.d, `${key}/0`, [1]); assert.equal(B.rowAt(one, `${key}/0`).c.length, 1); assert.equal(kindsIn(one, a).length, n + 1, 'what stood in the other column came along'); assert.equal(B.removeCol(one, a), one, 'one column stays');
  let more = d; for (let i = 0; i < 9; i += 1) more = B.addRow(more, key, [1, 1]).d; assert.equal(B.thingAt(more, key).rows.length, K.COLS.rows); assert.equal(B.canAddRow(more, key), false); same(more);
  const asks = B.askFor(d, `${a}.0`, 'A photo'); const two = B.copyRow(asks, `${key}/0`); assert.equal(D.asked(two.d).length, 1, 'the copy does not ask for the same once more'); const copied = B.copyBlock(asks, `${a}.0`); assert.deepEqual(D.asked(copied.d).map((x) => x.id), ['a1', 'a2']);
  assert.equal(B.upFrom(d, `${b}.0`), b); assert.equal(B.upFrom(d, b), `${key}/0`); assert.equal(B.upFrom(d, `${key}/0`), key); assert.equal(B.builtName(d, b), 'Column 2');
});

test('the canvas: two places for each thing, in front and behind, and arranged for a phone', () => {
  const { d, key } = free(); const i = B.blocksIn(d, key).findIndex((x) => x.p === 'head'); const head = `${key}/${i}`; const m = B.blockAt(d, head).m; const moved = B.setPlace(d, head, 'd', [100.4, 50, 300, 0], 12.6); assert.deepEqual(B.blockAt(moved, head).d, [100, 50, 300, 0]); assert.equal(B.blockAt(moved, head).r, 13); assert.deepEqual(B.blockAt(moved, head).m, m, 'the phone stays as it was'); same(moved);
  assert.equal(B.blockAt(B.align(moved, head, 'd', 'right'), head).d[0], K.WIDE.d - 300); assert.equal(B.blockAt(B.align(moved, head, 'm', 'left'), head).m[0], 0);
  const f = B.toFront(d, head); assert.equal(B.blocksIn(f.d, key).at(-1).p, 'head'); assert.equal(f.key, `${key}/${B.blocksIn(d, key).length - 1}`); assert.equal(B.toBack(f.d, f.key).key, `${key}/0`);
  for (const [id, name, o] of T.FREE_STARTS) { if (!o.th.length) continue; const x = free(id); const s = B.arrange(x.d, x.key); same(s, name); for (const [n, y] of B.blocksIn(s, x.key).entries()) if (!['shape', 'photo'].includes(y.p) && y.on !== 'dk') assert.ok(y.m[0] >= -4 && y.m[0] + y.m[2] <= K.WIDE.m + 4, `${name}: ${y.p} ${n} is on the phone`); assert.doesNotMatch(B.builtTrouble(s), /cut off|too small/, name); }
  assert.match(B.builtTrouble(B.setPlace(d, head, 'm', [300, 20, 350, 0])), /cut off on a phone/); assert.match(B.builtTrouble(free('empty').d), /empty/);
});

test('the product page: made of pieces, and what nobody can buy without always stays', () => {
  const key = Object.keys(P.STARTS).includes('pp'); assert.ok(key); for (const [id, name] of P.STARTS.pp) { const d = P.startWith(empty(), 'pp', id); same(d, name); assert.ok(P.allPieces(d, 'pp').some((x) => x.p === 'buy'), name); }
  const made = D.cleanDesign({ ...empty(), pp: { rows: [{ z: [[], [], [{ p: 'like' }, { p: 'buy', on: 'dk' }]] }] } }); const has = P.allPieces(made, 'pp'); assert.deepEqual(has.map((x) => x.p).sort(), ['buy', 'like', 'opts', 'pics', 'price', 'title']); assert.ok(has.every((x) => x.p === 'like' || !x.on));
  assert.equal(D.cleanDesign({ ...empty(), base: 'aaina', pp: made.pp }).pp, undefined, 'a page for services has no product page');
});

test('days: a banner comes and goes by itself, every year too, also over New Year', () => {
  const on = (o, t) => dayOn(cleanDays(o), t); assert.ok(on({}, '2027-01-02')); assert.ok(on({ from: '2027-01-26', to: '2027-01-26' }, '2027-01-26')); assert.ok(!on({ from: '2027-01-26', to: '2027-01-26' }, '2027-01-27')); assert.ok(!on({ from: '2027-01-26', to: '2027-01-26' }, '2028-01-26'));
  const y = { from: '2026-12-24', to: '2027-01-02', yr: true }; for (const t of ['2027-12-24', '2028-01-01', '2030-12-31']) assert.ok(on(y, t), t); for (const t of ['2027-12-23', '2028-01-03', '2027-07-01']) assert.ok(!on(y, t), t);
  assert.deepEqual(cleanDays({ from: '2027-02-31', to: 'soon' }), {}); assert.equal(B.daysText({ from: '2027-01-08', to: '2027-01-16' }), '8 to 16 Jan 2027'); assert.equal(B.daysText({ from: '2027-01-08', to: '2027-01-16', yr: true }), 'every year, 8 to 16 Jan'); assert.equal(B.daysText({}), '');
});

test('on a page for services or rooms: our sections, and the questions stand once', () => {
  for (const id of Object.values(LOOKS).filter((k) => k.fits[0] !== 'product').map((k) => k.id)) { const d = L.docFrom(id).d; let x = d; for (const t of ['cols', 'free']) x = L.add(x, t, '', T.sectionFrom(t, t === 'cols' ? 'bento' : 'poster')).d; x = L.add(x, 'questions').d; same(x, id); assert.deepEqual(x.off, ['faq'], id); }
  assert.equal(L.add(empty(), 'questions').d.off, undefined, 'a product page has none of its own');
});

test('a button without words speaks for itself', () => { assert.doesNotMatch(read('src/studio/starts.mjs'), /all products/i); assert.match(read('src/looks/scene.js'), /See the rooms[\s\S]*See our services/); });

const item = (d, more = {}) => ({ id: 'sw-aa11bb22', kind: 'widget', name: 'Promises', made: { name: 'Promises', suits: 'Every shop', about: 'Three promises.', gives: ['a', 'b'], d, v: 3, ...more } });
test('a widget in the hands of its owner: their words, a newer version, another shop', () => {
  const d = T.widgetFrom('page', 'promises', ALL), app = madeApp(item(d)); assert.equal(app.v, 3); const all = D.asked(d); assert.ok(all.length >= 3); const first = all[0]; const mine = keepMade(app, { own: { [first.id]: ' Silver, <b>tested</b> ', a77: 'x', [all[1].id]: given(all[1]) }, where: 'top', from: '2027-01-01' });
  assert.deepEqual(Object.keys(mine), ['own', 'where'], 'this one has no days'); assert.deepEqual(Object.keys(mine.own), [first.id], 'the team’s own words are not the owner’s'); assert.doesNotMatch(mine.own[first.id], /[<>]/);
  const set = { on: true, v: 3, name: 'x', d, ...mine }; const r = W.readyWidget(set, 'product', '2027-01-02'); assert.equal(r.where, 'top'); assert.match(JSON.stringify(r.d), /Silver, /); assert.doesNotMatch(JSON.stringify(d), /Silver, /, 'the design itself stays'); assert.ok(W.readyWidget(set, 'service-plain', '2027-01-02'));
  const shirts = { ...set, d: T.widgetFrom('product', T.WIDGET_STARTS.product[0][0], ['product']) }; assert.equal(W.readyWidget(shirts, 'hotel', '2027-01-02'), null); assert.equal(W.readyWidget({ ...set, d: { wid: 'page' } }, 'product', '2027-01-02'), null);
  assert.ok(madeFits(app, { businessType: 'restaurant' })); for (const bad of [null, {}, { ...item(d), id: 'st-aa11bb22' }, item({ wid: 'x' })]) assert.equal(madeApp(bad), null);
});

test('an empty widget is never on a page, and can not be sold', () => {
  for (const [wid, more] of [['page', { top: [] }], ['pop', { po: [{ bl: [] }] }], ['bar', { ba: [{}] }]]) assert.equal(W.readyWidget({ on: true, d: { wid, fits: ALL, ...more } }, 'product', '2027-01-02'), null, wid); assert.ok(W.readyWidget({ on: true, d: { wid: 'pop', fits: ALL, po: [{ bl: [] }] } }, 'product', '2027-01-02', true), 'Studio shows it while it is made');
  const sells = (d) => !L.missing({ ...L.widgetDoc(d, 'Promises'), suits: 'Every shop', about: 'Three short promises, over the products.', gives: ['a', 'b'] }).includes('something in it'); assert.ok(sells(T.widgetFrom('page', 'promises', ALL))); assert.ok(!sells(D.cleanWidget({ wid: 'page', fits: ALL, top: [{ t: 'free', h: 500, ph: 500, th: [] }] })));
});

test('how a widget is doing, in the words of its owner', () => {
  const d = T.widgetFrom('bar', 'line', ALL), app = madeApp(item(d)), at = (t) => new Date(`${t}T06:00:00Z`), say = (o, t) => stateMade(app, { on: true, d, ...o }, { businessType: 'product' }, at(t)).key;
  assert.equal(stateMade(app, { on: false }, {}).key, 'off'); assert.equal(say({}, '2027-01-02'), 'on'); const w = { from: '2027-01-22', to: '2027-01-26' }; assert.equal(say(w, '2027-01-02'), 'later'); assert.equal(say(w, '2027-01-24'), 'on'); assert.equal(say(w, '2027-02-01'), 'over'); assert.equal(say({ ...w, yr: true }, '2027-02-01'), 'later');
  assert.equal(stateMade(app, { on: true, d: { wid: 'bar' } }, {}, at('2027-01-02')).key, 'fix');
});

test('a theme asks its owner too, and their answers stand on the page', () => {
  const { d, key } = cols(); const at = [0, 1].flatMap((c) => B.blocksIn(d, `${key}/0.${c}`).map((x, i) => [x.p, `${key}/0.${c}.${i}`])).find(([p]) => p === 'head')[1]; const a = B.askFor(d, at, 'Your line'); same(a); const own = keepOwn({ asks: { a1: 'Since 1984', a9: '' } }); assert.equal(own.asks.a1, 'Since 1984');
  const look = { id: 'st-aa11bb22', v: 1, name: 'Galli', d: a }; const text = (o) => JSON.stringify(lookOf({ businessType: 'product', theme: { look: { ...look, ...o } } })); assert.match(text({ own }), /Since 1984/); assert.doesNotMatch(text({}), /Since 1984/); assert.equal(D.asked(B.askFor(a, at, '')).length, 0);
});

test('the ready themes have nothing of all this', () => { for (const k of Object.values(LOOKS).filter((x) => x.fits.includes('product') && !x.premium)) { const d = designOf(k); for (const w of ['pp', 'po', 'ba', 'off', 'wid']) assert.equal(d[w], undefined, k.id); assert.equal(D.asked(d).length, 0); assert.ok([...d.top, ...d.after].every((o) => !['cols', 'free'].includes(o.t)), k.id); } });

test('a page can open with a section of its own, and the header may lie over it', () => {
  const x = free('poster'); const o = L.opens(L.add(x.d, 'cols', '', T.sectionFrom('cols', 'three')).d, x.key, true); assert.equal(o.d.hero.t, 'none'); assert.equal(o.key, 'top:0'); assert.equal(o.d.top[0].t, 'free'); assert.ok(L.isFirst(o.d, 'top:0')); same(o.d, 'kept as it is');
  assert.equal(L.opens(o.d, 'top:0', false).d.hero.t, 'words'); assert.equal(L.surprise(o.d, () => 0.4).hero.t, 'none', 'other colours, the same opening');
  const at = (b, t, more = {}) => underHeader({ ...o.d, hero: { t: 'none' }, top: [{ t: 'free', th: [], ...(b ? { b } : {}), ...(t ? { tone: t } : {}), ...more }] });
  assert.deepEqual(at({ bg: 'cover' }), { on: 'dark' }); assert.deepEqual(at({ bg: 'cover', light: true }), { on: 'light' }); assert.deepEqual(at(null, 'dark'), { on: 'dark', flat: true }); assert.deepEqual(at({ col: '#ffffff' }), { on: 'light', flat: true });
  assert.deepEqual(at({ w: 'full' }, '', { th: [{ p: 'photo', d: [0, 0, 1200, 600] }] }), { on: 'dark' }); assert.equal(at({ on: 'dk' }), null, 'not on a phone, so nothing lies under the header there'); assert.equal(underHeader({ ...o.d, top: [{ t: 'circles' }] }), null);
  for (const [id, k] of Object.entries(LOOKS)) if (k.hero && k.fits[0] === 'product') assert.deepEqual(Boolean(underHeader(k)), ['case', 'pages'].includes(k.hero.t) || Boolean(k.hero.b?.bg), `${id} as it was`);
});

test('words over words on a canvas are seen, and the phone is arranged without them', () => {
  const th = (m2) => ({ t: 'free', h: 600, ph: 600, th: [{ p: 'head', t: 'One o’clock in the afternoon', fs: 30, pf: 30, d: [60, 60, 500, 0], m: [180, 100, 190, 0] }, { p: 'text', x: 'The pool, then lunch.', d: [60, 200, 400, 0], m: m2 }] });
  const d = (m2) => D.cleanDesign({ ...L.emptyDoc().d, top: [th(m2)] }); assert.match(B.builtTrouble(d([180, 130, 190, 0])), /lie over each other on a phone/); assert.doesNotMatch(B.builtTrouble(d([180, 230, 190, 0])), /lie over/);
  for (const [id, name, o] of T.FREE_STARTS) { if (!o.th.length) continue; const x = free(id); assert.equal(B.builtTrouble(x.d), '', `${name} starts well`); const s = B.arrange(x.d, x.key); assert.equal(B.builtTrouble(s), '', name); for (const y of B.blocksIn(s, x.key)) if (y.p === 'btn') assert.ok(y.m[3] >= 44 && y.m[2] >= 120, `${name}: a button a thumb can press`); }
});
