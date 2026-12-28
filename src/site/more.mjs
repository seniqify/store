// Two kinds of pages: the returns calculator (/cod-calculator) and one page per
// trade (/for/<slug>, words in trades.mjs).
import { esc, icon, ICONS, ORIGIN, waLink, callBack, faqList, faqData, closing } from './layout.mjs';
import { TRADES } from './trades.mjs';

// ── What do returned parcels cost you? ──────────────────────────────────────
// The numbers come from about 1,400 real parcels (see the COD blog post): 27% of
// cash parcels came back, 3% of prepaid ones, about ₹65 a parcel one way.
export const COD = Object.freeze({ parcels: 100, back: 27, courier: 65, prepaidBack: 3 });

/** Money lost a month, and what is saved if half the buyers paid online first. PURE (client.js has the same sum, tests compare). */
export function codCost({ parcels, back, courier }) {
  const each = courier * 2;                                                             // there and back
  const lost = Math.round(parcels * (back / 100) * each);
  const after = Math.round((parcels / 2) * (back / 100) * each + (parcels / 2) * (Math.min(back, COD.prepaidBack) / 100) * each);
  return { returned: Math.round(parcels * (back / 100)), lost, year: lost * 12, saved: Math.max(0, lost - after) };
}
const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

const CALC_FAQS = [
  { q: 'Why is the courier counted twice?', a: 'When a parcel comes back, you usually pay for the trip there and for the trip back. Some couriers charge less for the return, so check your rate card and change the number above.' },
  { q: 'What is a normal return rate for cash on delivery?', a: 'Across about 1,400 parcels sent by PocketLink shops until November 2026, 27% of cash-on-delivery parcels came back, against 3% of prepaid ones. Your own number depends on what you sell and where you send it.' },
  { q: 'Does this include packing and damaged goods?', a: 'No. It counts only the courier money. Packing, damage and the days your stock is away come on top.' },
  { q: 'How can I bring the number down?', a: 'Ask for the house number, get a “yes” on WhatsApp before you ship, offer a small discount for paying online, and don’t send to a buyer who refused last time.' },
];

export const calculator = () => {
  const c = codCost(COD);
  const slide = (id, label, min, max, step, value, unit) => `<div class="slide"><label for="c-${id}">${label}</label><output id="o-${id}" for="c-${id}">${unit === '₹' ? `₹${value}` : `${value}${unit}`}</output><input id="c-${id}" name="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-unit="${unit}"></div>`;
  return {
    title: 'COD return calculator: what do returned parcels cost your shop?',
    description: 'Move three sliders to see how much returned cash-on-delivery parcels cost your shop each month and each year, and how much you could save. Free, no sign-up.',
    data: [faqData(CALC_FAQS), { '@type': 'WebApplication', name: 'COD return calculator', url: `${ORIGIN}/cod-calculator`, applicationCategory: 'BusinessApplication', operatingSystem: 'Web', offers: { '@type': 'Offer', price: 0, priceCurrency: 'INR' } }],
    body: `<section class="wrap narrow" style="padding-top:64px"><p class="eyebrow">COD return calculator</p><h1 style="margin:12px 0 14px">What do returned parcels cost you?</h1><p class="lead">You pay the courier to go, and again to come back. Put in your own numbers.</p></section>
<section class="wrap narrow" style="padding-top:30px"><form class="calc" data-calc>
  <div class="dials">${slide('parcels', 'Cash-on-delivery parcels a month', 10, 1000, 10, COD.parcels, '')}${slide('back', 'How many come back', 0, 60, 1, COD.back, '%')}${slide('courier', 'Courier cost for one trip', 30, 200, 5, COD.courier, '₹')}</div>
  <div class="answer" role="status" aria-live="polite"><p>You lose about</p><b data-out="lost">${inr(c.lost)}</b><p>every month, on <span data-out="returned">${c.returned}</span> returned parcels. That is <span data-out="year">${inr(c.year)}</span> a year.</p><hr><p>If half of these buyers paid online first, you would keep about <strong data-out="saved">${inr(c.saved)}</strong> of it every month.</p></div>
</form><p class="note" style="margin-top:14px">An estimate, for courier money only. The last line uses the 3% return rate of prepaid parcels in PocketLink shops.</p></section>
<section class="wrap narrow sec">${callBack({ where: 'cod calculator', title: 'Want help bringing this down?', text: 'Leave your number. We’ll look at your parcels with you and show you what to change first.' })}</section>
<section class="wrap narrow sec"><h2 style="margin-bottom:14px">Where to start</h2><p class="dim" style="max-width:640px">We looked at what separates the parcels that come back from the ones that don’t, and wrote down seven things that help.</p><p><a class="more" href="/blog/stop-cod-parcels-coming-back">Read: why cash-on-delivery parcels come back</a></p></section>
<section class="wrap narrow sec"><h2 style="margin-bottom:20px">Questions about the sum</h2>${faqList(CALC_FAQS)}</section>
${closing('Ship to people who really want the parcel.')}`,
  };
};

// ── One page per trade ──────────────────────────────────────────────────────
export const trade = (path) => {
  const t = TRADES.find((x) => `/for/${x.slug}` === path);
  const others = TRADES.filter((x) => x !== t);
  return {
    title: t.title, description: t.description, image: `/site/for/${t.slug}.webp`,
    data: [faqData(t.faqs), { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'PocketLink', item: `${ORIGIN}/` }, { '@type': 'ListItem', position: 2, name: t.name, item: `${ORIGIN}${path}` }] }],
    body: `<section class="wrap split trade"><div class="stack"><p class="eyebrow">${esc(t.name)}</p><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p><div class="row"><a class="btn" href="/start">Start my shop</a><a class="btn line" href="/demo/${t.demo}">Try a sample shop</a></div></div>
  <div class="pic"><img src="/site/for/${t.slug}.webp" alt="" width="1000" height="800" fetchpriority="high"><div class="bubble" aria-hidden="true">${esc(t.say)}<span>pocketlink.store/yourshop</span></div></div></section>
<section class="wrap sec"><h2 style="margin-bottom:26px;max-width:720px">What changes for a ${esc(t.who)}</h2><div class="grid" style="--min:440px">${t.pains.map(([h, x]) => `<article class="card feature"><h3>${esc(h)}</h3><p>${esc(x)}</p></article>`).join('')}</div></section>
<section class="wrap sec split"><div class="stack"><h2>See it for your own business</h2><p class="lead">Tell us what you sell. We’ll call, show you a page like yours and answer your questions. Nothing to pay.</p><a class="wa" href="${esc(waLink(`Hi PocketLink, I have a ${t.who}. I want to know more.`))}">${icon(ICONS.chat, 26)}<span><b>Or chat on WhatsApp</b>+91 84828 40808</span></a></div>${callBack({ where: `for ${t.where}` })}</section>
<section class="wrap narrow sec"><h2 style="margin-bottom:20px">Questions we get from owners like you</h2>${faqList(t.faqs)}<p class="dim" style="margin-top:22px">Every feature, 0% commission. <a href="/pricing">See the price</a></p></section>
<section class="wrap sec last"><h2 style="font-size:24px;margin-bottom:16px">Not your kind of shop?</h2><div class="jump">${others.map((o) => `<a href="/for/${o.slug}">${esc(o.name)}</a>`).join('')}<a href="/restaurants">Restaurants</a><a href="/hotels">Hotels</a><a href="/services">Services</a></div></section>
${closing()}`,
  };
};
