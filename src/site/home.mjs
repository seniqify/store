// The home page. It shows the product instead of describing it: one order from
// the customer's tap to the money in the bank, then each part as a picture.
// Shops and orders drawn here are samples and say "Example". The people in the
// photos (Pexels and Unsplash, free licence) are not our customers: never put a
// quote or a claim next to them.
import { FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';
import { FROM_PER_MONTH } from '../utils/planLimits.js';
import { esc, icon, ICONS, KINDS, ORIGIN, waLink, callBack, faqList, faqData } from './layout.mjs';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

const FAQS = [
  { q: 'Do my customers need to download an app?', a: 'No. Your shop opens in any browser. Customers order with a few taps and get updates on WhatsApp, which they already have.' },
  { q: 'Do you take a commission on my sales?', a: 'Never. Online payments go straight into your own Razorpay account, and cash on delivery is yours.' },
  { q: 'Can I use my own domain?', a: 'Yes. Connect a domain you own, like yourbrand.com, from your dashboard. Your PocketLink link keeps working too.' },
  { q: 'Which couriers can I use?', a: 'Delhivery and Shadowfax are built in, India Post works through a bulk-booking sheet, and you can send orders with your own delivery boy.' },
  { q: 'What are WhatsApp Coins?', a: `Coins pay for WhatsApp messages PocketLink sends for you. 1 Coin = ₹0.50. Your plan includes ${FREE_ORDER_MESSAGES} free order confirmations every month.` },
  { q: 'I am not good with computers. Can someone help me start?', a: 'Yes. Leave your number on this page and someone from PocketLink calls you, in English, Marathi or Hindi. You can run the whole shop from your phone.' },
];

const item = (photo, name, price) => `<div class="it"><span class="ph ph-${photo}"></span><span>${name}<small>1 packet</small></span><b>${price}</b></div>`;

// One order, start to finish. A real sequence, so the times mean something.
const ORDER = [
  ['10:02 am', 'A customer taps your link', 'From your WhatsApp status, Instagram, a QR code at the counter, or your own domain.', 'photo',
    '<img src="/site/home/customer.webp" alt="" width="640" height="800" loading="lazy" decoding="async"><div class="link"><span class="ph ph-shop"></span><span><b>Sai Masala House</b>pocketlink.store</span></div>'],
  ['10:04 am', 'They choose, order and pay', 'UPI, card or cash on delivery. No app to install and no login.', 'haldi',
    `<div class="paper"><b class="t">Complete your order</b>${item('garam', 'Garam Masala', '₹240')}${item('mirchi', 'Lal Mirchi', '₹160')}<p class="sum"><span>Delivery</span><b>₹50</b></p><p class="do">Pay ₹450 securely</p></div>`],
  ['10:04 am', 'WhatsApp confirms the order', 'The message goes by itself. Cash-on-delivery buyers also get a “Confirm my order” button, so you don’t ship to a mistake.', 'chat',
    '<div class="bubble"><b>Sai Masala House</b>Thank you, Asha! We got your order.<br>Garam Masala × 1<br>Lal Mirchi × 1<br>Total ₹450, paid online<i>10:04 am</i></div><div class="bubble me">Thank you! Please send it soon.<i>10:05 am</i></div>'],
  ['10:05 am', 'You see it and book the courier', 'A sound and an alert on your phone. Pick a courier, print the label, done.', 'night',
    '<div class="paper"><p class="new">New order</p><b class="t">Asha Rao · ₹450</b><small>2 items · Solapur · Paid online</small><p class="opt on"><span>Delhivery</span><b>₹58</b></p><p class="opt"><span>Shadowfax</span><b>₹61</b></p><p class="opt"><span>Own delivery boy</span><b>In town</b></p><p class="do">Book courier</p></div>'],
  ['Two days later', 'Delivered, and the money is yours', 'Online payments go straight to your own Razorpay. PocketLink takes 0%.', 'photo low',
    '<img src="/site/home/parcel.webp" alt="" width="720" height="900" loading="lazy" decoding="async"><div class="got"><small>Delivered</small><b>₹450</b><span>in your own account</span></div>'],
];
const order = `<div class="rail" data-rail tabindex="0" role="group" aria-label="One order, step by step">${ORDER.map(([when, title, text, kind, scene]) => `<article class="step"><div class="scene ${kind}" aria-hidden="true">${scene}</div><p class="when">${when}</p><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>`;

const KIND_PHOTO = { shop: 'shop', restaurant: 'food', hotel: 'hotel', service: 'salon' };
const kinds = `<div class="tiles">${KINDS.map((k) => `<a href="/business#${k.id}"><img src="/site/home/kind-${KIND_PHOTO[k.id]}.webp" alt="" width="600" height="760" loading="lazy" decoding="async"><span><b>${k.name}</b>${k.sub}</span></a>`).join('')}</div>`;

const bar = (label, amount, width, cls = '') => `<p class="${cls}"><span>${label}</span><i style="width:${width}%"></i><b>${amount}</b></p>`;
const PARTS = [
  ['wide', 'Know your real profit, order by order', 'Product cost, packing, courier and ads come off every sale, so you see what you actually kept.',
    `<div class="paper profit">${bar('Customer paid', '₹450', 100)}${bar('Product', '− ₹230', 51, 'cost')}${bar('Courier', '− ₹58', 13, 'cost')}${bar('Packing', '− ₹12', 4, 'cost')}${bar('You keep', '₹150', 33, 'keep')}</div>`, 'mint'],
  ['', 'Win back carts people left', 'A reminder goes on WhatsApp, in English or Marathi, only to customers who said yes.',
    '<div class="bubble"><b>Sai Masala House</b>नमस्कार आशा, तुमच्या कार्टमधील गरम मसाला अजून शिल्लक आहे.<i>6:30 pm</i></div><div class="tap">ऑर्डर पूर्ण करा</div>', 'chat'],
  ['', 'Ads made from your own products', 'Facebook and Instagram ads, measured by real orders. Nothing is spent until you approve it.',
    '<div class="paper ad"><span class="ph ph-khada"></span><b class="t">Khada Masala, fresh this week</b><small>Instagram · ₹200 a day</small><p class="do">Approve this ad</p></div>', 'rani'],
  ['', 'Your name, not ours', 'Your logo, your colours, your own domain, and no PocketLink branding on the page.',
    '<div class="paper web"><p class="url">yourbrand.com</p><span class="ph ph-shop"></span><b class="t">Your Brand</b><small>Verified shop</small></div>', 'haldi'],
  ['', 'See what each courier owes you', 'Cash-on-delivery money, courier by courier, next to what is already in your account.',
    '<div class="paper"><b class="t">Payments this week</b><p class="opt"><span>In your hand</span><b>₹18,420</b></p><p class="opt"><span>With the courier</span><b>₹3,160</b></p></div>', 'night'],
];
const parts = `<div class="bento" tabindex="0" role="group" aria-label="What PocketLink does">${PARTS.map(([size, title, text, scene, kind]) => `<article class="part ${size}"><div class="scene ${kind}" aria-hidden="true">${scene}</div><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>`;

/** `planCards` and `postCard` come from pages.mjs, shared with the pricing and blog pages. */
export const home = ({ planCards, posts }) => ({
  title: 'PocketLink: your own online shop on WhatsApp, 0% commission',
  description: `Give your shop its own online store, with orders, delivery, payments and WhatsApp messages in one dashboard. 0% commission. From ${inr(FROM_PER_MONTH)} a month.`,
  data: [{ '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: 'PocketLink', url: `${ORIGIN}/`, publisher: { '@id': `${ORIGIN}/#org` }, inLanguage: 'en-IN' }, faqData(FAQS)],
  body: `<section class="open">
  <picture><source media="(max-width: 720px)" srcset="/site/home/hero-phone.webp"><source media="(max-width: 1280px)" srcset="/site/home/hero-m.webp"><img src="/site/home/hero.webp" alt="" width="2000" height="1250" fetchpriority="high"></picture>
  <div class="wrap">
    <div class="say"><h1>Open your shop on WhatsApp</h1>
      <p class="lead">Your own online store, with orders, delivery and payments in one place. We take 0% commission.</p>
      <div class="row"><a class="btn" href="/start">Start your shop</a><a class="btn glass" href="/business">See how your page looks</a></div></div>
    <div class="pings" aria-hidden="true"><p><b>New order · ₹450</b>Asha, Solapur · Paid online</p><p><b>Parcel delivered</b>Customer told on WhatsApp</p><small>Example</small></div>
  </div>
</section>

<section class="leaf ink"><div class="wrap">
  <div class="head"><h2>Follow one order, from tap to bank</h2><div class="arrows"><button type="button" data-rail-go="-1" aria-label="Back">${icon('M15 5l-7 7 7 7')}</button><button type="button" data-rail-go="1" aria-label="Next">${icon('M9 5l7 7-7 7')}</button></div></div></div>
  ${order}
  <div class="wrap"><p class="works">Works with <span>WhatsApp</span><span>Razorpay</span><span>Delhivery</span><span>Shadowfax</span><span>India Post</span><span>Facebook</span><span>Instagram</span></p></div>
</section>

<section class="leaf pine"><div class="wrap"><div class="head"><h2>What do you run?</h2><p>Tap yours to see the page your customers would get.</p></div>${kinds}</div></section>

<section class="leaf ink"><div class="wrap"><div class="head"><h2>The whole shop runs from your phone</h2><p>One dashboard, locked with your own PIN. <a href="/product">See everything it does</a></p></div>${parts}</div></section>

<section class="leaf clay"><div class="wrap duo">
  <div class="say"><h2>Guests tap the card on the table. The kitchen gets the order.</h2><p>Every table and room has its own link, for an NFC sticker or a QR code. Orders land on the kitchen screen, and each table keeps one bill.</p><a class="btn cream" href="/restaurants">See it for restaurants</a></div>
  <div class="table" aria-hidden="true"><img src="/site/home/restaurant.webp" alt="" width="1400" height="1000" loading="lazy" decoding="async"><div class="card5"><small>Swad Family Restaurant</small><b>You’re at Table 5</b><p class="do">See the menu and order</p><p>Call a waiter</p></div><div class="ticket"><small>Kitchen · Table 5</small><b>2 × Paneer Tikka</b><b>1 × Veg Biryani (Full)</b></div></div>
</div></section>

<section class="leaf pine"><div class="wrap"><div class="head"><h2>Fewer parcels come back when buyers pay first</h2><p>From about 1,400 parcels sent by PocketLink shops until November 2026.</p></div>
  <div class="back"><p><b>27%</b><i style="height:100%"></i><span>Cash on delivery</span></p><p><b>21%</b><i style="height:78%"></i><span>Cash on delivery, confirmed on WhatsApp</span></p><p class="best"><b>3%</b><i style="height:11%"></i><span>Paid online</span></p></div>
  <p class="foot-note">PocketLink gives you both: online payment, and a “Confirm my order” button for cash buyers. <a href="/blog/stop-cod-parcels-coming-back">How to stop COD parcels coming back</a></p>
  <dl class="nums"><div><dt>60+</dt><dd>shops sell on PocketLink</dd></div><div><dt>0%</dt><dd>commission on every sale</dd></div><div><dt>${FREE_ORDER_MESSAGES}</dt><dd>free WhatsApp confirmations a month</dd></div></dl>
</div></section>

<section class="leaf ink"><div class="wrap"><div class="head"><h2>One plan. Every feature. Pick how long.</h2><p>Prices include GST. Renews by auto-pay, cancel any time. <a href="/pricing">See full pricing</a></p></div>${planCards(true)}</div></section>

<section class="leaf ink flat" id="call"><div class="wrap split"><div class="stack"><h2>Not sure yet? We’ll call you.</h2><p class="lead">Tell us what you sell. We’ll show you how it would look online and answer your questions, in English, मराठी or Hindi. Nothing to pay.</p><a class="wa" href="${esc(waLink('Hi PocketLink, I want to know more about an online shop.'))}">${icon(ICONS.chat, 26)}<span><b>Or chat on WhatsApp</b>+91 84828 40808</span></a></div>${callBack({ where: 'home' })}</div></section>

<section class="leaf ink flat"><div class="wrap"><div class="head"><h2>Guides for shop owners</h2><p><a href="/blog">All articles</a></p></div><div class="grid posts">${posts}</div></div></section>

<section class="leaf ink flat"><div class="wrap narrow"><div class="head"><h2>Questions shop owners ask</h2></div>${faqList(FAQS)}</div></section>

<section class="leaf emerald"><div class="wrap duo begin"><img src="/site/home/kirana.webp" alt="" width="720" height="900" loading="lazy" decoding="async">
  <div class="say"><h2>Take your first order today</h2><ol><li><b>Add your products</b>Photos, prices and sizes, from your phone.</li><li><b>Share your link</b>On WhatsApp status, Instagram, or a QR at the counter.</li><li><b>Pack and ship</b>Orders come in. Book the courier with a tap.</li></ol><div class="row"><a class="btn cream" href="/start">Start your shop</a><a class="btn glass" href="/contact">Talk to us first</a></div></div>
</div></section>`,
});
