import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ShieldCheck, MessageCircle } from 'lucide-react';
import { askAdvance } from '../../utils/orderService';
import { advanceSettings, advanceAmount, advanceAskMessage, ADVANCE_MIN, ADVANCE_MAX } from '../../../shared/advance.mjs';

/**
 * Ask an advance on a cash-on-delivery order before it ships (advance payment,
 * part 2; mockup screen 7). The database sets it (order_advance_ask, PIN-checked),
 * then the owner's own WhatsApp opens with a link to the buyer's order page,
 * where it is paid through the shop's Razorpay.
 */
const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
const CHIPS = [199, 300, 500];

export default function AskAdvanceSheet({ o, slug, pin, store = {}, storeName, themeColor = '#0d9488', onClose, onDone }) {
  const s = advanceSettings(store);
  const total = Math.round(Number(o.total) || 0);
  const suggested = advanceAmount(s, total, store.cart);
  const [pick, setPick] = useState(CHIPS.includes(suggested) ? suggested : 'other');
  const [other, setOther] = useState(String(suggested || ''));
  const [unpaid, setUnpaid] = useState(s.unpaid.after);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const raw = pick === 'other' ? Number(String(other).replace(/\D/g, '')) || 0 : pick;
  const due = Math.min(Math.min(Math.max(raw, ADVANCE_MIN), ADVANCE_MAX), total);
  const phone = String(o.customer_phone || '').replace(/\D/g, '').slice(-10);
  const link = `${typeof window !== 'undefined' ? window.location.origin : 'https://www.pocketlink.store'}/order/${o.confirm_token}`;
  const message = advanceAskMessage({ name: o.customer_name, store: storeName, due, balance: total - due, link });
  const first = String(o.customer_name || '').trim().split(/\s+/)[0] || 'The customer';

  async function send() {
    setErr(''); setBusy(true);
    // Open the tab inside the tap: browsers block window.open after an await.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    const r = await askAdvance(slug, pin, o.id, due, unpaid);
    setBusy(false);
    if (!r?.ok) {
      if (win) win.close();
      setErr(r?.reason === 'no_razorpay' ? 'Switch on online payments (Razorpay, live) first.'
        : r?.reason === 'not_allowed' ? 'Only an unpaid cash-on-delivery order that is not shipped can ask an advance.'
        : r?.reason === 'pin' ? 'Wrong PIN. Please sign in to Manage again.' : 'Could not ask it. Tap Refresh and try again.');
      return;
    }
    const text = advanceAskMessage({ name: o.customer_name, store: storeName, due: r.due, balance: r.balance, link });
    const wa = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
    if (win) win.location.href = wa; else window.location.href = wa;
    onDone?.();
  }

  const chip = (on) => `min-h-11 rounded-xl border text-[14px] font-bold ${on ? 'bg-gray-50' : 'bg-white border-gray-200 text-gray-800'}`;
  const chipStyle = (on) => (on ? { borderColor: themeColor, color: themeColor, borderWidth: 2 } : undefined);

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[92vh] overflow-y-auto"
           onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Ask for an advance">
        <div className="flex items-center gap-2 px-5 py-3.5 border-b border-gray-100 sticky top-0 bg-white z-10">
          <ShieldCheck size={16} style={{ color: themeColor }} />
          <p className="text-sm font-bold text-gray-900">Ask for an advance</p>
          <button onClick={onClose} aria-label="Close" className="ml-auto text-gray-400 hover:text-gray-600 w-11 h-11 -mr-3 flex items-center justify-center"><X size={18} /></button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <p className="text-[12.5px] text-gray-500">{o.customer_name || 'Customer'} · {inr(total)} · cash on delivery</p>

          <div className="grid grid-cols-4 gap-2">
            {CHIPS.map((v) => (
              <button key={v} type="button" aria-pressed={pick === v} onClick={() => setPick(v)} className={chip(pick === v)} style={chipStyle(pick === v)}>{inr(v)}</button>
            ))}
            <button type="button" aria-pressed={pick === 'other'} onClick={() => setPick('other')} className={chip(pick === 'other')} style={chipStyle(pick === 'other')}>Other</button>
          </div>
          {pick === 'other' && (
            <label className="flex items-center justify-between gap-2 text-[13px] text-gray-700">Advance (₹)
              <input inputMode="numeric" value={other} onChange={(e) => setOther(e.target.value.replace(/\D/g, '').slice(0, 5))}
                className="w-28 h-11 rounded-xl border border-gray-200 bg-white px-3 text-[15px] font-semibold focus:outline-none focus:ring-2 focus:ring-gray-200" />
            </label>
          )}
          <p className="text-[13px] rounded-xl px-3 py-2.5 bg-gray-50 text-gray-800"><b>{inr(due)} now</b>, {inr(total - due)} at the door.</p>

          <div className="rounded-xl bg-[#ece5dc] p-2.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-gray-600 mb-1.5 ml-1">{first} gets on WhatsApp</p>
            <p className="bg-white rounded-xl rounded-tl-sm px-3 py-2 text-[12.5px] text-gray-800 leading-relaxed whitespace-pre-line">{message}</p>
          </div>

          <div>
            <p className="text-[12.5px] text-gray-500 mb-1.5">Not paid in {s.unpaid.hours} hours:</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={unpaid === 'cod'} onClick={() => setUnpaid('cod')} className={chip(unpaid === 'cod')} style={chipStyle(unpaid === 'cod')}>Keep as COD</button>
              <button type="button" aria-pressed={unpaid === 'cancel'} onClick={() => setUnpaid('cancel')} className={chip(unpaid === 'cancel')} style={chipStyle(unpaid === 'cancel')}>Cancel the order</button>
            </div>
          </div>

          {err && <p className="text-[12.5px] text-rose-700 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2">{err}</p>}
          <button type="button" disabled={busy || !phone || due < 1} onClick={send}
            className="w-full h-12 rounded-xl text-white text-[15px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            style={{ backgroundColor: themeColor }}>
            <MessageCircle size={17} /> {busy ? 'Saving…' : 'Send on WhatsApp'}
          </button>
          <p className="text-[11.5px] text-gray-500 text-center">It goes from your own WhatsApp. Paid advances show on the order by themselves.</p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
