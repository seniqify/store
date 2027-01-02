// The settings at the right when something of the header, the footer or the cart is
// chosen: one piece, one row, or the whole of it.
import { ArrowLeft, ArrowRight, Trash2 } from 'lucide-react';
import { PIECES } from '../looks/design.mjs';
import { TONE_NAMES } from './studioLogic.mjs';
import { areaOf, AREAS, BOX_NAMES, BUTTON_INKS, INK_NAMES, isPiece, keepsRow, kindsOf, movePiece, mustStay, ownName, PICS_SHAPES, PIECE_NAMES, pieceAt, placeOf, removePiece, removeRow, rowAt, SAYS, setColumns, setOwn, setPiece, setRow, SIZE_NAMES, solo, stepPiece, USUAL, zoneNames } from './pieces.mjs';
import { Field, Range, Seg, Toggle, Words } from './bits.jsx';
import { Side } from './panels.jsx';
import { GoTo, IconField, OnField, PhotoField, Pick, Size, ToneField } from './fields.jsx';

const Up = ({ children, onClick }) => <button type="button" className="st-b" data-k="small" style={{ justifySelf: 'start', alignSelf: 'start' }} onClick={onClick}><ArrowLeft size={15} />{children}</button>;

function Piece({ d, set, sel, choose }) {
  const w = areaOf(sel); const x = pieceAt(d, sel); const a = placeOf(sel); const may = PIECES[x.p]; const must = mustStay(w, x.p); const kinds = kindsOf(w, x.p); const row = d[w].rows[a.r];
  const put = (patch, key) => set(setPiece(d, sel, patch), key && `${sel}-${key}`); const to = (r) => { if (r) { set(r.d); choose(r.key); } }; const before = stepPiece(d, sel, -1), after = stepPiece(d, sel, 1);
  const go = (r, z) => to(movePiece(d, sel, `${w}:${r}:${Math.min(z, d[w].rows[r].z.length - 1)}`));
  return (
    <>
      {may.t && <Words label={['btn', 'pay', 'keep', 'buy', 'ask'].includes(x.p) ? 'Words on it' : x.p === 'icon' ? 'Words beside it' : x.p === 'words' ? 'The words' : 'Heading'} rows={x.p === 'words' ? 3 : undefined} value={x.t || ''} max={may.t} placeholder={SAYS[x.p]} onChange={(v) => put({ t: v }, 't')} />}
      {may.src && <PhotoField label="Which photo" value={x.src || 'cover'} onChange={(v) => put({ src: v })} />}
      {may.i && <IconField value={x.i || 'star'} onChange={(v) => put({ i: v })} />}
      {may.go && <GoTo label={x.p === 'photo' ? 'A tap on it goes' : 'Where it goes'} none={x.p === 'photo' ? 'Nowhere' : undefined} value={x.to || (x.p === 'photo' ? '-' : '')} onChange={(v) => put({ to: v === '-' ? '' : v })} />}
      {kinds && <Field label="Looks like"><Seg label="Looks like" all={kinds} value={x.k || ''} onChange={(v) => put({ k: v })} /></Field>}
      {may.t2 && x.k === 'two' && <Words label="Words on the second button" value={x.t2 || ''} max={may.t2} placeholder="Buy now" onChange={(v) => put({ t2: v }, 't2')} />}
      {may.sh && <Field label="Shape of the photos"><Seg label="Shape of the photos" all={PICS_SHAPES} value={x.sh || ''} onChange={(v) => put({ sh: v })} /></Field>}
      {may.f && <Field label="Colour of the button"><Seg label="Colour of the button" all={BUTTON_INKS} value={x.f || ''} onChange={(v) => put({ f: v })} /></Field>}
      {may.n && <Range label="How many" min={may.n[0]} max={may.n[1]} value={x.n || USUAL[w][x.p] || may.n[0]} onChange={(v) => put({ n: v }, 'n')} />}
      {may.z && <Field label="Size"><Seg label="Size" all={SIZE_NAMES} value={x.z || ''} onChange={(v) => put({ z: v })} /></Field>}
      {!['line', 'space', 'photo', 'photos', 'pay', 'big', 'pics', 'buy', 'opts', 'said', 'like', 'attrs', 'comes', 'ask'].includes(x.p) && <Field label="Colour"><Seg label="Colour" all={INK_NAMES} value={x.c || ''} onChange={(v) => put({ c: v })} /></Field>}
      {w === 'pp' && !['line', 'space'].includes(x.p) && <>
        {!['pics', 'buy', 'ask', 'like', 'photo'].includes(x.p) && <Field label="It stands"><Seg label="It stands" all={[['', 'Left'], ['center', 'Middle'], ['right', 'Right']]} value={x.al || ''} onChange={(v) => put({ al: v })} /></Field>}
        {!['pics', 'like', 'photo'].includes(x.p) && <Field label="Around it"><Seg label="Around it" all={BOX_NAMES} value={x.bx || ''} onChange={(v) => put({ bx: v })} /></Field>}
        <Range label="More space above it" min={0} max={120} step={4} value={x.mt || 0} show={(v) => v || 'None'} onChange={(v) => put({ mt: v }, 'mt')} />
      </>}
      {!must && <OnField value={x.on} onChange={(v) => put({ on: v })} />}
      <div className="st-f" role="group" aria-label="Its place"><span aria-hidden="true">Its place</span>
        {d[w].rows.length > 1 && <Pick label="Row" all={d[w].rows.map((_, i) => [String(i), `Row ${i + 1}`])} value={String(a.r)} onChange={(v) => go(Number(v), a.z)} />}
        {row.z.length > 1 && <Seg label="Place in the row" all={zoneNames(w, row.z.length).map((n, i) => [i, n.split(',')[0]])} value={a.z} onChange={(z) => go(a.r, z)} />}
        <div className="st-row"><button type="button" className="st-b" disabled={!before} onClick={() => to(before)}><ArrowLeft size={16} />Before</button><button type="button" className="st-b" disabled={!after} onClick={() => to(after)}>After<ArrowRight size={16} /></button></div></div>
      {must ? <p className="st-note">It cannot be taken away: a shop cannot sell without it.</p> : <button type="button" className="st-b" data-k="bad" onClick={() => { set(removePiece(d, sel)); choose(w === 'ct' ? 'cart' : w === 'pp' ? 'product' : `${w}:${a.r}`); }}><Trash2 size={16} />Take away</button>}
    </>
  );
}

function Row({ d, set, sel, choose }) {
  const w = areaOf(sel); const r = rowAt(d, sel); const put = (patch, key) => set(setRow(d, sel, patch), key && `${sel}-${key}`); const why = keepsRow(d, sel);
  const first = w === 'ft' ? [['', 'Like the footer'], ...TONE_NAMES.slice(1)] : TONE_NAMES;
  return (
    <>
      <ToneField tones={first} tone={r.tone || ''} col={r.col} first={d.c.br} onTone={(v) => put({ tone: v, col: undefined })} onCol={(v) => put({ col: v, tone: undefined }, 'col')} />
      <Size label={w === 'hd' ? 'Height' : 'Space above and below'} max={160} step={2} usual={w === 'hd' ? 74 : 44} value={r.h} onChange={(v) => put({ h: v }, 'h')} />
      <Size label="Space between" max={60} step={2} usual={w === 'hd' ? 18 : 44} value={r.g} onChange={(v) => put({ g: v }, 'g')} />
      {w === 'ft' && <><Range label="Columns" min={1} max={5} value={r.z.length} onChange={(n) => set(setColumns(d, sel, n))} /><Field label="Everything stands"><Seg label="Everything stands" all={[['', 'Left'], ['center', 'Middle'], ['right', 'Right']]} value={r.al === 'left' ? '' : r.al || ''} onChange={(v) => put({ al: v })} /></Field></>}
      <Toggle label={w === 'hd' ? 'A line under it' : 'A line above it'} on={Boolean(r.ln)} onChange={(v) => put({ ln: v })} />
      <Toggle label="From edge to edge" hint="On a wide screen too" on={Boolean(r.full)} onChange={(v) => put({ full: v })} />
      {!r.z.flat().some((x) => mustStay(w, x.p)) && <OnField value={r.on} onChange={(v) => put({ on: v })} />}
      <button type="button" className="st-b" data-k="bad" disabled={Boolean(why)} onClick={() => { set(removeRow(d, sel)); choose(''); }}><Trash2 size={16} />Take the row away</button>{why && <p className="st-note">{why}</p>}
    </>
  );
}

/** What is chosen of a header, a footer or a cart made of pieces. */
export default function PieceSide({ d, set, sel, choose }) {
  const w = areaOf(sel); const p = { d, set, sel, choose }; const a = placeOf(sel); const title = ownName(d, sel); const whole = { hd: 'header', ft: 'footer', ct: 'cart', pp: 'product' }; const S = (rest) => <Side at="insp" title={title} {...rest} />;
  if (isPiece(sel)) return S({ text: PIECE_NAMES[pieceAt(d, sel).p][1], children: <><Up onClick={() => choose(solo(w) ? whole[w] : `${w}:${a.r}`)}>{w === 'ct' ? 'The whole cart' : w === 'pp' ? 'The whole page' : 'The whole row'}</Up><Piece key={sel} {...p} /></> });
  if (a) return S({ text: 'Everything that stands in this row.', children: <><Up onClick={() => choose(AREAS[w].key)}>{w === 'hd' ? 'The whole header' : 'The whole footer'}</Up><Row {...p} /></> });
  const made = 'Made of your own pieces. Click one of them, here or on the page.';
  if (w === 'hd') return S({ text: made, children: <p className="st-note">What stays while the page moves, and whether it lies over the photo, is at the left.</p> });
  if (w === 'ft') return S({ text: made, children: <Field label="Colour of all rows"><Seg label="Colour of all rows" all={TONE_NAMES} value={d.foot} onChange={(v) => set({ ...d, foot: v })} /></Field> });
  if (w === 'pp') { const r = d.pp.rows[0]; return S({ text: 'Made of your own pieces. Click one of them, here or on the page.', children: <><ToneField tone={r.tone || ''} col={r.col} first={d.c.bg} onTone={(v) => set(setRow(d, 'pp:0', { tone: v, col: undefined }))} onCol={(v) => set(setRow(d, 'pp:0', { col: v, tone: undefined }), 'pp-col')} /><p className="st-note">Sizes, prices, stock and the cart are the shop’s own, the same as on the ordinary page.</p></> }); }
  const { ct } = d; const tone = (label, all, value, onChange) => <Field label={label}><Seg label={label} all={all} value={value || ''} onChange={onChange} /></Field>;
  return S({ text: 'Made of your own pieces. Click one of them, here or in the cart.', children: <>{tone('Colour of the top', TONE_NAMES, ct.ht, (v) => set(setOwn(d, 'ct', { ht: v })))}{tone('Colour of the middle', TONE_NAMES.slice(0, 2), ct.rows[0].tone, (v) => set(setRow(d, 'ct:0', { tone: v })))}{tone('Colour of the end', TONE_NAMES, ct.et, (v) => set(setOwn(d, 'ct', { et: v })))}<p className="st-note">Prices, delivery and GST are worked out by the shop, the same in every cart.</p></> });
}
