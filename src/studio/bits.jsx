// Small pieces of the Studio screens: a choice, a slider, a colour, a switch, a window.
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import Wire from './wires.jsx';

export const Field = ({ label, children }) => <div className="st-f" role="group" aria-label={label}><span aria-hidden="true">{label}</span>{children}</div>;

/** A few words side by side; the chosen one is lit. all: [[value, name]]. */
export function Seg({ label, all, value, onChange }) {
  return <div className="st-seg" role="group" aria-label={label}>{all.map(([v, name]) => <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{name}</button>)}</div>;
}
/** The same with a drawing for each. kind: the first part of the drawing's name. */
export function Pics({ label, kind, all, value, onChange, n = 3 }) {
  return <div className="st-grid" data-n={n} role="group" aria-label={label}>{all.map(([v, name]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}><Wire k={`${kind}-${v}`} />{name}</button>)}</div>;
}

export function Range({ label, value, min, max, step = 1, show = (v) => v, onChange }) {
  const id = useId();
  return <div className="st-f"><label htmlFor={id}>{label}</label><div className="st-rng"><input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><output htmlFor={id}>{show(value)}</output></div></div>;
}

export function Words({ label, hint, value, max, rows, placeholder, onChange }) {
  const id = useId(); const Box = rows ? 'textarea' : 'input';
  return <div className="st-f"><label htmlFor={id}>{label}{hint && <small> {hint}</small>}</label><Box id={id} rows={rows} value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></div>;
}

/** A number to type, or to change with the arrows. */
export function Num({ label, value, min, max, onChange }) {
  const id = useId(); const [text, setText] = useState(null); const good = (v) => /^-?\d{1,4}$/.test(v) && Number(v) >= min && Number(v) <= max;
  return <div className="st-num"><label htmlFor={id}>{label}</label><input id={id} type="number" min={min} max={max} value={text ?? value} onChange={(e) => { const v = e.target.value; setText(v); if (good(v)) onChange(Number(v)); }} onBlur={() => setText(null)} /></div>;
}

/** A colour: the picker, and its code to type or paste. */
export function Colour({ name, hint, value, onChange }) {
  const [text, setText] = useState(null);
  const type = (v) => { setText(v); const m = /^#?([0-9a-f]{6})$/i.exec(v.trim()); if (m) onChange(`#${m[1].toLowerCase()}`); };
  return (
    <div className="st-col"><input type="color" aria-label={name} value={value} onChange={(e) => { setText(null); onChange(e.target.value); }} /><span>{name}<small>{hint}</small></span>
      <input type="text" aria-label={`${name}, code`} spellCheck="false" value={text ?? value} maxLength={9} onChange={(e) => type(e.target.value)} onBlur={() => setText(null)} /></div>
  );
}

export function Toggle({ label, hint, on, disabled, onChange }) {
  const id = useId();
  return <div className="st-tog"><label htmlFor={id}>{label}{hint && <small>{hint}</small>}</label><input id={id} type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></div>;
}

/** A window over the page. Escape and a click beside it close it, unless it is busy. */
export function Win({ title, text, big, busy, onClose, children }) {
  const box = useRef(null); const tell = useRef(onClose); const idle = useRef(true);
  useEffect(() => { tell.current = onClose; idle.current = !busy; });
  useEffect(() => {
    const was = document.activeElement; box.current.querySelector('input, select, textarea, footer button, button')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && idle.current) { e.stopPropagation(); tell.current(); }
      if (e.key !== 'Tab') return;
      const all = [...box.current.querySelectorAll('button:not(:disabled), input:not(:disabled), select, textarea, a[href]')]; const first = all[0], last = all[all.length - 1];
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
    };
    window.addEventListener('keydown', onKey, true); return () => { window.removeEventListener('keydown', onKey, true); was?.focus?.(); };
  }, []);
  return createPortal(
    <div className="plst st-dim" onPointerDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={box} className="st-win" data-big={big || undefined} role="dialog" aria-modal="true" aria-label={title}>
        <header><div><h2>{title}</h2>{text && <p className="st-note" style={{ marginTop: 4 }}>{text}</p>}</div><button type="button" className="st-ib" aria-label="Close" disabled={busy} onClick={onClose}><X size={19} /></button></header>
        {children}
      </div>
    </div>, document.body);
}
