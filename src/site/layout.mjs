// The frame every website page shares: <head>, header, footer, and small
// helpers. Pages are plain HTML strings made at build time; the only script is
// src/site/client.js. Text that is not ours goes through esc().
export const ORIGIN = 'https://www.pocketlink.store';
const WHATSAPP = '918482840808';                       // SUPPORT_WA in src/utils/support.js (tests keep them equal)

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const waLink = (text) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
export const icon = (d, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
export const ICONS = {
  down: 'M6 9l6 6 6-6',
  chat: 'M21 12a9 9 0 0 1-13.3 7.9L3 21l1.2-4.5A9 9 0 1 1 21 12z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};

/**
 * The four kinds of business. Each has its own page (business.mjs), its own
 * price (BUSINESS_PACKAGES) and its own photo (/site/business/dk-<id>.webp).
 * /start?for=<id> remembers the choice for the sign-up
 * (src/utils/pickedBusiness.js). Its Marathi page is /mr + href.
 */
export const KINDS = [
  { id: 'shop', href: '/shops', name: 'Shop', sub: 'Clothes, food, gifts, anything' },
  { id: 'restaurant', href: '/restaurants', name: 'Restaurant', sub: 'Table, takeaway, delivery' },
  { id: 'hotel', href: '/hotels', name: 'Hotel', sub: 'Rooms and room service' },
  { id: 'service', href: '/services', name: 'Services', sub: 'Salon, repairs, events' },
];

const LINKS = [['/pricing', 'Pricing'], ['/blog', 'Blog'], ['/meta-partner', 'Meta partner'], ['/about', 'About'], ['/contact', 'Contact']];

const LINKS_MR = [['/mr#plans', 'किंमत'], ['/blog', 'ब्लॉग'], ['/mr#watch', 'व्हिडिओ'], ['/mr#call', 'संपर्क']];
const KINDS_MR = { shop: ['दुकान', 'कपडे, खाद्यपदार्थ, भेटवस्तू'], restaurant: ['रेस्टॉरंट', 'टेबल, पार्सल, डिलिव्हरी'], hotel: ['हॉटेल', 'खोल्या आणि रूम सर्व्हिस'], service: ['सेवा', 'सलून, दुरुस्ती, कार्यक्रम'] };

/** The page of one business, in English or Marathi, and what it is called there: [name, a few words]. */
export const kindHref = (k, mr) => (mr ? `/mr${k.href}` : k.href);
export const kindWords = (k, mr) => (mr ? KINDS_MR[k.id] : [k.name, k.sub]);
const kindLinks = (path, mr) => KINDS.map((k) => { const to = kindHref(k, mr), [name, sub] = kindWords(k, mr); return `<a class="kind" href="${to}"${path === to ? ' aria-current="page"' : ''}><img class="kp kp-${k.id}" src="/site/business/dk-${k.id}.webp" alt="" width="44" height="44" loading="lazy" decoding="async"><span><b>${name}</b><small>${sub}</small></span></a>`; }).join('');

/** The sign-up, with the business already picked. */
export const startLink = (business) => `/start${business ? `?for=${business}` : ''}`;

function header(path, lang) {
  const mr = lang === 'mr';
  const home = mr ? '/mr' : '/';
  const links = mr ? LINKS_MR : LINKS;
  const t = mr ? { skip: 'थेट पेजवर जा', pick: 'व्यवसाय निवडा', all: 'किंमत पाहा', inn: 'साइन इन', start: 'सुरू करा', menu: 'मेनू', logo: 'PocketLink मुख्य पेज', main: 'मुख्य मेनू', pages: 'पेजेस' } : { skip: 'Skip to the page', pick: 'Select your business', all: 'See the price for each', inn: 'Sign in', start: 'Start now', menu: 'Menu', logo: 'PocketLink home', main: 'Main', pages: 'Pages' };
  const here = KINDS.find((k) => kindHref(k, mr) === path);
  // The same page in the other language. The home page and the four businesses
  // have both; every other page leads to the home page.
  const other = mr ? `<a class="lang" href="${here ? here.href : '/'}" hreflang="en" lang="en">English</a>` : `<a class="lang" href="${here ? kindHref(here, true) : '/mr'}" hreflang="mr" lang="mr">मराठी</a>`;
  const link = ([href, label]) => `<a href="${href}"${path === href || (href === '/blog' && path.startsWith('/blog/')) ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<a class="skip" href="#main">${t.skip}</a>
<header class="top"><div class="wrap">
  <a class="logo" href="${home}" aria-label="${t.logo}"><img src="/pocketlink-logo-white.svg" alt="PocketLink" width="150" height="36"></a>
  <nav class="links" aria-label="${t.main}">
    <details class="pick" data-menu><summary>${here ? kindWords(here, mr)[0] : t.pick} ${icon(ICONS.down, 14)}</summary><div class="drop">${kindLinks(path, mr)}<a class="all" href="${mr ? '/mr#plans' : '/pricing'}">${t.all}</a></div></details>
    ${links.map(link).join('')}
  </nav>
  <div class="act">${other}<a class="in" href="/start">${t.inn}</a><a class="btn sm" href="${startLink(here?.id)}">${t.start}</a></div>
  <details class="burger" data-menu><summary aria-label="${t.menu}">${icon(ICONS.menu, 24)}</summary><div class="sheet"><p class="eyebrow">${t.pick}</p>${kindLinks(path, mr)}<nav aria-label="${t.pages}">${links.map(link).join('')}${other}<a href="/start">${t.inn}</a></nav></div></details>
</div></header>`;
}

// The footer of the Marathi pages. A page that is only in English says so in the title of its column.
const FOOT_MR = {
  say: 'तुमचे स्वतःचे पेज, ऑर्डर, बुकिंग, पेमेंट आणि WhatsApp, सगळे एकाच ठिकाणी. भारतातल्या छोट्या व्यवसायांसाठी.', built: 'Seniqify ने बनवले · Verified Meta Tech Provider',
  base: ['© 2026 PocketLink. किंमतीत GST आहे. या पेजेसवरची दुकाने, पाहुणे आणि ऑर्डर फक्त नमुने आहेत.', 'सोलापूर, महाराष्ट्र येथे बनवले'],
  cols: [
    ['तुमचा व्यवसाय', [...KINDS.map((k) => [kindHref(k, true), kindWords(k, true)[0]]), ['/mr#plans', 'किंमत']]],
    ['मराठीत माहिती', [['/blog/whatsapp-var-online-dukan', 'WhatsApp वर दुकान कसे सुरू करावे'], ['/blog/cod-parcel-parat-ka-yetat', 'COD पार्सल परत का येतात'], ['/mr#watch', 'व्हिडिओ']]],
    ['दुकानदारांसाठी', [['/start', 'डॅशबोर्डवर साइन इन'], [esc(waLink('नमस्कार PocketLink, मला माझ्या दुकानासाठी मदत हवी आहे.')), 'WhatsApp वर मदत'], ['/mr#call', 'आम्हाला फोन करायला सांगा']]],
    ['इंग्रजीत', [['/', 'English'], ['/product', 'सगळ्या सुविधा'], ['/pricing', 'पूर्ण किंमत'], ['/about', 'आमच्याबद्दल'], ['/contact', 'संपर्क']]],
    ['नियम (इंग्रजीत)', [['/terms', 'अटी'], ['/privacy', 'गोपनीयता'], ['/data-deletion', 'माहिती काढून टाकणे']]],
  ],
};

const col = (title, links) => `<div class="col"><p>${title}</p>${links.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</div>`;
function footer(lang) {
  if (lang === 'mr') return `<footer class="foot"><div class="wrap">
  <div class="cols">
    <div class="brand"><img src="/pocketlink-logo-white.svg" alt="PocketLink" width="158" height="38" loading="lazy"><p>${FOOT_MR.say}</p><span class="tag">${FOOT_MR.built}</span></div>
    ${FOOT_MR.cols.map((c) => col(...c)).join('\n    ')}
  </div>
  <div class="base">${FOOT_MR.base.map((x) => `<span>${x}</span>`).join('')}</div>
</div></footer>`;
  return `<footer class="foot"><div class="wrap">
  <div class="cols">
    <div class="brand"><img src="/pocketlink-logo-white.svg" alt="PocketLink" width="158" height="38" loading="lazy"><p>Your own page, orders, bookings, payments and WhatsApp, in one place. Made for India's small businesses.</p><span class="tag">Built by Seniqify · Verified Meta Tech Provider</span></div>
    ${col('Your business', [...KINDS.map((k) => [k.href, k.name]), ['/product', 'Everything it does'], ['/pricing', 'Pricing']])}
    ${col('Shops like yours', [['/for/saree-shops', 'Sarees and clothing'], ['/for/sweet-shops', 'Sweets and farsan'], ['/for/kirana-shops', 'Kirana and grocery'], ['/for/jewellery-shops', 'Jewellery and bangles'], ['/for/homemade-food', 'Homemade food'], ['/for/salons', 'Salons']])}
    ${col('Company', [['/about', 'About us'], ['/blog', 'Blog'], ['/meta-partner', 'Meta partner'], ['/contact', 'Contact'], ['/mr', 'मराठी']])}
    ${col('For owners', [['/start', 'Sign in to your dashboard'], ['/cod-calculator', 'COD return calculator'], ['/marketplace', 'PocketLink Marketplace'], [esc(waLink('Hi PocketLink, I need help with my shop.')), 'Help on WhatsApp']])}
    ${col('Legal', [['/terms', 'Terms'], ['/privacy', 'Privacy'], ['/data-deletion', 'Data deletion']])}
  </div>
  <div class="base"><span>© 2026 PocketLink. Prices include GST. Shops, guests and orders on these pages are examples.</span><span>Made in Solapur, Maharashtra</span></div>
</div></footer>`;
}

const ORG = { '@type': 'Organization', '@id': `${ORIGIN}/#org`, name: 'PocketLink', url: `${ORIGIN}/`, logo: `${ORIGIN}/pocketlink-logo.svg`, email: 'hello@pocketlink.store', areaServed: 'IN', description: 'PocketLink gives small businesses in India their own online shop, with orders, delivery, payments and WhatsApp messages in one dashboard, at 0% commission.' };

/** "Want us to call you?": straight into the sales CRM. `where` names the page (and the ad) on the lead. */
export function callBack({ where, title = 'Want us to call you?', text = 'Leave your number. Someone from PocketLink calls you, in English, Marathi or Hindi.', full = false, mr = false } = {}) {
  const t = mr
    ? { name: 'तुमचे नाव', phone: 'मोबाईल नंबर', shop: 'व्यवसायाचे नाव', opt: 'नसेल तरी चालेल', send: 'मला फोन करा', note: 'आम्ही तुमचा नंबर फक्त PocketLink बद्दल बोलण्यासाठी वापरतो.', privacy: 'गोपनीयता (इंग्रजीत)' }
    : { name: 'Your name', phone: 'Mobile number', shop: 'Business name', opt: 'optional', send: full ? 'Book my free demo' : 'Call me back', note: 'We only use your number to call or WhatsApp you about PocketLink.', privacy: 'Privacy' };
  const id = `cb-${where.replace(/[^a-z0-9]/gi, '')}`;
  const field = (name, label, attrs, opt = false) => `<div class="f"><label for="${id}-${name}">${label}${opt ? ` <i>(${t.opt})</i>` : ''}</label><input id="${id}-${name}" name="${name}" ${attrs}></div>`;
  return `<form class="callback${full ? ' full' : ''}" data-callback="${esc(where)}" novalidate>
  <h2>${title}</h2><p class="sub">${text}</p>
  <div class="fields">
    ${field('name', t.name, 'type="text" autocomplete="name" maxlength="120" required')}
    ${field('phone', t.phone, 'type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="98765 43210" maxlength="16" required')}
    ${field('shop', t.shop, 'type="text" autocomplete="organization" maxlength="120"', true)}
    ${full ? `${field('city', 'City', 'type="text" autocomplete="address-level2" maxlength="80"', true)}<div class="f wide"><label for="${id}-type">What do you run?</label><select id="${id}-type" name="type">${KINDS.map((k) => `<option value="${k.name}">${k.name}</option>`).join('')}</select></div>` : ''}
  </div>
  <div class="hp" aria-hidden="true"><label>Leave this empty<input name="hp" tabindex="-1" autocomplete="off"></label></div>
  <p class="err" role="alert" hidden></p>
  <button class="btn" type="submit">${t.send}</button>
  <p class="note">${t.note} <a href="/privacy">${t.privacy}</a></p>
</form>`;
}

export const faqList = (faqs) => `<div class="faqs">${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>`;
export const faqData = (faqs) => ({ '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
export const closing = (title = 'Your business could be taking orders online today.') => `<section class="closing"><div class="wrap"><h2>${title}</h2><a class="btn" href="/start">Start now</a><a class="btn line" href="/contact">Talk to us</a></div></section>`;

/** it's -> it’s, in the words only (never inside a tag). */
const curly = (html) => html.replace(/>[^<]+</g, (s) => s.replace(/([\p{L}\d])'(?=\p{L})/gu, '$1’'));

/**
 * One whole page. `assets` = { css, js, playCss, playJs } addresses from the build.
 * page: { path, title, description, body, theme?, lang?, alternates?, data?: [schema.org objects], type?, published?, image?, play? }
 * play: the page has parts to try (business.css and business.js come with it).
 */
export function htmlPage(page, assets) {
  const url = `${ORIGIN}${page.path}`;
  const lang = page.lang || 'en';
  const data = JSON.stringify({ '@context': 'https://schema.org', '@graph': [ORG, ...(page.data || [])] }).replace(/</g, '\\u003c');
  const fonts = `family=Inter:wght@400;500;600;700;800${lang === 'mr' ? '&amp;family=Noto+Sans+Devanagari:wght@400;600;700;800' : ''}`;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}">
<link rel="canonical" href="${url}">${Object.entries(page.alternates || {}).map(([l, p]) => `\n<link rel="alternate" hreflang="${l}" href="${ORIGIN}${p}">`).join('')}
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#061310">
<meta property="og:type" content="${page.type === 'article' ? 'article' : 'website'}">
<meta property="og:site_name" content="PocketLink">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:image" content="${ORIGIN}${page.image || '/og-image.jpg'}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${lang === 'mr' ? 'mr_IN' : 'en_IN'}">${page.published ? `\n<meta property="article:published_time" content="${page.published}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fonts}&amp;display=swap">
${[assets.css, page.play && assets.playCss].filter(Boolean).map((href) => `<link rel="stylesheet" href="${href}">`).join('')}
<script type="application/ld+json">${data}</script>
</head>
<body class="${page.theme || 'emerald'}" data-page="${esc(page.path)}">
${header(page.path, lang)}
<main id="main">
${curly(page.body)}
</main>
${footer(lang)}
<script type="module" src="${assets.js}"></script>${page.play ? `\n<script type="module" src="${assets.playJs}"></script>` : ''}
<script defer src="/_vercel/insights/script.js"></script>
</body>
</html>
`;
}
