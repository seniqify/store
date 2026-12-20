import { serve }        from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// advance-remind — advance payment, part 2 (20 December 2026).
//
// Every 15 minutes (advance-part2-schedule.sql): one WhatsApp reminder per order
// whose advance is still unpaid 30 minutes after it was asked, with a button to
// the buyer's order page, where it is paid through the shop's own Razorpay.
//
// Called only by pg_cron with the shared secret from public.automation_secrets
// (name 'advance-remind'), sent as x-sweep-secret — the same arrangement as
// cart-reminders. verify_jwt is FALSE: the secret is the check.
//
// Secrets:
//   SENIQIFY_ADVANCE_REMIND_TEMPLATE_URL     the approved English template's /process URL
//   SENIQIFY_ADVANCE_REMIND_HI_TEMPLATE_URL  the Hindi one (part 3)
//   SENIQIFY_ADVANCE_REMIND_MR_TEMPLATE_URL  the Marathi one (part 3)
//   SENIQIFY_API_KEY                         optional Bearer, as for every other send.
// Each URL IS the credential. The shop picks the language in Settings ›
// Advance payment (config.payments.advance.remindLang); a language with no
// template goes in English; with no template at all nothing is sent.
//
// Template values (advance_remind_claim): {{1}} first name, {{2}} shop, {{3}} the
// advance, {{4}} the balance at delivery, {{5}} hours left, {{6}} the button's
// URL suffix → https://www.pocketlink.store/{{6}} = /order/<token>.
// Free for the shop: one per order, never a second.

const MAX_PER_RUN = 50;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Compare two secrets without leaking how much of them matched. */
function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const { data: cfg, error: cfgErr } = await supabase
    .from('automation_secrets').select('secret').eq('name', 'advance-remind').maybeSingle();
  if (cfgErr) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) {
    return json({ error: 'unauthorized' }, 401);
  }

  const urls: Record<string, string> = {
    en: Deno.env.get('SENIQIFY_ADVANCE_REMIND_TEMPLATE_URL') ?? '',
    hi: Deno.env.get('SENIQIFY_ADVANCE_REMIND_HI_TEMPLATE_URL') ?? '',
    mr: Deno.env.get('SENIQIFY_ADVANCE_REMIND_MR_TEMPLATE_URL') ?? '',
  };
  // The languages that can be sent. The claim picks the shop's, else English,
  // and never claims an order it has no template for.
  const langs = Object.keys(urls).filter((k) => urls[k]);
  if (!langs.length) return json({ skipped: 'not_configured' });
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = Deno.env.get('SENIQIFY_API_KEY');
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const result = { due: 0, sent: 0, failed: 0, skipped: 0, by_lang: {} as Record<string, number> };
  const { data: due, error: dueErr } = await supabase.rpc('advance_reminders_due', { p_limit: MAX_PER_RUN });
  if (dueErr) {
    console.error('advance-remind: could not list due reminders', dueErr.message);
    return json({ error: 'due_unavailable' }, 500);
  }
  result.due = (due ?? []).length;

  for (const row of due ?? []) {
    const { data: claim, error: claimErr } = await supabase.rpc('advance_remind_claim', { p_order_id: row.order_id, p_langs: langs });
    if (claimErr || !claim?.ok) { result.skipped += 1; continue; }
    const lang = urls[String(claim.lang)] ? String(claim.lang) : 'en';
    let sent = false;
    let error = '';
    try {
      const r = await fetch(urls[lang], {
        method: 'POST', headers,
        body: JSON.stringify({ receiver: claim.receiver, values: claim.values }),
      });
      sent = r.ok;
      if (!r.ok) error = `${r.status} ${(await r.text()).slice(0, 200)}`;
    } catch (e) {
      error = String((e as Error)?.message || 'network error').slice(0, 200);
    }
    const { error: finErr } = await supabase.rpc('advance_remind_finish', { p_order_id: row.order_id, p_sent: sent, p_error: error || null });
    if (finErr) console.error('advance-remind: could not record the result', row.order_id, finErr.message);
    if (sent) { result.sent += 1; result.by_lang[lang] = (result.by_lang[lang] || 0) + 1; }
    else { result.failed += 1; console.error(`advance-remind: provider refused ${row.order_id}: ${error}`); }
  }
  return json(result);
});
