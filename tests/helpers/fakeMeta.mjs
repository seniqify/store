// Meta's Graph API as far as a shop's own WhatsApp number uses it: strict about
// the shapes that matter, with a log of every call. No network.
let nextTemplate = 9000000000000001n;
export function fakeMeta({ appId = '111', appSecret = 'shh-secret', waba = '70001', phoneId = '80001', number = '+91 98000 00021', name = 'Mangal Home Textiles' } = {}) {
  const calls = [];
  const m = { calls, waba, phoneId, token: 'EAA-shop-token', templates: [], fail: {}, sent: [], tier: 'TIER_250', funding: null, unknownFields: true, historyRefused: false };
  const answer = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const no = (code, message, status = 400, extra = {}) => answer({ error: { code, message, ...extra } }, status);

  function checkTemplate(b) {
    if (!/^[a-z0-9_]{1,512}$/.test(b.name || 'edit')) return no(100, 'Invalid name');
    const body = b.components.find((c) => c.type === 'BODY');
    const nums = [...body.text.matchAll(/\{\{(\d+)\}\}/g)].map((x) => Number(x[1]));
    if (nums.some((n, i) => n !== i + 1)) return no(100, 'Variables must be in order');
    if (/^\{\{/.test(body.text) || /\}\}$/.test(body.text.trim())) return no(100, 'Leading or trailing parameter', 400, { error_subcode: 2388299 });
    if (nums.length !== (body.example?.body_text?.[0]?.length || 0)) return no(100, 'Missing example');
    const btns = b.components.find((c) => c.type === 'BUTTONS')?.buttons || [];
    if (btns.filter((x) => x.type === 'URL').length > 2 || btns.some((x) => x.text.length > 25)) return no(100, 'Buttons');
    const quick = btns.map((x) => x.type === 'QUICK_REPLY'); if (quick.lastIndexOf(false) > quick.indexOf(true) && quick.includes(true)) return no(100, 'Quick replies must be together');
    if (btns.some((x) => x.type === 'URL' && x.url.includes('{{1}}') && !x.example?.length)) return no(100, 'URL example');
    const head = b.components.find((c) => c.type === 'HEADER'); if (head && !head.example?.header_handle?.[0]) return no(100, 'Header example');
    return null;
  }
  function checkSend(b) {
    if (b.status === 'read') return b.message_id ? null : no(100, 'message_id');
    if (b.messaging_product !== 'whatsapp' || !(b.to || b.recipient)) return no(100, 'Recipient');
    if (b.to && !/^\d{8,15}$/.test(b.to)) return no(100, `Bad number ${b.to}`);
    if (b.type === 'template') {
      const t = m.templates.find((x) => x.name === b.template.name && x.language === b.template.language.code);
      if (!t) return no(132001, 'Template does not exist', 404);
      if (t.status !== 'APPROVED') return no(132015, 'Template is paused');
      const want = (t.components.find((c) => c.type === 'BODY').text.match(/\{\{\d+\}\}/g) || []).length;
      const got = b.template.components?.find((c) => c.type === 'body')?.parameters || [];
      if (want !== got.length) return no(132000, `Number of parameters does not match: ${got.length} for ${want}`);
      if (got.some((p) => !p.text || /[\n\t]| {4}/.test(p.text))) return no(132018, 'Bad parameter');
      const buttons = t.components.find((c) => c.type === 'BUTTONS')?.buttons || [];
      buttons.forEach((x, i) => { if (x.type === 'URL' && !b.template.components.some((c) => c.type === 'button' && c.sub_type === 'url' && c.index === String(i) && c.parameters[0].text)) throw new Error(`button ${i} without a link`); });
      if (t.components.some((c) => c.type === 'HEADER') && !b.template.components.some((c) => c.type === 'header')) return no(132012, 'Header parameter');
    } else if (b.type === 'interactive') {
      const i = b.interactive;
      if (i.type !== 'cta_url' || !i.body?.text || i.body.text.length > 1024 || !i.action.parameters.url || !i.action.parameters.display_text || [...i.action.parameters.display_text].length > 20) return no(100, 'Interactive');
    } else if (b.type === 'text') { if (!b.text?.body) return no(100, 'Text'); }
    return null;
  }

  m.fetch = async (url, init = {}) => {
    const u = new URL(url); const method = init.method || 'GET';
    if (u.hostname !== 'graph.facebook.com') {
      if (u.hostname.endsWith('fbsbx.com')) return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } });
      return new Response(new Uint8Array(1000), { headers: { 'content-type': u.pathname.endsWith('.png') ? 'image/png' : u.pathname.endsWith('.bmp') ? 'image/bmp' : 'image/jpeg' } });
    }
    const path = u.pathname.replace(/^\/v\d+\.\d+\//, '');
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    calls.push({ method, path, query: Object.fromEntries(u.searchParams), body, auth: init.headers?.Authorization || '' });
    const key = `${method} ${path}`;
    const f = m.fail[key]; if (f) { const r = typeof f === 'function' ? f(body) : f; if (r) { if (r === 'drop') throw new TypeError('network'); return no(...r); } }

    if (path === 'oauth/access_token') return u.searchParams.get('code') === 'good-code' && u.searchParams.get('client_secret') === appSecret ? answer({ access_token: m.token }) : no(100, 'This authorization code has expired');
    if (path === 'debug_token') return answer({ data: { app_id: appId, is_valid: true, expires_at: 0, granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: [m.waba] }, { scope: 'whatsapp_business_messaging', target_ids: [m.waba] }] } });
    if (path.startsWith('upload:')) return init.headers.Authorization === `OAuth ${m.token}` && init.headers.file_offset === '0' ? answer({ h: 'handle-1' }) : no(190, 'token');
    if (init.headers?.Authorization !== `Bearer ${m.token}`) return no(190, 'Error validating access token', 401);
    const phone = { id: m.phoneId, display_phone_number: number, verified_name: name, quality_rating: 'GREEN' };
    const odd = /whatsapp_business_manager_messaging_limit/.test(u.searchParams.get('fields') || '');
    if (odd && !m.unknownFields) return no(100, 'Tried accessing nonexisting field');
    if (path === `${m.waba}/phone_numbers`) return answer({ data: [{ ...phone, is_on_biz_app: true }] });
    if (path === m.phoneId) return answer({ ...phone, ...(odd ? { whatsapp_business_manager_messaging_limit: m.tier } : {}) });
    if (path === m.waba) return answer({ id: m.waba, ...(m.funding ? { primary_funding_id: m.funding } : {}) });
    if (key === `POST ${m.waba}/subscribed_apps`) return answer({ success: true });
    if (key === `POST ${m.phoneId}/smb_app_data`) return body.sync_type === 'history' && m.historyRefused ? no(100, 'Sync already requested') : answer({ messaging_product: 'whatsapp', request_id: 'r1' });
    if (key === `POST ${appId}/uploads`) return Number(u.searchParams.get('file_length')) > 0 ? answer({ id: 'upload:abc' }) : no(100, 'length');
    if (path === `${m.waba}/message_templates`) {
      if (method === 'GET') return answer({ data: m.templates.map(({ components, ...t }) => t) });
      if (method === 'DELETE') { m.templates = m.templates.filter((t) => t.id !== u.searchParams.get('hsm_id')); return answer({ success: true }); }
      const bad = checkTemplate(body); if (bad) return bad;
      if (m.templates.some((t) => t.name === body.name && t.language === body.language)) return no(100, 'Content in this language already exists', 400, { error_subcode: 2388024 });
      const t = { id: String(nextTemplate++), name: body.name, language: body.language, category: body.category, status: 'PENDING', components: body.components };
      m.templates.push(t); return answer({ id: t.id, status: t.status, category: t.category });
    }
    const t = m.templates.find((x) => x.id === path);
    if (t && method === 'POST') { const bad = checkTemplate(body); if (bad) return bad; Object.assign(t, { components: body.components, status: 'PENDING', ...(body.category ? { category: body.category } : {}) }); return answer({ success: true }); }
    if (key === `POST ${m.phoneId}/messages`) {
      const bad = checkSend(body); if (bad) return bad;
      if (body.status === 'read') return answer({ success: true });
      m.sent.push(body); return answer({ messaging_product: 'whatsapp', messages: [{ id: `wamid.${m.sent.length}` }] });
    }
    if (path.startsWith('media-')) return answer({ url: `https://lookaside.fbsbx.com/${path}`, mime_type: 'image/jpeg' });
    return no(100, `Unsupported ${key}`, 404);
  };
  m.approveAll = () => { for (const t of m.templates) t.status = 'APPROVED'; };
  return m;
}
