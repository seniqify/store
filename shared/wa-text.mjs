/**
 * shared/wa-text.mjs - the words of a shop's own WhatsApp number (approved
 * mockup, 25 December 2026). PURE. Used by the screens in Manage, which show a
 * message before it goes, and by the server, which sends it: one text, so what
 * the shop saw is what the customer gets.
 */

export const SITE = 'https://www.pocketlink.store/';
export const LANGS = Object.freeze({ en: 'English', hi: 'हिन्दी', mr: 'मराठी' });
export const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
export const firstWord = (s) => String(s ?? '').trim().split(/\s+/)[0] || '';

/** The blanks a template can have, with the value its preview starts from. */
export const BLANKS = Object.freeze({
  'Customer name': 'Sunita', 'Offer name': 'New Year Sale', Discount: '20%', 'Last date': '31 January',
  Product: 'Handloom Chaddar', Price: '₹549', Code: 'HELLO10', 'Order number': '#A7F2C',
});
/** Filled in by PocketLink for each person; every other blank the shop fills once. */
export const OWN_BLANKS = Object.freeze(['Customer name', 'Order number']);
const NO_NAME = { en: 'there', hi: 'जी', mr: 'जी' };

export const blanksIn = (body) => [...new Set([...String(body ?? '').matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]))];
/** A template value may not have new lines or long gaps, and may not be empty. */
export const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
export const valueOf = (blank, vals = {}, lang = 'en') => oneLine(vals[blank]) || (blank === 'Customer name' ? NO_NAME[lang] || NO_NAME.en : oneLine(BLANKS[blank]) || '-');
export const fillText = (body, vals = {}, lang = 'en') => String(body ?? '').replace(/\{([^{}]+)\}/g, (_, b) => valueOf(b, vals, lang));

/** The buttons a shop can put under a template. */
export const BTNS = Object.freeze(['shop', 'track', 'call', 'stop']);
export const BTN_TEXT = Object.freeze({
  en: { shop: 'Open our shop', track: 'Track my order', call: 'Call the shop', stop: 'Stop offers' },
  hi: { shop: 'हमारी दुकान खोलें', track: 'ऑर्डर ट्रैक करें', call: 'दुकान को कॉल करें', stop: 'ऑफर बंद करें' },
  mr: { shop: 'आमचे दुकान उघडा', track: 'ऑर्डर ट्रॅक करा', call: 'दुकानाला कॉल करा', stop: 'ऑफर थांबवा' },
});
export const btnText = (b, lang) => (BTN_TEXT[lang] || BTN_TEXT.en)[b] || b;
export const STOP_PAYLOAD = 'STOP_OFFERS';
const STOP_WORDS = new Set(['stop', 'stop offers', 'stop offer', 'unsubscribe', 'बंद करो', ...Object.values(BTN_TEXT).map((t) => t.stop)]);
export const isStop = (text) => STOP_WORDS.has(String(text ?? '').trim().toLowerCase().replace(/[.!]+$/, ''));

/** Ready messages to start a template from. */
export const IDEAS = Object.freeze([
  { id: 'sale', name: 'Festival sale', kind: 'marketing', img: true, btns: ['shop', 'stop'], body: {
    en: 'Hello {Customer name}, our {Offer name} is on. Get {Discount} off in our shop till {Last date}. We will be happy to see you.',
    hi: 'नमस्ते {Customer name}, हमारी {Offer name} शुरू हो गई है। {Last date} तक हमारी दुकान पर {Discount} की छूट पाएं। आपका स्वागत है।',
    mr: 'नमस्कार {Customer name}, आमचा {Offer name} सुरू झाला आहे. {Last date} पर्यंत आमच्या दुकानात {Discount} सूट मिळवा. तुमचे स्वागत आहे.' } },
  { id: 'new', name: 'New arrival', kind: 'marketing', img: true, btns: ['shop', 'stop'], body: {
    en: 'Hello {Customer name}, we have new {Product} in our shop. The price is {Price}. Tap below to see the photos.',
    hi: 'नमस्ते {Customer name}, हमारी दुकान में नया {Product} आ गया है। कीमत {Price} है। फोटो देखने के लिए नीचे टैप करें।',
    mr: 'नमस्कार {Customer name}, आमच्या दुकानात नवीन {Product} आले आहे. किंमत {Price} आहे. फोटो पाहण्यासाठी खाली टॅप करा.' } },
  { id: 'miss', name: 'We miss you', kind: 'marketing', img: true, btns: ['shop', 'stop'], body: {
    en: 'Hello {Customer name}, it has been a while. Take {Discount} off your next order with the code {Code} before {Last date}. We will be happy to see you again.',
    hi: 'नमस्ते {Customer name}, बहुत दिन हो गए। {Last date} से पहले कोड {Code} लगाएं और अगले ऑर्डर पर {Discount} की छूट पाएं। आपका फिर से स्वागत है।',
    mr: 'नमस्कार {Customer name}, खूप दिवस झाले. {Last date} पूर्वी {Code} हा कोड वापरा आणि पुढच्या ऑर्डरवर {Discount} सूट मिळवा. तुमचे पुन्हा स्वागत आहे.' } },
  { id: 'packed', name: 'Order is packed', kind: 'update', img: false, btns: ['track'], body: {
    en: 'Hello {Customer name}, your order {Order number} is packed and will leave our shop today. We will send you the tracking link.',
    hi: 'नमस्ते {Customer name}, आपका ऑर्डर {Order number} पैक हो गया है और आज दुकान से निकलेगा। हम आपको ट्रैकिंग लिंक भेजेंगे।',
    mr: 'नमस्कार {Customer name}, तुमची ऑर्डर {Order number} पॅक झाली आहे आणि आज दुकानातून निघेल. आम्ही तुम्हाला ट्रॅकिंग लिंक पाठवू.' } },
]);

/** What Meta would refuse, said before it is sent: 'stop' blocks, 'warn' does not. */
export function checkDraft(d = {}) {
  const b = String(d.body ?? '').trim();
  const out = [];
  if (!String(d.name ?? '').trim()) out.push(['stop', 'Give the template a name.']);
  if (b.length < 20) out.push(['stop', 'Write the message, at least one full line.']);
  if (b.startsWith('{')) out.push(['stop', 'Start with a normal word, such as Hello, before the first blank.']);
  if (/\}[\s.,!।]*$/.test(b)) out.push(['stop', 'End with a normal word after the last blank.']);
  if (/\}\s*\{/.test(b)) out.push(['stop', 'Put a word between two blanks.']);
  const blanks = [...b.matchAll(/\{([^{}]+)\}/g)];
  const wrong = blanks.find((m) => !Object.hasOwn(BLANKS, m[1]));
  if (wrong) out.push(['stop', `“${wrong[1]}” is not one of the blanks. Use the ones below the message.`]);
  else if ((b.match(/[{}]/g) || []).length !== blanks.length * 2) out.push(['stop', 'Take out the extra { or } sign.']);
  if (b.length > 1024) out.push(['stop', 'The message is too long. Keep it under 1,024 letters.']);
  if (/\n{3,}/.test(b)) out.push(['stop', 'Leave at most one empty line between two lines.']);
  // Meta refuses a message that is mostly blanks.
  const words = b.replace(/\{[^{}]+\}/g, ' ').split(/\s+/).filter(Boolean).length;
  if (blanks.length && words < blanks.length * 3) out.push(['stop', 'Too many blanks for such a short message. Add a few more words.']);
  if (d.kind === 'update' && /\b(off|sale|discount|offer|coupon)\b|%|सूट|छूट/i.test(b)) out.push(['warn', 'This reads like an offer. Meta will count it as an offer, not an order update.']);
  if (d.kind === 'marketing' && !(d.btns ?? []).includes('stop')) out.push(['warn', 'Add the Stop offers button. People who cannot stop messages block the shop instead.']);
  return out;
}

/** Why Meta did not approve a template. */
export function whyRejected(reason) {
  const r = String(reason ?? '').toUpperCase();
  if (!r || r === 'NONE') return 'Meta gave no reason. Change a few words and send it again.';
  if (r.includes('INVALID_FORMAT')) return 'The blanks are not placed the way Meta wants. Keep a normal word before the first blank, between blanks and after the last one.';
  if (r.includes('PROMOTIONAL') || r.includes('INCORRECT_CATEGORY') || r.includes('TAG_CONTENT_MISMATCH')) return 'Meta reads this as an offer. Choose “Offer” instead of “Order update” and send it again.';
  if (r.includes('ABUSIVE')) return 'Meta says the words may upset people. Write it in a softer way.';
  if (r.includes('SCAM')) return 'Meta thinks it could be a trick. Say clearly who you are and take out words like “urgent” or “prize”.';
  if (r.includes('QUALITY') || r.includes('PACING')) return 'Too many people blocked or reported it. Change the message before you send it again.';
  // Meta's own sentence, when it sends one.
  return /[a-z]/.test(String(reason)) ? String(reason) : 'Meta did not accept it. Change a few words and send it again.';
}

/** Why one message did not arrive (Meta's error numbers), in the shop's words. */
export function whyMissed(code) {
  switch (Number(code)) {
    case 131049: return 'Meta held it back: this person already gets many offers';
    case 131026: return 'This number is not on WhatsApp';
    case 131050: return 'This customer stopped offers in WhatsApp';
    case 131042: return 'Meta could not take the money from your card';
    case 131047: return '24 hours have passed since the customer wrote';
    case 131048: case 368: return 'Meta stopped it: too many people blocked or reported this number';
    case 132015: case 132016: return 'Meta paused this template';
    case 132001: return 'Meta does not have this template any more';
    case 131053: return 'Meta could not open the photo';
    case 190: return 'The connection with Meta ended. Connect your number again';
    case 130429: case 131056: case 80007: case 4: return 'Too many messages at once. Try again in a minute';
    default: return 'It did not arrive. The phone may be off or the number may be old';
  }
}

// ── messages sent inside an open chat ─────────────────────────────────────────

/** Meta takes only JPEG and PNG photos that anyone can open. */
export function waPhoto(src) {
  const s = String(src ?? '');
  return /^https:\/\//i.test(s) && !/\.(webp|gif|svg|avif|heic|mp4)(\?|#|$)/i.test(s) ? s : null;
}
export const productPhoto = (p) => waPhoto(p?.image) || (Array.isArray(p?.images) ? p.images.map(waPhoto).find(Boolean) : null) || null;
/** The prices a customer can pay for a product: its options, or its own price. */
export function productPrices(p) {
  const opts = (Array.isArray(p?.variants?.options) ? p.variants.options : []).filter((o) => o?.name);
  const list = opts.map((o) => ({ name: o.name, price: Number(o.price ?? p.price) || 0, mrp: Number(o.mrp) || 0 }));
  return { label: p?.variants?.label || 'Options', opts: list, price: list.length ? Math.min(...list.map((o) => o.price)) : Number(p?.price) || 0, mrp: Number((list.length ? list.reduce((a, o) => (o.price < a.price ? o : a)).mrp : p?.mrp) || 0) || 0 };
}
/** `p` is the product with today's sale price already on it. */
export function productMsg(p, slug, { cod = true } = {}) {
  const { label, opts, price, mrp } = productPrices(p);
  const varied = new Set(opts.map((o) => o.price)).size > 1;
  const lines = [`*${oneLine(p.name)}*`];
  if (price > 0) lines.push(`${varied ? 'From ' : ''}*${inr(price)}*${mrp > price ? ` ~${inr(mrp)}~` : ''}`);
  if (opts.length) lines.push(`${label === 'Options' ? 'Options' : label}: ${opts.slice(0, 12).map((o) => o.name).join(', ')}${opts.length > 12 ? ' and more' : ''}`);
  if (cod) lines.push('Cash on delivery available');
  return { img: productPhoto(p), t: lines.join('\n'), btns: [{ l: 'Order now', u: `${SITE}${slug}/p/${encodeURIComponent(p.id)}` }] };
}

export const orderNo = (o) => `#${String(o?.id ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase()}`;
export const orderItemsText = (o) => { const i = Array.isArray(o?.items) ? o.items : []; return i.length ? `${i[0]?.name || 'Item'}${i.length > 1 ? ` + ${i.length - 1} more` : ''}` : 'Order'; };
export const isPaid = (o) => o?.paid === true;
/** What the courier or the shop still collects at the door. */
export const dueOf = (o) => (isPaid(o) ? 0 : Math.max(0, (Number(o?.total) || 0) - (Number(o?.advance_paid) || 0)));
/** Where one order stands: new, packing, way, delivered, cancelled. */
export function orderStand(o) {
  const s = String(o?.status ?? '').toLowerCase();
  if (s === 'cancelled') return 'cancelled';
  if (s === 'delivered' || o?.delivered_at) return 'delivered';
  if (s === 'dispatched' || o?.awb) return 'way';
  return s === 'confirmed' ? 'packing' : 'new';
}
export const STAND_TEXT = Object.freeze({ new: 'New', packing: 'Packing', way: 'On the way', delivered: 'Delivered', cancelled: 'Cancelled' });
/** A payment link works until the parcel leaves the shop. */
export const canPayByLink = (o) => !isPaid(o) && ['new', 'packing'].includes(orderStand(o)) && dueOf(o) >= 1;

export function payMsg({ name, shop, order, url }) {
  const due = dueOf(order);
  return { t: `Hi ${firstWord(name) || 'there'}, here is a secure Razorpay link to pay *${inr(due)}* for your order ${orderNo(order)} from *${shop}*.\n\nPay by UPI or card. Once paid, there is nothing to hand over at delivery.`, btns: [{ l: `Pay ${inr(due)}`, u: url }] };
}

export function orderMsg({ name, shop, order, courier = '' }) {
  const hi = `Hi ${firstWord(name) || 'there'}, your order ${orderNo(order)} from *${shop}* `;
  const due = dueOf(order) > 0 ? ` Amount to pay on delivery: *${inr(dueOf(order))}*.` : '';
  const link = (l) => [{ l, u: `${SITE}order/${order.confirm_token}` }];
  switch (orderStand(order)) {
    case 'delivered': return { t: `${hi}has been delivered. Thank you for shopping with us! Tap below to rate your order.`, btns: link('Rate your order') };
    case 'cancelled': return { t: `${hi}is cancelled. Reply here if you have a question.`, btns: link('See the order') };
    case 'way': return { t: `${hi}is on its way${courier ? ` with ${courier}` : ''}.${due}${order.awb ? `\nTracking number: ${order.awb}.` : ''} Tap below to track it.`, btns: link('Track order') };
    default: return { t: `${hi}is being packed.${due} Tap below to follow every step.`, btns: link('Track order') };
  }
}

/** A new order the shop made in the chat, when the ready template is not approved yet. */
export function confirmMsg({ name, shop, order }) {
  const items = (Array.isArray(order.items) ? order.items : []).slice(0, 8).map((i) => `${i.name}${i.variant ? ` · ${i.variant}` : ''} × ${i.qty}`).join('\n');
  return { t: `Hello ${firstWord(name) || 'there'}, thank you for your order ${orderNo(order)} from *${shop}*.\n${items}\n*${inr(order.total)}*, cash on delivery. Please tap below to confirm it.`, btns: [{ l: 'Confirm my order', u: `${SITE}confirm/${order.confirm_token}` }] };
}

export const READY_QUICK = Object.freeze(['Yes, it is available.', 'We send all over India. It takes 3 to 5 days.', 'Cash on delivery is available.', 'Please send your full address with pincode.']);

// ── the automatic messages ────────────────────────────────────────────────────
/**
 * Sent from the shop's own number once Meta has approved them. {{1}}.. are the
 * same values, in the same order, that the senders already make for PocketLink's
 * number; the last ones are the buttons' link endings.
 */
export const AUTO = Object.freeze({
  confirm: { kind: 'update', name: 'Order confirmation', vars: 4, en: { body: 'Hello {{1}}, thank you for your order from {{2}}.\n\nItems: {{3}}\nTotal: {{4}}\n\nPlease tap below to confirm it, so we can start packing.', btns: ['Confirm my order', 'Track order'] },
    sample: ['Sunita', 'Mangal Home Textiles', 'Cotton Bedsheet x 1', '₹799', 'confirm/abc', 'order/abc'] },
  paid: { kind: 'update', name: 'Payment received', vars: 4, en: { body: 'Hello {{1}}, thank you for your order from {{2}}.\n\nWe received your payment: {{3}}\nItems: {{4}}\n\nTap below to follow your order.', btns: ['Track order'] },
    sample: ['Sunita', 'Mangal Home Textiles', '₹799', 'Cotton Bedsheet x 1', 'order/abc'] },
  shipped: { kind: 'update', name: 'Shipped', vars: 4, en: { body: 'Hi {{1}}, your order from {{2}} is on its way with {{3}}. Tracking number: {{4}}. Tap below to track it.', btns: ['Track order'] },
    sample: ['Sunita', 'Mangal Home Textiles', 'Delhivery', '149088234402', 'order/abc'] },
  ofd: { kind: 'update', name: 'Out for delivery', vars: 3, en: { body: 'Hi {{1}}, your order from {{2}} is out for delivery today. Amount to pay on delivery: {{3}}. Please keep your phone reachable.', btns: ['Track order'] },
    sample: ['Sunita', 'Mangal Home Textiles', '₹799', 'order/abc'] },
  failed: { kind: 'update', name: 'Could not deliver', vars: 2, en: { body: 'Hi {{1}}, the delivery partner could not deliver your order from {{2}} today. Tap below to tell us what to do: deliver tomorrow, change the address or cancel.', btns: ['Choose what to do'] },
    sample: ['Sunita', 'Mangal Home Textiles', 'order/abc'] },
  delivered: { kind: 'update', name: 'Delivered', vars: 2, en: { body: 'Hi {{1}}, your order from {{2}} has been delivered. Thank you for shopping with us! Tap below to rate your order.', btns: ['Rate your order'] },
    sample: ['Sunita', 'Mangal Home Textiles', 'order/abc'] },
  cart: { kind: 'marketing', name: 'Cart reminder', vars: 4, stop: true,
    en: { body: 'Hi {{1}}, you left {{2}} in your cart at {{3}} (₹{{4}}). Your items are still saved. Tap below to finish your order in under a minute.', btns: ['Complete my order'] },
    mr: { body: 'नमस्कार {{1}}, तुम्ही कार्टमध्ये ठेवलेले {{2}} अजून {{3}} वर तुमची वाट पाहत आहे (₹{{4}}). तुमच्या वस्तू सेव्ह आहेत, एका मिनिटात ऑर्डर पूर्ण करण्यासाठी खालील बटण दाबा.', btns: ['माझी ऑर्डर पूर्ण करा'] },
    sample: ['Sunita', 'Cotton Bedsheet', 'Mangal Home Textiles', '799', 'cart/abc'] },
  review: { kind: 'update', name: 'Ask for a review', vars: 3,
    en: { body: 'Hi {{1}}, your order from {{2}} has been delivered.\n\nHow was your {{3}}? Please give it a rating. It takes 30 seconds and helps other customers.', btns: ['Rate my order'] },
    mr: { body: 'नमस्कार {{1}}, {{2}} कडून तुमची ऑर्डर पोहोचली आहे.\n\nतुम्हाला {{3}} कसे वाटले? कृपया रेटिंग द्या. फक्त ३० सेकंद लागतात आणि इतर ग्राहकांना मदत होते.', btns: ['रेटिंग द्या'] },
    sample: ['Sunita', 'Mangal Home Textiles', 'Cotton Bedsheet', 'review/abc'] },
});
/** Which approved templates each switch on the Automatic page needs. */
export const AUTO_GROUPS = Object.freeze({ order: ['confirm', 'paid'], ship: ['shipped', 'ofd', 'failed', 'delivered'], cart: ['cart'], review: ['review'] });

/** An automatic message as it stands in the chat: { t, btns }. */
export function autoShown(auto, lang, values = {}) {
  const a = AUTO[auto]; const x = a[lang] || a.en;
  const btns = x.btns.map((l, i) => ({ l, u: SITE + String(values[a.vars + 1 + i] ?? '') }));
  if (a.stop) btns.push({ l: btnText('stop', a[lang] ? lang : 'en') });
  return { t: x.body.replace(/\{\{(\d+)\}\}/g, (_, n) => oneLine(values[n]) || '-'), btns };
}
