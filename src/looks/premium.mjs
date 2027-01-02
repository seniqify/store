/**
 * The premium themes of the App store. Each is a whole shop: its own header, top,
 * sections, cart, footer and page of a product, made with the same pieces PocketLink
 * Studio has (design.mjs), so the team can open one there and change it.
 *
 * Every theme has one thing people remember, and the rest stays quiet round it:
 *   dibbi   the box a jeweller gives, the shop's name in foil inside the lid
 *   pallu   a hanging pallu with its woven border and tassels
 *   attar   the product inside a perfume bottle, in warm mist
 *   kaanch  frosted glass, lit by the product's own photo
 *   jaali   sunlight through a carved stone screen, on a wall with frames
 *   ramp    one product after the other on coloured paper, like a stage
 *
 * Nothing is invented here either: names, photos, prices and facts are the shop's.
 * Pure: no React, no network.
 */
const ph = (p, o) => ({ p, on: 'ph', ...o }); const dk = (p, o) => ({ p, on: 'dk', ...o }); const P = (p, o) => ({ p, ...o });
const one = (...z) => ({ rows: [{ z }] });
const LATIN = 'wght@400;500;600;700';

/** [id, name, for whom, in one line, about it, what it gives, which shops it suits, its design]. */
export const PREMIUM = Object.freeze([
  ['dibbi', 'Dibbi', 'Jewellery and gifts', 'A velvet box with your name in foil',
    'Your best piece lies in a velvet box that opens when the page does, with your shop’s name in gold foil inside the lid. Below it a jeweller’s tray with a place for every piece.',
    ['A velvet box that opens, with your name in the lid', 'A jeweller’s tray with your pieces', 'Its own product page, cart and footer', 'Photos in a fine frame, like prints'],
    /jewel|bangle|ring|necklace|earring|kundan|silver|gold|imitation|bridal|gift|watch|antique/i, {
      c: { br: '#6d1127', ac: '#cf9f80', bg: '#f8f7f9', sf: '#e9e5ea', ink: '#2c0f18' }, fh: 'Cormorant Garamond', fb: 'Hanken Grotesk', hw: 600, hs: 1.24, font: `Cormorant+Garamond:wght@500;600;700&family=Hanken+Grotesk:${LATIN}`,
      r: 8, rb: 4, fill: true, ratio: '4/5', align: 'center', card: 'mat', heads: 'centre', chips: 'quiet',
      hero: { t: 'jewel', go: 'See the collection' }, top: [{ t: 'tray', tone: 'soft' }, 'arches', { t: 'star', tone: 'brand' }], after: ['reviews', 'facts', 'visit'],
      header: 'own', hd: { st: 'last', rows: [{ z: [[], [P('offer'), P('fact', { on: 'dk' })], []], tone: 'brand', h: 38 }, { z: [[ph('burger'), dk('menu', { n: 4 })], [ph('name', { k: 'words' }), dk('name', { z: 'l' })], [P('find'), dk('wa'), P('cart')]], h: 84 }] },
      footer: 'own', ft: { rows: [{ tone: 'brand', h: 90, al: 'center', z: [[P('name', { z: 'xl', k: 'words' }), P('tagline')]] }, { tone: 'brand', z: [[P('address')], [P('hours')], [P('menu', { n: 5 })], [P('wa'), P('call'), P('stars')]] }] },
      ct: { ...one([P('head', { t: 'Your jewel box' }), P('free')], [P('lines', { k: 'big' }), P('more', { n: 4, t: 'Goes well with it' })], [P('sum', { k: 'short' }), P('saved'), P('pay', { k: 'total' })]), ht: 'brand', et: 'soft', w: 430, r: 0 },
      pp: { ...one([P('pics', { k: 'thumbs', sh: '4/5' })], [P('kind', { c: 'soft' }), P('title', { z: 'l' }), P('rate'), P('price', { z: 'l' }), P('line'), P('opts'), P('buy', { k: 'two' }), P('comes', { bx: 'soft', mt: 6 }), P('about'), P('attrs', { k: 'table' }), P('ask')], [P('shots', { k: 'two', n: 3 }), P('said')]), w: 54, g: 20, bar: '' },
      un: [{ t: 'tray', title: 'More from the tray', n: 8 }],
    }],
  ['pallu', 'Pallu', 'Sarees and bridal wear', 'A hanging pallu with a zari border',
    'Your best photo hangs like a pallu in a showroom, with a woven border, tassels and folds in the cloth. Peacock blue and copper zari run through the whole page.',
    ['Your photo as a hanging pallu', 'A woven zari border between the parts', 'Its own product page, cart and footer', 'Your two biggest categories in large photos'],
    /saree|sari|silk|lehenga|bridal|ethnic|dupatta|blouse|paithani|kurti|handloom|boutique|textile/i, {
      c: { br: '#0c4f58', ac: '#cd8b4f', bg: '#fbfcfd', sf: '#e5eff0', ink: '#08292e' }, fh: 'Yeseva One', fb: 'Mukta', hw: 400, hs: 1, font: `Yeseva+One&family=Mukta:${LATIN}`,
      r: 2, rb: 2, fill: true, ratio: '3/4', align: 'left', card: 'ink', gap: 'airy', heads: '',
      hero: { t: 'pallu', tone: 'brand', go: 'See the collection' }, top: [{ t: 'line', k: 'zari' }, 'pair', 'loved', { t: 'band', title: 'Everything we have, in one place', go: 'See everything' }], after: ['seen', 'reviews', 'facts', 'visit'],
      header: 'own', hd: { rows: [{ z: [[ph('burger'), ph('name', { k: 'words' }), dk('name', { z: 'l', k: 'words' })], [dk('menu', { n: 4 })], [P('find'), dk('wa'), P('cart')]], tone: 'brand', h: 78 }] },
      footer: 'own', ft: { rows: [{ tone: 'brand', h: 110, z: [[P('name', { z: 'xl', k: 'words' }), P('tagline'), P('stars')], [P('menu', { n: 6 })], [P('address'), P('wa'), P('call')]] }, { tone: 'brand', z: [[P('pays')]] }] },
      ct: { ...one([P('head'), P('free')], [P('lines', { k: 'big' }), P('eta'), P('more', { n: 4 })], [P('sum'), P('pay', { k: 'total' }), P('keep')]), ht: 'brand', w: 430, r: 0 },
      pp: { ...one([P('pics', { k: 'grid', sh: '3/4' })], [P('title', { z: 'xl' }), P('price', { z: 'l' }), P('sold'), P('opts'), P('buy', { k: 'price' }), P('ask'), P('comes'), P('about', { k: 'fold' }), P('attrs', { k: 'table' }), P('rate')], [P('said')]), lay: 'rise', w: 58, g: 18 },
      un: [{ t: 'line', k: 'zari' }, { t: 'rail', title: 'Drape these next' }, 'facts'],
    }],
  ['attar', 'Attar', 'Perfume, beauty and watches', 'Your product inside a perfume bottle',
    'A dark, warm page with a soft amber mist. Your best product stands inside a glass bottle, and everything else is quiet, like a counter in the evening.',
    ['Your photo inside a glass bottle', 'Amber mist that hardly moves', 'Dark pages all the way to the order', 'Its own product page, cart and footer'],
    /perfume|attar|ittar|fragrance|cosmetic|beauty|skin|makeup|watch|candle|luxury|incense|agarbatti|oil/i, {
      c: { br: '#eabb73', ac: '#d98468', bg: '#261613', sf: '#36211c', ink: '#f8eee2' }, dark: true, fh: 'Italiana', fb: 'Karla', hw: 400, hs: 1.26, font: `Italiana&family=Karla:${LATIN}`,
      r: 18, rb: 99, fill: true, ratio: '4/5', align: 'center', card: 'tint', heads: 'centre', chips: 'quiet',
      hero: { t: 'bottle', go: 'See everything' }, top: ['loved', { t: 'star', tone: 'soft' }, 'strip'], after: ['reviews', 'facts', 'ask'],
      header: 'own', hd: { fl: true, rows: [{ z: [[P('burger')], [ph('name', { k: 'words' }), dk('name', { z: 'l', k: 'words' })], [P('find'), P('cart')]], h: 68 }] },
      footer: 'own', ft: { rows: [{ h: 120, al: 'center', z: [[P('name', { z: 'xl', k: 'words' }), P('tagline'), P('stars'), P('wa', { k: 'button' })]] }, { ln: true, z: [[P('address')], [P('menu', { n: 5 })], [P('call'), P('pays')]] }] },
      ct: { ...one([P('head')], [P('lines', { k: 'big' }), P('free'), P('more', { n: 4 })], [P('sum', { k: 'short' }), P('pay', { k: 'total' })]), et: 'soft', w: 420, r: 26, at: '' },
      pp: { ...one([P('pics', { k: '', sh: '4/5' })], [P('kind', { c: 'main' }), P('title', { z: 'xl' }), P('price', { z: 'l' }), P('opts', { k: 'boxes' }), P('buy', { k: 'price' }), P('rate'), P('comes', { bx: 'soft' }), P('about'), P('attrs', { k: 'chips' }), P('ask')], [P('shots', { k: 'row', n: 5 }), P('said')]), w: 50, g: 20, amb: true },
      un: [{ t: 'rail', title: 'Also in the cabinet' }],
    }],
  ['kaanch', 'Kaanch', 'Electronics, mobiles and glassware', 'Frosted glass, lit by your photo',
    'The light of your own photo shines through frosted glass, so the page takes the colour of what you sell. Below it a wall of glass tiles with your best seller, your biggest saving and your delivery.',
    ['Glass that takes the colour of your photo', 'A wall of tiles: best seller, saving, delivery', 'A header that floats over the page', 'Its own product page, cart and footer'],
    /electr|mobile|gadget|phone|headphone|laptop|camera|appliance|smart|computer|glass|crockery|speaker|accessor/i, {
      c: { br: '#173a8a', ac: '#ffb35c', bg: '#f6f8fc', sf: '#e2e9f6', ink: '#0c1a3a' }, fh: 'Bricolage Grotesque', fb: 'Albert Sans', hw: 600, hs: 1, font: `Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700&family=Albert+Sans:${LATIN}`,
      r: 26, rb: 99, fill: true, ratio: '1/1', align: 'left', card: 'panel', heads: 'tight',
      hero: { t: 'glass', go: 'See everything' }, top: [{ t: 'bento' }, 'rail', 'deals'], after: ['questions', 'reviews', 'ask'],
      header: 'own', hd: { fl: true, rows: [{ z: [[P('name')], [dk('menu', { n: 4 })], [P('find'), P('cart', { k: 'pill' })]], h: 64 }] },
      footer: 'own', ft: { rows: [{ tone: 'soft', h: 100, z: [[P('name', { z: 'l' }), P('tagline'), P('stars')], [P('menu', { n: 6 })], [P('address'), P('hours')], [P('wa', { k: 'button' }), P('call'), P('pays')]] }] },
      ct: { ...one([P('head'), P('free')], [P('lines', { k: 'big' }), P('eta'), P('more', { n: 4 })], [P('saved'), P('sum'), P('pay', { k: 'total' })]), et: 'soft', w: 430, r: 28 },
      pp: { ...one([P('pics', { k: 'thumbs', sh: '1/1' })], [P('title', { z: 'l' }), P('rate'), P('price', { z: 'l', bx: 'soft' }), P('opts', { k: 'boxes' }), P('buy', { k: 'two' }), P('comes', { bx: 'soft' }), P('attrs', { k: 'table' }), P('about', { k: 'fold' }), P('ask')], [P('shots', { k: 'two', n: 5 }), P('said')]), w: 54, g: 18, amb: true },
      un: [{ t: 'deals', title: 'Lower prices now' }, 'facts'],
    }],
  ['jaali', 'Jaali', 'Home, decor and furniture', 'Sunlight through a carved screen',
    'Morning light falls through a carved jaali on the wall where your photo hangs, and moves as slowly as the sun does. Your products stand on a wooden shelf below.',
    ['Your photo framed on a sunlit wall', 'A wooden shelf with your products', 'Light that moves as slowly as the sun', 'Its own product page, cart and footer'],
    /home|decor|furnitur|lamp|light|bed|curtain|pottery|ceramic|art|wood|brass|plant|textile|linen|towel|kitchen/i, {
      c: { br: '#74502c', ac: '#dba74c', bg: '#fbfafc', sf: '#dcd6e2', ink: '#2a2236' }, fh: 'Marcellus', fb: 'Mulish', hw: 400, hs: 1.06, font: `Marcellus&family=Mulish:${LATIN}`,
      r: 3, rb: 3, fill: true, ratio: '4/5', align: 'left', card: 'hair', heads: 'line', gap: 'airy',
      hero: { t: 'jaali', go: 'Come in' }, top: [{ t: 'shelf', tone: 'soft' }, 'pair', 'loved'], after: ['facts', 'reviews', 'visit'],
      header: 'own', hd: { rows: [{ z: [[ph('burger'), ph('name', { k: 'words' }), dk('name', { k: 'words', z: 'l' })], [dk('menu', { n: 4 })], [P('find'), dk('wa'), P('cart', { k: '' })]], h: 78, tone: 'soft' }] },
      footer: 'own', ft: { rows: [{ tone: 'soft', h: 110, z: [[P('name', { z: 'l', k: 'words' }), P('tagline'), P('stars')], [P('menu', { n: 6 })], [P('address'), P('hours')], [P('wa'), P('call')]] }, { tone: 'soft', z: [[P('big')]], full: true }] },
      ct: { ...one([P('head'), P('free')], [P('lines', { k: 'big' }), P('more', { n: 4, t: 'Stands well beside it' })], [P('sum'), P('eta'), P('pay', { k: 'total' })]), et: 'soft', w: 430, r: 0 },
      pp: { ...one([P('pics', { k: 'side', sh: '4/5' })], [P('kind', { c: 'soft' }), P('title', { z: 'xl' }), P('price', { z: 'l' }), P('about'), P('opts'), P('buy', { k: 'price' }), P('comes'), P('line'), P('attrs', { k: 'table' }), P('rate'), P('ask')], [P('shots', { k: 'two', n: 5 }), P('said')]), w: 58, g: 20 },
      un: [{ t: 'shelf', title: 'On the same shelf', tone: 'soft' }],
    }],
  ['ramp', 'Ramp', 'Shoes, bags and fashion', 'One piece at a time, on coloured paper',
    'Your products walk in one by one on large sheets of calm coloured paper, like a shoot in a studio. Swipe, and the next one steps forward.',
    ['Your products on a stage, to swipe', 'Every photo on its own coloured paper', 'Wide, modern letters', 'Its own product page, cart and footer'],
    /shoe|foot|sneaker|sandal|bag|fashion|cloth|wear|shirt|dress|kids|toy|cap|sport|street|youth|chappal/i, {
      c: { br: '#24304d', ac: '#ef8a62', bg: '#ffffff', sf: '#eef0f5', ink: '#171d30' }, fh: 'Syne', fb: 'Albert Sans', hw: 700, hs: 0.98, font: `Syne:wght@600;700;800&family=Albert+Sans:${LATIN}`,
      r: 24, rb: 99, fill: true, ratio: '4/5', align: 'left', card: 'paper', heads: 'tight', gap: '',
      hero: { t: 'stage', go: 'See everything' }, top: ['loved', 'tiles', { t: 'star', tone: 'brand' }], after: ['seen', 'reviews', 'facts', 'ask'],
      header: 'own', hd: { rows: [{ z: [[P('burger'), dk('menu', { n: 3 })], [ph('name', { k: 'words' }), dk('name', { k: 'words', z: 'l' })], [P('find'), P('cart')]], h: 72 }] },
      footer: 'own', ft: { rows: [{ tone: 'brand', h: 110, z: [[P('tagline', { z: 'l' }), P('wa', { k: 'button' })], [P('menu', { n: 6 })], [P('address'), P('call'), P('stars')]] }, { tone: 'brand', full: true, z: [[P('big')]] }] },
      ct: { ...one([P('head', { t: 'Your bag' }), P('free')], [P('lines', { k: 'big' }), P('more', { n: 4 })], [P('sum', { k: 'short' }), P('saved'), P('pay', { k: 'total' })]), w: 420, r: 28, et: 'soft' },
      pp: { ...one([P('pics', { k: 'grid', sh: '4/5' })], [P('title', { z: 'xl' }), P('price', { z: 'l', k: 'line' }), P('rate'), P('opts', { k: '' }), P('buy', { k: 'two', f: 'dark' }), P('comes'), P('about', { k: 'fold' }), P('attrs', { k: 'chips' }), P('ask')], [P('said')]), lay: 'rise', w: 60, g: 18 },
      un: [{ t: 'rail', title: 'Walk in with these' }, 'ticker'],
    }],
]);
