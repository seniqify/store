// Settings › Billing and invoices: the details PocketLink prints on the shop's
// GST invoices, and every invoice for what the shop paid PocketLink (plan,
// renewals, Coins), each one a PDF download. Invoices themselves are made by
// the database when a payment lands (supabase/invoices-forward.sql).
import { useEffect, useState } from 'react';
import { ReceiptIndianRupee, Download } from 'lucide-react';
import { getStoreBilling, setStoreBilling, downloadInvoice } from '../../utils/billingService';
import { STATES, gstinValid, stateFromGstin, cleanGstin, rupees, indiaDate } from '../../../shared/invoice.mjs';

const STATE_LIST = Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]));
const field = 'w-full h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30';
const lab = 'block text-xs font-semibold text-gray-600 mb-1';

export default function BillingInvoicesCard({ slug, pin, themeColor }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    let alive = true;
    getStoreBilling(slug, pin)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setForm({
          business_name: d?.business_name || '', gstin: d?.gstin || '', address: d?.address || '',
          pincode: d?.pincode || '', state_code: d?.state_code || '',
        });
      })
      .catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [slug, pin]);

  const gstin = cleanGstin(form?.gstin);
  const gstinOk = !gstin || gstinValid(gstin);
  const gstState = stateFromGstin(gstin);
  const set = (k) => (e) => { setMsg(null); setForm({ ...form, [k]: e.target.value }); };

  async function save(e) {
    e.preventDefault();
    if (!gstinOk) { setMsg({ ok: false, text: 'That GST number is not valid. Check it on your GST certificate.' }); return; }
    setSaving(true); setMsg(null);
    try {
      const r = await setStoreBilling(slug, pin, { ...form, gstin, state_code: gstState || form.state_code });
      setForm((f) => ({ ...f, gstin, state_code: r.state_code || '' }));
      setMsg({ ok: true, text: 'Saved. Your next invoices use these details.' });
    } catch (x) {
      setMsg({ ok: false, text: x.message });
    } finally {
      setSaving(false);
    }
  }

  async function download(inv) {
    setBusyId(inv.id);
    try { await downloadInvoice({ id: inv.id, invoiceNo: inv.invoice_no, slug, pin }); }
    catch (x) { setMsg({ ok: false, text: x.message }); }
    finally { setBusyId(''); }
  }

  const invoices = data?.invoices || [];
  return (
    <section aria-labelledby="billing-h" className="rounded-2xl border border-gray-100 bg-white shadow-sm p-4 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl grid place-items-center flex-shrink-0" style={{ background: `${themeColor}14`, color: themeColor }}>
          <ReceiptIndianRupee size={17} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 id="billing-h" className="m-0 text-sm font-extrabold text-gray-900">Billing and invoices</h3>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">
            Every payment you make to PocketLink, for your plan or for Coins, gets a GST invoice. With a GST number you can claim back the 18% GST.
          </p>
        </div>
      </div>

      {err && <p role="alert" className="m-0 text-sm text-red-700">{err}</p>}
      {!err && !form && <p className="m-0 text-sm text-gray-500">Loading…</p>}

      {form && (
        <form onSubmit={save} className="space-y-3">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-gray-400">On your invoices</p>
          <div>
            <label className={lab} htmlFor="bill-name">Business name</label>
            <input id="bill-name" className={field} value={form.business_name} onChange={set('business_name')} maxLength={120} required />
          </div>
          <div>
            <label className={lab} htmlFor="bill-gstin">GST number (leave empty if you are not registered)</label>
            <input id="bill-gstin" className={`${field} uppercase tracking-wide`} value={form.gstin} onChange={set('gstin')} maxLength={20}
                   placeholder="27ABCDE1234F1Z5" aria-invalid={!gstinOk} aria-describedby="bill-gstin-note" />
            <p id="bill-gstin-note" className={`m-0 mt-1 text-xs ${gstinOk ? 'text-emerald-700' : 'text-red-700'}`}>
              {!gstin ? '' : gstinOk ? `State from your GST number: ${STATES[gstState]}` : 'This GST number does not look right yet.'}
            </p>
          </div>
          <div>
            <label className={lab} htmlFor="bill-addr">Billing address{gstin ? '' : ' (optional)'}</label>
            <textarea id="bill-addr" rows={2} className={`${field} h-auto py-2.5`} value={form.address} onChange={set('address')} maxLength={300} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lab} htmlFor="bill-pin">PIN code</label>
              <input id="bill-pin" inputMode="numeric" className={field} value={form.pincode} maxLength={6}
                     onChange={(e) => { setMsg(null); setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') }); }} />
            </div>
            <div>
              <label className={lab} htmlFor="bill-state">State</label>
              <select id="bill-state" className={field} value={gstState || form.state_code} onChange={set('state_code')} disabled={Boolean(gstState)}>
                <option value="">Choose</option>
                {STATE_LIST.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            <button type="submit" disabled={saving} className="h-11 px-5 rounded-xl text-sm font-bold text-white disabled:opacity-60" style={{ backgroundColor: themeColor }}>
              {saving ? 'Saving…' : 'Save details'}
            </button>
            {msg && <p role={msg.ok ? 'status' : 'alert'} className={`m-0 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
          </div>
          <p className="m-0 text-xs text-gray-500">Invoices already made keep the details they were made with, as GST rules require.</p>
        </form>
      )}

      {form && (
        <div className="space-y-2">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-gray-400">Your invoices</p>
          {!invoices.length ? (
            <p className="m-0 text-sm text-gray-500">Your invoices will appear here after your next payment to PocketLink.</p>
          ) : (
            <ul className="list-none m-0 p-0 divide-y divide-gray-100 border border-gray-100 rounded-xl">
              {invoices.map((inv) => (
                <li key={inv.id} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 text-sm font-semibold text-gray-900 leading-snug">{inv.description}</p>
                    <p className="m-0 text-xs text-gray-500">
                      {inv.status === 'issued' ? `${inv.invoice_no} · ${indiaDate(inv.issued_at)}` : `Paid ${indiaDate(inv.paid_at)} · invoice coming soon`}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-gray-900 whitespace-nowrap">₹{rupees(inv.amount_paise).replace(/\.00$/, '')}</span>
                  {inv.status === 'issued' && (
                    <button type="button" onClick={() => download(inv)} disabled={busyId === inv.id}
                            aria-label={`Download invoice ${inv.invoice_no}`}
                            className="h-9 px-3 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 flex items-center gap-1.5 hover:bg-gray-50 disabled:opacity-60">
                      <Download size={14} /> {busyId === inv.id ? '…' : 'PDF'}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
