// PocketLink Studio: the page of a product is changed by clicking on it, and has
// sections of its own under it. The rules, and that customers see nothing of Studio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as B from '../src/studio/build.mjs';
import * as D from '../src/looks/design.mjs';
import * as L from '../src/studio/studioLogic.mjs';
import * as P from '../src/studio/pieces.mjs';
import * as T from '../src/studio/starts.mjs';
import { LOOKS } from '../src/looks/looks.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r/g, '');
const page = (from = 'mela') => L.docFrom(from).d; const kinds = (d) => (d.un || []).map((o) => o.t); const keep = (d) => D.cleanDesign(JSON.parse(JSON.stringify(d)));
const marks = (file) => [...read(file).matchAll(/part\('(\w+)'\)/g)].map((m) => m[1]);

test('a click on any part of the ordinary product page or cart makes it the theme’s own, with that part chosen', () => {
  for (const [w, file, least] of [['pp', 'src/components/product/ProductDetail.jsx', ['pics', 'title', 'price', 'opts', 'about', 'buy']], ['ct', 'src/components/cart/CartSidebar.jsx', ['head', 'lines', 'sum']]]) {
    const all = [...new Set(marks(file))]; for (const k of least) assert.ok(all.includes(k), `${file} marks ${k}`);
    for (const k of all) {
      const r = P.makeOwn(page(), `${w}?${k}`); assert.ok(r.d[w], k); assert.equal(P.areaOf(r.key), w); assert.ok(L.partName(r.d, r.key), `${k} opens something`);
      assert.equal(P.pieceAt(r.d, r.key)?.p, k, `${k} opens its own settings`); assert.deepEqual(keep(r.d), r.d, `${k}: the page takes it as it is`);
    }
  }
});

test('a page that is the theme’s own already is not made again, and a part it does not have opens the page', () => {
  const own = P.makeOwn(page(), 'pp?price'); const again = P.makeOwn(own.d, 'pp?title'); assert.deepEqual(again.d, own.d); assert.equal(P.pieceAt(again.d, again.key).p, 'title');
  const r = P.makeOwn(page(), 'pp?nothing'); assert.ok(L.partName(r.d, r.key)); assert.equal(P.areaOf(r.key), 'pp');
});

test('sections go under the product while its page is open, and to the home page otherwise', () => {
  const d = page(); let r = L.add(d, 'video', 'product'); assert.equal(r.key, 'un:0'); assert.ok(r.d.pp, 'the page becomes the theme’s own'); assert.deepEqual([r.d.top, r.d.after], [d.top, d.after]);
  r = L.add(r.d, 'questions', r.key); r = L.add(r.d, 'text', 'pp:0:1:0'); assert.equal(kinds(r.d).length, 3); assert.equal(r.d.un[Number(r.key.slice(3))].t, 'text');
  const home = L.add(r.d, 'numbers', ''); assert.equal(kinds(home.d).length, 3); assert.equal(L.order(home.d).length, L.order(r.d).length + 1);
  const up = L.move(r.d, 'un:1', 0); assert.equal(up.key, 'un:0'); assert.equal(kinds(up.d)[0], kinds(r.d)[1]); assert.equal(L.partName(up.d, 'un:0'), L.partName(r.d, 'un:1'));
  let less = up.d; for (let i = 0; i < 3; i++) less = L.remove(less, 'un:0'); assert.equal(less.un, undefined); assert.ok(less.pp); assert.deepEqual(keep(r.d), r.d);
});

test('what can stand under a product: no lists of the whole shop, never more than fit, and each once where once is enough', () => {
  const d = L.add(page(), 'questions', 'product').d; for (const t of ['rows', 'tabs', 'tiles', 'circles', 'products']) assert.equal(L.canAdd(d, t, 'un'), false, t);
  assert.equal(L.canAdd(d, 'questions', 'un'), false); let full = d; for (let i = 0; i < 20; i++) full = L.add(full, 'text', 'product').d; assert.equal(full.un.length, D.MOST_UNDER); assert.equal(L.canAdd(full, 'text', 'un'), false);
  for (const t of D.ON_PRODUCT) { const r = L.add(page(), t, 'product'); assert.equal(kinds(r.d)[0], t, t); assert.deepEqual(keep(r.d).un, r.d.un, `${t} is kept`); assert.ok(L.partName(r.d, 'un:0'), t); }
  assert.deepEqual(kinds(keep({ ...d, un: [{ t: 'rows' }, { t: 'nonsense' }, null, { t: 'text' }] })), ['text']); assert.ok(kinds(keep({ ...d, un: Array.from({ length: 40 }, () => ({ t: 'text' })) })).length <= D.MOST_UNDER);
});

test('with the ordinary page again, what stood under it goes too', () => {
  const d = L.add(page(), 'video', 'product').d; const back = P.readyOne(d, 'pp'); assert.equal(back.pp, undefined); assert.equal(back.un, undefined); assert.equal(keep({ ...page(), un: [{ t: 'text' }] }).un, undefined);
});

test('things built from blocks under a product are checked like those on the home page', () => {
  const r = L.add(page(), 'cols', 'product', T.sectionFrom('cols', 'half')); assert.equal(r.key, 'un:0'); assert.deepEqual(keep(r.d), r.d); const spot = 'un:0/0.0'; const n = B.blocksIn(r.d, spot).length;
  const more = B.addBlock(r.d, spot, 'head'); assert.equal(B.blocksIn(more.d, spot).length, n + 1, 'a block goes into a column'); assert.ok(L.partName(more.d, more.key)); const said = B.setBlock(more.d, more.key, { t: 'Made by hand' }); assert.equal(B.blockAt(said, more.key).t, 'Made by hand'); assert.deepEqual(keep(said), said);
  // The same unfinished thing is found in both places.
  const poor = { ...T.sectionFrom('free', 'empty') }; const home = B.builtTrouble(L.add(page(), 'free', '', poor).d); assert.equal(B.builtTrouble(L.add(page(), 'free', 'product', poor).d), home); assert.ok(home);
});

test('the new settings of a piece are kept on the product page only, and only when they mean something', () => {
  assert.deepEqual(D.cleanPiece({ p: 'pics', sh: '4/5', bx: 'soft', al: 'center', mt: 24 }, 'p'), { p: 'pics', sh: '4/5', bx: 'soft', al: 'center', mt: 24 });
  const buy = D.cleanPiece({ p: 'buy', k: 'two', f: 'dark', t2: `Order now ${'x'.repeat(60)}` }, 'p'); assert.equal(buy.f, 'dark'); assert.equal(buy.t2.length, 24);
  for (const bad of [{ sh: '9/1' }, { bx: 'url(x)' }, { al: 'up' }, { mt: -5 }, { mt: 'a' }]) { const k = Object.keys(bad)[0]; const c = D.cleanPiece({ p: 'pics', ...bad }, 'p'); assert.ok(!c[k], JSON.stringify(c)); }
  assert.ok(!(D.cleanPiece({ p: 'pics', mt: 9999 }, 'p').mt > 120)); const head = D.cleanPiece({ p: 'words', t: 'a', bx: 'soft', mt: 20 }, 'h'); assert.equal(head.bx, undefined); assert.equal(head.mt, undefined);
  for (const [list, all] of [[P.PICS_SHAPES, D.PIECES.pics.sh], [P.BUTTON_INKS, D.PIECES.buy.f], [P.BOX_NAMES, D.BOXES]]) assert.deepEqual(list.map(([k]) => k), [...all]);
  const d = P.makeOwn(page(), 'pp?buy').d; assert.equal(keep({ ...d, pp: { ...d.pp, tb: 'item', move: true } }).pp.tb, 'item'); assert.equal(keep({ ...d, pp: { ...d.pp, tb: 'x' } }).pp.tb, undefined);
});

test('the ready themes are what they were: none has a product page of its own by accident', () => {
  for (const k of Object.values(LOOKS).filter((x) => !x.premium)) { assert.equal(k.un, undefined, k.id); assert.equal(k.pp, undefined, k.id); }
});

test('a customer’s page has no marks of Studio', () => {
  for (const file of ['src/components/product/ProductDetail.jsx', 'src/components/cart/CartSidebar.jsx']) { const s = read(file); assert.match(s, /const part = \(k\) => \(inStudio \? /); assert.doesNotMatch(s.replace(/const part = .*\n/, ''), /data-st=(?!\{inStudio)/); }
  assert.match(read('src/components/product/ProductCard.jsx'), /data-item=\{inStudio \? product\.id : undefined\}/);
});

test('Studio and the page speak of the same things', () => {
  const frame = read('src/looks/studioFrame.js'); const stage = read('src/studio/Stage.jsx'); const editor = read('src/studio/StudioEditor.jsx');
  for (const m of ['items', 'open', 'here']) { assert.match(frame, new RegExp(`say\\(\\{ ${m}\\b`), m); assert.match(stage, new RegExp(`m\\.${m}\\b`), m); } assert.match(frame, /m\.item !== undefined/); assert.match(frame, /m\.pages !== undefined/); assert.match(stage, /hold, item, go/);
  assert.match(editor, /makeOwn\(d, key\)/); for (const f of ['src/studio/Board.jsx', 'src/studio/Inspector.jsx', 'src/studio/StudioEditor.jsx']) assert.doesNotMatch(read(f), /Build your own (page|cart|at the left)/);
});
