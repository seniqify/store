// Paper slips for a small roll printer: one slip per dish, cut by cut, so each
// cook takes only their own. A CHANGED slip when the number goes down and a
// CANCEL slip when a dish is called off. What still has to print is decided by
// slipsToPrint (src/utils/dineFlow.js); this only draws and prints.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clock } from '../../utils/dine';
import { askWords } from '../../utils/menuText';

const PX_TO_MM = 25.4 / 96;

export function Slip({ s, partName, narrow }) {
  const big = narrow ? 19 : 23;
  return (
    <div className="pl-slip" style={{ width: narrow ? '48mm' : '72mm', padding: '2mm 0 5mm', boxSizing: 'border-box', margin: '0 auto', color: '#000', background: '#fff', font: `600 ${narrow ? 12 : 14}px/1.3 system-ui, Arial, sans-serif` }}>
      {s.slip === 'cancel' && <p style={{ background: '#000', color: '#fff', textAlign: 'center', fontSize: big, fontWeight: 800, padding: '1mm 0', margin: '0 0 1.5mm' }}>CANCEL</p>}
      {s.slip === 'cut' && <p style={{ background: '#000', color: '#fff', textAlign: 'center', fontSize: big, fontWeight: 800, padding: '1mm 0', margin: '0 0 1.5mm' }}>CHANGED</p>}
      <p style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: 0 }}>
        <b style={{ fontSize: big }}>{s.kind === 'table' ? `KOT ${s.kot ?? ''}` : s.kot}</b><span>{clock(s.at)}</span>
      </p>
      {partName && <p style={{ margin: 0 }}>{partName}</p>}
      <p style={{ border: '2px solid #000', padding: '0.5mm 1.5mm', margin: '1mm 0 1.5mm', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6, fontSize: big - 2, fontWeight: 800 }}>
        <span>{s.place}</span><span style={{ fontSize: narrow ? 12 : 14, whiteSpace: 'nowrap' }}>{s.no} of {s.of}</span>
      </p>
      <p style={{ fontSize: big, fontWeight: 800, lineHeight: 1.15, margin: 0 }}>{s.slip === 'cancel' ? 'Do not make ' : ''}{s.qty} × {s.name}{s.variant ? ` (${s.variant})` : ''}</p>
      {s.slip === 'cut' && <p style={{ fontSize: big - 3, fontWeight: 800, margin: '0.5mm 0 0' }}>not {s.was}</p>}
      {s.slip !== 'cancel' && s.asks?.map((a) => <p key={a} style={{ fontSize: big - 5, fontWeight: 800, margin: '0.5mm 0 0' }}>▸ {askWords([a])}</p>)}
      {s.slip !== 'cancel' && s.note && <p style={{ fontSize: big - 6, fontWeight: 700, margin: '0.5mm 0 0' }}>{s.note}</p>}
      <p style={{ borderTop: '1.5px dashed #000', margin: '2mm 0 0', paddingTop: '1mm', fontSize: narrow ? 11 : 12.5 }}>
        {s.kind === 'table' ? (s.by ? `Checked by ${s.by}` : 'Sent by the guest') : 'Online order'}
      </p>
    </div>
  );
}

/**
 * Prints `slips` (one page each) as soon as there are any, then calls
 * onDone(slips). `width` is the roll: '80' or '58' mm.
 */
export default function SlipPrinter({ slips, width, partName, onDone }) {
  const box = useRef(null);
  const [mm, setMm] = useState(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  const roll = width === '58' ? 58 : 80;

  // As tall as the tallest slip, and never wider than tall: some printers turn a wide page.
  useEffect(() => {
    if (!slips?.length || !box.current) return undefined;
    const tall = Math.max(...[...box.current.querySelectorAll('.pl-slip')].map((el) => el.offsetHeight)) * PX_TO_MM;
    const set = setTimeout(() => setMm(Math.ceil(Math.max(roll + 1, tall + 2))), 0);
    return () => clearTimeout(set);
  }, [slips, roll]);

  useEffect(() => {
    if (!mm || !slips?.length) return undefined;
    let over = false;
    const finish = () => { if (over) return; over = true; setMm(null); done.current(slips); };
    window.addEventListener('afterprint', finish);
    const go = setTimeout(() => {
      try { window.print(); } catch { /* no printer on this device */ }
      setTimeout(finish, 4000);   // a browser that never says it is done
    }, 60);
    return () => { clearTimeout(go); window.removeEventListener('afterprint', finish); };
  }, [mm, slips]);

  if (!slips?.length) return null;
  return createPortal(
    <div id="pl-slips" ref={box} aria-hidden="true">
      <style>{`
        #pl-slips{position:absolute;left:-10000px;top:0}
        @media print{
          @page{size:${roll}mm ${mm || 100}mm;margin:0}
          html,body{margin:0!important;padding:0!important;background:#fff!important}
          body>*:not(#pl-slips){display:none!important}
          #pl-slips{position:static!important}
          #pl-slips .pl-slip{break-after:page;break-inside:avoid}
          #pl-slips .pl-slip:last-of-type{break-after:auto}
        }`}</style>
      {slips.map((s) => <Slip key={s.slipKey} s={s} partName={partName(s)} narrow={roll === 58} />)}
    </div>,
    document.body,
  );
}
