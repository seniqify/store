/**
 * Designs for the page of a product, sold on their own in the App store: with any theme,
 * or with none (then in the shop's own colour). Each is made of the pieces PocketLink
 * Studio has for that page (design.mjs, `pp`), with sections under it (`un`).
 *
 * In the App store they are widgets (apps.mjs): config.apps['page-…'] = { on, at }. One
 * page can only look one way, so the one put on last is the one customers see.
 *
 * Every design has to be good with ONE photo and no reviews, because most shops start so:
 * what a product does not have is simply not there. Pure: no React, no network.
 */
import { cleanDesign } from './design.mjs';

const P = (p, o) => ({ p, ...o });
/** `f`: the letters for a shop without a theme: [headings, words, how heavy, how large]. A theme brings its own. */
const page = (id, name, f, line, about, gives, pp, un) => Object.freeze({ id: `page-${id}`, name, f, line, about, gives: Object.freeze(gives), pp, un });
const one = (photos, words, under, o) => ({ ...o, rows: [{ z: [photos, words, under] }] });

export const PAGES = Object.freeze([
  page('lookbook', 'Lookbook', ['Hanken Grotesk', 'Hanken Grotesk', 600, 1], 'The photo fills the screen',
    'The photo fills the whole screen of the phone, and the words rise over it like a sheet of paper. On a computer the photo takes its whole side, from edge to edge.',
    ['Photos from edge to edge', 'Words that rise over the photo', 'More photos between the words', 'Your other products below'],
    one([P('pics')], [P('title', { z: 'xl' }), P('price', { z: 'l' }), P('sold'), P('opts'), P('buy', { k: 'two' }), P('comes'), P('about', { k: 'fold' }), P('attrs', { k: 'chips' }), P('ask')], [P('shots', { k: 'two', n: 5 }), P('said')], { lay: 'rise', w: 58 }),
    [{ t: 'rail', title: 'See these too' }]),
  page('gallery', 'Gallery', ['Figtree', 'Figtree', 600, 0.98], 'Every photo large, the words stay beside them',
    'All your photos stand large, one after the other. While the customer looks through them the name, the price and the button stay where they are.',
    ['All photos large, none hidden', 'The button never leaves the screen', 'Sizes and colours with their prices', 'Delivery and payment beside the button'],
    one([P('pics', { k: 'grid', sh: '4/5' })], [P('kind', { c: 'soft' }), P('title', { z: 'l' }), P('rate'), P('price', { z: 'l' }), P('opts', { k: 'boxes' }), P('buy', { k: 'price' }), P('comes', { bx: 'soft' }), P('about'), P('attrs', { k: 'table' }), P('ask')], [P('said')], { w: 60, g: 22 }),
    [{ t: 'rail', title: 'You may also like' }]),
  page('story', 'Story', ['Newsreader', 'Figtree', 500, 1.12], 'Read like a page in a magazine',
    'The name first, in large letters, then the photo, then your words, then the button. For things with something to tell: handmade, home-made, made to order.',
    ['The name in large letters', 'Your own words before the price', 'Photos between the words', 'Price and button always at the bottom'],
    one([P('kind', { c: 'main' }), P('title', { z: 'xl' }), P('pics', { k: 'one', sh: '4/3' })], [P('about', { t: 'The story' }), P('shots', { k: 'two', n: 4 }), P('price', { z: 'xl' }), P('opts', { k: 'boxes' }), P('buy', { k: 'price' }), P('comes', { bx: 'soft' }), P('attrs', { k: 'table' }), P('ask')], [P('said')], { lay: 'one', bar: 'all', tb: 'none' }),
    [{ t: 'rail', title: 'More like this' }]),
  page('spec', 'Details', ['Albert Sans', 'Albert Sans', 700, 0.94], 'Everything to know, in one look',
    'For things people compare: a soft light from your photo, the price in its own box, every choice with its price, and the details in a clear table.',
    ['The details in a clear table', 'Every choice with its own price', 'A soft light from your own photo', 'Questions and answers below'],
    one([P('pics', { k: 'thumbs', sh: '1/1' })], [P('title', { z: 'l' }), P('rate'), P('price', { z: 'xl', bx: 'soft' }), P('opts', { k: 'boxes' }), P('buy', { k: 'two' }), P('comes', { bx: 'soft' }), P('attrs', { k: 'table' }), P('about'), P('ask')], [P('shots', { k: 'two', n: 4 }), P('said')], { w: 52, g: 20, amb: true }),
    [{ t: 'questions' }, { t: 'rail', title: 'People also look at' }]),
  page('trust', 'Trust', ['Figtree', 'Figtree', 700, 0.94], 'What makes a buyer sure, beside the button',
    'For a shop that new customers do not know yet: how many bought it, what buyers say, how it is delivered and how it is paid, all near the button.',
    ['Real reviews beside the photo', 'How many people bought it', 'How to order, in three steps', 'A way to ask you on WhatsApp'],
    one([P('pics', { k: 'side', sh: '1/1' }), P('said', { n: 4 })], [P('title', { z: 'l' }), P('rate'), P('sold'), P('price', { z: 'l' }), P('opts'), P('buy', { k: 'two' }), P('comes', { bx: 'soft' }), P('ask'), P('about'), P('attrs')], [], { w: 52, g: 18 }),
    [{ t: 'steps' }, { t: 'rail', title: 'Others also bought' }, { t: 'ask' }]),
]);

const ANY = { br: '#111111', ac: '#111111', bg: '#ffffff', sf: '#ffffff', ink: '#111111' };   // a design needs colours; the page takes those of the shop
const BY_ID = Object.fromEntries(PAGES.map((p) => { const k = cleanDesign({ c: ANY, pp: p.pp, un: p.un }); return [p.id, Object.freeze({ pp: k.pp, un: k.un })]; }));
const spec = (n, w) => `${n.replace(/ /g, '+')}:wght@${[...new Set([400, 500, 600, 700, w])].sort().join(';')}`;
/** A look with this page for its products. `plain`: the shop wears no theme, so the page brings its letters. */
export function withPage(look, id, plain = false) {
  const p = PAGES.find((x) => x.id === id); if (!p) return look; const [fh, fb, hw, hs] = p.f;
  return { ...look, ...BY_ID[id], ...(plain ? { fh, fb, hw, hs, fill: true, font: [spec(fh, hw), ...(fb === fh ? [] : [spec(fb, 600)])].join('&family=') } : {}) };
}
