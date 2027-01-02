import { createContext, useRef, useState } from 'react';

/** What the settings need to know of the design around them: its colours, and for which kind of shop it is. */
export const Made = createContext({ c: null, kind: 'product', wid: '' });

/** Chips in places ([data-zone], [data-chip]): dragged to another place, or clicked. onDrop(key, zone, to), onTap(key). */
export function useChips(onDrop, onTap) {
  const [drag, setDrag] = useState(null); const start = useRef(null); const quiet = useRef(false);     // drag: { key, zone, to }
  const move = (e, key) => {
    const s = start.current; if (!s) return; if (!drag && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
    if (!drag) { e.currentTarget.setPointerCapture(e.pointerId); quiet.current = true; }
    const el = document.elementFromPoint(e.clientX, e.clientY); const chip = el?.closest('[data-chip]'); const zone = el?.closest('[data-zone]')?.dataset.zone; let to = Infinity;
    if (chip && zone) { const b = chip.getBoundingClientRect(); to = Number(chip.dataset.chip) + (e.clientX > b.left + b.width / 2 ? 1 : 0); }
    setDrag({ key, zone: zone || '', to });
  };
  const end = () => { start.current = null; if (drag?.zone) onDrop(drag.key, drag.zone, drag.to); setDrag(null); setTimeout(() => { quiet.current = false; }); };
  const chip = (key, zone, k) => ({
    'data-chip': k, 'data-drag': drag?.key === key || undefined, 'data-before': (drag?.zone === zone && drag.to === k) || undefined, onPointerDown: (e) => { if (e.button === 0) start.current = { x: e.clientX, y: e.clientY }; }, onPointerMove: (e) => move(e, key), onPointerUp: end,
    onPointerCancel: () => { start.current = null; setDrag(null); }, onClick: () => { if (!quiet.current) onTap(key); },
  });
  return { chip, into: (zone) => drag?.zone === zone || undefined };
}
/** Rows of a list ([data-row]), dragged by their handle. onMove(key, to). */
export function useRows(onMove) {
  const [drag, setDrag] = useState(null);                                      // { key, to }
  const over = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-row]'); if (el) setDrag((x) => x && { ...x, to: Number(el.dataset.row) }); };
  return {
    row: (key, i) => ({ 'data-row': i, 'data-drag': drag?.key === key || undefined, 'data-over': (drag && drag.to === i && drag.key !== key) || undefined }),
    grip: (key, i) => ({ onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ key, to: i }); }, onPointerMove: (e) => drag && over(e), onPointerUp: () => { if (drag && drag.to !== i) onMove(drag.key, drag.to); setDrag(null); }, onPointerCancel: () => setDrag(null) }),
  };
}
