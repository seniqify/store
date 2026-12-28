// One page per kind of business: /shops, /restaurants, /hotels, /services
// (founder's mockup, approved 2026-12-28). Each has its own colour, photo, a
// part to try (play.mjs), its own price (BUSINESS_PACKAGES) and its own
// questions. Building blocks here are shared with the home and price pages.
//
// Only what is live today may be promised. Shops, guests and orders are made up.
import { packagesFor, fromPerMonthFor, packagePerMonth } from '../utils/planLimits.js';
import { esc, icon, ICONS, KINDS, ORIGIN, startLink, waLink, callBack, faqList, faqData } from './layout.mjs';
import * as play from './play.mjs';

const { rs, pic } = play;
const DIR = '/site/business/', HOME = '/site/home/';
/** A photo with its size, so the page does not jump while it loads. */
export const photo = (src, w, h, alt = '', cls = '') => `<img src="${src}" alt="${esc(alt)}"${cls ? ` class="${cls}"` : ''} width="${w}" height="${h}" loading="lazy" decoding="async">`;
const PHOTO = { parcel: [`${HOME}parcel.webp`, 720, 900], steam: [`${DIR}steam.webp`, 960, 1200], view: [`${DIR}r-val.webp`, 760, 560], mehndi: [`${DIR}mehndi.webp`, 960, 640], kirana: [`${HOME}kirana.webp`, 720, 900] };

const LIST = {
  tag: 'M3 12V3h9l9 9-9 9zM7.500 7.500h.010', gift: 'M4 11h16v10H4zM2 7h20v4H2zM12 7v14M12 7S9 2 6.500 4 9 7 12 7s3.500-5 5.500-3-2.500 3-5.500 3', box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  star: 'M12 3l2.700 5.600 6.100.900-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.900z', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h3v3M20 14v6h-6',
  sheet: 'M5 3h10l4 4v14H5zM9 12h6M9 16h6', half: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18', phone: 'M7 2h10v20H7zM11 18h2', people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21c0-5 3-7 7-7s7 2 7 7M16 3.500a4 4 0 0 1 0 7M18 14.500c3 .800 4 3 4 6.500',
  chat: ICONS.chat, clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3 2', off: 'M5 5l14 14M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', cam: 'M4 7h4l2-3h4l2 3h4v13H4zM12 10a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7',
  key: 'M8 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8M12 12h9v4M17 12v3', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', print: 'M7 9V3h10v6M5 9h14v8H5zM8 14h8v7H8z', ad: 'M4 10v4l11 5V5zM18 9a4 4 0 0 1 0 6M7 15v5',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a2 2 0 0 0 3.400 0', food: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9', house: 'M3 20V8l9-5 9 5v12M9 20v-6h6v6M3 20h18',
};
const LEFT = 'M15 5l-7 7 7 7', RIGHT = 'M9 5l7 7-7 7';

// ── Building blocks ─────────────────────────────────────────────────────────
export const head = (title, text = '') => `<div class="head"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}</div>`;
export const arrows = (back = 'Back', next = 'Next') => `<div class="arrows"><button type="button" data-rail-go="-1" aria-label="${back}">${icon(LEFT)}</button><button type="button" data-rail-go="1" aria-label="${next}">${icon(RIGHT)}</button></div>`;
export const inside = (points) => `<div class="in4">${points.map(([i, t]) => `<p>${icon(LIST[i])}${t}</p>`).join('')}</div>`;
/** The steps to begin, on the last leaf of a page. */
export const begin = ({ picture, title, steps, start, href, ask }) => `<section class="leaf emerald"><div class="wrap duo begin">${photo(...PHOTO[picture])}<div class="say"><h2>${title}</h2><ol>${steps.map(([b, x]) => `<li><b>${b}</b>${x}</li>`).join('')}</ol><div class="row"><a class="btn cream" href="${href}">${start}</a><a class="btn glass" href="#call">${ask}</a></div></div></div></section>`;
/** "We'll call you", next to the form that makes a lead in the CRM. */
export const callUs = ({ where, title, text, chat = 'Or chat on WhatsApp', wa, mr = false, form = {} }) => `<section class="leaf ink flat" id="call"><div class="wrap split"><div class="stack"><h2>${title}</h2><p class="lead">${text}</p><a class="wa" href="${esc(waLink(wa))}">${icon(ICONS.chat, 26)}<span><b>${chat}</b>+91 84828 40808</span></a></div>${callBack({ where, mr, ...form })}</div></section>`;
/** Which business: four or five buttons with a picture. The first one is picked. */
export const picker = (attr, label, items, cls = '') => `<div class="picker ${cls}" role="group" aria-label="${label}">${items.map(([key, name, img], i) => `<button type="button" data-${attr}="${key}" aria-pressed="${i === 0}">${img}<b>${name}</b></button>`).join('')}</div>`;

const buyLink = (kind, p) => `/plans?period=${p.key}&amp;for=${kind}`;
const kindOf = (id) => KINDS.find((k) => k.id === id);
/** The lowest monthly cost of any business. */
export const lowestFrom = () => Math.min(...KINDS.map((k) => fromPerMonthFor(k.id)));
const fromLine = (id) => `<p class="count"><b>From ${rs(fromPerMonthFor(id))}</b> a month, 0% commission</p>`;
/** The top of a business page: its photo, one promise, two buttons and its price. */
const hero = (id, { h1, lead, who, front }) => `<section class="open">${who}<div class="wrap"><div class="say"><h1>${h1}</h1><p class="lead">${lead}</p><div class="row"><a class="btn" href="${startLink(id)}">${kindOf(id).start}</a><a class="btn glass" href="#try">Try it here</a></div>${fromLine(id)}</div>${front}</div></section>`;
const wide = (src, small, w, h, cls = 'who') => `<img class="${cls}" src="${src}" srcset="${small[0]} ${small[1]}w, ${src} ${w}w" sizes="(max-width: 720px) 100vw, ${cls === 'who' ? '52vw' : '100vw'}" alt="" width="${w}" height="${h}" fetchpriority="high">`;
const allInside = (points, more = '') => `<section class="leaf ink"><div class="wrap">${head('And all of this is in it', more)}${inside(points)}</div></section>`;
const plans = (id, title, text) => `<section class="leaf ink flat" id="price"><div class="wrap">${head(title, text)}<div class="plans">${packagesFor(id).map((p) => { const hot = p.key === 'halfyearly'; return `<article class="plan${hot ? ' hot' : ''}"><header><h3>${p.label}</h3>${p.tag ? `<span class="badge">${p.tag}</span>` : ''}</header><p class="price">${rs(p.price)}</p><p class="dim">${rs(packagePerMonth(p))} a month</p><a class="btn" href="${buyLink(id, p)}">Choose ${p.label}</a></article>`; }).join('')}</div><p class="foot-note">Renews by auto-pay, so your page never stops. Cancel any time. UPI, card or net banking.</p></div></section>`;
const questions = (title, faqs) => `<section class="leaf ink flat"><div class="wrap narrow">${head(title)}${faqList(faqs)}</div></section>`;
const card = ([title, text]) => `<article class="card feature"><h3>${title}</h3><p>${text}</p></article>`;
const tableCard = (shop, name, line, qr) => `<div class="tentc"><small>${shop}</small><img src="${DIR}${qr}.svg" alt="" width="150" height="150" loading="lazy"><b>${name}</b><span>${line}</span></div>`;
const crumbs = (k) => ({ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'PocketLink', item: `${ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: k.name, item: `${ORIGIN}${k.href}` }] });
const offer = (id) => ({ '@type': 'SoftwareApplication', name: `PocketLink for ${{ shop: 'shops', restaurant: 'restaurants', hotel: 'hotels', service: 'services' }[id]}`, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: `${ORIGIN}${kindOf(id).href}`, offers: packagesFor(id).map((p) => ({ '@type': 'Offer', name: p.label, price: p.price, priceCurrency: 'INR', url: `${ORIGIN}/plans?period=${p.key}&for=${id}` })) });
const page = (id, { faqs, ...rest }) => ({ play: true, data: [crumbs(kindOf(id)), offer(id), faqData(faqs)], ...rest });

// ── Shop ────────────────────────────────────────────────────────────────────
const bar = (label, amount, width, cls = '') => `<p class="${cls}"><span>${label}</span><i style="width:${width}%"></i><b>${amount}</b></p>`;
const packet = (img, name, price) => `<div class="it"><span class="ph ph-${img}"></span><span>${name}<small>1 packet</small></span><b>${price}</b></div>`;
const ONE_ORDER = [
  ['photo', `${photo(`${HOME}customer.webp`, 640, 800)}<div class="link"><span class="ph ph-shop"></span><span><b>Sai Masala House</b>pocketlink.store</span></div>`, '10:02 am', 'A customer taps your link', 'From your WhatsApp status, Instagram, a QR code at the counter, or your own domain.'],
  ['haldi', `<div class="paper"><b class="t">Complete your order</b>${packet('garam', 'Garam Masala', '₹240')}${packet('mirchi', 'Lal Mirchi', '₹160')}<p class="sum"><span>Delivery</span><b>₹50</b></p><p class="do">Pay ₹450 securely</p></div>`, '10:04 am', 'They choose, order and pay', 'UPI, card or cash on delivery. No app to install and no login.'],
  ['chat', '<div class="bubble"><b>Sai Masala House</b>Thank you, Asha! We got your order.<br>Garam Masala × 1<br>Lal Mirchi × 1<br>Total ₹450, paid online<i>10:04</i></div><div class="bubble me">Thank you! Please send it soon.<i>10:05</i></div>', '10:04 am', 'WhatsApp confirms the order', 'The message goes by itself. Cash-on-delivery buyers also get a “Confirm my order” button, so you don’t ship to a mistake.'],
  ['night', '<div class="paper"><p class="new">New order</p><b class="t">Asha Rao, ₹450</b><small>2 items, Solapur, paid online</small><p class="opt on"><span>Delhivery</span><b>₹62</b></p><p class="opt"><span>Shadowfax</span><b>₹58</b></p><p class="opt"><span>Own delivery boy</span><b>In town</b></p><p class="do">Book courier</p></div>', '10:05 am', 'You see it and book the courier', 'A sound and an alert on your phone. Pick a courier, print the label, done.'],
  ['photo low', `${photo(`${HOME}parcel.webp`, 720, 900)}<div class="got"><small>Delivered</small><b>₹450</b><span>in your own account</span></div>`, 'Two days later', 'Delivered, and the money is yours', 'Online payments go straight to your own Razorpay. PocketLink takes 0%.'],
];
const SHOP_PARTS = [
  ['wide', 'mint', `<div class="paper profit">${bar('Customer paid', '₹450', 100)}${bar('Product', '− ₹230', 51, 'cost')}${bar('Courier', '− ₹58', 13, 'cost')}${bar('Packing', '− ₹12', 4, 'cost')}${bar('You keep', '₹150', 33, 'keep')}</div>`, 'Know your real profit, order by order', 'Product cost, packing, courier and ads come off every sale, so you see what you actually kept.'],
  ['', 'chat', '<div class="bubble" lang="mr"><b>Sai Masala House</b>नमस्कार आशा, तुमच्या कार्टमधील गरम मसाला अजून शिल्लक आहे.<i>6:30</i></div><div class="tap" lang="mr">ऑर्डर पूर्ण करा</div>', 'Win back carts people left', 'A reminder goes on WhatsApp, in English or Marathi, only to customers who said yes.'],
  ['', 'haldi', '<div class="paper web"><p class="url">yourbrand.com</p><span class="ph ph-shop"></span><b class="t">Your Brand</b><small>Verified shop</small></div>', 'Your name, not ours', 'Your logo, your colours, your own domain, and no PocketLink branding on the page.'],
];
const SHOP_FAQS = [
  { q: 'Do my customers need to download an app?', a: 'No. Your shop opens in any browser. If they like, they can put it on their home screen.' },
  { q: 'Do you take a commission on my sales?', a: 'Never. Online payments go straight into your own Razorpay account, and cash on delivery is yours.' },
  { q: 'I have only a few products. Is it worth it?', a: 'Yes. You can start with one product and add more on any day. The price stays the same.' },
  { q: 'Which couriers can I use?', a: 'Delhivery and Shadowfax are built in, India Post works through a bulk-booking sheet, and you can send orders with your own delivery boy.' },
];
export const shops = () => {
  const x = play.shopStart();
  return page('shop', {
    faqs: SHOP_FAQS, image: '/og-image.jpg',
    title: 'Online shop on WhatsApp for small businesses, 0% commission | PocketLink',
    description: `Give your shop its own online store, with orders, courier booking, payments and WhatsApp messages in one place. 0% commission. From ${rs(fromPerMonthFor('shop'))} a month.`,
    body: `${hero('shop', {
      h1: 'Open your shop on WhatsApp', lead: 'Your own online store, with orders, delivery and payments in one place. We take 0% commission.',
      who: wide(`${HOME}pooja.webp`, [`${HOME}pooja-m.webp`, 720], 1152, 1440),
      front: `<div class="front" aria-hidden="true"><span class="handset">${photo(`${HOME}shop-phone.webp`, 620, 1342)}</span><p class="ping"><b>New order, ₹1,994</b>Asha, Solapur. Paid online</p></div>`,
    })}
<section class="leaf pine" id="try"><div class="wrap">${head('Buy something. Watch the phone.')}
  ${picker('trade', 'What do you sell?', Object.entries(play.TRADE).map(([k, t]) => [k, t.name, `<span class="pp">${pic(t.pic)}</span>`]), 'trd')}
  <div class="store"><div class="shopw" id="shopw" style="--b:${play.TRADE[x.trade].c}"><div class="sh" id="shopn">${play.shopName(x)}</div><div class="shelf" id="shelf">${play.shelf(x)}</div><div class="cart off" id="cart" aria-live="polite">${play.cart(x)}</div></div><div class="side1"><p class="who1">You, the owner</p><div class="handset hs" id="mine" style="--b:${play.TRADE[x.trade].c}" aria-live="polite">${play.ownerPhone(x)}</div></div></div>
  <p class="foot-note">Want to walk through a full one? <a href="/demo/aanyaboutique">Open a sample clothes shop</a>. Nothing is charged or sent.</p></div></section>
<section class="leaf ink"><div class="wrap"><div class="head"><h2>Follow one order, from tap to bank</h2>${arrows()}</div></div><div class="rail" data-rail tabindex="0" role="group" aria-label="One order, step by step">${ONE_ORDER.map(([tone, scene, when, title, text]) => `<article class="step"><div class="scene ${tone}" aria-hidden="true">${scene}</div><p class="when">${when}</p><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>
  <div class="wrap"><p class="works">Works with <span>WhatsApp</span><span>Razorpay</span><span>Delhivery</span><span>Shadowfax</span><span>India Post</span><span>Facebook</span><span>Instagram</span></p></div></section>
<section class="leaf ink flat"><div class="wrap">${head('The whole shop runs from your phone', 'One dashboard, locked with your own PIN. <a href="/product">See everything it does</a>')}<div class="bento" tabindex="0" role="group" aria-label="What PocketLink does">${SHOP_PARTS.map(([size, tone, scene, title, text]) => `<article class="part ${size}"><div class="scene ${tone}" aria-hidden="true">${scene}</div><h3>${title}</h3><p>${text}</p></article>`).join('')}</div></div></section>
<section class="leaf pine"><div class="wrap">${head('Fewer parcels come back when buyers pay first', 'From about 1,400 parcels sent by PocketLink shops until November 2026.')}<div class="back">${[['27%', 100, 'Cash on delivery'], ['21%', 78, 'Cash on delivery, confirmed on WhatsApp'], ['3%', 11, 'Paid online']].map(([n, h, t], i) => `<p${i === 2 ? ' class="best"' : ''}><b>${n}</b><i style="height:${h}%"></i><span>${t}</span></p>`).join('')}</div><p class="foot-note">PocketLink gives you both: online payment, and a “Confirm my order” button for cash buyers.</p><p style="margin-top:20px"><a class="btn glass" href="/cod-calculator">What do returns cost you? Work it out</a></p></div></section>
${allInside([['tag', 'Coupons and sales'], ['gift', 'Buy 1 Get 1'], ['box', 'Stock for every size'], ['star', 'Reviews from real buyers'], ['half', 'Part now, rest on delivery'], ['off', 'Cash on delivery on or off'], ['ad', 'Facebook and Instagram ads'], ['qr', 'QR poster for the counter'], ['globe', 'Your own domain'], ['sheet', 'Sales statement in PDF and Excel'], ['bell', 'Alerts even when the app is closed'], ['lock', 'Locked with your PIN']])}
${plans('shop', 'What a shop pays', 'Prices include GST. Everything on this page is in every package.')}
${callUs({ where: 'shops', title: 'Not sure yet? We’ll call you.', text: 'Tell us what you sell. We’ll show you how it would look online and answer your questions, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I want to know more about an online shop.' })}
${questions('Questions shop owners ask', SHOP_FAQS)}
${begin({ picture: 'parcel', title: 'Take your first order today', steps: [['Add your products', 'Photos, prices and sizes, from your phone.'], ['Share your link', 'On WhatsApp status, Instagram, or a QR at the counter.'], ['Pack and ship', 'Orders come in. Book the courier with a tap.']], start: 'Start your shop', href: startLink('shop'), ask: 'Talk to us first' })}`,
  });
};

// ── Restaurant ──────────────────────────────────────────────────────────────
const RESTAURANT_FAQS = [
  { q: 'Do guests have to download something?', a: 'No. They point the camera at the QR on the table and the menu opens.' },
  { q: 'What if a guest taps the wrong dish?', a: 'You can switch on the waiter check. Then a waiter sees the order first, can change it, and sends it to the kitchen.' },
  { q: 'What do I need in the kitchen?', a: 'Any phone, tablet or computer with internet. A printer is only needed if you want paper slips.' },
  { q: 'Can people order from home too?', a: 'Yes. The same menu takes takeaway and home-delivery orders from your own link, with no commission on them.' },
];
export const restaurants = () => {
  const x = play.foodStart();
  return page('restaurant', {
    faqs: RESTAURANT_FAQS,
    title: 'QR and NFC table ordering for restaurants and cafés | PocketLink',
    description: 'Guests scan the card on the table and order from their own phone. The waiter checks, the kitchen gets one slip per dish, and every table keeps one bill.',
    body: `${hero('restaurant', {
      h1: 'Orders go straight to the kitchen', lead: 'Guests scan the card on the table and order from their own phone. No waiting, and nothing gets lost on the way.',
      who: wide(`${DIR}chef.webp`, [`${DIR}chef-m.webp`, 720], 1100, 1109),
      front: `<div class="front tent" aria-hidden="true"><p class="ping"><b>Table 4 ordered</b>2 × Masala dosa</p>${tableCard('Swad Family Restaurant', 'Table 4', 'Scan to order', 'qr-restaurant')}</div>`,
    })}
<section class="leaf clay" id="try"><div class="wrap">${head('Order as a guest. Watch the kitchen.')}<div class="seg3" role="group" aria-label="Where is the food going?">${Object.entries(play.WHERE).map(([k, [name]]) => `<button type="button" data-to="${k}" aria-pressed="${k === x.to}">${name}</button>`).join('')}</div>
  <div class="kit"><div class="handset hs wide1" style="--b:#c2410c"><div class="scr"><div class="hd">Swad Family Restaurant<small id="where">${play.WHERE[x.to][1]}</small></div><div class="lg" role="group" aria-label="Menu language">${play.LANGS.map((l, i) => `<button type="button" data-lang="${i}" aria-pressed="${i === x.lang}">${l}</button>`).join('')}</div><div class="dishes" id="dishes" tabindex="0" role="group" aria-label="Menu">${play.dishes(x)}</div><div class="cart off" id="food" aria-live="polite">${play.foodCart(x)}</div></div></div><div class="tablet" id="kitchen" aria-live="polite">${play.kitchen(x)}</div></div>
  <p class="foot-note">Want to walk through a full one? <a href="/demo/swad">Open a sample restaurant</a>. Nothing is charged or sent.</p></div></section>
<section class="leaf ink"><div class="wrap">${head('Every table, every bill', 'Tap a table. Green is eating, yellow wants the bill.')}<div class="floor"><div class="tbls" id="tables">${play.tables(x)}</div><div class="paperb" id="bill" aria-live="polite">${play.tableBill(x)}</div></div></div></section>
<section class="leaf ink flat"><div class="wrap"><div class="grid" style="--min:300px">${[['The waiter checks first', 'A new order rings on the waiter’s phone. They fix a wrong tap or add a dish, then send it to the kitchen.'], ['Any old phone is a kitchen screen', 'Every dish is its own card, or its own paper slip, and goes away when it is done.'], ['More than a menu', 'The table page also has Call a waiter, your Google review link, Instagram and the Wi-Fi password.']].map(card).join('')}</div></div></section>
${allInside([['clock', 'Sold out for today, one tap'], ['globe', 'Menu in six languages'], ['box', 'Home delivery and takeaway'], ['tag', 'Offers and coupons'], ['half', 'Half and full portions'], ['print', 'Kitchen slips on paper'], ['star', 'Reviews from real guests'], ['sheet', 'Sales statement in PDF and Excel']])}
${plans('restaurant', 'What a restaurant pays', 'Prices include GST. As many tables, dishes and orders as you like.')}
${callUs({ where: 'restaurants', title: 'See it on your own tables', text: 'Leave your number. We’ll call and show you how it works with your menu, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a restaurant. I want to know more.' })}
${questions('Questions restaurant owners ask', RESTAURANT_FAQS)}
${begin({ picture: 'steam', title: 'Put a card on every table', steps: [['Add your dishes', 'Photos, prices, veg and non-veg marks.'], ['Print the table cards', 'Every table gets its own QR.'], ['Cook', 'Orders show up in the kitchen by themselves.']], start: 'Start your restaurant', href: startLink('restaurant'), ask: 'Talk to us first' })}`,
  });
};

// ── Hotel ───────────────────────────────────────────────────────────────────
const HOTEL_FAQS = [
  { q: 'Is it like the big booking sites?', a: 'Guests book on your own page, so there is no commission on the room. You can keep using the big sites next to it, and type those bookings in at the front desk.' },
  { q: 'I have a restaurant too. Do I pay twice?', a: 'No. One price covers both: rooms and front desk, and the full restaurant part with table ordering and the kitchen screen.' },
  { q: 'Can two people book the same room?', a: 'No. The moment one guest books it, that room is gone from your page for those nights.' },
  { q: 'My guests stay 24 hours from when they come. Does it fit?', a: 'Yes. You choose a fixed check-out time, or 24 hours from the time the guest arrives.' },
];
export const hotels = () => {
  const x = play.stayStart();
  const more = (attr, what, id, text) => `<span class="st"><button type="button" data-${attr}="-1" aria-label="One ${what} less">−</button><b id="${id}">${text}</b><button type="button" data-${attr}="1" aria-label="One ${what} more">+</button></span>`;
  return page('hotel', {
    faqs: HOTEL_FAQS,
    title: 'Hotel and lodge room booking on your own page, 0% commission | PocketLink',
    description: 'Guests see the free rooms, book and pay on your own page. Front desk, room calendar, room service by QR and one bill for room and food. 0% commission.',
    body: `<section class="open court">${wide(`${DIR}court.webp`, [`${DIR}court-m.webp`, 760], 1600, 1066, 'who all')}<div class="wrap"><div class="say"><h1>Fill your rooms from your own page</h1><p class="lead">Guests see the free rooms, book and pay. Your front desk knows at once.</p><div class="row"><a class="btn" href="${startLink('hotel')}">${kindOf('hotel').start}</a></div>${fromLine('hotel')}</div>
  <div class="bkbar" role="group" aria-label="Try a booking"><div><small>Coming</small><b>Saturday</b></div><div><small>Staying</small>${more('night', 'night', 'nights', play.nightsText(x))}</div><div><small>Who</small>${more('guest', 'guest', 'guests', play.guestsText(x))}</div><a class="btn" href="#try">See free rooms</a></div></div></section>
<section class="leaf night" id="try"><div class="wrap">${head('Book a room. Watch the keys.')}<div class="stay"><div class="rooms" id="rooms">${play.rooms(x)}</div><div class="desk" id="desk"><p class="dh">Your front desk</p><div class="keys" id="keys">${play.keys(x)}</div><div class="arrv" id="arrival" aria-live="polite">${play.arrival(x)}</div></div></div></div></section>
<section class="leaf ink"><div class="wrap">${head('The whole hotel on one screen', 'Who comes, who leaves, which room needs cleaning, and today’s money.')}<div class="shot" tabindex="0" role="group" aria-label="The front desk">${photo(`${DIR}x-hotel-desk-pc.webp`, 1400, 875, 'The PocketLink front desk of a sample hotel: guests coming and leaving today, free rooms and rooms to clean')}</div></div></section>
<section class="leaf pine"><div class="wrap duo"><div class="say"><h2>Tea to room 203, without a call</h2><p class="lead">Every room has a card with a QR. Tap one, as the guest.</p><div class="ask">${play.ROOM_ASKS.map(([t], i) => `<button type="button" data-ask="${i}">${t}</button>`).join('')}</div><div id="asked" aria-live="polite"></div></div><div class="table qrt">${photo(`${DIR}r-dlx.webp`, 760, 560, 'A hotel room')}${tableCard('Hotel Savli', 'Room 203', 'Tea, food or help? Scan', 'qr-hotel')}</div></div></section>
${allInside([['food', 'Table ordering and kitchen screen'], ['clock', 'Fixed or 24-hour check-out'], ['tag', 'Weekend and season prices'], ['off', 'Close a room for repair'], ['key', 'Guest at the desk without a booking'], ['half', 'Advance on booking'], ['people', 'Guest register in Excel'], ['chat', 'Ready WhatsApp messages, one tap'], ['sheet', 'One bill for room and food'], ['globe', 'Your own domain']])}
${plans('hotel', 'What a hotel pays', 'Prices include GST. As many rooms as you have, and your restaurant is already in it.')}
${callUs({ where: 'hotels', title: 'See it with your own rooms', text: 'Leave your number. We’ll call and set up a page with your rooms and prices to look at, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a hotel. I want to know more.' })}
${questions('Questions hotel owners ask', HOTEL_FAQS)}
${begin({ picture: 'view', title: 'Give your hotel its own page', steps: [['Add your rooms', 'Photos, prices and how many of each.'], ['Share your link', 'On Google, WhatsApp and Instagram.'], ['Give the key', 'Bookings come in. The front desk is ready.']], start: 'Start your hotel', href: startLink('hotel'), ask: 'Talk to us first' })}`,
  });
};

// ── Services ────────────────────────────────────────────────────────────────
const SERVICE_FAQS = [
  { q: 'I go to people’s homes. Does it fit?', a: 'Yes. The customer gives the address while booking, and you see it with the time.' },
  { q: 'Can two people get the same time?', a: 'No. Once a time is taken, nobody else can book it. If you have a team, each person has their own times.' },
  { q: 'My price is different for every job.', a: 'Then leave the price open. The customer asks, you send a price, and they book when they agree.' },
  { q: 'Do I have to say yes to every booking?', a: 'You choose. Confirm each booking yourself, or let free times confirm by themselves.' },
];
export const services = () => {
  const x = play.workStart();
  return page('service', {
    faqs: SERVICE_FAQS,
    title: 'Online booking for salons, repairs, cleaning and events | PocketLink',
    description: 'Customers pick the work and a free time on your own page. Calendar for your team, prices on request, advance payment and one-tap WhatsApp messages. 0% commission.',
    body: `${hero('service', {
      h1: 'Get booked while you work', lead: 'Customers pick the work and the time by themselves. You open your phone and see your day.',
      who: wide(`${DIR}artist.webp`, [`${DIR}artist-m.webp`, 760], 1300, 980),
      front: `<div class="front" aria-hidden="true"><span class="handset">${photo(`${DIR}w-svc-salon.webp`, 460, 956)}</span><p class="ping"><b>New booking</b>Bridal makeup, 5:00 pm</p></div>`,
    })}
<section class="leaf plum" id="try"><div class="wrap">${head('Pick a time. It lands in your day.', 'Six kinds of work to try. Yours fits too.')}<div class="jobs" role="group" aria-label="What do you do?">${Object.entries(play.JOBS).map(([k, [name, p]]) => `<button type="button" data-job="${k}" aria-pressed="${k === x.job}">${pic(p)}<b>${name}</b></button>`).join('')}</div>
  <div class="bk2" style="--b:#9d174d"><div class="sheet1"><p class="who2">Your customer</p><h3>What do you need?</h3><div id="works">${play.works(x)}</div><h3 class="g">When?</h3><div class="times" id="times">${play.times(x)}</div></div><div class="sheet1 day"><p class="who2">You<span>Saturday</span></p><div class="hrs" id="day">${play.day(x)}</div><div id="daynote" aria-live="polite">${play.dayNote(x)}</div></div></div>
  <p class="foot-note">Want to walk through a full page? <a href="/demo/glowup">Open a sample salon</a>. Nothing is charged or sent.</p></div></section>
<section class="leaf ink"><div class="wrap duo"><div class="say"><h2>Big work? Send a price first</h2><p class="lead">Tick what they want and the total is ready. The advance fixes the date.</p></div><div class="qt" style="--b:#9d174d">${photo(`${DIR}s-mandap.webp`, 1000, 662)}<div class="sheet1" id="quote" aria-live="polite">${play.quote(x)}</div></div></div></section>
${allInside([['house', 'At your place or at their home'], ['people', 'A calendar for each person in your team'], ['clock', 'Customers can move their own time'], ['half', 'Advance before the day'], ['cam', 'Photos before and after'], ['chat', 'Ready WhatsApp messages, one tap'], ['tag', 'Extra work added to the bill'], ['star', 'Reviews from real customers'], ['globe', 'Your own domain'], ['bell', 'Alerts even when the app is closed']])}
${plans('service', 'What a service business pays', 'Prices include GST. As many bookings as you can take.')}
${callUs({ where: 'services', title: 'Not sure yet? We’ll call you.', text: 'Tell us what you do. We’ll show you how your page would look and answer your questions, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a service business. I want to know more.' })}
${questions('Questions service owners ask', SERVICE_FAQS)}
${begin({ picture: 'mehndi', title: 'Let customers book you', steps: [['Add your work', 'Each job with a price and how long it takes.'], ['Set your hours', 'The free times show by themselves.'], ['Say yes', 'One tap sends the confirmation on WhatsApp.']], start: 'Start your page', href: startLink('service'), ask: 'Talk to us first' })}`,
  });
};

// ── Prices, business by business ────────────────────────────────────────────
const IN_IT = {
  shop: ['Your own shop page', 'Couriers and parcel tracking', 'Coupons, sales, Buy 1 Get 1', 'Stock, profit and statements'], restaurant: ['QR menu on every table', 'One slip per dish in the kitchen', 'Takeaway and delivery', 'Tables and bills'],
  hotel: ['Room booking on your page', 'Front desk and key board', 'Orders from the room', 'Your restaurant is in it too'], service: ['Booking at your place or theirs', 'Calendar for the whole team', 'Send a price, take an advance', 'One-tap WhatsApp messages'],
};
const FACE = { shop: [`${HOME}pooja-m.webp`, 720, 900], restaurant: [`${DIR}chef-m.webp`, 720, 726], hotel: [`${DIR}court-m.webp`, 760, 507], service: [`${DIR}artist-m.webp`, 760, 573] };
const face = (id, name) => `<div class="top3">${photo(...FACE[id], '', `w-${id}`)}<h3>${name}</h3></div>`;

/** Home page: the four businesses with "from Rs x a month". `t` = the words (home-text.mjs). */
export const fourFrom = (t) => `<div class="p4 short">${KINDS.map((k, i) => `<article class="card pc">${face(k.id, t.names[i])}<p class="price">${t.cardFrom.replace('{n}', rs(fromPerMonthFor(k.id)))}</p><p class="dim">${t.cardMonth}</p><a class="btn line" href="${k.href}">${t.see.replace('{name}', t.names[i])}</a></article>`).join('')}</div>`;

/** Price page: the same four with 3, 6 or 12 months. Every price is in the page; the buttons only choose which one shows. */
const HOT = 'halfyearly';
export const months = () => `<div class="seg3" role="group" aria-label="How long" data-months>${packagesFor('shop').map((p) => `<button type="button" data-month="${p.key}" aria-pressed="${p.key === HOT}">${p.label}</button>`).join('')}</div>`;
export const fourFull = () => `<div class="p4">${KINDS.map((k) => `<article class="card pc">${face(k.id, k.name)}${packagesFor(k.id).map((p) => `<div data-for-month="${p.key}"${p.key === HOT ? '' : ' hidden'}><p class="price">${rs(p.price)}</p><p class="dim">for ${p.label}, ${rs(packagePerMonth(p))} a month</p></div>`).join('')}<ul>${IN_IT[k.id].map((x) => `<li>${play.tick()}${x}</li>`).join('')}</ul>${packagesFor(k.id).map((p) => `<a class="btn" data-for-month="${p.key}"${p.key === HOT ? '' : ' hidden'} href="${buyLink(k.id, p)}">Choose ${p.label}</a>`).join('')}<a class="more" href="${k.href}">See ${k.name}</a></article>`).join('')}</div>`;

/** "How much does it cost?", true while all prices are equal and after they are not. */
export function priceAnswer() {
  const say = (id) => packagesFor(id).map((p) => `${rs(p.price)} for ${p.label}`).join(', ');
  const same = KINDS.every((k) => say(k.id) === say('shop'));
  const list = same ? `Today every business pays the same: ${say('shop')}.` : `${KINDS.map((k) => `${k.name}: ${say(k.id)}`).join('. ')}.`;
  return `${list} Prices include GST. No setup fee, no contract.`;
}
