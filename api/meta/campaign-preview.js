// POST /api/meta/campaign-preview — PIN-gated (store owner) endpoint for the ads
// flow. Several actions share the same PIN gate + Meta account lookup so we stay
// within Vercel's serverless-function limit (this is intentionally NOT a separate
// route):
//
//   action 'preview' (default) — Stage 2C DRY-RUN campaign builder. Delegates to the
//     shared _campaignBuild builder so the preview is byte-for-byte what Stage 2D
//     launches. HARD INVARIANT: read-only wrt Meta — never creates, never spends.
//     Merchant-approved ad words (`copy`) and a store photo (`imageUrl`) are
//     screened by the builder and echoed back in `resolved` for the launch.
//   action 'ad-copy' — AI-written ad words + an audience suggestion for a product,
//     from the store's real facts only, screened before they are returned.
//   action 'connection' — the Ads screen's state for this store (connected or not):
//     mode, what the merchant may do, businesses / Pages / Instagram / ad accounts,
//     current selections, per-account automation eligibility. Never a token.
//   action 'refresh-eligibility' — same, after re-reading eligibility from Meta.
//   action 'select-page' — choose which connected Facebook Page the store advertises
//     from (the single source of truth for 2C/2D). Validates the chosen pageId
//     against Meta's LIVE granted Pages (/me/accounts) before writing it to
//     config.meta; Instagram follows the selected Page. An arbitrary/ungranted id is
//     rejected server-side. Writes only the local page selection — no Meta writes.
//   action 'select-ad-account' — which granted ad account the store advertises from.
//   action 'select-business' — which business portfolio, validated against
//     /me/businesses.
//   action 'select-instagram' — which Instagram account, which must be the one
//     linked to the selected Page; an empty id means Facebook only.
//   action 'setup-order-tracking' — connect the store's orders to its ad account so
//     an orders campaign can optimise on them: keep the store's pixel if the ad
//     account can use it, use the ad account's pixel (the merchant picks one of
//     several), or create one in the ad account. Saves config.meta.pixelId, which
//     campaigns and server Purchase events use. Never touches campaigns or spend.
import Anthropic from '@anthropic-ai/sdk';
import { planWorks } from '../../shared/plan-stage.mjs';
import { verifyStorePin, getMetaAccount, getStoreConfig, patchStoreConfig, graphGet, normalizeAdAccountId, resolveAdAccount, updateMetaStatus, slugAllowed } from './_meta.js';
import { buildCampaign, productDisplay } from './_campaignBuild.js';
import { recommend } from './_recommend.js';
import { buildConnection, liveBusinesses, matchBusiness, matchInstagram, logAdAction } from './_connection.js';
import { generateAdCopy, copyFacts } from './_adCopy.js';
import { ensureOrderPixel, storefrontPixelIsPocketLinks } from './_orderTracking.js';
import { merchantWritesAllowed } from './_capabilities.js';

const mapPage = (p) => ({
  id: String(p.id),
  name: p.name || 'Facebook Page',
  ig: p.instagram_business_account?.id
    ? { id: String(p.instagram_business_account.id), username: p.instagram_business_account.username || p.instagram_business_account.name || '' }
    : null,
});

const SELECT_ACTIONS = ['select-page', 'select-ad-account', 'select-business', 'select-instagram', 'setup-order-tracking'];

// Any active paid plan may use AI writing (same rule as product auto-fill).
function isPaid(config) {
  const plan = config?.plan;
  if (!plan || plan === 'free') return false;
  const exp = config?.planExpiresAt;
  return exp ? planWorks(config) /* runs, or ended under 7 days ago (grace) */ : true;
}

// action 'select-page' — validate against Meta's live grant, then persist selection.
async function selectPage(res, slug, acct, config, pageIdRaw) {
  const pageId = String(pageIdRaw || '').replace(/[^0-9]/g, '');   // Page IDs are numeric
  if (!pageId) { res.status(400).json({ error: 'missing' }); return; }

  const r = await graphGet('me/accounts', { fields: 'id,name,instagram_business_account{id,username,name}', access_token: acct.access_token });
  if (r.body?.error?.code === 190 || r.body?.error?.type === 'OAuthException') { res.status(200).json({ error: 'reauth' }); return; }
  const list = Array.isArray(r.body?.data) ? r.body.data.filter((p) => p?.id) : [];
  const match = list.find((p) => String(p.id) === pageId);
  if (!match) { res.status(200).json({ error: 'not_granted' }); return; }
  const chosen = mapPage(match);

  if (!config) { res.status(200).json({ error: 'no_store' }); return; }
  const patch = {
    ...config,
    meta: {
      ...(config.meta || {}),
      connected: true,
      pages: list.map(mapPage),          // keep the menu fresh
      pageId: chosen.id,                 // the explicit, validated selection
      pageName: chosen.name,
      igId: chosen.ig?.id || null,
      igUsername: chosen.ig?.username || null,
    },
  };
  await patchStoreConfig(slug, patch);
  await logAdAction({ store_slug: slug, action: 'select', ok: true, actor: 'merchant', target_id: chosen.id, detail: { kind: 'page' } });
  res.status(200).json({ ok: true, pageId: chosen.id, pageName: chosen.name, ig: chosen.ig });
}

// action 'select-ad-account' — persist WHICH ad account this store advertises
// from. Validated twice before it is written: the id must be one of the accounts
// granted at consent (so a caller cannot point a store at someone else's
// account), and it must still be readable from Meta right now.
async function selectAdAccount(res, slug, acct, requestedRaw) {
  const requested = normalizeAdAccountId(requestedRaw);
  if (!requested) { res.status(400).json({ error: 'missing' }); return; }

  const granted = (acct.ad_account_ids || []).map(normalizeAdAccountId).filter(Boolean);
  if (!granted.includes(requested)) { res.status(403).json({ error: 'ad_account_not_connected' }); return; }

  const r = await graphGet(requested, { fields: 'id,name,account_status,currency,timezone_name', access_token: acct.access_token });
  if (r?.body?.error?.code === 190 || r?.body?.error?.type === 'OAuthException') { res.status(200).json({ error: 'reauth' }); return; }
  if (r?.body?.error || !r?.body?.id) {
    res.status(200).json({ error: 'ad_account_unreadable', message: r?.body?.error?.message || 'Meta could not read that ad account.' });
    return;
  }

  const ok = await updateMetaStatus(slug, { selected_ad_account_id: requested });
  if (!ok) { res.status(200).json({ error: 'save_failed' }); return; }
  await logAdAction({ store_slug: slug, action: 'select', ok: true, actor: 'merchant', target_id: requested, detail: { kind: 'ad_account' } });
  res.status(200).json({
    ok: true, adAccountId: requested, name: r.body.name || null,
    accountStatus: r.body.account_status ?? null, currency: r.body.currency || null,
    timezone: r.body.timezone_name || null,
  });
}

// action 'select-business' — only a business the token can still see.
async function selectBusiness(res, slug, acct, config, businessIdRaw) {
  if (!String(businessIdRaw || '').replace(/\D/g, '')) { res.status(400).json({ error: 'missing' }); return; }
  if (!config) { res.status(200).json({ error: 'no_store' }); return; }
  const chosen = matchBusiness(await liveBusinesses(acct.access_token), businessIdRaw);
  if (!chosen) { res.status(200).json({ error: 'not_granted' }); return; }
  await patchStoreConfig(slug, { ...config, meta: { ...(config.meta || {}), businessId: chosen.id, businessName: chosen.name } });
  await updateMetaStatus(slug, { business_id: chosen.id, business_name: chosen.name });
  await logAdAction({ store_slug: slug, action: 'select', ok: true, actor: 'merchant', target_id: chosen.id, detail: { kind: 'business' } });
  res.status(200).json({ ok: true, businessId: chosen.id, businessName: chosen.name });
}

// action 'select-instagram' — the Instagram account linked to the selected Page,
// checked live; an empty id switches the store to Facebook only.
async function selectInstagram(res, slug, acct, config, igIdRaw) {
  if (!config) { res.status(200).json({ error: 'no_store' }); return; }
  let livePages = [];
  if (String(igIdRaw || '').replace(/\D/g, '')) {
    const r = await graphGet('me/accounts', { fields: 'id,name,instagram_business_account{id,username,name}', access_token: acct.access_token });
    if (r.body?.error?.code === 190 || r.body?.error?.type === 'OAuthException') { res.status(200).json({ error: 'reauth' }); return; }
    livePages = Array.isArray(r.body?.data) ? r.body.data : [];
  }
  const m = matchInstagram(livePages, config.meta?.pageId, igIdRaw);
  if (m.error) { res.status(200).json({ error: m.error }); return; }
  const ig = m.clear ? null : m.ig;
  await patchStoreConfig(slug, { ...config, meta: { ...(config.meta || {}), igId: ig?.id || null, igUsername: ig?.username || null } });
  await logAdAction({ store_slug: slug, action: 'select', ok: true, actor: 'merchant', target_id: ig?.id || null, detail: { kind: 'instagram', cleared: !ig } });
  res.status(200).json({ ok: true, instagram: ig });
}

// action 'ad-copy' — AI-written ad words for one product (or the whole store).
async function adCopy(res, config, body) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) { res.status(200).json({ error: 'copy_not_configured' }); return; }
  if (!config) { res.status(200).json({ error: 'no_store' }); return; }
  if (!isPaid(config)) { res.status(200).json({ error: 'paid_plan_required' }); return; }
  const product = body.productId
    ? (Array.isArray(config.products) ? config.products : []).find((p) => String(p.id) === String(body.productId)) || null
    : null;
  if (body.productId && !product) { res.status(200).json({ error: 'no_product' }); return; }
  const facts = copyFacts(config, product, { packLabel: productDisplay(product)?.packLabel || null });
  res.status(200).json(await generateAdCopy({ client: new Anthropic({ apiKey }), facts }));
}

// action 'setup-order-tracking' — see the header. It can create a pixel in the
// merchant's ad account, so it follows the same pilot switch as creating campaigns.
async function setupOrderTracking(res, slug, acct, config, requestedPixelId) {
  if (!merchantWritesAllowed(slug)) { res.status(403).json({ error: 'writes_disabled' }); return; }
  if (!config) { res.status(200).json({ error: 'no_store' }); return; }
  const picked = resolveAdAccount(acct);
  if (picked.error) { res.status(200).json({ error: picked.error }); return; }

  const r = await ensureOrderPixel({ adAccount: picked.adAccount, token: acct.access_token, config, pixelId: requestedPixelId });
  if (!r.ok) { res.status(200).json(r); return; }

  const patch = { ...config, meta: { ...(config.meta || {}), pixelId: r.pixel.id } };
  // The storefront's own pixel field is filled when empty or when it held
  // PocketLink's previous ads pixel. A pixel the owner added themselves stays, and
  // the storefront sends to both.
  if (storefrontPixelIsPocketLinks(config)) patch.metaPixelId = r.pixel.id;
  if (!(await patchStoreConfig(slug, patch))) { res.status(200).json({ error: 'save_failed' }); return; }

  await logAdAction({ store_slug: slug, action: 'select', ok: true, actor: 'merchant', target_id: r.pixel.id, detail: { kind: 'pixel', created: r.created } });
  res.status(200).json({ ok: true, pixel: r.pixel, created: r.created, pixelId: r.pixel.id, metaPixelId: patch.metaPixelId ?? config.metaPixelId ?? null });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') { res.status(405).json({ error: 'method' }); return; }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const slug = String(body.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
    const hashedPin = String(body.hashedPin || '');
    if (!slug || !hashedPin) { res.status(400).json({ error: 'missing' }); return; }
    if (!(await verifyStorePin(slug, hashedPin))) { res.status(403).json({ error: 'pin' }); return; }

    const [acct, config] = await Promise.all([getMetaAccount(slug), getStoreConfig(slug)]);
    const action = String(body.action || 'preview');

    // The Ads screen's state is answered for every store, connected or not.
    if (action === 'connection' || action === 'refresh-eligibility') {
      res.status(200).json(await buildConnection({ slug, acct, config, refresh: action === 'refresh-eligibility' }));
      return;
    }
    // Writing ad words needs no Meta connection.
    if (action === 'ad-copy') { await adCopy(res, config, body); return; }

    if (!acct || acct.status !== 'connected' || !acct.access_token) { res.status(200).json({ error: 'not_connected' }); return; }

    // Staging guard: a preview deployment may only WRITE selections for the store
    // it was designated for. Previewing is read-only and stays unrestricted.
    if (SELECT_ACTIONS.includes(action) && !slugAllowed(slug)) {
      res.status(403).json({ error: 'not_allowed_in_this_environment' });
      return;
    }
    if (action === 'select-page') { await selectPage(res, slug, acct, config, body.pageId); return; }
    if (action === 'select-ad-account') { await selectAdAccount(res, slug, acct, body.adAccountId); return; }
    if (action === 'select-business') { await selectBusiness(res, slug, acct, config, body.businessId); return; }
    if (action === 'select-instagram') { await selectInstagram(res, slug, acct, config, body.igId); return; }
    if (action === 'setup-order-tracking') { await setupOrderTracking(res, slug, acct, config, body.pixelId); return; }

    // ── Stage 2E preview (default): recommendation engine → shared builder ──
    // The seller sends BUSINESS decisions; recommend() turns them into the exact
    // technical config; buildCampaign() renders the dry-run. `resolved` is echoed
    // back so the launch sends the identical config (preview == launch).
    // One resolver for reporting, preview and creation — never ad_account_ids[0].
    const picked = resolveAdAccount(acct);
    if (picked.error) { res.status(200).json({ error: picked.error, adAccounts: picked.available }); return; }
    const adId = picked.adAccount;
    const biz = {
      goal: body.goal, promote: body.promote, productId: body.productId,
      audienceMode: body.audienceMode, budgetMode: body.budgetMode,
      dailyBudget: body.dailyBudget, days: body.days,
      radiusKm: body.radiusKm, ageMin: body.ageMin, ageMax: body.ageMax, gender: body.gender,
    };
    const rec = await recommend({ slug, cfg: config || {}, biz });
    const budgetType = body.budgetType === 'daily' ? 'daily' : 'lifetime';
    const out = await buildCampaign({ slug, adId, token: acct.access_token, cfg: config || {} },
      { ...rec.input, copy: body.copy || null, imageUrl: body.imageUrl || null });
    const c = out.creative || {};
    res.status(200).json({
      ...out,
      recommendation: rec.recommendation,
      // Exactly what the launch must send: the screened words and the accepted
      // photo, not what the browser proposed.
      resolved: {
        ...rec.resolved,
        budgetType,
        copy: c.copySource === 'merchant' ? { headline: c.headline, primaryText: c.primaryText, description: c.description, cta: c.cta } : null,
        imageUrl: body.imageUrl && c.imageUrl === body.imageUrl ? body.imageUrl : null,
      },
    });
  } catch {
    res.status(200).json({ error: 'server' });
  }
}
