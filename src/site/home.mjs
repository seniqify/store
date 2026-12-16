// The home page, in English (/) and Marathi (/mr). It shows the product instead
// of describing it: one order from the customer's tap to the money in the bank,
// sample shops to try, then each part as a picture. The words are in
// home-text.mjs; this file is the shape, shared by both languages.
//
// Shops and orders drawn here are samples and say "Example". The people in the
// pictures are not our customers (Pooja is from PocketLink's own film; the
// others are free stock photos): never put a quote or a claim next to them.
import { FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';
import { FROM_PER_MONTH } from '../utils/planLimits.js';
import { esc, icon, ICONS, ORIGIN, waLink, callBack, faqList, faqData } from './layout.mjs';
import { EN, MR } from './home-text.mjs';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const img = (src, w, h, alt = '') => `<img src="${src}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;

/** The two films. Also used on the Product page. */
export const films = (t) => `<div class="films">${[['walkthrough-marathi', 1280, 720], ['two-shops-marathi', 608, 1080]].map(([f, w, h], i) => `<figure class="${h > w ? 'tall' : 'wide'}"><video controls playsinline preload="none" poster="/site/video/${f}.webp" width="${w}" height="${h}" aria-label="${esc(t.videos[i][0])}"><source src="/site/video/${f}.mp4" type="video/mp4"></video><figcaption><b>${t.videos[i][0]}</b>${t.videos[i][1]}</figcaption></figure>`).join('')}</div>`;

/** `planCards` and `posts` come from pages.mjs; `visits` is the real total, e.g. "55,000+" (totals.mjs). */
export function home({ planCards, posts, visits, lang = 'en' }) {
  const mr = lang === 'mr';
  const t = JSON.parse(JSON.stringify(mr ? MR : EN).replaceAll('{visits}', visits).replaceAll('{free}', FREE_ORDER_MESSAGES).replaceAll('{from}', inr(FROM_PER_MONTH)));
  const item = (photo, name, price) => `<div class="it"><span class="ph ph-${photo}"></span><span>${name}<small>${t.packet}</small></span><b>${price}</b></div>`;

  const scenes = [
    ['photo', `${img('/site/home/customer.webp', 640, 800)}<div class="link"><span class="ph ph-shop"></span><span><b>Sai Masala House</b>pocketlink.store</span></div>`],
    ['haldi', `<div class="paper"><b class="t">${t.complete}</b>${item('garam', 'Garam Masala', '₹240')}${item('mirchi', 'Lal Mirchi', '₹160')}<p class="sum"><span>${t.delivery}</span><b>₹50</b></p><p class="do">${t.pay}</p></div>`],
    ['chat', `<div class="bubble"><b>Sai Masala House</b>${t.thanks}<br>Garam Masala × 1<br>Lal Mirchi × 1<br>${t.total}<i>10:04</i></div><div class="bubble me">${t.reply}<i>10:05</i></div>`],
    ['night', `<div class="paper"><p class="new">${t.newOrder}</p><b class="t">Asha Rao · ₹450</b><small>${t.two}</small><p class="opt on"><span>Delhivery</span><b>₹58</b></p><p class="opt"><span>Shadowfax</span><b>₹61</b></p><p class="opt"><span>${t.own}</span><b>${t.inTown}</b></p><p class="do">${t.book}</p></div>`],
    ['photo low', `${img('/site/home/parcel.webp', 720, 900)}<div class="got"><small>${t.delivered}</small><b>₹450</b><span>${t.inAccount}</span></div>`],
  ];
  const order = `<div class="rail" data-rail tabindex="0" role="group" aria-label="${t.orderLabel}">${t.order.map(([when, title, text], i) => `<article class="step"><div class="scene ${scenes[i][0]}" aria-hidden="true">${scenes[i][1]}</div><p class="when">${when}</p><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>`;

  const shops = [['aanyaboutique', 'shop-phone', 'silk'], ['swad', 'menu-phone', 'haldi'], ['glowup', 'salon-phone', 'rani']];
  const trial = `<div class="trial">${shops.map(([slug, pic, tone], i) => `<a class="try ${tone}" href="/demo/${slug}"><span class="handset">${img(`/site/home/${pic}.webp`, 620, 1342)}</span><span class="say"><b>${t.shops[i][0]}</b>${t.shops[i][1]}<i>${t.openShop}</i></span></a>`).join('')}</div>`;

  const bar = (i, amount, width, cls = '') => `<p class="${cls}"><span>${t.profit[i]}</span><i style="width:${width}%"></i><b>${amount}</b></p>`;
  const drawings = [
    ['wide', 'mint', `<div class="paper profit">${bar(0, '₹450', 100)}${bar(1, '− ₹230', 51, 'cost')}${bar(2, '− ₹58', 13, 'cost')}${bar(3, '− ₹12', 4, 'cost')}${bar(4, '₹150', 33, 'keep')}</div>`],
    ['', 'chat', '<div class="bubble" lang="mr"><b>Sai Masala House</b>नमस्कार आशा, तुमच्या कार्टमधील गरम मसाला अजून शिल्लक आहे.<i>6:30</i></div><div class="tap" lang="mr">ऑर्डर पूर्ण करा</div>'],
    ['', 'rani', `<div class="paper ad"><span class="ph ph-khada"></span><b class="t">${t.adTitle}</b><small>${t.adSub}</small><p class="do">${t.adDo}</p></div>`],
    ['', 'haldi', `<div class="paper web"><p class="url">yourbrand.com</p><span class="ph ph-shop"></span><b class="t">${t.brand}</b><small>${t.verified}</small></div>`],
    ['', 'night', `<div class="paper"><b class="t">${t.week}</b><p class="opt"><span>${t.hand}</span><b>₹18,420</b></p><p class="opt"><span>${t.courier}</span><b>₹3,160</b></p></div>`],
  ];
  const parts = `<div class="bento" tabindex="0" role="group" aria-label="${t.partsLabel}">${t.parts.map(([title, text], i) => `<article class="part ${drawings[i][0]}"><div class="scene ${drawings[i][1]}" aria-hidden="true">${drawings[i][2]}</div><h3>${title}</h3><p>${text}</p></article>`).join('')}</div>`;
  const rise = [['27%', 100], ['21%', 78], ['3%', 11]];
  const path = mr ? '/mr' : '/';

  return {
    lang, alternates: { 'en-IN': '/', 'mr-IN': '/mr', 'x-default': '/' },
    title: t.title, description: t.description, image: '/og-image.jpg',
    data: [{ '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: 'PocketLink', url: `${ORIGIN}${path}`, publisher: { '@id': `${ORIGIN}/#org` }, inLanguage: mr ? 'mr-IN' : 'en-IN' }, faqData(t.faqs)],
    body: `<section class="open">
  <img class="who" src="/site/home/pooja.webp" srcset="/site/home/pooja-m.webp 720w, /site/home/pooja.webp 1152w" sizes="(max-width: 720px) 100vw, 52vw" alt="" width="1152" height="1440" fetchpriority="high">
  <div class="wrap">
    <div class="say"><h1>${t.h1}</h1>
      <p class="lead">${t.lead}</p>
      <div class="row"><a class="btn" href="/start">${t.start}</a><a class="btn glass" href="#try">${t.tryIt}</a></div>
      <p class="count">${t.visits}</p></div>
    <div class="front" aria-hidden="true"><span class="handset">${img('/site/home/shop-phone.webp', 620, 1342).replace('loading="lazy" ', '')}</span><p class="ping"><b>${t.ping[0]}</b>${t.ping[1]}</p><small>${t.example}</small></div>
  </div>
</section>

<section class="leaf ink"><div class="wrap">
  <div class="head"><h2>${t.orderTitle}</h2><div class="arrows"><button type="button" data-rail-go="-1" aria-label="${t.back}">${icon('M15 5l-7 7 7 7')}</button><button type="button" data-rail-go="1" aria-label="${t.next}">${icon('M9 5l7 7-7 7')}</button></div></div></div>
  ${order}
  <div class="wrap"><p class="works">${t.works} <span>WhatsApp</span><span>Razorpay</span><span>Delhivery</span><span>Shadowfax</span><span>India Post</span><span>Facebook</span><span>Instagram</span></p></div>
</section>

<section class="leaf pine" id="try"><div class="wrap"><div class="head"><h2>${t.tryTitle}</h2><p>${t.tryText}</p></div>${trial}<p class="foot-note">${t.other} <a href="/business">${t.otherLink}</a></p></div></section>

<section class="leaf ink"><div class="wrap"><div class="head"><h2>${t.partsTitle}</h2><p>${t.partsText} <a href="/product">${t.partsLink}</a></p></div>${parts}</div></section>

<section class="leaf clay"><div class="wrap duo">
  <div class="say"><h2>${t.tableTitle}</h2><p>${t.tableText}</p><a class="btn cream" href="/restaurants">${t.tableLink}</a></div>
  <div class="table" aria-hidden="true">${img('/site/home/restaurant.webp', 1400, 1000)}<div class="card5"><small>Swad Family Restaurant</small><b>${t.at}</b><p class="do">${t.menu}</p><p>${t.waiter}</p></div><div class="ticket"><small>${t.kitchen}</small><b>2 × Paneer Tikka</b><b>1 × Veg Biryani (Full)</b></div></div>
</div></section>

<section class="leaf pine"><div class="wrap"><div class="head"><h2>${t.backTitle}</h2><p>${t.backText}</p></div>
  <div class="back">${rise.map(([n, h], i) => `<p${i === 2 ? ' class="best"' : ''}><b>${n}</b><i style="height:${h}%"></i><span>${t.bars[i]}</span></p>`).join('')}</div>
  <p class="foot-note">${t.backNote}</p><p style="margin-top:20px"><a class="btn glass" href="/cod-calculator">${t.calc}</a></p>
  <dl class="nums">${t.nums.map(([n, x]) => `<div><dt>${n}</dt><dd>${x}</dd></div>`).join('')}</dl>
</div></section>

<section class="leaf ink" id="watch"><div class="wrap"><div class="head"><h2>${t.videoTitle}</h2><p>${t.videoText}</p></div>${films(t)}</div></section>

<section class="leaf ink flat" id="plans"><div class="wrap"><div class="head"><h2>${t.planTitle}</h2><p>${t.planText} <a href="/pricing">${t.planLink}</a></p></div>${planCards(!mr, lang)}</div></section>

<section class="leaf ink flat" id="call"><div class="wrap split"><div class="stack"><h2>${t.callTitle}</h2><p class="lead">${t.callText}</p><a class="wa" href="${esc(waLink(t.waText))}">${icon(ICONS.chat, 26)}<span><b>${t.chat}</b>+91 84828 40808</span></a></div>${callBack({ where: mr ? 'home marathi' : 'home', mr, ...(mr ? { title: 'आम्ही तुम्हाला फोन करू?', text: 'तुमचा नंबर द्या. PocketLink मधून मराठीत फोन येईल.' } : {}) })}</div></section>

<section class="leaf ink flat"><div class="wrap"><div class="head"><h2>${t.readTitle}</h2><p><a href="/blog">${t.readAll}</a></p></div><div class="grid posts">${posts}</div></div></section>

<section class="leaf ink flat"><div class="wrap narrow"><div class="head"><h2>${t.faqTitle}</h2></div>${faqList(t.faqs)}</div></section>

<section class="leaf emerald"><div class="wrap duo begin">${img('/site/home/kirana.webp', 720, 900)}
  <div class="say"><h2>${t.beginTitle}</h2><ol>${t.begin.map(([b, x]) => `<li><b>${b}</b>${x}</li>`).join('')}</ol><div class="row"><a class="btn cream" href="/start">${t.start}</a><a class="btn glass" href="#call">${t.beginAsk}</a></div></div>
</div></section>`,
  };
}
