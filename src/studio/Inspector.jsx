// The right side of the editor: the settings of the part that was clicked.
import { ArrowDown, ArrowUp, Copy, Package, Trash2, WandSparkles, Wrench } from 'lucide-react';
import { underHeader } from '../looks/looks.mjs';
import { ANN_NAMES, ASKED, boxPut, copyPart, countOf, DECO_NAMES, EDGE_NAMES, HERO_NAMES, heroTakes, isFirst, isPage, KINDS, move, opens, OPENS, order, PAGE_PARTS, PLAIN, kindOf, partAt, partName, remove, sectionName, setPart, SHAPE_NAMES, SPOT_NAMES, takes, TONE_NAMES, under, usualCount } from './studioLogic.mjs';
import { areaOf, areaOn, AREAS, takeApart } from './pieces.mjs';
import { Field, Pics, Range, Seg, Toggle, Words } from './bits.jsx';
import { BehindFold, DaysFold, Fold, GoTo, IconField, OnField, PhotoField, SpaceFold, StepsField, ToneField, VideosField } from './fields.jsx';
import { arrange, whatIs } from './build.mjs';
import BlockSide from './BlockSide.jsx';
import { Checks, Side } from './panels.jsx';
import PieceSide from './PieceSide.jsx';

const Insp = (p) => <Side at="insp" {...p} />;
// What a section says by itself, until the team writes something else.
const TITLE_OF = {
  loved: 'Most loved', rail: 'Most loved', budget: 'Shop by budget', top5: 'Five best sellers', saving: 'Biggest saving today', deals: 'Lower prices now', visit: 'Visit our shop', say: 'The shop’s tagline', band: 'The shop’s tagline', slider: 'No heading', gallery: 'No heading', numbers: 'No heading', photo: 'Come and see it', text: 'Your heading', video: 'Watch us', before: 'Before and after', story: 'Our story',
  steps: 'How to order', questions: 'Questions', reviews: 'What our customers say', tabs: 'Find your favourite', seen: 'You looked at these', sale: 'Offers now', clock: 'The name of the sale', coupon: 'A code for you', enquiry: 'Tell us what you need', notice: 'The shop’s offer line',
};
const BUILT = { cols: 'Its rows, columns and blocks are at the left.', free: 'What lies on it is at the left. Drag it on the page.' };
const MORE_OF = { photo: 'A little more', text: 'The text', enquiry: 'The line under it' };
const WORDS_ARE = ['say', 'band', 'photo', 'notice'];
// Some sections have another colour when nothing is chosen.
const tonesOf = (t, dark) => ({ top5: [['', 'Second'], ...TONE_NAMES.slice(1, 4)], star: [['', dark ? 'Soft' : 'Dark'], ...TONE_NAMES.slice(1).filter(([v]) => v !== (dark ? 'soft' : 'dark'))], band: [['', 'Photo only'], ...TONE_NAMES.slice(1)], ticker: [['', 'Dark'], ...TONE_NAMES.slice(1).filter(([v]) => v !== 'dark')] }[t] || TONE_NAMES);

function Hero({ d, set }) {
  const h = d.hero; const put = (patch, key) => set({ ...d, hero: Object.fromEntries(Object.entries({ ...h, ...patch }).filter(([, v]) => v)) }, key && `hero-${key}`); const box = boxPut(h.b, (b, key) => put({ b }, key));
  const edge = !['case', 'pages'].includes(h.t); const own = heroTakes(h.t, 'tone');
  return (
    <Insp title="Top" text="The first thing a customer sees. Words and photo are the shop’s own.">
      <Fold title="What it is">
        <Pics label="Top" kind="hero" all={Object.entries(HERO_NAMES).map(([t, [n]]) => [t, n])} value={h.t} onChange={(t) => put({ t, ...(t === 'none' ? { b: undefined, go: '', to: '' } : {}), ...Object.fromEntries(['tone', 'edge', 'deco', 'side'].filter((k) => !heroTakes(t, k)).map((k) => [k, ''])) })} />
        {own && !h.b?.bg && <ToneField tone={h.tone || ''} col={h.b?.col} first={(d.c || PLAIN).br} onTone={(v) => put({ tone: v, b: box1(h.b) })} onCol={(v) => box({ col: v }, 'col')} />}
        {heroTakes(h.t, 'deco') && !h.b?.bg && <Field label="Pattern"><Seg label="Pattern" all={DECO_NAMES} value={h.deco || ''} onChange={(v) => put({ deco: v })} /></Field>}
        {heroTakes(h.t, 'edge') && !h.b?.bg && <Field label="Edge under it"><Pics label="Edge under it" kind="edge" all={EDGE_NAMES} value={h.edge || ''} onChange={(v) => put({ edge: v })} /></Field>}
        {heroTakes(h.t, 'side') && <Field label="Photo on a computer"><Seg label="Photo on a computer" all={[['', 'At the right'], ['left', 'At the left']]} value={h.side || ''} onChange={(v) => put({ side: v })} /></Field>}
        {h.t === 'none' ? <p className="st-note">No ready top: the first section in the list opens the page. A free canvas is made for it. An owner can change there what you let them fill in.</p> : <>
          <Words label="Words on the button" value={h.go || ''} max={28} placeholder="Shop now" onChange={(v) => put({ go: v }, 'go')} />
          <GoTo label="The button goes" value={h.to || ''} onChange={(v) => put({ to: v })} />
        </>}
      </Fold>
      {h.t !== 'none' && <SpaceFold b={h.b} put={box} top={60} low={60} />}
      {edge && own && <BehindFold b={h.b} put={box} />}
    </Insp>
  );
}
const box1 = (b) => { if (!b) return undefined; const { col, ...rest } = b; return col && !Object.keys(rest).length ? undefined : rest; };

function Section({ d, set, sel, choose, o, name, onOpen }) {
  const put = (patch, key) => set(setPart(d, sel, patch), key && `${sel}-${key}`); const box = boxPut(o.b, (b, key) => put({ b }, key)); const n = countOf(o.t); const rows = order(d, sel); const i = rows.findIndex((r) => r.key === sel); const go = (to) => { const r = move(d, sel, to); set(r.d); choose(r.key, true); };
  const bare = !takes(o.t, 'edge'); const copy = copyPart(d, sel); const kind = KINDS[o.t]; const long = o.t === 'say' || o.t === 'text' || o.t === 'photo'; const bg = Boolean(o.b?.bg);
  return (
    <Insp title={name} text={under(sel) ? 'Under every product.' : undefined}>
      {!isPage(d) && !d.wid && !under(sel) && OPENS.includes(o.t) && <div className="st-fold" style={{ paddingBlock: 12 }}><Toggle label="It opens the page" hint="In place of the ready top" on={isFirst(d, sel)} onChange={(v) => { const r = opens(d, sel, v); set(r.d); choose(r.key, true); }} /></div>}
      <Fold title={o.t === 'free' ? 'Its size' : 'What it shows'}>
        {o.t === 'free' && <><Range label="How high on a computer" min={60} max={2000} step={10} value={o.h} onChange={(v) => put({ h: v }, 'h')} /><Range label="How high on a phone" min={60} max={2000} step={10} value={o.ph} onChange={(v) => put({ ph: v }, 'ph')} /><Toggle label="Things may hang over the edge" hint="Over the part above or below" on={Boolean(o.over)} onChange={(v) => put({ over: v })} /><button type="button" className="st-b" disabled={!o.th.length} onClick={() => set(arrange(d, sel))}><WandSparkles size={16} />Arrange the phone for me</button></>}{BUILT[o.t] && <p className="st-note">{BUILT[o.t]}</p>}
        {kind && <Field label={kind[0]}><Seg label={kind[0]} all={kind[1]} value={o.k || ''} onChange={(v) => put({ k: v })} /></Field>}
        {takes(o.t, 'src') && <PhotoField label="Which photo" value={o.src || 'cover'} onChange={(v) => put({ src: v === 'cover' ? '' : v })} />}
        {takes(o.t, 'v') && <VideosField value={o.v} max={6} onChange={(v) => put({ v: v.length ? v : undefined })} />}
        {takes(o.t, 'i') && <IconField none="None" value={o.i} onChange={(v) => put({ i: v })} />}
        {takes(o.t, 'title') && <Words label={WORDS_ARE.includes(o.t) ? 'The words' : 'Heading'} rows={long ? 2 : undefined} value={o.title || ''} max={o.t === 'notice' ? 120 : o.t === 'photo' || o.t === 'text' ? 90 : 60} placeholder={o.t === 'cols' ? 'No heading' : TITLE_OF[o.t] || 'Shop by category'} onChange={(v) => put({ title: v }, 'title')} />}
        {takes(o.t, 'x') && <Words label={MORE_OF[o.t]} rows={o.t === 'text' ? 6 : 3} value={o.x || ''} max={{ photo: 240, text: 700, enquiry: 200 }[o.t]} onChange={(v) => put({ x: v }, 'x')} />}
        {takes(o.t, 'go') && <><Words label="Words on the button" value={o.go || ''} max={28} placeholder="No button" onChange={(v) => put({ go: v }, 'go')} />{(o.go || o.t === 'photo') && <GoTo label={o.go ? 'The button goes' : 'A tap on the photo goes'} value={o.to || ''} onChange={(v) => put({ to: v })} />}</>}
        {o.t === 'photo' && (o.title || o.x || o.go) && <div className="st-f" role="group" aria-label="Where the words stand"><span aria-hidden="true">Where the words stand</span><div className="st-spots">{SPOT_NAMES.map(([v, label]) => <button key={v} type="button" aria-label={label} title={label} aria-pressed={(o.k || '') === v} onClick={() => put({ k: v })}>{v === 'under' ? label : <i />}</button>)}</div></div>}
        {takes(o.t, 'sh') && <Field label="Shape of the photo"><Seg label="Shape of the photo" all={SHAPE_NAMES} value={o.sh || ''} onChange={(v) => put({ sh: v })} /></Field>}
        {n && <Range label={o.t === 'rows' ? 'How many rows' : o.t === 'gap' ? 'How high' : o.t === 'slider' ? 'How many at most' : 'How many'} min={n[0]} max={n[1]} step={o.t === 'gap' ? 4 : 1} value={o.n || usualCount(o)} onChange={(v) => put({ n: v }, 'n')} />}
        {takes(o.t, 'every') && <Range label="Goes on by itself" min={0} max={12} value={o.every ?? 5} show={(v) => (v ? `${v} sec` : 'No')} onChange={(v) => put({ every: v }, 'every')} />}
        {takes(o.t, 'items') && <StepsField value={o.items} max={6} onChange={(v, key) => put({ items: v }, key)} />}
        {takes(o.t, 'pill') && <Toggle label="Round buttons" on={Boolean(o.pill)} onChange={(v) => put({ pill: v })} />}
        {ASKED[o.t] && <p className="st-note">After buying it, the owner puts in {ASKED[o.t]}{o.t === 'slider' || o.t === 'gallery' ? '. Until then it shows photos of the shop.' : o.t === 'questions' ? '. Until then it answers from the shop’s own rules.' : o.t === 'video' ? ', in place of yours.' : '. Until then it stays hidden.'}</p>}
      </Fold>
      <Fold title="Colour and edge">
        {bg ? <p className="st-note">The photo behind it takes the place of the colour.</p> : <ToneField tones={tonesOf(o.t, d.dark)} tone={o.tone || ''} col={o.b?.col} first={(d.c || PLAIN).br} onTone={(v) => put({ tone: v, b: box1(o.b) })} onCol={bare ? undefined : (v) => box({ col: v }, 'col')} />}
        {takes(o.t, 'deco') && o.t !== 'band' && !o.b?.bg && <Field label="Pattern"><Seg label="Pattern" all={DECO_NAMES} value={o.deco || ''} onChange={(v) => put({ deco: v })} /></Field>}
        {!bare && !bg && <Field label="Edge under it"><Pics label="Edge under it" kind="edge" all={EDGE_NAMES} value={o.edge || ''} onChange={(v) => put({ edge: v })} /></Field>}
      </Fold>
      {!bare && <SpaceFold b={o.b} put={box} />}
      {!bare && o.t !== 'band' && <BehindFold b={o.b} put={box} />}
      <DaysFold o={o.b} put={box} />
      <Fold title="Place on the page">
        <OnField value={o.b?.on} onChange={(v) => box({ on: v })} />
        <div className="st-row"><button type="button" className="st-b" aria-label={`Move ${sectionName(o.t)} up`} disabled={i === 0} onClick={() => go(i - 1)}><ArrowUp size={16} />Up</button><button type="button" className="st-b" aria-label={`Move ${sectionName(o.t)} down`} disabled={i === rows.length - 1} onClick={() => go(i + 1)}><ArrowDown size={16} />Down</button></div>
        {copy.d !== d && <button type="button" className="st-b" onClick={() => { set(copy.d); choose(copy.key, true); }}><Copy size={16} />Make a copy of it</button>}
        <button type="button" className="st-b" data-k="bad" onClick={() => { set(remove(d, sel)); choose(under(sel) ? 'product' : ''); }}><Trash2 size={16} />Take away</button>
      </Fold>
      <ToPage onOpen={onOpen} />
    </Insp>
  );
}

/** A ready page for services or rooms: which of its own parts it shows. */
function OffParts({ d, set }) {
  const off = d.off || []; const turn = (k, on) => { const rest = { ...d }; delete rest.off; const next = on ? off.filter((x) => x !== k) : [...off, k]; set(next.length ? { ...rest, off: next } : rest); };
  return <div className="st-f" role="group" aria-label="Parts of the ready page"><h3 className="st-h3">Parts of the ready page</h3>{PAGE_PARTS[kindOf(d)].map(([k, name]) => <Toggle key={k} label={name} on={!off.includes(k)} onChange={(v) => turn(k, v)} />)}<p className="st-note">Switch one off when a section of yours says the same. A shop that has nothing for a part does not show it anyway.</p></div>;
}

/** Sections that show products: a tap on one opens its page. */
const SELLS = ['loved', 'rail', 'deals', 'rows', 'star', 'saving', 'wall', 'pages', 'strip', 'top5', 'tabs', 'seen', 'products'];
const ToPage = ({ onOpen }) => onOpen && <div className="st-fold" style={{ paddingBlock: 14, display: 'grid', gap: 8 }}><button type="button" className="st-b" onClick={() => onOpen('product')}><Package size={16} />Change the product page</button><p className="st-note">It opens when a customer taps one of these products.</p></div>;

export default function Inspector({ d, set, sel, choose, onAdd, onOpen }) {
  const built = whatIs(d, sel); if (built && built !== 'section') return <BlockSide d={d} set={set} sel={sel} choose={choose} />;
  if (isPage(d) && !partAt(d, sel)) return <Insp title="This page" idle text="A ready page for services or rooms, with your sections before and after its list."><Checks d={d} set={set} onAdd={onAdd} /><OffParts d={d} set={set} /></Insp>;
  const o = partAt(d, sel); const name = partName(d, sel); const w = areaOf(sel);
  if (w && name && !o && areaOn(d, w)) return <PieceSide d={d} set={set} sel={sel} choose={choose} />;
  if (w === 'hd') {
    return (
      <Insp title="Header" text="A ready one. It stays at the top while the page moves.">
        <Field label="The strip above it"><Seg label="The strip above it" all={ANN_NAMES} value={d.ann} onChange={(v) => set({ ...d, ann: v })} /></Field>
        {d.header === 'split' && (!underHeader(d) || underHeader(d).flat) && <p className="st-note">It is see-through only over “Photo fills the screen”, “Three tall photos”, or a first section with a photo from edge to edge.</p>}
      </Insp>
    );
  }
  if (w === 'ft') return <Insp title="Footer" text="A ready one. Address, hours and links of the shop."><Field label="Colour"><Seg label="Colour" all={[['', d.footer === 'bigname' ? 'Dark' : 'The page'], ...TONE_NAMES.slice(1).filter(([v]) => v !== 'dark' || d.footer !== 'bigname')]} value={d.foot} onChange={(v) => set({ ...d, foot: v })} /></Field></Insp>;
  if (!o && (w === 'pp' || w === 'ct')) return <Insp title={w === 'pp' ? 'Product page' : 'Cart'} text={w === 'pp' ? 'Click anything on the page: the photo, the name, the price, the button.' : 'Click anything in the cart: the top, a product, the bill.'}><button type="button" className="st-b" data-k="main" data-wide="" onClick={() => { set(takeApart(d, w)); choose(AREAS[w].key); }}><Wrench size={16} />{w === 'pp' ? 'Change this page' : 'Change this cart'}</button><p className="st-note">It becomes the theme’s own then. Undo brings the ordinary one back.</p></Insp>;
  if (sel === 'hero') return <Hero d={d} set={set} />;
  if (sel === 'products') {
    const box = boxPut(d.lb, (b, key) => { const { lb, ...rest } = d; set(b ? { ...rest, lb: b } : lb ? rest : d, key && `products-${key}`); });
    return (
      <Insp title="All products" text="The whole list, with the categories over it. How each product looks is under Products, at the left.">
        <Fold title="What it shows"><Words label="Heading" value={d.list} max={40} placeholder="All products" onChange={(v) => set({ ...d, list: v }, 'list')} /><ToneField tones={[['', 'The page']]} tone="" col={d.lb?.col} first={(d.c || PLAIN).sf} onTone={() => box({ col: undefined })} onCol={(v) => box({ col: v }, 'col')} /></Fold>
        <SpaceFold b={d.lb} put={box} tall={false} /><BehindFold b={d.lb} put={box} /><ToPage onOpen={onOpen} />
      </Insp>
    );
  }
  if (o) return <Section key={`${sel}${o.t}`} d={d} set={set} sel={sel} choose={choose} o={o} name={name} onOpen={SELLS.includes(o.t) && !under(sel) ? onOpen : undefined} />;
  return <Insp title="Click anything on the page" text="Its settings open here." idle><Checks d={d} set={set} onAdd={onAdd} /></Insp>;
}
