/**
 * shared/wa-hook.mjs - what Meta posts to us, turned into the few facts the
 * database keeps. readHook is PURE; takeHook hands the facts to the database.
 * One post can carry many updates, for several shops, in any order.
 */
import { STOP_PAYLOAD, isStop, whyRejected } from './wa-text.mjs';
import { tierLimit } from './wa-graph.mjs';
import { kindOfCategory } from './wa-template.mjs';

const digits = (v) => String(v ?? '').replace(/\D/g, '');
const STATUS = { sent: 1, delivered: 2, read: 3, played: 3, failed: -1 };
const OLD_STATUS = { ERROR: -1, PENDING: 0, SENT: 1, DELIVERED: 2, READ: 3, PLAYED: 3 };
const ON_PHONE = 'This message can only be seen on your phone';

/** Template ids can be longer than a JavaScript number keeps: read them as text. */
export const parseHook = (raw) => JSON.parse(String(raw).replace(/"message_template_id"\s*:\s*(\d+)/g, '"message_template_id":"$1"'));

/** One WhatsApp message -> { kind, body, text, stop }. null = nothing to show. */
export function readMessage(m) {
  const media = (x, word) => ({ kind: m.type, body: { media: { id: String(x?.id || ''), mime: String(x?.mime_type || ''), ...(x?.filename ? { name: String(x.filename).slice(0, 120) } : {}) }, ...(x?.caption ? { t: String(x.caption) } : {}) }, text: x?.caption || word });
  const plain = (t, extra = {}) => ({ kind: 'text', body: { t: String(t), ...extra }, text: String(t) });
  switch (m?.type) {
    case 'text': return { ...plain(m.text?.body ?? ''), stop: isStop(m.text?.body) };
    case 'image': return media(m.image, 'Photo');
    case 'sticker': return media(m.sticker, 'Sticker');
    case 'video': return media(m.video, 'Video');
    case 'audio': case 'voice': return media(m.audio || m.voice, 'Voice message');
    case 'document': return media(m.document, m.document?.filename ? `File: ${m.document.filename}` : 'File');
    case 'button': return { ...plain(m.button?.text ?? ''), stop: m.button?.payload === STOP_PAYLOAD || isStop(m.button?.text) };
    case 'interactive': {
      const r = m.interactive?.button_reply || m.interactive?.list_reply;
      return r ? { ...plain(r.title ?? ''), stop: r.id === STOP_PAYLOAD } : plain(ON_PHONE);
    }
    case 'location': {
      const l = m.location || {};
      const at = [l.name, l.address].filter(Boolean).join(', ');
      return plain(`Location${at ? `: ${at}` : ''}`, Number.isFinite(Number(l.latitude)) ? { u: `https://maps.google.com/?q=${Number(l.latitude)},${Number(l.longitude)}` } : {});
    }
    case 'contacts': { const c = m.contacts?.[0]; return plain(`Contact: ${c?.name?.formatted_name || ''} ${c?.phones?.[0]?.phone || ''}`.trim()); }
    case 'order': return plain(`Order from the catalogue (${m.order?.product_items?.length || 1} items)${m.order?.text ? `: ${m.order.text}` : ''}`);
    case 'media_placeholder': return plain('Photo or file. Open it on your phone');
    case 'reaction': case 'system': case 'revoke': case 'edit': return null;
    default: return plain(ON_PHONE);
  }
}

/** Deleted or edited afterwards -> { id, text? }. */
function readChange(m) {
  if (m?.type === 'revoke') { const id = m.revoke?.original_message_id; return id ? { id } : null; }
  if (m?.type === 'edit') { const id = m.edit?.original_message_id; const r = id && readMessage(m.edit?.message || {}); return r ? { id, text: String(r.body.t ?? '') } : null; }
  return null;
}

/** [{ number?, waba?, do, ... }], in the order Meta sent them. */
export function readHook(payload) {
  const out = [];
  if (payload?.object !== 'whatsapp_business_account') return out;
  for (const entry of payload.entry || []) {
    for (const change of entry?.changes || []) {
      const v = change?.value || {};
      const at = { number: v.metadata?.phone_number_id ? String(v.metadata.phone_number_id) : null, waba: String(v.waba_info?.waba_id || entry.id || '') };
      const push = (what, items) => { if (items.length) out.push({ ...at, do: what, items }); };
      const item = (m, src, who) => { const r = readMessage(m); return r && { key: who.key || null, user: who.user || null, name: who.name || null, id: String(m.id || ''), src, kind: r.kind, body: r.body, text: r.text, at: Number(m.timestamp) || null, ...(r.stop && src === 'them' ? { stop: true } : {}), ...(m.context?.id ? { re: String(m.context.id) } : {}) }; };

      if (change.field === 'messages') {
        const names = new Map((v.contacts || []).flatMap((c) => [c.wa_id, c.user_id].filter(Boolean).map((k) => [String(k), c])));
        const list = v.messages || [];
        push('messages', list.map((m) => { const c = names.get(String(m.from)) || names.get(String(m.from_user_id)) || {}; return item(m, 'them', { key: digits(m.from), user: m.from_user_id || c.user_id, name: c.profile?.name }); }).filter(Boolean));
        push('changes', list.map(readChange).filter(Boolean));
        push('statuses', (v.statuses || []).filter((s) => s?.id && STATUS[s.status] != null).map((s) => { const e = s.errors?.[0]; return { id: String(s.id), status: STATUS[s.status], ...(STATUS[s.status] === -1 ? { code: Number(e?.code) || 0, error: String(e?.error_data?.details || e?.title || e?.message || '') } : {}) }; }));
      } else if (change.field === 'smb_message_echoes') {
        const list = v.message_echoes || [];
        push('messages', list.map((m) => item(m, 'phone', { key: digits(m.to), user: m.to_user_id })).filter(Boolean));
        push('changes', list.map(readChange).filter(Boolean));
      } else if (change.field === 'history') {
        const own = digits(v.metadata?.display_phone_number);
        for (const h of v.history || []) {
          if (h.errors?.length) { out.push({ ...at, do: 'account', x: { history_state: Number(h.errors[0]?.code) === 2593109 ? 'declined' : 'refused' } }); continue; }
          const rows = [];
          for (const t of h.threads || []) {
            const key = digits(t.context?.wa_id || t.id); const user = t.context?.user_id || null;
            for (const m of t.messages || []) {
              const mine = own ? digits(m.from) === own : digits(m.from) !== key;
              const r = item(m, mine ? 'phone' : 'them', { key, user, name: mine ? null : t.context?.username });
              if (r) rows.push({ ...r, stop: false, old: true, status: mine ? OLD_STATUS[m.history_context?.status] ?? 1 : 3 });
            }
          }
          push('messages', rows);
          const p = Number(h.metadata?.progress);
          if (Number.isFinite(p)) out.push({ ...at, do: 'account', x: { history_state: p >= 100 ? 'done' : 'running', history_progress: Math.min(100, Math.max(0, Math.round(p))) } });
        }
      } else if (change.field === 'smb_app_state_sync') {
        push('contacts', (v.state_sync || []).filter((s) => s?.type === 'contact' && s.contact).map((s) => ({ key: digits(s.contact.phone_number) || null, user: s.contact.user_id || null, name: s.contact.full_name || s.contact.first_name || null, ...(s.action === 'remove' ? { gone: true } : {}) })).filter((c) => c.key || c.user));
      } else if (change.field === 'user_preferences') {
        push('choices', (v.user_preferences || []).filter((p) => p?.category === 'marketing_messages' && ['stop', 'resume'].includes(p.value)).map((p) => ({ key: digits(p.wa_id), want: p.value })));
      } else if (change.field === 'account_update') {
        if (['PARTNER_REMOVED', 'ACCOUNT_OFFBOARDED', 'ACCOUNT_DELETED'].includes(v.event)) out.push({ ...at, do: 'gone', reason: String(v.disconnection_info?.reason || v.event) });
        else out.push({ ...at, do: 'look' });
      } else if (['phone_number_quality_update', 'business_capability_update', 'account_review_update', 'account_alerts', 'phone_number_name_update'].includes(change.field)) {
        const limit = tierLimit(v.current_limit);
        out.push({ ...at, do: 'look', ...(limit ? { x: { day_limit: limit } } : {}) });
      } else if (change.field === 'message_template_status_update') {
        const status = templateStatus(v.event);
        if (v.message_template_id && status) out.push({ ...at, do: 'template', id: String(v.message_template_id), status, reason: ['approved', 'waiting'].includes(status) ? null : whyRejected([v.reason, v.other_info?.title, v.rejection_info?.recommendation || v.rejection_info?.reason].filter((x) => x && x !== 'NONE')[0]) });
      } else if (change.field === 'template_category_update' && v.message_template_id && v.new_category) {
        out.push({ ...at, do: 'category', id: String(v.message_template_id), kind: kindOfCategory(v.new_category) });
      }
    }
  }
  return out;
}

export function templateStatus(event) {
  const e = String(event ?? '').toUpperCase();
  if (['APPROVED', 'REINSTATED', 'FLAGGED', 'UNPAUSED'].includes(e)) return 'approved';
  if (['PENDING', 'IN_APPEAL', 'PENDING_REVIEW'].includes(e)) return 'waiting';
  if (e === 'REJECTED') return 'rejected';
  if (e === 'PAUSED') return 'paused';
  if (['DISABLED', 'DELETED', 'PENDING_DELETION', 'ARCHIVED', 'LIMIT_EXCEEDED'].includes(e)) return 'off';
  return null;
}

const RPC = { messages: 'wa_take_messages', statuses: 'wa_take_statuses', changes: 'wa_take_changes', contacts: 'wa_take_contacts', choices: 'wa_take_choices' };
const BATCH = 200;

/** Write one post down. Throws when the database refuses, so it is tried again later. */
export async function takeHook(rpc, payload) {
  const slugs = new Map();
  const slugOf = async (n, w) => { const k = `${n}|${w}`; if (!slugs.has(k)) slugs.set(k, await rpc('wa_slug_of', { p_number: n, p_waba: w })); return slugs.get(k); };
  const seen = { taken: 0, unknown: 0 };
  for (const f of readHook(payload)) {
    if (f.do === 'template') { await rpc('wa_take_template', { p_meta_id: f.id, p_status: f.status, p_reason: f.reason }); seen.taken += 1; continue; }
    if (f.do === 'category') { await rpc('wa_take_category', { p_meta_id: f.id, p_kind: f.kind }); seen.taken += 1; continue; }
    const slug = await slugOf(f.number, f.waba);
    if (!slug) { seen.unknown += 1; continue; }          // not (or no longer) one of our shops
    seen.taken += 1;
    if (f.do === 'gone') await rpc('wa_disconnect', { p_slug: slug, p_reason: f.reason });
    else if (f.do === 'account') await rpc('wa_account_set', { p_slug: slug, p_x: f.x });
    else if (f.do === 'look') await rpc('wa_account_set', { p_slug: slug, p_x: { ...(f.x || {}), look: true } });
    else for (let i = 0; i < f.items.length; i += BATCH) await rpc(RPC[f.do], { p_slug: slug, p_items: f.items.slice(i, i + BATCH) });
  }
  return seen;
}
