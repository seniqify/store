// The page being made: one of our own shops in two frames, a computer and a phone.
// The frames are the real shop page; they get the theme (or the widget) as it changes
// and say what was clicked, moved or typed there (src/looks/studioFrame.js).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Services and hotels have tops as tall as a part of the screen, so their screen is a real one.
const SIZE = { dk: [1280, 1680], ph: [390, 800] }; const REAL = 1000;
const put = (k, v) => { if (v) window[k] = v; else delete window[k]; };

/** look: the theme on the page; app: a widget being made, { id, set }; hold: what stays open; item: the product looked at; pages: its page can be changed; day: look at the page as on that day. */
export default function Stage({ slug, look = null, app = null, tall: real, mode, sel, name, go, hold = '', item = '', pages = false, day = '', device, on, children }) {
  const box = useRef(null); const frames = useRef({}); const [space, setSpace] = useState(null); const [ready, setReady] = useState({});
  const now = useRef({}); const calls = useRef(on);
  // The frame reads these while it starts, so its first drawing is already right.
  useState(() => { put('__plStudio', look); put('__plStudioApp', app); put('__plDay', day); return true; });
  useLayoutEffect(() => { put('__plStudio', look); put('__plStudioApp', app); put('__plDay', day); now.current = { look, app, mode, sel, name, hold, item, pages, go: go > 0 }; calls.current = on; });
  useEffect(() => () => { for (const k of ['__plStudio', '__plStudioApp', '__plDay']) delete window[k]; }, []);
  useEffect(() => {
    const size = new ResizeObserver(([e]) => setSpace([e.contentRect.width, e.contentRect.height])); size.observe(box.current);
    return () => size.disconnect();
  }, []);

  const tell = useCallback((m, only) => { for (const [w, f] of Object.entries(frames.current)) if (f && (!only || only === w)) f.contentWindow?.postMessage({ pl: 'studio', ...m }, window.location.origin); }, []);
  useEffect(() => {
    const hear = (e) => {
      if (e.origin !== window.location.origin || e.data?.pl !== 'page') return;
      const w = Object.keys(frames.current).find((k) => frames.current[k]?.contentWindow === e.source); if (!w) return;
      const m = e.data; const c = calls.current;
      if (m.ready) { tell(now.current, w); setReady((r) => ({ ...r, [w]: slug })); }
      if (m.here) c.here(w, m.here, m.item); if (m.items) c.items(m.items); if (m.open) c.open(m.open, w); if (m.pick) c.pick(m.pick, w); if (m.key) c.key(m.key, { shift: m.shift, ctrl: m.ctrl, w }); if (m.place) c.place(m.place); if (m.type) c.type(m.type); if (m.words) c.words(m.words);
    };
    window.addEventListener('message', hear); return () => window.removeEventListener('message', hear);
  }, [tell, slug]);
  useEffect(() => { const id = requestAnimationFrame(() => tell({ look, app })); return () => cancelAnimationFrame(id); }, [look, app, day, tell]);
  useEffect(() => { tell({ mode }); }, [mode, tell]);
  // Chosen in a list: the page goes there. Clicked on the page: it stays where it is.
  useEffect(() => { const id = requestAnimationFrame(() => tell({ sel, name, hold, item, go: go > 0 })); return () => cancelAnimationFrame(id); }, [sel, name, hold, item, go, tell]);

  const [W, H] = space || [0, 0]; const both = device === 'both';
  const fit = (k, w, h) => Math.min(1, w / SIZE[k][0], h / (k === 'ph' ? SIZE.ph[1] : 560));
  const ph = W ? fit('ph', both ? W * 0.3 : W - 14, H - 14) : 0; const dk = W ? fit('dk', both ? W - SIZE.ph[0] * ph - 14 - 22 : W, H) : 0;
  // The names and buttons drawn on the page stay as large as Studio's own, however small the page is shown.
  useEffect(() => { if (ph) tell({ zoom: ph }, 'ph'); if (dk > 0) tell({ zoom: dk }, 'dk'); }, [ph, dk, ready, tell]);
  const frame = (k, s) => {
    const [w, tall] = SIZE[k]; const h = k === 'dk' ? Math.min(real ? REAL : tall, H / s) : tall;
    return (
      <div key={k} className="st-fr" data-w={k} style={{ width: w * s, height: h * s, display: both || device === k ? undefined : 'none' }}>
        <iframe ref={(el) => { frames.current[k] = el; }} title={k === 'ph' ? 'On a phone' : 'On a computer'} src={`/${slug}?studio=1&w=${k}`} style={{ width: w, height: h, transform: `scale(${s})` }} />
        {ready[k] !== slug && <p>Opening the shop…</p>}
      </div>
    );
  };
  return <div ref={box} className="st-stage">{W > 0 && dk > 0 && <>{frame('dk', dk)}{frame('ph', ph)}</>}{children}</div>;
}
