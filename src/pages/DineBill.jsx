// A restaurant table's bill: pocketlink.store/bill/<token>. The guest gets the
// link once the bill is paid; the restaurant can open (and print) it any time
// from Manage › Tables. Read-only; the numbers come from dine_bill.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Printer, Star, ExternalLink } from 'lucide-react';
import { dineBill } from '../utils/dineService';
import { inr, gstHalves, instagramUrl, placeWord } from '../utils/dine';
import { rupeesInWords } from '../utils/payroll';
import InstagramGlyph from '../components/dine/InstagramGlyph';

const PAID_BY = { online: 'Paid online', cash: 'Paid in cash', upi: 'Paid by UPI', card: 'Paid by card', room: 'On the room bill' };
const money = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function when(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
}

export default function DineBill() {
  const { token } = useParams();
  const [bill, setBill] = useState(undefined);

  useEffect(() => {
    let alive = true;
    dineBill(token).then((b) => { if (alive) setBill(b ?? null); }).catch(() => { if (alive) setBill(null); });
    return () => { alive = false; };
  }, [token]);

  useEffect(() => {
    if (bill?.store?.name) document.title = `Bill ${bill.billNo || ''} · ${bill.store.name}`;
  }, [bill]);

  if (bill === undefined) {
    return <div className="min-h-screen grid place-items-center bg-gray-100"><div className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" /></div>;
  }
  if (bill === null) {
    return (
      <div className="min-h-screen grid place-items-center bg-gray-100 p-6 text-center">
        <div><p className="text-lg font-extrabold text-gray-900">Bill not found</p><p className="text-sm text-gray-600 mt-1">Check the link, or ask the restaurant to send it again.</p></div>
      </div>
    );
  }

  const [cgst, sgst] = gstHalves(bill.gst);
  const paid = bill.status === 'paid' || bill.status === 'closed';
  const address = [bill.store.address, bill.store.city].filter(Boolean).join(', ');

  return (
    <div className="min-h-screen bg-gray-200 py-5 px-3 print:bg-white print:p-0">
      <div className="max-w-[420px] mx-auto space-y-3">
        <div className="bg-white rounded-md shadow-md px-5 py-6 text-[13px] text-gray-900 space-y-3 print:shadow-none print:rounded-none">
          <div className="text-center space-y-0.5">
            <p className="text-lg font-extrabold">{bill.store.name}</p>
            {address && <p className="text-gray-700">{address}</p>}
            {(bill.gstin || bill.fssai) && (
              <p className="text-gray-700">{[bill.gstin && `GSTIN ${bill.gstin}`, bill.fssai && `FSSAI Lic. ${bill.fssai}`].filter(Boolean).join(' · ')}</p>
            )}
            <p className="pt-1.5 text-[11px] font-extrabold tracking-[0.12em] text-gray-600">{bill.gstin ? 'TAX INVOICE' : 'BILL'}</p>
          </div>

          <div className="border-y border-dashed border-gray-400 py-2 grid grid-cols-2 gap-x-2.5 gap-y-1 text-gray-700">
            <span>Bill no. <b className="text-gray-900">{bill.billNo || '-'}</b></span>
            <span className="text-right">{when(bill.paidAt || bill.openedAt)}</span>
            <span>{placeWord(bill.kind)} <b className="text-gray-900">{bill.table}</b>{bill.area ? ` · ${bill.area}` : ''}</span>
            <span className="text-right">{bill.guestName ? `Guest: ${bill.guestName}` : ''}</span>
          </div>

          <table className="w-full">
            <thead>
              <tr className="text-[11px] font-extrabold text-gray-600">
                <th className="text-left font-extrabold pb-1">ITEM</th>
                <th className="text-right font-extrabold pb-1 w-9">QTY</th>
                <th className="text-right font-extrabold pb-1 w-16">RATE</th>
                <th className="text-right font-extrabold pb-1 w-[72px]">AMOUNT</th>
              </tr>
            </thead>
            <tbody>
              {bill.lines.map((l, i) => (
                <tr key={i} className="align-top">
                  <td className="py-0.5 pr-1">{l.name}{l.variant ? ` (${l.variant})` : ''}{l.bar && bill.gstOn ? <span className="text-gray-600">, no GST</span> : null}</td>
                  <td className="py-0.5 text-right">{l.qty}</td>
                  <td className="py-0.5 text-right">{money(l.price)}</td>
                  <td className="py-0.5 text-right">{money(l.price * l.qty)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-dashed border-gray-400 pt-2 space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>{money(bill.subtotal)}</span></div>
            {bill.gstOn && <div className="flex justify-between text-gray-700"><span>CGST {bill.gstRate / 2}%</span><span>{money(cgst)}</span></div>}
            {bill.gstOn && <div className="flex justify-between text-gray-700"><span>SGST {bill.gstRate / 2}%</span><span>{money(sgst)}</span></div>}
            {Number(bill.tip) > 0 && <div className="flex justify-between text-gray-700"><span>Tip for the staff</span><span>{money(bill.tip)}</span></div>}
            {Math.abs(Number(bill.roundOff)) >= 0.005 && <div className="flex justify-between text-gray-700"><span>Round off</span><span>{Number(bill.roundOff) > 0 ? '+' : ''}{money(bill.roundOff)}</span></div>}
            <div className="flex justify-between items-baseline pt-1.5 mt-1 border-t border-gray-900">
              <span className="text-sm font-extrabold">Total</span><span className="text-lg font-extrabold">{inr(bill.total)}</span>
            </div>
            <p className="text-gray-700">{rupeesInWords(bill.total)}</p>
          </div>

          {bill.status === 'cancelled' ? (
            <p className="rounded-lg border border-gray-300 bg-gray-100 px-2.5 py-2 font-bold text-gray-700">Cancelled</p>
          ) : paid ? (
            <p className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 font-bold text-emerald-900">{PAID_BY[bill.paidBy] || 'Paid'}</p>
          ) : (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 font-bold text-amber-900">Not paid yet</p>
          )}

          <div className="text-center text-gray-700 space-y-0.5">
            <p className="font-bold text-gray-900">Thank you. Please visit again!</p>
            {bill.instagram && <p>Instagram @{bill.instagram}</p>}
            <p>Order home delivery: pocketlink.store/{bill.store.slug}</p>
          </div>
          <p className="text-center text-[11px] text-gray-600">Bill made with PocketLink</p>
        </div>

        <div className="space-y-2 print:hidden">
          <button type="button" onClick={() => window.print()}
            className="w-full h-12 rounded-xl bg-gray-900 text-white font-extrabold flex items-center justify-center gap-2">
            <Printer size={18} /> Print or save as PDF
          </button>
          {bill.googleReviewUrl && (
            <a href={bill.googleReviewUrl} target="_blank" rel="noopener noreferrer"
               className="w-full h-12 rounded-xl bg-white border border-gray-300 text-gray-900 font-bold flex items-center justify-center gap-2">
              <Star size={18} className="text-amber-600" fill="currentColor" /> Rate us on Google <ExternalLink size={15} />
            </a>
          )}
          {bill.instagram && (
            <a href={instagramUrl(bill.instagram)} target="_blank" rel="noopener noreferrer"
               className="w-full h-12 rounded-xl bg-white border border-gray-300 text-gray-900 font-bold flex items-center justify-center gap-2">
              <span className="text-pink-700"><InstagramGlyph size={18} /></span> Follow @{bill.instagram}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
