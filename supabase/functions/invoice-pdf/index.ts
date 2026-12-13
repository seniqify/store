// ===========================================================================
//  invoice-pdf  --  one PocketLink GST invoice as a PDF (part 1, 2026-12-13)
//
//  The PDF is drawn from the stored invoice (pl_invoices: amounts, buyer and
//  seller copied in when it was issued), so the same invoice always prints the
//  same. shared/invoice.mjs shapes the lines, shared/invoice-pdf.mjs draws them.
//
//  Who may fetch one (verify_jwt: true):
//    a shop    { id, slug, hashedPin }   its own invoices only (PIN checked)
//    Admin     { id } with the person's session   admin_can('money')
//  Anything else: 403, and the same answer for "no such invoice".
// ===========================================================================
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as PDFLib from 'https://esm.sh/pdf-lib@1.17.1';
import { invoiceView } from '../../../shared/invoice.mjs';
import { drawInvoicePdf } from '../../../shared/invoice-pdf.mjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Expose-Headers': 'content-disposition',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const LOGO_URL = 'https://www.pocketlink.store/pocketlink-wordmark.png';

let logo: Uint8Array | null = null;
async function loadLogo(): Promise<Uint8Array | null> {
  if (logo) return logo;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 3000);
  try {
    const r = await fetch(LOGO_URL, { signal: ctl.signal });
    if (r.ok) logo = new Uint8Array(await r.arrayBuffer());
  } catch { /* the PDF falls back to the name in text */ } finally { clearTimeout(timer); }
  return logo;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let body: { id?: unknown; slug?: unknown; hashedPin?: unknown } = {};
  try { body = await req.json(); } catch { body = {}; }
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : null;
  if (!id) return json({ error: 'No invoice.' }, 400);

  const url = Deno.env.get('SUPABASE_URL')!;
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  let shop: string | null = null;
  if (typeof body.slug === 'string' && typeof body.hashedPin === 'string') {
    if (!SLUG.test(body.slug)) return json({ error: 'Not allowed.' }, 403);
    const { data: pinOk, error } = await service.rpc('verify_store_pin', { p_slug: body.slug, p_hashed_pin: body.hashedPin });
    if (error) return json({ error: 'Could not check your PIN right now. Please try again.' }, 503);
    if (pinOk !== true) return json({ error: 'Not allowed.' }, 403);
    shop = body.slug;
  } else {
    const authz = req.headers.get('Authorization') || '';
    const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authz } }, auth: { persistSession: false },
    });
    const { data: can } = await asUser.rpc('admin_can', { p_what: 'money' });
    if (can !== true) return json({ error: 'Not allowed.' }, 403);
  }

  let q = service.from('pl_invoices').select('*').eq('id', id).eq('status', 'issued');
  if (shop) q = q.eq('store_slug', shop);
  const { data: row, error: rowErr } = await q.maybeSingle();
  if (rowErr) return json({ error: 'Could not load the invoice. Please try again.' }, 503);
  if (!row) return json({ error: 'Not allowed.' }, 403);

  try {
    const view = invoiceView(row);
    const bytes = await drawInvoicePdf(PDFLib, view, await loadLogo());
    return new Response(bytes, {
      status: 200,
      headers: {
        ...CORS,
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${view.fileName}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    console.error('invoice-pdf: could not draw', id, (e as Error).message);
    return json({ error: 'Could not make the PDF. Please try again.' }, 500);
  }
});
