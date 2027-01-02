// PocketLink Studio, part 2: headers, footers and carts made of pieces, the space and
// photo of a section, and what an owner fills in. All pure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as D from '../src/looks/design.mjs';
import * as L from '../src/studio/studioLogic.mjs';
import * as P from '../src/studio/pieces.mjs';
import { asks, keepOwn, ownPart, OWN_PARTS, shownByTheme } from '../src/looks/ownParts.mjs';
import { designOf, LOOKS, lookOf } from '../src/looks/looks.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const empty = () => L.emptyDoc().d; const same = (d, what) => assert.deepEqual(D.cleanDesign(d), d, what);
const kinds = (d, w) => P.allPieces(d, w).map((x) => x.p);

test('every ready header and footer can be taken apart, and every start is a design the page takes as it is', () => {
  for (const [w, names, key] of [['hd', D.HEADERS, 'header'], ['ft', D.FOOTERS, 'footer']]) for (const n of names.filter((x) => x !== 'own')) {
    const d = P.takeApart({ ...empty(), [key]: n }, w); same(d, `${key} ${n}`); assert.equal(d[key], 'own'); assert.ok(P.areaOn(d, w)); assert.ok(P.allPieces(d, w).length >= 3, n); assert.equal(P.tooFull(d), '', `${n} fits a phone`);
    const back = P.readyOne(d, w, n); assert.equal(back[key], n); assert.equal(back[w], undefined);
  }
  for (const w of Object.keys(P.STARTS)) for (const [id] of P.STARTS[w]) { const d = P.startWith(empty(), w, id); same(d, `${w} ${id}`); assert.ok(L.checks(d).every((x) => x.ok), `${w} ${id}`); }
  assert.equal(P.readyOne(P.startWith(empty(), 'ct', 'more'), 'ct').ct, undefined, 'the ordinary cart again');
});

test('every piece has a name, a place in the picker, and is drawn by the page', () => {
  const drawn = read('src/looks/Pieces.jsx') + read('src/looks/OwnProduct.jsx'), icons = read('src/studio/Board.jsx');
  assert.deepEqual(Object.keys(P.PIECE_NAMES).sort(), Object.keys(D.PIECES).sort());
  for (const [w, o] of Object.entries(D.OWN)) assert.deepEqual(P.PIECE_GROUPS[w].flatMap(([, l]) => l).sort(), Object.keys(D.PIECES).filter((p) => D.PIECES[p].in.includes(o.in)).sort(), w);
  for (const [p, x] of Object.entries(D.PIECES)) {
    assert.match(drawn, new RegExp(`\\b${p}: `), `${p} is drawn`); assert.match(icons, new RegExp(`\\b${p}: [A-Z]`), `${p} has an icon`);
    for (const w of Object.keys(D.OWN)) if (x.in.includes(D.OWN[w].in) && x.k) { const k = P.kindsOf(w, p); if (k) assert.deepEqual(k.map(([v]) => v).filter((v) => !x.k.includes(v)), [], `${w} ${p}`); else assert.fail(`${p} has kinds without names`); }
  }
});

test('the cart button, and what a cart can not do without, always stay', () => {
  let d = P.takeApart(empty(), 'hd'); const cart = (x) => { const r = x.hd.rows.findIndex((y) => y.z.flat().some((z) => z.p === 'cart')); const z = x.hd.rows[r].z.findIndex((y) => y.some((a) => a.p === 'cart')); return `hd:${r}:${z}:${x.hd.rows[r].z[z].findIndex((a) => a.p === 'cart')}`; };
  assert.equal(P.removePiece(d, cart(d)), d); assert.equal(P.canAddPiece(d, 'hd', 'cart'), false, 'one is enough'); assert.match(P.keepsRow(d, cart(d).slice(0, 4)), /Cart button/);
  const gone = { ...d, hd: { rows: [{ z: [[{ p: 'name' }], [], []], on: 'dk' }] } }; const put = D.cleanDesign(gone); assert.ok(kinds(put, 'hd').includes('cart')); assert.equal(put.hd.rows[0].on, undefined, 'and is seen on a phone too');
  d = { ...d, hd: { rows: [{ z: [[{ p: 'cart', on: 'dk' }], [], []] }] } }; assert.deepEqual(D.cleanDesign(d).hd.rows[0].z[0], [{ p: 'cart' }]);
  const ct = D.cleanDesign({ ...empty(), ct: { rows: [{ z: [[], [{ p: 'more' }], [{ p: 'pay', on: 'ph' }]] }] } }); assert.deepEqual(kinds(ct, 'ct').sort(), ['head', 'lines', 'more', 'pay', 'sum']); assert.ok(P.allPieces(ct, 'ct').every((x) => !x.on));
  assert.equal(P.removePiece(ct, 'ct:0:2:0'), ct);
});

test('adding, moving and taking away a piece never touches the design that was there', () => {
  let d = P.startWith(empty(), 'hd', 'little'); const was = JSON.stringify(d); let key;
  ({ d, key } = P.addPiece(d, 'hd:0:1', 'search')); assert.equal(key, 'hd:0:1:0'); assert.equal(JSON.stringify(P.startWith(empty(), 'hd', 'little')), was);
  ({ d, key } = P.addPiece(d, 'hd:0:2', 'wa')); assert.equal(key, 'hd:0:2:1'); ({ d, key } = P.movePiece(d, key, 'hd:0:2', 0)); assert.deepEqual(d.hd.rows[0].z[2].map((x) => x.p), ['wa', 'cart']); assert.equal(key, 'hd:0:2:0');
  ({ d, key } = P.stepPiece(d, key, -1)); assert.equal(key, 'hd:0:1:1'); assert.deepEqual(d.hd.rows[0].z.map((z) => z.map((x) => x.p)), [['name'], ['search', 'wa'], ['cart']]);
  assert.equal(P.stepPiece(d, 'hd:0:0:0', -1), null, 'no further'); const t = P.movePiece(d, 'hd:0:0:0', 'ft:0:0'); assert.equal(t.d, d, 'not into another part');
  d = P.setPiece(d, 'hd:0:1:1', { k: 'button', c: 'main' }); assert.deepEqual(P.pieceAt(d, 'hd:0:1:1'), { p: 'wa', k: 'button', c: 'main' }); d = P.setPiece(d, 'hd:0:1:1', { k: '', c: '' }); assert.deepEqual(P.pieceAt(d, 'hd:0:1:1'), { p: 'wa' });
  d = P.removePiece(d, 'hd:0:1:1'); assert.deepEqual(kinds(d, 'hd'), ['name', 'search', 'cart']); same(d, 'still clean');
  assert.equal(P.ownName(d, 'hd:0:1:0'), 'Search box'); assert.equal(P.ownName(d, 'hd:0'), 'Header, row 1'); assert.equal(P.ownName(d, 'hd:0:1:7'), ''); assert.equal(L.partName(d, 'hd:0:1:0'), 'Search box'); assert.equal(P.areaOf('top:0'), '');
});

test('rows and columns: as many as there may be, and nothing is lost', () => {
  let d = P.startWith(empty(), 'ft', 'photos'); while (P.canAddRow(d, 'ft')) d = P.addRow(d, 'ft').d; assert.equal(d.ft.rows.length, D.OWN.ft.rows); assert.equal(P.addRow(d, 'ft').d, d); same(d, 'five rows');
  const before = kinds(d, 'ft').sort(); d = P.setColumns(d, 'ft:1', 1); assert.equal(d.ft.rows[1].z.length, 1); assert.deepEqual(kinds(d, 'ft').sort(), before); d = P.setColumns(d, 'ft:1', 9); assert.equal(d.ft.rows[1].z.length, 5);
  const m = P.moveRow(d, 'ft:0', 1); assert.equal(m.key, 'ft:1'); assert.deepEqual(m.d.ft.rows[1], d.ft.rows[0]); assert.equal(P.moveRow(d, 'ft:0', -1).d, d);
  assert.equal(P.removeRow(d, 'ft:4').ft.rows.length, 4); assert.equal(P.keepsRow(P.startWith(empty(), 'ft', 'middle'), 'ft:0'), 'It is the only row.'); assert.equal(P.canAddRow(d, 'ct'), false);
  let f = P.startWith(empty(), 'ft', 'middle'); for (let i = 0; i < 60; i += 1) f = P.addPiece(f, 'ft:0:0', 'line').d; assert.equal(P.allPieces(f, 'ft').length, D.OWN.ft.most); same(f, 'full');
  const crowd = P.startWith(empty(), 'hd', 'little'); crowd.hd.rows[0].z[1] = ['search', 'offer', 'words'].map((p) => ({ p })); assert.match(P.tooFull(crowd), /Row 1 .* phone/); assert.ok(L.checks(crowd).some((x) => !x.ok && /phone/.test(x.text || x.bad || JSON.stringify(x))));
});

test('space, size and photo of a section: only what the page can draw', () => {
  const b = (x, little) => D.cleanBox(x, little);
  assert.deepEqual(b({ pt: 9999, pb: -5, h: 500.4, w: 'wide', ta: 'center', va: 'top', fs: 3, col: '#AABBCC', bg: 'p3', dk: 95, light: true, on: 'ph' }), { pt: 240, pb: 0, h: 500, w: 'wide', ta: 'center', va: 'top', fs: 1.8, col: '#aabbcc', bg: 'p3', dk: 90, light: true, on: 'ph' });
  assert.equal(b({ w: 'huge', col: 'red', bg: 'https://somewhere.example/x.jpg', on: 'tv' }), null); assert.equal(b(undefined), null); assert.equal(b('x'), null); assert.deepEqual(b({ pt: 20, on: 'dk' }, true), { on: 'dk' }, 'a line has only a screen');
  for (const x of ['cover', 'p1', 'p12', 'f:1798827679439-pxu1g.jpg']) assert.ok(D.isPhoto(x), x); for (const x of ['p0', 'p13', 'f:../x.jpg', 'f:a b.jpg', 'https://a.b/c.jpg', 'f:x.svg', null]) assert.ok(!D.isPhoto(x), String(x));
  const d = L.setPart(L.add(empty(), 'clock').d, 'top:0', { b: L.boxWith(undefined, { pt: 120, bg: 'cover' }) }); same(d); assert.deepEqual(d.top[0].b, { pt: 120, bg: 'cover' });
  assert.equal(L.boxWith({ pt: 120 }, { pt: undefined }), undefined, 'normal again leaves nothing behind'); assert.deepEqual(L.boxWith({ pt: 120, on: 'ph' }, { pt: undefined }), { on: 'ph' });
});

test('each new section can be added, is clean as it comes, and has a drawing and a name', () => {
  const wires = read('src/studio/wires.jsx'); let d = empty();
  for (const t of Object.keys(D.SECTIONS)) {
    assert.match(wires, new RegExp(`\\b${t}: '`), `${t} has a drawing`); const r = L.add(empty(), t); same(r.d, t); assert.ok(L.partName(r.d, r.key), t);
    if (D.SECTIONS[t].k) assert.deepEqual((t === 'photo' ? L.SPOT_NAMES : L.KINDS[t]?.[1] || []).map(([v]) => v).sort(), [...D.SECTIONS[t].k].sort(), `${t}: every kind has a name`);
  }
  for (const t of Object.keys(D.SECTIONS)) if (L.canAdd(d, t)) d = L.add(d, t).d; same(d, 'all of them'); assert.ok(d.top.length + d.after.length <= D.MOST);
});

test('a theme made from a service or hotel page gets no pieces; the ready themes are as they were', () => {
  const s = { ...empty(), base: 'salon', header: 'own', hd: P.STARTS.hd[0][2], ct: P.STARTS.ct[0][2] }; const c = D.cleanDesign(s); assert.equal(c.hd, undefined); assert.equal(c.ct, undefined); assert.notEqual(c.header, 'own');
  for (const k of Object.values(LOOKS).filter((x) => x.fits.includes('product') && !x.premium)) { const d = designOf(k); for (const w of ['hd', 'ft', 'ct', 'lb']) assert.equal(d[w], undefined, k.id); assert.ok([...d.top, ...d.after].every((o) => !o.b), k.id); }
});

test('what an owner fills in: checked before it is drawn, kept for later, and never shown twice', () => {
  const config = { businessType: 'product', coupons: [{ code: 'DIWALI', type: 'percent', value: 10, active: true }], products: [] }; const look = (own, ...t) => ({ top: t.map((x) => ({ t: x })), after: [], mine: own });
  assert.deepEqual(asks({ top: [{ t: 'video' }, { t: 'facts' }], after: [{ t: 'questions' }, { t: 'video' }] }), ['videos', 'questions']); for (const t of Object.values(D.SECTIONS)) if (t.own) assert.ok(OWN_PARTS.includes(t.own), t.own);
  assert.equal(ownPart('gallery', look({ gallery: { list: ['https://a.example/1.jpg', 'https://a.example/2.jpg'] } }), config), null, 'three photos or more');
  const g = ownPart('gallery', look({ gallery: { list: ['https://a.example/1.jpg', 'https://a.example/2.jpg', 'javascript:alert(1)', 'https://a.example/3.jpg', 'https://a.example/3.jpg'] } }), config); assert.equal(g.list.length, 3);
  const s = ownPart('slider', look({ slider: { list: [{ src: 'https://a.example/1.jpg', t: 'Hello', to: 'https://bad.example' }, { src: 'https://a.example/2.jpg', to: 'offers' }] } }), config); assert.deepEqual(s.list.map((x) => x.to), ['', 'offers']);
  assert.equal(ownPart('coupon', look({ coupon: { codes: [] } }, 'coupon'), config), null, 'a code is never shown by itself');
  const own = { questions: { list: [{ q: 'Is it real?', a: 'Yes.' }] }, story: { text: '' }, other: { x: 1 } }; assert.deepEqual(keepOwn(own), { questions: own.questions }); assert.equal(keepOwn({}), null); assert.equal(keepOwn({ story: {} }), null);
  const on = { ...config, apps: { questions: { on: true, list: [{ q: 'A?', a: 'B.' }] } } }; assert.deepEqual(shownByTheme(look({}, 'questions'), on), ['questions']); assert.deepEqual(shownByTheme(look({}, 'facts'), on), []);
  assert.deepEqual(shownByTheme({ top: [{ t: 'questions', b: { on: 'ph' } }], after: [] }, on), [], 'on one screen only: the widget stays for the other');
  const d = L.add(empty(), 'questions').d; const worn = lookOf({ ...config, theme: { look: { id: 'st-aa11bb22', v: 1, name: 'Diwali', d, own } } }); assert.deepEqual(worn.mine, own); assert.equal(typeof worn.own === 'boolean' || worn.own === undefined, true);
});

test('the new styles hang only on words of their own, so no ready theme and no shop without a theme can change', () => {
  for (const f of ['build.css', 'pieces.css']) {
    const css = read(`src/looks/${f}`).replace(/\/\*[\s\S]*?\*\//g, ''); const flat = css.replace(/@(media|container)[^{]*\{/g, '').replace(/@keyframes [^{]*\{(?:[^{}]*\{[^}]*\})*[^}]*\}/g, '');
    const plain = flat.split('}').map((x) => x.split('{')[0].trim()).filter((x) => x && !x.startsWith('@')).flatMap((x) => x.split(/,(?![^(]*\))/)).map((x) => x.trim()).filter((x) => !/\.(lk|lkp|lkc)[\w-]*|data-(made|pv|on|st|b)/.test(x)); assert.deepEqual(plain, [], f);
  }
});
