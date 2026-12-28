// Every page of the public website, as HTML (founder's mockup, 2026-12-12).
//
// Only things that are live today are promised here: prices, packages and the
// feature list come from the same files the app uses (planLimits, pricingCopy).
// Sample screens use made-up shops and say so.
import { PACKAGES, packagesFor } from '../utils/planLimits.js';
import { PRICING_FAQS, COIN_PRICES, COIN_PACKS, FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';
import { esc, icon, ICONS, KINDS, ORIGIN, waLink, callBack, faqList, faqData, closing, htmlPage } from './layout.mjs';
import { home } from './home.mjs';
import { shops, restaurants, hotels, services, head, inside, months, fourFull, priceAnswer, lowestFrom } from './business.mjs';
import { calculator, trade } from './more.mjs';
import { TRADES } from './trades.mjs';
import { visitsLabel } from './totals.mjs';
import { SITE_PAGES, BLOG_SLUGS } from './paths.mjs';
import { POSTS, dayLabel } from './blog.mjs';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const list = (points) => `<ul class="points">${points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>`;
const rows = (title, items) => `<div class="sample"><p>${esc(title)}<i>Example</i></p>${items.map(([a, b, tag]) => `<div class="line-item"><span><b>${esc(a)}</b><small>${esc(b)}</small></span><em>${esc(tag)}</em></div>`).join('')}</div>`;
const postCard = (p, level = 'h3') => `<a class="card post" href="/blog/${p.slug}"${p.lang === 'mr' ? ' lang="mr"' : ''}><img src="/site/blog/${p.slug}.webp" alt="" width="640" height="336" loading="lazy" decoding="async"><span class="meta">${dayLabel(p.date)} · ${p.minutes} min read${p.lang === 'mr' ? ' · मराठी' : ''}</span><${level}>${esc(p.title)}</${level}><p>${esc(p.description)}</p><i>${p.lang === 'mr' ? 'वाचा' : 'Read it'}</i></a>`;

// ── Prices ──────────────────────────────────────────────────────────────────
// Each business has its own price (BUSINESS_PACKAGES): the first answer is made
// from those, and "are there different plans?" is answered by the page itself.
const PRICE_FAQS = [{ q: 'How much does it cost?', a: priceAnswer() }, ...PRICING_FAQS.filter((f) => !/^How much|^Are there different/.test(f.q))];
const SAME = [['globe', 'Your own page and domain'], ['chat', 'Messages on WhatsApp'], ['phone', 'Works on any phone'], ['bell', 'Alerts for every order'], ['star', 'Reviews from real buyers'], ['sheet', 'Money and statements'], ['ad', 'Facebook and Instagram ads'], ['lock', 'Locked with your PIN']];
const pricing = () => ({
  play: true,
  title: `PocketLink pricing for shops, restaurants, hotels and services, from ${inr(lowestFrom())} a month`,
  description: `Pay for your business only: 3, 6 or 12 months, from ${inr(lowestFrom())} a month. Every feature of your business, GST included, no setup fee and 0% commission on your sales.`,
  data: [faqData(PRICE_FAQS), {
    '@type': 'SoftwareApplication', name: 'PocketLink', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: `${ORIGIN}/pricing`,
    offers: KINDS.flatMap((k) => packagesFor(k.id).map((p) => ({ '@type': 'Offer', name: `${k.name}, ${p.label}`, price: p.price, priceCurrency: 'INR', url: `${ORIGIN}/plans?period=${p.key}&for=${k.id}` }))),
  }],
  body: `<section class="wrap ptop"><h1>Pay for your business only</h1><p class="lead">No setup fee and 0% commission on your sales. Prices include GST.</p>${months()}</section>
<section class="wrap">${fourFull()}<div class="ticks" style="margin-top:26px"><span>Every feature of your business is in it</span><span>Renews by auto-pay so your page never stops</span><span>Cancel any time</span><span>UPI, card or net banking</span></div></section>
<section class="wrap sec"><div class="green"><h2 style="font-size:30px;margin-bottom:8px">Two businesses in one?</h2><p>A hotel with a restaurant pays one price and gets both: rooms and front desk, table ordering and the kitchen screen.</p></div></section>
<section class="wrap sec">${head('The same for everyone')}${inside(SAME)}</section>
<section class="wrap sec split" style="align-items:flex-start">
  <div class="stack"><p class="eyebrow">WhatsApp Coins</p><h2>Pay only for the messages you send</h2><p class="dim">Coins pay for the WhatsApp messages PocketLink sends for you. 1 Coin = ₹0.50. Every package includes ${FREE_ORDER_MESSAGES} free order confirmations a month. Coins never expire, and a message that can't be sent gives its Coins back.</p><div class="row" style="gap:10px;width:100%">${COIN_PACKS.map((p) => `<div class="card" style="flex:1 1 130px;padding:14px;border-radius:16px"><b style="font-size:21px;color:#fff">${esc(p.price)}</b><p class="dim" style="font-size:13.5px">${Number(p.total).toLocaleString('en-IN')} Coins</p></div>`).join('')}</div></div>
  <div><table class="coins"><thead><tr><th scope="col">Message</th><th scope="col">Cost</th></tr></thead><tbody><tr><th scope="row">Order confirmation, first ${FREE_ORDER_MESSAGES} each month</th><td class="free">Free</td></tr>${COIN_PRICES.map((c) => `<tr><th scope="row">${esc(c.what)}</th><td>${c.coins} Coin${c.coins === 1 ? '' : 's'}</td></tr>`).join('')}</tbody></table></div>
</section>
<section class="wrap sec"><div class="panel"><h2 style="font-size:28px">If your plan ends</h2><p class="dim" style="margin:8px 0 22px">Orders already placed can always be shipped. Renew at any step and everything comes back at once. Nothing is deleted.</p>
  <div class="grid" style="--min:210px;gap:14px"><div class="stage" style="background:#2a2410"><b style="color:#fcd34d">The week before</b>Your dashboard reminds you, with a Renew button.</div><div class="stage" style="background:#2c1515"><b style="color:#fca5a5">Days 1 to 7</b>Everything keeps working while you renew.</div><div class="stage" style="background:#2c1c0e"><b style="color:#fdba74">Days 8 to 30</b>Orders still come in. Editing products, offers, marketing messages and Stats pause.</div><div class="stage" style="background:#16231e"><b style="color:#cbd7d0">From day 31</b>The page shows “Closed for now” until you renew.</div></div></div></section>
<section class="wrap narrow sec"><h2 style="margin-bottom:20px">Pricing questions</h2>${faqList(PRICE_FAQS)}</section>
<section class="wrap narrow sec">${callBack({ where: 'pricing', title: 'Want to talk it over first?' })}</section>
${closing('Start with the phone in your hand.')}`,
});

// ── Product ─────────────────────────────────────────────────────────────────
const PRODUCT = [
  ['shop', 'Online shop', 'A shop page your customers open in one tap', 'Built for phones, with your logo, colours and products. Buyers need no app and no login.', ['Unlimited products with sizes, colours, stock and “Only 3 left”', 'Your own link, QR poster and your own domain (yourbrand.com)', 'Offers, coupons and Buy 1 Get 1 deals', 'Verified reviews, bestseller and “N sold” badges'],
    ['Your shop page', [['pocketlink.store/sai', 'Or your own domain', 'Live'], ['Garam Masala 200 g', '₹240 · 128 sold', 'Bestseller'], ['Festival offer', '20% off gift boxes', 'Offer on']]]],
  ['manage', 'Manage dashboard', 'Every order in one list, with an alert the moment it comes', 'On your phone or computer, locked with your own PIN. See the address, confirm, ship and mark paid.', ['New-order sound and buzz, and a WhatsApp alert', 'Customers list with export, and abandoned carts you can win back', 'Search every order, ever', 'A kitchen screen with its own PIN (restaurants)'],
    ['Orders', [['Asha Rao · ₹480', 'Paid online · 2 items', 'New'], ['Imran Shaikh · ₹230', 'COD, confirmed on WhatsApp', 'Confirmed'], ['Priya Joshi · ₹270', 'Shadowfax · out for delivery', 'Shipped']]]],
  ['payments', 'Payments and Hisaab', 'Money straight into your own account', 'Connect your own Razorpay. PocketLink never holds your money and takes 0% commission.', ['UPI, cards and net banking, or cash on delivery, or turn COD off', 'Payment links to turn a COD order into prepaid', 'COD money: what each courier still owes you', 'Sales statements in PDF and Excel, and real profit after every cost'],
    ['Payments this week', [['₹18,420 in your hand', 'Online and delivered COD', 'Received'], ['₹3,160 coming in', 'COD with the courier', 'Coming'], ['Profit ₹6,880', 'After product, packing, courier, ads', 'Real profit']]]],
  ['delivery', 'Delivery', 'Book the courier without leaving the order', 'Pick the courier for each order, print the label and let PocketLink tell the customer.', ['Delhivery and Shadowfax built in, on your own courier account', 'India Post bulk-booking sheet, or your own delivery boy', 'A tracking page with your shop’s name and logo', 'RTO protection flags risky COD orders before you ship'],
    ['Ship this order', [['Delhivery', 'Across India', 'Book'], ['Shadowfax', 'Across India', 'Book'], ['Own delivery boy', 'In your town', 'Your cost']]]],
  ['whatsapp', 'WhatsApp automation', 'WhatsApp messages that send themselves', 'Official WhatsApp Business messages. You pay only for what you send, in Coins.', [`“Confirm my order” on cash-on-delivery orders: ${FREE_ORDER_MESSAGES} free a month`, 'Shipped, out for delivery, delivery failed and delivered updates', 'Cart reminders and offers, in English or Marathi, to customers who said yes', 'Review requests after delivery'],
    ['Sent today', [['Order confirmations', '14 sent · 13 confirmed', 'Free'], ['Shipping updates', '22 sent', '22 Coins'], ['Cart reminders', '6 sent · 2 came back', '18 Coins']]]],
  ['grow', 'Ads and growth', 'Facebook and Instagram ads, made and measured for you', 'Connect with Meta, pick a product and a budget. Nothing spends until you approve it.', ['Ads built from your products and real sales', 'Meta Pixel and Conversions API, also on your own domain', 'A listing on the PocketLink Marketplace', 'Featured Store add-on for more reach'],
    ['Your ads', [['Garam Masala · Instagram', 'Orders counted from your shop, not guesses', 'Running'], ['Gift boxes · Facebook', 'Waiting for your OK', 'Draft']]]],
  ['numbers', 'Stats and AI', 'Know what sells and what to do next', 'Stats on views, orders and profit, and an AI that reads them for you.', ['Views, orders, bestsellers and repeat customers', 'AI business insights and an AI assistant', 'What customers searched for that you don’t sell', 'A knowledge file for your WhatsApp AI bot'],
    ['AI insight', [['Kala Masala sells more on weekends', 'Run an offer on Friday', 'Idea'], ['12 people searched for “chai masala”', 'You don’t sell it yet', 'Missed']]]],
];
const product = () => ({
  title: 'What PocketLink does: online shop, orders, payments, delivery and WhatsApp',
  description: 'Your online shop, the Manage dashboard, payments, courier booking, WhatsApp messages, ads and profit reports, all working together.',
  body: `<section class="wrap" style="padding-top:64px;padding-bottom:22px"><div class="stack"><p class="eyebrow">Product</p><h1 style="max-width:860px">Everything a shop needs, from the first order to the money in the bank.</h1><p class="lead" style="max-width:700px">Your online shop, the Manage dashboard, delivery, payments and WhatsApp work together, so nothing is copied by hand.</p><nav class="jump" aria-label="On this page">${PRODUCT.map(([id, e]) => `<a href="#${id}">${e}</a>`).join('')}</nav></div></section>
<div class="wrap" style="display:grid;grid-template-columns:minmax(0,1fr);gap:24px;padding-top:24px">${PRODUCT.map(([id, eyebrow, title, text, points, sample], i) => `<section class="panel split${i % 2 ? ' flip' : ''}" id="${id}" style="scroll-margin-top:90px"><div class="stack" style="gap:12px"><p class="eyebrow">${eyebrow}</p><h2 style="font-size:31px">${title}</h2><p class="dim">${text}</p>${list(points)}</div>${rows(...sample)}</section>`).join('')}</div>
<section class="wrap narrow sec">${callBack({ where: 'product', title: 'See it with your own products' })}</section>
${closing(`All of it from ${inr(lowestFrom())} a month.`)}`,
});

// ── Meta partner ────────────────────────────────────────────────────────────
const META_POINTS = [
  ['WhatsApp Business Platform', 'Official WhatsApp messages', 'Order confirmations, shipping updates, cart reminders and review requests go out as WhatsApp Business messages, with templates approved by Meta.'],
  ['Marketing API', 'Facebook and Instagram ads from your dashboard', 'PocketLink builds ads from your products through Meta’s official Marketing API and shows what each one really sold.'],
  ['Pixel and Conversions API', 'Sales tracking that holds up', 'Views, add to cart and orders are sent to Meta from your shop and from our servers, so your ads learn from real buyers, on your own domain too.'],
  ['Verified', 'Checked by Meta', 'Tech Providers are verified by Meta before they can connect businesses to its platforms. Seniqify passed that check on 31 August 2026.'],
];
const metaPartner = () => ({
  theme: 'meta',
  title: 'PocketLink and Meta: built by a verified Meta Tech Provider',
  description: 'PocketLink is made by Seniqify, verified by Meta as a Tech Provider. WhatsApp messages, Facebook and Instagram ads and sales tracking run on Meta’s official platforms.',
  body: `<section style="background:#0866FF"><div class="wrap split" style="padding-top:64px;padding-bottom:64px"><div class="stack" style="flex:1 1 560px"><p class="eyebrow" style="color:#dbe8ff">Meta Tech Provider</p><h1>Built on Meta's official tools, by a verified Meta Tech Provider.</h1><p class="lead" style="color:#eaf1ff;max-width:760px">PocketLink is made by Seniqify, verified by Meta as a Tech Provider on 31 August 2026. Your WhatsApp messages, Facebook and Instagram ads and sales tracking run through Meta's own official platforms, not workarounds.</p></div></div></section>
<section class="wrap sec"><h2 style="margin-bottom:26px">What it means for your shop</h2><div class="grid" style="--min:420px">${META_POINTS.map(([tag, t, x]) => `<article class="card feature"><p class="eyebrow" style="color:var(--glow);font-size:12.5px">${tag}</p><h3 style="font-size:21px">${t}</h3><p>${x}</p></article>`).join('')}</div></section>
<section class="wrap sec"><div class="panel split"><div class="stack" style="gap:10px"><h2 style="font-size:28px">Your account stays yours</h2><p class="dim">You connect with Facebook Login for Business and choose exactly which pages and ad accounts to share. You can take the access back from Facebook at any time.</p></div>${list(['We never see or store your Facebook password', 'Access keys are kept on our servers, never in your browser', 'No ad spends money until you approve it', 'Customers get marketing messages only if they said yes'])}</div></section>
<section class="wrap sec last"><div class="panel split" style="background:var(--band);border-color:var(--edge)"><div class="stack" style="gap:8px;flex:1 1 460px"><p class="eyebrow">Coming next</p><h2 style="font-size:28px">WhatsApp messages from your own business number</h2><p class="dim">As a Tech Provider we can connect your own number to the WhatsApp Business Platform, so customers see your shop's name, not ours.</p></div><div style="flex:0 1 auto"><a class="btn" href="/contact">Tell me when it's ready</a></div></div></section>`,
});

// ── About ───────────────────────────────────────────────────────────────────
const STORY = [
  ['July 2026', 'Delivery tools, abandoned-cart recovery, payment requests and review links for every shop.'],
  ['August 2026', 'Online payments into each shop’s own Razorpay, Delhivery shipping across India, restaurant menus and real profit tracking.'],
  ['31 August 2026', 'Seniqify, which builds PocketLink, is verified by Meta as a Tech Provider.'],
  ['September 2026', '“Confirm my order” on WhatsApp for cash-on-delivery orders, and verified customer reviews.'],
  ['November 2026', 'Shadowfax and a courier choice on every order, India Post bulk booking, WhatsApp Coins and cart reminders in Marathi.'],
  ['30 November 2026', 'Table ordering for restaurants: a link for every table, a kitchen screen and table bills.'],
  ['December 2026', 'Rooms and room service for hotels, and every shop can connect its own domain.'],
];
// The people who lead PocketLink (founder, 2026-12-22; mockup canvas EiRSoNcodWhchrVjosZxnR).
// Photos: public/site/team/, 600 x 750.
const TEAM = [
  { photo: 'sagar-gaikwad', name: 'Sagar Gaikwad', role: 'MD', text: 'As the Managing Director at PocketLink, Sagar is leading daily execution and strategies. His highest education is Master of Science. With more than 8 years of experience in the IT industry managing various responsibilities, he specializes in scaling teams and delivering quantitative results.' },
  { photo: 'roshan-chavan', name: 'Roshan Chavan', role: 'CEO & Director', text: 'Before PocketLink, Roshan worked at Livspace. Known for strong marketing and for carrying a plan all the way to results, Roshan leads how PocketLink grows and how it reaches shop owners across India.' },
  { photo: 'rohit-chavan', name: 'Rohit Chavan', role: 'CTO', text: 'Rohit holds a degree in computer science and spent more than 6 years at leading IT companies. Rohit then went freelance, building custom software for many organisations. Rohit’s speciality is automating technology and operations: the same thinking behind how PocketLink confirms orders, books couriers and sends WhatsApp updates by itself.' },
];
const team = () => `<section class="wrap sec" id="team"><div class="stack" style="gap:12px;max-width:760px;margin-bottom:32px"><p class="eyebrow">Our team</p><h2>The people behind PocketLink</h2><p class="lead">PocketLink is built in Solapur, Maharashtra. Meet the people who lead it.</p></div>
<div class="team">${TEAM.map((p) => `<article class="card person"><img src="/site/team/${p.photo}.webp" alt="${esc(p.name)}" width="600" height="750" loading="lazy" decoding="async"><div class="bio"><h3>${esc(p.name)}</h3><p class="job">${esc(p.role)}</p><p>${esc(p.text)}</p></div></article>`).join('')}</div>
<div class="team-call"><p class="dim">Want to talk to us about your shop? We call back in English, मराठी or Hindi.</p><a class="btn" href="/contact">Book a free demo</a></div></section>`;

const about = ({ visits }) => ({
  title: 'About PocketLink: online shops for India’s small businesses, made in Solapur',
  description: 'PocketLink turns selling on WhatsApp into a real online shop, with orders, delivery, payments and messages handled in one place. Made in Solapur, Maharashtra.',
  body: `<section class="wrap" style="padding-top:68px;padding-bottom:40px"><div class="split" style="align-items:flex-end;gap:44px"><div class="stack" style="flex:1 1 520px"><p class="eyebrow">About us</p><h1>We build the online shop India's small businesses actually use.</h1></div><p class="lead">Most small shops already sell on WhatsApp: photos sent one by one, prices typed again and again, addresses lost in chats. PocketLink turns that into a real shop, with a dashboard that handles orders, delivery, payments and messages, so the owner can get back to the counter.</p></div></section>
<section class="wrap"><div class="grid" style="--min:220px;gap:16px">${[[visits, 'visits to PocketLink shops so far'], ['0%', 'commission on every sale'], ['3', 'languages we help you in: English, मराठी and Hindi']].map(([n, t]) => `<div class="card"><p class="big" style="font-size:40px">${n}</p><p class="dim" style="font-size:15px">${t}</p></div>`).join('')}</div></section>
<section class="band"><div class="wrap" style="padding-top:60px;padding-bottom:60px"><h2 style="margin-bottom:26px">What we believe</h2><div class="grid" style="--min:240px;gap:24px">${[['Your money stays yours', 'Payments go straight into your own account. We never take a cut of your sales.'], ['Every feature, no tiers', 'You pay for your kind of business and get everything made for it. Nothing is locked behind an upgrade.'], ['Made for the phone in your hand', 'Built for Indian shops, their customers and the languages they speak.'], ['The customer always gets their order', 'Whatever happens with your plan, an order that was placed can always be shipped.']].map(([t, x]) => `<div><h3 style="margin-bottom:8px">${t}</h3><p class="dim" style="font-size:15px">${x}</p></div>`).join('')}</div></div></section>
<section class="wrap sec"><h2>Our story so far</h2><p class="dim" style="margin:8px 0 26px">What we shipped in 2026:</p><ul class="story">${STORY.map(([w, t]) => `<li><b>${w}</b>${t}</li>`).join('')}</ul></section>
${team()}
<section class="wrap sec last"><div class="row"><div class="panel stack" style="flex:1 1 420px;background:var(--band);border-color:#1f6b50;gap:10px"><h2 style="font-size:26px">The company</h2><p class="dim">PocketLink is built by Seniqify, a verified Meta Tech Provider, in Solapur, Maharashtra.</p><p class="dim">Registered company: POKETLINK PRIVATE LIMITED, Solapur, Maharashtra.</p></div><div class="panel stack" style="flex:1 1 420px;gap:12px"><h2 style="font-size:26px">See what your page will look like</h2><p class="dim">Pick your business and see what your customers will see.</p><div class="row" style="gap:10px">${KINDS.map((k) => `<a class="btn line sm" href="${k.href}">${k.name}</a>`).join('')}</div></div></div></section>`,
});

// ── Contact ─────────────────────────────────────────────────────────────────
const contact = () => ({
  title: 'Contact PocketLink: book a free demo or chat on WhatsApp',
  description: 'Book a free demo, ask about pricing or get help with your shop. Talk to a real person in English, Marathi or Hindi.',
  data: [{ '@type': 'ContactPoint', contactType: 'sales', telephone: '+91-84828-40808', email: 'hello@pocketlink.store', areaServed: 'IN', availableLanguage: ['en', 'mr', 'hi'] }],
  body: `<section class="wrap sec"><div class="split" style="align-items:flex-start;gap:40px">
  <div class="stack" style="gap:18px"><p class="eyebrow">Contact us</p><h1 style="font-size:clamp(32px,4.6vw,48px)">Talk to a real person about your shop.</h1><p class="lead">Book a free demo, ask about pricing or get help with your dashboard.</p>
    <a class="wa" style="width:100%" href="${esc(waLink('Hi PocketLink, I have a question.'))}">${icon(ICONS.chat, 26)}<span><b>Chat on WhatsApp</b>+91 84828 40808</span></a>
    <div class="grid" style="--min:200px;gap:14px;width:100%"><div class="card" style="padding:18px"><p class="eyebrow">Email</p><p style="margin-top:6px;font-weight:700"><a href="mailto:hello@pocketlink.store">hello@pocketlink.store</a></p></div><div class="card" style="padding:18px"><p class="eyebrow">We call between</p><p style="margin-top:6px;font-weight:700">9:30 am and 8 pm</p></div><div class="card" style="padding:18px"><p class="eyebrow">Where we are</p><p style="margin-top:6px;font-weight:700">Solapur, Maharashtra</p></div></div></div>
  ${callBack({ where: 'contact', full: true, title: 'Book a free demo', text: 'We’ll call you and show you how your shop would look online.' })}
</div></section>
<section class="band"><div class="wrap" style="padding-top:48px;padding-bottom:60px"><h2 style="font-size:26px;margin-bottom:20px">Already on PocketLink?</h2><div class="grid" style="--min:240px;gap:16px">${[['/start', 'Sign in to your dashboard', 'With your WhatsApp number'], [esc(waLink('Hi PocketLink, I need help with my shop.')), 'Get help with your shop', 'Message us on WhatsApp'], ['/plans', 'Renew your plan', `3, 6 or 12 months, from ${inr(PACKAGES[0].price)}`]].map(([h, t, x]) => `<a class="card" style="text-decoration:none;color:inherit;background:var(--page)" href="${h}"><b style="display:block;font-size:17px;color:#fff">${t}</b><span class="dim" style="font-size:14.5px">${x}</span></a>`).join('')}</div></div></section>`,
});

// ── Blog ────────────────────────────────────────────────────────────────────
const blog = () => ({
  title: 'PocketLink blog: selling online, for small shops in India',
  description: 'Short, practical guides in English and Marathi: selling on WhatsApp, pricing, building a brand, marketplaces, fewer COD returns, online payments, Instagram and product photos.',
  data: [{ '@type': 'Blog', '@id': `${ORIGIN}/blog#blog`, name: 'PocketLink blog', url: `${ORIGIN}/blog`, blogPost: POSTS.map((p) => ({ '@type': 'BlogPosting', headline: p.title, url: `${ORIGIN}/blog/${p.slug}`, datePublished: p.date, inLanguage: p.lang === 'mr' ? 'mr-IN' : 'en-IN' })) }],
  body: `<section class="wrap" style="padding-top:60px;padding-bottom:30px"><div class="stack" style="gap:14px"><p class="eyebrow">Blog</p><h1 style="max-width:820px">Sell more, waste less. Short guides for shop owners.</h1><p class="lead" style="max-width:680px">Written for small shops in India, in English and मराठी. No jargon.</p></div></section>
<section class="wrap"><div class="grid posts">${POSTS.map((p) => postCard(p, 'h2')).join('')}</div></section>
<section class="wrap narrow sec last">${callBack({ where: 'blog', title: 'Rather talk to someone?' })}</section>`,
});
const article = (p) => {
  const mr = p.lang === 'mr';
  const more = [...POSTS.filter((x) => x.slug !== p.slug && x.lang === p.lang), ...POSTS.filter((x) => x.lang !== p.lang)].slice(0, 3);
  return {
    type: 'article', lang: p.lang, published: p.date, image: `/site/blog/${p.slug}.jpg`, title: `${p.title} | PocketLink`, description: p.description,
    data: [{ '@type': 'BlogPosting', headline: p.title, description: p.description, datePublished: p.date, dateModified: p.updated || p.date, inLanguage: mr ? 'mr-IN' : 'en-IN', mainEntityOfPage: `${ORIGIN}/blog/${p.slug}`, image: `${ORIGIN}/site/blog/${p.slug}.jpg`, author: { '@id': `${ORIGIN}/#org` }, publisher: { '@id': `${ORIGIN}/#org` } },
      { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Blog', item: `${ORIGIN}/blog` }, { '@type': 'ListItem', position: 2, name: p.title, item: `${ORIGIN}/blog/${p.slug}` }] }],
    body: `<article class="article"><p class="crumbs"><a href="/blog">${mr ? 'ब्लॉग' : 'Blog'}</a></p><h1>${esc(p.title)}</h1><p class="by">PocketLink · ${dayLabel(p.date, mr)} · ${p.minutes} ${mr ? 'मिनिटांचे वाचन' : 'min read'}</p><img class="cover" src="/site/blog/${p.slug}.jpg" alt="" width="1200" height="630" fetchpriority="high"><div class="prose">${p.html}</div></article>
<section class="wrap" style="max-width:788px;padding-top:24px">${callBack({ where: `blog ${p.slug}`.slice(0, 40), mr, ...(mr ? { title: 'तुमच्या दुकानासाठी मदत हवी आहे?', text: 'तुमचा नंबर द्या. PocketLink मधून तुम्हाला मराठीत फोन येईल.' } : { title: 'Want help doing this for your shop?' }) })}</section>
<section class="wrap sec last"><h2 style="font-size:26px;margin-bottom:20px">${mr ? 'आणखी वाचा' : 'Read next'}</h2><div class="grid posts">${more.map((x) => postCard(x)).join('')}</div></section>`,
  };
};

const IN_MARATHI = Object.fromEntries(Object.entries({ shops, restaurants, hotels, services }).map(([name, make]) => [`${name}-mr`, () => make({ lang: 'mr' })]));
const PAGES = { home, 'home-mr': (o) => home({ ...o, lang: 'mr' }), pricing, product, shops, restaurants, hotels, services, ...IN_MARATHI, 'meta-partner': metaPartner, about, contact, blog, 'cod-calculator': calculator };

/** The whole HTML of one address, or null. `assets` = { css, js, visits? } (visits: the counted total, see totals.mjs). */
export function renderSite(path, assets) {
  if (TRADES.some((t) => path === `/for/${t.slug}`)) return htmlPage({ ...trade(path), path }, assets);
  if (Object.hasOwn(SITE_PAGES, path)) return htmlPage({ ...PAGES[SITE_PAGES[path]]({ visits: visitsLabel(assets.visits) }), path }, assets);
  const post = path.startsWith('/blog/') && BLOG_SLUGS.includes(path.slice(6)) ? POSTS.find((p) => p.slug === path.slice(6)) : null;
  return post ? htmlPage({ ...article(post), path }, assets) : null;
}
