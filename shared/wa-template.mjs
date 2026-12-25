/**
 * shared/wa-template.mjs - templates and messages in Meta's own shape. PURE.
 */
import { AUTO, BTNS, SITE, STOP_PAYLOAD, btnText, oneLine, valueOf, blanksIn } from './wa-text.mjs';

const LANG_CODE = { en: 'en', hi: 'hi', mr: 'mr' };
export const CATEGORY = { marketing: 'MARKETING', update: 'UTILITY' };
export const kindOfCategory = (c) => (String(c).toUpperCase() === 'MARKETING' ? 'marketing' : 'update');

/** {Customer name} ... {Price} -> {{1}} ... {{2}}: one number for each place, in order. */
export function positional(body) {
  const names = [];
  const text = String(body).trim().replace(/\{([^{}]+)\}/g, (_, b) => { names.push(b); return `{{${names.length}}}`; });
  return { text, names };
}

/** A name Meta accepts, never used before: the old one stays blocked for weeks after a delete. */
export function metaName(name, at = Date.now()) {
  const s = String(name).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return `${s || 'message'}_${at.toString(36)}`;
}

const btnList = (btns) => BTNS.filter((b) => (btns || []).includes(b));

/** The shop's template as Meta wants to read it. `handle` is the sample photo, `phone` the shop's number. */
export function templateComponents(t, { handle, phone }) {
  const { text, names } = positional(t.body);
  const out = [];
  if (t.img) out.push({ type: 'HEADER', format: 'IMAGE', example: { header_handle: [handle] } });
  out.push({ type: 'BODY', text, ...(names.length ? { example: { body_text: [names.map((n) => valueOf(n, t.sample, t.lang))] } } : {}) });
  const buttons = btnList(t.btns).map((b) => (b === 'call' ? { type: 'PHONE_NUMBER', text: btnText(b, t.lang), phone_number: phone }
    : b === 'stop' ? { type: 'QUICK_REPLY', text: btnText(b, t.lang) }
      : { type: 'URL', text: btnText(b, t.lang), url: `${SITE}{{1}}`, example: [`${SITE}${b === 'track' ? 'order' : 'o'}/example`] }));
  if (buttons.length) out.push({ type: 'BUTTONS', buttons });
  return out;
}

/** One send of a shop's template. `links` gives the ending of each link button. */
export function templateMessage({ name, lang, body, img, btns, sample }, vals, links) {
  const { names } = positional(body);
  const components = [];
  if (img) components.push({ type: 'header', parameters: [{ type: 'image', image: { link: img } }] });
  if (names.length) components.push({ type: 'body', parameters: names.map((n) => ({ type: 'text', text: valueOf(n, { ...sample, ...vals }, lang) })) });
  btnList(btns).forEach((b, i) => {
    if (b === 'shop' || b === 'track') components.push({ type: 'button', sub_type: 'url', index: String(i), parameters: [{ type: 'text', text: links[b] }] });
    if (b === 'stop') components.push({ type: 'button', sub_type: 'quick_reply', index: String(i), parameters: [{ type: 'payload', payload: STOP_PAYLOAD }] });
  });
  return { type: 'template', template: { name, language: { code: LANG_CODE[lang] || 'en' }, ...(components.length ? { components } : {}) } };
}
/** The blanks still to fill for one person, beyond the template's own sample. */
export const openBlanks = (body, known = []) => blanksIn(body).filter((b) => !known.includes(b));

/** PocketLink's own automatic templates, as Meta wants to read them. */
export function autoComponents(auto, lang) {
  const a = AUTO[auto]; const x = a[lang];
  const buttons = x.btns.map((text, i) => ({ type: 'URL', text, url: `${SITE}{{1}}`, example: [SITE + a.sample[a.vars + i]] }));
  if (a.stop) buttons.push({ type: 'QUICK_REPLY', text: btnText('stop', lang) });
  return [{ type: 'BODY', text: x.body, example: { body_text: [a.sample.slice(0, a.vars)] } }, { type: 'BUTTONS', buttons }];
}
export function autoMessage(auto, lang, metaTemplate, values) {
  const a = AUTO[auto]; const x = a[lang] || a.en;
  const components = [{ type: 'body', parameters: Array.from({ length: a.vars }, (_, i) => ({ type: 'text', text: oneLine(values[i + 1]) || '-' })) }];
  x.btns.forEach((_, i) => components.push({ type: 'button', sub_type: 'url', index: String(i), parameters: [{ type: 'text', text: String(values[a.vars + 1 + i] || '') }] }));
  if (a.stop) components.push({ type: 'button', sub_type: 'quick_reply', index: String(x.btns.length), parameters: [{ type: 'payload', payload: STOP_PAYLOAD }] });
  return { type: 'template', template: { name: metaTemplate, language: { code: LANG_CODE[lang] || 'en' }, components } };
}

/** A message inside an open chat: { t, img, btns:[{l,u}] } -> text, photo with words, or words with one link button. */
export function sessionMessage({ t, img, btns }) {
  const b = (btns || []).find((x) => x?.u);
  if (!b) return img ? { type: 'image', image: { link: img, caption: t } } : { type: 'text', text: { preview_url: true, body: t } };
  return { type: 'interactive', interactive: {
    type: 'cta_url', ...(img ? { header: { type: 'image', image: { link: img } } } : {}),
    body: { text: t }, action: { name: 'cta_url', parameters: { display_text: b.l.slice(0, 20), url: b.u } } } };
}

/** To a phone number, or to Meta's own id for a customer who hides it. */
export const addressed = (msg, { to, user }) => ({ messaging_product: 'whatsapp', recipient_type: 'individual', ...(to ? { to } : { recipient: user }), ...msg });
