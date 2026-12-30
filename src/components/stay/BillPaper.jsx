// One bill of a stay on paper: the same on the guest's phone, at the desk and in
// the printer. Everything comes from the bill itself, so it never changes later.
import { inr } from '../../utils/dine';
import { PAID_BY, dayText, roomsText } from '../../utils/stay';
import { billGroups, billLine, billNo, billTax } from '../../utils/resort';

const day = (iso) => { const d = new Date(Date.parse(iso) + 5.5 * 3600e3).toISOString().slice(0, 10); return `${dayText(d)} ${d.slice(0, 4)}`; };
const money = (n) => (n < 0 ? `−${inr(-n)}` : inr(n));      // with the paise, when there are any

/** shop: { name, address, gst }; b: the stay; x: one of b.bills */
export default function BillPaper({ shop, b, x }) {
  const taxes = billTax(x.lines);
  const facts = [['Bill number', billNo(b, x)], ['Date', day(x.at)], ['Name', x.name], x.gst && ['GST number', x.gst],
    ['Guest', `${b.name}, ${roomsText(b.rooms).toLowerCase()}`], ['Stay', `${dayText(b.from)} to ${dayText(b.to)}`]].filter(Boolean);
  const row = 'flex justify-between gap-4 py-[3px]';
  return (
    <article className="bill-paper rounded-lg border border-gray-300 bg-white px-5 py-5 text-[14.5px] leading-snug text-gray-900" aria-label={`Bill ${x.no}`}>
      <header className="border-b-2 border-gray-900 pb-3">
        <p className="text-[19px] font-extrabold leading-tight">{shop.name}</p>
        {shop.address ? <p className="mt-0.5 text-gray-700">{shop.address}</p> : null}
        {shop.gst ? <p className="text-gray-700">GST number {shop.gst}</p> : null}
      </header>
      <dl className="py-3 border-b border-gray-300">{facts.map(([k, v]) => <div key={k} className={row}><dt className="shrink-0 text-gray-700">{k}</dt><dd className="m-0 text-right font-semibold break-words">{v}</dd></div>)}</dl>
      {billGroups(x.lines).map((g) => (
        <section key={g.name} className="!mt-0 pt-3">
          <h3 className="!m-0 !font-sans !text-[14.5px] !leading-snug !tracking-normal !font-extrabold">{g.name}</h3>
          <ul>{g.lines.map((l, i) => <li key={i} className={row}><span className="min-w-0">{billLine(l)}</span><span className="tabular-nums whitespace-nowrap">{money(l.amt)}</span></li>)}</ul>
        </section>
      ))}
      <div className="mt-3 border-t-2 border-gray-900 pt-2">
        <p className={`${row} text-[17px] font-extrabold`}><span>Total</span><span className="tabular-nums">{money(x.total)}</span></p>
        {taxes.map((t) => <p key={t.g} className={`${row} text-[13px] text-gray-700`}><span>GST {t.g}% in this bill</span><span className="tabular-nums text-right">CGST {inr(t.half)}, SGST {inr(t.half)}</span></p>)}
        {x.before > 0 ? <p className={row}><span>Paid before</span><span className="tabular-nums">{inr(x.before)}</span></p> : null}
        {x.pays.map((p, i) => <p key={i} className={row}><span>{p.amt < 0 ? 'Given back' : 'Paid'}, {PAID_BY[p.how] || p.how}</span><span className="tabular-nums">{inr(Math.abs(p.amt))}</span></p>)}
        <p className={`${row} mt-1 border-t border-gray-300 pt-2 font-extrabold`}>{x.due > 0 ? <><span>To pay</span><span className="tabular-nums">{inr(x.due)}</span></> : x.due < 0 ? <><span>To give back</span><span className="tabular-nums">{inr(-x.due)}</span></> : <span>Paid in full</span>}</p>
      </div>
    </article>
  );
}
