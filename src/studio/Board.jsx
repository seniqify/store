// The Header, Footer and Cart panels: ready ones to start from, and the pieces each is
// made of, row by row. A piece is clicked to change it, dragged to another place, or
// moved with the buttons in its settings at the right.
import { useEffect, useRef, useState } from 'react';
import { AlignLeft, AlignVerticalSpaceAround, ArrowDown, ArrowLeft, ArrowUp, BadgePercent, Banknote, Building2, Clock, CreditCard, Eraser, FileDigit, Gift, Grid3x3, Images, Landmark, ListOrdered, MapPin, Maximize2, Menu, MessageCircle, MousePointerClick, PanelTop, PartyPopper, Phone, Plus, ReceiptText, Rows3, Search, ShoppingBag, Smile, Sparkles, Star, Store, Text, Timer, Trash2, Truck, Type, Undo2, Wrench, Minus, Image as Photo } from 'lucide-react';

import { OWN } from '../looks/design.mjs';
import { FOOTER_NAMES, HEADER_NAMES } from './studioLogic.mjs';
import { addPiece, addRow, areaOn, canAddPiece, canAddRow, keepsRow, movePiece, moveRow, PIECE_GROUPS, PIECE_NAMES, readyOne, removeRow, setOwn, STARTS, startWith, takeApart, zoneNames } from './pieces.mjs';
import { Field, Pics, Range, Seg, Toggle } from './bits.jsx';
import { Side } from './panels.jsx';

const ICONS = { name: Store, words: Text, menu: AlignLeft, burger: Menu, search: Search, find: Search, cart: ShoppingBag, wa: MessageCircle, call: Phone, open: Clock, offer: PartyPopper, fact: Truck, btn: MousePointerClick, photo: Photo, icon: Sparkles, clock: Timer, line: Minus, space: AlignVerticalSpaceAround, big: Maximize2, address: MapPin, hours: Clock, money: Landmark, pays: CreditCard, stars: Star, photos: Grid3x3, gst: FileDigit, tagline: Type, head: PanelTop, free: Gift, lines: ListOrdered, more: Images, eta: Truck, sum: ReceiptText, saved: BadgePercent, pay: Banknote, keep: Undo2, upi: Building2 };
export const PieceIcon = ({ p, size = 15 }) => { const I = ICONS[p] || Smile; return <I size={size} aria-hidden="true" />; };

const TEXT = { hd: 'The bar at the top, on every page of the shop.', ft: 'The end of every page.', ct: 'Opens when a customer taps the cart.' };
const READY = { hd: HEADER_NAMES.slice(0, -1), ft: FOOTER_NAMES.slice(0, -1) };

/* ── choosing a piece to add ────────────────────────────────────────────── */
function Picker({ d, w, zone, onTake, onBack }) {
  const [, r, z] = zone.split(':').map(Number); const box = useRef(null); useEffect(() => { box.current?.focus(); }, []);
  return (
    <>
      <div className="st-row"><button ref={box} type="button" className="st-b" data-k="small" onClick={onBack}><ArrowLeft size={15} />Back</button><span className="st-note">It goes to: {w === 'ct' ? '' : `row ${r + 1}, `}{(zoneNames(w)[z] || `Column ${z + 1}`).toLowerCase()}</span></div>
      {PIECE_GROUPS[w].map(([group, list]) => (
        <div key={group} className="st-f" role="group" aria-label={group}><h3 className="st-h3">{group}</h3>
          <div className="st-take">{list.map((p) => { const may = canAddPiece(d, w, p); return <button key={p} type="button" disabled={!may} onClick={() => onTake(p)}><PieceIcon p={p} size={18} /><span>{PIECE_NAMES[p][0]}<small>{may ? PIECE_NAMES[p][1] : 'There already'}</small></span></button>; })}</div></div>
      ))}
    </>
  );
}

/* ── the rows with their places ─────────────────────────────────────────── */
function Rows({ d, w, set, sel, choose, onAdd }) {
  const [drag, setDrag] = useState(null); const start = useRef(null); const quiet = useRef(false);     // drag: { key, zone, to }
  const rows = d[w].rows;
  const move = (e, key) => {
    const s = start.current; if (!s) return; if (!drag && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
    if (!drag) { e.currentTarget.setPointerCapture(e.pointerId); quiet.current = true; }
    const el = document.elementFromPoint(e.clientX, e.clientY); const chip = el?.closest('[data-chip]'); const zone = el?.closest('[data-zone]')?.dataset.zone; let to = Infinity;
    if (chip && zone) { const b = chip.getBoundingClientRect(); to = Number(chip.dataset.chip) + (e.clientX > b.left + b.width / 2 ? 1 : 0); }
    setDrag({ key, zone: zone || '', to });
  };
  const drop = () => { start.current = null; if (drag?.zone) { const r = movePiece(d, drag.key, drag.zone, drag.to); if (r.d !== d) { set(r.d); choose(r.key); } } setDrag(null); setTimeout(() => { quiet.current = false; }); };
  return rows.map((r, i) => {
    const key = `${w}:${i}`; const names = zoneNames(w, r.z.length); const why = keepsRow(d, key);
    return (
      <div key={i} className="st-board" data-on={sel === key || undefined}>
        {w !== 'ct' && <header><button type="button" aria-pressed={sel === key} onClick={() => choose(key, true)}>Row {i + 1}<small>{[r.on === 'ph' ? 'phone' : r.on === 'dk' ? 'computer' : '', r.full ? 'to the edges' : ''].filter(Boolean).join(', ')}</small></button>
          <button type="button" className="st-ib" aria-label={`Move row ${i + 1} up`} disabled={!i} onClick={() => { const m = moveRow(d, key, -1); set(m.d); choose(m.key); }}><ArrowUp size={15} /></button><button type="button" className="st-ib" aria-label={`Move row ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => { const m = moveRow(d, key, 1); set(m.d); choose(m.key); }}><ArrowDown size={15} /></button>
          <button type="button" className="st-ib" aria-label={`Take row ${i + 1} away`} disabled={Boolean(why)} title={why || undefined} onClick={() => { set(removeRow(d, key)); choose(''); }}><Trash2 size={15} /></button></header>}
        {r.z.map((z, j) => {
          const zone = `${key}:${j}`; const into = drag?.zone === zone;
          return (
            <div key={j} className="st-zone" data-zone={zone} data-into={into || undefined} role="group" aria-label={names[j]}><span>{names[j]}</span>
              <div>{z.map((x, k) => { const at = `${zone}:${k}`; return <button key={k} type="button" className="st-chip" data-chip={k} data-off={x.on || undefined} data-drag={drag?.key === at || undefined} data-before={(into && drag.to === k) || undefined} aria-pressed={sel === at} onPointerDown={(e) => { if (e.button === 0) start.current = { x: e.clientX, y: e.clientY }; }} onPointerMove={(e) => move(e, at)} onPointerUp={drop} onPointerCancel={() => { start.current = null; setDrag(null); }} onClick={() => { if (!quiet.current) choose(at, true); }}><PieceIcon p={x.p} />{PIECE_NAMES[x.p][0]}</button>; })}
                <button type="button" className="st-plus" aria-label={`Add a piece: ${w === 'ct' ? '' : `row ${i + 1}, `}${names[j]}`} onClick={() => onAdd(zone)}><Plus size={16} /></button></div>
            </div>
          );
        })}
      </div>
    );
  });
}

/* ── a panel ────────────────────────────────────────────────────────────── */
export default function BoardPanel({ w, d, set, sel, choose }) {
  const [zone, setZone] = useState(''); const on = areaOn(d, w); const key = { hd: 'header', ft: 'footer', ct: 'cart' }[w]; const title = { hd: 'Header', ft: 'Footer', ct: 'Cart' }[w];
  const go = (next, to = key) => { set(next); choose(to); setZone(''); };
  if (on && zone) return <Side at="panel" title="Add a piece" text={title}><Picker d={d} w={w} zone={zone} onBack={() => setZone('')} onTake={(p) => { const r = addPiece(d, zone, p); set(r.d); choose(r.key, true); setZone(''); }} /></Side>;
  const starts = <div className="st-starts" role="group" aria-label="Start with">{STARTS[w].map(([id, name, own1]) => <button key={id} type="button" onClick={() => go(startWith(d, w, id))}><Sketch rows={own1.rows} w={w} />{name}</button>)}</div>;
  return (
    <Side at="panel" title={title} text={TEXT[w]}>
      {on ? (
        <>
          <p className="st-note">Click a piece to change it. Drag it to another place.</p>
          <Rows d={d} w={w} set={set} sel={sel} choose={choose} onAdd={setZone} />
          {w !== 'ct' && <button type="button" className="st-b" disabled={!canAddRow(d, w)} onClick={() => { const r = addRow(d, w); set(r.d); choose(r.key, true); }}><Rows3 size={16} />{canAddRow(d, w) ? 'Add a row' : `${OWN[w].rows} rows is the most`}</button>}
          {w === 'hd' && <HeadSet d={d} set={set} />}
          {w === 'ct' && <CartSet d={d} set={set} />}
          <h3 className="st-h3">Start again with</h3>{starts}
          {w !== 'ct' ? <><h3 className="st-h3">Or a ready one</h3><Pics label={title} kind={key} n={3} all={READY[w]} value="" onChange={(v) => go(readyOne(d, w, v))} /></> : <button type="button" className="st-b" onClick={() => go(readyOne(d, 'ct'))}><Eraser size={16} />Back to the ordinary cart</button>}
          <p className="st-note">Your pieces go away then. Undo brings them back.</p>
        </>
      ) : (
        <>
          {w !== 'ct' && <Pics label={title} kind={key} n={2} all={READY[w]} value={d[key]} onChange={(v) => go(readyOne(d, w, v))} />}
          {w === 'ct' && <p className="st-note">Now every shop has the ordinary cart, in the theme’s colours and letters.</p>}
          <button type="button" className="st-b" data-k="main" data-wide="" onClick={() => go(takeApart(d, w))}><Wrench size={16} />{w === 'ct' ? 'Build your own cart' : 'Take this one apart'}</button>
          <p className="st-note">{w === 'ct' ? 'Then you choose what stands in it, and where it opens.' : 'Then every piece of it can be moved, changed, taken away, and new ones added.'}</p>
          <h3 className="st-h3">Or start with</h3>{starts}
        </>
      )}
    </Side>
  );
}
function HeadSet({ d, set }) {
  const { hd } = d; const photo = ['case', 'pages'].includes(d.hero.t) || Boolean(d.hero.b?.bg);
  return (
    <>
      <Field label="While the page moves"><Seg label="While the page moves" all={[['', 'All of it stays'], ...(hd.rows.length > 1 ? [['last', 'The last row stays']] : []), ['no', 'It goes away']]} value={hd.st || ''} onChange={(v) => set(setOwn(d, 'hd', { st: v }))} /></Field>
      <Toggle label="Lie over the photo at the top" hint={photo ? 'Rows without a colour are see-through' : 'Works when the top is a photo from edge to edge'} on={Boolean(hd.over)} onChange={(v) => set(setOwn(d, 'hd', { over: v }))} />
    </>
  );
}
function CartSet({ d, set }) {
  const { ct } = d; const put = (patch, key) => set(setOwn(d, 'ct', patch), key && `ct-${key}`);
  return (
    <>
      <Field label="It opens"><Seg label="It opens" all={[['', 'At the right'], ['left', 'At the left'], ['bottom', 'From below'], ['middle', 'In the middle'], ['full', 'Whole screen']]} value={ct.at || ''} onChange={(v) => put({ at: v })} /></Field>
      {ct.at !== 'full' && <><Range label="Width on a computer" min={320} max={640} step={8} value={ct.w || 416} onChange={(v) => put({ w: v }, 'w')} /><Range label="Corners" min={0} max={40} value={ct.r ?? d.r} onChange={(v) => put({ r: v }, 'r')} /></>}
    </>
  );
}

// A start as a small drawing: a bar for each piece, where it stands.
const WIDE = { name: 10, search: 14, menu: 12, big: 40, offer: 12, fact: 11, words: 12, photos: 40, btn: 8, pays: 9, lines: 20, more: 20, sum: 20, pay: 20, free: 20 };
function Sketch({ rows, w }) {
  const all = w === 'ct' ? rows[0].z.map((z) => ({ z: [z] })) : rows; let y = 1; const bars = [];
  for (const [n, r] of all.entries()) {
    const col = w === 'hd'; const high = col ? 7.4 : w === 'ct' ? Math.max(3.4, r.z[0].length * 4.6) : Math.max(5, Math.max(...r.z.map((z) => z.length)) * 3.4 + 3); bars.push(<rect key={`b${n}`} x="0" y={y} width="48" height={high} rx="1.5" opacity={r.tone && r.tone !== 'soft' ? 0.5 : 0.17} />);
    const n2 = r.z.length; r.z.forEach((z, j) => {
      if (col) { const sizes = z.map((x) => Math.min(13, WIDE[x.p] || 3)); const sum = sizes.reduce((a, b) => a + b + 1.4, -1.4); let x = j === 0 ? 2 : j === 2 ? 46 - sum : 24 - sum / 2; z.forEach((p, k) => { bars.push(<rect key={`${n}${j}${k}`} x={x} y={y + 2.2} width={sizes[k]} height="3" rx="1" />); x += sizes[k] + 1.4; }); return; }
      z.forEach((p, k) => { const wide = Math.min(44 / n2 - 2, WIDE[p.p] ? WIDE[p.p] * (w === 'ct' ? 2.1 : 1) : 8); const from = r.al === 'center' ? 24 - wide / 2 : 2 + (44 / n2) * j; bars.push(<rect key={`${n}${j}${k}`} x={from} y={y + 2 + k * (w === 'ct' ? 4.4 : 3.3)} width={wide} height={p.p === 'big' ? 3.4 : w === 'ct' ? 2.8 : 2} rx=".8" />); });
    });
    y += high + 1;
  }
  return <svg viewBox={`0 0 48 ${Math.max(30, y)}`} fill="currentColor" aria-hidden="true" className="st-wire">{bars}</svg>;
}
