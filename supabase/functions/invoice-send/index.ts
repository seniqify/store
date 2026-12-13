// ===========================================================================
//  invoice-send  --  every issued GST invoice reaches the shop on WhatsApp
//  (part 3, 2026-12-13). Called every 5 minutes by the database
//  (supabase/invoices-send-schedule.sql) with the shared x-sweep-secret.
//
//  For each invoice that is due (pl_invoice_wa_due): draw its PDF from the
//  stored invoice, keep it in the private 'invoices' bucket, and send the
//  Meta-approved template pocketlink_invoice with the PDF as the document
//  header ('media', a signed link that lasts 7 days, and 'filename'). The result is recorded either
//  way (pl_invoice_wa_result): a failure waits 10, 20, 40... minutes, and
//  after 6 tries it shows as failed in Admin.
//
//  Until SENIQIFY_INVOICE_TEMPLATE_URL is set (the template is approved),
//  nothing is sent and nothing is marked: the invoices simply wait.
//
//  Template body: {{1}} shop name, {{2}} amount, {{3}} what for, {{4}} invoice
//  number; button {{1}} (value 5): the dashboard path, '<slug>/manage'.
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as PDFLib from 'https://esm.sh/pdf-lib@1.17.1';
import { invoiceView, rupees } from '../../../shared/invoice.mjs';
import { drawInvoicePdf } from '../../../shared/invoice-pdf.mjs';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const LOGO_URL = 'https://www.pocketlink.store/pocketlink-wordmark.png';
const BUCKET = 'invoices';
const LINK_SECONDS = 7 * 86400;
const MAX_PER_RUN = 20;

function sameSecret(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** '7,499' for whole rupees, '7,499.50' otherwise. */
export function amountText(paise: number): string {
  return rupees(paise).replace(/\.00$/, '');
}

/** The template's values, in the order Meta approved them. */
export function templateValues(row: Record<string, any>): Record<string, string> {
  return {
    '1': String(row?.buyer?.name || 'there').slice(0, 60),
    '2': amountText(Number(row?.amount_paise) || 0),
    '3': String(row?.description || 'PocketLink').slice(0, 80),
    '4': String(row?.invoice_no || ''),
    '5': row?.store_slug ? `${row.store_slug}/manage` : 'start',
  };
}

serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  const { data: cfg, error: cfgErr } = await supabase.from('automation_secrets').select('secret').eq('name', 'invoice-send').maybeSingle();
  if (cfgErr) return json({ error: 'secret_unavailable' }, 500);
  if (!sameSecret(String(cfg?.secret || ''), req.headers.get('x-sweep-secret') || '')) return json({ error: 'unauthorized' }, 401);

  const templateUrl = (Deno.env.get('SENIQIFY_INVOICE_TEMPLATE_URL') || '').trim();
  if (!templateUrl) return json({ ok: true, waiting: 'template_not_set' });
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = Deno.env.get('SENIQIFY_API_KEY');
  if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

  const { data: due, error: dueErr } = await supabase.rpc('pl_invoice_wa_due', { p_limit: MAX_PER_RUN });
  if (dueErr) return json({ error: 'due_unavailable' }, 500);

  let logo: Uint8Array | null = null;
  try { const r = await fetch(LOGO_URL, { signal: AbortSignal.timeout(3000) }); if (r.ok) logo = new Uint8Array(await r.arrayBuffer()); } catch { /* text instead */ }

  const result = { sent: 0, failed: 0 };
  for (const row of (due ?? []) as Record<string, any>[]) {
    let sent = false;
    let error = '';
    let path: string | null = null;
    try {
      const view = invoiceView(row);
      const bytes = await drawInvoicePdf(PDFLib, view, logo);
      path = `${row.fy}/${String(row.invoice_no).replace(/\//g, '-')}.pdf`;
      const up = await supabase.storage.from(BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: true });
      if (up.error) throw new Error(`upload: ${up.error.message}`);
      const signed = await supabase.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
      if (signed.error || !signed.data?.signedUrl) throw new Error(`link: ${signed.error?.message || 'none'}`);
      const r = await fetch(templateUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          receiver: `91${row.buyer.phone}`,
          values: templateValues(row),
          // Seniqify's document header: 'media' (a link) + 'filename'. Tested
          // 2026-12-13: 'media_url' (the image-header field) is refused with
          // "media is required".
          media: signed.data.signedUrl,
          filename: view.fileName,
        }),
        signal: AbortSignal.timeout(15000),
      });
      sent = r.ok;
      if (!r.ok) error = `${r.status}: ${(await r.text()).slice(0, 250)}`;
    } catch (e) {
      error = String((e as Error)?.message || 'error').slice(0, 300);
    }
    const { error: resErr } = await supabase.rpc('pl_invoice_wa_result', { p_id: row.id, p_sent: sent, p_error: error || null, p_pdf_path: path });
    if (resErr) console.error('invoice-send: could not record the result', row.invoice_no, resErr.message);
    if (sent) result.sent += 1;
    else { result.failed += 1; console.error(`invoice-send: ${row.invoice_no} not sent: ${error}`); }
  }
  return json({ ok: true, ...result });
});
