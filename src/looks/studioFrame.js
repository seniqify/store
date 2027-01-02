/**
 * The shop page inside PocketLink Studio: takes the theme (or the widget) as it
 * changes, tells Studio which part was clicked, and lets the team move, size, turn
 * and type on the page itself. Loaded only in Studio's own frame (src/utils/tryOn.js).
 *
 * From Studio:  { pl: 'studio', look } | { app } | { mode: 'pick' | 'use' } | { sel, name, go, hold, item } | { zoom, pages }
 *               item: the product to look at; zoom: how large the frame is drawn; pages: the page of a product can be changed
 * To Studio:    { pl: 'page', w, ready } | { here: [keys on the page], item } | { items: [[id, name, note]] } | { open: product id } | { pick: key } | { key, shift, ctrl }
 *               { place: { key, which, box, r } } | { type: { key, text } } | { words: key }
 * `w` says which of the two frames speaks: the phone or the computer.
 */
import { isSoldOut } from '../utils/stockCount';

const w = new URLSearchParams(window.location.search).get('w') || '';
const say = (m) => window.parent.postMessage({ pl: 'page', w, ...m }, window.location.origin);
const SMALL = /^(hd|ft|ct|pp)[:?]/;                // a piece of the header, the footer, the cart or the page of a product
const make = (css, parent) => { const el = document.createElement('div'); el.style.cssText = css; parent?.append(el); return el; };

// A frame round a part: drawn over the page, so nothing on the page moves.
const ring = (color, label) => {
  const el = make(`position:absolute;z-index:2147483000;pointer-events:none;display:none;border:calc(2px * var(--plz, 1) + 1px) solid ${color};border-radius:4px;box-shadow:0 0 0 1px rgb(255 255 255 / .55)`);
  if (label) { const b = document.createElement('b'); b.style.cssText = `position:absolute;left:-3px;top:-3px;background:${color};color:#04150d;font:700 calc(13px * var(--plz, 1))/1 system-ui,sans-serif;padding:.4em .7em;border-radius:4px 0 8px 0;white-space:nowrap`; el.append(b); el.say = (t) => { b.textContent = t; b.style.display = t ? '' : 'none'; };
    el.at = (at, right) => Object.assign(b.style, { top: at === 'in' ? '-3px' : at === 'under' ? '100%' : '', bottom: at === 'over' ? '100%' : '', left: right && at !== 'in' ? '' : '-3px', right: right && at !== 'in' ? '-3px' : '' }); }
  return el;
};

/* ── a thing on a free canvas ───────────────────────────────────────────── */
const PHONE = w === 'ph'; const WHICH = PHONE ? 'm' : 'd'; const WIDE = PHONE ? 390 : 1200; const NEAR = PHONE ? 4 : 6;
const canvasOf = (el) => (el?.parentElement?.hasAttribute('data-free') ? el.parentElement : null);
const unitOf = (el) => canvasOf(el).clientWidth / WIDE;
const read = (el) => ['x', 'y', 'w', 'h'].map((k) => Number(el.style.getPropertyValue(`--${WHICH}${k}`)) || 0);
const write = (el, box) => ['x', 'y', 'w', 'h'].forEach((k, i) => el.style.setProperty(`--${WHICH}${k}`, String(Math.round(box[i]))));
const turnOf = (el) => parseFloat(el.style.rotate) || 0;
/** Its place on the page, before it is turned. */
function frameOf(el) { const u = unitOf(el); const c = canvasOf(el).getBoundingClientRect(); const [x, y] = read(el); return { left: c.left + x * u, top: c.top + y * u, width: el.offsetWidth, height: el.offsetHeight, r: turnOf(el) }; }
const HANDLES = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const CURSOR = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];

/** The products of this shop, with what is special about each: the page of a product looks different with sizes, or sold out. */
const listOf = (c) => (c?.products || []).slice(0, 80).map((p) => { const n = p.variants?.options?.length || 0; return [String(p.id), String(p.name || '').slice(0, 60), isSoldOut(p) ? 'sold out' : n > 1 ? `${n} choices` : '']; });

/** Starts listening; `onLook` gets every new theme, `shop` says what the shop is now. Returns what stops it. */
export function listen(onLook, shop = () => null) {
  const over = ring('#6ee7b7'), sel = ring('#10b981', true); document.body.append(over, sel);
  const grips = HANDLES.map(([x, y]) => { const el = make(`position:absolute;width:15px;height:15px;margin:-7.5px;left:${(x + 1) * 50}%;top:${(y + 1) * 50}%;background:#fff;border:3px solid #10b981;border-radius:${x && y ? 4 : 99}px;pointer-events:auto;display:none;box-sizing:border-box;touch-action:none`, sel); el.pull = [x, y]; return el; });
  const knob = make('position:absolute;width:17px;height:17px;margin:-8.5px;left:50%;top:-34px;background:#10b981;border:3px solid #fff;border-radius:50%;pointer-events:auto;cursor:grab;display:none;box-sizing:border-box;box-shadow:0 1px 5px rgb(0 0 0 / .35);touch-action:none', sel); knob.title = 'Turn it';
  const lines = [0, 1].map(() => make('position:absolute;z-index:2147482999;pointer-events:none;display:none;background:#f43f5e', document.body)); const sizes = make('position:absolute;z-index:2147483001;pointer-events:none;display:none;background:#04150d;color:#fff;font:600 14px/1 system-ui,sans-serif;padding:6px 9px;border-radius:7px;white-space:nowrap', document.body);
  // Over a product on the page: the way to the page it opens.
  const more = document.createElement('button'); more.type = 'button'; more.textContent = 'Change its page'; more.title = 'Opens the product page, to change it'; more.style.cssText = 'position:absolute;z-index:2147483002;display:none;border:0;cursor:pointer;background:#04150d;color:#fff;font:600 calc(13px * var(--plz, 1))/1 system-ui,sans-serif;padding:.75em 1.1em;border-radius:99px;box-shadow:0 2px 12px rgb(0 0 0 / .4);white-space:nowrap'; document.body.append(more);
  let pages = false; let card = null; let mouse = null; let since = 0; let item = ''; let list = '';
  let mode = 'pick'; let chosen = ''; let name = ''; let hot = ''; let told = ''; let hold = ''; let want = ''; let typing = null; let drag = null; let quiet = false;
  const all = (k) => (k ? [...document.querySelectorAll(`[data-st="${CSS.escape(k)}"]`)] : []); const one = (k) => all(k).find((x) => x.offsetHeight > 0 || x.offsetWidth > 0);
  /** The chosen thing, when it lies on a canvas and is not held. */
  const thing = () => { const el = mode === 'pick' && !typing ? one(chosen) : null; return canvasOf(el) && !el.hasAttribute('data-lock') ? el : null; };
  const shiftY = () => document.body.getBoundingClientRect().top; const shiftX = () => document.body.getBoundingClientRect().left;
  const place = (el, k) => {
    const first = one(k);
    if (canvasOf(first)) {
      const f = frameOf(first); Object.assign(el.style, { display: 'block', left: `${f.left - 3 - shiftX()}px`, top: `${f.top - 3 - shiftY()}px`, width: `${f.width + 6}px`, height: `${f.height + 6}px`, boxSizing: 'border-box', rotate: `${f.r}deg` }); el.at?.(f.top + f.height + 34 > window.innerHeight ? 'over' : 'under', f.left > window.innerWidth / 2); return;
    }
    const boxes = all(k).map((x) => x.getBoundingClientRect()).filter((r) => r.height > 0 && r.width > 0); el.style.rotate = '';
    if (!boxes.length) { el.style.display = 'none'; return; }
    const top = Math.min(...boxes.map((r) => r.top)); const bottom = Math.max(...boxes.map((r) => r.bottom)); const wide = document.documentElement.clientWidth;
    // A section goes from edge to edge; a small piece or a block has its own width.
    const small = SMALL.test(k) || /^cart$|\/|pop:/.test(k); const from = small ? Math.max(0, Math.min(...boxes.map((r) => r.left)) - 3) : 0; const to = small ? Math.min(wide, Math.max(...boxes.map((r) => r.right)) + 3) : wide;
    Object.assign(el.style, { display: 'block', left: `${from}px`, top: `${Math.max(0, top - shiftY())}px`, width: `${to - from}px`, height: `${bottom - top}px`, boxSizing: 'border-box' });
    // The name of a small piece stands under it (over it at the end of the screen), so the piece itself can be seen.
    if (el.at) el.at((!small && bottom - top > 90) || k === 'cart' || /pop:\d+$/.test(k) ? 'in' : bottom + 30 > window.innerHeight ? 'over' : 'under', from > wide / 2);
  };
  const draw = () => {
    // The name lies over the words of the page, so it goes again after a moment. The right side of Studio says it too.
    place(sel, mode === 'pick' ? chosen : ''); sel.say(typing || Date.now() - since > 1600 ? '' : name); place(over, mode === 'pick' && !drag && hot !== chosen ? hot : '');
    const t = thing(); const auto = t && !read(t)[3]; grips.forEach((g) => { const [x, y] = g.pull; const on = t && (!auto || !y); g.style.display = on ? 'block' : 'none'; if (on) g.style.cursor = CURSOR[((Math.round(((Math.atan2(x, -y) * 180) / Math.PI + turnOf(t)) / 45) % 4) + 4) % 4]; }); knob.style.display = t ? 'block' : 'none';
    const here = [...new Set([...document.querySelectorAll('[data-st]')].filter((x) => x.offsetHeight > 0).map((x) => x.dataset.st))]; const open = one('product')?.dataset.item || ''; const now = JSON.stringify([here, open]);
    if (now !== told) { told = now; say({ here, item: open }); }
  };
  const stock = () => { const now = JSON.stringify(listOf(shop())); if (now !== list) { list = now; say({ items: JSON.parse(now) }); } };
  const offer = (el) => {
    card = el; if (!el) { more.style.display = 'none'; return; } const b = el.getBoundingClientRect(); more.style.display = 'block';
    Object.assign(more.style, { left: `${Math.max(4, Math.min(document.documentElement.clientWidth - more.offsetWidth - 4, b.left + (b.width - more.offsetWidth) / 2)) - shiftX()}px`, top: `${Math.max(4, b.top + Math.min(b.width * 0.78, b.height * 0.7) - more.offsetHeight / 2) - shiftY()}px` });
  };
  const cardAt = (el) => (mode === 'pick' && pages && !typing && !drag && !one('product') ? el?.closest?.('[data-item]') || null : null);
  // The page moved under the mouse: what lies there now?
  const again = () => { if (!mouse || drag || mode !== 'pick') return; const el = document.elementFromPoint(...mouse); if (el === more) return; const k = el?.closest('[data-st]')?.dataset.st || ''; if (k !== hot) { hot = k; draw(); } const c = cardAt(el); if (c !== card) offer(c); };
  // Photos that load and letters that arrive move the page, so it is looked at again and again, cheaply.
  const timer = setInterval(() => { draw(); arrive(); stock(); again(); }, 300);
  const keyAt = (e) => e.target?.closest?.('[data-st]')?.dataset.st || '';

  /* ── moving, sizing and turning ── */
  const guide = (i, at, el) => { const g = lines[i]; if (at === null) { g.style.display = 'none'; return; } const u = unitOf(el); const c = canvasOf(el).getBoundingClientRect(); Object.assign(g.style, { display: 'block', left: `${(i ? c.left : c.left + at * u) - shiftX()}px`, top: `${(i ? c.top + at * u : c.top) - shiftY()}px`, width: i ? `${c.width}px` : '2px', height: i ? '2px' : `${c.height}px` }); };
  /** The nearest line something can stand on: the edges and the middle of the canvas and of everything else on it. */
  const snap = (el, mine, side, free) => {
    if (free) return [0, null]; const u = unitOf(el); const c = canvasOf(el); const end = side ? c.clientHeight / u : WIDE; const at = [0, end / 2, end];
    for (const x of c.children) if (x !== el && x.hasAttribute('data-st') && x.offsetWidth) { const b = read(x); const size = (side ? x.offsetHeight : x.offsetWidth) / u; at.push(b[side], b[side] + size / 2, b[side] + size); }
    let best = [0, null], near = NEAR; for (const m of mine) for (const a of at) if (Math.abs(a - m) < near) { near = Math.abs(a - m); best = [a - m, a]; } return best;
  };
  const begin = (e, el, how) => { drag = { el, how, x: e.clientX, y: e.clientY, u: unitOf(el), box: read(el), high: el.offsetHeight / unitOf(el), r: turnOf(el), moved: false, key: el.dataset.st }; e.preventDefault(); e.stopPropagation(); };
  const onDown = (e) => {
    if (mode !== 'pick' || e.button !== 0) return; if (typing) { if (!typing.el.contains(e.target)) typing.done(true); return; }
    const t = thing(); if (t && e.target === knob) { begin(e, t, 'turn'); return; } if (t && grips.includes(e.target)) { begin(e, t, e.target.pull); return; }
    // What is chosen is dragged, also when something else lies over it.
    if (t) { const b = t.getBoundingClientRect(); if (e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom && canvasOf(one(keyAt(e))) === canvasOf(t)) { begin(e, t, 'move'); return; } }
    const el = one(keyAt(e)); if (canvasOf(el) && !el.hasAttribute('data-lock')) begin(e, el, 'move');
  };
  const onMove = (e) => {
    if (!drag) {
      mouse = [e.clientX, e.clientY]; if (e.target !== more) { const c = cardAt(e.target); if (c !== card) offer(c); const k = keyAt(e); if (k !== hot) { hot = k; draw(); } }
      return;
    }
    const { el, how, u, box, high, r } = drag; let dx = (e.clientX - drag.x) / u, dy = (e.clientY - drag.y) / u; if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    if (!drag.moved) { drag.moved = true; document.documentElement.style.userSelect = 'none'; if (drag.key !== chosen) { chosen = drag.key; say({ pick: drag.key }); } } e.preventDefault(); let note;
    if (how === 'turn') { const f = frameOf(el); let a = (Math.atan2(e.clientX - (f.left + f.width / 2), -(e.clientY - (f.top + f.height / 2))) * 180) / Math.PI; a = e.shiftKey ? Math.round(a) : Math.abs(a - Math.round(a / 15) * 15) < 4 ? Math.round(a / 15) * 15 : Math.round(a); drag.turn = a === -180 ? 180 : a; el.style.rotate = `${drag.turn}deg`; note = `${drag.turn}°`; }
    else if (how === 'move') {
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } const x = box[0] + dx, y = box[1] + dy; const w0 = box[2]; const [sx, gx] = snap(el, [x, x + w0 / 2, x + w0], 0, e.altKey || r), [sy, gy] = snap(el, [y, y + high / 2, y + high], 1, e.altKey || r);
      write(el, [x + sx, y + sy, box[2], box[3]]); guide(0, gx, el); guide(1, gy, el); note = `${Math.round(x + sx)}, ${Math.round(y + sy)}`;
    } else {
      const [hx, hy] = how; const a = (r * Math.PI) / 180; const cos = Math.cos(a), sin = Math.sin(a); const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos; const h0 = box[3] || high; let wide = Math.max(8, box[2] + hx * lx), tall = box[3] ? Math.max(3, box[3] + hy * ly) : 0;
      // A corner of a photo or a shape keeps its form; with Shift it does not.
      if (hx && hy && box[3] && ['photo', 'shape', 'icon'].includes(el.dataset.p) !== e.shiftKey) { const k = Math.max(wide / box[2], tall / box[3]); wide = box[2] * k; tall = box[3] * k; }
      let gx = null, gy = null; if (!r && !e.altKey && !(hx && hy)) { if (hx) { const edge = hx > 0 ? box[0] + wide : box[0] + box[2] - wide; const [s, g] = snap(el, [edge], 0); wide += hx * s; gx = g; } if (hy && tall) { const edge = hy > 0 ? box[1] + tall : box[1] + box[3] - tall; const [s, g] = snap(el, [edge], 1); tall += hy * s; gy = g; } }
      // The other side stays where it is, also when it is turned.
      const mx = (hx * (wide - box[2])) / 2, my = tall ? (hy * (tall - h0)) / 2 : 0; const cx = box[0] + box[2] / 2 + mx * cos - my * sin, cy = box[1] + h0 / 2 + mx * sin + my * cos;
      write(el, [cx - wide / 2, box[3] ? cy - tall / 2 : box[1], wide, tall]); guide(0, gx, el); guide(1, gy, el); note = `${Math.round(wide)} × ${Math.round(tall || el.offsetHeight / u)}`;
    }
    draw(); sizes.textContent = note; Object.assign(sizes.style, { display: 'block', left: `${e.clientX + 16 - shiftX()}px`, top: `${e.clientY + 18 - shiftY()}px` });
  };
  const onUp = () => {
    if (!drag) return; const { el, moved, key, turn } = drag; drag = null; guide(0, null); guide(1, null); sizes.style.display = 'none'; document.documentElement.style.userSelect = '';
    if (moved) { quiet = true; setTimeout(() => { quiet = false; }); say({ place: { key, which: WHICH, box: read(el), ...(turn === undefined ? {} : { r: turn }) } }); } draw();
  };

  /* ── typing on the page ── */
  const onTwice = (e) => {
    if (mode !== 'pick') return; e.preventDefault(); e.stopPropagation(); const its = cardAt(e.target); if (its) { say({ open: its.dataset.item }); return; } const k = keyAt(e); const box = one(k); const el = box && ['head', 'text'].includes(box.dataset.p) ? box.querySelector('.bk-h, .bk-t') : null; if (!el) { if (k) say({ words: k }); return; }
    const was = el.textContent; const long = box.dataset.p === 'text'; el.contentEditable = 'plaintext-only'; Object.assign(el.style, { outline: 'none', cursor: 'text', userSelect: 'text' }); el.focus({ preventScroll: true }); const range = document.createRange(); range.selectNodeContents(el); window.getSelection().removeAllRanges(); window.getSelection().addRange(range);
    const done = (keepIt) => { if (!typing) return; typing = null; el.removeEventListener('blur', blur); el.removeEventListener('keydown', press); const text = el.innerText.replace(/\n$/, ''); el.contentEditable = 'inherit'; el.removeAttribute('contenteditable'); Object.assign(el.style, { outline: '', cursor: '', userSelect: '' }); window.getSelection().removeAllRanges(); el.textContent = was; if (keepIt && text !== was) say({ type: { key: k, text: long ? text : text.replace(/\n/g, ' ') } }); draw(); };
    const blur = () => done(true); const press = (x) => { x.stopPropagation(); if (x.key === 'Escape') done(false); else if (x.key === 'Enter' && (!long || x.ctrlKey || x.metaKey)) { x.preventDefault(); done(true); } };
    el.addEventListener('blur', blur); el.addEventListener('keydown', press); typing = { el, done }; draw();
  };

  const onOut = () => { if (drag) return; hot = ''; mouse = null; offer(null); draw(); };
  const onClick = (e) => { if (mode !== 'pick') return; if (typing?.el.contains(e.target)) return; e.preventDefault(); e.stopPropagation(); if (e.target === more) { const id = card?.dataset.item; offer(null); if (id) say({ open: id }); return; } if (quiet || sel.contains(e.target)) return; const k = keyAt(e); if (k) say({ pick: k }); };
  const stop = (e) => { if (mode === 'pick') { e.preventDefault(); e.stopPropagation(); } };
  const onKey = (e) => {
    if (typing) return; const k = e.key.toLowerCase(); const ctrl = e.ctrlKey || e.metaKey;
    if ((ctrl && ['z', 'y', 'd'].includes(k)) || (mode === 'pick' && chosen && (['delete', 'backspace', 'escape'].includes(k) || (k.startsWith('arrow') && thing())))) { e.preventDefault(); e.stopPropagation(); say({ key: k, shift: e.shiftKey, ctrl }); }
  };
  // What lies over the page opens while something of it is chosen: the cart, a popup, the page of a product.
  const opens = () => { const pop = /^(w-)?pop:\d+/.exec(chosen)?.[0] || (hold.includes('pop:') ? hold : ''); const ev = (n, detail) => window.dispatchEvent(new CustomEvent(n, { detail })); ev('pl-cart', /^c(t:|art$)/.test(chosen)); ev('pl-product', /^(pp:|un:|product$)/.test(chosen) || hold === 'product' ? item || true : false); ev('pl-pop', pop); };
  // Where the page has to go: the part may still have to be drawn.
  const arrive = () => {
    const el = want && one(want); if (!el) return; want = '';
    if (!el.closest('.lkc')) el.scrollIntoView({ behavior: 'smooth', block: el.offsetHeight > window.innerHeight * 0.8 ? 'start' : 'center' });
  };
  const onSay = (e) => {
    if (e.origin !== window.location.origin || e.source !== window.parent || e.data?.pl !== 'studio') return;
    const m = e.data;
    if (m.look) onLook(m.look); if (m.app) window.dispatchEvent(new CustomEvent('pl-app', { detail: m.app }));
    if (m.zoom) document.documentElement.style.setProperty('--plz', String(Math.round((1 / m.zoom) * 100) / 100)); if (m.pages !== undefined) pages = m.pages; if (m.item !== undefined) item = m.item;
    if (m.mode) { mode = m.mode; offer(null); document.documentElement.style.cursor = mode === 'pick' ? 'pointer' : ''; }
    if (m.hold !== undefined) hold = m.hold; if (m.sel !== undefined) { if (m.sel !== chosen) since = Date.now(); chosen = m.sel; name = m.name || ''; offer(null); } if (m.sel !== undefined || m.hold !== undefined) opens();
    // After the new theme is drawn: a part that was just added is there by then.
    if (m.sel !== undefined) want = m.go ? chosen : '';
    requestAnimationFrame(() => requestAnimationFrame(() => { draw(); arrive(); }));
  };
  const on = [[window, 'message', onSay], [window, 'keydown', onKey, true], [window, 'pl-pop?', opens], [document, 'pointerdown', onDown, true], [document, 'pointermove', onMove], [window, 'pointerup', onUp], [window, 'pointercancel', onUp], [document, 'scroll', () => { offer(null); draw(); }, { capture: true, passive: true }], [document.documentElement, 'mouseleave', onOut], [document, 'click', onClick, true], [document, 'dblclick', onTwice, true], [document, 'submit', stop, true], [document, 'dragstart', stop, true]];
  on.forEach(([el, k, f, o]) => el.addEventListener(k, f, o));
  say({ ready: true });
  return () => { clearInterval(timer); [over, sel, sizes, more, ...lines].forEach((el) => el.remove()); on.forEach(([el, k, f, o]) => el.removeEventListener(k, f, o)); };
}
