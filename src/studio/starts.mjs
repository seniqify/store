/**
 * What the team can start with when they build something: sections with columns,
 * canvases, popups, banners and widgets. Every word and photo in them is there to be
 * changed. Pure data; what comes out goes through the same checks as all the rest.
 */
import { cleanSection, cleanWidget } from '../looks/design.mjs';
import { cleanPop } from '../looks/blocks.mjs';

const P = (p, o) => ({ p, ...o }); const C = (w, bl, o) => ({ w, bl, ...o });

/* ── rows with columns: [id, name, the section] ─────────────────────────── */
export const COL_STARTS = Object.freeze([
  ['half', 'Photo and words', { rows: [{ g: 48, c: [C(1, [P('photo', { src: 'cover' })]), C(1, [P('head', { t: 'Made with care, piece by piece', fs: 44 }), P('text', { x: 'Say in two or three lines what makes your work different.' }), P('btn')], { va: 'middle' })] }] }],
  ['three', 'Three promises', { rows: [{ g: 20, c: [['truck', 'Comes to your door', 'We pack it the same day.'], ['hand', 'Checked by hand', 'Every piece, before it leaves us.'], ['chat', 'Ask us anything', 'We answer on WhatsApp.']].map(([i, t, x]) => C(1, [P('icon', { i }), P('head', { t, fs: 22, pf: 20 }), P('text', { x })], { f: 'soft', pd: 26, g: 10 })) }] }],
  ['bento', 'Boxes of different sizes', { rows: [
    { g: 16, c: [C(2, [P('head', { t: 'New this week', fs: 46, c: 'white' }), P('btn', { t: 'See them', k: 'word', c: 'white' })], { src: 'cover', va: 'bottom', mh: 380, pd: 30 }), C(1, [P('product', { q: 'best' })])] },
    { g: 16, c: [C(1, [P('head', { t: 'Ask us on WhatsApp', fs: 28 }), P('btn', { t: 'Write to us', to: 'whatsapp', k: 'green' })], { f: 'soft', va: 'even', pd: 26, mh: 240 }), C(2, [P('head', { t: 'Offers that end soon', fs: 34 }), P('clock'), P('btn', { t: 'See the offers', to: 'offers' })], { f: 'main', va: 'even', pd: 30, mh: 240 })] }] }],
  ['four', 'Four categories', { rows: [{ g: 18, ph: 'two', c: ['c1', 'c2', 'c3', 'c4'].map((c) => C(1, [P('photo', { src: c, to: c, ra: '4/5', k: 'arch' }), P('btn', { t: 'See all', to: c, k: 'word', al: 'center' })], { g: 10 })) }] }],
  ['two', 'Two offers', { rows: [{ g: 18, c: [C(1, [P('head', { t: 'For your home', fs: 38, c: 'white' }), P('btn', { t: 'See all', to: 'c1', f: 'white' })], { src: 'c1', mh: 340, va: 'bottom', pd: 28 }), C(1, [P('head', { t: 'To give as a gift', fs: 38, c: 'white' }), P('btn', { t: 'See all', to: 'c2', f: 'white' })], { src: 'c2', mh: 340, va: 'bottom', pd: 28 })] }] }],
  ['one', 'One product, all about it', { tone: 'soft', rows: [{ g: 44, c: [C(1, [P('head', { t: 'The one everybody asks for', fs: 42 }), P('list', { x: 'What it is made of\nHow long it lasts\nHow to keep it like new' }), P('stars')], { va: 'middle' }), C(1, [P('product', { q: 'best' })])] }] }],
  ['come', 'Come and see us', { rows: [{ g: 40, c: [C(1, [P('head', { t: 'Come and see it yourself', fs: 38 }), P('open'), P('address'), P('btn', { t: 'Show the way', to: 'map' })]), C(1, [P('hours')], { f: 'soft', pd: 26 }), C(1, [P('photo', { src: 'cover', ra: '4/5' })])] }] }],
  ['list', 'A price list', { rows: [{ g: 40, c: [C(1, [P('head', { t: 'Our prices', fs: 40 }), P('text', { x: 'Write here what is always inside, and until when these prices count.' })]), C(1, [P('text', { x: 'First thing\nSecond thing\nThird thing\nFourth thing', lh: 2.2, fw: 600 })]), C(1, [P('text', { x: '₹000\n₹000\n₹000\n₹000', lh: 2.2, al: 'right', fw: 600 })])] }] }],
  ['empty', 'Two empty columns', { rows: [{ c: [C(1, []), C(1, [])] }] }],
]);

/* ── a free canvas ──────────────────────────────────────────────────────── */
const T = (p, d, m, o) => ({ p, d, m, ...o });
export const FREE_STARTS = Object.freeze([
  ['poster', 'Poster', { h: 600, ph: 560, b: { w: 'full', pt: 0, pb: 0 }, th: [T('photo', [480, 0, 720, 600], [0, 0, 390, 330], { src: 'cover', k: 'none' }), T('shape', [70, 80, 560, 440], [20, 250, 350, 290], { k: 'box', f: 'main', rd: 0 }), T('head', [120, 140, 470, 0], [44, 280, 302, 0], { t: 'The new ones are here', fs: 62, pf: 36, c: 'on' }), T('text', [120, 320, 420, 0], [44, 376, 302, 0], { x: 'One line about what came in, and why it is worth a look.', fs: 19, pf: 16, c: 'on' }), T('btn', [120, 412, 230, 56], [44, 464, 210, 50], { f: 'on' })] }],
  ['photos', 'Photos over each other', { h: 640, ph: 620, tone: 'soft', th: [T('photo', [60, 60, 330, 430], [20, 30, 190, 240], { src: 'p1', sd: 'soft' }), T('photo', [320, 210, 300, 380], [176, 120, 194, 250], { src: 'p2', bd: 10, bc: 'page', rd: 0, r: 3 }), T('photo', [880, 60, 270, 270], [230, 30, 130, 130], { src: 'p3', k: 'circle' }), T('head', [680, 340, 480, 0], [20, 396, 350, 0], { t: 'Picked from our newest', fs: 52, pf: 34 }), T('text', [680, 480, 430, 0], [20, 486, 350, 0], { x: 'Say in one or two lines who made them.', fs: 18, pf: 16 }), T('btn', [680, 550, 220, 52], [20, 548, 210, 48], { t: 'See them all' })] }],
  ['prices', 'Prices on a photo', { h: 620, ph: 480, b: { w: 'full', pt: 0, pb: 0 }, th: [T('photo', [0, 0, 1200, 620], [0, 0, 390, 480], { src: 'cover', k: 'none' }), T('product', [180, 360, 260, 0], [16, 96, 230, 0], { q: 'p1', k: 'tag' }), T('product', [520, 150, 260, 0], [140, 236, 230, 0], { q: 'p2', k: 'tag' }), T('product', [830, 410, 260, 0], [36, 372, 230, 0], { q: 'p3', k: 'tag' })] }],
  ['star', 'A star for a sale', { h: 480, ph: 560, tone: 'brand', th: [T('shape', [740, 30, 420, 420], [55, 16, 280, 280], { k: 'burst', f: 'second', an: 'turn' }), T('photo', [815, 105, 270, 270], [105, 66, 180, 180], { src: 'p1', k: 'circle' }), T('head', [60, 110, 620, 0], [20, 316, 350, 0], { t: 'The big sale is on', fs: 76, pf: 44 }), T('clock', [60, 310, 420, 0], [20, 424, 340, 0], {}), T('btn', [500, 330, 200, 54], [20, 496, 200, 48], { t: 'See the offers', to: 'offers' })] }],
  ['arch', 'Huge letters and an arch', { h: 620, ph: 560, th: [T('head', [0, 30, 1200, 0], [0, 24, 390, 0], { t: 'Handmade', fs: 210, pf: 74, al: 'center', lh: 1 }), T('photo', [420, 120, 360, 470], [85, 74, 220, 290], { src: 'p1', k: 'arch' }), T('text', [70, 400, 290, 0], [20, 382, 350, 0], { x: 'Cut, sewn and checked in our own workshop.', fs: 20, pf: 17 }), T('product', [850, 380, 280, 0], [20, 452, 300, 0], { q: 'p1', k: 'tag' })] }],
  ['empty', 'An empty canvas', { h: 560, ph: 560, th: [] }],
]);

/* ── popups ─────────────────────────────────────────────────────────────── */
export const POP_STARTS = Object.freeze([
  ['code', 'A code to take', { name: 'A code', tone: 'soft', al: 'center', bl: [P('icon', { i: 'gift' }), P('head', { t: 'A little less for you', fs: 32 }), P('text', { x: 'Take this code. It is used by itself in your order.' }), P('code'), P('btn', { k: 'wide' })] }],
  ['wish', 'A festival wish', { name: 'Festival wish', src: 'cover', sp: 'behind', al: 'center', when: '', s: 2, pd: 48, bl: [P('head', { t: 'Shubh Deepavali', fs: 44 }), P('text', { x: 'From all of us to you and your family.' }), P('btn', { t: 'See the offers', to: 'offers' })] }],
  ['new', 'Something new', { name: 'Something new', w: 720, src: 'p1', sp: 'left', bl: [P('head', { t: 'This one is new', fs: 36 }), P('text', { x: 'Say in a line why you like it.' }), P('product', { q: 'p1', k: 'row' }), P('btn', { k: 'word' })] }],
  ['talk', 'A question? Write to us', { name: 'Write to us', at: 'corner', w: 340, when: 'half', bl: [P('head', { t: 'Any question?', fs: 24 }), P('text', { x: 'We answer on WhatsApp, usually within an hour.' }), P('btn', { t: 'Write to us', to: 'whatsapp', k: 'green' })] }],
  ['leave', 'Before somebody leaves', { name: 'Before leaving', when: 'leave', tone: 'brand', al: 'center', bl: [P('head', { t: 'Wait, look at these first', fs: 34 }), P('product', { q: 'save' }), P('btn', { t: 'See the offers', to: 'offers', k: 'wide' })] }],
  ['side', 'A button at the side', { name: 'Size guide', when: 'tap', bt: 'Which size?', i: 'shirt', at: 'left', w: 420, bl: [P('head', { t: 'How to choose your size', fs: 28 }), P('list', { x: 'Measure a piece that fits you well\nBetween two sizes? Take the bigger one\nNot sure? Ask us on WhatsApp' }), P('btn', { t: 'Ask us', to: 'whatsapp', k: 'green' })] }],
  ['empty', 'An empty popup', { bl: [] }],
]);

/* ── banners ────────────────────────────────────────────────────────────── */
export const BAR_STARTS = Object.freeze([
  ['line', 'One line', { x: 'Write one short line here', i: 'spark' }], ['sale', 'A sale, with the time left', { x: 'The sale ends soon', go: 'See the offers', goTo: 'offers', clock: true, tone: 'dark' }], ['move', 'Words that move', { k: 'move', i: 'star', x: 'New things every week\nAsk us on WhatsApp\nPacked with care', tone: 'accent' }],
  ['large', 'Large, on a photo', { x: 'A wish for the festival', z: 'l', src: 'cover', go: 'See all', at: 'under' }], ['foot', 'At the foot of the screen', { x: 'Questions? We are here.', go: 'WhatsApp', goTo: 'whatsapp', at: 'foot' }],
]);

/* ── widgets ────────────────────────────────────────────────────────────── */
const sec = (list, id) => list.find(([k]) => k === id)[2];
/** [id, name, what it is, the design] for each place a widget can stand. */
export const WIDGET_STARTS = Object.freeze({
  page: [
    ['empty', 'Two empty columns', 'Build all of it yourself', { top: [{ t: 'cols', ...sec(COL_STARTS, 'empty') }] }],
    ['canvas', 'An empty canvas', 'Everything where you want it', { top: [{ t: 'free', ...sec(FREE_STARTS, 'empty') }] }],
    ['promises', 'Three promises', 'The owner writes their own', { top: [{ t: 'cols', rows: [{ g: 20, c: ['truck', 'hand', 'chat'].map((i, n) => C(1, [P('icon', { i }), P('head', { t: ['Comes to your door', 'Checked by hand', 'Ask us anything'][n], fs: 22, pf: 20, ask: `Promise ${n + 1}`, id: `a${n * 2 + 1}` }), P('text', { x: ['We pack it the same day.', 'Every piece, before it leaves us.', 'We answer on WhatsApp.'][n], ask: `A little more about promise ${n + 1}`, id: `a${n * 2 + 2}` })], { f: 'soft', pd: 26, g: 10 })) }] }] }],
    ['people', 'Meet the maker', 'A photo, a name and some lines', { top: [{ t: 'cols', rows: [{ g: 48, c: [C(1, [P('photo', { src: 'cover', k: 'arch', ask: 'A photo of you', id: 'a1' })]), C(1, [P('head', { t: 'The person behind it', fs: 42, ask: 'Your name', id: 'a2' }), P('text', { x: 'Since when, where, and why you do this.', ask: 'Some lines about you', id: 'a3' }), P('btn', { t: 'Write to us', to: 'whatsapp', k: 'green' })], { va: 'middle' })] }] }] }],
    ['tags', 'Prices on a photo', 'The owner chooses photo and products', { top: [{ t: 'free', ...sec(FREE_STARTS, 'prices'), th: sec(FREE_STARTS, 'prices').th.map((x, i) => ({ ...x, ask: ['The photo', 'First product', 'Second product', 'Third product'][i], id: `a${i + 1}` })) }] }],
  ],
  product: [
    ['empty', 'Empty', 'Build all of it yourself', { top: [{ t: 'cols', rows: [{ c: [C(1, [])] }] }] }],
    ['care', 'How to keep it well', 'A small list under the button', { top: [{ t: 'cols', rows: [{ c: [C(1, [P('head', { t: 'How to keep it well', fs: 20, pf: 19 }), P('list', { x: 'Wash it cold\nDry it in the shade\nIron it inside out', i: 'leaf', ask: 'How to keep it, one thing in each line', id: 'a1' })], { f: 'soft', pd: 20, g: 10 })] }] }] }],
    ['promise', 'Our promise', 'Three icons under the button', { top: [{ t: 'cols', rows: [{ ph: 'keep', g: 10, c: ['shield', 'back', 'chat'].map((i, n) => C(1, [P('icon', { i, al: 'center', fs: 28 }), P('text', { x: ['Checked before packing', 'Exchange in 7 days', 'Help on WhatsApp'][n], al: 'center', fs: 14, pf: 14, ask: `Promise ${n + 1}`, id: `a${n + 1}` })], { g: 6 })) }] }] }],
  ],
  pop: POP_STARTS.map(([id, name, o]) => [id, name, '', { po: [o] }]),
  bar: BAR_STARTS.map(([id, name, o]) => [id, name, '', { ba: [o] }]),
});
// A popup or a banner that is sold to many shops: its owner writes the words.
const ASKED = { head: 'The big line', text: 'The words under it', list: 'The list', photo: 'The photo', product: 'The product', clock: 'The last day' };
const asking = (wid, d) => (wid === 'bar' ? { ba: d.ba.map((o) => ({ ...o, ask: 'The words', id: 'a1' })) } : wid === 'pop' ? { po: d.po.map((p) => { const seen = new Set(); return { ...p, bl: p.bl.map((x, i) => { if (!ASKED[x.p] || seen.has(x.p)) return x; seen.add(x.p); return { ...x, ask: ASKED[x.p], id: `a${i + 1}` }; }) }; }) } : d);
/** A whole design for a new widget. */
export const widgetFrom = (wid, id, fits) => cleanWidget({ wid, fits, days: wid === 'bar' || id === 'wish', ...asking(wid, WIDGET_STARTS[wid].find(([k]) => k === id)[3]) });
/** A ready section with columns or a canvas, to put on the page. */
export const sectionFrom = (t, id) => cleanSection({ t, ...(t === 'cols' ? COL_STARTS : FREE_STARTS).find(([k]) => k === id)[2] });
export const popFrom = (id) => cleanPop(POP_STARTS.find(([k]) => k === id)[2]);
