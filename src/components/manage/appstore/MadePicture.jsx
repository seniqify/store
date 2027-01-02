import { useEffect, useMemo, useRef, useState } from 'react';
import { AppWindow, LayoutPanelTop, Megaphone, Tag } from 'lucide-react';
import { filled } from '../../../looks/widget.mjs';
import { plainLook } from '../../../looks/scene.js';
import { useFont } from '../../../looks/useLook.js';

// The screen each sort is drawn for, before it is made small: [as wide as, one that needs room round it].
const SIZE = { page: [960], product: [520, true], pop: [620], bar: [620] };
const SIGN = { page: LayoutPanelTop, product: Tag, pop: AppWindow, bar: Megaphone };
export function MadeSign({ app }) { const I = SIGN[app.d.wid]; return <span aria-hidden="true" className="shrink-0 grid place-items-center rounded-xl bg-[#e9f2ee] text-[#0a4a3a] w-12 h-12"><I size={22} strokeWidth={1.9} /></span>; }

let file = null;
/** A widget the team made in Studio, drawn with the shop's own photos and colours. `own`: the owner's words so far. */
export default function MadePicture({ app, own, config, look: worn, className = '' }) {
  const box = useRef(null); const inside = useRef(null); const [show, setShow] = useState(null); const [[w, h, tall], setSize] = useState([0, 0, 0]);
  const look = useMemo(() => worn || plainLook(config), [worn, config]); const d = useMemo(() => filled(app.d, own), [app, own]); const [wide, room] = SIZE[app.d.wid];
  useFont(show ? look : null);
  useEffect(() => {
    let alive = true; const seen = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; seen.disconnect(); file = file || import('../../../looks/Widgets.jsx').catch(() => { file = null; }); file.then((m) => { if (alive && m) setShow(() => m.ShowWidget); }); }, { rootMargin: '300px' });
    const size = new ResizeObserver(() => setSize([box.current?.clientWidth || 0, box.current?.clientHeight || 0, inside.current?.offsetHeight || 0]));
    seen.observe(box.current); size.observe(box.current); if (inside.current) size.observe(inside.current);
    return () => { alive = false; seen.disconnect(); size.disconnect(); };
  }, [show]);
  const Show = show; const k = w / wide;
  return (
    <div ref={box} inert aria-hidden="true" className={`relative overflow-hidden ${className}`} style={{ background: look.bg }}>
      {Show && w > 0 && <div ref={inside} className="absolute left-0 top-0 origin-top-left" style={{ width: wide, transform: `translateY(${Math.max(0, (h - tall * k) / 2)}px) scale(${k})`, ...(app.d.wid === 'pop' || app.d.wid === 'bar' ? { '--show': `${h / k}px` } : {}), ...(room ? { padding: '0 16px' } : {}) }}><Show d={d} config={config} look={look} /></div>}
    </div>
  );
}
