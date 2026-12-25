/**
 * shared/wa-shop.mjs - what a shop does with its own WhatsApp number from
 * Manage. The edge function wa-shop checks the PIN first and then calls
 * shopAction(deps, slug, body); the timer uses refreshShop from here too.
 *
 *   deps.rpc(name, args)       the database; throws when it refuses
 *   deps.graph                 makeGraph() of wa-graph.mjs
 *   deps.env                   { appId, appSecret, tokenKey }
 *   deps.shopConfig(slug)      the shop's settings
 *   deps.payLink(orderId)      { url } | { paid } | { error }: the shop's own Razorpay
 *   deps.media                 { put(path, bytes, mime), link(path) }: private photos
 *   deps.later(promise)        finish this after the answer has gone out
 *
 * Every answer is { ok: true, ... } or { error: 'a sentence for the shop' }.
 */
import { applyOffersToProducts, applyCartOffers } from './offers.mjs';
import { priceOrder, calcCartTotals } from './pricing.mjs';
import { marketingAllowed, shopOffers } from './plan-stage.mjs';
import { AUTO, BTNS, LANGS, checkDraft, confirmMsg, inr, isPaid, orderMsg, orderNo, canPayByLink, payMsg, productMsg, waPhoto, whyMissed, whyRejected, firstWord, oneLine, orderItemsText } from './wa-text.mjs';
import { CATEGORY, addressed, autoComponents, kindOfCategory, metaName, sessionMessage, templateComponents, templateMessage } from './wa-template.mjs';
import { isSlowDown, isTokenDead, openToken, sealToken, tierLimit } from './wa-graph.mjs';
import { templateStatus } from './wa-hook.mjs';
import { autoSend } from './wa-auto.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID = /^[0-9]{5,30}$/;
const err = (error, more = {}) => ({ error, ...more });

const SAY = {
  not_connected: 'Your number is not connected any more. Connect it again.',
  no_chat: 'This chat was not found. Refresh the page.',
  closed: '24 hours have passed since this customer wrote. Send an approved template instead.',
  day_limit: 'You have started as many new chats as Meta allows in 24 hours. Try again tomorrow.',
  stopped: 'This customer stopped offers, so an offer cannot be sent. An order update still can.',
  number_taken: 'This number is already connected to another shop on PocketLink.',
  card: 'Add your card with Meta first. Then send the campaign.',
  template: 'Meta has not approved this template, or it was changed. Choose another one.',
  past: 'This time has passed. Choose a later time.',
  far: 'Choose a day within the next 90 days.',
  hours: 'Offers go out only between 9 am and 9 pm. Choose a time in between.',
  double: 'This campaign was just made. Look in the list below.',
  nobody: 'Nobody in this group can get it right now.',
  no_phone: 'WhatsApp hides this customer’s number, so an order cannot be made here. Ask for the number first.',
};
const say = (reason) => SAY[reason] || 'It did not work. Please try again.';
/** Meta's refusal in the shop's words; a dead connection is written down. */
async function metaSays(deps, slug, e) {
  if (isTokenDead(e)) await deps.rpc('wa_account_set', { p_slug: slug, p_x: { status_reason: 'token' } }).catch(() => {});
  console.error('meta refused', slug, e?.code, e?.subcode, e?.message);
  if (isTokenDead(e)) return 'The connection with Meta ended. Connect your number again from Overview.';
  if (isSlowDown(e)) return 'Meta asks to slow down. Try again in a minute.';
  return e?.message && e.status !== 0 ? `Meta said: ${e.detail || e.message}` : 'Meta did not answer. Please try again.';
}

async function account(deps, slug) {
  const a = await deps.rpc('wa_account_of', { p_slug: slug });
  if (!a) return null;
  return { ...a, token: await openToken(a.token, deps.env.tokenKey, slug) };
}

/** Write it down, send it, write down the answer. */
async function deliver(deps, slug, { chat, src, kind, body, text, message }) {
  const o = await deps.rpc('wa_send_open', { p_slug: slug, p_chat: chat, p_src: src, p_kind: kind, p_body: body, p_text: text });
  if (!o?.ok) return err(say(o?.reason), { reason: o?.reason });
  try {
    const token = await openToken(o.token, deps.env.tokenKey, slug);
    const r = await deps.graph.post(`${o.phone_number_id}/messages`, { token, body: addressed(message, o) });
    await deps.rpc('wa_send_close', { p_slug: slug, p_id: o.id, p_wamid: String(r?.messages?.[0]?.id || '') });
    return { ok: true, id: o.id };
  } catch (e) {
    await deps.rpc('wa_send_close', { p_slug: slug, p_id: o.id, p_wamid: null, p_code: Number(e?.code) || 0, p_error: String(e?.message || '').slice(0, 300) }).catch(() => {});
    const said = await metaSays(deps, slug, e);
    return err(Number(e?.code) && ![100, 190].includes(Number(e.code)) && !isSlowDown(e) ? `${whyMissed(e.code)}.` : said, { id: o.id });
  }
}
const inChat = (deps, slug, chat, m) => deliver(deps, slug, { chat, src: 'shop', kind: m.btns?.length ? 'card' : 'text', body: m, text: String(m.t).replace(/[*~]/g, '').replace(/\s+/g, ' '), message: sessionMessage(m) });

/** One customer with their orders, as the chat has them. */
const chatOf = (deps, slug, chat) => deps.rpc('wa_chat_facts', { p_slug: slug, p_chat: chat });

// ── connect ───────────────────────────────────────────────────────────────────

const PHONE_FIELDS = 'id,display_phone_number,verified_name,quality_rating,whatsapp_business_manager_messaging_limit,is_on_biz_app,platform_type';
const PHONE_FIELDS_SURE = 'id,display_phone_number,verified_name,quality_rating';
/** Meta refuses the whole question when it does not know one field: ask again for the sure ones. */
async function withFields(ask) {
  try { return await ask(PHONE_FIELDS); } catch (e) { if (Number(e?.code) !== 100) throw e; return ask(PHONE_FIELDS_SURE); }
}

async function connect(deps, slug, b) {
  const { graph, env, rpc } = deps;
  const code = String(b.code || '');
  if (!code) return err('Meta did not send the code. Please start again.');
  let token; let expires = null; let wabas;
  try {
    const t = await graph.get('oauth/access_token', { query: { client_id: env.appId, client_secret: env.appSecret, code } });
    token = String(t?.access_token || '');
    if (!token) return err('Meta did not give access. Please start again.');
    // What this access really covers. Nothing the browser says is believed without it.
    const d = (await graph.get('debug_token', { token: `${env.appId}|${env.appSecret}`, query: { input_token: token } }))?.data || {};
    if (d.is_valid === false || (d.app_id && String(d.app_id) !== String(env.appId))) return err('Meta did not give access. Please start again.');
    if (Number(d.expires_at) > 0) expires = new Date(Number(d.expires_at) * 1000).toISOString();
    wabas = [...new Set((d.granular_scopes || []).filter((s) => /^whatsapp_business_(management|messaging)$/.test(s.scope)).flatMap((s) => s.target_ids || []).map(String))];
  } catch (e) {
    console.error('connect: no access', slug, e?.code, e?.message);
    return err('Meta did not give access. The window stays valid for 5 minutes only, so please start again.');
  }
  const asked = (Array.isArray(b.waba_ids) ? b.waba_ids : []).map(String).filter((x) => ID.test(x));
  const order = [...asked.filter((x) => !wabas.length || wabas.includes(x)), ...wabas.filter((x) => !asked.includes(x))];
  const want = String(b.phone_number_id || '');
  let found = null;
  try {
    for (const waba of order) {
      const list = (await withFields((fields) => graph.get(`${waba}/phone_numbers`, { token, query: { fields, limit: 100 } })))?.data || [];
      const p = list.find((x) => String(x.id) === want) || (!want && (list.find((x) => x.is_on_biz_app) || (list.length === 1 ? list[0] : null)));
      if (p) { found = { waba, p }; break; }
    }
    if (!found) return err('We could not find your number in what Meta shared. Please start again and choose the same number as on your phone.');
    await graph.post(`${found.waba}/subscribed_apps`, { token });
  } catch (e) { return err(await metaSays(deps, slug, e)); }

  const saved = await rpc('wa_connect', { p_slug: slug, p_a: {
    waba_id: found.waba, phone_number_id: String(found.p.id), business_id: ID.test(String(b.business_id || '')) ? String(b.business_id) : null,
    display_phone: found.p.display_phone_number || null, verified_name: found.p.verified_name || null,
    token: await sealToken(token, env.tokenKey, slug), token_expires_at: expires } });
  if (!saved?.ok) return err(say(saved?.reason));

  // Contacts first, then the old chats: Meta takes each request once, within 24 hours.
  await bringOver(deps, slug);
  deps.later(refreshShop(deps, slug).catch((e) => console.error('connect: first look failed', slug, e?.message)));
  return { ok: true, phone: found.p.display_phone_number || '', name: found.p.verified_name || '' };
}

async function bringOver(deps, slug) {
  const a = await account(deps, slug);
  if (!a) return;
  for (const [type, key] of [['smb_app_state_sync', 'contacts_state'], ['history', 'history_state']]) {
    if (!['none', 'refused'].includes(a[key])) continue;
    try {
      await deps.graph.post(`${a.phone_number_id}/smb_app_data`, { token: a.token, body: { messaging_product: 'whatsapp', sync_type: type } });
      await deps.rpc('wa_account_set', { p_slug: slug, p_x: { [key]: 'asked' } });
    } catch (e) {
      console.error('bring over refused', slug, type, e?.code, e?.message);
      await deps.rpc('wa_account_set', { p_slug: slug, p_x: { [key]: 'refused' } });
    }
  }
}

/** The number's health, the card, and every template's answer from Meta. Makes the automatic ones that are missing. */
export async function refreshShop(deps, slug) {
  const { rpc, graph } = deps;
  const a = await account(deps, slug);
  if (!a) return { ok: false };
  try {
    const p = await withFields((fields) => graph.get(a.phone_number_id, { token: a.token, query: { fields } }));
    let card = null;
    try { if ((await graph.get(a.waba_id, { token: a.token, query: { fields: 'primary_funding_id' } }))?.primary_funding_id) card = 'added'; } catch { /* Meta does not tell this app */ }
    await rpc('wa_account_set', { p_slug: slug, p_x: { checked: true, display_phone: p.display_phone_number, verified_name: p.verified_name, quality: p.quality_rating,
      ...(tierLimit(p.whatsapp_business_manager_messaging_limit) ? { day_limit: tierLimit(p.whatsapp_business_manager_messaging_limit) } : {}), ...(card ? { card } : {}) } });

    const list = [];
    let after = null;
    for (let page = 0; page < 5; page += 1) {
      const r = await graph.get(`${a.waba_id}/message_templates`, { token: a.token, query: { fields: 'id,name,language,status,category,rejected_reason', limit: 200, after } });
      list.push(...(r?.data || []));
      after = r?.paging?.next ? r.paging.cursors?.after : null;
      if (!after) break;
    }
    const byId = new Map(list.map((t) => [String(t.id), t]));
    const ours = (await rpc('wa_templates_open', { p_slug: slug })) || [];
    for (const t of ours) {
      const m = byId.get(String(t.meta_id));
      const status = m ? templateStatus(m.status) : after ? null : 'off';
      if (!status) continue;
      const kind = m?.category ? kindOfCategory(m.category) : null;
      if (status !== t.status || (kind && kind !== t.kind)) await rpc('wa_take_template', { p_meta_id: String(t.meta_id), p_status: status, p_reason: ['approved', 'waiting'].includes(status) ? null : whyRejected(m?.rejected_reason || status), p_kind: kind });
    }
    await autoTemplates(deps, slug, a, ours, list);
    return { ok: true };
  } catch (e) {
    // Looked at, whatever came out: the next look is in 6 hours, not in 10 minutes.
    await rpc('wa_account_set', { p_slug: slug, p_x: { checked: true } }).catch(() => {});
    return err(await metaSays(deps, slug, e));
  }
}

const AUTO_VERSION = 'v1';
/** PocketLink's automatic messages, asked for once per WhatsApp account. */
async function autoTemplates(deps, slug, a, ours, atMeta) {
  const have = new Set(ours.filter((t) => t.auto).map((t) => `${t.auto}:${t.lang}`));
  for (const [auto, x] of Object.entries(AUTO)) {
    for (const lang of ['en', 'mr']) {
      if (!x[lang] || have.has(`${auto}:${lang}`)) continue;
      const name = `pocketlink_${auto}_${AUTO_VERSION}`;
      let t = atMeta.find((m) => m.name === name && m.language === lang);
      if (!t) {
        try { t = await deps.graph.post(`${a.waba_id}/message_templates`, { token: a.token, body: { name, language: lang, category: CATEGORY[x.kind], components: autoComponents(auto, lang) } }); }
        catch (e) { console.error('automatic template refused', slug, auto, lang, e?.code, e?.message); if (isTokenDead(e) || isSlowDown(e)) throw e; continue; }
      }
      await deps.rpc('wa_template_put', { p_slug: slug, p_t: { auto, lang, name: x.name, kind: x.kind, meta_name: name, meta_id: String(t.id), body: x[lang].body, btns: [], status: templateStatus(t.status) || 'waiting' } });
    }
  }
}

// ── chats ─────────────────────────────────────────────────────────────────────

async function sendText(deps, slug, b) {
  const t = String(b.text ?? '').trim();
  if (!t) return err('Write a message first.');
  if (t.length > 4096) return err('This message is too long. Send it in two parts.');
  return inChat(deps, slug, b.chat, { t });
}

/** The shop's products with today's sale prices. */
const productsToday = (config, now = new Date()) => applyOffersToProducts((config.products || []).filter((p) => p && p.id != null), shopOffers(config, now.getTime()), now, 330);

/** Turned off by the shop, which can take money online (src/utils/codChoice.js). */
const codOff = (config) => config.payments?.codOff === true && Boolean(config.payments?.razorpay);

async function sendProduct(deps, slug, b) {
  const config = await deps.shopConfig(slug);
  const p = productsToday(config).find((x) => String(x.id) === String(b.product_id));
  if (!p) return err('This product is not in your shop any more.');
  return inChat(deps, slug, b.chat, productMsg(p, slug, { cod: !codOff(config) }));
}

async function sendPay(deps, slug, b, { order: given, shop } = {}) {
  const c = await chatOf(deps, slug, b.chat);
  if (!c) return err(say('no_chat'));
  const order = given || (c.orders || []).find((o) => o.id === b.order_id);
  if (!order) return err('This order was not found. Refresh the page.');
  if (isPaid(order)) return err('This order is already paid.');
  if (!canPayByLink(order)) return err('A payment link can be sent only until the parcel leaves the shop.');
  if (!c.open) return err(say('closed'), { reason: 'closed' });
  const link = await deps.payLink(order.id);
  if (link?.paid) return err('This order is already paid.');
  if (!link?.url) return err(link?.error || 'The payment link could not be made. Please try again.');
  return inChat(deps, slug, b.chat, payMsg({ name: order.customer_name || c.name, shop: shop || c.shop, order, url: link.url }));
}

const COURIERS = { delhivery: 'Delhivery', shadowfax: 'Shadowfax', indiapost: 'India Post Speed Post' };
async function sendOrder(deps, slug, b) {
  const c = await chatOf(deps, slug, b.chat);
  const order = (c?.orders || []).find((o) => o.id === b.order_id);
  if (!order) return err('This order was not found. Refresh the page.');
  return inChat(deps, slug, b.chat, orderMsg({ name: order.customer_name || c.name, shop: c.shop, order, courier: COURIERS[String(order.courier || '').toLowerCase()] || '' }));
}

async function sendTemplate(deps, slug, b) {
  const [t, c] = await Promise.all([UUID.test(b.template_id) ? deps.rpc('wa_template_of', { p_slug: slug, p_id: b.template_id }) : null, chatOf(deps, slug, b.chat)]);
  if (!t || t.auto || t.status !== 'approved') return err(say('template'));
  if (!c) return err(say('no_chat'));
  const last = (c.orders || [])[0];
  const vals = { ...clean(b.vals), 'Customer name': firstWord(c.name) };
  if (!vals['Order number'] && last) vals['Order number'] = orderNo(last);
  const tpl = { name: t.name, kind: t.kind, body: t.body, img: t.img, btns: t.btns, lang: t.lang, sample: t.sample };
  return deliver(deps, slug, { chat: b.chat, src: 'tpl', kind: 'template', body: { ...tpl, v: vals }, text: t.name,
    message: templateMessage({ ...tpl, name: t.meta_name }, vals, { shop: slug, track: last?.confirm_token ? `order/${last.confirm_token}` : slug }) });
}
const clean = (vals) => Object.fromEntries(Object.entries(vals && typeof vals === 'object' ? vals : {}).slice(0, 20).map(([k, v]) => [String(k).slice(0, 40), oneLine(v).slice(0, 120)]));

async function showMedia(deps, slug, b) {
  const m = UUID.test(b.message_id) ? await deps.rpc('wa_message_of', { p_slug: slug, p_id: b.message_id }) : null;
  const media = m?.body?.media;
  if (!media) return err('Not found.');
  if (media.path) return { ok: true, url: await deps.media.link(media.path) };
  try {
    const a = await account(deps, slug);
    if (!a) return err(say('not_connected'));
    const { bytes, mime } = await deps.graph.media(media.id, a.token);
    const path = `${slug}/${m.id}`;
    await deps.media.put(path, bytes, mime);
    await deps.rpc('wa_media_saved', { p_slug: slug, p_id: m.id, p_path: path });
    return { ok: true, url: await deps.media.link(path) };
  } catch (e) {
    console.error('photo not opened', slug, e?.code, e?.message);
    return err('This file is only on your phone now.');
  }
}

/** The blue ticks on the customer's phone. Never an error for the shop. */
async function seen(deps, slug, b) {
  try {
    const id = UUID.test(b.chat) ? await deps.rpc('wa_last_incoming', { p_slug: slug, p_chat: b.chat }) : null;
    const a = id && await account(deps, slug);
    if (a) await deps.graph.post(`${a.phone_number_id}/messages`, { token: a.token, body: { messaging_product: 'whatsapp', status: 'read', message_id: id } });
  } catch { /* an old message, or the phone was faster */ }
  return { ok: true };
}

// ── an order made in the chat ─────────────────────────────────────────────────

/** Price the lines exactly as the shop page would today. PURE. */
export function priceChatOrder(config, lines, { cod = true } = {}, now = new Date()) {
  const products = productsToday(config, now);
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const r = priceOrder({ ...config, products, coupons: [] }, { lines, paymentMethod: cod ? 'cod' : '' }, now);
  if (!r.ok) return r;
  for (const [i, l] of r.lines.entries()) {
    const p = byId.get(l.productId);
    const opt = p.variants?.options?.length ? p.variants.options.find((o) => o.name === (lines[i].variant ?? p.variants.options[0].name)) : null;
    const left = [opt?.stock, p.stock].map((n) => (n == null || n === '' ? NaN : Number(n))).find(Number.isFinite);
    if (opt?.inStock === false || (left !== undefined && left < l.qty)) return { ok: false, reason: 'stock', productId: l.productId, name: l.name, left: Math.max(0, left || 0) };
  }
  const cart = r.lines.map((l) => ({ id: [l.productId, ...(l.variantSelections || []).map((p) => p.name)].join('::'), ...l, category: byId.get(l.productId)?.category, unit: byId.get(l.productId)?.unit }));
  const applied = applyCartOffers(cart, shopOffers(config, now.getTime()), products, now, 330);
  const t = calcCartTotals(applied.lines, config.cart || {}, cod ? 'cod' : '');
  return { ok: true, totals: t, items: applied.lines.map((i) => ({ productId: String(i.id).split('::')[0], name: i.name, price: i.price, qty: i.qty, variant: i.variant || null, size: null, unit: i.unit || null, ...(i.free ? { free: true, offer: i.offerName || null } : {}), ...(i.gift ? { gift: true } : {}) })) };
}

async function newOrder(deps, slug, b) {
  if (!UUID.test(b.id)) return err('Please try again.');
  const address = String(b.address ?? '').replace(/[ \t]+/g, ' ').trim();
  if (address.length < 6) return err('Write the full address first.');
  const pay = b.pay === true;
  const [config, c] = await Promise.all([deps.shopConfig(slug), chatOf(deps, slug, b.chat)]);
  if (!c) return err(say('no_chat'));
  if (!c.open) return err(say('closed'), { reason: 'closed' });
  if (!pay && codOff(config)) return err('Cash on delivery is off in your shop. Send a payment link instead.');
  const p = priceChatOrder(config, (Array.isArray(b.lines) ? b.lines : []).map((l) => ({ productId: String(l?.productId ?? ''), variant: l?.variant ?? null, extras: Array.isArray(l?.extras) ? l.extras : [], qty: Number(l?.qty) })), { cod: !pay });
  if (!p.ok) {
    if (p.reason === 'stock') return err(p.left ? `Only ${p.left} of ${p.name} left.` : `${p.name} is sold out.`);
    return err(p.reason === 'no_items' ? 'Choose at least one product.' : 'A product or its price changed. Close this and open it again.');
  }
  if (!(p.totals.total > 0)) return err('This order has no amount.');
  const pin = (address.match(/(?:^|\D)([1-9]\d{5})(?!\d)/) || [])[1] || null;
  const r = await deps.rpc('wa_order_add', { p_slug: slug, p_chat: b.chat, p_o: { id: b.id, customer_name: c.name, destination: address, pincode: pin, notes: 'Made in WhatsApp chat', items: p.items,
    item_count: p.items.reduce((n, i) => n + i.qty, 0), subtotal: p.totals.subtotal, tax: p.totals.tax, shipping: p.totals.shipping, packaging: p.totals.packaging, cod_fee: p.totals.codFee, total: p.totals.total } });
  if (!r?.ok) return err(say(r?.reason));
  const order = r.order;
  if (r.again) return { ok: true, order_id: order.id, no: orderNo(order) };
  await deps.rpc('wa_note', { p_slug: slug, p_chat: b.chat, p_body: { k: 'order', no: orderNo(order), id: order.id, amt: order.total }, p_text: `Order ${orderNo(order)} saved` });

  let sent;
  if (pay) sent = await sendPay(deps, slug, { chat: b.chat }, { order, shop: c.shop });
  else {
    const ref = `order_msg:chat-${order.id}`;
    const own = await deps.rpc('wa_auto_cover', { p_slug: slug, p_ref: ref });
    const auto = own && await autoSend(deps, { ref, auto: 'confirm', receiver: `91${order.customer_phone}`, values: { 1: firstWord(c.name) || 'there', 2: c.shop, 3: orderItemsText(order), 4: inr(order.total), 5: `confirm/${order.confirm_token}`, 6: `order/${order.confirm_token}` } });
    sent = auto?.sent ? { ok: true } : await inChat(deps, slug, b.chat, confirmMsg({ name: c.name, shop: c.shop, order }));
  }
  return { ok: true, order_id: order.id, no: orderNo(order), ...(sent?.error ? { warn: `Order ${orderNo(order)} is saved, but the message did not go. ${sent.error}` } : {}) };
}

// ── templates and campaigns ───────────────────────────────────────────────────

const DAY = 86400000;
async function saveTemplate(deps, slug, b) {
  const d = { name: oneLine(b.name).slice(0, 60), body: String(b.body ?? '').replace(/\r/g, '').trim(), kind: b.kind === 'update' ? 'update' : 'marketing', lang: LANGS[b.lang] ? b.lang : 'en',
    btns: BTNS.filter((x) => (Array.isArray(b.btns) ? b.btns : []).includes(x)), img: waPhoto(b.img), product_id: b.img && b.product_id != null ? String(b.product_id) : null, sample: clean(b.sample) };
  const stop = checkDraft(d).find(([k]) => k === 'stop');
  if (stop) return err(stop[1]);
  if (b.img && !d.img) return err('Meta takes only JPG and PNG photos. Choose another photo.');
  const a = await account(deps, slug);
  if (!a) return err(say('not_connected'));
  const old = UUID.test(b.id) ? await deps.rpc('wa_template_of', { p_slug: slug, p_id: b.id }) : null;
  if (b.id && (!old || old.auto)) return err('This template was not found. Refresh the page.');
  // The same text again gives the same answer; a new language or kind needs a new template at Meta.
  const fresh = !old || old.lang !== d.lang || (old.status === 'approved' && old.kind !== d.kind) || old.status === 'off';
  if (old && !fresh && old.status === 'waiting') return err('Meta is still reading this one. Wait for the answer, usually a few minutes.');
  if (old && !fresh && old.status === 'approved') {
    const edits = (old.edits || []).map((x) => Date.parse(x));
    if (edits.some((x) => x > Date.now() - DAY)) return err('An approved template can be changed once a day. Try again tomorrow.');
    if (edits.length >= 10) return err('An approved template can be changed 10 times in 30 days. Make a new one instead.');
  }
  try {
    const handle = d.img ? await deps.graph.sampleHandle(d.img, { appId: deps.env.appId, token: a.token }) : null;
    const components = templateComponents(d, { handle, phone: String(a.display_phone || '').replace(/[^\d+]/g, '') });
    let meta;
    if (fresh) {
      const name = metaName(d.name);
      const r = await deps.graph.post(`${a.waba_id}/message_templates`, { token: a.token, body: { name, language: d.lang, category: CATEGORY[d.kind], components } });
      meta = { meta_id: String(r.id), meta_name: name, ...(r.category ? { kind: kindOfCategory(r.category) } : {}) };
    } else {
      await deps.graph.post(String(old.meta_id), { token: a.token, body: { ...(old.status === 'approved' ? {} : { category: CATEGORY[d.kind] }), components } });
      meta = {};
    }
    const id = await deps.rpc('wa_template_put', { p_slug: slug, p_t: { ...d, ...meta, ...(old ? { id: old.id } : {}) } });
    if (old && fresh && old.status !== 'off') deps.later(deps.graph.del(`${a.waba_id}/message_templates`, { token: a.token, query: { hsm_id: old.meta_id, name: old.meta_name } }).catch(() => {}));
    return { ok: true, id };
  } catch (e) {
    if (e?.name === 'GraphError' && !e.status) return err(e.message);         // the photo, in our own words
    return err(await metaSays(deps, slug, e));
  }
}

async function deleteTemplate(deps, slug, b) {
  const t = UUID.test(b.id) ? await deps.rpc('wa_template_of', { p_slug: slug, p_id: b.id }) : null;
  if (!t || t.auto) return err('This template was not found. Refresh the page.');
  if (!await deps.rpc('wa_template_drop', { p_slug: slug, p_id: t.id })) return err('A campaign still uses this template. Stop the campaign first.');
  const a = await account(deps, slug);
  if (a) deps.later(deps.graph.del(`${a.waba_id}/message_templates`, { token: a.token, query: { hsm_id: t.meta_id, name: t.meta_name } }).catch((e) => console.error('template not deleted at Meta', slug, e?.message)));
  return { ok: true };
}

const GROUP = /^(all|repeat|quiet|big|cart|cat:.{1,80}|opened:[0-9a-f-]{36})$/;
async function makeCampaign(deps, slug, b) {
  if (!GROUP.test(String(b.group || '')) || !UUID.test(b.template_id)) return err('Choose who gets it and which message.');
  const config = await deps.shopConfig(slug);
  if (!marketingAllowed(config)) return err('Your plan has ended. Renew it to send campaigns.');
  let start = null;
  if (b.start) { start = new Date(b.start); if (Number.isNaN(start.getTime())) return err('Choose the day and time.'); start = start.toISOString(); }
  const r = await deps.rpc('wa_campaign_make', { p_slug: slug, p_name: String(b.name || ''), p_group: b.group, p_group_name: String(b.group_name || 'Customers'), p_template: b.template_id, p_vals: clean(b.vals), p_start: start });
  if (!r?.ok) return err(say(r?.reason), { reason: r?.reason });
  if (!start) deps.later(deps.startSending(slug).catch((e) => console.error('campaign start', slug, e?.message)));   // the timer takes over within a minute
  return { ok: true, id: r.id, people: r.people };
}

/** "I added my card": Meta is asked; if it does not say, the shop's word counts until a payment fails. */
async function cardAdded(deps, slug) {
  await deps.rpc('wa_account_set', { p_slug: slug, p_x: { card: 'added' } });
  return { ok: true };
}

const ACTIONS = { connect, text: sendText, product: sendProduct, pay: sendPay, order: sendOrder, template: sendTemplate, media: showMedia, seen,
  new_order: newOrder, save_template: saveTemplate, delete_template: deleteTemplate, campaign: makeCampaign, card: cardAdded,
  refresh: (deps, slug) => refreshShop(deps, slug), bring: async (deps, slug) => { await bringOver(deps, slug); return { ok: true }; } };
const NEEDS_CHAT = new Set(['text', 'product', 'pay', 'order', 'template', 'new_order']);

export async function shopAction(deps, slug, body) {
  const f = Object.hasOwn(ACTIONS, String(body?.action)) ? ACTIONS[body.action] : null;
  if (!f) return err('Unknown request.');
  if (NEEDS_CHAT.has(body.action) && !UUID.test(String(body.chat))) return err(say('no_chat'));
  return f(deps, slug, body);
}
