// The small pieces every booking screen is made of: the shop's page, the
// customer's booking page, the worker's phone and the dashboard. Colours come
// from the CSS variables of brandVars (utils/booking.js) set by the screen.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Star, X } from 'lucide-react';
import { useScrollLock } from '../../hooks/useScrollLock';
import { STATUS, addDays, dayNum, dayParts, dayShort, monthShort, stepLabel, timeText, todayIndia } from '../../utils/booking';
import { svcSlots } from '../../utils/bookingService';
import { cx, inputCls, useInView } from './ui';


const KIND = {
  main: 'bg-[var(--bt)] text-white hover:brightness-110',
  line: 'bg-white border border-gray-300 text-gray-800 hover:bg-gray-50',
  soft: 'bg-[var(--tint)] text-[var(--tx)] hover:brightness-95',
  plain: 'text-gray-700 hover:bg-gray-100',
  red: 'bg-white border border-red-200 text-red-700 hover:bg-red-50',
};
const SIZE = { sm: 'min-h-[40px] px-3 text-[13.5px]', md: 'min-h-[46px] px-4 text-[14.5px]', lg: 'min-h-[54px] px-5 text-[16px] rounded-2xl' };
/** A button; with `href` a link that looks the same. */
export function Btn({ kind = 'main', size = 'md', icon: Icon, busy = false, href, className, children, disabled, ...p }) {
  const cls = cx('inline-flex items-center justify-center gap-2 rounded-xl font-bold transition active:scale-[.98] disabled:opacity-45 disabled:active:scale-100', SIZE[size], KIND[kind], className);
  const inside = <>{busy ? <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" /> : Icon ? <Icon size={size === 'sm' ? 15 : 17} aria-hidden="true" /> : null}{children}</>;
  if (href) return <a href={href} className={cls} {...(/^https?:/.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...p}>{inside}</a>;
  return <button type="button" className={cls} disabled={disabled || busy} {...p}>{inside}</button>;
}

const TONES = { green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-800', red: 'bg-red-50 text-red-700', gray: 'bg-gray-100 text-gray-700', teal: 'bg-[var(--tint)] text-[var(--tx)]', blue: 'bg-sky-50 text-sky-800' };
export const Chip = ({ tone = 'gray', children }) => <span className={cx('inline-flex items-center rounded-full px-2.5 h-6 text-[12px] font-bold whitespace-nowrap', TONES[tone])}>{children}</span>;
export const StatusChip = ({ st, event = false }) => <Chip tone={STATUS[st]?.tone}>{stepLabel(st, event)}</Chip>;
export const Card = ({ className, children, ...p }) => <div className={cx('bg-white rounded-2xl border border-gray-200/80 shadow-sm', className)} {...p}>{children}</div>;
export const Pill = ({ on, children, ...p }) => <button type="button" aria-pressed={on} className={cx('min-h-[44px] px-4 rounded-full text-[14.5px] font-bold border-2 transition disabled:opacity-45', on ? 'border-[var(--bt)] bg-[var(--tint)] text-[var(--tx)]' : 'border-gray-200 bg-white text-gray-800')} {...p}>{children}</button>;
export function Switch({ on, label, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick} disabled={disabled} className="w-12 h-11 grid place-items-center shrink-0 disabled:opacity-50">
      <span className="relative w-11 h-6 rounded-full transition" style={{ background: on ? 'var(--bt)' : '#9ca3af' }}>
        <span className="absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all" style={{ left: on ? 22 : 2 }} />
      </span>
    </button>
  );
}
export function Field({ id, label, hint, area = false, className, ...p }) {
  const E = area ? 'textarea' : 'input';
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">{label}</label>
      <E id={id} rows={area ? 2 : undefined} className={cx(inputCls, area && 'py-3')} {...p} />
      {hint ? <p className="mt-1.5 text-[13px] text-gray-600">{hint}</p> : null}
    </div>
  );
}
export const Problem = ({ children }) => (children ? <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-[14.5px] text-red-800">{children}</p> : null);
export const Spinner = ({ className }) => <div className={cx('grid place-items-center py-14', className)}><div role="status" aria-label="Loading" className="w-8 h-8 rounded-full border-[3px] border-gray-200 border-t-[var(--bt,#111827)] animate-spin" /></div>;

const HUES = ['#0f766e', '#9a3412', '#1d4ed8', '#7e22ce', '#be185d', '#4d7c0f'];
/** Initials in a circle, always the same colour for the same name. */
export function Face({ name, size = 42 }) {
  const h = HUES[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
  return (
    <span aria-hidden="true" className="rounded-full grid place-items-center font-extrabold shrink-0" style={{ width: size, height: size, background: `${h}1f`, color: h, fontSize: size * 0.36 }}>
      {String(name).trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
    </span>
  );
}
export function Stars({ n, size = 18, onPick }) {
  const star = (i) => <Star size={size} className={i <= n ? 'fill-amber-500 text-amber-500' : 'text-gray-400'} aria-hidden="true" />;
  return (
    <span className="inline-flex" role={onPick ? undefined : 'img'} aria-label={onPick ? undefined : `${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (onPick
        ? <button key={i} type="button" aria-label={i === 1 ? '1 star' : `${i} stars`} aria-pressed={i <= n} onClick={() => onPick(i)} className="p-1.5">{star(i)}</button>
        : <span key={i}>{star(i)}</span>))}
    </span>
  );
}

/** A window over the page: from the bottom on a phone, in the middle on a computer. */
export function Sheet({ title, onClose, foot, vars, children }) {
  useScrollLock(true);
  const box = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const from = document.activeElement;
    box.current?.focus();
    const key = (e) => { if (e.key === 'Escape') close.current?.(); };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); from?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center sm:justify-center sm:p-5 bg-black/45" style={vars} onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" data-clarity-mask="true" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="bg-white text-gray-900 w-full sm:max-w-[540px] max-h-[92dvh] sm:max-h-full flex flex-col shadow-2xl rounded-t-3xl sm:rounded-3xl outline-none">
        <div className="flex items-center gap-3 pl-5 pr-3 pt-4 pb-3 border-b border-gray-100">
          <h2 className="flex-1 text-[17px] font-extrabold">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {foot ? <div className="p-4 border-t border-gray-100 flex gap-2.5" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>{foot}</div> : null}
      </div>
    </div>, document.body);
}

/** One step of the customer's booking: the whole phone, a window on a computer. */
export function Step({ title, onBack, foot, vars, children }) {
  useScrollLock(true);
  const box = useRef(null);
  useEffect(() => { box.current?.scrollTo(0, 0); }, [title]);
  return createPortal(
    <div className="fixed inset-0 z-[70] sm:bg-black/45 sm:grid sm:place-items-center sm:p-6" style={vars}>
      <div role="dialog" data-clarity-mask="true" aria-modal="true" aria-label={title} className="h-full w-full sm:h-auto sm:max-h-full sm:min-h-[560px] sm:max-w-[560px] flex flex-col bg-white text-gray-900 sm:rounded-3xl sm:shadow-2xl overflow-hidden">
        <header className="h-[56px] shrink-0 flex items-center gap-1 px-2 border-b border-gray-100">
          <button type="button" aria-label="Back" onClick={onBack} className="w-11 h-11 grid place-items-center rounded-xl hover:bg-gray-100"><ArrowLeft size={21} /></button>
          <h2 className="text-[17px] font-extrabold">{title}</h2>
        </header>
        <div ref={box} className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {foot ? <div className="shrink-0 p-4 border-t border-gray-100" style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}>{foot}</div> : null}
      </div>
    </div>, document.body);
}

/**
 * Pick a day and a free time. The free times come from the shop's calendar
 * (svc_slots): `ids` the services, `worker` one person or null, `token` when a
 * booking is being moved. value/onChange: { d, m } or null. `again` changes when
 * the times must be read again (somebody took one).
 */
export function TimePicker({ slug, ids, worker = null, token = null, value, onChange, ahead = 30, again = 0 }) {
  const key = JSON.stringify([slug, ids, worker, token, again]);
  const [got, setGot] = useState({ key: '', days: [], error: '' });
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(value?.d || '');
  const fresh = got.key === key;
  useEffect(() => {
    if (!ids.length) return undefined;
    let alive = true;
    svcSlots(slug, ids, { worker, token }).then(
      (days) => { if (alive) setGot({ key, days: days || [], error: '' }); },
      (e) => { if (alive) setGot({ key, days: [], error: e.message }); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps -- key holds them all
  const days = got.days;
  const day = days.find((x) => x.d === open && x.t.length) || days.find((x) => x.t.length) || null;
  const strip = useInView(day?.d);
  const last = days[days.length - 1]?.d;
  const canMore = fresh && last && last < addDays(todayIndia(), ahead);
  async function later() {
    setMore(true);
    try {
      const next = await svcSlots(slug, ids, { worker, token, from: addDays(last, 1) });
      setGot((g) => (g.key === key ? { ...g, days: [...g.days, ...(next || [])] } : g));
      if (next?.length) setOpen(next.find((x) => x.t.length)?.d || open);
    } catch (e) { setGot((g) => ({ ...g, error: e.message })); }
    setMore(false);
  }
  if (!fresh) return <Spinner />;
  return (
    <div>
      <Problem>{got.error}</Problem>
      <div ref={strip} className="flex gap-2 overflow-x-auto scrollbar-hide -mx-5 px-5 relative">
        {days.map((x) => {
          const on = day?.d === x.d; const any = x.t.length > 0;
          return (
            <button key={x.d} type="button" disabled={!any} aria-pressed={on} onClick={() => { setOpen(x.d); if (value?.d !== x.d) onChange(null); }}
              className={cx('w-[66px] shrink-0 rounded-2xl py-2.5 text-center', on ? 'bg-gray-900 text-white' : any ? 'bg-gray-100' : 'bg-gray-50 text-gray-500')}>
              <span className="block text-[13px]">{x.d === todayIndia() ? 'Today' : dayShort(x.d)}</span>
              <b className="block text-[20px] leading-tight">{dayNum(x.d)}</b>
              <span className="block text-[12.5px]">{x.closed ? 'Closed' : any ? monthShort(x.d) : 'Full'}</span>
            </button>
          );
        })}
        {canMore ? <button type="button" onClick={later} disabled={more} className="w-[84px] shrink-0 rounded-2xl border border-gray-300 text-[13px] font-bold leading-tight px-2">{more ? 'Loading' : 'Later dates'}</button> : null}
      </div>
      {day ? dayParts([...day.t, ...day.x].sort((a, b) => a - b)).map(([name, list]) => (
        <div key={name} className="mt-6">
          <p className="text-[15px] font-extrabold mb-2.5">{name}</p>
          <div className="grid grid-cols-3 gap-2">
            {list.map((m) => {
              const free = day.t.includes(m); const on = value?.d === day.d && value?.m === m;
              return (
                <button key={m} type="button" disabled={!free} aria-pressed={on} aria-label={free ? undefined : `${timeText(m)}, taken`} onClick={() => onChange({ d: day.d, m })}
                  className={cx('h-12 rounded-xl text-[15px] font-bold border', on ? 'bg-[var(--bt)] border-[var(--bt)] text-white' : free ? 'border-gray-300 hover:border-gray-500' : 'border-transparent bg-gray-50 text-gray-500 line-through')}>
                  {timeText(m)}
                </button>
              );
            })}
          </div>
        </div>
      )) : !got.error ? <p className="mt-6 text-[15px] text-gray-700">No free time in these days.{canMore ? ' Try later dates.' : ''}</p> : null}
    </div>
  );
}
