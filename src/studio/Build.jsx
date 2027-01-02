// The left side while the team builds something itself: a section with columns, a free
// canvas or a popup. What can be added, and everything that is in it, in its order.
import { useEffect, useRef, useState } from 'react';
import { AlignVerticalSpaceAround, ArrowDown, ArrowLeft, ArrowUp, Circle, Clock, GripVertical, Heading, Image as Photo, List, Lock, LockOpen, MapPin, Minus, Monitor, MousePointerClick, Plus, ShoppingBag, Smartphone, Smile, Star, Store, Text, Ticket, Timer, Trash2, Video, WandSparkles } from 'lucide-react';
import { BLOCKS } from '../looks/blocks.mjs';
import { addBlock, addRow, arrange, at, BLOCK_GROUPS, BLOCK_NAMES, blocksIn, builtOf, canAddBlock, canAddRow, homeOf, LAYOUTS, moveBlock, moveRow, placeIn, removeRow, setBlock, setThing, thingAt } from './build.mjs';
import { COL_STARTS, FREE_STARTS, POP_STARTS, popFrom, sectionFrom } from './starts.mjs';
import { useChips, useRows } from './made.js';
import { Side } from './panels.jsx';
import { LayoutWire, StartWire } from './wires.jsx';

const ICONS = { head: Heading, text: Text, list: List, icon: Smile, btn: MousePointerClick, photo: Photo, shape: Circle, product: ShoppingBag, video: Video, clock: Timer, code: Ticket, stars: Star, open: Store, hours: Clock, address: MapPin, line: Minus, space: AlignVerticalSpaceAround };
export const BlockIcon = ({ p, size = 15 }) => { const I = ICONS[p]; return <I size={size} aria-hidden="true" />; };

/** What to start with. of(x): the thing to draw. */
export const Starts = ({ all, label = 'Start with', onTake }) => <div className="st-starts" role="group" aria-label={label}>{all.map(([id, name, o]) => <button key={id} type="button" onClick={() => onTake(id)}><StartWire of={o} />{name}</button>)}</div>;

/* ── what can be added ──────────────────────────────────────────────────── */
function Picker({ d, home, onTake, big }) {
  const where = placeIn(d, home); const may = (list) => list.filter((p) => BLOCKS[p].in.includes(where));
  const draw = (list) => list.map((p) => <button key={p} type="button" disabled={!canAddBlock(d, home, p)} title={BLOCK_NAMES[p][1]} onClick={() => onTake(p)}><BlockIcon p={p} size={18} /><span>{BLOCK_NAMES[p][0]}{big && <small>{BLOCK_NAMES[p][1]}</small>}</span></button>);
  if (!big) return <div className="st-tools" role="group" aria-label="Add">{draw(may(BLOCK_GROUPS.flatMap(([, list]) => list)))}</div>;
  return BLOCK_GROUPS.map(([group, list]) => may(list).length > 0 && <div key={group} className="st-f" role="group" aria-label={group}><h3 className="st-h3">{group}</h3><div className="st-take">{draw(may(list))}</div></div>);
}
const short = (x) => { const t = (x.t || x.x || '').split('\n')[0]; return t.length > 26 ? `${t.slice(0, 25)}…` : t; };

/* ── rows with columns ──────────────────────────────────────────────────── */
function RowsOf({ d, set, sel, choose, head, onAdd }) {
  const go = (r) => { if (r.d !== d) { set(r.d); choose(r.key); } }; const { chip, into } = useChips((key, zone, to) => go(moveBlock(d, key, zone, to)), (key) => choose(key, true));
  const { rows } = thingAt(d, head);
  return rows.map((r, i) => { const key = `${head}/${i}`; return (
    <div key={i} className="st-board" data-on={sel === key || undefined}>
      <header><button type="button" aria-pressed={sel === key} onClick={() => choose(key, true)}>Row {i + 1}<small>{r.c.length === 1 ? 'one column' : `${r.c.length} columns`}</small></button>
        <button type="button" className="st-ib" aria-label={`Move row ${i + 1} up`} disabled={!i} onClick={() => go(moveRow(d, key, -1))}><ArrowUp size={15} /></button><button type="button" className="st-ib" aria-label={`Move row ${i + 1} down`} disabled={i === rows.length - 1} onClick={() => go(moveRow(d, key, 1))}><ArrowDown size={15} /></button>
        <button type="button" className="st-ib" aria-label={`Take row ${i + 1} away`} disabled={rows.length < 2} onClick={() => { set(removeRow(d, key)); choose(head); }}><Trash2 size={15} /></button></header>
      {r.c.map((c, j) => { const zone = `${key}.${j}`; return (
        <div key={j} className="st-zone" data-zone={zone} data-into={into(zone)} data-on={sel === zone || undefined} role="group" aria-label={`Column ${j + 1}`}><button type="button" aria-pressed={sel === zone} onClick={() => choose(zone, true)}>Column {j + 1}{c.on ? `, only on a ${c.on === 'ph' ? 'phone' : 'computer'}` : ''}</button>
          <div>{c.bl.map((x, k) => { const me = `${zone}.${k}`; return <button key={k} type="button" className="st-chip" data-off={x.on || undefined} aria-pressed={sel === me} title={short(x) || undefined} {...chip(me, zone, k)}><BlockIcon p={x.p} />{BLOCK_NAMES[x.p][0]}</button>; })}
            <button type="button" className="st-plus" aria-label={`Add a block: row ${i + 1}, column ${j + 1}`} onClick={() => onAdd(zone)}><Plus size={16} /></button></div></div>
      ); })}
    </div>
  ); });
}
/* ── what lies on a canvas (the front one first), or stands in a popup ──── */
function Layers({ d, set, sel, choose, head, free }) {
  const list = blocksIn(d, head); const n = list.length; const order = list.map((x, i) => [x, i]); if (free) order.reverse(); const go = (r) => { set(r.d); choose(r.key); };
  // The place in the list of blocks for a row of this screen: on a canvas the first row is the last block.
  const to = (key, row) => { const from = at(key).path[0]; const want = free ? n - 1 - row : row; go(moveBlock(d, key, head, want > from ? want + 1 : want)); }; const { row, grip } = useRows(to);
  return <div className="st-list">{order.map(([x, i], k) => { const key = `${head}/${i}`; const name = BLOCK_NAMES[x.p][0]; return (
    <div key={key} className="st-it" data-on={sel === key || undefined} {...row(key, k)}><span className="st-grip" aria-hidden="true" {...grip(key, k)}><GripVertical size={17} /></span>
      <button type="button" aria-pressed={sel === key} onClick={() => choose(key, true)}><BlockIcon p={x.p} size={17} /><span className="st-cut">{short(x) || name}{x.on && <small>Only on a {x.on === 'ph' ? 'phone' : 'computer'}</small>}</span></button>
      {free && <button type="button" className="st-ib" aria-label={x.lock ? `Let ${name} move` : `Hold ${name} where it is`} title={x.lock ? 'It is held' : 'Hold it'} aria-pressed={Boolean(x.lock)} onClick={() => set(setBlock(d, key, { lock: !x.lock }))}>{x.lock ? <Lock size={15} /> : <LockOpen size={15} style={{ opacity: 0.5 }} />}</button>}
      <button type="button" className="st-ib" aria-label={free ? `${name}: in front of the next` : `Move ${name} up`} disabled={k === 0} onClick={() => to(key, k - 1)}><ArrowUp size={16} /></button><button type="button" className="st-ib" aria-label={free ? `${name}: behind the next` : `Move ${name} down`} disabled={k === n - 1} onClick={() => to(key, k + 1)}><ArrowDown size={16} /></button></div>
  ); })}</div>;
}

/* ── the panel ──────────────────────────────────────────────────────────── */
export default function BuildPanel({ d, set, sel, choose, back, onBack }) {
  const [into, setInto] = useState(''); const [again, setAgain] = useState(false); const top = useRef(null); const head = builtOf(d, sel); const o = thingAt(d, head); const pop = at(head).in === 'po'; const free = !pop && o.t === 'free';
  useEffect(() => { if (into) top.current?.focus(); }, [into]);
  const add = (home, p) => { const from = homeOf(d, sel) === home ? sel : home; const r = addBlock(d, from, p); if (r.d !== d) { set(r.d); choose(r.key, true); } setInto(''); };
  const title = pop ? 'A popup' : free ? 'Free canvas' : 'Rows and columns'; const empty = pop ? !o.bl.length : free ? !o.th.length : o.rows.every((r) => r.c.every((c) => !c.bl.length && !c.src));
  if (into) return <Side at="panel" title="Add a block" text={`Row ${at(into).path[0] + 1}, column ${at(into).path[1] + 1}`}><button ref={top} type="button" className="st-b" data-k="small" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={() => setInto('')}><ArrowLeft size={15} />Back</button><Picker d={d} home={into} big onTake={(p) => add(into, p)} /></Side>;
  const begin = (id) => { if (pop) { const { name, when, s, again: days, from, to, yr } = o; const old = Object.fromEntries(Object.entries({ name, when, s, again: days, from, to, yr }).filter(([, v]) => v !== undefined)); set({ ...d, po: d.po.map((x, i) => (i === at(head).i ? { ...popFrom(id), ...(empty ? {} : old) } : x)) }); } else { const { rows, h, ph, th, ...fresh } = sectionFrom(o.t, id); delete fresh.t; set(setThing(d, head, { ...fresh, ...(free ? { h, ph, th } : { rows }) })); } choose(head, true); setAgain(false); };
  const starts = <Starts all={(pop ? POP_STARTS : free ? FREE_STARTS : COL_STARTS).filter(([k]) => k !== 'empty')} onTake={begin} />;
  return (
    <Side at="panel" title={title} text={pop ? 'Opens over the page. It is open here while you work on it.' : free ? 'Drag things on the page, pull their corners, type with a double click.' : 'Every column takes its own blocks.'}>
      {back && <button type="button" className="st-b" data-k="small" style={{ alignSelf: 'flex-start' }} onClick={onBack}><ArrowLeft size={15} />{back}</button>}
      {empty && <><h3 className="st-h3">Start with</h3>{starts}</>}
      {(pop || free) && <><h3 className="st-h3">{empty ? 'Or add one by one' : 'Add'}</h3><Picker d={d} home={head} onTake={(p) => add(head, p)} /></>}
      {free && !empty && <><h3 className="st-h3">On it, the front one first</h3><Layers {...{ d, set, sel, choose, head, free }} /><button type="button" className="st-b" onClick={() => set(arrange(d, head))}><WandSparkles size={16} />Arrange the phone for me</button><p className="st-note"><Monitor size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> and <Smartphone size={14} style={{ display: 'inline', verticalAlign: '-2px' }} /> have their own places. This makes the phone from the computer; you can still move each thing there.</p></>}
      {pop && !empty && <><h3 className="st-h3">In it</h3><Layers {...{ d, set, sel, choose, head }} /></>}
      {!pop && !free && <><h3 className="st-h3">{empty ? 'Or fill it yourself' : 'In it'}</h3><RowsOf {...{ d, set, sel, choose, head }} onAdd={setInto} />
        {canAddRow(d, head) && <div className="st-f" role="group" aria-label="Add a row"><span aria-hidden="true">Add a row</span><div className="st-lays">{LAYOUTS.map((ws) => <button key={ws.join()} type="button" aria-label={`${ws.length} ${ws.length === 1 ? 'column' : 'columns'}, ${ws.join(' to ')}`} onClick={() => { const r = addRow(d, head, [...ws]); set(r.d); choose(r.key, true); }}><LayoutWire ws={ws} /></button>)}</div></div>}</>}
      {!empty && (again ? <><h3 className="st-h3">Start again with</h3>{starts}<p className="st-note">What is in it goes away then. Undo brings it back.</p></> : <button type="button" className="st-b" data-k="small" style={{ alignSelf: 'flex-start' }} onClick={() => setAgain(true)}>Start again with a ready one</button>)}
    </Side>
  );
}
