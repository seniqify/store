// Settings › Billing and invoices: the details PocketLink prints on the shop's
// GST invoices, and every invoice for what the shop paid PocketLink (plan,
// renewals, Coins): each one a PDF, and sent on WhatsApp (with "Send again").
// Invoices themselves are made by the database when a payment lands
// (supabase/invoices-forward.sql) and sent by invoice-send.
import { useEffect, useState } from 'react';
import { ReceiptIndianRupee, Download } from 'lucide-react';
import { getStoreBilling, downloadInvoice, resendInvoice } from '../../utils/billingService';
import { openFor } from '../../utils/testFirst';
import { rupees, invoiceStatusLine } from '../../../shared/invoice.mjs';
import BillingDetailsForm from './BillingDetailsForm';

export default function BillingInvoicesCard({ slug, pin, themeColor }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let alive = true;
    getStoreBilling(slug, pin).then((d) => alive && setData(d || {})).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [slug, pin]);

  async function download(inv) {
    setBusyId(inv.id); setMsg(null);
    try { await downloadInvoice({ id: inv.id, invoiceNo: inv.invoice_no, slug, pin }); }
    catch (x) { setMsg({ ok: false, text: x.message }); }
    finally { setBusyId(''); }
  }
  async function again(inv) {
    setBusyId(inv.id); setMsg(null);
    try {
      const ok = await resendInvoice(slug, pin, inv.id);
      setMsg(ok ? { ok: true, text: `${inv.invoice_no} will reach your WhatsApp in a few minutes.` } : { ok: false, text: 'It was sent a moment ago. Try again in 10 minutes.' });
      if (ok) setData((d) => ({ ...d, invoices: d.invoices.map((x) => (x.id === inv.id ? { ...x, wa_status: 'pending' } : x)) }));
    } catch (x) { setMsg({ ok: false, text: x.message }); }
    finally { setBusyId(''); }
  }

  const invoices = data?.invoices || [];
  const waOn = data?.send_whatsapp !== false;
  return (
    <section aria-labelledby="billing-h" className="rounded-2xl border border-gray-100 bg-white shadow-sm p-4 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl grid place-items-center flex-shrink-0" style={{ background: `${themeColor}14`, color: themeColor }}>
          <ReceiptIndianRupee size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 id="billing-h" className="m-0 text-sm font-extrabold text-gray-900">Billing and invoices</h3>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
            Every payment you make to PocketLink, for your plan{openFor('appStore', slug) ? ', for Coins or in the App store' : ' or for Coins'}, gets a GST invoice{waOn ? ', sent to your WhatsApp' : ''}. With a GST number you can claim back the 18% GST.
          </p>
        </div>
      </div>

      {err && <p role="alert" className="m-0 text-sm text-red-700">{err}</p>}
      {!err && !data && <p className="m-0 text-sm text-gray-500">Loading…</p>}

      {data && (
        <>
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-gray-400">On your invoices</p>
          <BillingDetailsForm slug={slug} pin={pin} initial={data} themeColor={themeColor} />
          <p className="m-0 text-xs text-gray-500">Invoices already made keep the details they were made with, as GST rules require.</p>

          <div className="space-y-2">
            <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-gray-400">Your invoices</p>
            {msg && <p role={msg.ok ? 'status' : 'alert'} className={`m-0 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
            {!invoices.length ? (
              <p className="m-0 text-sm text-gray-500">Your invoices will appear here after your next payment to PocketLink.</p>
            ) : (
              <ul className="list-none m-0 p-0 divide-y divide-gray-100 border border-gray-100 rounded-xl">
                {invoices.map((inv) => (
                  <li key={inv.id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-sm font-semibold text-gray-900 leading-snug">{inv.description}</p>
                      <p className={`m-0 text-xs ${inv.wa_status === 'failed' && waOn ? 'text-amber-700' : 'text-gray-500'}`}>{invoiceStatusLine(inv, waOn)}</p>
                      {inv.status === 'issued' && waOn && (inv.wa_status === 'sent' || inv.wa_status === 'failed') && (
                        <button type="button" onClick={() => again(inv)} disabled={busyId === inv.id}
                                className="mt-1 p-0 border-0 bg-transparent text-xs font-bold underline underline-offset-2 disabled:opacity-60" style={{ color: themeColor }}>
                          Send to WhatsApp again
                        </button>
                      )}
                    </div>
                    <span className="text-sm font-bold text-gray-900 whitespace-nowrap">₹{rupees(inv.amount_paise).replace(/\.00$/, '')}</span>
                    {inv.status === 'issued' && (
                      <button type="button" onClick={() => download(inv)} disabled={busyId === inv.id}
                              aria-label={`Download invoice ${inv.invoice_no}`}
                              className="h-9 px-3 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 flex items-center gap-1.5 hover:bg-gray-50 disabled:opacity-60">
                        <Download size={14} /> PDF
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
