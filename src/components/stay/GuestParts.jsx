// The pieces of a hotel's own pages (styles in guest.css).
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Minus, Plus, X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { addDays, dayText, lineText, months } from '../../utils/stay';
import { formatINR } from '../../utils/currency';

/** The key of one room, on its tag. */
export function RoomKey({ room, className = '' }) {
  const n = String(room); const size = n.length < 4 ? 17 : n.length < 6 ? 12 : 8.5;
  return (
    <svg className={`hs-key ${className}`} viewBox="0 0 56 100" aria-hidden="true">
      <circle cx="28" cy="11" r="8" fill="none" stroke="#e3b24a" strokeWidth="3" />
      <g fill="#c98f2b"><rect x="39" y="15" width="5" height="46" rx="2" transform="rotate(-14 41 15)" /><path d="M50 50l8-2 1.3 5-8 2zM52 58l6-1.5 1.3 5-6 1.5z" /></g>
      <path d="M20 20h16l9 14v48a8 8 0 01-8 8H19a8 8 0 01-8-8V34z" fill="var(--fob)" />
      <path d="M20 20h16l9 14v4H11v-4z" fill="#fff" opacity=".16" />
      <circle cx="28" cy="27" r="3" fill="var(--board)" />
      <text x="28" y="67" textAnchor="middle" fontSize={size} fontWeight="700" fill="#fff" fontFamily="Mukta, Palanquin, sans-serif">{n}</text>
    </svg>
  );
}

export function Counter({ n, lo, hi, onChange, less, more }) {
  return (
    <div className="hs-num">
      <button type="button" aria-label={less} disabled={n <= lo} onClick={() => onChange(n - 1)}><Minus size={20} /></button>
      <button type="button" aria-label={more} disabled={n >= hi} onClick={() => onChange(n + 1)}><Plus size={20} /></button>
    </div>
  );
}

/** One or more photos of a room, swiped like any photo on a phone. */
export function Photos({ list, name }) {
  const box = useRef(null); const [at, setAt] = useState(0);
  const go = (i) => box.current?.scrollTo({ left: i * box.current.clientWidth, behavior: 'smooth' });
  return (
    <div className="hs-pics">
      <div className="roll" ref={box} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {list.map((p, i) => <img key={p} src={p} alt={i ? `${name}, photo ${i + 1}` : name} loading="lazy" />)}
      </div>
      {list.length > 1 ? (
        <div className="n">
          <button type="button" aria-label="Photo before" disabled={!at} onClick={() => go(at - 1)}><ChevronLeft size={20} /></button>
          <span>{at + 1} of {list.length}</span>
          <button type="button" aria-label="Next photo" disabled={at >= list.length - 1} onClick={() => go(at + 1)}><ChevronRight size={20} /></button>
        </div>
      ) : null}
    </div>
  );
}

/** A window from below on a phone, from the side on a computer. */
export function GuestSheet({ label, step = -1, onBack, onClose, foot, vars, children }) {
  useScrollLock(true);
  const box = useRef(null); const inner = useRef(null); const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const d = box.current; if (!d.open) d.showModal();
    const cancel = (e) => { e.preventDefault(); close.current(); };
    d.addEventListener('cancel', cancel);
    return () => { d.removeEventListener('cancel', cancel); if (d.open) d.close(); };
  }, []);
  useEffect(() => { inner.current?.scrollTo(0, 0); }, [step]);
  return (
    <dialog ref={box} className="hs hs-sheet" style={vars} data-clarity-mask="true" aria-label={label} onClick={(e) => { if (e.target === box.current) onClose(); }}>
      <header>
        <button type="button" className="hs-round" aria-label={step > 0 ? 'Back' : 'Close'} onClick={step > 0 ? onBack : onClose}>{step > 0 ? <ArrowLeft size={22} /> : <X size={22} />}</button>
        <div className="bar">{step >= 0 ? [0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />) : null}</div>
        {step > 0 ? <button type="button" className="hs-round" aria-label="Close" onClick={onClose}><X size={22} /></button> : <span className="hs-round" />}
      </header>
      <div className="in" ref={inner}>{children}</div>
      {foot ? <footer>{foot}</footer> : <span />}
    </dialog>
  );
}

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/**
 * Two taps: the day you come, the day you leave. `to` null = the second tap is
 * still to come. `full(d)`: no room is left for that night (it can still be the
 * day somebody leaves).
 */
export function DatePick({ today, ahead, from, to, full, onChange }) {
  const box = useRef(null);
  useEffect(() => { if (from && from > addDays(today, 20)) box.current?.querySelector('.a')?.scrollIntoView({ block: 'center' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when it opens
  const last = addDays(today, ahead); const half = !to;
  const pick = (d) => { if (!half || !from || d <= from) onChange(d, null); else onChange(from, d > addDays(from, 30) ? addDays(from, 30) : d); };
  return (
    <div className="hs-cal" ref={box}>
      <div className="g names">{NAMES.map((x) => <span key={x}>{x}</span>)}</div>
      {months(today, ahead + 1).map((m) => (
        <div key={m.title}>
          <h3>{m.title}</h3>
          <div className="g">
            {m.days.map((d, i) => {
              if (!d) return <span key={i} />;
              const f = d >= today && d <= last && full(d); const leaving = half && from && d > from;
              const a = d === from; const z = d === to;
              const off = d < today || d > addDays(last, leaving ? 1 : 0) || (f && !leaving);
              return <button key={d} type="button" disabled={off} aria-label={dayText(d)} aria-pressed={a || z} onClick={() => pick(d)} className={[a || z ? 'edge' : to && d > from && d < to ? 'mid' : '', a ? 'a' : '', z || (a && half) ? 'z' : '', f ? 'full' : ''].join(' ')}>{Number(d.slice(8))}</button>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Option({ on, one = false, title, sub, price, onClick }) {
  return (
    <button type="button" className={`hs-opt${one ? ' one' : ''}`} aria-pressed={on} onClick={onClick}>
      <i><Check size={16} strokeWidth={3} /></i><span><b>{title}</b>{sub ? <small>{sub}</small> : null}</span><strong>{price}</strong>
    </button>
  );
}
export const Picks = ({ list, on, onPick, disabled }) => <div className="hs-picks">{list.map((t) => <button key={t} type="button" className="hs-pick" aria-pressed={on(t)} disabled={disabled} onClick={() => onPick(t)}>{t}</button>)}</div>;

/** The bill, line by line. `paid` false: a booking that is not made yet. */
export function BillLines({ bill, hideRooms = '', paid = true, tax = false }) {
  const word = (l) => (l.k === 'room' && hideRooms ? lineText(l).replace(`Room ${l.r}`, hideRooms) : lineText(l));
  return (
    <ul className="hs-sum">
      {bill.lines.map((l, i) => <li key={`${l.k}${l.id ?? l.r ?? ''}${i}`}><span>{word(l)}{l.wait > 0 ? <small>Waiting for the OK of the desk</small> : null}</span><b>{formatINR(l.amt)}</b></li>)}
      <li className="t"><span>Total{tax ? ', tax included' : ''}</span><b>{formatINR(bill.total)}</b></li>
      {paid ? <><li><span>Paid</span><b>{formatINR(bill.paid)}</b></li><li className="t"><span>{bill.back > 0 ? 'You get back' : 'To pay'}</span><b>{formatINR(bill.back || bill.due)}</b></li></> : null}
    </ul>
  );
}
