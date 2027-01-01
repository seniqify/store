/**
 * The shop page inside PocketLink Studio: takes the theme as it changes, and tells
 * Studio which part was clicked. Loaded only in Studio's own frame (src/utils/tryOn.js).
 *
 * From Studio:  { pl: 'studio', look } | { mode: 'pick' | 'use' } | { sel, go }
 * To Studio:    { pl: 'page', w, ready } | { here: [keys on the page] } | { pick: key }
 * `w` says which of the two frames speaks: the phone or the computer.
 */
const w = new URLSearchParams(window.location.search).get('w') || '';
const say = (m) => window.parent.postMessage({ pl: 'page', w, ...m }, window.location.origin);

// A frame round a part: drawn over the page, so nothing on the page moves.
const ring = (color, label) => {
  const el = document.createElement('div');
  el.style.cssText = `position:absolute;z-index:2147483000;pointer-events:none;display:none;border:3px solid ${color};border-radius:4px;box-shadow:0 0 0 1px rgb(255 255 255 / .55)`;
  if (label) { const b = document.createElement('b'); b.style.cssText = `position:absolute;left:-3px;top:-3px;background:${color};color:#04150d;font:700 15px/1 system-ui,sans-serif;padding:6px 10px;border-radius:4px 0 8px 0;white-space:nowrap`; el.append(b); el.say = (t) => { b.textContent = t; b.style.display = t ? '' : 'none'; };
    el.at = (at, right) => Object.assign(b.style, { top: at === 'in' ? '-3px' : at === 'under' ? '100%' : '', bottom: at === 'over' ? '100%' : '', left: right && at !== 'in' ? '' : '-3px', right: right && at !== 'in' ? '-3px' : '' }); }
  return el;
};

/** Starts listening; `onLook` gets every new theme. Returns what stops it. */
export function listen(onLook) {
  const over = ring('#6ee7b7'), sel = ring('#10b981', true);
  document.body.append(over, sel);
  let mode = 'pick'; let chosen = ''; let name = ''; let hot = ''; let told = '';
  const all = (k) => (k ? [...document.querySelectorAll(`[data-st="${CSS.escape(k)}"]`)] : []);
  const place = (el, k) => {
    const boxes = all(k).map((x) => x.getBoundingClientRect()).filter((r) => r.height > 0 && r.width > 0);
    if (!boxes.length) { el.style.display = 'none'; return; }
    const top = Math.min(...boxes.map((r) => r.top)); const bottom = Math.max(...boxes.map((r) => r.bottom)); const wide = document.documentElement.clientWidth;
    // A section goes from edge to edge; a small piece of the header, the footer or the cart has its own width.
    const small = /^(hd|ft|ct):|^cart$/.test(k); const from = small ? Math.max(0, Math.min(...boxes.map((r) => r.left)) - 3) : 0; const to = small ? Math.min(wide, Math.max(...boxes.map((r) => r.right)) + 3) : wide;
    Object.assign(el.style, { display: 'block', left: `${from}px`, top: `${Math.max(0, top - document.body.getBoundingClientRect().top)}px`, width: `${to - from}px`, height: `${bottom - top}px`, boxSizing: 'border-box' });
    // The name of a small piece stands under it (over it at the end of the screen), so the piece itself can be seen.
    if (el.at) el.at(!small || k === 'cart' ? 'in' : bottom + 30 > window.innerHeight ? 'over' : 'under', from > wide / 2);
  };
  const draw = () => {
    place(sel, mode === 'pick' ? chosen : ''); sel.say(name); place(over, mode === 'pick' && hot !== chosen ? hot : '');
    const here = [...new Set([...document.querySelectorAll('[data-st]')].filter((x) => x.offsetHeight > 0).map((x) => x.dataset.st))]; const now = JSON.stringify(here);
    if (now !== told) { told = now; say({ here }); }
  };
  // Photos that load and letters that arrive move the page, so it is looked at again and again, cheaply.
  const timer = setInterval(draw, 300);
  const keyAt = (e) => e.target?.closest?.('[data-st]')?.dataset.st || '';
  const onMove = (e) => { const k = keyAt(e); if (k !== hot) { hot = k; draw(); } };
  const onOut = () => { hot = ''; draw(); };
  const onClick = (e) => { if (mode !== 'pick') return; e.preventDefault(); e.stopPropagation(); const k = keyAt(e); if (k) say({ pick: k }); };
  const stop = (e) => { if (mode === 'pick') { e.preventDefault(); e.stopPropagation(); } };
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); say({ key: e.key.toLowerCase(), shift: e.shiftKey }); } };
  const onSay = (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.pl !== 'studio') return;
    const m = e.data;
    if (m.look) onLook(m.look);
    if (m.mode) { mode = m.mode; document.documentElement.style.cursor = mode === 'pick' ? 'pointer' : ''; }
    if (m.sel !== undefined) { chosen = m.sel; name = m.name || ''; window.dispatchEvent(new CustomEvent('pl-cart', { detail: /^c(t:|art$)/.test(chosen) })); }
    // After the new theme is drawn: a part that was just added is there by then.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const el = m.go && all(chosen).find((x) => x.offsetHeight > 0); draw();
      if (el && !el.closest('.lkc')) el.scrollIntoView({ behavior: 'smooth', block: el.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'center' });
    }));
  };
  window.addEventListener('message', onSay); window.addEventListener('keydown', onKey, true);
  document.addEventListener('mousemove', onMove, { passive: true }); document.documentElement.addEventListener('mouseleave', onOut);
  for (const [k, f] of [['click', onClick], ['submit', stop]]) document.addEventListener(k, f, true);
  say({ ready: true });
  return () => {
    clearInterval(timer); over.remove(); sel.remove(); window.removeEventListener('message', onSay); window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('mousemove', onMove); document.documentElement.removeEventListener('mouseleave', onOut); document.removeEventListener('click', onClick, true); document.removeEventListener('submit', stop, true);
  };
}
