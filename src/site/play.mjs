// The parts of the business pages a visitor can try: buy something and watch the
// owner's phone, order food and watch the kitchen, book a room and watch the
// keys, pick a time and watch the day. PURE: state in, HTML out. The build draws
// the first state into the page (so it reads before any script runs) and
// business.js draws the next ones in the browser with the same functions.
//
// Every shop, guest, price and order here is made up. Each step shows something
// PocketLink does today; keep it that way.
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
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "+ Add", or minus / number / plus once something is in. */
const stepper = (attr, i, n, name) => (n
  ? `<div class="qty"><button type="button" data-${attr}="${i},-1" aria-label="One less">−</button><span>${n}</span><button type="button" data-${attr}="${i},1" aria-label="One more">+</button></div>`
  : `<button class="add" type="button" data-${attr}="${i},1" aria-label="Add ${name}">+ Add</button>`);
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
// [picture, name, price, old price, fills the box?]
export const TRADE = {
  jewellery: { name: 'Jewellery', c: '#9f1239', shop: 'Riddhi Jewellery', pic: 'c-kundan', items: [['c-kundan', 'Kundan necklace set', 1349, 1599], ['c-adset', 'American diamond set', 1899, 2499], ['c-choker', 'Gold-plated choker', 999, 1299], ['c-oxi', 'Oxidised earrings', 249, 349], ['k-jhumka', 'Gold-plated jhumka', 349, 499, 1], ['c-bangles', 'Antique bangles, set of 2', 299, 399]] },
  grocery: { name: 'Grocery', c: '#15803d', shop: 'Laxmi Kirana', pic: 'c-oil', items: [['c-bag', 'Vegetable bag for 4 days', 249, 299], ['c-oil', 'Sunflower oil, 1 litre', 155, 175], ['c-atta', 'Chakki atta, 1 kg', 52, 60], ['c-chilli', 'Red chilli powder', 85, 99], ['c-tea', 'CTC tea, 250 g', 120, 140], ['k-rice', 'Basmati rice, 1 kg', 129, 149, 1]] },
  electronics: { name: 'Electronics', c: '#1d4ed8', shop: 'Sai Electronics', pic: 'c-hphone', items: [['c-hphone', 'Wireless headphones', 1399, 2999], ['c-buds', 'Earbuds with case', 1199, 2499], ['c-fan', 'Table fan, 300 mm', 1299, 1599], ['c-purifier', 'Water purifier, 8 litres', 8999, 12999], ['c-speaker', 'Bluetooth speaker', 899, 1399], ['c-phones', 'White headphones', 1299, 1999]] },
  footwear: { name: 'Footwear', c: '#c2410c', shop: 'StepUp Footwear', pic: 'c-shoe', items: [['c-shoe', 'Running shoes', 1299, 1999], ['c-wsandal', 'Women’s flat sandals', 599, 899], ['c-flip', 'Men’s flip flops', 249, 399], ['c-heels', 'Beige heels', 899, 1299], ['c-brogue', 'Black formal shoes', 1449, 1999], ['c-sandal', 'Leather sandals', 799, 999]] },
  home: { name: 'Bed and bath', c: '#0f766e', shop: 'Mangal Home Textiles', pic: 'c-blanket', items: [['c-blanket', 'Soft knitted blanket', 799, 999], ['c-sheets', 'White bedsheets, set of 2', 849, 999], ['c-towel', 'Cotton bath towel', 299, 449], ['k-chaddar', 'Solapuri chaddar', 549, 749, 1], ['k-bedsheet', 'Bedsheet, 2 pillow covers', 679, 799, 1], ['k-cushion', 'Cushion covers, set of 2', 349, 449, 1]] },
};
export const COURIERS = [['Delhivery', 62], ['Shadowfax', 58], ['My delivery boy', 0]];
export const shopStart = (trade = 'jewellery') => ({ trade, cart: {}, at: 'open', sum: 0, n: 0 });
export const cartOf = (x) => Object.entries(x.cart).reduce((a, [i, q]) => ({ n: a.n + q, sum: a.sum + TRADE[x.trade].items[i][2] * q }), { n: 0, sum: 0 });
/** Add (+1) or take away (-1) one item of a basket. */
export const change = (cart, i, by) => { const n = (cart[i] || 0) + by, { [i]: _, ...rest } = cart; return n > 0 ? { ...rest, [i]: n } : rest; };
export const shopName = (x) => `<i>${mark('shop', 20)}</i><b>${TRADE[x.trade].shop}</b><span class="tg">Verified</span>`;
export const shelf = (x) => TRADE[x.trade].items.map(([p, name, price, was, cover], i) => `<div class="pr"><div class="im">${pic(p, '', cover ? 'cv' : '')}</div><p class="t1">${name}</p><p><b>${rs(price)}</b> <s>${rs(was)}</s></p>${stepper('q', i, x.cart[i], name)}</div>`).join('');
export const cart = (x) => { const c = cartOf(x); return basket(c.n, count(c.n, 'item'), c.sum, 'place', 'Place order', 'Add something, like your customer would'); };
/** The customer pressed "Place order": what the owner now sees. */
export const placed = (x) => ({ ...x, ...cartOf(x), at: 'new', cart: {}, bought: Object.keys(x.cart).slice(0, 4) });
export function ownerPhone(x) {
  const T = TRADE[x.trade], items = count(x.n, 'item'), open = x.at === 'open';
  const body = {
    open: () => '<div class="empty">Your phone rings here when a customer orders</div>',
    new: () => `${note('New order', `${items}, ${rs(x.sum)}`)}<div class="oc hot"><header><span>Priya, Solapur</span><span>${rs(x.sum)}</span></header><div class="th">${x.bought.map((i) => `<span>${pic(T.items[i][0], '', T.items[i][4] ? 'cv' : '')}</span>`).join('')}</div><span>${items}. Paid by UPI</span></div><button class="do pulse" type="button" data-shop="send">Pack and send</button>`,
    send: () => `<p class="t1">Who takes the parcel?</p><div class="cour pop">${COURIERS.map(([a, b]) => `<button type="button" data-courier="${a}">${a}<b>${rs(b)}</b></button>`).join('')}</div>`,
    gone: () => `${x.by === 'My delivery boy' ? done('Out for delivery', 'Tap Delivered when it reaches. Your profit is counted by itself.') : done(`Booked with ${x.by}`, 'The label is ready to print, and the customer can track the parcel.')}<button class="do soft" type="button" data-shop="open">Take another order</button>`,
  }[x.at]();
  return `<div class="scr"><div class="hd">${T.shop}</div><div class="bd"><div class="tot"><span>Today<br>${open ? 3 : 4} orders</span><b>${rs(2847 + (open ? 0 : x.sum))}</b></div>${body}</div></div>`;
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
/** Where the food goes: [button, name on the slip, what the kitchen says when a dish is ready]. */
export const WHERE = { table: ['At the table', 'Table 4', 'Serve it.'], take: ['Takeaway', 'Token 12', 'Call the token.'], home: ['Home delivery', 'Delivery', 'Give it to the rider.'] };
export const foodStart = () => ({ to: 'table', lang: 0, cart: {}, last: 3, told: '', table: 2, paid: [], slips: [{ id: 1, to: 'Table 7', say: 'Serve it.', q: 2, n: 'Butter roti' }, { id: 2, to: 'Token 11', say: 'Call the token.', q: 1, n: 'Paneer tikka' }, { id: 3, to: 'Table 2', say: 'Serve it.', q: 2, n: 'Veg thali' }] });
export const foodOf = (x) => Object.entries(x.cart).reduce((a, [i, q]) => ({ n: a.n + q, sum: a.sum + DISHES[i].r * q }), { n: 0, sum: 0 });
export const dishes = (x) => DISHES.map((d, i) => `<div class="dish">${pic(d.p)}<div><p class="t1"><span class="veg${d.veg ? '' : ' n'}" role="img" aria-label="${d.veg ? 'Veg' : 'Non-veg'}"></span>${d.n[x.lang]}</p><p><b>${rs(d.r)}</b></p></div>${stepper('dish', i, x.cart[i], d.n[0])}</div>`).join('');
export const foodCart = (x) => { const c = foodOf(x); return basket(c.n, count(c.n, 'dish', 'dishes'), c.sum, 'cook', 'Order', 'Add a dish, like your guest would'); };
/** The guest pressed "Order": every dish becomes its own slip. */
export function cooked(x) {
  let last = x.last;
  const [, to, say] = WHERE[x.to];
  const fresh = Object.entries(x.cart).map(([i, q]) => ({ id: ++last, to, say, q, n: DISHES[i].n[0], fresh: true }));
  return { ...x, last, cart: {}, told: '', hint: `New order, ${to}. Tap Ready when a dish is cooked.`, slips: [...x.slips.map((s) => ({ ...s, fresh: false })), ...fresh] };
}
export function ready(x, id) {
  const s = x.slips.find((y) => y.id === id);
  return s ? { ...x, told: `${s.to}: ${s.n} is ready. ${s.say}`, slips: x.slips.filter((y) => y !== s).map((y) => ({ ...y, fresh: false })) } : x;
}
export const kitchen = (x) => `<div class="kh"><b>Kitchen</b><span>${x.slips.length ? `${x.slips.length} to make` : 'All clear'}</span></div><div class="rod"></div><div class="slips">${x.slips.map((s) => `<button class="slip${s.fresh ? ' pop' : ''}" type="button" data-slip="${s.id}"><small>${s.to}</small><b>${s.q} × ${s.n}</b><em>Ready</em></button>`).join('')}</div>${x.told ? `<p class="told">${tick(18)}${x.told}</p>` : `<p class="told w">${x.hint || 'Order from the phone. Every dish hangs here as its own slip.'}</p>`}`;

// [number, eating / bill / free, total, what they had]
export const TABLES = [
  [1, ''], [2, 'eat', 640, [['Veg thali', 2, 360], ['Paneer tikka', 1, 240], ['Buttermilk', 1, 40]]], [3, 'bill', 465, [['Masala dosa', 2, 240], ['Veg biryani', 1, 180], ['Butter roti', 1, 25], ['Water', 1, 20]]],
  [4, 'eat', 220, [['Chicken 65', 1, 220]]], [5, ''], [6, ''], [7, 'eat', 385, [['Masala dosa', 3, 360], ['Butter roti', 1, 25]]], [8, 'bill', 520, [['Paneer tikka', 2, 480], ['Buttermilk', 1, 40]]], [9, ''], [10, 'eat', 180, [['Veg biryani', 1, 180]]],
];
// A table seen from above, with its chairs.
const tableTop = (n) => {
  const long = n % 5 === 0, chair = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>`;
  const chairs = long ? [30, 63, 96].map((x) => chair(x, 6, 24, 13) + chair(x, 81, 24, 13)).join('') : chair(38, 4, 24, 13) + chair(38, 83, 24, 13) + chair(4, 38, 13, 24) + chair(83, 38, 13, 24);
  return `<svg viewBox="0 0 ${long ? 150 : 100} 100" aria-hidden="true"><g class="ch">${chairs}</g>${long ? '<rect class="tp" x="14" y="24" width="122" height="52" rx="14"/>' : '<circle class="tp" cx="50" cy="50" r="29"/>'}</svg>`;
};
export const tables = (x) => TABLES.map(([n, st]) => { const now = x.paid.includes(n) ? '' : st; return `<button type="button" class="tb${now ? ` ${now}` : ''}${n % 5 === 0 ? ' long' : ''}" data-table="${n}" aria-pressed="${x.table === n}" aria-label="Table ${n}, ${{ eat: 'eating', bill: 'wants the bill', '': 'free' }[now]}">${tableTop(n)}<b>${n}</b></button>`; }).join('');
export function tableBill(x) {
  const [n, st, total, had] = TABLES[x.table - 1], paid = x.paid.includes(n);
  if (!st || paid) return `<h3>Table ${n} is free</h3><p>${paid ? 'Bill paid. Ready for the next guest.' : 'Tap a green or yellow table to see its bill.'}</p>`;
  return `<h3>Table ${n}</h3>${had.map(([a, q, r]) => `<div><span>${q} × ${a}</span><span>${rs(r)}</span></div>`).join('')}<div class="sum"><span>Total</span><b>${rs(total)}</b></div><button class="do" type="button" data-pay="${n}">Take ${rs(total)}</button>`;
}

// ── Hotel: book a room, its key leaves the board ────────────────────────────
export const ROOMS = [['r-std', 'Standard room', 'Double bed, for 2', 1800, 103], ['r-dlx', 'Deluxe room', 'AC and balcony, for 3', 2800, 203], ['r-val', 'Valley view', 'Big window, for 2', 3400, 302], ['r-fam', 'Family room', 'Two beds, for 4', 3900, 304]];
const KEYS = [[101, 'Amit'], [102, 'Neha'], [103], [104], [201, 'Priya'], [202], [203], [204, 'Ganesh'], [301, 'Sneha'], [302], [303, 'Vijay'], [304]];
export const stayStart = () => ({ nights: 1, guests: 2, room: null, inside: false });
export const nightsText = (x) => count(x.nights, 'night');
export const guestsText = (x) => count(x.guests, 'guest');
export const rooms = (x) => ROOMS.map(([p, name, about, price], i) => `<article class="rm">${pic(p, name)}<div><h3>${name}</h3><p>${about}</p><p class="r2"><b>${rs(price * x.nights)}</b> for ${nightsText(x)}</p><button class="btn sm" type="button" data-room="${i}"${x.room === i ? ' disabled' : ''}>${x.room === i ? 'Booked' : 'Book'}</button></div></article>`).join('');
export const keys = (x) => KEYS.map(([k, guest]) => { const me = x.room !== null && ROOMS[x.room][4] === k; return `<div class="key${me ? ' given' : ''}"><u></u>${guest || me ? `<span>${k}<em>${me ? 'Farhan' : guest}</em></span>` : `<i>${k}</i>`}</div>`; }).join('');
export function arrival(x) {
  if (x.room === null) return '<p class="mid">Book a room. Its key leaves the board, and nobody else can take that room.</p>';
  const [, , , price, no] = ROOMS[x.room], bill = rs(price * x.nights);
  return x.inside ? `<header><span>Room ${no}</span><span>${bill}</span></header><p>Farhan is inside. Food from the room goes on the same bill.</p>`
    : `<header><span>Room ${no} booked</span><span>${bill}</span></header><p>Farhan, ${guestsText(x)}, ${nightsText(x)}</p><button class="do pulse" type="button" data-key>Give the key</button>`;
}
/** What a guest in the room can ask for: [words, does the kitchen get it?]. */
export const ROOM_ASKS = [['2 cups of tea', 1], ['Masala dosa', 1], ['Extra blanket', 0], ['Clean my room', 0]];
export const roomAsk = (i) => note(`Room 203: ${ROOM_ASKS[i][0]}`, ROOM_ASKS[i][1] ? 'The kitchen has it. It goes on the room bill.' : 'The front desk has it.');

// ── Services: pick the work and a time, it falls into the owner's day ───────
// [name, picture, [[work, price, minutes]]]
export const JOBS = {
  salon: ['Salon', 's-hair', [['Haircut and blow dry', 450, 45], ['Hair colour', 2200, 120], ['Glow facial', 900, 60]]], ac: ['AC repair', 's-ac', [['AC service', 599, 60], ['AC not cooling', 299, 45], ['Gas refill', 2499, 90]]], clean: ['Cleaning', 's-clean', [['Kitchen deep clean', 1399, 120], ['Bathroom', 499, 60], ['Sofa, 5 seats', 899, 90]]],
  makeup: ['Makeup', 's-make', [['Party makeup', 1500, 60], ['Bridal trial', 2500, 90], ['Saree draping', 400, 30]]], mehndi: ['Mehndi', 's-mehndi', [['Both hands', 500, 60], ['Bridal, hands and feet', 5000, 180], ['One hand', 250, 30]]], pest: ['Pest control', 's-pest', [['Cockroach', 899, 45], ['Termite check', 299, 30], ['Full home', 1799, 90]]],
};
export const TIMES = [[11, '11:00 am'], [13, '1:00 pm'], [14, '2:00 pm'], [16, '4:00 pm'], [17, '5:00 pm'], [18, '6:00 pm']];
export const QUOTE = [['Mandap with flowers', 'Marigold and jasmine', 9500], ['Lights, whole hall', '40 metres', 4800], ['Welcome board', 'With both names', 2200], ['Stage chairs, 2', 'Red and gold', 3500]];
export const workStart = (job = 'salon') => ({ job, work: 0, time: null, yes: false, quote: [1, 1, 0, 0], sent: false });
/** Two short jobs are already in the day. */
export const busy = (x) => { const [a, b] = [...JOBS[x.job][2]].sort((p, q) => p[2] - q[2]); return [[10, a[2], 'Asha', a[0]], [14, b[2], 'Imran', b[0]]]; };
/** A time that would run into them, or past 7 in the evening, cannot be picked. */
export const fits = (x, hour) => { const len = JOBS[x.job][2][x.work][2] / 60; return hour + len <= 19 && busy(x).every(([h, m]) => hour >= h + m / 60 || hour + len <= h); };
/** Another job or other work: the picked time stays only if it still fits. */
export const pick = (x, what) => { const y = { ...x, ...what, yes: false }; return y.time !== null && !fits(y, TIMES[y.time][0]) ? { ...y, time: null } : y; };
const length = (m) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const choice = (attr, i, on, title, small) => `<button class="sv" type="button" data-${attr}="${i}" aria-pressed="${on}"><span><b>${title}</b><small>${small}</small></span><i>${tick(15)}</i></button>`;
export const works = (x) => JOBS[x.job][2].map(([a, r, m], i) => choice('work', i, i === x.work, a, `${rs(r)}, ${length(m)}`)).join('');
export const times = (x) => TIMES.map(([h, t], i) => `<button type="button" data-time="${i}"${fits(x, h) ? '' : ' disabled'} aria-pressed="${x.time === i}">${t}</button>`).join('');
export function day(x) {
  const at = (h) => ((h - 10) / 9) * 100;
  const block = (h, m, title, text, cls = '') => `<div class="bl${cls}" style="top:calc(${at(h).toFixed(2)}% + 3px);height:max(46px,calc(${((m / 60 / 9) * 100).toFixed(2)}% - 6px))"><b>${title}</b>${text}</div>`;
  const w = JOBS[x.job][2][x.work];
  return Array.from({ length: 9 }, (_, i) => `<div>${((i + 9) % 12) + 1} ${i < 2 ? 'am' : 'pm'}</div>`).join('') + busy(x).map(([h, m, who, what]) => block(h, m, who, what)).join('')
    + (x.time === null ? '' : block(TIMES[x.time][0], w[2], `Kavita, ${TIMES[x.time][1]}`, w[0], ' me pop'));
}
export function dayNote(x) {
  if (x.time === null) return '<p class="mid">Pick a time. It drops into this day.</p>';
  return x.yes ? `<div class="bubble pop"><b>Ready to send on WhatsApp</b>Kavita, your ${JOBS[x.job][2][x.work][0].toLowerCase()} is fixed for ${TIMES[x.time][1]}.</div>` : '<button class="do pulse" type="button" data-yes>Say yes to Kavita</button>';
}
export const quoteSum = (x) => QUOTE.reduce((a, q, i) => a + (x.quote[i] ? q[2] : 0), 0);
export function quote(x) {
  const t = quoteSum(x);
  if (x.sent) return `${done(`${rs(t)} sent on WhatsApp`, `The customer pays ${rs(t * 0.3)} now and the date is theirs.`)}<button class="do soft" type="button" data-quote="back">Change the price</button>`;
  return `<h3>Price for Snehal’s wedding</h3>${QUOTE.map(([a, b, r], i) => choice('part', i, Boolean(x.quote[i]), a, `${b}, ${rs(r)}`)).join('')}<div class="sum"><span>Total</span><b>${rs(t)}</b></div><button class="do" type="button" data-quote="send"${t ? '' : ' disabled'}>Send this price</button>`;
}
