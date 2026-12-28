// The parts of the business pages a visitor can try: buy something and watch the
// owner's phone, order food and watch the kitchen, book a room and watch the
// keys, pick a time and watch the day. PURE: state in, HTML out. The build draws
// the first state into the page (so it reads before any script runs) and
// business.js draws the next ones in the browser with the same functions. The
// words are in play-text.mjs; the state knows its language (x.l: 'en' or 'mr').
//
// Every shop, guest, price and order here is made up. Each step shows something
// PocketLink does today; keep it that way.
import { wordsIn, fill } from './play-text.mjs';

const DIR = '/site/business/';
export const rs = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const pic = (name, alt = '', cls = '') => `<img src="${DIR}${name}.webp" alt="${alt}"${cls ? ` class="${cls}"` : ''} loading="lazy" decoding="async">`;
const PATHS = {
  tick: 'M5 12l5 5L20 7',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a2 2 0 0 0 3.400 0',
  shop: 'M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6',
};
const mark = (k, size, w = 2) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
export const tick = (size = 17) => mark('tick', size, 3);

/** A notification on the owner's phone. */
export const note = (a, b) => `<div class="nt pop"><i>${mark('bell', 17)}</i><span><b>${a}</b>${b}</span></div>`;
const done = (title, text) => `<div class="done pop"><i>${tick(34)}</i><h3>${title}</h3><p>${text}</p></div>`;
/** '1 item' or '3 items'. */
const some = ([one, many], n) => (n === 1 ? one : fill(many, { n }));
/** "+ Add", or minus / number / plus once something is in. */
const stepper = (w, attr, i, n, name) => (n
  ? `<div class="qty"><button type="button" data-${attr}="${i},-1" aria-label="${w.less}">−</button><span>${n}</span><button type="button" data-${attr}="${i},1" aria-label="${w.more}">+</button></div>`
  : `<button class="add" type="button" data-${attr}="${i},1" aria-label="${fill(w.put, { name })}">${w.add}</button>`);
const basket = (n, what, sum, name, button, hint) => (n ? `<span>${what}, ${rs(sum)}</span><button type="button" data-${name}>${button}</button>` : hint);

// ── Home: one tap, both sides ───────────────────────────────────────────────
// The words are in home-text.mjs (English and Marathi); this is the rest.
export const DEMO = [
  { b: '#15803d', img: 'c-kundan', sum: 1349 }, { b: '#c2410c', img: 'd-dosa', cover: true, sum: 120 },
  { b: '#1e3a8a', img: 'r-dlx', cover: true, sum: 2800 }, { b: '#9d174d', img: 's-hair', cover: true, sum: 450 },
];
export const demoSteps = (d, s) => d.steps.map((x, i) => `<li class="${i < s ? 'ok' : i === s ? 'on' : ''}"><i>${i < s ? tick(15) : i + 1}</i>${x}</li>`).join('');
/** k: which of the four, d: its words, w: the words around them, s: step 0, 1 or 2. */
export function demoPhones(k, d, w, s) {
  const x = DEMO[k], paint = pic(x.img, '', x.cover ? 'cv' : ''), money = rs(x.sum);
  const theirs = s === 0
    ? `<div class="bigp">${pic(x.img, d.name, x.cover ? 'cv' : '')}</div><p class="t1">${d.name}</p><p class="t2">${money}</p><button class="do pulse" type="button" data-demo="1">${d.tap}</button>`
    : `<div class="bigp sm">${paint}</div>${s === 1 ? done(d.ok, d.ok2) : done(d.fin, d.fin2)}`;
  const mine = s === 0 ? `<div class="empty">${w.empty}</div>`
    : `${s === 1 ? note(d.head, d.who) : ''}<div class="oc${s === 1 ? ' hot' : ''}"><header><span>${d.head}</span><span>${money}</span></header><div class="th"><span>${paint}</span></div><span>${d.who}</span><span class="tg${s === 1 ? ' y' : ''}">${s === 1 ? d.tag : d.end}</span></div>${s === 1
      ? `<button class="do pulse" type="button" data-demo="2">${d.act}</button>`
      : `<div class="tot"><span>${w.today}</span><b>${money}</b></div><button class="do soft" type="button" data-demo="0">${w.again}</button>`}`;
  return `<div class="side1${s ? ' c0' : ''}"><p class="who1">${w.customer}</p><div class="handset hs" style="--b:${x.b}"><div class="scr"><div class="hd">${d.top}</div><div class="bd">${theirs}</div></div></div></div>
<div class="side1${s === 0 ? ' c0' : ''}"><p class="who1">${w.you}</p><div class="handset hs${s === 1 ? ' ring' : ''}" id="mine" style="--b:${x.b}"><div class="scr"><div class="hd">PocketLink<small>${s ? w.now : w.today}</small></div><div class="bd">${mine}</div></div></div></div>`;
}

// ── Shop: buy, and the owner's phone rings ──────────────────────────────────
// Names are in play-text.mjs. Items: [picture, price, old price, fills the box?]
export const TRADE = {
  jewellery: { c: '#9f1239', pic: 'c-kundan', items: [['c-kundan', 1349, 1599], ['c-adset', 1899, 2499], ['c-choker', 999, 1299], ['c-oxi', 249, 349], ['k-jhumka', 349, 499, 1], ['c-bangles', 299, 399]] },
  grocery: { c: '#15803d', pic: 'c-oil', items: [['c-bag', 249, 299], ['c-oil', 155, 175], ['c-atta', 52, 60], ['c-chilli', 85, 99], ['c-tea', 120, 140], ['k-rice', 129, 149, 1]] },
  electronics: { c: '#1d4ed8', pic: 'c-hphone', items: [['c-hphone', 1399, 2999], ['c-buds', 1199, 2499], ['c-fan', 1299, 1599], ['c-purifier', 8999, 12999], ['c-speaker', 899, 1399], ['c-phones', 1299, 1999]] },
  footwear: { c: '#c2410c', pic: 'c-shoe', items: [['c-shoe', 1299, 1999], ['c-wsandal', 599, 899], ['c-flip', 249, 399], ['c-heels', 899, 1299], ['c-brogue', 1449, 1999], ['c-sandal', 799, 999]] },
  home: { c: '#0f766e', pic: 'c-blanket', items: [['c-blanket', 799, 999], ['c-sheets', 849, 999], ['c-towel', 299, 449], ['k-chaddar', 549, 749, 1], ['k-bedsheet', 679, 799, 1], ['k-cushion', 349, 449, 1]] },
};
const OWN = 'My delivery boy';                          // the key; what is shown is `own` in play-text.mjs
export const COURIERS = [['Delhivery', 62], ['Shadowfax', 58], [OWN, 0]];
export const shopStart = (trade = 'jewellery', l = 'en') => ({ l, trade, cart: {}, at: 'open', sum: 0, n: 0 });
export const cartOf = (x) => Object.entries(x.cart).reduce((a, [i, q]) => ({ n: a.n + q, sum: a.sum + TRADE[x.trade].items[i][1] * q }), { n: 0, sum: 0 });
/** Add (+1) or take away (-1) one item of a basket. */
export const change = (cart, i, by) => { const n = (cart[i] || 0) + by, { [i]: _, ...rest } = cart; return n > 0 ? { ...rest, [i]: n } : rest; };
export const shopName = (x) => { const w = wordsIn(x.l).shop; return `<i>${mark('shop', 20)}</i><b>${w.trades[x.trade][1]}</b><span class="tg">${w.verified}</span>`; };
export const shelf = (x) => { const w = wordsIn(x.l), names = w.shop.trades[x.trade][2]; return TRADE[x.trade].items.map(([p, price, was, cover], i) => `<div class="pr"><div class="im">${pic(p, '', cover ? 'cv' : '')}</div><p class="t1">${names[i]}</p><p><b>${rs(price)}</b> <s>${rs(was)}</s></p>${stepper(w, 'q', i, x.cart[i], names[i])}</div>`).join(''); };
export const cart = (x) => { const c = cartOf(x), w = wordsIn(x.l).shop; return basket(c.n, some(w.items, c.n), c.sum, 'place', w.order, w.hint); };
/** The customer pressed "Place order": what the owner now sees. */
export const placed = (x) => ({ ...x, ...cartOf(x), at: 'new', cart: {}, bought: Object.keys(x.cart).slice(0, 4) });
export function ownerPhone(x) {
  const w = wordsIn(x.l).shop, T = TRADE[x.trade], items = some(w.items, x.n), open = x.at === 'open';
  const body = {
    open: () => `<div class="empty">${w.empty}</div>`,
    new: () => `${note(w.fresh, `${items}, ${rs(x.sum)}`)}<div class="oc hot"><header><span>${w.who}</span><span>${rs(x.sum)}</span></header><div class="th">${x.bought.map((i) => `<span>${pic(T.items[i][0], '', T.items[i][3] ? 'cv' : '')}</span>`).join('')}</div><span>${fill(w.paid, { items })}</span></div><button class="do pulse" type="button" data-shop="send">${w.send}</button>`,
    send: () => `<p class="t1">${w.which}</p><div class="cour pop">${COURIERS.map(([a, b]) => `<button type="button" data-courier="${a}">${a === OWN ? w.own : a}<b>${rs(b)}</b></button>`).join('')}</div>`,
    gone: () => `${x.by === OWN ? done(...w.out) : done(fill(w.booked[0], x), w.booked[1])}<button class="do soft" type="button" data-shop="open">${w.again}</button>`,
  }[x.at]();
  return `<div class="scr"><div class="hd">${w.trades[x.trade][1]}</div><div class="bd"><div class="tot"><span>${w.today}<br>${fill(w.orders, { n: open ? 3 : 4 })}</span><b>${rs(2847 + (open ? 0 : x.sum))}</b></div>${body}</div></div>`;
}

// ── Restaurant: the guest's phone, the kitchen, the tables ──────────────────
export const LANGS = ['English', 'मराठी', 'हिन्दी', 'ಕನ್ನಡ', 'తెలుగు', 'தமிழ்'];
export const DISHES = [
  { p: 'd-paneer', r: 240, veg: true, n: ['Paneer tikka', 'पनीर टिक्का', 'पनीर टिक्का', 'ಪನೀರ್ ಟಿಕ್ಕಾ', 'పనీర్ టిక్కా', 'பனீர் டிக்கா'] },
  { p: 'd-dosa', r: 120, veg: true, n: ['Masala dosa', 'मसाला डोसा', 'मसाला डोसा', 'ಮಸಾಲೆ ದೋಸೆ', 'మసాలా దోశ', 'மசாலா தோசை'] },
  { p: 'd-biryani', r: 180, veg: true, n: ['Veg biryani', 'व्हेज बिर्याणी', 'वेज बिरयानी', 'ವೆಜ್ ಬಿರಿಯಾನಿ', 'వెజ్ బిర్యానీ', 'வெஜ் பிரியாணி'] },
  { p: 'd-c65', r: 220, veg: false, n: ['Chicken 65', 'चिकन 65', 'चिकन 65', 'ಚಿಕನ್ 65', 'చికెన్ 65', 'சிக்கன் 65'] },
  { p: 'd-roti', r: 25, veg: true, n: ['Butter roti', 'बटर रोटी', 'बटर रोटी', 'ಬಟರ್ ರೋಟಿ', 'బటర్ రోటీ', 'பட்டர் ரொட்டி'] },
  { p: 'd-chaas', r: 40, veg: true, n: ['Buttermilk', 'ताक', 'छाछ', 'ಮಜ್ಜಿಗೆ', 'మజ్జిగ', 'மோர்'] },
];
/** What the restaurant calls a dish: its number in DISHES, or 'thali' / 'water'. */
const dish = (w, k) => DISHES[k]?.n[w.own] ?? w[k];
/** Where the food goes, as the kitchen writes it: "Table 4". */
export const place = (x) => wordsIn(x.l).food.where[x.to][1];
export function foodStart(l = 'en') {
  const w = wordsIn(l).food, slip = (id, to, how, q, k) => ({ id, to, say: w.where[how][2], q, n: dish(w, k) });
  return { l, to: 'table', lang: w.own, cart: {}, last: 3, told: '', table: 2, paid: [], slips: [slip(1, fill(w.table, { n: 7 }), 'table', 2, 4), slip(2, fill(w.token, { n: 11 }), 'take', 1, 0), slip(3, fill(w.table, { n: 2 }), 'table', 2, 'thali')] };
}
export const foodOf = (x) => Object.entries(x.cart).reduce((a, [i, q]) => ({ n: a.n + q, sum: a.sum + DISHES[i].r * q }), { n: 0, sum: 0 });
export const dishes = (x) => { const w = wordsIn(x.l); return DISHES.map((d, i) => `<div class="dish">${pic(d.p)}<div><p class="t1"><span class="veg${d.veg ? '' : ' n'}" role="img" aria-label="${w.food.veg[d.veg ? 0 : 1]}"></span>${d.n[x.lang]}</p><p><b>${rs(d.r)}</b></p></div>${stepper(w, 'dish', i, x.cart[i], dish(w.food, i))}</div>`).join(''); };
export const foodCart = (x) => { const c = foodOf(x), w = wordsIn(x.l).food; return basket(c.n, some(w.dishes, c.n), c.sum, 'cook', w.order, w.hint); };
/** The guest pressed "Order": every dish becomes its own slip. */
export function cooked(x) {
  let last = x.last;
  const w = wordsIn(x.l).food, [, to, say] = w.where[x.to];
  const fresh = Object.entries(x.cart).map(([i, q]) => ({ id: ++last, to, say, q, n: dish(w, i), fresh: true }));
  return { ...x, last, cart: {}, told: '', hint: fill(w.fresh, { to }), slips: [...x.slips.map((s) => ({ ...s, fresh: false })), ...fresh] };
}
export function ready(x, id) {
  const s = x.slips.find((y) => y.id === id);
  return s ? { ...x, told: fill(wordsIn(x.l).food.done, { ...s, dish: s.n }), slips: x.slips.filter((y) => y !== s).map((y) => ({ ...y, fresh: false })) } : x;
}
export const kitchen = (x) => { const w = wordsIn(x.l).food; return `<div class="kh"><b>${w.kitchen}</b><span>${x.slips.length ? fill(w.left, { n: x.slips.length }) : w.clear}</span></div><div class="rod"></div><div class="slips">${x.slips.map((s) => `<button class="slip${s.fresh ? ' pop' : ''}" type="button" data-slip="${s.id}"><small>${s.to}</small><b>${s.q} × ${s.n}</b><em>${w.ready}</em></button>`).join('')}</div>${x.told ? `<p class="told">${tick(18)}${x.told}</p>` : `<p class="told w">${x.hint || w.start}</p>`}`; };

// [number, eating / bill / free, total, what they had: [dish, how many, rupees]]
export const TABLES = [
  [1, ''], [2, 'eat', 640, [['thali', 2, 360], [0, 1, 240], [5, 1, 40]]], [3, 'bill', 465, [[1, 2, 240], [2, 1, 180], [4, 1, 25], ['water', 1, 20]]],
  [4, 'eat', 220, [[3, 1, 220]]], [5, ''], [6, ''], [7, 'eat', 385, [[1, 3, 360], [4, 1, 25]]], [8, 'bill', 520, [[0, 2, 480], [5, 1, 40]]], [9, ''], [10, 'eat', 180, [[2, 1, 180]]],
];
// A table seen from above, with its chairs.
const tableTop = (n) => {
  const long = n % 5 === 0, chair = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>`;
  const chairs = long ? [30, 63, 96].map((x) => chair(x, 6, 24, 13) + chair(x, 81, 24, 13)).join('') : chair(38, 4, 24, 13) + chair(38, 83, 24, 13) + chair(4, 38, 13, 24) + chair(83, 38, 13, 24);
  return `<svg viewBox="0 0 ${long ? 150 : 100} 100" aria-hidden="true"><g class="ch">${chairs}</g>${long ? '<rect class="tp" x="14" y="24" width="122" height="52" rx="14"/>' : '<circle class="tp" cx="50" cy="50" r="29"/>'}</svg>`;
};
export const tables = (x) => { const w = wordsIn(x.l).food; return TABLES.map(([n, st]) => { const now = x.paid.includes(n) ? '' : st; return `<button type="button" class="tb${now ? ` ${now}` : ''}${n % 5 === 0 ? ' long' : ''}" data-table="${n}" aria-pressed="${x.table === n}" aria-label="${fill(w.table, { n })}, ${w.now[now || 'free']}">${tableTop(n)}<b>${n}</b></button>`; }).join(''); };
export function tableBill(x) {
  const all = wordsIn(x.l), w = all.food, [n, st, total, had] = TABLES[x.table - 1], paid = x.paid.includes(n);
  if (!st || paid) return `<h3>${fill(w.free, { n })}</h3><p>${paid ? w.paid : w.tap}</p>`;
  return `<h3>${fill(w.table, { n })}</h3>${had.map(([k, q, r]) => `<div><span>${q} × ${dish(w, k)}</span><span>${rs(r)}</span></div>`).join('')}<div class="sum"><span>${all.total}</span><b>${rs(total)}</b></div><button class="do" type="button" data-pay="${n}">${fill(w.take, { sum: rs(total) })}</button>`;
}

// ── Hotel: book a room, its key leaves the board ────────────────────────────
// [picture, price, room number]
export const ROOMS = [['r-std', 1800, 103], ['r-dlx', 2800, 203], ['r-val', 3400, 302], ['r-fam', 3900, 304]];
// [room number, which of `people` is in it]
const KEYS = [[101, 0], [102, 1], [103], [104], [201, 2], [202], [203], [204, 3], [301, 4], [302], [303, 5], [304]];
export const stayStart = (l = 'en') => ({ l, nights: 1, guests: 2, room: null, inside: false });
export const nightsText = (x) => some(wordsIn(x.l).stay.nights, x.nights);
export const guestsText = (x) => some(wordsIn(x.l).stay.guests, x.guests);
export const rooms = (x) => { const w = wordsIn(x.l).stay; return ROOMS.map(([p, price], i) => `<article class="rm">${pic(p, w.rooms[i][0])}<div><h3>${w.rooms[i][0]}</h3><p>${w.rooms[i][1]}</p><p class="r2">${fill(w.price, { sum: rs(price * x.nights), nights: nightsText(x) })}</p><button class="btn sm" type="button" data-room="${i}"${x.room === i ? ' disabled' : ''}>${x.room === i ? w.booked : w.book}</button></div></article>`).join(''); };
export const keys = (x) => { const w = wordsIn(x.l).stay; return KEYS.map(([k, who]) => { const me = x.room !== null && ROOMS[x.room][2] === k, name = me ? w.me : w.people[who]; return `<div class="key${me ? ' given' : ''}"><u></u>${name ? `<span>${k}<em>${name}</em></span>` : `<i>${k}</i>`}</div>`; }).join(''); };
export function arrival(x) {
  const w = wordsIn(x.l).stay;
  if (x.room === null) return `<p class="mid">${w.start}</p>`;
  const [, price, no] = ROOMS[x.room], bill = rs(price * x.nights);
  return x.inside ? `<header><span>${fill(w.room, { no })}</span><span>${bill}</span></header><p>${w.inside}</p>`
    : `<header><span>${fill(w.taken, { no })}</span><span>${bill}</span></header><p>${w.me}, ${guestsText(x)}, ${nightsText(x)}</p><button class="do pulse" type="button" data-key>${w.give}</button>`;
}
/** What a guest in the room can ask for (`asks` in play-text.mjs): does the kitchen get it? */
export const ROOM_ASKS = [1, 1, 0, 0];
export const roomAsk = (i, l = 'en') => { const w = wordsIn(l).stay; return note(fill(w.asked, { ask: w.asks[i] }), ROOM_ASKS[i] ? w.cook : w.desk); };

// ── Services: pick the work and a time, it falls into the owner's day ───────
// [picture, [[price, minutes]]]
export const JOBS = {
  salon: ['s-hair', [[450, 45], [2200, 120], [900, 60]]], ac: ['s-ac', [[599, 60], [299, 45], [2499, 90]]], clean: ['s-clean', [[1399, 120], [499, 60], [899, 90]]],
  makeup: ['s-make', [[1500, 60], [2500, 90], [400, 30]]], mehndi: ['s-mehndi', [[500, 60], [5000, 180], [250, 30]]], pest: ['s-pest', [[899, 45], [299, 30], [1799, 90]]],
};
export const TIMES = [11, 13, 14, 16, 17, 18];
export const QUOTE = [9500, 4800, 2200, 3500];
export const workStart = (job = 'salon', l = 'en') => ({ l, job, work: 0, time: null, yes: false, quote: [1, 1, 0, 0], sent: false });
const jobWords = (x) => wordsIn(x.l).work.jobs[x.job][1];
/** Two short jobs are already in the day: [hour, minutes, who, what]. */
export const busy = (x) => { const [a, b] = JOBS[x.job][1].map(([, m], i) => [m, i]).sort((p, q) => p[0] - q[0]), who = wordsIn(x.l).work.people, what = jobWords(x); return [[10, a[0], who[0], what[a[1]]], [14, b[0], who[1], what[b[1]]]]; };
/** A time that would run into them, or past 7 in the evening, cannot be picked. */
export const fits = (x, hour) => { const len = JOBS[x.job][1][x.work][1] / 60; return hour + len <= 19 && busy(x).every(([h, m]) => hour >= h + m / 60 || hour + len <= h); };
/** Another job or other work: the picked time stays only if it still fits. */
export const pick = (x, what) => { const y = { ...x, ...what, yes: false }; return y.time !== null && !fits(y, TIMES[y.time]) ? { ...y, time: null } : y; };
const length = (w, m) => [m >= 60 && fill(w.hr, { n: Math.floor(m / 60) }), m % 60 && fill(w.min, { n: m % 60 })].filter(Boolean).join(' ');
const choice = (attr, i, on, title, small) => `<button class="sv" type="button" data-${attr}="${i}" aria-pressed="${on}"><span><b>${title}</b><small>${small}</small></span><i>${tick(15)}</i></button>`;
export const works = (x) => JOBS[x.job][1].map(([r, m], i) => choice('work', i, i === x.work, jobWords(x)[i], `${rs(r)}, ${length(wordsIn(x.l).work, m)}`)).join('');
export const times = (x) => TIMES.map((h, i) => `<button type="button" data-time="${i}"${fits(x, h) ? '' : ' disabled'} aria-pressed="${x.time === i}">${wordsIn(x.l).work.times[i]}</button>`).join('');
export function day(x) {
  const w = wordsIn(x.l).work, at = (h) => ((h - 10) / 9) * 100;
  const block = (h, m, title, text, cls = '') => `<div class="bl${cls}" style="top:calc(${at(h).toFixed(2)}% + 3px);height:max(46px,calc(${((m / 60 / 9) * 100).toFixed(2)}% - 6px))"><b>${title}</b>${text}</div>`;
  return w.hours.map((h) => `<div>${h}</div>`).join('') + busy(x).map(([h, m, who, what]) => block(h, m, who, what)).join('')
    + (x.time === null ? '' : block(TIMES[x.time], JOBS[x.job][1][x.work][1], `${w.me}, ${w.times[x.time]}`, jobWords(x)[x.work], ' me pop'));
}
// "Haircut" inside a sentence is "haircut", but AC stays AC.
const soft = (s) => (/^[A-Z]{2}/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
export function dayNote(x) {
  const w = wordsIn(x.l).work;
  if (x.time === null) return `<p class="mid">${w.pick}</p>`;
  return x.yes ? `<div class="bubble pop"><b>${w.ready}</b>${fill(w.fixed, { work: soft(jobWords(x)[x.work]), time: w.times[x.time] })}</div>` : `<button class="do pulse" type="button" data-yes>${w.yes}</button>`;
}
export const quoteSum = (x) => QUOTE.reduce((a, q, i) => a + (x.quote[i] ? q : 0), 0);
export function quote(x) {
  const all = wordsIn(x.l), w = all.work, t = quoteSum(x);
  if (x.sent) return `${done(fill(w.sent[0], { sum: rs(t) }), fill(w.sent[1], { now: rs(t * 0.3) }))}<button class="do soft" type="button" data-quote="back">${w.change}</button>`;
  return `<h3>${w.title}</h3>${QUOTE.map((r, i) => choice('part', i, Boolean(x.quote[i]), w.parts[i][0], `${w.parts[i][1]}, ${rs(r)}`)).join('')}<div class="sum"><span>${all.total}</span><b>${rs(t)}</b></div><button class="do" type="button" data-quote="send"${t ? '' : ' disabled'}>${w.send}</button>`;
}
