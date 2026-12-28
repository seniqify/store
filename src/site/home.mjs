// The home page, in English (/) and Marathi (/mr): four owners, one tap that
// shows both sides (play.mjs), a leaf for each business that leads to its own
// page (business.mjs), sample pages, the films and the price of each business.
// The words are in home-text.mjs; this file is the shape, shared by both languages.
//
// Shops, guests and orders drawn here are samples (the footer says so). The
// people in the pictures are not our customers (Pooja is from PocketLink's own
// film; the others are stock or made for us): never put a quote or a claim next
// to them.
import { FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';
import { fromPerMonthFor } from '../utils/planLimits.js';
import { esc, KINDS, ORIGIN, kindHref, faqList, faqData } from './layout.mjs';
import { photo, head, arrows, begin, callUs, picker, fourFrom, lowestFrom } from './business.mjs';
import { demoSteps, demoPhones, rs } from './play.mjs';
import { EN, MR } from './home-text.mjs';

const DIR = '/site/business/';

const films = (t) => `<div class="films">${[['walkthrough-marathi', 1280, 720], ['two-shops-marathi', 608, 1080]].map(([f, w, h], i) => `<figure class="${h > w ? 'tall' : 'wide'}"><video controls playsinline preload="none" poster="/site/video/${f}.webp" width="${w}" height="${h}" aria-label="${esc(t.videos[i][0])}"><source src="/site/video/${f}.mp4" type="video/mp4"></video><figcaption><b>${t.videos[i][0]}</b>${t.videos[i][1]}</figcaption></figure>`).join('')}</div>`;

// One leaf for each business, in the order of KINDS: its colour and its photo.
const LEAF = { shop: ['emerald', '/site/home/parcel.webp', 720, 900], restaurant: ['clay', '/site/home/restaurant.webp', 1400, 1000], hotel: ['night', `${DIR}key.webp`, 960, 822], service: ['plum', `${DIR}lamp.webp`, 960, 822] };
// Real screens of the sample pages: [picture, which business]. Their names are `looks` in home-text.mjs.
const LOOKS = [['shop-jewellery', 'shop'], ['rest-page', 'restaurant'], ['hotel-page', 'hotel'], ['svc-salon', 'service'], ['shop-kirana', 'shop'], ['shop-footwear', 'shop'], ['svc-homeservice', 'service'], ['shop-electronics', 'shop'], ['svc-decorator', 'service'], ['shop-textiles', 'shop']];

/** `visits` is the real total, e.g. "55,000+" (totals.mjs). */
export function home({ visits, lang = 'en' }) {
  const mr = lang === 'mr';
  const t = JSON.parse(JSON.stringify(mr ? MR : EN).replaceAll('{visits}', visits).replaceAll('{free}', FREE_ORDER_MESSAGES).replaceAll('{from}', rs(lowestFrom())));
  const from = (id, line) => line.replace('{n}', rs(fromPerMonthFor(id)));
  const page = (id) => kindHref(KINDS.find((k) => k.id === id), mr);
  const path = mr ? '/mr' : '/';

  const deck = KINDS.map((k, i) => `<a class="dk dk-${k.id}${i ? '' : ' on'}" href="${page(k.id)}" style="--i:${i}"><img src="${DIR}dk-${k.id}.webp" alt="" width="480" height="1066"${i ? '' : ' fetchpriority="high"'}><span class="lb"><span class="ping" aria-hidden="true"><b>${t.pings[i][0]}</b>${t.pings[i][1]}</span><b>${t.names[i]}</b><small>${from(k.id, t.tagFrom)}</small></span></a>`).join('');

  const leaves = KINDS.map((k, i) => {
    const [tone, src, w, h] = LEAF[k.id], x = t.leaves[i], [a, b, c, d] = x.card, [where, ...lines] = x.ticket;
    return `<section class="leaf ${tone}" id="${k.id}"><div class="wrap duo"><div class="say"><h2>${x.title}</h2><p>${x.text}</p><p class="count">${from(k.id, t.leafFrom)}</p><a class="btn cream" href="${page(k.id)}">${x.link}</a></div><div class="table" aria-hidden="true">${photo(src, w, h)}<div class="card5"><small>${a}</small><b>${b}</b><p class="do">${c}</p><p>${d}</p></div><div class="ticket"><small>${where}</small>${lines.map((l) => `<b>${l}</b>`).join('')}</div></div></div></section>`;
  }).join('\n');

  return {
    lang, play: true, alternates: { 'en-IN': '/', 'mr-IN': '/mr', 'x-default': '/' },
    title: t.title, description: t.description, image: '/og-image.jpg',
    data: [{ '@type': 'WebSite', '@id': `${ORIGIN}/#website`, name: 'PocketLink', url: `${ORIGIN}${path}`, publisher: { '@id': `${ORIGIN}/#org` }, inLanguage: mr ? 'mr-IN' : 'en-IN' }, faqData(t.faqs)],
    body: `<section class="open deckh"><div class="wrap"><div class="say"><h1>${t.h1}</h1><p class="lead">${t.lead}</p><div class="row"><a class="btn" href="/start">${t.start}</a><a class="btn glass" href="#try">${t.tryIt}</a></div><p class="count">${t.visits}</p></div></div>
<div class="deck">${deck}</div></section>

<section class="leaf pine first" id="try"><div class="wrap duo2"><div class="ctl"><div class="say"><h2>${t.tryTitle}</h2><p>${t.tryText}</p></div>
  ${picker('which', t.which, KINDS.map((k, i) => [i, t.names[i], `<img class="kp kp-${k.id}" src="${DIR}dk-${k.id}.webp" alt="" width="46" height="46" loading="lazy">`]))}
  <ol class="stp" id="steps">${demoSteps(t.demo[0], 0)}</ol></div><div class="phs" id="demo" aria-live="polite">${demoPhones(0, t.demo[0], t.play, 0)}</div></div>
<script type="application/json" id="words">${JSON.stringify({ demo: t.demo, play: t.play }).replace(/</g, '\\u003c')}</script></section>

<div class="lv">${leaves}</div>

<section class="leaf ink"><div class="wrap"><div class="head"><h2>${t.looksTitle}</h2>${arrows(t.back, t.next)}</div></div>
  <div class="rail rp" data-rail role="group" aria-label="${t.looksLabel}">${LOOKS.map(([p, id], i) => `<a href="${page(id)}"><span class="handset">${photo(`${DIR}w-${p}.webp`, 460, 956)}</span><b>${t.looks[i]}</b></a>`).join('')}</div></section>

<section class="leaf ink flat" id="watch"><div class="wrap">${head(t.videoTitle, t.videoText)}${films(t)}</div></section>

<section class="leaf ink flat" id="plans"><div class="wrap">${head(t.planTitle, `${t.planText} <a href="/pricing">${t.planLink}</a>`)}${fourFrom(t, mr)}
  <dl class="nums">${t.nums.map(([n, x]) => `<div><dt>${n}</dt><dd>${x}</dd></div>`).join('')}</dl></div></section>

${callUs({ where: mr ? 'home marathi' : 'home', mr, title: t.callTitle, text: t.callText, chat: t.chat, wa: t.waText, form: mr ? { title: 'आम्ही तुम्हाला फोन करू?', text: 'तुमचा नंबर द्या. PocketLink मधून मराठीत फोन येईल.' } : {} })}

<section class="leaf ink flat"><div class="wrap narrow">${head(t.faqTitle)}${faqList(t.faqs)}</div></section>

${begin({ picture: 'kirana', title: t.beginTitle, steps: t.begin, start: t.start, href: '/start', ask: t.beginAsk })}`,
  };
}
