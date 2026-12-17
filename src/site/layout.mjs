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
  shop: 'M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  truck: 'M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01',
  chat: 'M21 12a9 9 0 0 1-13.3 7.9L3 21l1.2-4.5A9 9 0 1 1 21 12z',
  up: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  food: 'M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2-3 5s1 4 3 4v9',
  hotel: 'M3 20V8l9-5 9 5v12M9 20v-6h6v6M3 20h18',
  star: 'M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2l.9-5.5-4-3.9 5.5-.8z',
  menu: 'M4 7h16M4 12h16M4 17h16',
};

/** The four kinds of business, shared by the menu, the home page and /business. */
export const KINDS = [
  { id: 'shop', name: 'Shop', sub: 'Clothes, food, gifts, anything', color: '#15803d', icon: ICONS.shop, example: 'Sai Masala House' },
  { id: 'restaurant', name: 'Restaurant or café', sub: 'Delivery, takeaway, dine-in', color: '#c2410c', icon: ICONS.food, example: 'Swad Family Restaurant' },
  { id: 'hotel', name: 'Hotel', sub: 'Rooms and room service', color: '#1e3a8a', icon: ICONS.hotel, example: 'Hotel Sai Residency' },
  { id: 'service', name: 'Services', sub: 'Salon, tuition, repairs', color: '#9d174d', icon: ICONS.star, example: 'Glow Beauty Studio' },
];

const LINKS = [['/pricing', 'Pricing'], ['/blog', 'Blog'], ['/meta-partner', 'Meta partner'], ['/about', 'About'], ['/contact', 'Contact']];

const LINKS_MR = [['/mr#plans', 'किंमत'], ['/blog', 'ब्लॉग'], ['/mr#watch', 'व्हिडिओ'], ['/mr#call', 'संपर्क']];
const KINDS_MR = { shop: ['दुकान', 'कपडे, खाद्यपदार्थ, भेटवस्तू'], restaurant: ['रेस्टॉरंट किंवा कॅफे', 'डिलिव्हरी, पार्सल, टेबल'], hotel: ['हॉटेल', 'खोल्या आणि रूम सर्व्हिस'], service: ['सेवा', 'सलून, क्लासेस, दुरुस्ती'] };

const kindLinks = (mr) => KINDS.map((k) => `<a class="kind" href="/business#${k.id}"><span class="chip" style="background:${k.color}">${icon(k.icon, 18)}</span><span><b>${mr ? KINDS_MR[k.id][0] : k.name}</b><small>${mr ? KINDS_MR[k.id][1] : k.sub}</small></span></a>`).join('');

function header(path, lang) {
  const mr = lang === 'mr';
  const home = mr ? '/mr' : '/';
  const links = mr ? LINKS_MR : LINKS;
  const t = mr ? { skip: 'थेट पेजवर जा', pick: 'व्यवसाय निवडा', all: 'तुमचे पेज कसे दिसेल', inn: 'साइन इन', start: 'दुकान सुरू करा', menu: 'मेनू' } : { skip: 'Skip to the page', pick: 'Select your business', all: 'See how your page looks', inn: 'Sign in', start: 'Start your shop', menu: 'Menu' };
  // The other language: the home page has both, every other page leads there.
  const other = mr ? '<a class="lang" href="/" hreflang="en" lang="en">English</a>' : '<a class="lang" href="/mr" hreflang="mr" lang="mr">मराठी</a>';
  const link = ([href, label]) => `<a href="${href}"${path === href || (href === '/blog' && path.startsWith('/blog/')) ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<a class="skip" href="#main">${t.skip}</a>
<header class="top"><div class="wrap">
  <a class="logo" href="${home}" aria-label="PocketLink home"><img src="/pocketlink-logo-white.svg" alt="PocketLink" width="150" height="36"></a>
  <nav class="links" aria-label="Main">
    <details class="pick" data-menu><summary>${t.pick} ${icon(ICONS.down, 14)}</summary><div class="drop">${kindLinks(mr)}<a class="all" href="/business">${t.all}</a></div></details>
    ${links.map(link).join('')}
  </nav>
  <div class="act">${other}<a class="in" href="/start">${t.inn}</a><a class="btn sm" href="/start">${t.start}</a></div>
  <details class="burger" data-menu><summary aria-label="${t.menu}">${icon(ICONS.menu, 24)}</summary><div class="sheet"><p class="eyebrow">${t.pick}</p>${kindLinks(mr)}<nav aria-label="Pages">${links.map(link).join('')}${other}<a href="/start">${t.inn}</a></nav></div></details>
</div></header>`;
}

const col = (title, links) => `<div class="col"><p>${title}</p>${links.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</div>`;
function footer() {
  return `<footer class="foot"><div class="wrap">
  <div class="cols">
    <div class="brand"><img src="/pocketlink-logo-white.svg" alt="PocketLink" width="158" height="38" loading="lazy"><p>Your own online shop, orders, delivery, payments and WhatsApp, in one place. Made for India's small businesses.</p><span class="tag">Built by Seniqify · Verified Meta Tech Provider</span></div>
    ${col('Product', [['/business', 'See how your page looks'], ['/product#shop', 'Online shop'], ['/product#payments', 'Orders and payments'], ['/product#delivery', 'Delivery'], ['/product#whatsapp', 'WhatsApp automation'], ['/restaurants', 'Restaurants and hotels'], ['/pricing', 'Pricing']])}
    ${col('Shops like yours', [['/for/saree-shops', 'Sarees and clothing'], ['/for/sweet-shops', 'Sweets and farsan'], ['/for/kirana-shops', 'Kirana and grocery'], ['/for/jewellery-shops', 'Jewellery and bangles'], ['/for/homemade-food', 'Homemade food'], ['/for/salons', 'Salons']])}
    ${col('Company', [['/about', 'About us'], ['/blog', 'Blog'], ['/meta-partner', 'Meta partner'], ['/contact', 'Contact'], ['/mr', 'मराठी']])}
    ${col('For shops', [['/start', 'Sign in to your dashboard'], ['/cod-calculator', 'COD return calculator'], ['/marketplace', 'PocketLink Marketplace'], [esc(waLink('Hi PocketLink, I need help with my shop.')), 'Help on WhatsApp']])}
    ${col('Legal', [['/terms', 'Terms'], ['/privacy', 'Privacy'], ['/data-deletion', 'Data deletion']])}
  </div>
  <div class="base"><span>© 2026 PocketLink. Prices include GST.</span><span>Made in Solapur, Maharashtra</span></div>
</div></footer>`;
}

const ORG = { '@type': 'Organization', '@id': `${ORIGIN}/#org`, name: 'PocketLink', url: `${ORIGIN}/`, logo: `${ORIGIN}/pocketlink-logo.svg`, email: 'hello@pocketlink.store', areaServed: 'IN', description: 'PocketLink gives small businesses in India their own online shop, with orders, delivery, payments and WhatsApp messages in one dashboard, at 0% commission.' };

/** "Want us to call you?": straight into the sales CRM. `where` names the page (and the ad) on the lead. */
export function callBack({ where, title = 'Want us to call you?', text = 'Leave your number. Someone from PocketLink calls you, in English, Marathi or Hindi.', full = false, mr = false } = {}) {
  const t = mr
    ? { name: 'तुमचे नाव', phone: 'मोबाईल नंबर', shop: 'दुकानाचे नाव', opt: 'नसेल तरी चालेल', send: 'मला फोन करा', note: 'आम्ही तुमचा नंबर फक्त PocketLink बद्दल बोलण्यासाठी वापरतो.' }
    : { name: 'Your name', phone: 'Mobile number', shop: 'Shop name', opt: 'optional', send: full ? 'Book my free demo' : 'Call me back', note: 'We only use your number to call or WhatsApp you about PocketLink.' };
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
  <p class="note">${t.note} <a href="/privacy">Privacy</a></p>
</form>`;
}

export const faqList = (faqs) => `<div class="faqs">${faqs.map((f) => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</div>`;
export const faqData = (faqs) => ({ '@type': 'FAQPage', mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) });
export const closing = (title = 'Your shop could be taking orders online today.') => `<section class="closing"><div class="wrap"><h2>${title}</h2><a class="btn" href="/start">Start your shop</a><a class="btn line" href="/contact">Talk to us</a></div></section>`;

/** it's -> it’s, in the words only (never inside a tag). */
const curly = (html) => html.replace(/>[^<]+</g, (s) => s.replace(/([\p{L}\d])'(?=\p{L})/gu, '$1’'));

/**
 * One whole page. `assets` = { css, js } addresses from the build.
 * page: { path, title, description, body, theme?, lang?, alternates?, data?: [schema.org objects], type?, published?, image? }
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
${assets.css ? `<link rel="stylesheet" href="${assets.css}">` : ''}
<script type="application/ld+json">${data}</script>
</head>
<body class="${page.theme || 'emerald'}" data-page="${esc(page.path)}">
${header(page.path, lang)}
<main id="main">
${curly(page.body)}
</main>
${footer()}
<script type="module" src="${assets.js}"></script>
<script defer src="/_vercel/insights/script.js"></script>
</body>
</html>
`;
}
