// The Header, Footer and Cart panels: ready ones to start from, and the pieces each is
// made of, row by row. A piece is clicked to change it, dragged to another place, or
// moved with the buttons in its settings at the right.
import { useEffect, useRef, useState } from 'react';
import { AlignJustify, AlignLeft, CalendarClock, CircleHelp, Flame, FolderOpen, GalleryVertical, GripVertical, ListChecks, MessageSquareQuote, Ruler, Share2, ShoppingCart, Table2, Tag, AlignVerticalSpaceAround, ArrowDown, ArrowLeft, ArrowUp, BadgePercent, Banknote, Building2, Clock, CreditCard, Eraser, FileDigit, Gift, Grid3x3, Images, Landmark, ListOrdered, MapPin, Maximize2, Menu, MessageCircle, MousePointerClick, PanelTop, PartyPopper, Phone, Plus, ReceiptText, Rows3, Search, ShoppingBag, Smile, Sparkles, Star, Store, Text, Timer, Trash2, Truck, Type, Undo2, Wrench, Minus, Image as Photo } from 'lucide-react';

import { OWN } from '../looks/design.mjs';
import { underHeader } from '../looks/looks.mjs';
import { useChips } from './made.js';
import { addPiece, addRow, areaOn, AREAS, canAddPiece, canAddRow, keepsRow, movePiece, moveRow, PIECE_GROUPS, PIECE_NAMES, readyOne, removeRow, setOwn, solo, STARTS, startWith, takeApart, zoneNames } from './pieces.mjs';
import { Field, Pics, Range, Seg, Toggle } from './bits.jsx';
import { Side } from './panels.jsx';
import { Pick } from './fields.jsx';
import { FOOTER_NAMES, HEADER_NAMES, move, order, partName, remove } from './studioLogic.mjs';
import { useRows } from './made.js';
import Wire from './wires.jsx';

const ICONS = { name: Store, words: Text, menu: AlignLeft, burger: Menu, search: Search, find: Search, cart: ShoppingBag, wa: MessageCircle, call: Phone, open: Clock, offer: PartyPopper, fact: Truck, btn: MousePointerClick, photo: Photo, icon: Sparkles, clock: Timer, line: Minus, space: AlignVerticalSpaceAround, big: Maximize2, address: MapPin, hours: Clock, money: Landmark, pays: CreditCard, stars: Star, photos: Grid3x3, gst: FileDigit, tagline: Type, head: PanelTop, free: Gift, lines: ListOrdered, more: Images, eta: Truck, sum: ReceiptText, saved: BadgePercent, pay: Banknote, keep: Undo2, upi: Building2,
  pics: Images, shots: GalleryVertical, title: Type, price: Tag, opts: Ruler, buy: ShoppingCart, kind: FolderOpen, rate: Star, sold: Flame, about: AlignJustify, attrs: Table2, comes: CalendarClock, ask: CircleHelp, share: Share2, said: MessageSquareQuote, like: ListChecks };
export const PieceIcon = ({ p, size = 15 }) => { const I = ICONS[p] || Smile; return <I size={size} aria-hidden="true" />; };

const TEXT = { hd: 'The bar at the top, on every page of the shop.', ft: 'The end of every page.', ct: 'Opens when a customer taps the cart.', pp: 'Opens when a customer taps a product.' };
const READY = { hd: HEADER_NAMES.slice(0, -1), ft: FOOTER_NAMES.slice(0, -1) };

/* ── choosing a piece to add ────────────────────────────────────────────── */
function Picker({ d, w, zone, onTake, onBack }) {
  const [, r, z] = zone.split(':').map(Number); const box = useRef(null); useEffect(() => { box.current?.focus(); }, []);
  return (
    <>
      <div className="st-row"><button ref={box} type="button" className="st-b" data-k="small" onClick={onBack}><ArrowLeft size={15} />Back</button><span className="st-note">It goes to: {solo(w) ? '' : `row ${r + 1}, `}{(zoneNames(w)[z] || `Column ${z + 1}`).toLowerCase()}</span></div>
      {PIECE_GROUPS[w].map(([group, list]) => (
        <div key={group} className="st-f" role="group" aria-label={group}><h3 className="st-h3">{group}</h3>
          <div className="st-take">{list.map((p) => { const may = canAddPiece(d, w, p); return <button key={p} type="button" disabled={!may} onClick={() => onTake(p)}><PieceIcon p={p} size={18} /><span>{PIECE_NAMES[p][0]}<small>{may ? PIECE_NAMES[p][1] : 'There already'}</small></span></button>; })}</div></div>
      ))}
    </>
  );
}

/* ── the rows with their places ─────────────────────────────────────────── */
function Rows({ d, w, set, sel, choose, onAdd }) {
  const { rows } = d[w]; const { chip, into } = useChips((key, zone, to) => { const r = movePiece(d, key, zone, to); if (r.d !== d) { set(r.d); choose(r.key); } }, (key) => choose(key, true));
  return rows.map((r, i) => {
    const key = `${w}:${i}`; const names = zoneNames(w, r.z.length); const why = keepsRow(d, key);
    return (
      <div key={i} className="st-board" data-on={sel === key || undefined}>
        {!solo(w) && <header><button type="button" aria-pressed={sel === key} onClick={() => choose(key, true)}>Row {i + 1}<small>{[r.on === 'ph' ? 'phone' : r.on === 'dk' ? 'computer' : '', r.full ? 'to the edges' : ''].filter(Boolean).join(', ')}</small></button>
          <button type="button" className="st-ib" aria-label={`Move row ${i + 1} up`} disabled={!i} onClick={() => { const m = moveRow(d, key, -1); set(m.d); choose(m.key); }}><ArrowUp size={15} /></button><button type="button" className="st-ib" aria-label={`Move row ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => { const m = moveRow(d, key, 1); set(m.d); choose(m.key); }}><ArrowDown size={15} /></button>
          <button type="button" className="st-ib" aria-label={`Take row ${i + 1} away`} disabled={Boolean(why)} title={why || undefined} onClick={() => { set(removeRow(d, key)); choose(''); }}><Trash2 size={15} /></button></header>}
        {r.z.map((z, j) => {
          const zone = `${key}:${j}`;
          return (
            <div key={j} className="st-zone" data-zone={zone} data-into={into(zone)} role="group" aria-label={names[j]}><span>{names[j]}</span>
              <div>{z.map((x, k) => { const at = `${zone}:${k}`; return <button key={k} type="button" className="st-chip" data-off={x.on || undefined} aria-pressed={sel === at} {...chip(at, zone, k)}><PieceIcon p={x.p} />{PIECE_NAMES[x.p][0]}</button>; })}
                <button type="button" className="st-plus" aria-label={`Add a piece: ${solo(w) ? '' : `row ${i + 1}, `}${names[j]}`} onClick={() => onAdd(zone)}><Plus size={16} /></button></div>
            </div>
          );
        })}
      </div>
    );
  });
}

/* ── the sections under a product ───────────────────────────────────────── */
function Under({ d, set, sel, choose, onMore }) {
  const rows = order(d, 'un:'); const go = (key, to) => { const r = move(d, key, to); set(r.d); choose(r.key); }; const { row, grip } = useRows(go);
  return (
    <div className="st-f" role="group" aria-label="Under the product"><h3 className="st-h3">Under the product</h3>
      {rows.length > 0 && <div className="st-list">{rows.map((r, i) => { const name = partName(d, r.key); const on = String(sel).split('/')[0] === r.key; return (
        <div key={`${r.key}${r.o.t}`} className="st-it" data-on={on || undefined} {...row(r.key, i)}><span className="st-grip" aria-hidden="true" {...grip(r.key, i)}><GripVertical size={17} /></span>
          <button type="button" aria-pressed={on} onClick={() => choose(r.key, true)}><Wire k={r.o.t} /><span>{name}</span></button>
          <button type="button" className="st-ib" aria-label={`Move ${name} up`} disabled={!i} onClick={() => go(r.key, i - 1)}><ArrowUp size={16} /></button><button type="button" className="st-ib" aria-label={`Move ${name} down`} disabled={i === rows.length - 1} onClick={() => go(r.key, i + 1)}><ArrowDown size={16} /></button>
          <button type="button" className="st-ib" aria-label={`Take ${name} away`} onClick={() => { set(remove(d, r.key)); choose('product'); }}><Trash2 size={16} /></button></div>
      ); })}</div>}
      <button type="button" className="st-b" onClick={onMore}><Plus size={16} />Add a section</button>
      <p className="st-note">A video, questions, a banner. The same under every product.</p></div>
  );
}

/* ── a panel ────────────────────────────────────────────────────────────── */
export default function BoardPanel({ w, d, set, sel, choose, items = [], item = '', onItem, onMore }) {
  const [zone, setZone] = useState(''); const on = areaOn(d, w); const { key, name: title } = AREAS[w];
  const go = (next, to = key) => { set(next); choose(to); setZone(''); };
  if (on && zone) return <Side at="panel" title="Add a piece" text={title}><Picker d={d} w={w} zone={zone} onBack={() => setZone('')} onTake={(p) => { const r = addPiece(d, zone, p); set(r.d); choose(r.key, true); setZone(''); }} /></Side>;
  const starts = <div className="st-starts" role="group" aria-label="Start with">{STARTS[w].map(([id, name, own1]) => <button key={id} type="button" onClick={() => go(startWith(d, w, id))}><Sketch rows={own1.rows} w={w} lay={own1.lay} />{name}</button>)}</div>;
  return (
    <Side at="panel" title={title} text={TEXT[w]}>
      {items.length > 1 && <Pick label="Look at it with" all={[...(items.some(([id]) => id === item) ? [] : [[item, 'A product']]), ...items.map(([id, name, note]) => [id, note ? `${name}, ${note}` : name])]} value={item} onChange={onItem} />}
      {on ? (
        <>
          <p className="st-note">Click a piece to change it. Drag it to another place.</p>
          <Rows d={d} w={w} set={set} sel={sel} choose={choose} onAdd={setZone} />
          {!solo(w) && <button type="button" className="st-b" disabled={!canAddRow(d, w)} onClick={() => { const r = addRow(d, w); set(r.d); choose(r.key, true); }}><Rows3 size={16} />{canAddRow(d, w) ? 'Add a row' : `${OWN[w].rows} rows is the most`}</button>}
          {w === 'hd' && <HeadSet d={d} set={set} />}
          {w === 'ct' && <CartSet d={d} set={set} />}{w === 'pp' && <><Under {...{ d, set, sel, choose, onMore }} /><h3 className="st-h3">The whole page</h3><PageSet d={d} set={set} /></>}
          <h3 className="st-h3">Start again with</h3>{starts}
          {!solo(w) ? <><h3 className="st-h3">Or a ready one</h3><Pics label={title} kind={key} n={3} all={READY[w]} value="" onChange={(v) => go(readyOne(d, w, v))} /></> : <button type="button" className="st-b" onClick={() => go(readyOne(d, w))}><Eraser size={16} />Back to the ordinary {w === 'ct' ? 'cart' : 'page'}</button>}
          <p className="st-note">{w === 'pp' ? 'Your pieces and the sections under the product go away then.' : 'Your pieces go away then.'} Undo brings them back.</p>
        </>
      ) : (
        <>
          {!solo(w) && <Pics label={title} kind={key} n={2} all={READY[w]} value={d[key]} onChange={(v) => go(readyOne(d, w, v))} />}
          {solo(w) && <p className="st-note">Click anything {w === 'ct' ? 'in the cart: the top, a product, the bill' : 'on the page: the photo, the name, the price, the button'}. Its settings open at the right.</p>}
          <button type="button" className="st-b" data-k="main" data-wide="" onClick={() => go(takeApart(d, w))}><Wrench size={16} />{w === 'ct' ? 'Change this cart' : w === 'pp' ? 'Change this page' : 'Take this one apart'}</button>
          <p className="st-note">{w === 'ct' ? 'Shows every piece of it in a list, and where it opens.' : w === 'pp' ? 'Shows every piece of it in a list, to move, to change and to add to.' : 'Then every piece of it can be moved, changed, taken away, and new ones added.'}</p>
          <h3 className="st-h3">Or start with</h3>{starts}
        </>
      )}
    </Side>
  );
}
function HeadSet({ d, set }) {
  const { hd } = d; const photo = Boolean(underHeader(d));
  return (
    <>
      <Field label="While the page moves"><Seg label="While the page moves" all={[['', 'All of it stays'], ...(hd.rows.length > 1 ? [['last', 'The last row stays']] : []), ['no', 'It goes away']]} value={hd.st || ''} onChange={(v) => set(setOwn(d, 'hd', { st: v }))} /></Field>
      <Toggle label="Lie over the top of the page" hint={photo ? 'Rows without a colour are see-through' : 'Works over a photo from edge to edge, and over a canvas that opens the page'} on={Boolean(hd.over)} onChange={(v) => set(setOwn(d, 'hd', { over: v }))} />
      <Toggle label="Float over the page" hint="A bar with space round it, in the corners of the buttons" on={Boolean(hd.fl)} onChange={(v) => set(setOwn(d, 'hd', { fl: v }))} />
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

function PageSet({ d, set }) {
  const { pp } = d; const put = (patch, key) => set(setOwn(d, 'pp', patch), key && `pp-${key}`);
  return (
    <>
      <Field label="On a computer"><Seg label="On a computer" all={[['', 'Photos left'], ['flip', 'Photos right'], ['one', 'Below each other'], ['rise', 'To the edges']]} value={pp.lay || ''} onChange={(v) => put({ lay: v })} /></Field>
      {pp.lay === 'rise' && <p className="st-note">The photo fills its side. On a phone the words come up over it when the customer scrolls.</p>}
      {pp.lay !== 'one' && <Range label="How wide the side with photos is" min={35} max={65} value={pp.w ?? 52} show={(v) => `${v}%`} onChange={(v) => put({ w: v }, 'w')} />}
      <Range label="Space between the pieces" min={8} max={60} value={pp.g ?? 18} onChange={(v) => put({ g: v }, 'g')} />
      <Field label="Price and button at the foot of the screen"><Seg label="Price and button at the foot of the screen" all={[['', 'On a phone'], ['all', 'Always'], ['no', 'Never']]} value={pp.bar || ''} onChange={(v) => put({ bar: v })} /></Field>
      <Field label="The line at the top"><Seg label="The line at the top" all={[['', 'Shop’s name'], ['item', 'Product’s name'], ['none', 'Only buttons']]} value={pp.tb || ''} onChange={(v) => put({ tb: v })} /></Field>
      {pp.lay !== 'one' && <Toggle label="The photos stay while the words move" hint="On a computer" on={!pp.move} onChange={(v) => put({ move: !v })} />}
      <Toggle label="Soft light from the photo" hint="The page takes a little of its colour" on={Boolean(pp.amb)} onChange={(v) => put({ amb: v })} />
      <Toggle label="Use the whole width of a wide screen" on={Boolean(pp.wide)} onChange={(v) => put({ wide: v })} />
    </>
  );
}

// A start as a small drawing: a bar for each piece, where it stands.
const WIDE = { name: 10, search: 14, menu: 12, big: 40, offer: 12, fact: 11, words: 12, photos: 40, btn: 8, pays: 9, lines: 20, more: 20, sum: 20, pay: 20, free: 20 };
function PageSketch({ z: [left, right, under], lay }) {
  const one = lay === 'one'; const lines = (list, x, y, w, max) => list.filter((p) => p.p !== 'pics').slice(0, max).map((p, i) => <rect key={`${x}${i}`} x={x} y={y + i * 3.1} width={w * ({ title: 0.9, price: 0.5, buy: 1, opts: 0.8 }[p.p] || 0.65)} height={p.p === 'buy' ? 2.6 : 1.7} rx=".8" opacity={['title', 'buy', 'price'].includes(p.p) ? 1 : 0.55} />);
  return <svg viewBox="0 0 48 34" fill="currentColor" aria-hidden="true" className="st-wire"><rect x={one ? 13 : 2} y="1" width={one ? 22 : 21} height={one ? 13 : 20} rx="1.5" opacity=".55" />{lines(left, 2, 23, 18, 1)}{lines(right, one ? 13 : 26, one ? 16 : 2, one ? 22 : 20, 6)}{!one && under.length > 0 && [0, 1, 2, 3].map((i) => <rect key={i} x={2 + i * 11.3} y="26" width="10" height="7" rx="1" opacity=".35" />)}</svg>;
}
function Sketch({ rows, w, lay }) {
  const all = w === 'ct' ? rows[0].z.map((z) => ({ z: [z] })) : rows; let y = 1; const bars = []; if (w === 'pp') return <PageSketch z={rows[0].z} lay={lay} />;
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
