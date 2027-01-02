// One theme or one widget, being made: the page in the middle, what it can have at the
// left, the settings of the chosen part at the right. Every change is saved by itself
// as a draft; customers see it only after Test (our own shops) or Sell.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Columns2, History, PanelBottom, PanelTop, LayoutGrid, Loader2, Monitor, MousePointer2, Package, Palette, Pencil, Play, Plus, Puzzle, Redo2, Rows3, Shapes, ShoppingBag, ShoppingCart, Smartphone, SquareStack, Store, Type, Undo2 } from 'lucide-react';
import { dayWords, indiaDay, nextFestivals } from '../apps/apps.mjs';
import { cleanAny } from '../looks/design.mjs';
import { designOf, LOOKS } from '../looks/looks.mjs';
import { add, ago, designText, isPage, kindOf, newId, partName, remove, sameDoc, shopsFor } from './studioLogic.mjs';
import { at, blockAt, builtOf, copyBlock, isFree, removeBlock, removeCol, removeRow, removeThing, setBlock, setPlace, upFrom, whatIs } from './build.mjs';
import { studioKeep, studioOpen, studioSave } from './studioService.js';
import { areaOf, AREAS, isPiece, isRow, makeOwn, removePiece, removeRow as removePieceRow } from './pieces.mjs';
import { widgetFrom, WIDGET_STARTS } from './starts.mjs';
import { Made } from './made.js';
import { useDraft } from './useDraft.js';
import { AddPanel, CardPanel, ColourPanel, HistoryPanel, LetterPanel, PagePanel, ShapePanel, Side, StorePanel } from './panels.jsx';
import { PopsPanel, WidgetPanel } from './Pops.jsx';
import { Seg, Win } from './bits.jsx';
import { BarWire } from './wires.jsx';
import BoardPanel from './Board.jsx';
import BuildPanel from './Build.jsx';
import Inspector from './Inspector.jsx';
import SellWindow from './SellWindow.jsx';
import Stage from './Stage.jsx';
import TestWindow from './TestWindow.jsx';

// t a theme for shops, p one made from a ready page (services, rooms), w a widget.
const RAIL = [['page', 'Page', Rows3, 'tpw'], ['add', 'Add', Plus, 'tpw'], ['header', 'Header', PanelTop, 't'], ['footer', 'Footer', PanelBottom, 't'], ['cart', 'Cart', ShoppingCart, 't'], ['product', 'Product page', Package, 't'], ['pops', 'Popups', SquareStack, 'tp'], ['colours', 'Colours', Palette, 'tp'], ['letters', 'Letters', Type, 'tp'], ['shapes', 'Shapes', Shapes, 'tp'], ['cards', 'Products', ShoppingBag, 't'], ['widget', 'Widget', Puzzle, 'w'], ['store', 'For the store', Store, 'tpw'], ['kept', 'Kept', History, 'tpw']];
const tidy = (draft) => ({ name: '', suits: '', line: '', about: '', match: '', ...draft, gives: Array.isArray(draft.gives) ? draft.gives : [], d: cleanAny(draft.d) });
/** A widget that is one popup or one banner: that is always what is being made. */
const ROOT = { pop: 'w-pop:0', bar: 'w-bar:0' };
const READY = { product: Object.values(LOOKS).filter((k) => k.fits[0] === 'product'), service: Object.values(LOOKS).filter((k) => k.fits[0] === 'service'), hotel: Object.values(LOOKS).filter((k) => k.fits[0] === 'hotel') };

const Tool = ({ label, icon: Icon, ...rest }) => <button type="button" className="st-ib" aria-label={label} title={label} {...rest}><Icon size={18} /></button>;

export default function StudioEditor({ me, path }) {
  const { id } = useParams(); const [got, setGot] = useState({}); const [n, setN] = useState(0);
  useEffect(() => { let alive = true; studioOpen(id).then((t) => { if (alive) setGot({ id, n, t }); }, (e) => { if (alive) setGot({ id, n, err: e.message }); }); return () => { alive = false; }; }, [id, n]);
  const go = useNavigate(); const now = got.id === id && got.n === n ? got : {};
  if (now.t) return <Editor key={`${id}:${n}`} me={me} theme={now.t} path={path} onReload={() => setN(n + 1)} />;
  if (now.t === undefined && !now.err) return <div className="plst st-home" role="status" style={{ display: 'grid', placeItems: 'center' }}><Loader2 className="animate-spin" aria-label="Opening it" /></div>;
  return <div className="plst st-home" style={{ display: 'grid', placeContent: 'center', gap: 14, textAlign: 'center' }}><p>{now.err || 'It is gone. Somebody deleted it.'}</p><button type="button" className="st-b" onClick={() => go(path())}>Back to Studio</button></div>;
}

/** What in a design has days of its own. */
const dated = (d) => [...(d.po || []), ...(d.ba || []), ...[...(d.top || []), ...(d.after || []), ...(d.un || [])].map((o) => o.b || {})].filter((o) => o.from || o.to);
/** Look at the page as on a day: every part, today, the days of this design, a festival, or any date. */
function DayPick({ d, value, onChange }) {
  const [any, setAny] = useState(false); const today = indiaDay(); const soon = nextFestivals(today).filter((f) => f[1]); const own = [...new Set(dated(d).map((o) => o.from || o.to))].filter((x) => x !== today && !soon.some((f) => f[1] === x)).sort().slice(0, 8); const middle = (a, b) => new Date((Date.parse(a) + Date.parse(b)) / 2).toISOString().slice(0, 10);
  return (
    <>
      <select aria-label="Look at a day" value={any ? '?' : value} onChange={(e) => { const v = e.target.value; setAny(v === '?'); if (v !== '?') onChange(v); }}>
        <option value="">All days together</option><option value={today}>As it is today</option>{own.map((x) => <option key={x} value={x}>{dayWords(x, false)}</option>)}{soon.map((f) => <option key={f[0]} value={middle(f[1], f[2])}>{f[0]}</option>)}<option value="?">Another day</option>
      </select>
      {any && <input type="date" aria-label="The day to look at" value={value} onChange={(e) => onChange(e.target.value)} />}
    </>
  );
}
const hasDays = (d) => dated(d).length > 0;

function Editor({ me, theme: first, path, onReload }) {
  const go = useNavigate(); const { id } = first; const wid = first.draft.d.wid || ''; const word = wid ? 'widget' : 'theme'; const page = isPage(first.draft.d); const sort = wid ? 'w' : page ? 'p' : 't';
  const [theme, setTheme] = useState(first); const [start] = useState(() => tidy(first.draft));
  const { doc, write, undo, redo, back, forth, flush, save, clash, setRev, getRev } = useDraft(id, start, first.rev); const { d } = doc; const kind = kindOf(d); const root = ROOT[wid] || '';
  const [panel, setPanel] = useState('page'); const [picked, setPicked] = useState({ key: wid && !root && d.top.length === 1 ? 'w-top:0' : '', go: 1 }); const [here, setHere] = useState({});
  const [device, setDevice] = useState('both'); const [use, setUse] = useState(false); const [day, setDay] = useState(''); const [worn, setWorn] = useState('');
  const [items, setItems] = useState([]); const [item, setItem] = useState('');      // the products of the shop, and the one that is looked at
  const shops = shopsFor(d); const [asked, setSlug] = useState(shops[0][0]); const slug = shops.some(([s]) => s === asked) ? asked : shops[0][0];
  const [win, setWin] = useState(''); const [left, setLeft] = useState(false); const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const screen = useRef('dk');

  const set = useCallback((to, key) => write({ d: to }, key), [write]);
  const fresh = (t) => { setRev(t.rev); setTheme(t); };
  const leave = async () => { if (await flush()) go(path(wid ? '?widgets' : '')); else if (!clash) setNote('The last change is not saved yet. Wait for the connection, or it is lost.'); };

  /* ── the chosen part ── */
  const choose = useCallback((key, scroll = false) => setPicked((p) => ({ key, go: scroll ? p.go + 1 : 0 })), []);
  // A piece of the product page or the cart that is gone (Undo took it away): what it stood in stays open.
  const over = areaOf(picked.key); const sel = picked.key && partName(d, picked.key) ? picked.key : ['ct', 'pp'].includes(over) ? AREAS[over].key : root; const name = sel && partName(d, sel);
  const home = (k) => { const a = areaOf(k); return a ? AREAS[a].key : !wid && ['po', 'ba'].includes(at(k)?.in) ? 'pops' : 'page'; };
  // A click on the page of the shop itself (its own theme, while a widget is made) means nothing here. One on a part of the
  // ordinary product page or cart makes that the theme's own, with this part chosen.
  const pick = (key, w) => {
    if (w) screen.current = w; if (/^(pp|ct)\?/.test(key)) { if (sort !== 't') return; const r = makeOwn(d, key); set(r.d); choose(r.key); setPanel(AREAS[areaOf(r.key)].key); return; }
    if (!partName(d, key)) return; choose(key); const to = home(key); setPanel((p) => (to !== 'page' ? to : ['page', 'add'].includes(p) && !builtOf(d, key) ? p : 'page'));
  };
  // The cart, a popup or the page of a product is open for as long as something of it is chosen.
  const openPanel = (k) => { if (k === 'add' && areaOf(sel) === 'pp') { setPanel(k); return; } setPanel(k); const w = areaOf(k); if (w) { if (areaOf(sel) !== w || builtOf(d, sel)) choose(k, true); } else if ((k === 'page' && !root && builtOf(d, sel)) || ['ct', 'pp'].includes(areaOf(sel)) || (['po', 'ba'].includes(at(sel)?.in) && k !== 'pops')) choose(''); };
  const seen = (w, keys, now) => setHere((h) => ({ ...h, [w]: keys, [`${w}-item`]: now || '' }));
  /** To the page of a product, and of this one. */
  const toProduct = (id) => { if (id) setItem(id); setUse(false); openPanel('product'); };
  // While the shop is used like a customer does, a product may have been opened there.
  const opened = use && sort === 't' ? ['dk', 'ph'].filter((w) => device === 'both' || device === w).map((w) => here[w]?.includes('product') && here[`${w}-item`]).find(Boolean) || '' : '';
  const addPart = (t, ready) => { const r = add(d, t, sel, ready); if (r.d === d) return; set(r.d); choose(r.key, true); if (ready) setPanel(home(r.key)); };
  const takeAway = () => {
    const k = whatIs(d, sel); const w = areaOf(sel); const up = upFrom(d, sel); let next = d; let to = up;
    if (k === 'block') next = removeBlock(d, sel); else if (k === 'col') next = removeCol(d, sel); else if (k === 'row') next = removeRow(d, sel); else if (k === 'pop' || k === 'bar') next = wid ? d : removeThing(d, sel);
    else if (k === 'section') next = remove(d, sel); else if (isPiece(sel)) { next = removePiece(d, sel); to = { ct: 'cart', pp: 'product' }[w] || ''; } else if (isRow(sel)) next = removePieceRow(d, sel);
    if (next !== d) { set(next); choose(to || (w === 'pp' ? 'product' : '')); }
  };
  /** A key that means something here. True when it was used. */
  const press = (k, { shift, ctrl, w } = {}) => {
    if (win || clash) return false; if (w) screen.current = w;
    if (ctrl && (k === 'z' || k === 'y')) { if (k === 'y' || shift) redo(); else undo(); return true; }
    if (ctrl && k === 'd' && blockAt(d, sel)) { const r = copyBlock(d, sel); if (r.d !== d) { set(r.d); choose(r.key); } return true; }
    if (k === 'escape') { const w1 = areaOf(sel); choose(upFrom(d, sel) || (['ct', 'pp'].includes(w1) && ![AREAS.ct.key, AREAS.pp.key].includes(sel) ? AREAS[w1].key : '')); return true; }
    if (k === 'delete' || k === 'backspace') { if (!/:/.test(sel)) return false; takeAway(); return true; }
    if (k.startsWith('arrow') && isFree(d, sel) && blockAt(d, sel) && !blockAt(d, sel).lock) {
      const which = device === 'ph' || (device === 'both' && screen.current === 'ph') ? 'm' : 'd'; const box = [...blockAt(d, sel)[which]]; const n = shift ? 10 : 1; box[/left|right/.test(k) ? 0 : 1] += /left|up/.test(k) ? -n : n; set(setPlace(d, sel, which, box), `${sel}-nudge`); return true;
    }
    return false;
  };
  const now = useRef(press); useEffect(() => { now.current = press; });
  useEffect(() => {
    const on = (e) => { if (e.target.closest?.('input, textarea, select, [contenteditable]')) return; if (e.target.closest?.('button') && e.key.startsWith('Arrow')) return; if (now.current(e.key.toLowerCase(), { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey })) e.preventDefault(); };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, []);
  const onPage = {
    pick, here: seen, items: setItems, open: (id, w) => { if (w) screen.current = w; toProduct(id); }, key: press, place: ({ key, which, box, r }) => { screen.current = which === 'm' ? 'ph' : 'dk'; if (blockAt(d, key)) set(setPlace(d, key, which, box, r)); }, type: ({ key, text }) => { const x = blockAt(d, key); if (x) set(setBlock(d, key, { [x.p === 'text' ? 'x' : 't']: text })); },
    words: (key) => { pick(key); setTimeout(() => document.querySelector('.st-side[data-at="insp"] :is(textarea, input[type="text"])')?.focus(), 60); },
  };

  /* ── what is on the page ── */
  const theLook = useMemo(() => (wid ? (worn ? { id: 'st-00000000', d: designOf(LOOKS[worn]), name: LOOKS[worn].name } : null) : { id, d, name: doc.name }), [wid, worn, id, d, doc.name]); const app = useMemo(() => (wid ? { id, set: { on: true, d } } : null), [wid, id, d]); const made = useMemo(() => ({ c: d.c || null, fh: d.fh, kind, wid }), [d.c, d.fh, kind, wid]);
  const shop = shops.find(([s]) => s === slug)?.[1]; const shopKind = wid ? ['product', 'service', 'hotel'].find((k) => READY[k] && shopsFor({ wid: 1, fits: [k] }).some(([s]) => s === slug)) || 'product' : kind;
  const sold = (theme.versions || []).find((v) => v.kind === 'live'); const changed = theme.version > 0 && !sameDoc(doc, sold?.data);
  const state = theme.version === 0 ? 'Not in the store yet' : changed ? `Version ${theme.version} is in the store, this is newer` : theme.on_sale ? `Version ${theme.version} is in the store` : 'Out of the store';
  const keep = async (label) => { setBusy(true); setNote(''); try { if (await flush()) { fresh(await studioKeep(id, label)); setNote('Kept.'); } } catch (e) { setNote(e.message); } finally { setBusy(false); } };
  // Somebody else saved in the meantime: nothing of either is lost.
  const mine = async () => { setBusy(true); const to = newId(undefined, wid ? 'sw' : 'st'); try { const r = await studioSave(to, 0, { ...doc, name: `${doc.name || `New ${word}`} (${me.name || 'mine'})`.slice(0, 40) }); if (r.ok) go(path(`t/${to}`)); } catch (e) { setNote(e.message); } finally { setBusy(false); } };

  const built = builtOf(d, sel); const inPop = at(built)?.in === 'po'; const edit = { d, set, sel, choose };
  const build = (word2, to = '') => <BuildPanel key={built} {...edit} back={word2} onBack={() => choose(to)} />; const inProduct = areaOf(sel) === 'pp';
  const show = {
    page: () => (wid === 'bar' ? <BarStart d={d} set={set} /> : built && !(inPop && !wid) ? build(wid ? (root ? '' : 'The whole widget') : 'The whole page') : <PagePanel {...edit} here={[...new Set([...(here.dk || []), ...(here.ph || [])])]} shop={shop} onOpen={sort === 't' ? openPanel : undefined} />),
    add: () => <AddPanel d={d} onAdd={addPart} to={inProduct ? 'un' : ''} onBack={inProduct ? () => setPanel('product') : undefined} />, ...Object.fromEntries(Object.entries(AREAS).map(([w, { key }]) => [key, () => (w === 'pp' && built ? build('The product page', 'product') : <BoardPanel key={w} w={w} {...edit} {...(w === 'pp' ? { items, item: item || here['dk-item'] || here['ph-item'] || '', onItem: setItem, onMore: () => setPanel('add') } : {})} />)])), pops: () => (built && inPop ? build('All popups and banners') : <PopsPanel {...edit} />), widget: () => <WidgetPanel {...edit} />,
    colours: () => <ColourPanel d={d} set={set} />, letters: () => <LetterPanel d={d} set={set} shop={doc.name} />, shapes: () => <ShapePanel d={d} set={set} />, cards: () => <CardPanel d={d} set={set} onOpen={() => openPanel('product')} />, store: () => <StorePanel doc={doc} write={write} />,
    kept: () => <HistoryPanel theme={theme} busy={busy} onKeep={keep} onBring={(v) => { write(tidy(v.data)); setNote('Brought back. Undo takes you to where you were.'); }} />,
  };

  return (
    <div className="plst">
      <div className="st-ed">
        <header className="st-top">
          <Tool label={wid ? 'All widgets' : 'All themes'} icon={ArrowLeft} onClick={leave} />
          <button type="button" className="st-name" onClick={() => setPanel('store')}><b>{doc.name || `New ${word}`}</b><small className="st-save" data-s={save.s} role="status">{save.s === 'busy' ? 'Saving…' : save.s === 'bad' ? save.text : state}</small></button>
          <select aria-label="Look at it with" value={slug} onChange={(e) => { setHere({}); setItems([]); setItem(''); setWorn(''); setSlug(e.target.value); }}>{shops.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
          {wid && <select aria-label="In which theme" value={worn} onChange={(e) => setWorn(e.target.value)}><option value="">In its own look</option>{READY[shopKind].map((k) => <option key={k.id} value={k.id}>In {k.name}</option>)}</select>}
          {hasDays(d) && <DayPick d={d} value={day} onChange={setDay} />}
          <div className="st-seg" role="group" aria-label="Screen">{[['both', 'Both', Columns2], ['dk', 'Computer', Monitor], ['ph', 'Phone', Smartphone]].map(([k, n, I]) => <button key={k} type="button" aria-label={n} title={n} aria-pressed={device === k} onClick={() => setDevice(k)}><I size={17} /></button>)}</div>
          <Tool label="Undo" icon={Undo2} disabled={!back} onClick={undo} /><Tool label="Redo" icon={Redo2} disabled={!forth} onClick={redo} />
          <span style={{ flex: 1 }} />
          {(note || save.why) && <span className="st-note" role="status" style={{ maxWidth: 320 }}>{note || save.why}</span>}
          <Seg label="Mouse" all={[[false, <><MousePointer2 size={16} />Change</>], [true, <><Play size={16} />Use</>]]} value={use} onChange={(v) => { if (!v && opened) toProduct(opened); else setUse(v); }} />
          <button type="button" className="st-b" onClick={async () => { setNote(''); if (await flush()) setWin('test'); }}>{theme.tests.length > 0 && <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 9, background: '#34d399' }} />}Test</button>
          <button type="button" className="st-b" data-k="main" onClick={async () => { setNote(''); if (await flush()) setWin('sell'); }}>{theme.version ? 'In the store' : 'Put in the store'}</button>
        </header>
        <nav className="st-rail" aria-label="Studio">{RAIL.filter(([k, , , on]) => on.includes(sort) && !(k === 'add' && root)).map(([k, label, I]) => <button key={k} type="button" aria-pressed={panel === k} onClick={() => openPanel(k)}><I size={20} />{k === 'page' && wid ? { pop: 'Popup', bar: 'Banner' }[wid] || 'Inside' : label}</button>)}</nav>
        <Made.Provider value={made}>
          {show[panel]()}
          <Stage slug={slug} look={theLook} app={app} tall={shopKind !== 'product'} mode={use ? 'use' : 'pick'} sel={use ? '' : sel} name={name} go={picked.go} hold={wid === 'product' || (use && areaOf(sel) === 'pp') ? 'product' : use ? '' : wid === 'pop' ? root : ''} item={item} pages={sort === 't'} day={day} device={device} on={onPage}>
            {opened && <div className="st-float" role="status"><span>The page of a product</span><button type="button" className="st-b" data-k="main" onClick={() => toProduct(opened)}><Pencil size={16} />Change this page</button></div>}
          </Stage>
          <Inspector {...edit} onAdd={root ? undefined : () => setPanel('add')} onOpen={sort === 't' ? openPanel : undefined} />
        </Made.Provider>
      </div>
      <div className="st-small"><LayoutGrid size={30} style={{ margin: 'auto', color: '#34d399' }} /><p>Studio needs a wider screen. Open it on a computer.</p><button type="button" className="st-b" onClick={leave}>Back</button></div>
      {win === 'test' && <TestWindow theme={theme} design={designText(d)} onTheme={fresh} onClose={() => setWin('')} />}
      {win === 'sell' && <SellWindow me={me} theme={theme} doc={doc} changed={changed} getRev={getRev} onTheme={fresh} onWords={() => { setWin(''); setPanel('store'); }} onClose={() => setWin('')} />}
      {clash && clash.why !== 'gone' && !left && (
        <Win title={`${clash.by || 'Somebody'} changed this ${word} too`} text={`Saved ${ago(clash.at)}. Your last changes are still on your screen and not saved.`} busy={busy} onClose={() => setLeft(true)}>
          <p className="st-note">Keep yours as another {word}, or open theirs. Opening theirs drops your last changes.</p>
          <footer><button type="button" className="st-b" disabled={busy} onClick={onReload}>Open theirs</button><button type="button" className="st-b" data-k="main" disabled={busy} onClick={mine}>Keep mine as a new {word}</button></footer>
        </Win>
      )}
      {clash?.why === 'gone' && !left && (
        <Win title={`Somebody deleted this ${word}`} text={`What you see on your screen can still be kept, as a new ${word}.`} busy={busy} onClose={() => setLeft(true)}>
          <footer><button type="button" className="st-b" disabled={busy} onClick={() => go(path())}>Let it go</button><button type="button" className="st-b" data-k="main" disabled={busy} onClick={mine}>Keep it as a new {word}</button></footer>
        </Win>
      )}
    </div>
  );
}

/** A widget that is one banner: its settings are at the right, ready ones here. */
function BarStart({ d, set }) {
  return <Side at="panel" title="A banner" text="Its words, its place and its colour are at the right."><h3 className="st-h3">Start with</h3><div className="st-starts" role="group" aria-label="Start with">{WIDGET_STARTS.bar.map(([id, name, , o]) => <button key={id} type="button" onClick={() => set({ ...widgetFrom('bar', id, d.fits), ...(d.days ? { days: true } : {}) })}><BarWire o={o.ba[0]} />{name}</button>)}</div><p className="st-note">What you wrote goes away then. Undo brings it back.</p></Side>;
}
