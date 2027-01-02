// The right side for what the team builds itself: a block, a column, a row, a popup or
// a banner. Every setting that is not touched stays as the theme says.
import { useContext, useState } from 'react';
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Expand, Trash2 } from 'lucide-react';
import { BLOCKS, onPhone, WIDE } from '../looks/blocks.mjs';
import { align, askFor, at, blockAt, BLOCK_NAMES, builtName, canAsk, colAt, copyBlock, copyRow, copyThing, highOf, homeOf, isFree, LAYOUTS, moveCol, moveRow, removeBlock, removeCol, removeRow, removeThing, rowAt, setBlock, setCol, setLayout, setPlace, setRow, setThing, stepBlock, thingAt, toBack, toFront, upFrom, whatIs } from './build.mjs';
import { headFont, TONE_NAMES } from './studioLogic.mjs';
import { LayoutWire } from './wires.jsx';
import { Made } from './made.js';
import { Colour, Field, Num, Range, Seg, Toggle, Words } from './bits.jsx';
import { Side } from './panels.jsx';
import { DaysFold, Fold, GoTo, IconField, OnField, PaintField, PhotoField, Pick, Size, VideosField } from './fields.jsx';

const ALIGNS = [['', 'As around it'], ['left', 'Left'], ['center', 'Middle'], ['right', 'Right']];
const SHADOWS = [['', 'None'], ['soft', 'Soft'], ['deep', 'Deep'], ['hard', 'Hard']];
const MOVES = [['', 'Stands still'], ['fade', 'Comes slowly'], ['up', 'Comes from below'], ['left', 'From the left'], ['right', 'From the right'], ['zoom', 'Grows'], ['float', 'Floats, always'], ['turn', 'Turns, always']];
const KINDS = {
  btn: [['', 'Full'], ['line', 'Outline'], ['word', 'Words'], ['green', 'WhatsApp green'], ['wide', 'As wide as it can']], photo: [['', 'Corners of the theme'], ['circle', 'Circle'], ['arch', 'Arch'], ['blob', 'Pebble'], ['slant', 'Slant'], ['none', 'Straight']],
  shape: [['box', 'Box'], ['circle', 'Circle'], ['ring', 'Ring'], ['line', 'Line'], ['arch', 'Arch'], ['blob', 'Pebble'], ['star', 'Star'], ['burst', 'Sun'], ['tri', 'Triangle'], ['wave', 'Wave'], ['dots', 'Dots']], product: [['', 'Photo above'], ['row', 'Photo beside'], ['tag', 'Only name and price']], clock: [['', 'Boxes'], ['line', 'One line']],
};
const Up = ({ children, onClick }) => <button type="button" className="st-b" data-k="small" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={onClick}><ArrowLeft size={15} />{children}</button>;
// Computer or phone: what was looked at last stays for the next thing.
let last = 'd';

/* ── settings that several things share ─────────────────────────────────── */
function Box({ x, put, corner = 12, pad = 0, col = 'Colour behind it' }) {
  return (
    <Fold title="Colour and edge">
      <PaintField label={col} none="None" value={x.f} onChange={(v) => put({ f: v }, 'f')} />
      <Size label="Space inside" max={120} usual={pad} value={x.pd} onChange={(v) => put({ pd: v }, 'pd')} /><Size label="Corners" max={200} usual={corner} value={x.rd} onChange={(v) => put({ rd: v }, 'rd')} />
      <Size label="Edge" max={20} step={1} usual={0} value={x.bd} onChange={(v) => put({ bd: v || undefined, ...(v ? {} : { bc: undefined }) }, 'bd')} />{x.bd > 0 && <PaintField label="Colour of the edge" none="As the words" value={x.bc} onChange={(v) => put({ bc: v }, 'bc')} />}
      <Field label="Shadow"><Seg label="Shadow" all={SHADOWS} value={x.sd || ''} onChange={(v) => put({ sd: v })} /></Field>
    </Fold>
  );
}
function Letters({ x, put }) {
  const fh = useContext(Made).fh; const ws = x.ff === 't' || (x.p !== 'head' && !x.ff) ? [400, 500, 600, 700] : headFont(fh)?.ws || [400, 500, 600, 700]; const usual = { head: 31, icon: 38 }[x.p] || 16;
  return (
    <Fold title="Letters">
      <Size label="Size" min={10} max={260} step={1} usual={usual} value={x.fs} onChange={(v) => put({ fs: v }, 'fs')} /><Size label="Size on a phone" min={10} max={160} step={1} usual={x.fs ? onPhone(x.fs) : x.p === 'head' ? 23 : usual} value={x.pf} onChange={(v) => put({ pf: v }, 'pf')} />
      <PaintField label="Colour" value={x.c} onChange={(v) => put({ c: v }, 'c')} />
      <Field label="Where the words stand"><Seg label="Where the words stand" all={ALIGNS} value={x.al || ''} onChange={(v) => put({ al: v })} /></Field>
      <Field label="Kind of letters"><Seg label="Kind of letters" all={[['', 'Normal'], ['h', 'Of the headings'], ['t', 'Of the text']]} value={x.ff || ''} onChange={(v) => put({ ff: v, fw: undefined })} /></Field>
      {ws.length > 1 && <Pick label="How heavy" all={[['', 'Normal'], ...ws.map((w) => [String(w), { 400: 'Thin', 500: 'Medium', 600: 'Firm', 700: 'Bold', 800: 'Heavy' }[w]])]} value={String(x.fw || '')} onChange={(v) => put({ fw: Number(v) || undefined })} />}
      <div className="st-two"><Toggle label="Capitals" on={Boolean(x.up)} onChange={(v) => put({ up: v })} /><Toggle label="Slanted" on={Boolean(x.it)} onChange={(v) => put({ it: v })} /></div>
      <Size label="Space between lines" min={0.8} max={2.4} step={0.05} usual={x.p === 'head' ? 1.12 : 1.55} value={x.lh} show={(v) => v.toFixed(2)} onChange={(v) => put({ lh: v }, 'lh')} /><Size label="Space between letters" min={-0.08} max={0.5} step={0.01} usual={0} value={x.ls} show={(v) => `${Math.round(v * 100)}%`} onChange={(v) => put({ ls: v || undefined }, 'ls')} />
    </Fold>
  );
}
/** The owner of the shop writes or chooses this, and what they are asked. */
function Asks({ d, set, sel, x, what }) {
  return <Fold title="Filled in by the owner"><Toggle label="The owner fills this in" hint="Yours stays until they do" on={Boolean(x.ask)} onChange={(v) => set(askFor(d, sel, v ? what : ''))} />{x.ask && <Words label="What they are asked for" value={x.ask} max={60} onChange={(v) => set(askFor(d, sel, v || ' '), `${sel}-ask`)} />}</Fold>;
}

/* ── what a block is ────────────────────────────────────────────────────── */
function What({ x, put }) {
  const { kind } = useContext(Made); const thing = { service: 'service', hotel: 'room' }[kind] || 'product';
  const kinds = KINDS[x.p]; const seg = kinds && <Field label={x.p === 'shape' ? 'Which shape' : x.p === 'photo' ? 'Cut of the photo' : 'Looks like'}><Seg label="Looks like" all={kinds} value={x.k || (x.p === 'shape' ? 'box' : '')} onChange={(v) => put({ k: v })} /></Field>; const icon = (none) => <IconField none={none} value={x.i} onChange={(v) => put({ i: v })} />;
  return (
    <Fold title="What it is">
      {x.p === 'head' && <Words label="The words" rows={2} value={x.t || ''} max={140} onChange={(v) => put({ t: v }, 't')} />}
      {x.p === 'text' && <Words label="The words" rows={6} value={x.x || ''} max={700} onChange={(v) => put({ x: v }, 'x')} />}
      {x.p === 'list' && <><Words label="One thing in each line" rows={5} value={x.x || ''} max={500} onChange={(v) => put({ x: v }, 'x')} />{icon('Ticks')}</>}
      {x.p === 'icon' && <>{icon()}<Words label="Words beside it" hint="if you like" value={x.t || ''} max={60} onChange={(v) => put({ t: v }, 't')} /></>}
      {x.p === 'btn' && <><Words label="Words on it" value={x.t || ''} max={28} placeholder="Says by itself where it goes" onChange={(v) => put({ t: v }, 't')} /><GoTo value={x.to || ''} onChange={(v) => put({ to: v })} />{seg}</>}
      {x.p === 'photo' && <><PhotoField label="Which photo" value={x.src || 'cover'} onChange={(v) => put({ src: v })} />{seg}<Pick label="Shape" all={[['', 'As it is'], ['1/1', 'Square'], ['4/5', 'Tall'], ['3/4', 'Taller'], ['4/3', 'Wide'], ['16/9', 'Very wide'], ['21/9', 'A strip']]} value={x.ra || ''} onChange={(v) => put({ ra: v })} /><Toggle label="Show all of it" hint="Nothing is cut off" on={Boolean(x.fit)} onChange={(v) => put({ fit: v })} />
        <GoTo label="A tap on it goes" none={x.go ? `Opens the ${thing} on it` : 'Nowhere'} value={x.to || '-'} onChange={(v) => put({ to: v === '-' ? '' : v, go: undefined })} />{!x.to && /^p\d/.test(x.src || '') && <Toggle label={`Open the ${thing} with a tap`} on={Boolean(x.go)} onChange={(v) => put({ go: v })} />}</>}
      {x.p === 'shape' && <>{seg}<PaintField label="Colour" none="Main" value={x.f} onChange={(v) => put({ f: v }, 'f')} /></>}
      {x.p === 'product' && <><Pick label={`Which ${thing}`} all={[...(kind === 'product' ? [['best', 'The one that sells most'], ['save', 'The one with the biggest saving']] : []), ...Array.from({ length: 12 }, (_, i) => [`p${i + 1}`, `The ${i + 1}${['st', 'nd', 'rd'][i] || 'th'} with a photo`])]} value={x.q || 'p1'} onChange={(v) => put({ q: v })} />{seg}</>}
      {x.p === 'video' && <VideosField value={x.v ? [x.v] : []} max={1} onChange={(v) => put({ v: v[0] })} />}
      {x.p === 'clock' && <><Pick label="Until when" all={[['', 'The end of the shop’s own sale'], ['day', 'A day you choose']]} value={x.un ? 'day' : ''} onChange={(v) => put({ un: v ? `${new Date().getFullYear()}-12-31` : '' })} />{x.un && <div className="st-f"><label htmlFor="st-un">The last day</label><input id="st-un" type="date" value={x.un} onChange={(e) => e.target.value && put({ un: e.target.value })} /></div>}{seg}<p className="st-note">When the time is over it goes away by itself.</p></>}
      {x.p === 'space' && <Range label="How high" min={4} max={200} step={4} value={x.n || 24} onChange={(v) => put({ n: v }, 'n')} />}
      {x.p === 'code' && <p className="st-note">It shows the first code of the shop that works today. A shop without one does not show it.</p>}{x.p === 'stars' && <p className="st-note">Only real reviews count. A shop without any does not show it.</p>}{['open', 'hours', 'address'].includes(x.p) && <p className="st-note">It comes from the shop’s own settings.</p>}{x.p === 'line' && <PaintField label="Colour" value={x.c} onChange={(v) => put({ c: v }, 'c')} />}
    </Fold>
  );
}

/* ── where it stands on a canvas ────────────────────────────────────────── */
const ALIGN = [['left', 'At the left', AlignStartVertical], ['middle', 'In the middle', AlignCenterVertical], ['right', 'At the right', AlignEndVertical], ['top', 'At the top', AlignStartHorizontal], ['centre', 'Half way down', AlignCenterHorizontal], ['bottom', 'At the foot', AlignEndHorizontal], ['fill', 'Over all of it', Expand]];
function OnCanvas({ d, set, sel, x, put, choose }) {
  const [w, setW] = useState(last); const which = w; const turn = (v) => { last = v; setW(v); }; const box = x[which]; const all = (i, v) => { const b = [...box]; b[i] = v; set(setPlace(d, sel, which, b), `${sel}-${which}${i}`); }; const wide = WIDE[which];
  const go = (r) => { set(r.d); choose(r.key); };
  return (
    <Fold title="Place and size">
      <Seg label="On which screen" all={[['d', 'Computer'], ['m', 'Phone']]} value={which} onChange={turn} />
      <div className="st-two"><Num label="From the left" min={-wide} max={wide * 2} value={box[0]} onChange={(v) => all(0, v)} /><Num label="From the top" min={-2000} max={6000} value={box[1]} onChange={(v) => all(1, v)} /><Num label="Wide" min={8} max={wide * 3} value={box[2]} onChange={(v) => all(2, v)} /><Num label="High" min={0} max={4000} value={box[3]} onChange={(v) => all(3, v)} /></div>
      {box[3] > 0 ? <button type="button" className="st-b" data-k="small" style={{ justifySelf: 'start' }} onClick={() => all(3, 0)}>As high as what is in it</button> : <p className="st-note">0 is as high as what is in it, now about {highOf(x, which === 'm')}.</p>}
      <div className="st-tools7" role="group" aria-label="Put it">{ALIGN.map(([k, label, I]) => <button key={k} type="button" className="st-ib" aria-label={label} title={label} onClick={() => set(align(d, sel, which, k))}><I size={17} /></button>)}</div>
      <Size label="Turned" min={-180} max={180} step={1} usual={0} value={x.r} show={(v) => `${v}°`} onChange={(v) => put({ r: v || undefined }, 'r')} />
      <div className="st-two"><button type="button" className="st-b" data-k="small" onClick={() => go(toFront(d, sel))}>To the front</button><button type="button" className="st-b" data-k="small" onClick={() => go(toBack(d, sel))}>To the back</button></div>
      <Toggle label="Hold it where it is" hint="It cannot be dragged by accident" on={Boolean(x.lock)} onChange={(v) => put({ lock: v })} />
    </Fold>
  );
}

function Block({ d, set, sel, choose }) {
  const x = blockAt(d, sel); const may = BLOCKS[x.p]; const free = isFree(d, sel); const put = (patch, key) => set(setBlock(d, sel, patch), key && `${sel}-${key}`); const go = (r) => { if (r) { set(r.d); choose(r.key, true); } }; const before = !free && stepBlock(d, sel, -1), after = !free && stepBlock(d, sel, 1); const copy = copyBlock(d, sel);
  return (
    <>
      <What x={x} put={put} />
      {canAsk(x.p) && <Asks d={d} set={set} sel={sel} x={x} what={BLOCK_NAMES[x.p][0]} />}
      {may.w && <Letters x={x} put={put} />}
      {free && <OnCanvas {...{ d, set, sel, x, put, choose }} />}
      {!['line', 'space', 'shape', 'code', 'clock'].includes(x.p) && <Box x={x} put={put} corner={12} col={x.p === 'btn' ? 'Colour of the button' : undefined} />}
      {x.p === 'shape' && <Fold title="Edge and shadow"><Size label="Edge" max={20} step={1} usual={x.k === 'ring' ? 6 : 0} value={x.bd} onChange={(v) => put({ bd: v || undefined }, 'bd')} />{x.bd > 0 && x.k !== 'ring' && <PaintField label="Colour of the edge" none="As the words" value={x.bc} onChange={(v) => put({ bc: v }, 'bc')} />}{(!x.k || x.k === 'box') && <Size label="Corners" max={300} usual={0} value={x.rd} onChange={(v) => put({ rd: v }, 'rd')} />}<Field label="Shadow"><Seg label="Shadow" all={SHADOWS} value={x.sd || ''} onChange={(v) => put({ sd: v })} /></Field></Fold>}
      <Fold title="How it shows">
        {!free && !may.w && x.p !== 'space' && <Field label="Where it stands"><Seg label="Where it stands" all={ALIGNS} value={x.al || ''} onChange={(v) => put({ al: v })} /></Field>}
        {!free && !['space', 'btn'].includes(x.p) && <Size label="How wide, on a computer" min={10} max={100} step={5} usual={100} value={x.wd} show={(v) => `${v}%`} onChange={(v) => put({ wd: v === 100 ? undefined : v }, 'wd')} />}
        {x.p !== 'space' && <><Pick label="Movement" all={MOVES} value={x.an || ''} onChange={(v) => put({ an: v })} /><Size label="See-through" min={5} max={100} step={5} usual={100} value={x.op} show={(v) => `${v}%`} onChange={(v) => put({ op: v === 100 ? undefined : v }, 'op')} /></>}
        <OnField value={x.on} onChange={(v) => put({ on: v })} />
      </Fold>
      {!free && <div className="st-two"><button type="button" className="st-b" disabled={!before} onClick={() => go(before)}><ArrowUp size={16} />Before</button><button type="button" className="st-b" disabled={!after} onClick={() => go(after)}><ArrowDown size={16} />After</button></div>}
      <div className="st-two"><button type="button" className="st-b" disabled={copy.d === d} onClick={() => go(copy)}><Copy size={16} />Copy</button><button type="button" className="st-b" data-k="bad" onClick={() => { const up = homeOf(d, sel); set(removeBlock(d, sel)); choose(up); }}><Trash2 size={16} />Take away</button></div>
    </>
  );
}

function Column({ d, set, sel, choose }) {
  const c = colAt(d, sel); const put = (patch, key) => set(setCol(d, sel, patch), key && `${sel}-${key}`); const row = rowAt(d, sel); const j = at(sel).path[1]; const go = (r) => { set(r.d); choose(r.key); };
  return (
    <>
      <Fold title="Size and place">
        {row.c.length > 1 && <Range label="How wide, next to the others" min={1} max={12} value={c.w} onChange={(v) => put({ w: v }, 'w')} />}<Size label="Least height" max={900} step={20} usual={0} value={c.mh} onChange={(v) => put({ mh: v || undefined }, 'mh')} />
        <Field label="What is in it stands"><Seg label="What is in it stands" all={[['', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom'], ['even', 'Spread']]} value={c.va || ''} onChange={(v) => put({ va: v })} /></Field>
        <Field label="Where the words stand"><Seg label="Where the words stand" all={ALIGNS} value={c.al || ''} onChange={(v) => put({ al: v })} /></Field><Size label="Space between blocks" max={80} step={2} usual={14} value={c.g} onChange={(v) => put({ g: v }, 'g')} />
      </Fold>
      <Box x={c} put={put} pad={c.f || c.src ? 26 : 0} />
      <Fold title="Photo behind it"><PhotoField label="Photo" none="None" value={c.src} onChange={(v) => put({ src: v, ...(v ? {} : { dk: undefined }) })} />{c.src && <Range label="How dark over it" min={0} max={90} step={5} value={c.dk ?? 40} show={(v) => `${v}%`} onChange={(v) => put({ dk: v }, 'dk')} />}</Fold>
      <Fold title="Place on the page"><OnField value={c.on} onChange={(v) => put({ on: v })} />
        {row.c.length > 1 && <><div className="st-two"><button type="button" className="st-b" disabled={!j} onClick={() => go(moveCol(d, sel, -1))}><ArrowLeft size={16} />Before</button><button type="button" className="st-b" disabled={j === row.c.length - 1} onClick={() => go(moveCol(d, sel, 1))}>After<ArrowRight size={16} /></button></div><button type="button" className="st-b" data-k="bad" onClick={() => { const up = upFrom(d, sel); set(removeCol(d, sel)); choose(up); }}><Trash2 size={16} />Take the column away</button></>}</Fold>
    </>
  );
}
function Row({ d, set, sel, choose }) {
  const r = rowAt(d, sel); const put = (patch, key) => set(setRow(d, sel, patch), key && `${sel}-${key}`); const i = at(sel).path[0]; const n = thingAt(d, sel).rows.length; const now = r.c.map((c) => c.w).join(); const go = (x) => { set(x.d); choose(x.key, true); }; const copy = copyRow(d, sel);
  return (
    <>
      <Field label="Columns"><div className="st-lays">{LAYOUTS.map((ws) => <button key={ws.join()} type="button" aria-pressed={now === ws.join()} aria-label={`${ws.length} ${ws.length === 1 ? 'column' : 'columns'}, ${ws.join(' to ')}`} onClick={() => set(setLayout(d, sel, [...ws]))}><LayoutWire ws={ws} /></button>)}</div></Field>
      {r.c.length > 1 && r.c.map((c, j) => <Range key={j} label={`Column ${j + 1}, how wide`} min={1} max={12} value={c.w} onChange={(v) => set(setCol(d, `${sel}.${j}`, { w: v }), `${sel}.${j}-w`)} />)}
      <Size label="Space between columns" max={120} step={2} usual={24} value={r.g} onChange={(v) => put({ g: v }, 'g')} />
      {r.c.length > 1 && <Pick label="On a phone" all={[['', 'Under each other'], ['back', 'Under each other, the last one first'], ['two', 'Two in a row'], ['keep', 'As on a computer'], ['swipe', 'To swipe']]} value={r.ph || ''} onChange={(v) => put({ ph: v })} />}
      <div className="st-two"><button type="button" className="st-b" disabled={!i} onClick={() => go(moveRow(d, sel, -1))}><ArrowUp size={16} />Up</button><button type="button" className="st-b" disabled={i === n - 1} onClick={() => go(moveRow(d, sel, 1))}><ArrowDown size={16} />Down</button>
        <button type="button" className="st-b" disabled={copy.d === d} onClick={() => go(copy)}><Copy size={16} />Copy</button><button type="button" className="st-b" data-k="bad" disabled={n < 2} onClick={() => { const up = upFrom(d, sel); set(removeRow(d, sel)); choose(up); }}><Trash2 size={16} />Take away</button></div>
    </>
  );
}

/** One of the theme's tones, or a colour of its own. */
function Tone({ o, put }) { const { c } = useContext(Made); const first = TONE_NAMES.slice(1); return <div className="st-f" role="group" aria-label="Colour"><span aria-hidden="true">Colour</span><Seg label="Colour" all={[['', 'Normal'], ...first, ['own', 'Its own']]} value={o.col ? 'own' : o.tone || ''} onChange={(v) => put(v === 'own' ? { col: c?.br || '#7a5230', tone: undefined } : { tone: v, col: undefined })} />{o.col && <Colour name="Its own colour" hint="The words choose black or white by themselves" value={o.col} onChange={(v) => put({ col: v }, 'col')} />}</div>; }
function End({ d, set, sel, choose, word }) { const copy = d.wid ? null : copyThing(d, sel); return d.wid ? null : <div className="st-two"><button type="button" className="st-b" disabled={copy.d === d} onClick={() => { set(copy.d); choose(copy.key, true); }}><Copy size={16} />Copy</button><button type="button" className="st-b" data-k="bad" onClick={() => { set(removeThing(d, sel)); choose(''); }}><Trash2 size={16} />{word}</button></div>; }

function Popup({ d, set, sel, choose }) {
  const o = thingAt(d, sel); const put = (patch, key) => set(setThing(d, sel, patch), key && `${sel}-${key}`); const tap = o.when === 'tap';
  return (
    <>
      <Fold title="When it opens">
        <Pick label="It opens" all={[['', 'After some seconds'], ['half', 'Half way down the page'], ['leave', 'When somebody wants to leave'], ['tap', 'With a button at the side']]} value={o.when || ''} onChange={(v) => put({ when: v })} />
        {!o.when && <Range label="After how long" min={0} max={60} value={Math.min(60, o.s ?? 6)} show={(v) => (v ? `${v} sec` : 'At once')} onChange={(v) => put({ s: v }, 's')} />}
        {tap ? <><Words label="Words on the button" value={o.bt || ''} max={24} placeholder="Open" onChange={(v) => put({ bt: v }, 'bt')} /><IconField none="None" value={o.i} onChange={(v) => put({ i: v })} /><Field label="The button stands"><Seg label="The button stands" all={[['', 'At the right'], ['left', 'At the left']]} value={o.side || ''} onChange={(v) => put({ side: v })} /></Field></>
          : <Range label="Who closed it sees it again" min={0} max={30} value={Math.min(30, o.again ?? 7)} show={(v) => (v === 0 ? 'Each time' : v === 1 ? 'Next day' : `${v} days`)} onChange={(v) => put({ again: v }, 'again')} />}
        {!tap && <p className="st-note">It waits while somebody is in the cart or looks at a product.</p>}
      </Fold>
      <DaysFold o={o} put={put} word="It opens" />
      <Fold title="Size and place">
        <Pick label="It stands" all={[['', 'In the middle'], ['bottom', 'At the foot'], ['corner', 'Small, in the corner'], ['left', 'At the left, high as the screen'], ['full', 'Over the whole screen']]} value={o.at || ''} onChange={(v) => put({ at: v })} />
        {o.at !== 'full' && <Size label="How wide" min={260} max={960} step={10} usual={460} value={o.w} onChange={(v) => put({ w: v }, 'w')} />}<Size label="Space inside" max={100} usual={28} value={o.pd} onChange={(v) => put({ pd: v }, 'pd')} /><Size label="Space between blocks" max={60} step={2} usual={14} value={o.g} onChange={(v) => put({ g: v }, 'g')} /><Size label="Corners" max={60} usual={18} value={o.rd} onChange={(v) => put({ rd: v }, 'rd')} />
        <Field label="Where the words stand"><Seg label="Where the words stand" all={[['', 'Left'], ['center', 'Middle'], ['right', 'Right']]} value={o.al || ''} onChange={(v) => put({ al: v })} /></Field>
      </Fold>
      <Fold title="Colour and photo">
        {!(o.src && o.sp === 'behind') && <Tone o={o} put={put} />}<PhotoField label="Photo" none="None" value={o.src} onChange={(v) => put({ src: v, sp: v ? o.sp || 'top' : undefined, ...(v ? {} : { dk: undefined }) })} />
        {o.src && <Field label="Where the photo is"><Seg label="Where the photo is" all={[['top', 'Above'], ['left', 'Left'], ['right', 'Right'], ['behind', 'Behind']]} value={o.sp || 'top'} onChange={(v) => put({ sp: v })} /></Field>}{o.src && o.sp === 'behind' && <Range label="How dark over it" min={0} max={90} step={5} value={o.dk ?? 45} show={(v) => `${v}%`} onChange={(v) => put({ dk: v }, 'dk')} />}
      </Fold>
      <Fold title="Name and screens"><Words label="Name, for the team" value={o.name || ''} max={40} placeholder="Diwali wish" onChange={(v) => put({ name: v }, 'name')} /><OnField value={o.on} onChange={(v) => put({ on: v })} /></Fold>
      <End {...{ d, set, sel, choose }} word="Take away" />
    </>
  );
}
function Banner({ d, set, sel, choose }) {
  const o = thingAt(d, sel); const put = (patch, key) => set(setThing(d, sel, patch), key && `${sel}-${key}`); const lines = (o.x || '').split('\n').filter(Boolean).length;
  return (
    <>
      <Fold title="What it says">
        <Words label="The words" hint="each line is one message" rows={3} value={o.x || ''} max={360} onChange={(v) => put({ x: v }, 'x')} /><IconField none="None" value={o.i} onChange={(v) => put({ i: v })} />
        <Words label="Words on the button" value={o.go || ''} max={24} placeholder="No button" onChange={(v) => put({ go: v, ...(v ? {} : { goTo: undefined }) }, 'go')} />{o.go && <GoTo label="The button goes" value={o.goTo || ''} onChange={(v) => put({ goTo: v })} />}
        <Field label="The words"><Seg label="The words" all={[['', 'Stand still'], ['move', 'Move along']]} value={o.k || ''} onChange={(v) => put({ k: v })} /></Field>{lines > 2 && o.k !== 'move' && <p className="st-note">{lines} messages next to each other need much room on a phone. Let them move.</p>}
        {o.to && !o.yr && <Toggle label="Show the time left" hint="Until the end of the last day" on={Boolean(o.clock)} onChange={(v) => put({ clock: v })} />}
      </Fold>
      <Asks d={d} set={set} sel={sel} x={o} what="The words of the banner" />
      {d.wid && d.days ? null : <DaysFold o={o} put={put} />}
      <Fold title="Place and look">
        <Field label="It stands"><Seg label="It stands" all={[['', 'Above everything'], ['under', 'Under the header'], ['foot', 'At the foot of the screen']]} value={o.at || ''} onChange={(v) => put({ at: v })} /></Field>{o.at === 'foot' && <Toggle label="It can be closed" on={!o.stay} onChange={(v) => put({ stay: !v })} />}
        {!o.src && <Tone o={o} put={put} />}<Field label="Size"><Seg label="Size" all={[['s', 'Small'], ['', 'Normal'], ['l', 'Large']]} value={o.z || ''} onChange={(v) => put({ z: v })} /></Field><PhotoField label="Photo behind it" none="None" value={o.src} onChange={(v) => put({ src: v })} /><OnField value={o.on} onChange={(v) => put({ on: v })} />
      </Fold>
      <End {...{ d, set, sel, choose }} word="Take away" />
    </>
  );
}

/** What is chosen of something the team built. */
export default function BlockSide({ d, set, sel, choose }) {
  const k = whatIs(d, sel); const p = { d, set, sel, choose }; const One = { block: Block, col: Column, row: Row, pop: Popup, bar: Banner }[k];
  const around = k === 'block' ? (at(sel).in === 'po' ? 'The whole popup' : isFree(d, sel) ? 'The whole canvas' : 'The column') : { col: 'The whole row', row: 'The whole section' }[k];
  return <Side at="insp" title={builtName(d, sel)} text={{ col: 'Everything in it, and what lies behind.', row: 'Its columns, and how they stand on a phone.', bar: 'One line over the page.' }[k]}>{around && <Up onClick={() => choose(upFrom(d, sel))}>{around}</Up>}<One key={sel} {...p} /></Side>;
}
