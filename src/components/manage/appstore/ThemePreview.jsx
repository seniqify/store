import { useEffect, useMemo, useRef, useState } from 'react';
import { dressed, lookAttrs, lookVars } from '../../../looks/looks.mjs';
import { LookHeader, LookTop } from '../../../looks/LookParts.jsx';
import { loadParts, lookFile, useFont } from '../../../looks/useLook.js';
import { isSoldOut } from '../../../utils/stockCount';
import { none } from './kit';

// A theme for services or rooms has its page in a file of its own.
function Other({ config, look }) {
  const [parts, setParts] = useState(null);
  useEffect(() => { let alive = true; loadParts(lookFile(look)).then((m) => { if (alive) setParts(m); }, none); return () => { alive = false; }; }, [look]);
  return parts ? <parts.LookPreview config={config} look={look} /> : null;
}
function Shop({ config, look }) {
  const s = useMemo(() => {
    const products = config.products || [];
    return { config, look, products, mostLoved: products.filter((p) => !isSoldOut(p)).slice(0, 8), salesMap: null, cart: [], waLink: '#', active: 'all', max: null,
      add: none, inc: none, dec: none, setQty: none, open: none, category: none, toProducts: none, under: none };
  }, [config, look]);
  return <><LookHeader config={config} look={look} still onSearch={none} onCart={none} onCategory={none} /><LookTop s={s} short /></>;
}

/** Anything of a theme, drawn for a screen of `width` and made small. */
export function Small({ look, width, height, className = '', children }) {
  const box = useRef(null);
  const [scale, setScale] = useState(0);
  const [near, setNear] = useState(false);
  useFont(near ? look : null);
  useEffect(() => {
    const el = box.current;
    const size = new ResizeObserver(([e]) => setScale(e.contentRect.width / width));
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); seen.disconnect(); } }, { rootMargin: '300px' });
    size.observe(el); seen.observe(el);
    return () => { size.disconnect(); seen.disconnect(); };
  }, [width]);
  return (
    <div ref={box} inert aria-hidden="true" className={`relative overflow-hidden ${className}`} style={{ aspectRatio: `${width} / ${height}`, background: look.bg }}>
      {near && scale > 0 && (
        <div {...lookAttrs(look)} data-pv={width < 760 ? 'ph' : 'dk'} className="absolute left-0 top-0 origin-top-left" style={{ ...lookVars(look), '--scr': `${height / 100}px`, width, minHeight: height, transform: `scale(${scale})`, background: look.bg, color: look.ink }}>
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * The shop's own page in a theme, drawn small. `width` is the screen it is drawn for
 * (390 a phone, 1280 a computer); it is then scaled to the space there is. Drawn when
 * it comes near the screen.
 */
export default function ThemePreview({ config, look, width = 390, height = 640, className = '' }) {
  const own = useMemo(() => dressed(config, look), [config, look]);
  const Page = lookFile(look) === 'product' ? Shop : Other;
  return <Small look={look} width={width} height={height} className={className}><Page config={own} look={look} /></Small>;
}
