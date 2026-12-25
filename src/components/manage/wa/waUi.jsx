/* eslint-disable react-refresh/only-export-components -- small pieces and their class names live together */
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CheckCheck, Clock, ExternalLink, Phone, Reply, X, AlertTriangle } from 'lucide-react';
import { useScrollLock } from '../../../hooks/useScrollLock';
import { BLANKS, STAND_TEXT, btnText, firstWord, orderStand, valueOf } from '../../../../shared/wa-text.mjs';
import { phoneText, waParts } from '../../../utils/waView';

/**
 * The pieces every WhatsApp screen uses (approved mockup, 25 December 2026).
 * The shop's colour comes in as CSS variables (--ac, --bt, --tint) set on the
 * page and on every window, so nothing here needs to be told the colour.
 */
export const WaCtx = createContext(null);
export const useWa = () => useContext(WaCtx);
export const cx = (...a) => a.filter(Boolean).join(' ');
export const cols = (t) => ({ gridTemplateColumns: t });

/** The width this page really has, so it fits beside the side menu and on a phone. */
export function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 390 : Math.min(window.innerWidth - 32, 1176)));
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Ask again every `ms` while the page is being looked at. */
export function usePoll(fn, ms, on = true) {
  const f = useRef(fn);
  useEffect(() => { f.current = fn; });
  useEffect(() => {
    if (!on) return undefined;
    const run = () => { if (document.visibilityState === 'visible') f.current(); };
    const id = setInterval(run, ms);
    document.addEventListener('visibilitychange', run);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', run); };
  }, [ms, on]);
}

export function Btn({ kind = 'main', size = 'md', icon: Icon, children, className, ...p }) {
  return (
    <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-bold transition active:scale-[.98] disabled:opacity-45 disabled:active:scale-100',
      size === 'sm' ? 'min-h-[40px] px-3 text-[13px]' : 'min-h-[46px] px-4 text-[14.5px]',
      kind === 'main' && 'bg-[var(--bt)] text-white hover:brightness-110', kind === 'line' && 'bg-white border border-gray-300 text-gray-800 hover:bg-gray-50',
      kind === 'soft' && 'bg-[var(--tint)] text-[var(--bt)] hover:brightness-95', kind === 'red' && 'bg-white border border-red-200 text-red-700 hover:bg-red-50', className)}>
      {Icon ? <Icon size={size === 'sm' ? 15 : 17} className="shrink-0" /> : null}{children}
    </button>
  );
}
export const Card = ({ children, className, ...p }) => <div {...p} className={cx('bg-white rounded-2xl border border-gray-100 shadow-sm', className)}>{children}</div>;
const TONES = { green: 'bg-emerald-50 text-emerald-800', amber: 'bg-amber-50 text-amber-800', red: 'bg-red-50 text-red-700', gray: 'bg-gray-100 text-gray-700', teal: 'bg-[var(--tint)] text-[var(--bt)]', blue: 'bg-sky-50 text-sky-800' };
export const Chip = ({ tone = 'gray', icon: Icon, children }) => <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 h-6 text-[12px] font-bold whitespace-nowrap', TONES[tone])}>{Icon ? <Icon size={13} strokeWidth={2.6} /> : null}{children}</span>;
export const StandChip = ({ o }) => { const s = orderStand(o); return <Chip tone={s === 'delivered' ? 'green' : s === 'cancelled' ? 'gray' : 'amber'}>{STAND_TEXT[s]}</Chip>; };
/** The customer's first name, for a button or a title. */
export const nick = (c) => (c?.name ? firstWord(c.name) : 'this customer');
export const Head = ({ title, sub, children }) => (
  <div className="flex items-center gap-3 flex-wrap">
    <div className="flex-1 min-w-[200px]"><h2 className="text-[18px] font-extrabold text-gray-900">{title}</h2>{sub ? <p className="text-[13.5px] text-gray-600 mt-0.5">{sub}</p> : null}</div>{children}
  </div>
);
export const inputCls = 'w-full min-h-[46px] rounded-xl border border-gray-300 bg-white px-3.5 text-[16px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[var(--ac)] focus:ring-1 focus:ring-[var(--ac)]';
export const Label = ({ children, htmlFor }) => <label htmlFor={htmlFor} className="block text-[13.5px] font-bold text-gray-800 mb-1.5">{children}</label>;
export const Bar = ({ v, max, h = 8, c = 'var(--ac)' }) => <div className="rounded-full bg-gray-100 overflow-hidden" style={{ height: h }}><div className="h-full rounded-full transition-all duration-500" style={{ width: `${max ? Math.min(100, (v / max) * 100) : 0}%`, background: c }} /></div>;
export const Loading = ({ text = 'Loading…' }) => <p className="py-10 text-center text-[14px] text-gray-500">{text}</p>;
export const Oops = ({ text, onRetry }) => <Card className="p-8 text-center"><p className="text-[14.5px] text-gray-700">{text}</p>{onRetry ? <Btn kind="line" size="sm" className="mt-4" onClick={onRetry}>Try again</Btn> : null}</Card>;
export const pickCls = (on) => cx('w-full text-left rounded-2xl border p-4 flex items-center gap-3 bg-white', on ? 'border-[var(--ac)] ring-1 ring-[var(--ac)] !bg-[var(--tint)]' : 'border-gray-300 hover:border-gray-400');
export const Dot = ({ on }) => <span className={cx('w-6 h-6 rounded-full grid place-items-center shrink-0', on ? 'bg-[var(--ac)] text-white' : 'border-2 border-gray-400')}>{on ? <Check size={14} strokeWidth={3.4} /> : null}</span>;

const HUES = ['#0f766e', '#9a3412', '#1d4ed8', '#7e22ce', '#be185d', '#4d7c0f'];
export function Face({ name, s = 42 }) {
  const n = String(name || '?');
  const h = HUES[[...n].reduce((a, ch) => a + ch.codePointAt(0), 0) % HUES.length];
  const two = /^[+\d]/.test(n) ? '#' : n.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] || '').join('').toUpperCase();
  return <span aria-hidden="true" className="rounded-full grid place-items-center font-extrabold shrink-0" style={{ width: s, height: s, background: `${h}1f`, color: h, fontSize: s * 0.36 }}>{two}</span>;
}
export function Mark({ s = 42 }) {
  const { config, name } = useWa();
  if (config.logo) return <img src={config.logo} alt="" className="rounded-xl object-cover shrink-0 bg-white" style={{ width: s, height: s }} />;
  return <span aria-hidden="true" className="rounded-xl grid place-items-center shrink-0 font-extrabold text-white" style={{ width: s, height: s, fontSize: s * 0.42, background: 'linear-gradient(140deg,#14b8a6,#0c5e58)' }}>{config.logoEmoji || [...String(name || 'S')][0]}</span>;
}

/** A window over the page: a sheet from the bottom on a phone, a dialog on a computer. */
export function Sheet({ title, onClose, children, foot, wide }) {
  const { vars } = useWa();
  useScrollLock(true);
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/45 sm:p-5" style={vars} onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className={cx('bg-white w-full flex flex-col shadow-2xl outline-none rounded-t-3xl sm:rounded-3xl max-h-[92dvh] sm:max-h-[calc(100dvh-40px)]', wide ? 'sm:max-w-[860px]' : 'sm:max-w-[520px]')}>
        <div className="flex items-center gap-3 pl-5 pr-3 pt-4 pb-3 border-b border-gray-100">
          <h2 className="flex-1 text-[17px] font-extrabold text-gray-900">{title}</h2>
          {onClose ? <button type="button" aria-label="Close" onClick={onClose} className="w-11 h-11 grid place-items-center rounded-xl text-gray-500 hover:bg-gray-100"><X size={18} /></button> : null}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">{children}</div>
        {foot ? <div className="p-4 border-t border-gray-100 flex gap-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">{foot}</div> : null}
      </div>
    </div>, document.body);
}

// ── a message as WhatsApp shows it ────────────────────────────────────────────

export const WA_BG = { backgroundColor: '#efeae2', backgroundImage: 'radial-gradient(#d9d2c5 1px,transparent 1.2px),radial-gradient(#d9d2c5 1px,transparent 1.2px)', backgroundSize: '26px 26px', backgroundPosition: '0 0,13px 13px' };
const TICK = { '-1': 'Not delivered', 0: 'Sending', 1: 'Sent', 2: 'Delivered', 3: 'Read' };
export function Ticks({ st }) {
  const I = st === -1 ? AlertTriangle : st === 0 ? Clock : st === 1 ? Check : CheckCheck;
  return <span role="img" aria-label={TICK[st]} title={TICK[st]} className="shrink-0" style={{ color: st === 3 ? '#0a84c6' : st === -1 ? '#b91c1c' : '#6b7280' }}><I size={14} strokeWidth={2.4} /></span>;
}
export const WaText = ({ text }) => waParts(text).map((p, i) => (p.b ? <b key={i}>{p.t}</b> : p.s ? <s key={i} className="text-gray-500">{p.t}</s> : p.t));
/** A template's text with its blanks filled in, the filled parts in bold. */
export const Filled = ({ body, vals, lang }) => String(body ?? '').split(/(\{[^{}]+\})/).map((p, i) => (/^\{[^{}]+\}$/.test(p) ? <b key={i} className="font-semibold">{valueOf(p.slice(1, -1), vals, lang)}</b> : p));

/** An example has an example's name in it, not "there". */
export const example = (vals) => ({ 'Customer name': BLANKS['Customer name'], ...vals });

const BTN_ICON = { shop: ExternalLink, track: ExternalLink, call: Phone, stop: Reply };
const bubbleBtn = 'border-t border-gray-100 min-h-10 px-3 py-2 flex items-center justify-center gap-1.5 text-center text-[14px] font-semibold text-[#027eb5]';
/** t = { body, img, btns, lang, sample }: a template as the customer sees it. */
export function TemplateBubble({ t, vals, foot, mine }) {
  return (
    <div className={cx('w-full max-w-[300px] rounded-xl shadow-sm overflow-hidden text-[14px] text-gray-900', mine ? 'bg-[#d9fdd3] rounded-tr-sm' : 'bg-white rounded-tl-sm')}>
      {t.img ? <img src={t.img} alt="" className="w-full aspect-[4/3] object-cover bg-gray-100" /> : null}
      <div className="px-3 pt-2.5 pb-2">
        <p className="leading-[1.42] whitespace-pre-wrap break-words">{t.body ? <Filled body={t.body} vals={{ ...t.sample, ...vals }} lang={t.lang} /> : <span className="text-gray-400">Your message shows here</span>}</p>
        <p className="mt-1 flex items-center justify-end gap-1 text-[11.5px] text-gray-500">{foot || '11:00 am'}</p>
      </div>
      {(t.btns || []).map((b) => { const I = BTN_ICON[b] || ExternalLink; return <div key={b} className={bubbleBtn}><I size={15} className="shrink-0" />{btnText(b, t.lang)}</div>; })}
    </div>
  );
}
export const LinkRow = ({ b }) => (b.u
  ? <a href={b.u} target="_blank" rel="noopener noreferrer" className={cx(bubbleBtn, 'hover:bg-black/[.03]')}><ExternalLink size={15} className="shrink-0" />{b.l}</a>
  : <div className={bubbleBtn}><Reply size={15} className="shrink-0" />{b.l}</div>);

export function Preview({ t, vals, note }) {
  const { name, state, config } = useWa();
  return (
    <div className="rounded-3xl overflow-hidden border border-gray-200 shadow-sm">
      <div className="bg-[#0b5d52] text-white px-4 py-2.5 flex items-center gap-2.5"><Mark s={32} /><div className="min-w-0"><p className="text-[14px] font-bold leading-tight truncate">{state.account?.name || name}</p><p className="text-[12px] text-white/80">{phoneText(state.account?.phone || config.whatsappNumber)}</p></div></div>
      <div className="p-4 min-h-[220px]" style={WA_BG}><TemplateBubble t={t} vals={example(vals)} /></div>
      {note ? <p className="bg-white px-4 py-3 text-[13px] text-gray-600">{note}</p> : null}
    </div>
  );
}
