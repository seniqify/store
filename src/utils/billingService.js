// A shop's billing details and its PocketLink GST invoices (Settings › Billing
// and invoices). Every call carries the owner's PIN, checked by the database
// (supabase/invoices-forward.sql); a wrong PIN gets nothing back.
import { supabase } from '../lib/supabase';
import { hashPin } from './pinHash';

const SB_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SB_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

/** { business_name, gstin, address, pincode, state_code, saved, invoices: [...] } or null. */
export async function getStoreBilling(slug, pin) {
  const { data, error } = await supabase.rpc('get_store_billing', { p_slug: slug, p_hashed_pin: await hashPin(pin) });
  if (error) throw new Error('Could not load your billing details. Please try again.');
  return data ?? null;
}

/** Save the details printed on future invoices. Throws a message the owner can act on. */
export async function setStoreBilling(slug, pin, details) {
  const { data, error } = await supabase.rpc('set_store_billing', {
    p_slug: slug, p_hashed_pin: await hashPin(pin), p_data: details,
  });
  if (error) throw new Error(error.message || 'Could not save. Please try again.');
  if (!data?.ok) throw new Error('Could not save. Lock and open the dashboard again.');
  return data;
}

/** Download one invoice as a PDF (drawn by the invoice-pdf function). */
export async function downloadInvoice({ id, invoiceNo, slug, pin, accessToken }) {
  const body = slug ? { id, slug, hashedPin: await hashPin(pin) } : { id };
  const res = await fetch(`${SB_URL}/functions/v1/invoice-pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SB_KEY, Authorization: `Bearer ${accessToken || SB_KEY}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = 'Could not download the invoice. Please try again.';
    try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  const blob = new Blob([await res.arrayBuffer()], { type: 'application/pdf' });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = `Invoice ${String(invoiceNo || 'PocketLink').replace(/\//g, '-')}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10000);
}

/** The shop's email and invoice switches; setup_done marks the setup finished. */
export async function setStoreContact(slug, pin, data) {
  const { data: r, error } = await supabase.rpc('set_store_contact', { p_slug: slug, p_hashed_pin: await hashPin(pin), p_data: data });
  if (error) throw new Error(error.message || 'Could not save. Please try again.');
  if (!r?.ok) throw new Error('Could not save. Lock and open the dashboard again.');
  return r;
}

/** Send an invoice on WhatsApp again. false when it was just sent or is already on its way. */
export async function resendInvoice(slug, pin, id) {
  const { data, error } = await supabase.rpc('store_invoice_resend', { p_slug: slug, p_hashed_pin: await hashPin(pin), p_id: id });
  if (error) throw new Error('Could not ask for it again. Please try again.');
  return Boolean(data?.ok);
}
