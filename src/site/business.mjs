// One page per kind of business: /shops, /restaurants, /hotels, /services
// (founder's mockup, approved 2026-12-28), and the same four in Marathi under
// /mr. Each has its own colour, photo, a part to try (play.mjs), its own price
// (BUSINESS_PACKAGES) and its own questions. The words are in business-text.mjs;
// this file is the shape. Building blocks here are shared with the home and
// price pages.
//
// Only what is live today may be promised. Shops, guests and orders are made up.
import { packagesFor, fromPerMonthFor, packagePerMonth } from '../utils/planLimits.js';
import { esc, icon, ICONS, KINDS, ORIGIN, kindHref, kindWords, startLink, waLink, callBack, faqList, faqData } from './layout.mjs';
import { EN, MR } from './business-text.mjs';
import { wordsIn, fill } from './play-text.mjs';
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

/**
 * One business in one language: its words (`t`), the words all four share (`c`)
 * and the blocks that are the same on each page. Marathi (lang 'mr') has the
 * address of the English page with /mr in front.
 */
function business(id, lang) {
  const mr = lang === 'mr', all = mr ? MR : EN, t = all[id], c = all.common, k = kindOf(id);
  const path = kindHref(k, mr), label = (p) => c.plans[p.key], choose = (p) => fill(c.choose, { label: label(p) });
  const fromLine = `<p class="count">${fill(c.from, { n: rs(fromPerMonthFor(id)) })}</p>`;
  const plan = (p) => { const hot = p.key === 'halfyearly'; return `<article class="plan${hot ? ' hot' : ''}"><header><h3>${label(p)}</h3>${p.tag ? `<span class="badge">${c.tags[p.key]}</span>` : ''}</header><p class="price">${rs(p.price)}</p><p class="dim">${fill(c.month, { n: rs(packagePerMonth(p)) })}</p><a class="btn" href="${buyLink(id, p)}">${choose(p)}</a></article>`; };
  const crumbs = { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'PocketLink', item: `${ORIGIN}${mr ? '/mr' : '/'}` }, { '@type': 'ListItem', position: 2, name: kindWords(k, mr)[0], item: `${ORIGIN}${path}` }] };
  const offer = { '@type': 'SoftwareApplication', name: t.app, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: `${ORIGIN}${path}`, offers: packagesFor(id).map((p) => ({ '@type': 'Offer', name: label(p), price: p.price, priceCurrency: 'INR', url: `${ORIGIN}/plans?period=${p.key}&for=${id}` })) };
  return {
    t, c, l: mr ? 'mr' : 'en', fromLine,
    /** The top: its photo, one promise, two buttons and its price. */
    hero: ({ who, front }) => `<section class="open">${who}<div class="wrap"><div class="say"><h1>${t.h1}</h1><p class="lead">${t.lead}</p><div class="row"><a class="btn" href="${startLink(id)}">${t.start}</a><a class="btn glass" href="#try">${c.tryIt}</a></div>${fromLine}</div>${front}</div></section>`,
    /** Under a part to try: a full sample to open, and what is still in English. */
    note: t.note ? `<p class="foot-note">${t.note}</p>` : '',
    /** Everything else that is in it; `icons` go with the lines of `inside`. */
    allInside: (icons) => `<section class="leaf ink"><div class="wrap">${head(c.all)}${inside(icons.map((i, n) => [i, t.inside[n]]))}</div></section>`,
    /** Prices, the call-back form, questions and the steps to begin. */
    end: (picture) => `<section class="leaf ink flat" id="price"><div class="wrap">${head(t.planTitle, t.planText)}<div class="plans">${packagesFor(id).map(plan).join('')}</div><p class="foot-note">${c.renew}</p></div></section>
${callUs({ where: `${k.href.slice(1)}${mr ? ' marathi' : ''}`, mr, title: t.callTitle, text: t.callText, chat: c.chat, wa: t.wa, form: c.form })}
<section class="leaf ink flat"><div class="wrap narrow">${head(t.faqTitle)}${faqList(t.faqs)}</div></section>
${begin({ picture, title: t.beginTitle, steps: t.begin, start: t.start, href: startLink(id), ask: c.ask })}`,
    page: (body) => ({ lang: mr ? 'mr' : 'en', play: true, alternates: { 'en-IN': k.href, 'mr-IN': kindHref(k, true), 'x-default': k.href }, title: t.title, description: fill(t.description, { from: rs(fromPerMonthFor(id)) }), data: [crumbs, offer, faqData(t.faqs)], body }),
  };
}
const wide = (src, small, w, h, cls = 'who') => `<img class="${cls}" src="${src}" srcset="${small[0]} ${small[1]}w, ${src} ${w}w" sizes="(max-width: 720px) 100vw, ${cls === 'who' ? '52vw' : '100vw'}" alt="" width="${w}" height="${h}" fetchpriority="high">`;
const card = ([title, text]) => `<article class="card feature"><h3>${title}</h3><p>${text}</p></article>`;
const tableCard = ([shop, name, line], qr) => `<div class="tentc"><small>${shop}</small><img src="${DIR}${qr}.svg" alt="" width="150" height="150" loading="lazy"><b>${name}</b><span>${line}</span></div>`;

// ── Shop ────────────────────────────────────────────────────────────────────
const bar = (label, amount, width, cls = '') => `<p class="${cls}"><span>${label}</span><i style="width:${width}%"></i><b>${amount}</b></p>`;
const packet = (img, name, one, price) => `<div class="it"><span class="ph ph-${img}"></span><span>${name}<small>${one}</small></span><b>${price}</b></div>`;
/** One order in five drawings: [colour, drawing]. `d` = the words in them. */
const oneOrder = (d) => [
  ['photo', `${photo(`${HOME}customer.webp`, 640, 800)}<div class="link"><span class="ph ph-shop"></span><span><b>${d.shop}</b>pocketlink.store</span></div>`],
  ['haldi', `<div class="paper"><b class="t">${d.complete}</b>${packet('garam', d.packets[0], d.packet, '₹240')}${packet('mirchi', d.packets[1], d.packet, '₹160')}<p class="sum"><span>${d.delivery}</span><b>₹50</b></p><p class="do">${d.pay}</p></div>`],
  ['chat', `<div class="bubble"><b>${d.shop}</b>${d.thanks}<br>${d.packets[0]} × 1<br>${d.packets[1]} × 1<br>${d.total}<i>10:04</i></div><div class="bubble me">${d.reply}<i>10:05</i></div>`],
  ['night', `<div class="paper"><p class="new">${d.fresh}</p><b class="t">${d.who}</b><small>${d.what}</small><p class="opt on"><span>Delhivery</span><b>₹62</b></p><p class="opt"><span>Shadowfax</span><b>₹58</b></p><p class="opt"><span>${d.own}</span><b>${d.town}</b></p><p class="do">${d.book}</p></div>`],
  ['photo low', `${photo(`${HOME}parcel.webp`, 720, 900)}<div class="got"><small>${d.got[0]}</small><b>₹450</b><span>${d.got[1]}</span></div>`],
];
/** What the owner gets: [size, colour, drawing]. The reminder is really sent in Marathi too. */
const shopParts = (d) => [
  ['wide', 'mint', `<div class="paper profit">${bar(d.profit[0], '₹450', 100)}${bar(d.profit[1], '− ₹230', 51, 'cost')}${bar(d.profit[2], '− ₹58', 13, 'cost')}${bar(d.profit[3], '− ₹12', 4, 'cost')}${bar(d.profit[4], '₹150', 33, 'keep')}</div>`],
  ['', 'chat', `<div class="bubble" lang="mr"><b>${d.shop}</b>नमस्कार आशा, तुमच्या कार्टमधील गरम मसाला अजून शिल्लक आहे.<i>6:30</i></div><div class="tap" lang="mr">ऑर्डर पूर्ण करा</div>`],
  ['', 'haldi', `<div class="paper web"><p class="url">yourbrand.com</p><span class="ph ph-shop"></span><b class="t">${d.brand[0]}</b><small>${d.brand[1]}</small></div>`],
];
export function shops({ lang } = {}) {
  const { t, c, l, hero, note, allInside, end, page } = business('shop', lang), x = play.shopStart(undefined, l), trades = wordsIn(l).shop.trades;
  return page(`${hero({
    who: wide(`${HOME}pooja.webp`, [`${HOME}pooja-m.webp`, 720], 1152, 1440),
    front: `<div class="front" aria-hidden="true"><span class="handset">${photo(`${HOME}shop-phone.webp`, 620, 1342)}</span><p class="ping"><b>${t.ping[0]}</b>${t.ping[1]}</p></div>`,
  })}
<section class="leaf pine" id="try"><div class="wrap">${head(t.tryTitle)}
  ${picker('trade', t.trade, Object.entries(play.TRADE).map(([k, y]) => [k, trades[k][0], `<span class="pp">${pic(y.pic)}</span>`]), 'trd')}
  <div class="store"><div class="shopw" id="shopw" style="--b:${play.TRADE[x.trade].c}"><div class="sh" id="shopn">${play.shopName(x)}</div><div class="shelf" id="shelf">${play.shelf(x)}</div><div class="cart off" id="cart" aria-live="polite">${play.cart(x)}</div></div><div class="side1"><p class="who1">${t.you}</p><div class="handset hs" id="mine" style="--b:${play.TRADE[x.trade].c}" aria-live="polite">${play.ownerPhone(x)}</div></div></div>
  ${note}</div></section>
<section class="leaf ink"><div class="wrap"><div class="head"><h2>${t.orderTitle}</h2>${arrows(c.back, c.next)}</div></div><div class="rail" data-rail tabindex="0" role="group" aria-label="${t.orderLabel}">${oneOrder(t.draw).map(([tone, scene], i) => `<article class="step"><div class="scene ${tone}" aria-hidden="true">${scene}</div><p class="when">${t.order[i][0]}</p><h3>${t.order[i][1]}</h3><p>${t.order[i][2]}</p></article>`).join('')}</div>
  <div class="wrap"><p class="works">${t.works} <span>WhatsApp</span><span>Razorpay</span><span>Delhivery</span><span>Shadowfax</span><span>India Post</span><span>Facebook</span><span>Instagram</span></p></div></section>
<section class="leaf ink flat"><div class="wrap">${head(t.partsTitle, t.partsText)}<div class="bento" tabindex="0" role="group" aria-label="${t.partsLabel}">${shopParts(t.draw).map(([size, tone, scene], i) => `<article class="part ${size}"><div class="scene ${tone}" aria-hidden="true">${scene}</div><h3>${t.parts[i][0]}</h3><p>${t.parts[i][1]}</p></article>`).join('')}</div></div></section>
<section class="leaf pine"><div class="wrap">${head(t.backTitle, t.backText)}<div class="back">${[['27%', 100], ['21%', 78], ['3%', 11]].map(([n, h], i) => `<p${i === 2 ? ' class="best"' : ''}><b>${n}</b><i style="height:${h}%"></i><span>${t.bars[i]}</span></p>`).join('')}</div><p class="foot-note">${t.backNote}</p><p style="margin-top:20px"><a class="btn glass" href="/cod-calculator">${t.backLink}</a></p></div></section>
${allInside(['tag', 'gift', 'box', 'star', 'half', 'off', 'ad', 'qr', 'globe', 'sheet', 'bell', 'lock'])}
${end('parcel')}`);
}

// ── Restaurant ──────────────────────────────────────────────────────────────
export function restaurants({ lang } = {}) {
  const { t, l, hero, note, allInside, end, page } = business('restaurant', lang), x = play.foodStart(l);
  return page(`${hero({
    who: wide(`${DIR}chef.webp`, [`${DIR}chef-m.webp`, 720], 1100, 1109),
    front: `<div class="front tent" aria-hidden="true"><p class="ping"><b>${t.ping[0]}</b>${t.ping[1]}</p>${tableCard(t.card, 'qr-restaurant')}</div>`,
  })}
<section class="leaf clay" id="try"><div class="wrap">${head(t.tryTitle)}<div class="seg3" role="group" aria-label="${t.going}">${Object.entries(wordsIn(l).food.where).map(([k, [name]]) => `<button type="button" data-to="${k}" aria-pressed="${k === x.to}">${name}</button>`).join('')}</div>
  <div class="kit"><div class="handset hs wide1" style="--b:#c2410c"><div class="scr"><div class="hd">${t.card[0]}<small id="where">${play.place(x)}</small></div><div class="lg" role="group" aria-label="${t.langs}">${play.LANGS.map((name, i) => `<button type="button" data-lang="${i}" aria-pressed="${i === x.lang}">${name}</button>`).join('')}</div><div class="dishes" id="dishes" tabindex="0" role="group" aria-label="${t.menu}">${play.dishes(x)}</div><div class="cart off" id="food" aria-live="polite">${play.foodCart(x)}</div></div></div><div class="tablet" id="kitchen" aria-live="polite">${play.kitchen(x)}</div></div>
  ${note}</div></section>
<section class="leaf ink"><div class="wrap">${head(t.tablesTitle, t.tablesText)}<div class="floor"><div class="tbls" id="tables">${play.tables(x)}</div><div class="paperb" id="bill" aria-live="polite">${play.tableBill(x)}</div></div></div></section>
<section class="leaf ink flat"><div class="wrap"><div class="grid" style="--min:300px">${t.parts.map(card).join('')}</div></div></section>
${allInside(['clock', 'globe', 'box', 'tag', 'half', 'print', 'star', 'sheet'])}
${end('steam')}`);
}

// ── Hotel ───────────────────────────────────────────────────────────────────
export function hotels({ lang } = {}) {
  const { t, l, fromLine, note, allInside, end, page } = business('hotel', lang), x = play.stayStart(l);
  const more = (attr, [less, plus], id, text) => `<span class="st"><button type="button" data-${attr}="-1" aria-label="${less}">−</button><b id="${id}">${text}</b><button type="button" data-${attr}="1" aria-label="${plus}">+</button></span>`;
  return page(`<section class="open court">${wide(`${DIR}court.webp`, [`${DIR}court-m.webp`, 760], 1600, 1066, 'who all')}<div class="wrap"><div class="say"><h1>${t.h1}</h1><p class="lead">${t.lead}</p><div class="row"><a class="btn" href="${startLink('hotel')}">${t.start}</a></div>${fromLine}</div>
  <div class="bkbar" role="group" aria-label="${t.bar}"><div><small>${t.coming[0]}</small><b>${t.coming[1]}</b></div><div><small>${t.staying}</small>${more('night', t.night, 'nights', play.nightsText(x))}</div><div><small>${t.who}</small>${more('guest', t.guest, 'guests', play.guestsText(x))}</div><a class="btn" href="#try">${t.see}</a></div></div></section>
<section class="leaf night" id="try"><div class="wrap">${head(t.tryTitle)}<div class="stay"><div class="rooms" id="rooms">${play.rooms(x)}</div><div class="desk" id="desk"><p class="dh">${t.desk}</p><div class="keys" id="keys">${play.keys(x)}</div><div class="arrv" id="arrival" aria-live="polite">${play.arrival(x)}</div></div></div>${note}</div></section>
<section class="leaf ink"><div class="wrap">${head(t.screenTitle, t.screenText)}<div class="shot" tabindex="0" role="group" aria-label="${t.screenLabel}">${photo(`${DIR}x-hotel-desk-pc.webp`, 1400, 875, t.screenAlt)}</div></div></section>
<section class="leaf pine"><div class="wrap duo"><div class="say"><h2>${t.teaTitle}</h2><p class="lead">${t.teaText}</p><div class="ask">${wordsIn(l).stay.asks.map((ask, i) => `<button type="button" data-ask="${i}">${ask}</button>`).join('')}</div><div id="asked" aria-live="polite"></div></div><div class="table qrt">${photo(`${DIR}r-dlx.webp`, 760, 560, t.roomAlt)}${tableCard(t.card, 'qr-hotel')}</div></div></section>
${allInside(['food', 'clock', 'tag', 'off', 'key', 'half', 'people', 'chat', 'sheet', 'globe'])}
${end('view')}`);
}

// ── Services ────────────────────────────────────────────────────────────────
export function services({ lang } = {}) {
  const { t, l, hero, note, allInside, end, page } = business('service', lang), x = play.workStart(undefined, l), jobs = wordsIn(l).work.jobs;
  return page(`${hero({
    who: wide(`${DIR}artist.webp`, [`${DIR}artist-m.webp`, 760], 1300, 980),
    front: `<div class="front" aria-hidden="true"><span class="handset">${photo(`${DIR}w-svc-salon.webp`, 460, 956)}</span><p class="ping"><b>${t.ping[0]}</b>${t.ping[1]}</p></div>`,
  })}
<section class="leaf plum" id="try"><div class="wrap">${head(t.tryTitle, t.tryText)}<div class="jobs" role="group" aria-label="${t.jobs}">${Object.entries(play.JOBS).map(([k, [p]]) => `<button type="button" data-job="${k}" aria-pressed="${k === x.job}">${pic(p)}<b>${jobs[k][0]}</b></button>`).join('')}</div>
  <div class="bk2" style="--b:#9d174d"><div class="sheet1"><p class="who2">${t.customer}</p><h3>${t.need}</h3><div id="works">${play.works(x)}</div><h3 class="g">${t.when}</h3><div class="times" id="times">${play.times(x)}</div></div><div class="sheet1 day"><p class="who2">${t.you}<span>${t.day}</span></p><div class="hrs" id="day">${play.day(x)}</div><div id="daynote" aria-live="polite">${play.dayNote(x)}</div></div></div>
  ${note}</div></section>
<section class="leaf ink"><div class="wrap duo"><div class="say"><h2>${t.quoteTitle}</h2><p class="lead">${t.quoteText}</p></div><div class="qt" style="--b:#9d174d">${photo(`${DIR}s-mandap.webp`, 1000, 662)}<div class="sheet1" id="quote" aria-live="polite">${play.quote(x)}</div></div></div></section>
${allInside(['house', 'people', 'clock', 'half', 'cam', 'chat', 'tag', 'star', 'globe', 'bell'])}
${end('mehndi')}`);
}

// ── Prices, business by business ────────────────────────────────────────────
const IN_IT = {
  shop: ['Your own shop page', 'Couriers and parcel tracking', 'Coupons, sales, Buy 1 Get 1', 'Stock, profit and statements'], restaurant: ['QR menu on every table', 'One slip per dish in the kitchen', 'Takeaway and delivery', 'Tables and bills'],
  hotel: ['Room booking on your page', 'Front desk and key board', 'Orders from the room', 'Your restaurant is in it too'], service: ['Booking at your place or theirs', 'Calendar for the whole team', 'Send a price, take an advance', 'One-tap WhatsApp messages'],
};
const FACE = { shop: [`${HOME}pooja-m.webp`, 720, 900], restaurant: [`${DIR}chef-m.webp`, 720, 726], hotel: [`${DIR}court-m.webp`, 760, 507], service: [`${DIR}artist-m.webp`, 760, 573] };
const face = (id, name) => `<div class="top3">${photo(...FACE[id], '', `w-${id}`)}<h3>${name}</h3></div>`;

/** Home page: the four businesses with "from Rs x a month". `t` = the words (home-text.mjs), `mr` = the Marathi home page. */
export const fourFrom = (t, mr = false) => `<div class="p4 short">${KINDS.map((k, i) => `<article class="card pc">${face(k.id, t.names[i])}<p class="price">${t.cardFrom.replace('{n}', rs(fromPerMonthFor(k.id)))}</p><p class="dim">${t.cardMonth}</p><a class="btn line" href="${kindHref(k, mr)}">${t.see.replace('{name}', t.names[i])}</a></article>`).join('')}</div>`;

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
