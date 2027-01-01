// The page being made: one of our own shops in two frames, a computer and a phone.
// The frames are the real shop page; they get the theme as it changes and say what
// was clicked (src/looks/studioFrame.js).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Services and hotels have tops as tall as a part of the screen, so their screen is a real one.
const SIZE = { dk: [1280, 1680], ph: [390, 800] }; const REAL = 1000;

export default function Stage({ slug, look, mode, sel, name, go, device, onPick, onHere, onKey }) {
  const box = useRef(null); const frames = useRef({}); const [space, setSpace] = useState(null); const [ready, setReady] = useState({});
  const now = useRef({}); const calls = useRef({});
  // The frame reads this while it starts, so its first drawing is already right.
  useState(() => { window.__plStudio = look; return true; });
  useLayoutEffect(() => { window.__plStudio = look; now.current = { look, mode, sel, name }; calls.current = { onPick, onHere, onKey }; });
  useEffect(() => () => { delete window.__plStudio; }, []);
  useEffect(() => {
    const size = new ResizeObserver(([e]) => setSpace([e.contentRect.width, e.contentRect.height])); size.observe(box.current);
    return () => size.disconnect();
  }, []);

  const tell = useCallback((m, only) => { for (const [w, f] of Object.entries(frames.current)) if (f && (!only || only === w)) f.contentWindow?.postMessage({ pl: 'studio', ...m }, window.location.origin); }, []);
  useEffect(() => {
    const on = (e) => {
      if (e.origin !== window.location.origin || e.data?.pl !== 'page') return;
      const w = Object.keys(frames.current).find((k) => frames.current[k]?.contentWindow === e.source); if (!w) return;
      const m = e.data; const { look: l, mode: md, sel: s, name: n } = now.current;
      if (m.ready) { tell({ look: l, mode: md, sel: s, name: n }, w); setReady((r) => ({ ...r, [w]: slug })); }
      if (m.here) calls.current.onHere(w, m.here); if (m.pick) calls.current.onPick(m.pick); if (m.key) calls.current.onKey(m.key, m.shift);
    };
    window.addEventListener('message', on); return () => window.removeEventListener('message', on);
  }, [tell, slug]);
  useEffect(() => { const id = requestAnimationFrame(() => tell({ look })); return () => cancelAnimationFrame(id); }, [look, tell]);
  useEffect(() => { tell({ mode }); }, [mode, tell]);
  // Chosen in a list: the page goes there. Clicked on the page: it stays where it is.
  useEffect(() => { const id = requestAnimationFrame(() => tell({ sel, name, go: go > 0 })); return () => cancelAnimationFrame(id); }, [sel, name, go, tell]);

  const [W, H] = space || [0, 0]; const both = device === 'both';
  const fit = (k, w, h) => Math.min(1, w / SIZE[k][0], h / (k === 'ph' ? SIZE.ph[1] : 560));
  const ph = W ? fit('ph', both ? W * 0.3 : W - 14, H - 14) : 0; const dk = W ? fit('dk', both ? W - SIZE.ph[0] * ph - 14 - 22 : W, H) : 0;
  const frame = (k, s) => {
    const [w, tall] = SIZE[k]; const h = k === 'dk' ? Math.min(look.d.base ? REAL : tall, H / s) : tall;
    return (
      <div key={k} className="st-fr" data-w={k} style={{ width: w * s, height: h * s, display: both || device === k ? undefined : 'none' }}>
        <iframe ref={(el) => { frames.current[k] = el; }} title={k === 'ph' ? 'On a phone' : 'On a computer'} src={`/${slug}?studio=1&w=${k}`} style={{ width: w, height: h, transform: `scale(${s})` }} />
        {ready[k] !== slug && <p>Opening the shop…</p>}
      </div>
    );
  };
  return <div ref={box} className="st-stage">{W > 0 && dk > 0 && <>{frame('dk', dk)}{frame('ph', ph)}</>}</div>;
}
