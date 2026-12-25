/**
 * shared/wa-run.mjs - what happens by itself, once a minute when there is work:
 * messages from Meta that were not worked through, campaigns, and a look at
 * numbers and templates. The database hands out the work; nothing is sent twice.
 */
import { takeHook } from './wa-hook.mjs';
import { addressed, templateMessage } from './wa-template.mjs';
import { firstWord } from './wa-text.mjs';
import { isSlowDown, isTokenDead, openToken } from './wa-graph.mjs';
import { refreshShop } from './wa-shop.mjs';

const AT_ONCE = 10;

/**
 * Send what is due, until the time is up or nothing is left.
 * Meta moved offers to its own address (marketing_messages) and closes this one
 * for them on 13 October 2027: `post` below is the only line to change then.
 */
export async function sendCampaigns(deps, { slug = null, until = Date.now() + 40000, now = null } = {}) {
  const { rpc, graph, env } = deps;
  const senders = new Map();
  const result = { sent: 0, failed: 0, waiting: false };
  const senderOf = async (m) => {
    if (!senders.has(m.campaign)) {
      senders.set(m.campaign, (async () => { const s = await rpc('wa_campaign_sender', { p_id: m.campaign }); return s && { ...s, token: await openToken(s.token, env.tokenKey, m.slug) }; })());
    }
    return senders.get(m.campaign);
  };
  while (Date.now() < until) {
    const batch = await rpc('wa_campaign_take', { p_limit: 40, p_slug: slug, ...(now ? { p_now: now } : {}) });
    if (!batch?.length) break;
    let slow = false;
    const one = async (m) => {
      const close = (id, code, error) => rpc('wa_send_close', { p_slug: m.slug, p_id: m.id, p_wamid: id, p_code: code, p_error: error });
      const back = () => rpc('wa_campaign_again', { p_slug: m.slug, p_message: m.id });
      if (slow) return back();
      let s;
      try { s = await senderOf(m); } catch (e) { console.error('campaign: no sender', m.slug, e?.message); }
      if (!s) { slow = true; return back(); }
      const link = `o/${m.token}`;
      const msg = templateMessage({ ...s.tpl, name: s.template }, { ...s.vals, 'Customer name': firstWord(m.name) }, { shop: link, track: link });
      const post = () => graph.post(`${s.phone_number_id}/messages`, { token: s.token, body: addressed(msg, { to: m.to }) });
      try {
        const r = await post();
        await close(String(r?.messages?.[0]?.id || ''), null, null);
        result.sent += 1;
      } catch (e) {
        if (isSlowDown(e)) { slow = true; return back(); }
        if (isTokenDead(e)) { slow = true; await rpc('wa_account_set', { p_slug: m.slug, p_x: { status_reason: 'token' } }); return back(); }
        // No answer at all: it may have gone, so it is not sent again.
        await close(null, Number(e?.code) || 0, String(e?.message || 'failed'));
        result.failed += 1;
        if (Number(e?.code) === 131042) slow = true;              // no money: the rest waits
      }
      return null;
    };
    for (let i = 0; i < batch.length; i += AT_ONCE) await Promise.all(batch.slice(i, i + AT_ONCE).map(one));
    if (slow) { result.waiting = true; break; }
  }
  return result;
}

export async function takeInbox(deps, { until = Date.now() + 20000 } = {}) {
  let n = 0;
  while (Date.now() < until) {
    const jobs = await deps.rpc('wa_inbox_next', { p_limit: 20 });
    if (!jobs?.length) break;
    for (const j of jobs) { await workHook(deps, j.id, j.body); n += 1; }
  }
  return n;
}
export async function workHook(deps, id, body) {
  try { await takeHook(deps.rpc, body); await deps.rpc('wa_inbox_done', { p_id: id }); return true; }
  catch (e) { console.error('webhook not worked through', id, e?.message); await deps.rpc('wa_inbox_done', { p_id: id, p_error: String(e?.message || 'failed') }).catch(() => {}); return false; }
}

export async function runOnce(deps, { ms = 45000 } = {}) {
  const end = Date.now() + ms;
  const inbox = await takeInbox(deps, { until: Date.now() + ms / 3 });
  const campaigns = await sendCampaigns(deps, { until: end - 5000 });
  let looked = 0;
  const waiting = [...new Set(((await deps.rpc('wa_templates_open', {})) || []).map((t) => t.slug))];
  const stale = (await deps.rpc('wa_accounts_stale', {})) || [];
  for (const slug of [...new Set([...stale, ...waiting])]) {
    if (Date.now() > end - 5000) break;
    // Templates in the queue are looked at every 10 minutes, whatever Meta forgot to tell.
    if (!stale.includes(slug) && new Date().getUTCMinutes() % 10) continue;
    try { await refreshShop(deps, slug); looked += 1; } catch (e) { console.error('look failed', slug, e?.message); }
  }
  return { inbox, ...campaigns, looked };
}
