// The small parts of the hotel screens: room tags, amounts, ways to pay, the bill.
import { ArrowLeft, Minus, Plus, X } from 'lucide-react';
import { formatINR } from '../../../utils/currency';
import { ID_KINDS, PAID_BY, lineText } from '../../../utils/stay';
import { Chip, Field, Pill } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';

/** The room number on a key tag, the same colour as the keys on the hotel's page. */
export function Tag({ r, className }) {
  const s = String(r);
  return <span className={cx('inline-grid place-items-center h-9 min-w-[46px] px-2 rounded-lg bg-[var(--fob)] text-white font-extrabold tabular-nums shrink-0', s.length > 4 ? 'text-[12px]' : 'text-[15px]', className)}>{s}</span>;
}
export const Tags = ({ rooms }) => <span className="inline-flex flex-wrap gap-1.5">{rooms.map((r) => <Tag key={r} r={r} />)}</span>;

const TONE = { booked: 'blue', in: 'teal', out: 'gray', cancelled: 'red', unpaid: 'amber' };
const ST = { booked: 'Booked', in: 'In the hotel', out: 'Left', cancelled: 'Cancelled', unpaid: 'Paying online now' };
export const StChip = ({ st }) => <Chip tone={TONE[st]}>{ST[st]}</Chip>;

/** One line of a list: the room, the words, the buttons. */
export function Line({ rooms, title, sub, onOpen, children }) {
  const words = <><b className="block text-[15px] leading-snug">{title}</b>{sub ? <span className="block text-[13.5px] text-gray-600 mt-0.5">{sub}</span> : null}</>;
  return (
    <li className="px-5 py-3 flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-gray-100">
      <Tag r={rooms[0]} />
      {onOpen ? <button type="button" onClick={onOpen} className="flex-1 min-w-[150px] text-left min-h-[40px]">{words}</button> : <div className="flex-1 min-w-[150px]">{words}</div>}
      <span className="flex flex-wrap gap-2 max-sm:ml-[58px]">{children}</span>
    </li>
  );
}
export const Empty = ({ children }) => <p className="px-5 pb-5 text-[14.5px] text-gray-700">{children}</p>;
export const H = ({ children, right }) => <div className="px-5 pt-4 pb-2 flex items-center gap-3"><h2 className="flex-1 text-[16.5px] font-extrabold">{children}</h2>{right}</div>;
export const Sub = ({ children }) => <h3 className="mt-5 mb-2 text-[14.5px] font-extrabold">{children}</h3>;
export const Note = ({ warn, children }) => <p className={cx('rounded-xl px-3.5 py-2.5 text-[14px]', warn ? 'bg-amber-50 text-amber-900' : 'bg-gray-50 text-gray-700')}>{children}</p>;

/** − 2 nights + */
export function Stepper({ label, text, onLess, onMore, noLess, noMore }) {
  const b = 'w-11 h-[44px] grid place-items-center text-gray-800 disabled:opacity-35';
  return (
    <div>
      <p className="text-[13.5px] font-bold text-gray-800 mb-1.5">{label}</p>
      <div className="flex items-center rounded-xl border border-gray-300 bg-white">
        <button type="button" className={b} aria-label={`${label}, less`} disabled={noLess} onClick={onLess}><Minus size={17} /></button>
        <span aria-live="polite" className="flex-1 text-center text-[15px] font-bold">{text}</span>
        <button type="button" className={b} aria-label={`${label}, more`} disabled={noMore} onClick={onMore}><Plus size={17} /></button>
      </div>
    </div>
  );
}
/** Rupees: only digits. */
export function Rs({ id, label, value, onChange, placeholder, hint, max = 7 }) {
  return (
    <div>
      {label ? <label htmlFor={id} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">{label}</label> : null}
      <span className="relative block"><span className="absolute left-3.5 top-[11px] text-gray-600" aria-hidden="true">₹</span>
        <input id={id} inputMode="numeric" autoComplete="off" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, max))} className={cx(inputCls, 'pl-8 font-bold tabular-nums')} /></span>
      {hint ? <p className="mt-1.5 text-[13px] text-gray-600">{hint}</p> : null}
    </div>
  );
}
export const DateIn = ({ id, label, ...p }) => <div><label htmlFor={id} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">{label}</label><input id={id} type="date" className={inputCls} {...p} /></div>;
export const Pills = ({ list, value, onPick }) => <div className="flex flex-wrap gap-2">{list.map(([k, t]) => <Pill key={String(k)} on={value === k} onClick={() => onPick(k)}>{t}</Pill>)}</div>;
export const Ways = ({ value, onPick, site = false }) => <Pills list={[['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ...(site ? [['site', 'Paid on the site']] : [])]} value={value} onPick={onPick} />;
export const Tick = ({ on, onClick, children, sub }) => (
  <button type="button" role="checkbox" aria-checked={on} onClick={onClick} className={cx('w-full min-h-[48px] rounded-xl border-2 px-3.5 py-2.5 flex items-center gap-3 text-left text-[14.5px] font-bold', on ? 'border-[var(--bt)] bg-[var(--tint)]' : 'border-gray-200 bg-white')}>
    <span className={cx('w-5 h-5 rounded-md border-2 grid place-items-center text-white text-[12px] leading-none shrink-0', on ? 'bg-[var(--bt)] border-[var(--bt)]' : 'border-gray-400')} aria-hidden="true">{on ? '✓' : ''}</span>
    <span className="flex-1">{children}{sub ? <span className="block text-[13px] font-normal text-gray-600">{sub}</span> : null}</span>
  </button>
);

/** Which ID, its last 4 letters, and the city. v: { t, no, city }. */
export function IdBox({ v, set }) {
  return (
    <>
      <Pills list={ID_KINDS.map((k) => [k, k])} value={v.t} onPick={(t) => set({ t })} />
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field id="st-id" label="Last 4 of the ID" autoComplete="off" maxLength={4} inputMode={v.t === 'Aadhaar' ? 'numeric' : 'text'} value={v.no} onChange={(e) => set({ no: e.target.value.replace(/[^0-9A-Za-z]/g, '').toUpperCase().slice(-4) })} />
        <Field id="st-city" label="From which city?" autoComplete="off" maxLength={60} value={v.city} onChange={(e) => set({ city: e.target.value })} />
      </div>
      <p className="mt-2.5 text-[13.5px] text-gray-600">{v.t === 'Aadhaar' ? 'Check the QR code of the Aadhaar and give the card back. Do not keep a photocopy.' : v.t === 'Passport' ? 'Guest from another country? Send the details to the FRRO website within 24 hours.' : 'Look at the card and give it back.'}</p>
    </>
  );
}

/** The bill line by line. onLine / onPay: take a wrong line or payment off. */
export function Bill({ bill, pays = [], onLine, onPay }) {
  const off = (label, f) => <button type="button" aria-label={label} onClick={f} className="w-9 h-9 -my-1.5 grid place-items-center rounded-lg text-gray-500 hover:bg-gray-100 shrink-0"><X size={15} /></button>;
  const row = 'flex items-center gap-2 min-h-[34px] text-[14.5px]';
  return (
    <ul className="rounded-xl border border-gray-200 px-4 py-2">
      {bill.lines.map((l, i) => <li key={`${l.k}${l.r || l.id || i}`} className={row}><span className="flex-1">{lineText(l)}</span><b className="tabular-nums">{l.amt < 0 ? `−${formatINR(-l.amt)}` : l.amt ? formatINR(l.amt) : 'Free'}</b>{onLine && l.k === 'extra' ? off(`Take off ${l.t}`, () => onLine(l)) : null}</li>)}
      <li className={cx(row, 'border-t border-gray-200 mt-1 pt-1 font-extrabold')}><span className="flex-1">Total</span><span className="tabular-nums">{formatINR(bill.total)}</span></li>
      {pays.map((p, i) => <li key={`p${i}`} className={cx(row, 'text-gray-700')}><span className="flex-1">{p.amt < 0 ? 'Given back' : 'Paid'}, {PAID_BY[p.how] || p.how}</span><b className="tabular-nums">{formatINR(Math.abs(p.amt))}</b>{onPay && p.how !== 'online' ? off(`Take off this payment of ${formatINR(Math.abs(p.amt))}`, () => onPay(i)) : null}</li>)}
      <li className={cx(row, 'border-t border-gray-200 mt-1 pt-1 text-[16px] font-extrabold')}><span className="flex-1">{bill.back > 0 ? 'Give back' : 'To pay'}</span><span className="tabular-nums">{formatINR(bill.back > 0 ? bill.back : bill.due)}</span></li>
      {bill.gst > 0 ? <li className="pb-1 text-[13px] text-gray-600">GST in this bill: {formatINR(bill.gst)}</li> : null}
    </ul>
  );
}
export const Back = ({ onClick }) => <button type="button" onClick={onClick} className="-mt-2 mb-3 min-h-[40px] inline-flex items-center gap-1.5 text-[14px] font-bold text-[var(--tx)]"><ArrowLeft size={16} />Back to the booking</button>;
