// The details PocketLink prints on a shop's GST invoices: business name, GST
// number (checked as it is typed; the state comes from it), address, PIN code
// and state. Used in Settings › Billing and invoices and in the shop setup.
import { useState } from 'react';
import { setStoreBilling } from '../../utils/billingService';
import { STATES, gstinValid, stateFromGstin, cleanGstin } from '../../../shared/invoice.mjs';

const STATE_LIST = Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]));
export const fieldCls = 'w-full h-11 rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30';
export const labelCls = 'block text-xs font-semibold text-gray-600 mb-1';

export default function BillingDetailsForm({ slug, pin, initial, themeColor, submitLabel = 'Save details', idPrefix = 'bill', onSaved }) {
  const [form, setForm] = useState(() => ({
    business_name: initial?.business_name || '', gstin: initial?.gstin || '', address: initial?.address || '',
    pincode: initial?.pincode || '', state_code: initial?.state_code || '',
  }));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);

  const gstin = cleanGstin(form.gstin);
  const gstinOk = !gstin || gstinValid(gstin);
  const gstState = stateFromGstin(gstin);
  const set = (k) => (e) => { setMsg(null); setForm({ ...form, [k]: e.target.value }); };
  const id = (k) => `${idPrefix}-${k}`;

  async function save(e) {
    e.preventDefault();
    if (!gstinOk) { setMsg({ ok: false, text: 'That GST number is not valid. Check it on your GST certificate.' }); return; }
    setSaving(true); setMsg(null);
    try {
      const r = await setStoreBilling(slug, pin, { ...form, gstin, state_code: gstState || form.state_code });
      const next = { ...form, gstin, state_code: r.state_code || '' };
      setForm(next);
      setMsg({ ok: true, text: 'Saved. Your next invoices use these details.' });
      onSaved?.({ ...next, saved: true });
    } catch (x) {
      setMsg({ ok: false, text: x.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <div>
        <label className={labelCls} htmlFor={id('name')}>Business name</label>
        <input id={id('name')} className={fieldCls} value={form.business_name} onChange={set('business_name')} maxLength={120} required />
      </div>
      <div>
        <label className={labelCls} htmlFor={id('gstin')}>GST number (leave empty if you are not registered)</label>
        <input id={id('gstin')} className={`${fieldCls} uppercase tracking-wide`} value={form.gstin} onChange={set('gstin')} maxLength={20}
               placeholder="27ABCDE1234F1Z5" aria-invalid={!gstinOk} aria-describedby={id('gstin-note')} />
        <p id={id('gstin-note')} className={`m-0 mt-1 text-xs ${gstinOk ? 'text-emerald-700' : 'text-red-700'}`}>
          {!gstin ? '' : gstinOk ? `State from your GST number: ${STATES[gstState]}` : 'This GST number does not look right yet.'}
        </p>
      </div>
      <div>
        <label className={labelCls} htmlFor={id('addr')}>Billing address{gstin ? '' : ' (optional)'}</label>
        <textarea id={id('addr')} rows={2} className={`${fieldCls} h-auto py-2.5`} value={form.address} onChange={set('address')} maxLength={300} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor={id('pin')}>PIN code</label>
          <input id={id('pin')} inputMode="numeric" className={fieldCls} value={form.pincode} maxLength={6}
                 onChange={(e) => { setMsg(null); setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') }); }} />
        </div>
        <div>
          <label className={labelCls} htmlFor={id('state')}>State</label>
          <select id={id('state')} className={fieldCls} value={gstState || form.state_code} onChange={set('state_code')} disabled={Boolean(gstState)}>
            <option value="">Choose</option>
            {STATE_LIST.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
      </div>
      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={saving} className="h-11 px-5 rounded-xl text-sm font-bold text-white disabled:opacity-60" style={{ backgroundColor: themeColor }}>
          {saving ? 'Saving…' : submitLabel}
        </button>
        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`m-0 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}
      </div>
    </form>
  );
}
