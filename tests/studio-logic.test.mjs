// What PocketLink Studio knows about a theme: colours, letters, sections, what is
// missing before it is sold. The database side is in studio-db.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../src/studio/studioLogic.mjs';
import * as D from '../src/looks/design.mjs';
import { LOOKS, contrast, designOf, lookOf } from '../src/looks/looks.mjs';
import { OWN_DEMOS, TEST_SHOPS } from '../src/utils/testFirst.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const empty = () => L.emptyDoc().d;
// The same "random" numbers every time.
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const names = (list) => list.map((x) => x[0]);

test('every choice Studio offers is one the page can draw, and none is missing', () => {
  for (const [shown, all, what] of [[L.TONE_NAMES, D.TONES, 'colours of a part'], [L.EDGE_NAMES, D.EDGES, 'edges'], [L.DECO_NAMES, D.DECOS, 'patterns'], [L.LINE_NAMES, D.LINES, 'lines'], [L.HEADER_NAMES, D.HEADERS, 'headers'], [L.ANN_NAMES, D.ANNS, 'strips'],
    [L.CARD_NAMES, D.CARDS, 'cards'], [L.HEADING_NAMES, D.HEADS, 'headings'], [L.BUTTON_NAMES, D.BUTTONS, 'buttons'], [L.CHIP_NAMES, D.CHIPS, 'category rows'], [L.FOOTER_NAMES, D.FOOTERS, 'footers']]) assert.deepEqual(names(shown).sort(), [...all].sort(), what);
  assert.deepEqual(Object.keys(L.HERO_NAMES).sort(), [...D.HEROES].sort());
  const sections = L.ADD.flatMap(([, l]) => names(l)); assert.deepEqual(sections.sort(), Object.keys(D.SECTIONS).sort());
  const drawn = read('src/looks/LookParts.jsx') + read('src/looks/MoreParts.jsx'); for (const t of Object.keys(D.SECTIONS)) assert.match(drawn, new RegExp(`\\b${t}\\b`), `${t} is drawn`);
});

test('ready colours can be read, and the check says so', () => {
  assert.ok(L.PALETTES.length >= 20); assert.equal(new Set(L.PALETTES.map((p) => p.name)).size, L.PALETTES.length);
  for (const p of L.PALETTES) {
    assert.ok(contrast(p.c.ink, p.c.bg) >= 7, `${p.name}: words on the page`); assert.ok(contrast(p.c.ink, p.c.sf) >= 5.5, `${p.name}: words on the soft colour`);
    const d = L.withColours(empty(), p.c); assert.equal(d.dark, L.isDark(p.c)); assert.ok(L.checks(d).every((x) => x.ok), p.name);
  }
});

test('bad colours are told, and one press puts them right', () => {
  const c = { br: '#fafafa', ac: '#ffee00', bg: '#ffffff', sf: '#f4f4f4', ink: '#b9b9b9' }; const d = L.withColours(empty(), c);
  const wrong = L.checks(d).filter((x) => !x.ok); assert.equal(wrong.length, 2); assert.ok(wrong.every((x) => x.fix));
  let now = d; for (let i = 0; i < 2; i += 1) { const w = L.checks(now).find((x) => !x.ok); if (w) now = w.fix; }
  assert.ok(L.checks(now).every((x) => x.ok)); assert.ok(contrast(now.c.ink, now.c.bg) >= 4.5);
  assert.equal(D.cleanDesign(L.withColours(empty(), { ...c, br: 'red' })), null, 'a word is not a colour');
});

test('letters: a pair asks for its two families and the weights it uses', () => {
  for (const p of L.PAIRS) {
    const d = D.cleanDesign(L.withFonts(empty(), p)); assert.equal(d.fh, p.fh); assert.equal(d.fb, p.fb);
    for (const f of new Set([p.fh, p.fb])) assert.ok(d.font.includes(f.replace(/ /g, '+')), `${p.fh}: asks for ${f}`);
    assert.ok(d.font.length <= 255); assert.ok(L.headFont(p.fh), p.fh); assert.ok(L.TEXT_FONTS.some((x) => x.f === p.fb), p.fb);
  }
  assert.equal(L.withFonts(empty(), { fh: 'Rozha One' }).hw, 400, 'a family with one weight gets that weight');
});

test('sections: add, move, change, take away; the products always stay', () => {
  let d = empty(); let key;
  ({ d, key } = L.add(d, 'circles')); assert.equal(L.partAt(d, key).t, 'circles');
  ({ d, key } = L.add(d, 'facts', 'products')); assert.match(key, /^after:/); assert.equal(L.partAt(d, key).t, 'facts');
  assert.equal(L.canAdd(d, 'circles'), false, 'once on a page'); assert.equal(L.canAdd(d, 'line'), true); assert.equal(L.canAdd(d, 'say'), true);
  d = L.setPart(d, 'top:0', { tone: 'brand', title: 'Shop by kind' }); assert.deepEqual(d.top[0], { t: 'circles', tone: 'brand', title: 'Shop by kind' });
  const was = JSON.stringify(d); const moved = L.move(d, 'top:0', L.order(d).length); assert.equal(JSON.stringify(d), was, 'the old one is not touched, so undo works');
  assert.equal(moved.d.top.length + moved.d.after.length, 2); assert.equal(L.order(moved.d).filter((x) => x.key === 'products').length, 1);
  assert.equal(L.order(L.remove(d, 'top:0')).length, 2); assert.equal(L.order(L.remove(d, 'products')).filter((x) => x.key === 'products').length, 1);
  let full = empty(); for (let i = 0; i < 40 && L.canAdd(full, 'line'); i += 1) full = L.add(full, 'line').d; assert.equal(full.top.length + full.after.length, D.MOST);
});

test('a copy of a ready theme is that theme, and can be worn by the same kind of shop', () => {
  for (const [id, k] of Object.entries(LOOKS)) {
    const doc = L.docFrom(id); assert.ok(doc.d, id); assert.equal(L.kindOf(doc.d), k.fits[0], id); assert.equal(L.isPage(doc.d), k.fits[0] !== 'product', id);
    assert.equal(doc.d.c.br, k.br.toLowerCase(), id); assert.deepEqual(D.cleanDesign(JSON.parse(JSON.stringify(doc.d))), doc.d, `${id}: saved and opened again, nothing changes`);
    assert.equal(L.designText(designOf(k)), L.designText(doc.d));
  }
});

test('"Surprise me" always gives a good page, and keeps the sections', () => {
  const rnd = dice(7); let d = L.docFrom('sprint').d; const sections = JSON.stringify([d.top, d.after]);
  for (let i = 0; i < 300; i += 1) { const next = L.surprise(d, rnd); assert.ok(next); assert.notEqual(next.c.br, d.c.br); assert.equal(JSON.stringify([next.top, next.after]), sections); assert.ok(L.checks(next).slice(0, 2).every((x) => x.ok)); d = next; }
  const service = Object.values(LOOKS).find((k) => k.fits[0] === 'service'); const s = L.docFrom(service.id).d; const t = L.surprise(s, rnd); assert.equal(t.base, s.base); assert.equal(t.hero.t, s.hero.t);
});

test('nothing in a design can carry code or a strange key to a shop page', () => {
  const evil = { ...empty(), fh: 'A"};body{display:none', font: 'x"><script>', list: '<img src=x onerror=alert(1)>', header: 'constructor', card: '__proto__', r: 1e9, hs: Infinity, hw: '700;', cols: 99, more: 'x', hero: { t: 'toString', go: '<b>Go</b>', tone: 'javascript:' }, top: [{ t: '__proto__' }, { t: 'constructor' }, { t: 'circles', title: '<script>1</script>', tone: 'x', on: 1 }, null, 5] };
  const d = D.cleanDesign(evil); assert.doesNotMatch(JSON.stringify(d), /[<>{};]script|onerror=.*>|display:none|javascript/); assert.doesNotMatch(d.font, /[<>"{}]/); assert.equal(d.more, undefined);
  assert.deepEqual(d.top, [{ t: 'circles', title: 'script1/script' }]); assert.ok(d.r <= 40 && d.hs <= 1.5 && D.HEADERS.includes(d.header) && D.CARDS.includes(d.card) && D.HEROES.includes(d.hero.t));
  for (const v of [null, undefined, 5, 'x', [], {}, { c: {} }]) assert.equal(D.cleanDesign(v), null);
  for (const id of ['st-1a2b3c4d', L.newId()]) assert.equal(D.isStudioId(id), true); for (const id of ['sprint', 'st-', 'st-ABCDEF12', 'st-1a2b3c4d; drop', '', null, {}]) assert.equal(D.isStudioId(id), false);
});

test('a shop wears a Studio theme from the copy in its own settings, and only the right kind of shop', () => {
  const d = D.cleanDesign({ ...L.docFrom('sprint').d, hero: { t: 'words' } }); const look = { id: 'st-1a2b3c4d', v: 1, name: 'Chandni', d };
  const k = lookOf({ businessType: 'product', theme: { look } }); assert.equal(k.made, true); assert.equal(k.name, 'Chandni'); assert.equal(k.hero.t, 'words');
  assert.equal(lookOf({ businessType: 'restaurant', theme: { look } }), null, 'a menu keeps its own page'); assert.equal(lookOf({ businessType: 'product', theme: { look: { ...look, d: { c: {} } } } }), null, 'a broken copy: the ordinary page');
});

test('before it is sold: a name, for whom, what it is and what a shop gets', () => {
  assert.equal(L.missing(L.emptyDoc()).length, 4); assert.ok(L.missing({ name: 'New theme' }).includes('its name'));
  assert.deepEqual(L.missing({ name: 'Chandni', suits: 'Jewellery shops', about: 'A quiet page with big photos.', gives: ['Big photos', 'Soft colours'] }), []);
});

test('two people: the same theme with its keys in another order is the same', () => {
  const a = { ...L.emptyDoc(), name: 'Chandni' }; const turned = { ...a, d: Object.fromEntries(Object.entries(a.d).reverse()) };
  assert.equal(L.sameDoc(a, turned), true); assert.equal(L.sameDoc(a, { ...a, name: 'Chandni 2' }), false); assert.equal(L.sameDoc(a, { ...a, d: { ...a.d, r: a.d.r + 1 } }), false); assert.equal(L.sameDoc(a, null), false);
  const t = Date.parse('2027-01-01T12:00:00Z'); assert.deepEqual(['2027-01-01T11:59:50Z', '2027-01-01T11:59:00Z', '2027-01-01T09:00:00Z', 'x'].map((x) => L.ago(x, t)), ['just now', '1 minute ago', '3 hours ago', '']);
});

test('a draft is tried on our own shops only, in the browser and in the database', () => {
  const own = Object.values(L.SHOPS).flat().map((x) => x[0]); const sql = read('supabase/studio-1-forward.sql');
  for (const s of own) assert.ok(TEST_SHOPS.includes(s) || /-demo$/.test(s), s);
  for (const s of [...TEST_SHOPS, ...OWN_DEMOS]) assert.ok(sql.includes(`'${s}'`), `${s} is named in the database`);
});
