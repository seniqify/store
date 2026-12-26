// The guest's table page in six languages, and the dish names that go with it.
// PURE (no React, no network): shared by the table page, the kitchen, Manage ›
// Menu › Menu languages and api/menu-names.js. Approved mockup: design canvas
// Qf2yCb3EiepaobRhxrSNim (2026-12-21).
//
// Every language has every key: tests/menu-languages.test.mjs checks that, and
// that {placeholders} match. Plain spoken words, never a word-by-word
// translation; place names stay outside sentences so no grammar bends them.

export const LANGS = [
  { code: 'mr', name: 'मराठी', en: 'Marathi', script: /[\u0900-\u097F]/, font: 'Anek Devanagari' },
  { code: 'hi', name: 'हिन्दी', en: 'Hindi', script: /[\u0900-\u097F]/, font: 'Anek Devanagari' },
  { code: 'kn', name: 'ಕನ್ನಡ', en: 'Kannada', script: /[\u0C80-\u0CFF]/, font: 'Anek Kannada' },
  { code: 'te', name: 'తెలుగు', en: 'Telugu', script: /[\u0C00-\u0C7F]/, font: 'Anek Telugu' },
  { code: 'ta', name: 'தமிழ்', en: 'Tamil', script: /[\u0B80-\u0BFF]/, font: 'Anek Tamil' },
  { code: 'en', name: 'English', en: 'English', script: /[A-Za-z]/, font: 'Anek Latin' },
];
const CODES = LANGS.map((l) => l.code);
export const langInfo = (code) => LANGS.find((l) => l.code === code) || LANGS[LANGS.length - 1];

/** The languages a restaurant shows its guests: its own choice, or all six. */
export function shopLangs(config) {
  const picked = Array.isArray(config?.menuLangs) ? CODES.filter((c) => config.menuLangs.includes(c)) : [];
  return picked.length ? picked : CODES;
}

/** The Google Fonts stylesheet for one language (Latin always comes with it, for ₹ and digits). */
export function fontHref(code) {
  const families = [...new Set(['Anek Latin', langInfo(code).font])];
  return `https://fonts.googleapis.com/css2?${families.map((f) => `family=${f.replace(/ /g, '+')}:wdth,wght@75..125,400..800`).join('&')}&display=swap`;
}
export const GUEST_FONT = "'Anek Latin', 'Anek Devanagari', 'Anek Kannada', 'Anek Telugu', 'Anek Tamil', system-ui, sans-serif";

// ── What a guest can ask for one dish ────────────────────────────────────────
// Taps, never typing, so a guest who reads Tamil is understood by a kitchen that
// reads Marathi. The same five words as dine_price_items (hotel-asks-forward.sql).
export const ASKS = ['less_spicy', 'extra_spicy', 'no_onion', 'no_garlic', 'jain'];

const NO_SPICE_KIND = /drink|beverage|juice|shake|mocktail|\btea\b|coffee|dessert|sweet|ice ?cream|kulfi|cake|pastr|bread|\broti|\bnaan|\bpaan|पेय|ज्यूस|चहा|गोड|मिठाई|रोटी|नान/i;
const NO_SPICE_DISH = /\b(roti|naan|nan|chapati|phulka|bhakri|kulcha|lassi|chaas|chhaas|buttermilk|juice|soda|water|tea|chai|coffee|milkshake|shake|ice ?cream|kulfi|jamun|halwa|kheer|shrikhand|basundi|rasmalai|tiramisu|brownie|cake|papad|curd|dahi)\b/i;

/** Would a guest choose how spicy this dish is? A guess from its category and name. */
export function spiceGuess(p, category) {
  return !NO_SPICE_KIND.test(`${category?.label || category?.name || ''} ${category?.id || ''}`) && !NO_SPICE_DISH.test(String(p?.name || ''));
}

/**
 * What the dish page offers for a dish: { spice, words }. Nothing for drinks,
 * sweets and breads; no "Jain" on a dish with meat or egg. The owner's switch
 * on the dish (askKitchen true or false) wins over the guess.
 */
export function asksFor(p, category) {
  const on = typeof p?.askKitchen === 'boolean' ? p.askKitchen : spiceGuess(p, category);
  if (!on) return { spice: false, words: [] };
  const meat = p?.foodType === 'nonveg' || p?.foodType === 'egg';
  return { spice: true, words: meat ? ['no_onion', 'no_garlic'] : ['no_onion', 'no_garlic', 'jain'] };
}

/** Known asks only, in one fixed order, so the same wish is always the same cart line. */
export const cleanAsks = (asks) => ASKS.filter((a) => Array.isArray(asks) && asks.includes(a));

/** "Less spicy · No onion" in a language. */
export function askWords(asks, code = 'en') {
  const t = TEXT[code] || TEXT.en;
  return cleanAsks(asks).map((a) => t.ask[a]).join(' · ');
}

// ── Names in the guest's language ────────────────────────────────────────────
// A dish or a category keeps them as `names`: { src, mr, hi, kn, te, ta, en?, ok }.
// `src` is the name they were written from: rename the dish and the old ones are
// not shown (nobody should read "Paneer Tikka" over a changed dish). A dish also
// keeps `about`, its description, the same way.
const same = (a, b) => String(a || '').trim() === String(b || '').trim();
const pick = (box, original, code) => (box && same(box.src, original) && String(box[code] || '').trim()) || String(original || '');
const labelOf = (x) => x?.label || x?.name || '';

export const dishName = (p, code) => pick(p?.names, p?.name, code);
export const dishAbout = (p, code) => pick(p?.about, p?.description, code);
export const catName = (c, code) => pick(c?.names, labelOf(c), code);

/** Has this dish or category up-to-date names for these languages? (English needs none.) */
export function hasNames(x, codes = CODES) {
  return Boolean(x?.names) && same(x.names.src, labelOf(x)) && codes.every((c) => c === 'en' || String(x.names[c] || '').trim());
}
export const namesChecked = (x, codes = CODES) => hasNames(x, codes) && x.names.ok === true;

/** Does a dish match what the guest typed, in any language? */
export function dishMatches(p, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  return [p?.name, p?.description, ...CODES.flatMap((c) => [dishName(p, c), dishAbout(p, c)])]
    .some((w) => String(w || '').toLowerCase().includes(q));
}

// ── What people order most ───────────────────────────────────────────────────
const OWNER_SAYS = /best ?seller|most ordered|popular|chef'?s special|must try/i;
/**
 * The dishes to put forward: the most sold first (from real orders, 5 or more),
 * then the ones the owner labelled. `real` says whether the list may be called
 * "most ordered"; with nothing to go on it is simply "from our menu".
 */
export function popularDishes(products = [], soldOf = () => 0, max = 8) {
  const list = products.filter((p) => p && p.name && p.image);
  const sold = list.map((p) => [p, Number(soldOf(p)) || 0]).filter(([, n]) => n >= 5).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  const said = list.filter((p) => OWNER_SAYS.test(String(p.badge || '')) && !sold.includes(p));
  const top = [...sold, ...said].slice(0, max);
  if (top.length >= 2) return { real: true, dishes: top };
  const seen = new Set(top.map((p) => p.category));
  const rest = list.filter((p) => !top.includes(p) && !seen.has(p.category) && seen.add(p.category));
  return { real: false, dishes: [...top, ...rest].slice(0, 6) };
}

/** Fills {name} style gaps. */
export const fill = (s, vars = {}) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? '' : String(vars[k])));

/** "Table 5" / "Room 101" in the guest's language. */
export const placeText = (t, place) => fill(place?.kind === 'room' ? t.room : t.table, { n: place?.label });

/** The owner's label on a photo ("New", "Bestseller") in the guest's language. */
export function badgeText(badge, t) {
  const b = String(badge || '').trim();
  if (!b) return '';
  if (/best ?seller|most ordered/i.test(b)) return t.most;
  if (/^new$/i.test(b)) return t.fresh;
  if (/^limited( stock)?$/i.test(b)) return t.limited;
  return b;
}

// Everyday option words. Anything else stays as the owner typed it.
const WORDS = {
  half: ['हाफ', 'हाफ़', 'ಹಾಫ್', 'హాఫ్', 'ஹாஃப்'],
  full: ['फुल', 'फुल', 'ಫುಲ್', 'ఫుల్', 'ஃபுல்'],
  quarter: ['क्वार्टर', 'क्वार्टर', 'ಕ್ವಾರ್ಟರ್', 'క్వార్టర్', 'குவார்ட்டர்'],
  small: ['लहान', 'छोटा', 'ಸಣ್ಣ', 'చిన్న', 'சிறியது'],
  medium: ['मध्यम', 'मीडियम', 'ಮಧ್ಯಮ', 'మీడియం', 'மீடியம்'],
  large: ['मोठा', 'बड़ा', 'ದೊಡ್ಡ', 'పెద్ద', 'பெரியது'],
  regular: ['रेग्युलर', 'रेगुलर', 'ರೆಗ್ಯುಲರ್', 'రెగ్యులర్', 'ரெகுலர்'],
  size: ['साइज', 'साइज़', 'ಸೈಜ್', 'సైజ్', 'சைஸ்'],
  portion: ['पोर्शन', 'पोर्शन', 'ಪೋರ್ಷನ್', 'పోర్షన్', 'போர்ஷன்'],
  plate: ['प्लेट', 'प्लेट', 'ಪ್ಲೇಟ್', 'ప్లేట్', 'பிளேட்'],
};
export function optionWord(word, code) {
  const row = WORDS[String(word || '').trim().toLowerCase()];
  const at = ['mr', 'hi', 'kn', 'te', 'ta'].indexOf(code);
  return (row && at >= 0 && row[at]) || String(word || '');
}
/** "Half, Boneless" as the kitchen has it, word by word in the guest's language. */
export const optionLine = (line, code) => String(line || '').split(', ').filter(Boolean).map((w) => optionWord(w, code)).join(', ');

/**
 * What the database said, in the guest's language. It answers in English, with
 * the dish by its own name; an English guest reads it as it is.
 */
export function serverText(message, code, products = []) {
  const m = String(message || '');
  if (code === 'en') return m || TEXT.en.eOther;
  const t = TEXT[code] || TEXT.en;
  const dish = (name) => { const p = products.find((x) => x?.name === name); return p ? dishName(p, code) : name; };
  const out = /^(.+?) (?:is not available right now|is sold out(?: for today)?|has no price on the menu)\.$/.exec(m) || /^That option of (.+) is not available any more\.$/.exec(m);
  if (out) return fill(t.eOut, { name: dish(out[1]) });
  const left = /^Only (\d+) left of (.+)\.$/.exec(m);
  if (left) return fill(t.eLeft, { n: left[1], name: dish(left[2]) });
  if (/no longer on the menu/i.test(m)) return t.eGone;
  if (/just sent/i.test(m)) return t.eWait;
  if (/Too many dishes|must be 1 to 50/i.test(m)) return t.eMany;
  if (/type your name/i.test(m)) return t.needName;
  if (/WhatsApp number/i.test(m)) return t.needPhone;
  if (/waiter has not seen/i.test(m)) return t.heldPay;
  if (/already gone to the kitchen/i.test(m)) return t.eSent;
  if (/ready now, so it cannot/i.test(m)) return t.eReady;
  if (/ask a waiter|not valid|not found|not taking table orders|no open bill|pay at the counter/i.test(m)) return t.eAsk;
  return t.eOther;
}

// ── The words ────────────────────────────────────────────────────────────────
export const TEXT = {
  en: {
    lang: 'English', pickLang: 'Choose your language', pickHint: 'You can change it any time from the top of the menu.', changeLang: 'Change language',
    back: 'Back', fewer: 'One less', moreOne: 'One more',
    table: 'Table {n}', room: 'Room {n}', welcome: 'Welcome', homeLine: 'Order from your phone. Pay at the end.', openMenu: 'See the menu', toRoom: 'Back to my room',
    callWaiter: 'Call a waiter', waiterOn: 'A waiter is coming', waiterSent: 'Waiter called', waiterAgain: 'Call again', popular: 'Most ordered here', fromMenu: 'From our menu', soFar: 'Orders so far', paidSee: 'Paid {amt}. See your bill.',
    menu: 'Menu', search: 'Find a dish', clear: 'Clear', veg: 'Veg', most: 'Most ordered', fresh: 'New', limited: 'Limited stock', dish1: 'dish', dishN: 'dishes', seeOrder: 'See order', soldOut: 'Sold out', from: 'from {amt}', noMatch: 'No such dish found.', other: 'More',
    allergy: 'Allergic to something? Tell a waiter.', gstBefore: '{n}% GST is extra.',
    add: 'Add to order', spice: 'How spicy?', spices: ['Less', 'Medium', 'Extra'], askTitle: 'Tell the kitchen',
    ask: { less_spicy: 'Less spicy', extra_spicy: 'Extra spicy', no_onion: 'No onion', no_garlic: 'No garlic', jain: 'Jain' },
    yourOrder: 'Your order', addMore: 'Add more dishes', nothing: 'Nothing added yet.', noteTitle: 'Anything else to tell the kitchen?', notePh: 'Write it here (optional)',
    billWa: 'Your name for the bill', billWaSub: 'We ask only once. The bill opens here when you pay, and the restaurant can send it on WhatsApp. Everyone here can order more; it all goes on one bill.', name: 'Your name', phone: 'WhatsApp number', needName: 'Please type your name.', needPhone: 'Please type a 10-digit WhatsApp number.',
    total: 'Total', gst: 'GST extra', send: 'Send the order', sending: 'Sending…', payEnd: 'The restaurant checks your order, then the kitchen starts. You pay at the end.',
    sentTitle: 'Confirmed. The kitchen has your order', cookTitle: 'Your food is being cooked', readyTitle: 'Your dish is on its way', servedTitle: 'Everything is served', servedSub: 'Enjoy your meal. Pay whenever you are ready.', heldTitle: 'Waiting for the restaurant to confirm', heldSub: 'You can still change or cancel it.', selfUpdate: 'This page updates by itself.',
    orderNo: 'Order number', steps: ['Sent', 'Confirmed', 'Cooking', 'Served'], st: { held: 'Not confirmed yet', new: 'In the kitchen', cooking: 'Cooking', ready: 'Ready', served: 'Served', cancelled: 'Cancelled', removed: 'Removed' },
    byWaiter: 'taken by the waiter', note: 'Note', orderMore: 'Order more', bill: 'See the bill', billSoFar: 'Bill so far',
    billTitle: 'Bill', billNo: 'Bill no.', subtotal: 'Subtotal', tip: 'Tip for the staff', noTip: 'No tip', optional: 'optional', payWith: 'How will you pay?', payHere: 'Pay now from this phone', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) or card', payCounter: 'Pay at the counter', payCounterSub: 'Cash or UPI',
    payVia: "Online payments go straight to the restaurant's own account, through Razorpay.", payBtn: 'Pay {amt}', opening: 'Opening…', heldPay: 'A waiter has not confirmed your last order yet. Please wait a moment.', told: 'The counter knows. Your bill link comes here once they mark it paid.', willCounter: 'I will pay at the counter', waitCounter: 'Waiting for the counter…', payFail: 'Could not start the payment. Please try again.',
    paidAmt: 'Paid {amt}', thanks: 'Thank you', comeAgain: 'Please come again.', by: { online: 'Online', cash: 'Cash', upi: 'UPI', card: 'Card' }, yourBill: 'Your bill', yourBillSub: 'Open, save or print it', howMeal: 'How was your meal?', reviewHelps: 'Your Google review helps a small restaurant a lot.', stars: '{n} stars on Google', writeReview: 'Write a Google review', atHome: 'Craving it at home?', atHomeSub: 'Order delivery or takeaway',
    rate: 'Rate us on Google', rateSub: 'Opens our Google review page', follow: 'Follow @{h}', followSub: 'New dishes and offers on Instagram', wifi: 'Free Wi-Fi: {n}', wifiPass: 'Password: {p}',
    p1t: 'This table link is not complete', p1x: 'Tap the card on your table again, or ask a waiter for the menu.', p2t: 'Restaurant not found', p2x: 'This link does not open a restaurant on PocketLink. Please ask a waiter.', p3t: 'This table link is not working', p3x: 'Please ask a waiter. They can take your order or give you a new card.',
    eGone: 'A dish is no longer on the menu. Please check your order.', eOut: '{name} is not available now.', eWait: 'Your order was just sent. Wait a few seconds to send more.', eMany: 'Too many dishes in one order. Send it in two parts.', eAsk: 'Please ask a waiter.', eOther: 'Something went wrong. Please try again.',
    openBill: 'Open bill: {name}', openBillSub: 'Your order goes on this same bill. Not together? Call a waiter first.', eLeft: 'Only {n} left of {name}.',
    dineIn: 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery', vegOnly: 'Veg only', addWord: 'ADD', noDishes: 'No dishes here.', takeNote: 'Order now and pick it up at the counter. Just your name and phone number, no address.', deliverNote: 'We deliver it hot to your door.',
    dineTitle: 'At the restaurant or in your room? Order from there', dineNote: 'Tap your phone on the card on your table or in your room, or scan its QR code. The restaurant confirms your order, and you pay at the end (in a room: at checkout). No address needed.', dineHint: 'To order from here, pick Takeaway or Delivery above.',
    payEndAuto: 'After sending you have {n} seconds to change it, then the kitchen starts. You pay at the end.', autoTitle: 'Going to the kitchen in {time}', autoSub: 'Something wrong? Change it now.', emptyTitle: 'Nothing is left in this order', moreSub: 'You can order more any time.', offTitle: 'This order was cancelled', offSub: 'You pay nothing for it. Ask a waiter if you need help.',
    changeOrder: 'Change order', cancelOrder: 'Cancel order', editTitle: 'Change your order', saveEdit: 'Save the changes', keepEdit: 'Keep it as it was', editing: 'Somebody at your table is changing this order.', sureTitle: 'Cancel this whole order?', sureSub: 'Nothing has gone to the kitchen yet, so you pay nothing.', sureYes: 'Yes, cancel it', sureNo: 'No, keep it',
    chTitle: 'The restaurant changed your order', chOff: '{name} removed: {why}', chOffNo: '{name} removed', chAdd: '{n} × {name} added for you', chQty: '{name}: {n}, not {m}', why: { soldout: 'sold out today', cant: 'the kitchen can’t make it now', mistake: 'pressed by mistake', nowant: 'you did not want it', asked: 'you asked for this', closed: 'the kitchen is closed' },
    askBtn: 'Ask to change', askHead: 'Change {n} × {name}?', askNew: 'The kitchen has not started it. A waiter will answer you.', askStarted: 'The kitchen has already started it, so the restaurant decides.', askCancel: 'Ask to cancel this dish', askOr: 'Or make it', askFor: 'Ask for {n}', askLeave: 'Leave it',
    askedCancel: 'You asked to cancel this. Waiting for an answer.', askedQty: 'You asked to make it {n}. Waiting for an answer.', reply: { yes: 'Changed, as you asked.', no: 'The restaurant could not change this.', late: 'Too late, it was already being cooked.', served: 'It was already served.' }, eSent: 'Your order has already gone to the kitchen.', eReady: 'It is ready now, so it cannot be changed.',
  },
  mr: {
    lang: 'मराठी', pickLang: 'भाषा निवडा', pickHint: 'मेनूच्या वर भाषा कधीही बदलता येते.', changeLang: 'भाषा बदला',
    back: 'मागे', fewer: 'एक कमी', moreOne: 'एक जास्त',
    table: 'टेबल {n}', room: 'रूम {n}', welcome: 'स्वागत आहे', homeLine: 'फोनवरून ऑर्डर करा. पैसे शेवटी द्या.', openMenu: 'मेनू बघा', toRoom: 'माझ्या रूमकडे परत',
    callWaiter: 'वेटरला बोलवा', waiterOn: 'वेटर येत आहे', waiterSent: 'वेटरला कळवले', waiterAgain: 'पुन्हा बोलवा', popular: 'इथे सर्वात जास्त मागवतात', fromMenu: 'आमच्या मेनूमधून', soFar: 'आतापर्यंतची ऑर्डर', paidSee: '{amt} मिळाले. बिल बघा.',
    menu: 'मेनू', search: 'पदार्थ शोधा', clear: 'पुसा', veg: 'व्हेज', most: 'सर्वात जास्त मागणी', fresh: 'नवीन', limited: 'थोडेच शिल्लक', dish1: 'पदार्थ', dishN: 'पदार्थ', seeOrder: 'ऑर्डर बघा', soldOut: 'संपले', from: '{amt} पासून', noMatch: 'असा पदार्थ सापडला नाही.', other: 'इतर',
    allergy: 'कशाची ॲलर्जी असेल तर वेटरला सांगा.', gstBefore: '{n}% GST वेगळा लागेल.',
    add: 'ऑर्डरमध्ये घ्या', spice: 'तिखट किती हवे?', spices: ['कमी', 'मध्यम', 'जास्त'], askTitle: 'किचनला सांगा',
    ask: { less_spicy: 'कमी तिखट', extra_spicy: 'जास्त तिखट', no_onion: 'कांदा नको', no_garlic: 'लसूण नको', jain: 'जैन' },
    yourOrder: 'तुमची ऑर्डर', addMore: 'आणखी पदार्थ घ्या', nothing: 'अजून काही घेतले नाही.', noteTitle: 'किचनला आणखी काही सांगायचे आहे?', notePh: 'इथे लिहा (गरज असल्यास)',
    billWa: 'बिलासाठी तुमचे नाव', billWaSub: 'हे एकदाच विचारतो. पैसे दिल्यावर बिल इथेच उघडते; रेस्टॉरंट ते व्हॉट्सॲपवरही पाठवू शकते. इथले सगळे आणखी मागवू शकतात; बिल एकच येईल.', name: 'तुमचे नाव', phone: 'व्हॉट्सॲप नंबर', needName: 'कृपया तुमचे नाव लिहा.', needPhone: '10 अंकी व्हॉट्सॲप नंबर लिहा.',
    total: 'एकूण', gst: 'GST वेगळा', send: 'ऑर्डर पाठवा', sending: 'पाठवत आहे…', payEnd: 'रेस्टॉरंट ऑर्डर बघते, मग किचन सुरू होते. पैसे शेवटी द्या.',
    sentTitle: 'पक्की झाली. ऑर्डर किचनमध्ये आहे', cookTitle: 'तुमचे जेवण बनत आहे', readyTitle: 'तुमचा पदार्थ येत आहे', servedTitle: 'सगळे पदार्थ आले', servedSub: 'आरामात जेवा. झाले की पैसे द्या.', heldTitle: 'रेस्टॉरंट तुमची ऑर्डर पक्की करत आहे', heldSub: 'तोपर्यंत ती बदलता किंवा रद्द करता येते.', selfUpdate: 'हे पान आपोआप बदलते.',
    orderNo: 'ऑर्डर नंबर', steps: ['पाठवली', 'पक्की', 'बनत आहे', 'वाढले'], st: { held: 'अजून पक्की नाही', new: 'किचनमध्ये', cooking: 'बनत आहे', ready: 'तयार', served: 'वाढले', cancelled: 'रद्द', removed: 'काढले' },
    byWaiter: 'वेटरने घेतली', note: 'सूचना', orderMore: 'आणखी मागवा', bill: 'बिल बघा', billSoFar: 'आतापर्यंतचे बिल',
    billTitle: 'बिल', billNo: 'बिल नं.', subtotal: 'पदार्थांची रक्कम', tip: 'स्टाफसाठी टिप', noTip: 'टिप नाही', optional: 'इच्छा असल्यास', payWith: 'पैसे कसे देणार?', payHere: 'आत्ता या फोनवरून द्या', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) किंवा कार्ड', payCounter: 'काउंटरवर द्या', payCounterSub: 'रोख किंवा UPI',
    payVia: 'ऑनलाइन पैसे Razorpay मधून थेट रेस्टॉरंटच्या खात्यात जातात.', payBtn: '{amt} द्या', opening: 'उघडत आहे…', heldPay: 'वेटरने तुमची शेवटची ऑर्डर अजून पक्की केली नाही. थोडे थांबा.', told: 'काउंटरला कळवले आहे. पैसे मिळाले की बिलाची लिंक इथे येईल.', willCounter: 'मी काउंटरवर पैसे देईन', waitCounter: 'काउंटरची वाट बघत आहे…', payFail: 'पेमेंट सुरू झाले नाही. पुन्हा प्रयत्न करा.',
    paidAmt: '{amt} मिळाले', thanks: 'धन्यवाद', comeAgain: 'पुन्हा नक्की या.', by: { online: 'ऑनलाइन', cash: 'रोख', upi: 'UPI', card: 'कार्ड' }, yourBill: 'तुमचे बिल', yourBillSub: 'उघडा, सेव्ह करा किंवा प्रिंट करा', howMeal: 'जेवण कसे होते?', reviewHelps: 'तुमचा Google रिव्ह्यू लहान रेस्टॉरंटला खूप मदत करतो.', stars: 'Google वर {n} स्टार', writeReview: 'Google रिव्ह्यू लिहा', atHome: 'घरी मागवायचे आहे?', atHomeSub: 'डिलिव्हरी किंवा पार्सल मागवा',
    rate: 'Google वर रेटिंग द्या', rateSub: 'आमचे Google पान उघडते', follow: '@{h} ला फॉलो करा', followSub: 'Instagram वर नवीन पदार्थ आणि ऑफर', wifi: 'फ्री Wi-Fi: {n}', wifiPass: 'पासवर्ड: {p}',
    p1t: 'ही लिंक पूर्ण नाही', p1x: 'टेबलवरील कार्ड पुन्हा टॅप करा किंवा वेटरला सांगा.', p2t: 'रेस्टॉरंट सापडले नाही', p2x: 'या लिंकवर रेस्टॉरंट उघडत नाही. कृपया वेटरला सांगा.', p3t: 'ही लिंक चालत नाही', p3x: 'कृपया वेटरला सांगा. ते तुमची ऑर्डर घेतील किंवा नवीन कार्ड देतील.',
    eGone: 'एक पदार्थ आता मेनूमध्ये नाही. ऑर्डर तपासा.', eOut: '{name} आत्ता उपलब्ध नाही.', eWait: 'ऑर्डर आत्ताच पाठवली आहे. काही सेकंद थांबा.', eMany: 'एका ऑर्डरमध्ये खूप पदार्थ आहेत. दोन वेळा पाठवा.', eAsk: 'कृपया वेटरला सांगा.', eOther: 'काहीतरी चुकले. पुन्हा प्रयत्न करा.',
    openBill: 'चालू बिल: {name}', openBillSub: 'तुमची ऑर्डरही याच बिलात जाईल. एकत्र नाही? आधी वेटरला बोलवा.', eLeft: '{name}: फक्त {n} शिल्लक.',
    dineIn: 'इथेच जेवण', takeaway: 'पार्सल', delivery: 'घरपोच', vegOnly: 'फक्त व्हेज', addWord: 'जोडा', noDishes: 'इथे पदार्थ नाहीत.', takeNote: 'आता ऑर्डर करा आणि काउंटरवरून घेऊन जा. फक्त नाव आणि फोन नंबर लागतो, पत्ता नाही.', deliverNote: 'गरमागरम जेवण तुमच्या दारात.',
    dineTitle: 'रेस्टॉरंटमध्ये किंवा रूममध्ये आहात? तिथूनच ऑर्डर करा', dineNote: 'टेबलवरच्या किंवा रूममधल्या कार्डला फोन लावा, किंवा QR कोड स्कॅन करा. रेस्टॉरंट ऑर्डर पक्की करते आणि पैसे शेवटी द्यायचे (रूममध्ये: चेकआउटला). पत्ता लागत नाही.', dineHint: 'इथून ऑर्डर करायला वर पार्सल किंवा घरपोच निवडा.',
    payEndAuto: 'पाठवल्यावर {n} सेकंद ऑर्डर बदलता येते, मग किचन सुरू होते. पैसे शेवटी द्या.', autoTitle: '{time} मध्ये किचनला जाईल', autoSub: 'काही चुकले? आत्ताच बदला.', emptyTitle: 'या ऑर्डरमध्ये काही शिल्लक नाही', moreSub: 'तुम्ही कधीही आणखी मागवू शकता.', offTitle: 'ही ऑर्डर रद्द झाली', offSub: 'याचे पैसे लागणार नाहीत. मदत हवी असेल तर वेटरला सांगा.',
    changeOrder: 'ऑर्डर बदला', cancelOrder: 'ऑर्डर रद्द करा', editTitle: 'तुमची ऑर्डर बदला', saveEdit: 'बदल पाठवा', keepEdit: 'आधीसारखीच ठेवा', editing: 'तुमच्या टेबलवरचे कोणीतरी ही ऑर्डर बदलत आहे.', sureTitle: 'पूर्ण ऑर्डर रद्द करायची?', sureSub: 'अजून किचनला काही गेले नाही, त्यामुळे पैसे लागणार नाहीत.', sureYes: 'हो, रद्द करा', sureNo: 'नाही, राहू द्या',
    chTitle: 'रेस्टॉरंटने तुमची ऑर्डर बदलली', chOff: '{name} काढले: {why}', chOffNo: '{name} काढले', chAdd: '{n} × {name} तुमच्यासाठी जोडले', chQty: '{name}: {m} नाही, {n}', why: { soldout: 'आजचे संपले', cant: 'किचनला आत्ता बनवता येत नाही', mistake: 'चुकून दाबले गेले', nowant: 'तुम्हाला नको होते', asked: 'तुम्ही सांगितले होते', closed: 'किचन बंद आहे' },
    askBtn: 'बदलायला सांगा', askHead: '{n} × {name} बदलायचे?', askNew: 'किचनने अजून सुरू केले नाही. वेटर तुम्हाला उत्तर देतील.', askStarted: 'किचनने बनवायला सुरुवात केली आहे, त्यामुळे रेस्टॉरंट ठरवेल.', askCancel: 'हा पदार्थ रद्द करायला सांगा', askOr: 'किंवा इतकेच करा', askFor: '{n} करायला सांगा', askLeave: 'राहू द्या',
    askedCancel: 'तुम्ही हे रद्द करायला सांगितले. उत्तराची वाट बघा.', askedQty: 'तुम्ही {n} करायला सांगितले. उत्तराची वाट बघा.', reply: { yes: 'तुम्ही सांगितल्याप्रमाणे बदलले.', no: 'रेस्टॉरंटला हे बदलता आले नाही.', late: 'उशीर झाला, ते आधीच बनत होते.', served: 'ते आधीच वाढले होते.' }, eSent: 'तुमची ऑर्डर आधीच किचनमध्ये गेली आहे.', eReady: 'ते आता तयार आहे, त्यामुळे बदलता येत नाही.',
  },
  hi: {
    lang: 'हिन्दी', pickLang: 'भाषा चुनें', pickHint: 'मेनू के ऊपर से भाषा कभी भी बदल सकते हैं।', changeLang: 'भाषा बदलें',
    back: 'पीछे', fewer: 'एक कम', moreOne: 'एक और',
    table: 'टेबल {n}', room: 'रूम {n}', welcome: 'स्वागत है', homeLine: 'फ़ोन से ऑर्डर करें। पैसे आख़िर में दें।', openMenu: 'मेनू देखें', toRoom: 'मेरे रूम पर वापस',
    callWaiter: 'वेटर को बुलाएँ', waiterOn: 'वेटर आ रहा है', waiterSent: 'वेटर को बता दिया', waiterAgain: 'फिर से बुलाएँ', popular: 'यहाँ सबसे ज़्यादा मँगाते हैं', fromMenu: 'हमारे मेनू से', soFar: 'अब तक का ऑर्डर', paidSee: '{amt} मिल गए। बिल देखें।',
    menu: 'मेनू', search: 'डिश खोजें', clear: 'मिटाएँ', veg: 'वेज', most: 'सबसे ज़्यादा माँग', fresh: 'नया', limited: 'थोड़ा ही बचा है', dish1: 'डिश', dishN: 'डिश', seeOrder: 'ऑर्डर देखें', soldOut: 'ख़त्म', from: '{amt} से', noMatch: 'ऐसी कोई डिश नहीं मिली।', other: 'अन्य',
    allergy: 'किसी चीज़ से एलर्जी हो तो वेटर को बताएँ।', gstBefore: '{n}% GST अलग से लगेगा।',
    add: 'ऑर्डर में जोड़ें', spice: 'तीखा कितना चाहिए?', spices: ['कम', 'मीडियम', 'ज़्यादा'], askTitle: 'किचन को बताएँ',
    ask: { less_spicy: 'कम तीखा', extra_spicy: 'ज़्यादा तीखा', no_onion: 'प्याज़ नहीं', no_garlic: 'लहसुन नहीं', jain: 'जैन' },
    yourOrder: 'आपका ऑर्डर', addMore: 'और डिश जोड़ें', nothing: 'अभी कुछ नहीं जोड़ा।', noteTitle: 'किचन को और कुछ बताना है?', notePh: 'यहाँ लिखें (ज़रूरी नहीं)',
    billWa: 'बिल के लिए आपका नाम', billWaSub: 'यह एक ही बार पूछते हैं। पैसे देने पर बिल यहीं खुलता है; रेस्टोरेंट इसे WhatsApp पर भी भेज सकता है। यहाँ सब लोग और मँगा सकते हैं; बिल एक ही आएगा।', name: 'आपका नाम', phone: 'WhatsApp नंबर', needName: 'कृपया अपना नाम लिखें।', needPhone: '10 अंकों का WhatsApp नंबर लिखें।',
    total: 'कुल', gst: 'GST अलग', send: 'ऑर्डर भेजें', sending: 'भेज रहे हैं…', payEnd: 'रेस्टोरेंट ऑर्डर देखता है, फिर किचन शुरू करता है। पैसे आख़िर में दें।',
    sentTitle: 'पक्का हो गया। ऑर्डर किचन में है', cookTitle: 'आपका खाना बन रहा है', readyTitle: 'आपकी डिश आ रही है', servedTitle: 'सारी डिश आ गईं', servedSub: 'आराम से खाइए। जब चाहें पैसे दें।', heldTitle: 'रेस्टोरेंट आपका ऑर्डर पक्का कर रहा है', heldSub: 'तब तक आप इसे बदल या रद्द कर सकते हैं।', selfUpdate: 'यह पेज अपने आप बदलता है।',
    orderNo: 'ऑर्डर नंबर', steps: ['भेजा', 'पक्का', 'बन रहा है', 'परोसा गया'], st: { held: 'अभी पक्का नहीं', new: 'किचन में', cooking: 'बन रहा है', ready: 'तैयार', served: 'परोसा गया', cancelled: 'रद्द', removed: 'हटाया गया' },
    byWaiter: 'वेटर ने लिया', note: 'सूचना', orderMore: 'और मँगाएँ', bill: 'बिल देखें', billSoFar: 'अब तक का बिल',
    billTitle: 'बिल', billNo: 'बिल नं.', subtotal: 'खाने की रकम', tip: 'स्टाफ़ के लिए टिप', noTip: 'टिप नहीं', optional: 'अगर चाहें', payWith: 'पैसे कैसे देंगे?', payHere: 'अभी इसी फ़ोन से दें', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) या कार्ड', payCounter: 'काउंटर पर दें', payCounterSub: 'नकद या UPI',
    payVia: 'ऑनलाइन पैसे Razorpay से सीधे रेस्टोरेंट के खाते में जाते हैं।', payBtn: '{amt} दें', opening: 'खुल रहा है…', heldPay: 'वेटर ने आपका आख़िरी ऑर्डर अभी पक्का नहीं किया है। थोड़ा रुकिए।', told: 'काउंटर को बता दिया है। पैसे मिलते ही बिल का लिंक यहाँ आएगा।', willCounter: 'काउंटर पर पैसे देने हैं', waitCounter: 'काउंटर का इंतज़ार…', payFail: 'पेमेंट शुरू नहीं हुआ। फिर से कोशिश करें।',
    paidAmt: '{amt} मिल गए', thanks: 'धन्यवाद', comeAgain: 'फिर ज़रूर आइए।', by: { online: 'ऑनलाइन', cash: 'नकद', upi: 'UPI', card: 'कार्ड' }, yourBill: 'आपका बिल', yourBillSub: 'खोलें, सेव करें या प्रिंट करें', howMeal: 'खाना कैसा लगा?', reviewHelps: 'आपका Google रिव्यू एक छोटे रेस्टोरेंट की बहुत मदद करता है।', stars: 'Google पर {n} स्टार', writeReview: 'Google रिव्यू लिखें', atHome: 'घर पर मँगाना है?', atHomeSub: 'डिलीवरी या पार्सल मँगाएँ',
    rate: 'Google पर रेटिंग दें', rateSub: 'हमारा Google पेज खुलता है', follow: '@{h} को फ़ॉलो करें', followSub: 'Instagram पर नई डिश और ऑफ़र', wifi: 'फ़्री Wi-Fi: {n}', wifiPass: 'पासवर्ड: {p}',
    p1t: 'यह लिंक पूरा नहीं है', p1x: 'टेबल का कार्ड फिर से टैप करें या वेटर को बताएँ।', p2t: 'रेस्टोरेंट नहीं मिला', p2x: 'इस लिंक पर कोई रेस्टोरेंट नहीं खुलता। कृपया वेटर को बताएँ।', p3t: 'यह लिंक काम नहीं कर रहा', p3x: 'कृपया वेटर को बताएँ। वे आपका ऑर्डर लेंगे या नया कार्ड देंगे।',
    eGone: 'एक डिश अब मेनू में नहीं है। अपना ऑर्डर देख लें।', eOut: '{name} अभी उपलब्ध नहीं है।', eWait: 'ऑर्डर अभी-अभी भेजा है। कुछ सेकंड रुकिए।', eMany: 'एक ऑर्डर में बहुत सारी डिश हैं। दो बार में भेजें।', eAsk: 'कृपया वेटर को बताएँ।', eOther: 'कुछ गड़बड़ हुई। फिर से कोशिश करें।',
    openBill: 'चालू बिल: {name}', openBillSub: 'आपका ऑर्डर भी इसी बिल में जाएगा। साथ नहीं हैं? पहले वेटर को बुलाएँ।', eLeft: '{name}: सिर्फ़ {n} बचे हैं।',
    dineIn: 'यहीं खाना', takeaway: 'पार्सल', delivery: 'होम डिलीवरी', vegOnly: 'सिर्फ़ वेज', addWord: 'जोड़ें', noDishes: 'यहाँ कोई डिश नहीं है।', takeNote: 'अभी ऑर्डर करें और काउंटर से ले जाएँ। बस नाम और फ़ोन नंबर चाहिए, पता नहीं।', deliverNote: 'गरमागरम खाना आपके दरवाज़े तक।',
    dineTitle: 'रेस्टोरेंट में या कमरे में हैं? वहीं से ऑर्डर करें', dineNote: 'टेबल या कमरे के कार्ड पर फ़ोन लगाएँ, या QR कोड स्कैन करें। रेस्टोरेंट ऑर्डर पक्का करता है और पैसे आख़िर में देने हैं (कमरे में: चेकआउट पर)। पता नहीं चाहिए।', dineHint: 'यहाँ से ऑर्डर करने के लिए ऊपर पार्सल या होम डिलीवरी चुनें।',
    payEndAuto: 'भेजने के बाद {n} सेकंड तक बदल सकते हैं, फिर किचन शुरू करता है। पैसे आख़िर में दें।', autoTitle: '{time} में किचन को जाएगा', autoSub: 'कुछ ग़लत है? अभी बदलें।', emptyTitle: 'इस ऑर्डर में कुछ नहीं बचा', moreSub: 'आप कभी भी और मँगा सकते हैं।', offTitle: 'यह ऑर्डर रद्द हो गया', offSub: 'इसके पैसे नहीं लगेंगे। मदद चाहिए तो वेटर को बताएँ।',
    changeOrder: 'ऑर्डर बदलें', cancelOrder: 'ऑर्डर रद्द करें', editTitle: 'अपना ऑर्डर बदलें', saveEdit: 'बदलाव भेजें', keepEdit: 'पहले जैसा रहने दें', editing: 'आपकी टेबल पर कोई यह ऑर्डर बदल रहा है।', sureTitle: 'पूरा ऑर्डर रद्द करना है?', sureSub: 'अभी किचन को कुछ नहीं गया, इसलिए पैसे नहीं लगेंगे।', sureYes: 'हाँ, रद्द करें', sureNo: 'नहीं, रहने दें',
    chTitle: 'रेस्टोरेंट ने आपका ऑर्डर बदला', chOff: '{name} हटाया: {why}', chOffNo: '{name} हटाया', chAdd: '{n} × {name} आपके लिए जोड़ा', chQty: '{name}: {m} नहीं, {n}', why: { soldout: 'आज ख़त्म हो गया', cant: 'किचन अभी नहीं बना सकता', mistake: 'ग़लती से दब गया', nowant: 'आपको नहीं चाहिए था', asked: 'आपने कहा था', closed: 'किचन बंद है' },
    askBtn: 'बदलने को कहें', askHead: '{n} × {name} बदलना है?', askNew: 'किचन ने अभी शुरू नहीं किया। वेटर आपको जवाब देंगे।', askStarted: 'किचन ने बनाना शुरू कर दिया है, इसलिए रेस्टोरेंट तय करेगा।', askCancel: 'यह डिश रद्द करने को कहें', askOr: 'या इतना कर दें', askFor: '{n} करने को कहें', askLeave: 'रहने दें',
    askedCancel: 'आपने इसे रद्द करने को कहा है। जवाब का इंतज़ार करें।', askedQty: 'आपने {n} करने को कहा है। जवाब का इंतज़ार करें।', reply: { yes: 'आपके कहने पर बदल दिया।', no: 'रेस्टोरेंट इसे बदल नहीं पाया।', late: 'देर हो गई, यह पहले से बन रहा था।', served: 'यह पहले ही परोसा जा चुका था।' }, eSent: 'आपका ऑर्डर पहले ही किचन में जा चुका है।', eReady: 'यह अब तैयार है, इसलिए बदला नहीं जा सकता।',
  },
  kn: {
    lang: 'ಕನ್ನಡ', pickLang: 'ಭಾಷೆ ಆರಿಸಿ', pickHint: 'ಮೆನುವಿನ ಮೇಲೆ ಭಾಷೆಯನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಬದಲಿಸಬಹುದು.', changeLang: 'ಭಾಷೆ ಬದಲಿಸಿ',
    back: 'ಹಿಂದೆ', fewer: 'ಒಂದು ಕಡಿಮೆ', moreOne: 'ಇನ್ನೊಂದು',
    table: 'ಟೇಬಲ್ {n}', room: 'ರೂಮ್ {n}', welcome: 'ಸ್ವಾಗತ', homeLine: 'ಫೋನ್‌ನಿಂದ ಆರ್ಡರ್ ಮಾಡಿ. ಕೊನೆಯಲ್ಲಿ ಹಣ ಕೊಡಿ.', openMenu: 'ಮೆನು ನೋಡಿ', toRoom: 'ನನ್ನ ರೂಮ್‌ಗೆ ಹಿಂತಿರುಗಿ',
    callWaiter: 'ವೇಟರ್ ಕರೆಯಿರಿ', waiterOn: 'ವೇಟರ್ ಬರುತ್ತಿದ್ದಾರೆ', waiterSent: 'ವೇಟರ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ', waiterAgain: 'ಮತ್ತೆ ಕರೆಯಿರಿ', popular: 'ಇಲ್ಲಿ ಹೆಚ್ಚು ಆರ್ಡರ್ ಆಗುವವು', fromMenu: 'ನಮ್ಮ ಮೆನುವಿನಿಂದ', soFar: 'ಇಲ್ಲಿಯವರೆಗಿನ ಆರ್ಡರ್', paidSee: '{amt} ಪಾವತಿಯಾಗಿದೆ. ಬಿಲ್ ನೋಡಿ.',
    menu: 'ಮೆನು', search: 'ತಿನಿಸು ಹುಡುಕಿ', clear: 'ಅಳಿಸಿ', veg: 'ವೆಜ್', most: 'ಹೆಚ್ಚು ಬೇಡಿಕೆ', fresh: 'ಹೊಸದು', limited: 'ಸ್ವಲ್ಪವೇ ಉಳಿದಿದೆ', dish1: 'ತಿನಿಸು', dishN: 'ತಿನಿಸುಗಳು', seeOrder: 'ಆರ್ಡರ್ ನೋಡಿ', soldOut: 'ಖಾಲಿಯಾಗಿದೆ', from: '{amt} ರಿಂದ', noMatch: 'ಅಂಥ ತಿನಿಸು ಸಿಗಲಿಲ್ಲ.', other: 'ಇತರೆ',
    allergy: 'ಯಾವುದಕ್ಕಾದರೂ ಅಲರ್ಜಿ ಇದ್ದರೆ ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ.', gstBefore: '{n}% GST ಪ್ರತ್ಯೇಕ.',
    add: 'ಆರ್ಡರ್‌ಗೆ ಸೇರಿಸಿ', spice: 'ಖಾರ ಎಷ್ಟು ಬೇಕು?', spices: ['ಕಡಿಮೆ', 'ಮಧ್ಯಮ', 'ಹೆಚ್ಚು'], askTitle: 'ಅಡುಗೆಮನೆಗೆ ತಿಳಿಸಿ',
    ask: { less_spicy: 'ಕಡಿಮೆ ಖಾರ', extra_spicy: 'ಹೆಚ್ಚು ಖಾರ', no_onion: 'ಈರುಳ್ಳಿ ಬೇಡ', no_garlic: 'ಬೆಳ್ಳುಳ್ಳಿ ಬೇಡ', jain: 'ಜೈನ್' },
    yourOrder: 'ನಿಮ್ಮ ಆರ್ಡರ್', addMore: 'ಇನ್ನಷ್ಟು ಸೇರಿಸಿ', nothing: 'ಇನ್ನೂ ಏನೂ ಸೇರಿಸಿಲ್ಲ.', noteTitle: 'ಅಡುಗೆಮನೆಗೆ ಇನ್ನೇನಾದರೂ ಹೇಳಬೇಕೇ?', notePh: 'ಇಲ್ಲಿ ಬರೆಯಿರಿ (ಬೇಕಿದ್ದರೆ)',
    billWa: 'ಬಿಲ್‌ಗಾಗಿ ನಿಮ್ಮ ಹೆಸರು', billWaSub: 'ಇದನ್ನು ಒಮ್ಮೆ ಮಾತ್ರ ಕೇಳುತ್ತೇವೆ. ಹಣ ಕೊಟ್ಟ ಮೇಲೆ ಬಿಲ್ ಇಲ್ಲೇ ತೆರೆಯುತ್ತದೆ; ರೆಸ್ಟೋರೆಂಟ್ ಅದನ್ನು WhatsApp ನಲ್ಲೂ ಕಳುಹಿಸಬಹುದು. ಇಲ್ಲಿರುವ ಎಲ್ಲರೂ ಇನ್ನಷ್ಟು ಆರ್ಡರ್ ಮಾಡಬಹುದು; ಬಿಲ್ ಒಂದೇ ಬರುತ್ತದೆ.', name: 'ನಿಮ್ಮ ಹೆಸರು', phone: 'WhatsApp ಸಂಖ್ಯೆ', needName: 'ದಯವಿಟ್ಟು ನಿಮ್ಮ ಹೆಸರು ಬರೆಯಿರಿ.', needPhone: '10 ಅಂಕಿಗಳ WhatsApp ಸಂಖ್ಯೆ ಬರೆಯಿರಿ.',
    total: 'ಒಟ್ಟು', gst: 'GST ಪ್ರತ್ಯೇಕ', send: 'ಆರ್ಡರ್ ಕಳುಹಿಸಿ', sending: 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…', payEnd: 'ರೆಸ್ಟೋರೆಂಟ್ ಆರ್ಡರ್ ನೋಡುತ್ತದೆ, ಆಮೇಲೆ ಅಡುಗೆ ಶುರುವಾಗುತ್ತದೆ. ಕೊನೆಯಲ್ಲಿ ಹಣ ಕೊಡಿ.',
    sentTitle: 'ಖಚಿತವಾಗಿದೆ. ಆರ್ಡರ್ ಅಡುಗೆಮನೆಯಲ್ಲಿದೆ', cookTitle: 'ನಿಮ್ಮ ಊಟ ತಯಾರಾಗುತ್ತಿದೆ', readyTitle: 'ನಿಮ್ಮ ತಿನಿಸು ಬರುತ್ತಿದೆ', servedTitle: 'ಎಲ್ಲವನ್ನೂ ಬಡಿಸಲಾಗಿದೆ', servedSub: 'ಆರಾಮವಾಗಿ ಊಟ ಮಾಡಿ. ಮುಗಿದ ಮೇಲೆ ಹಣ ಕೊಡಿ.', heldTitle: 'ರೆಸ್ಟೋರೆಂಟ್ ನಿಮ್ಮ ಆರ್ಡರ್ ಖಚಿತಪಡಿಸುತ್ತಿದೆ', heldSub: 'ಅಲ್ಲಿಯವರೆಗೆ ಅದನ್ನು ಬದಲಾಯಿಸಬಹುದು ಅಥವಾ ರದ್ದು ಮಾಡಬಹುದು.', selfUpdate: 'ಈ ಪುಟ ತಾನಾಗಿಯೇ ಬದಲಾಗುತ್ತದೆ.',
    orderNo: 'ಆರ್ಡರ್ ಸಂಖ್ಯೆ', steps: ['ಕಳುಹಿಸಿದೆ', 'ಖಚಿತ', 'ತಯಾರಾಗುತ್ತಿದೆ', 'ಬಡಿಸಲಾಗಿದೆ'], st: { held: 'ಇನ್ನೂ ಖಚಿತವಾಗಿಲ್ಲ', new: 'ಅಡುಗೆಮನೆಯಲ್ಲಿ', cooking: 'ತಯಾರಾಗುತ್ತಿದೆ', ready: 'ಸಿದ್ಧ', served: 'ಬಡಿಸಲಾಗಿದೆ', cancelled: 'ರದ್ದು', removed: 'ತೆಗೆಯಲಾಗಿದೆ' },
    byWaiter: 'ವೇಟರ್ ಪಡೆದದ್ದು', note: 'ಸೂಚನೆ', orderMore: 'ಇನ್ನಷ್ಟು ಆರ್ಡರ್ ಮಾಡಿ', bill: 'ಬಿಲ್ ನೋಡಿ', billSoFar: 'ಇಲ್ಲಿಯವರೆಗಿನ ಬಿಲ್',
    billTitle: 'ಬಿಲ್', billNo: 'ಬಿಲ್ ಸಂ.', subtotal: 'ತಿನಿಸುಗಳ ಮೊತ್ತ', tip: 'ಸಿಬ್ಬಂದಿಗೆ ಟಿಪ್', noTip: 'ಬೇಡ', optional: 'ಇಷ್ಟವಿದ್ದರೆ', payWith: 'ಹಣ ಹೇಗೆ ಕೊಡುತ್ತೀರಿ?', payHere: 'ಈಗಲೇ ಈ ಫೋನ್‌ನಿಂದ ಕೊಡಿ', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) ಅಥವಾ ಕಾರ್ಡ್', payCounter: 'ಕೌಂಟರ್‌ನಲ್ಲಿ ಕೊಡಿ', payCounterSub: 'ನಗದು ಅಥವಾ UPI',
    payVia: 'ಆನ್‌ಲೈನ್ ಹಣ Razorpay ಮೂಲಕ ನೇರವಾಗಿ ರೆಸ್ಟೋರೆಂಟ್ ಖಾತೆಗೆ ಹೋಗುತ್ತದೆ.', payBtn: '{amt} ಕೊಡಿ', opening: 'ತೆರೆಯುತ್ತಿದೆ…', heldPay: 'ವೇಟರ್ ನಿಮ್ಮ ಕೊನೆಯ ಆರ್ಡರ್ ಇನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ. ಸ್ವಲ್ಪ ಕಾಯಿರಿ.', told: 'ಕೌಂಟರ್‌ಗೆ ತಿಳಿಸಲಾಗಿದೆ. ಹಣ ಸಿಕ್ಕ ಮೇಲೆ ಬಿಲ್ ಲಿಂಕ್ ಇಲ್ಲಿ ಬರುತ್ತದೆ.', willCounter: 'ಕೌಂಟರ್‌ನಲ್ಲಿ ಹಣ ಕೊಡುತ್ತೇನೆ', waitCounter: 'ಕೌಂಟರ್‌ಗಾಗಿ ಕಾಯುತ್ತಿದೆ…', payFail: 'ಪಾವತಿ ಶುರುವಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    paidAmt: '{amt} ಪಾವತಿಯಾಗಿದೆ', thanks: 'ಧನ್ಯವಾದಗಳು', comeAgain: 'ಮತ್ತೆ ಬನ್ನಿ.', by: { online: 'ಆನ್‌ಲೈನ್', cash: 'ನಗದು', upi: 'UPI', card: 'ಕಾರ್ಡ್' }, yourBill: 'ನಿಮ್ಮ ಬಿಲ್', yourBillSub: 'ತೆರೆಯಿರಿ, ಉಳಿಸಿ ಅಥವಾ ಪ್ರಿಂಟ್ ಮಾಡಿ', howMeal: 'ಊಟ ಹೇಗಿತ್ತು?', reviewHelps: 'ನಿಮ್ಮ Google ವಿಮರ್ಶೆ ಸಣ್ಣ ರೆಸ್ಟೋರೆಂಟ್‌ಗೆ ತುಂಬಾ ಸಹಾಯ ಮಾಡುತ್ತದೆ.', stars: 'Google ನಲ್ಲಿ {n} ಸ್ಟಾರ್', writeReview: 'Google ವಿಮರ್ಶೆ ಬರೆಯಿರಿ', atHome: 'ಮನೆಗೆ ಬೇಕೇ?', atHomeSub: 'ಡೆಲಿವರಿ ಅಥವಾ ಪಾರ್ಸೆಲ್ ಆರ್ಡರ್ ಮಾಡಿ',
    rate: 'Google ನಲ್ಲಿ ರೇಟಿಂಗ್ ಕೊಡಿ', rateSub: 'ನಮ್ಮ Google ಪುಟ ತೆರೆಯುತ್ತದೆ', follow: '@{h} ಫಾಲೋ ಮಾಡಿ', followSub: 'Instagram ನಲ್ಲಿ ಹೊಸ ತಿನಿಸು ಮತ್ತು ಆಫರ್', wifi: 'ಉಚಿತ Wi-Fi: {n}', wifiPass: 'ಪಾಸ್‌ವರ್ಡ್: {p}',
    p1t: 'ಈ ಲಿಂಕ್ ಪೂರ್ಣವಾಗಿಲ್ಲ', p1x: 'ಟೇಬಲ್ ಮೇಲಿನ ಕಾರ್ಡ್ ಮತ್ತೆ ಟ್ಯಾಪ್ ಮಾಡಿ ಅಥವಾ ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ.', p2t: 'ರೆಸ್ಟೋರೆಂಟ್ ಸಿಗಲಿಲ್ಲ', p2x: 'ಈ ಲಿಂಕ್‌ನಲ್ಲಿ ರೆಸ್ಟೋರೆಂಟ್ ತೆರೆಯುವುದಿಲ್ಲ. ದಯವಿಟ್ಟು ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ.', p3t: 'ಈ ಲಿಂಕ್ ಕೆಲಸ ಮಾಡುತ್ತಿಲ್ಲ', p3x: 'ದಯವಿಟ್ಟು ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ. ಅವರು ಆರ್ಡರ್ ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ ಅಥವಾ ಹೊಸ ಕಾರ್ಡ್ ಕೊಡುತ್ತಾರೆ.',
    eGone: 'ಒಂದು ತಿನಿಸು ಈಗ ಮೆನುವಿನಲ್ಲಿ ಇಲ್ಲ. ನಿಮ್ಮ ಆರ್ಡರ್ ನೋಡಿ.', eOut: '{name} ಈಗ ಲಭ್ಯವಿಲ್ಲ.', eWait: 'ಆರ್ಡರ್ ಈಗಷ್ಟೇ ಕಳುಹಿಸಲಾಗಿದೆ. ಕೆಲವು ಸೆಕೆಂಡ್ ಕಾಯಿರಿ.', eMany: 'ಒಂದೇ ಆರ್ಡರ್‌ನಲ್ಲಿ ತುಂಬಾ ತಿನಿಸುಗಳಿವೆ. ಎರಡು ಬಾರಿ ಕಳುಹಿಸಿ.', eAsk: 'ದಯವಿಟ್ಟು ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ.', eOther: 'ಏನೋ ತಪ್ಪಾಗಿದೆ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.',
    openBill: 'ಚಾಲ್ತಿಯಲ್ಲಿರುವ ಬಿಲ್: {name}', openBillSub: 'ನಿಮ್ಮ ಆರ್ಡರ್ ಕೂಡ ಇದೇ ಬಿಲ್‌ಗೆ ಸೇರುತ್ತದೆ. ಒಟ್ಟಿಗೆ ಬಂದಿಲ್ಲವೇ? ಮೊದಲು ವೇಟರ್ ಕರೆಯಿರಿ.', eLeft: '{name}: {n} ಮಾತ್ರ ಉಳಿದಿವೆ.',
    dineIn: 'ಇಲ್ಲೇ ಊಟ', takeaway: 'ಪಾರ್ಸೆಲ್', delivery: 'ಹೋಮ್ ಡೆಲಿವರಿ', vegOnly: 'ವೆಜ್ ಮಾತ್ರ', addWord: 'ಸೇರಿಸಿ', noDishes: 'ಇಲ್ಲಿ ತಿನಿಸುಗಳಿಲ್ಲ.', takeNote: 'ಈಗ ಆರ್ಡರ್ ಮಾಡಿ, ಕೌಂಟರ್‌ನಲ್ಲಿ ತೆಗೆದುಕೊಳ್ಳಿ. ಹೆಸರು ಮತ್ತು ಫೋನ್ ನಂಬರ್ ಸಾಕು, ವಿಳಾಸ ಬೇಡ.', deliverNote: 'ಬಿಸಿ ಬಿಸಿ ಊಟ ನಿಮ್ಮ ಮನೆ ಬಾಗಿಲಿಗೆ.',
    dineTitle: 'ರೆಸ್ಟೋರೆಂಟ್‌ನಲ್ಲಿ ಅಥವಾ ರೂಮ್‌ನಲ್ಲಿ ಇದ್ದೀರಾ? ಅಲ್ಲಿಂದಲೇ ಆರ್ಡರ್ ಮಾಡಿ', dineNote: 'ಟೇಬಲ್ ಅಥವಾ ರೂಮ್‌ನಲ್ಲಿರುವ ಕಾರ್ಡ್‌ಗೆ ಫೋನ್ ತಾಗಿಸಿ, ಅಥವಾ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ. ರೆಸ್ಟೋರೆಂಟ್ ಆರ್ಡರ್ ಖಚಿತಪಡಿಸುತ್ತದೆ; ಹಣ ಕೊನೆಯಲ್ಲಿ (ರೂಮ್‌ನಲ್ಲಿ: ಚೆಕ್‌ಔಟ್‌ನಲ್ಲಿ). ವಿಳಾಸ ಬೇಡ.', dineHint: 'ಇಲ್ಲಿಂದ ಆರ್ಡರ್ ಮಾಡಲು ಮೇಲೆ ಪಾರ್ಸೆಲ್ ಅಥವಾ ಹೋಮ್ ಡೆಲಿವರಿ ಆಯ್ಕೆ ಮಾಡಿ.',
    payEndAuto: 'ಕಳುಹಿಸಿದ ಮೇಲೆ {n} ಸೆಕೆಂಡ್ ಒಳಗೆ ಬದಲಾಯಿಸಬಹುದು, ಆಮೇಲೆ ಅಡುಗೆ ಶುರುವಾಗುತ್ತದೆ. ಕೊನೆಯಲ್ಲಿ ಹಣ ಕೊಡಿ.', autoTitle: '{time} ರಲ್ಲಿ ಅಡುಗೆಮನೆಗೆ ಹೋಗುತ್ತದೆ', autoSub: 'ಏನಾದರೂ ತಪ್ಪಾಗಿದೆಯೇ? ಈಗಲೇ ಬದಲಾಯಿಸಿ.', emptyTitle: 'ಈ ಆರ್ಡರ್‌ನಲ್ಲಿ ಏನೂ ಉಳಿದಿಲ್ಲ', moreSub: 'ನೀವು ಯಾವಾಗ ಬೇಕಾದರೂ ಇನ್ನಷ್ಟು ಆರ್ಡರ್ ಮಾಡಬಹುದು.', offTitle: 'ಈ ಆರ್ಡರ್ ರದ್ದಾಗಿದೆ', offSub: 'ಇದಕ್ಕೆ ಹಣ ಕೊಡಬೇಕಿಲ್ಲ. ಸಹಾಯ ಬೇಕಿದ್ದರೆ ವೇಟರ್‌ಗೆ ತಿಳಿಸಿ.',
    changeOrder: 'ಆರ್ಡರ್ ಬದಲಾಯಿಸಿ', cancelOrder: 'ಆರ್ಡರ್ ರದ್ದು ಮಾಡಿ', editTitle: 'ನಿಮ್ಮ ಆರ್ಡರ್ ಬದಲಾಯಿಸಿ', saveEdit: 'ಬದಲಾವಣೆ ಕಳುಹಿಸಿ', keepEdit: 'ಮೊದಲಿನಂತೆಯೇ ಇರಲಿ', editing: 'ನಿಮ್ಮ ಟೇಬಲ್‌ನಲ್ಲಿ ಯಾರೋ ಈ ಆರ್ಡರ್ ಬದಲಾಯಿಸುತ್ತಿದ್ದಾರೆ.', sureTitle: 'ಪೂರ್ತಿ ಆರ್ಡರ್ ರದ್ದು ಮಾಡಬೇಕೇ?', sureSub: 'ಅಡುಗೆಮನೆಗೆ ಇನ್ನೂ ಏನೂ ಹೋಗಿಲ್ಲ, ಆದ್ದರಿಂದ ಹಣ ಕೊಡಬೇಕಿಲ್ಲ.', sureYes: 'ಹೌದು, ರದ್ದು ಮಾಡಿ', sureNo: 'ಬೇಡ, ಇರಲಿ',
    chTitle: 'ರೆಸ್ಟೋರೆಂಟ್ ನಿಮ್ಮ ಆರ್ಡರ್ ಬದಲಾಯಿಸಿದೆ', chOff: '{name} ತೆಗೆಯಲಾಗಿದೆ: {why}', chOffNo: '{name} ತೆಗೆಯಲಾಗಿದೆ', chAdd: '{n} × {name} ನಿಮಗಾಗಿ ಸೇರಿಸಲಾಗಿದೆ', chQty: '{name}: {m} ಅಲ್ಲ, {n}', why: { soldout: 'ಇಂದು ಖಾಲಿಯಾಗಿದೆ', cant: 'ಈಗ ಮಾಡಲು ಆಗುವುದಿಲ್ಲ', mistake: 'ತಪ್ಪಾಗಿ ಒತ್ತಲಾಗಿದೆ', nowant: 'ನಿಮಗೆ ಬೇಡವಾಗಿತ್ತು', asked: 'ನೀವು ಕೇಳಿದ್ದಿರಿ', closed: 'ಅಡುಗೆಮನೆ ಮುಚ್ಚಿದೆ' },
    askBtn: 'ಬದಲಾಯಿಸಲು ಕೇಳಿ', askHead: '{n} × {name} ಬದಲಾಯಿಸಬೇಕೇ?', askNew: 'ಅಡುಗೆ ಇನ್ನೂ ಶುರುವಾಗಿಲ್ಲ. ವೇಟರ್ ನಿಮಗೆ ಉತ್ತರಿಸುತ್ತಾರೆ.', askStarted: 'ಅಡುಗೆ ಆಗಲೇ ಶುರುವಾಗಿದೆ, ಆದ್ದರಿಂದ ರೆಸ್ಟೋರೆಂಟ್ ನಿರ್ಧರಿಸುತ್ತದೆ.', askCancel: 'ಈ ತಿನಿಸು ರದ್ದು ಮಾಡಲು ಕೇಳಿ', askOr: 'ಅಥವಾ ಇಷ್ಟು ಮಾಡಿ', askFor: '{n} ಮಾಡಲು ಕೇಳಿ', askLeave: 'ಹಾಗೇ ಇರಲಿ',
    askedCancel: 'ಇದನ್ನು ರದ್ದು ಮಾಡಲು ಕೇಳಿದ್ದೀರಿ. ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಿರಿ.', askedQty: '{n} ಮಾಡಲು ಕೇಳಿದ್ದೀರಿ. ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಿರಿ.', reply: { yes: 'ನೀವು ಕೇಳಿದಂತೆ ಬದಲಾಯಿಸಲಾಗಿದೆ.', no: 'ರೆಸ್ಟೋರೆಂಟ್ ಇದನ್ನು ಬದಲಾಯಿಸಲು ಆಗಲಿಲ್ಲ.', late: 'ತಡವಾಯಿತು, ಆಗಲೇ ತಯಾರಾಗುತ್ತಿತ್ತು.', served: 'ಆಗಲೇ ಬಡಿಸಲಾಗಿತ್ತು.' }, eSent: 'ನಿಮ್ಮ ಆರ್ಡರ್ ಆಗಲೇ ಅಡುಗೆಮನೆಗೆ ಹೋಗಿದೆ.', eReady: 'ಇದು ಈಗ ಸಿದ್ಧವಾಗಿದೆ, ಬದಲಾಯಿಸಲು ಆಗುವುದಿಲ್ಲ.',
  },
  te: {
    lang: 'తెలుగు', pickLang: 'భాష ఎంచుకోండి', pickHint: 'మెనూ పైన భాషను ఎప్పుడైనా మార్చవచ్చు.', changeLang: 'భాష మార్చండి',
    back: 'వెనక్కి', fewer: 'ఒకటి తక్కువ', moreOne: 'ఇంకొకటి',
    table: 'టేబుల్ {n}', room: 'రూమ్ {n}', welcome: 'స్వాగతం', homeLine: 'ఫోన్ నుండి ఆర్డర్ చేయండి. చివర్లో చెల్లించండి.', openMenu: 'మెనూ చూడండి', toRoom: 'నా రూమ్‌కి తిరిగి',
    callWaiter: 'వెయిటర్‌ను పిలవండి', waiterOn: 'వెయిటర్ వస్తున్నారు', waiterSent: 'వెయిటర్‌కు తెలియజేశాం', waiterAgain: 'మళ్లీ పిలవండి', popular: 'ఇక్కడ ఎక్కువగా ఆర్డర్ చేసేవి', fromMenu: 'మా మెనూ నుండి', soFar: 'ఇప్పటివరకు ఆర్డర్', paidSee: '{amt} చెల్లించారు. బిల్ చూడండి.',
    menu: 'మెనూ', search: 'వంటకం వెతకండి', clear: 'తుడిచేయండి', veg: 'వెజ్', most: 'ఎక్కువ ఆర్డర్లు', fresh: 'కొత్తది', limited: 'కొంచెమే ఉంది', dish1: 'వంటకం', dishN: 'వంటకాలు', seeOrder: 'ఆర్డర్ చూడండి', soldOut: 'అయిపోయింది', from: '{amt} నుండి', noMatch: 'అలాంటి వంటకం దొరకలేదు.', other: 'ఇతరాలు',
    allergy: 'దేనికైనా అలర్జీ ఉంటే వెయిటర్‌కు చెప్పండి.', gstBefore: '{n}% GST అదనం.',
    add: 'ఆర్డర్‌లో చేర్చండి', spice: 'కారం ఎంత కావాలి?', spices: ['తక్కువ', 'మధ్యస్థం', 'ఎక్కువ'], askTitle: 'వంటగదికి చెప్పండి',
    ask: { less_spicy: 'తక్కువ కారం', extra_spicy: 'ఎక్కువ కారం', no_onion: 'ఉల్లిపాయ వద్దు', no_garlic: 'వెల్లుల్లి వద్దు', jain: 'జైన్' },
    yourOrder: 'మీ ఆర్డర్', addMore: 'మరిన్ని చేర్చండి', nothing: 'ఇంకా ఏమీ చేర్చలేదు.', noteTitle: 'వంటగదికి ఇంకేమైనా చెప్పాలా?', notePh: 'ఇక్కడ రాయండి (కావాలంటే)',
    billWa: 'బిల్ కోసం మీ పేరు', billWaSub: 'ఇది ఒక్కసారే అడుగుతాం. డబ్బు చెల్లించాక బిల్ ఇక్కడే తెరుచుకుంటుంది; రెస్టారెంట్ దాన్ని WhatsApp లో కూడా పంపవచ్చు. ఇక్కడ ఉన్న అందరూ ఇంకా ఆర్డర్ చేయవచ్చు; బిల్ ఒక్కటే వస్తుంది.', name: 'మీ పేరు', phone: 'WhatsApp నంబర్', needName: 'దయచేసి మీ పేరు రాయండి.', needPhone: '10 అంకెల WhatsApp నంబర్ రాయండి.',
    total: 'మొత్తం', gst: 'GST అదనం', send: 'ఆర్డర్ పంపండి', sending: 'పంపుతున్నాం…', payEnd: 'రెస్టారెంట్ ఆర్డర్ చూస్తుంది, తర్వాత వంట మొదలవుతుంది. చివర్లో చెల్లించండి.',
    sentTitle: 'నిర్ధారించారు. ఆర్డర్ వంటగదిలో ఉంది', cookTitle: 'మీ భోజనం వండుతున్నారు', readyTitle: 'మీ వంటకం వస్తోంది', servedTitle: 'అన్నీ వడ్డించారు', servedSub: 'హాయిగా భోజనం చేయండి. అయిపోయాక చెల్లించండి.', heldTitle: 'రెస్టారెంట్ మీ ఆర్డర్‌ను నిర్ధారిస్తోంది', heldSub: 'అప్పటివరకు దాన్ని మార్చవచ్చు లేదా రద్దు చేయవచ్చు.', selfUpdate: 'ఈ పేజీ దానంతట అదే మారుతుంది.',
    orderNo: 'ఆర్డర్ నంబర్', steps: ['పంపారు', 'నిర్ధారణ', 'వండుతున్నారు', 'వడ్డించారు'], st: { held: 'ఇంకా నిర్ధారించలేదు', new: 'వంటగదిలో', cooking: 'వండుతున్నారు', ready: 'సిద్ధం', served: 'వడ్డించారు', cancelled: 'రద్దు', removed: 'తీసేశారు' },
    byWaiter: 'వెయిటర్ తీసుకున్నది', note: 'గమనిక', orderMore: 'మరిన్ని ఆర్డర్ చేయండి', bill: 'బిల్ చూడండి', billSoFar: 'ఇప్పటివరకు బిల్',
    billTitle: 'బిల్', billNo: 'బిల్ నం.', subtotal: 'వంటకాల మొత్తం', tip: 'సిబ్బందికి టిప్', noTip: 'వద్దు', optional: 'ఇష్టమైతే', payWith: 'ఎలా చెల్లిస్తారు?', payHere: 'ఇప్పుడే ఈ ఫోన్ నుండి చెల్లించండి', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) లేదా కార్డ్', payCounter: 'కౌంటర్‌లో చెల్లించండి', payCounterSub: 'నగదు లేదా UPI',
    payVia: 'ఆన్‌లైన్ డబ్బు Razorpay ద్వారా నేరుగా రెస్టారెంట్ ఖాతాకు వెళ్తుంది.', payBtn: '{amt} చెల్లించండి', opening: 'తెరుచుకుంటోంది…', heldPay: 'వెయిటర్ మీ చివరి ఆర్డర్‌ను ఇంకా నిర్ధారించలేదు. కొంచెం ఆగండి.', told: 'కౌంటర్‌కు చెప్పాం. డబ్బు అందగానే బిల్ లింక్ ఇక్కడ వస్తుంది.', willCounter: 'కౌంటర్‌లో చెల్లిస్తాను', waitCounter: 'కౌంటర్ కోసం వేచి ఉంది…', payFail: 'చెల్లింపు మొదలవలేదు. మళ్లీ ప్రయత్నించండి.',
    paidAmt: '{amt} చెల్లించారు', thanks: 'ధన్యవాదాలు', comeAgain: 'మళ్లీ రండి.', by: { online: 'ఆన్‌లైన్', cash: 'నగదు', upi: 'UPI', card: 'కార్డ్' }, yourBill: 'మీ బిల్', yourBillSub: 'తెరవండి, సేవ్ చేయండి లేదా ప్రింట్ తీయండి', howMeal: 'భోజనం ఎలా ఉంది?', reviewHelps: 'మీ Google రివ్యూ చిన్న రెస్టారెంట్‌కు చాలా సహాయపడుతుంది.', stars: 'Google లో {n} స్టార్', writeReview: 'Google రివ్యూ రాయండి', atHome: 'ఇంటికి కావాలా?', atHomeSub: 'డెలివరీ లేదా పార్సెల్ ఆర్డర్ చేయండి',
    rate: 'Google లో రేటింగ్ ఇవ్వండి', rateSub: 'మా Google పేజీ తెరుచుకుంటుంది', follow: '@{h} ను ఫాలో అవ్వండి', followSub: 'Instagram లో కొత్త వంటకాలు, ఆఫర్లు', wifi: 'ఉచిత Wi-Fi: {n}', wifiPass: 'పాస్‌వర్డ్: {p}',
    p1t: 'ఈ లింక్ పూర్తిగా లేదు', p1x: 'టేబుల్ మీద కార్డ్‌ను మళ్లీ ట్యాప్ చేయండి లేదా వెయిటర్‌కు చెప్పండి.', p2t: 'రెస్టారెంట్ దొరకలేదు', p2x: 'ఈ లింక్‌లో రెస్టారెంట్ తెరుచుకోదు. దయచేసి వెయిటర్‌కు చెప్పండి.', p3t: 'ఈ లింక్ పనిచేయడం లేదు', p3x: 'దయచేసి వెయిటర్‌కు చెప్పండి. వారు ఆర్డర్ తీసుకుంటారు లేదా కొత్త కార్డ్ ఇస్తారు.',
    eGone: 'ఒక వంటకం ఇప్పుడు మెనూలో లేదు. మీ ఆర్డర్ చూడండి.', eOut: '{name} ఇప్పుడు లేదు.', eWait: 'ఆర్డర్ ఇప్పుడే పంపారు. కొన్ని సెకన్లు ఆగండి.', eMany: 'ఒక ఆర్డర్‌లో చాలా వంటకాలు ఉన్నాయి. రెండుసార్లు పంపండి.', eAsk: 'దయచేసి వెయిటర్‌కు చెప్పండి.', eOther: 'ఏదో పొరపాటు జరిగింది. మళ్లీ ప్రయత్నించండి.',
    openBill: 'నడుస్తున్న బిల్: {name}', openBillSub: 'మీ ఆర్డర్ కూడా ఇదే బిల్‌లో చేరుతుంది. కలిసి రాలేదా? ముందు వెయిటర్‌ను పిలవండి.', eLeft: '{name}: {n} మాత్రమే మిగిలాయి.',
    dineIn: 'ఇక్కడే భోజనం', takeaway: 'పార్సెల్', delivery: 'హోమ్ డెలివరీ', vegOnly: 'వెజ్ మాత్రమే', addWord: 'జోడించు', noDishes: 'ఇక్కడ వంటకాలు లేవు.', takeNote: 'ఇప్పుడే ఆర్డర్ చేసి కౌంటర్ దగ్గర తీసుకోండి. పేరు, ఫోన్ నంబర్ చాలు, అడ్రస్ అవసరం లేదు.', deliverNote: 'వేడివేడి భోజనం మీ ఇంటి వద్దకే.',
    dineTitle: 'రెస్టారెంట్‌లో లేదా రూమ్‌లో ఉన్నారా? అక్కడి నుంచే ఆర్డర్ చేయండి', dineNote: 'టేబుల్ లేదా రూమ్‌లోని కార్డ్‌కు ఫోన్ తాకించండి, లేదా QR కోడ్ స్కాన్ చేయండి. రెస్టారెంట్ ఆర్డర్‌ను నిర్ధారిస్తుంది; డబ్బు చివర్లో (రూమ్‌లో: చెకౌట్ సమయంలో). అడ్రస్ అవసరం లేదు.', dineHint: 'ఇక్కడి నుంచి ఆర్డర్ చేయడానికి పైన పార్సెల్ లేదా హోమ్ డెలివరీ ఎంచుకోండి.',
    payEndAuto: 'పంపాక {n} సెకన్లలో మార్చవచ్చు, తర్వాత వంట మొదలవుతుంది. చివర్లో చెల్లించండి.', autoTitle: '{time} లో వంటగదికి వెళ్తుంది', autoSub: 'ఏదైనా తప్పా? ఇప్పుడే మార్చండి.', emptyTitle: 'ఈ ఆర్డర్‌లో ఏమీ మిగలలేదు', moreSub: 'మీరు ఎప్పుడైనా మరిన్ని ఆర్డర్ చేయవచ్చు.', offTitle: 'ఈ ఆర్డర్ రద్దయింది', offSub: 'దీనికి డబ్బు అక్కర్లేదు. సహాయం కావాలంటే వెయిటర్‌కు చెప్పండి.',
    changeOrder: 'ఆర్డర్ మార్చండి', cancelOrder: 'ఆర్డర్ రద్దు చేయండి', editTitle: 'మీ ఆర్డర్ మార్చండి', saveEdit: 'మార్పులు పంపండి', keepEdit: 'ముందులాగే ఉంచండి', editing: 'మీ టేబుల్ దగ్గర ఎవరో ఈ ఆర్డర్‌ను మారుస్తున్నారు.', sureTitle: 'మొత్తం ఆర్డర్ రద్దు చేయాలా?', sureSub: 'వంటగదికి ఇంకా ఏమీ వెళ్లలేదు, కాబట్టి డబ్బు అక్కర్లేదు.', sureYes: 'అవును, రద్దు చేయండి', sureNo: 'వద్దు, ఉంచండి',
    chTitle: 'రెస్టారెంట్ మీ ఆర్డర్‌ను మార్చింది', chOff: '{name} తీసేశారు: {why}', chOffNo: '{name} తీసేశారు', chAdd: '{n} × {name} మీ కోసం చేర్చారు', chQty: '{name}: {m} కాదు, {n}', why: { soldout: 'ఈరోజు అయిపోయింది', cant: 'ఇప్పుడు వండలేరు', mistake: 'పొరపాటున నొక్కారు', nowant: 'మీకు వద్దు', asked: 'మీరు అడిగారు', closed: 'వంటగది మూసి ఉంది' },
    askBtn: 'మార్చమని అడగండి', askHead: '{n} × {name} మార్చాలా?', askNew: 'వంట ఇంకా మొదలు కాలేదు. వెయిటర్ మీకు సమాధానం ఇస్తారు.', askStarted: 'వంట ఇప్పటికే మొదలైంది, కాబట్టి రెస్టారెంట్ నిర్ణయిస్తుంది.', askCancel: 'ఈ వంటకం రద్దు చేయమని అడగండి', askOr: 'లేదా ఇన్ని చేయండి', askFor: '{n} చేయమని అడగండి', askLeave: 'అలాగే ఉంచండి',
    askedCancel: 'దీన్ని రద్దు చేయమని అడిగారు. సమాధానం కోసం ఆగండి.', askedQty: '{n} చేయమని అడిగారు. సమాధానం కోసం ఆగండి.', reply: { yes: 'మీరు అడిగినట్టే మార్చారు.', no: 'రెస్టారెంట్ దీన్ని మార్చలేకపోయింది.', late: 'ఆలస్యమైంది, అప్పటికే వండుతున్నారు.', served: 'అప్పటికే వడ్డించారు.' }, eSent: 'మీ ఆర్డర్ ఇప్పటికే వంటగదికి వెళ్లింది.', eReady: 'ఇది ఇప్పుడు సిద్ధంగా ఉంది, మార్చలేము.',
  },
  ta: {
    lang: 'தமிழ்', pickLang: 'மொழியைத் தேர்வு செய்யுங்கள்', pickHint: 'மெனுவின் மேலே மொழியை எப்போது வேண்டுமானாலும் மாற்றலாம்.', changeLang: 'மொழியை மாற்ற',
    back: 'பின்னால்', fewer: 'ஒன்று குறைவு', moreOne: 'இன்னொன்று',
    table: 'டேபிள் {n}', room: 'ரூம் {n}', welcome: 'வரவேற்கிறோம்', homeLine: 'போனிலிருந்து ஆர்டர் செய்யுங்கள். கடைசியில் பணம் செலுத்துங்கள்.', openMenu: 'மெனு பாருங்கள்', toRoom: 'என் ரூமுக்குத் திரும்பு',
    callWaiter: 'வெயிட்டரை அழைக்கவும்', waiterOn: 'வெயிட்டர் வருகிறார்', waiterSent: 'வெயிட்டரிடம் சொல்லிவிட்டோம்', waiterAgain: 'மீண்டும் அழைக்கவும்', popular: 'இங்கு அதிகம் ஆர்டர் செய்பவை', fromMenu: 'எங்கள் மெனுவிலிருந்து', soFar: 'இதுவரை ஆர்டர்', paidSee: '{amt} செலுத்தப்பட்டது. பில்லைப் பாருங்கள்.',
    menu: 'மெனு', search: 'உணவைத் தேடுங்கள்', clear: 'அழி', veg: 'வெஜ்', most: 'அதிகம் விரும்புவது', fresh: 'புதியது', limited: 'கொஞ்சமே உள்ளது', dish1: 'உணவு', dishN: 'உணவுகள்', seeOrder: 'ஆர்டர்', soldOut: 'தீர்ந்தது', from: '{amt} முதல்', noMatch: 'அப்படி ஒரு உணவு இல்லை.', other: 'மற்றவை',
    allergy: 'எதற்காவது அலர்ஜி இருந்தால் வெயிட்டரிடம் சொல்லுங்கள்.', gstBefore: '{n}% GST தனி.',
    add: 'ஆர்டரில் சேர்க்க', spice: 'காரம் எவ்வளவு வேண்டும்?', spices: ['குறைவு', 'மிதம்', 'அதிகம்'], askTitle: 'சமையலறைக்குச் சொல்லுங்கள்',
    ask: { less_spicy: 'காரம் குறைவு', extra_spicy: 'காரம் அதிகம்', no_onion: 'வெங்காயம் வேண்டாம்', no_garlic: 'பூண்டு வேண்டாம்', jain: 'ஜெயின்' },
    yourOrder: 'உங்கள் ஆர்டர்', addMore: 'மேலும் சேர்க்க', nothing: 'இன்னும் எதுவும் சேர்க்கவில்லை.', noteTitle: 'சமையலறைக்கு வேறு ஏதாவது சொல்ல வேண்டுமா?', notePh: 'இங்கே எழுதுங்கள் (தேவைப்பட்டால்)',
    billWa: 'பில்லுக்கு உங்கள் பெயர்', billWaSub: 'இதை ஒருமுறை மட்டுமே கேட்போம். பணம் செலுத்தியதும் பில் இங்கேயே திறக்கும்; உணவகம் அதை WhatsApp-இலும் அனுப்பலாம். இங்கு உள்ள எல்லோரும் மேலும் ஆர்டர் செய்யலாம்; பில் ஒன்றுதான் வரும்.', name: 'உங்கள் பெயர்', phone: 'WhatsApp எண்', needName: 'உங்கள் பெயரை எழுதுங்கள்.', needPhone: '10 இலக்க WhatsApp எண்ணை எழுதுங்கள்.',
    total: 'மொத்தம்', gst: 'GST தனி', send: 'ஆர்டரை அனுப்பவும்', sending: 'அனுப்பப்படுகிறது…', payEnd: 'உணவகம் ஆர்டரைப் பார்க்கும், பிறகு சமையல் தொடங்கும். கடைசியில் பணம் செலுத்துங்கள்.',
    sentTitle: 'உறுதியானது. ஆர்டர் சமையலறையில் உள்ளது', cookTitle: 'உங்கள் உணவு தயாராகிறது', readyTitle: 'உங்கள் உணவு வந்துகொண்டிருக்கிறது', servedTitle: 'எல்லாம் பரிமாறப்பட்டது', servedSub: 'நிதானமாகச் சாப்பிடுங்கள். முடிந்ததும் பணம் செலுத்துங்கள்.', heldTitle: 'உணவகம் உங்கள் ஆர்டரை உறுதி செய்கிறது', heldSub: 'அதுவரை அதை மாற்றலாம் அல்லது ரத்து செய்யலாம்.', selfUpdate: 'இந்தப் பக்கம் தானாக மாறும்.',
    orderNo: 'ஆர்டர் எண்', steps: ['சென்றது', 'உறுதி', 'சமையல்', 'வந்தது'], st: { held: 'இன்னும் உறுதியாகவில்லை', new: 'கிச்சனில்', cooking: 'தயாராகிறது', ready: 'தயார்', served: 'பரிமாறப்பட்டது', cancelled: 'ரத்து', removed: 'நீக்கப்பட்டது' },
    byWaiter: 'வெயிட்டர் எடுத்தது', note: 'குறிப்பு', orderMore: 'மேலும் ஆர்டர் செய்ய', bill: 'பில்லைப் பார்க்க', billSoFar: 'இதுவரை பில்',
    billTitle: 'பில்', billNo: 'பில் எண்', subtotal: 'உணவின் தொகை', tip: 'ஊழியர்களுக்கு டிப்ஸ்', noTip: 'வேண்டாம்', optional: 'விருப்பப்பட்டால்', payWith: 'எப்படிப் பணம் செலுத்துகிறீர்கள்?', payHere: 'இப்போதே இந்தப் போனிலிருந்து செலுத்துங்கள்', payHereSub: 'UPI (Google Pay, PhonePe, Paytm) அல்லது கார்டு', payCounter: 'கவுண்டரில் செலுத்துங்கள்', payCounterSub: 'ரொக்கம் அல்லது UPI',
    payVia: 'ஆன்லைன் பணம் Razorpay மூலம் நேராக உணவகத்தின் கணக்குக்குச் செல்லும்.', payBtn: '{amt} செலுத்துங்கள்', opening: 'திறக்கிறது…', heldPay: 'வெயிட்டர் உங்கள் கடைசி ஆர்டரை இன்னும் உறுதி செய்யவில்லை. சற்றுக் காத்திருங்கள்.', told: 'கவுண்டருக்குத் தெரிவித்துவிட்டோம். பணம் கிடைத்ததும் பில் லிங்க் இங்கே வரும்.', willCounter: 'கவுண்டரில் செலுத்துகிறேன்', waitCounter: 'கவுண்டருக்காகக் காத்திருக்கிறது…', payFail: 'பணம் செலுத்துவது தொடங்கவில்லை. மீண்டும் முயலுங்கள்.',
    paidAmt: '{amt} செலுத்தப்பட்டது', thanks: 'நன்றி', comeAgain: 'மீண்டும் வாருங்கள்.', by: { online: 'ஆன்லைன்', cash: 'ரொக்கம்', upi: 'UPI', card: 'கார்டு' }, yourBill: 'உங்கள் பில்', yourBillSub: 'திறக்கலாம், சேமிக்கலாம், அச்சிடலாம்', howMeal: 'சாப்பாடு எப்படி இருந்தது?', reviewHelps: 'உங்கள் Google விமர்சனம் ஒரு சிறிய உணவகத்துக்கு மிகவும் உதவும்.', stars: 'Google-இல் {n} ஸ்டார்', writeReview: 'Google விமர்சனம் எழுதுங்கள்', atHome: 'வீட்டுக்கு வேண்டுமா?', atHomeSub: 'டெலிவரி அல்லது பார்சல் ஆர்டர் செய்யுங்கள்',
    rate: 'Google-இல் மதிப்பிடுங்கள்', rateSub: 'எங்கள் Google பக்கம் திறக்கும்', follow: '@{h} பின்தொடருங்கள்', followSub: 'Instagram-இல் புதிய உணவுகள், சலுகைகள்', wifi: 'இலவச Wi-Fi: {n}', wifiPass: 'பாஸ்வேர்ட்: {p}',
    p1t: 'இந்த லிங்க் முழுமையாக இல்லை', p1x: 'டேபிளில் உள்ள கார்டை மீண்டும் தட்டுங்கள் அல்லது வெயிட்டரிடம் சொல்லுங்கள்.', p2t: 'உணவகம் கிடைக்கவில்லை', p2x: 'இந்த லிங்கில் உணவகம் திறக்காது. வெயிட்டரிடம் சொல்லுங்கள்.', p3t: 'இந்த லிங்க் வேலை செய்யவில்லை', p3x: 'வெயிட்டரிடம் சொல்லுங்கள். அவர் ஆர்டர் எடுப்பார் அல்லது புதிய கார்டு தருவார்.',
    eGone: 'ஒரு உணவு இப்போது மெனுவில் இல்லை. உங்கள் ஆர்டரைப் பாருங்கள்.', eOut: '{name} இப்போது இல்லை.', eWait: 'ஆர்டர் இப்போதுதான் அனுப்பப்பட்டது. சில வினாடிகள் காத்திருங்கள்.', eMany: 'ஒரே ஆர்டரில் நிறைய உணவுகள் உள்ளன. இரண்டு முறையாக அனுப்புங்கள்.', eAsk: 'வெயிட்டரிடம் சொல்லுங்கள்.', eOther: 'ஏதோ தவறு நடந்தது. மீண்டும் முயலுங்கள்.',
    openBill: 'நடப்பு பில்: {name}', openBillSub: 'உங்கள் ஆர்டரும் இதே பில்லில் சேரும். ஒன்றாக வரவில்லையா? முதலில் வெயிட்டரை அழைக்கவும்.', eLeft: '{name}: {n} மட்டுமே மீதம் உள்ளன.',
    dineIn: 'இங்கேயே சாப்பிட', takeaway: 'பார்சல்', delivery: 'ஹோம் டெலிவரி', vegOnly: 'வெஜ் மட்டும்', addWord: 'சேர்', noDishes: 'இங்கு உணவுகள் இல்லை.', takeNote: 'இப்போதே ஆர்டர் செய்து கவுண்டரில் பெற்றுக்கொள்ளுங்கள். பெயரும் ஃபோன் எண்ணும் போதும், முகவரி வேண்டாம்.', deliverNote: 'சூடான உணவு உங்கள் வீட்டு வாசலில்.',
    dineTitle: 'உணவகத்தில் அல்லது அறையில் இருக்கிறீர்களா? அங்கிருந்தே ஆர்டர் செய்யுங்கள்', dineNote: 'மேசை அல்லது அறையில் உள்ள கார்டில் ஃபோனைத் தொடுங்கள், அல்லது QR குறியீட்டை ஸ்கேன் செய்யுங்கள். உணவகம் ஆர்டரை உறுதி செய்யும்; பணம் கடைசியில் (அறையில்: செக்-அவுட்டில்). முகவரி வேண்டாம்.', dineHint: 'இங்கிருந்து ஆர்டர் செய்ய மேலே பார்சல் அல்லது ஹோம் டெலிவரியைத் தேர்ந்தெடுங்கள்.',
    payEndAuto: 'அனுப்பிய பிறகு {n} வினாடிகளுக்குள் மாற்றலாம், பிறகு சமையல் தொடங்கும். கடைசியில் பணம் செலுத்துங்கள்.', autoTitle: '{time} இல் சமையலறைக்குச் செல்லும்', autoSub: 'ஏதாவது தவறா? இப்போதே மாற்றுங்கள்.', emptyTitle: 'இந்த ஆர்டரில் எதுவும் மீதமில்லை', moreSub: 'எப்போது வேண்டுமானாலும் மேலும் ஆர்டர் செய்யலாம்.', offTitle: 'இந்த ஆர்டர் ரத்து செய்யப்பட்டது', offSub: 'இதற்குப் பணம் இல்லை. உதவி வேண்டுமானால் வெயிட்டரிடம் சொல்லுங்கள்.',
    changeOrder: 'ஆர்டரை மாற்ற', cancelOrder: 'ஆர்டரை ரத்து செய்ய', editTitle: 'உங்கள் ஆர்டரை மாற்றவும்', saveEdit: 'மாற்றங்களை அனுப்பவும்', keepEdit: 'முன்பு போலவே இருக்கட்டும்', editing: 'உங்கள் மேசையில் யாரோ இந்த ஆர்டரை மாற்றுகிறார்கள்.', sureTitle: 'முழு ஆர்டரையும் ரத்து செய்யவா?', sureSub: 'சமையலறைக்கு இன்னும் எதுவும் செல்லவில்லை, எனவே பணம் இல்லை.', sureYes: 'ஆம், ரத்து செய்யவும்', sureNo: 'வேண்டாம், இருக்கட்டும்',
    chTitle: 'உணவகம் உங்கள் ஆர்டரை மாற்றியது', chOff: '{name} நீக்கப்பட்டது: {why}', chOffNo: '{name} நீக்கப்பட்டது', chAdd: '{n} × {name} உங்களுக்காகச் சேர்க்கப்பட்டது', chQty: '{name}: {m} அல்ல, {n}', why: { soldout: 'இன்று தீர்ந்துவிட்டது', cant: 'இப்போது சமைக்க முடியாது', mistake: 'தவறுதலாக அழுத்தப்பட்டது', nowant: 'உங்களுக்கு வேண்டாம்', asked: 'நீங்கள் கேட்டீர்கள்', closed: 'சமையலறை மூடப்பட்டுள்ளது' },
    askBtn: 'மாற்றக் கேட்க', askHead: '{n} × {name} மாற்றவா?', askNew: 'சமையல் இன்னும் தொடங்கவில்லை. வெயிட்டர் பதில் சொல்வார்.', askStarted: 'சமையல் ஏற்கெனவே தொடங்கிவிட்டது, எனவே உணவகம் முடிவு செய்யும்.', askCancel: 'இந்த உணவை ரத்து செய்யக் கேட்க', askOr: 'அல்லது இவ்வளவு', askFor: '{n} எனக் கேட்க', askLeave: 'அப்படியே இருக்கட்டும்',
    askedCancel: 'இதை ரத்து செய்யக் கேட்டீர்கள். பதிலுக்குக் காத்திருங்கள்.', askedQty: '{n} எனக் கேட்டீர்கள். பதிலுக்குக் காத்திருங்கள்.', reply: { yes: 'நீங்கள் கேட்டபடி மாற்றப்பட்டது.', no: 'உணவகத்தால் இதை மாற்ற முடியவில்லை.', late: 'தாமதமாகிவிட்டது, ஏற்கெனவே சமைக்கப்பட்டது.', served: 'ஏற்கெனவே பரிமாறப்பட்டது.' }, eSent: 'உங்கள் ஆர்டர் ஏற்கெனவே சமையலறைக்குச் சென்றுவிட்டது.', eReady: 'இது இப்போது தயார், மாற்ற முடியாது.',
  },
};
