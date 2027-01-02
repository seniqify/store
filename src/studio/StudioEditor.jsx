// One theme, being made: the page in the middle, what it can have at the left, the
// settings of the chosen part at the right. Every change is saved by itself as a
// draft; customers see a theme only after Test (our own shops) or Sell.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Columns2, History, PanelBottom, PanelTop, LayoutGrid, Loader2, Monitor, MousePointer2, Palette, Play, Plus, Redo2, Rows3, Shapes, ShoppingBag, ShoppingCart, Smartphone, Store, Type, Undo2 } from 'lucide-react';
import { cleanDesign } from '../looks/design.mjs';
import { add, ago, designText, isPage, kindOf, newId, partName, remove, sameDoc, SHOPS } from './studioLogic.mjs';
import { studioKeep, studioOpen, studioSave } from './studioService.js';
import { areaOf, AREAS, isPiece, isRow, removePiece, removeRow } from './pieces.mjs';
import { useDraft } from './useDraft.js';
import { AddPanel, CardPanel, ColourPanel, HistoryPanel, LetterPanel, PagePanel, ShapePanel, StorePanel } from './panels.jsx';
import { Seg, Win } from './bits.jsx';
import BoardPanel from './Board.jsx';
import Inspector from './Inspector.jsx';
import SellWindow from './SellWindow.jsx';
import Stage from './Stage.jsx';
import TestWindow from './TestWindow.jsx';

const RAIL = [['page', 'Page', Rows3], ['add', 'Add', Plus], ['header', 'Header', PanelTop], ['footer', 'Footer', PanelBottom], ['cart', 'Cart', ShoppingCart], ['colours', 'Colours', Palette], ['letters', 'Letters', Type], ['shapes', 'Shapes', Shapes], ['cards', 'Products', ShoppingBag], ['store', 'For the store', Store], ['kept', 'Kept', History]];
const tidy = (draft) => ({ name: '', suits: '', line: '', about: '', match: '', ...draft, gives: Array.isArray(draft.gives) ? draft.gives : [], d: cleanDesign(draft.d) });

const Tool = ({ label, icon: Icon, ...rest }) => <button type="button" className="st-ib" aria-label={label} title={label} {...rest}><Icon size={18} /></button>;

export default function StudioEditor({ me, path }) {
  const { id } = useParams(); const [got, setGot] = useState({}); const [n, setN] = useState(0);
  useEffect(() => { let alive = true; studioOpen(id).then((t) => { if (alive) setGot({ id, n, t }); }, (e) => { if (alive) setGot({ id, n, err: e.message }); }); return () => { alive = false; }; }, [id, n]);
  const go = useNavigate(); const now = got.id === id && got.n === n ? got : {};
  if (now.t) return <Editor key={`${id}:${n}`} me={me} theme={now.t} path={path} onReload={() => setN(n + 1)} />;
  if (now.t === undefined && !now.err) return <div className="plst st-home" role="status" style={{ display: 'grid', placeItems: 'center' }}><Loader2 className="animate-spin" aria-label="Opening the theme" /></div>;
  return <div className="plst st-home" style={{ display: 'grid', placeContent: 'center', gap: 14, textAlign: 'center' }}><p>{now.err || 'This theme is gone. Somebody deleted it.'}</p><button type="button" className="st-b" onClick={() => go(path())}>All themes</button></div>;
}

function Editor({ me, theme: first, path, onReload }) {
  const go = useNavigate(); const { id } = first; const kind = kindOf(first.draft.d); const page = isPage(first.draft.d);
  const [theme, setTheme] = useState(first); const [start] = useState(() => tidy(first.draft));
  const { doc, write, undo, redo, back, forth, flush, save, clash, setRev, getRev } = useDraft(id, start, first.rev); const { d } = doc;
  const [panel, setPanel] = useState(page ? 'colours' : 'page'); const [picked, setPicked] = useState({ key: '', go: 0 }); const [here, setHere] = useState({});
  const [device, setDevice] = useState('both'); const [use, setUse] = useState(false); const [slug, setSlug] = useState(SHOPS[kind][0][0]);
  const [win, setWin] = useState(''); const [left, setLeft] = useState(false); const [busy, setBusy] = useState(false); const [note, setNote] = useState('');

  const set = useCallback((to, key) => write({ d: to }, key), [write]);
  const fresh = (t) => { setRev(t.rev); setTheme(t); };
  const leave = async () => { if (await flush()) go(path()); else if (!clash) setNote('The last change is not saved yet. Wait for the connection, or it is lost.'); };

  /* ── the chosen part ── */
  const choose = useCallback((key, scroll = false) => setPicked((p) => ({ key, go: scroll ? p.go + 1 : 0 })), []);
  const pick = useCallback((key) => { if (page) return; choose(key); const w = areaOf(key); setPanel((p) => (w ? AREAS[w].key : ['page', 'add'].includes(p) ? p : 'page')); }, [choose, page]);
  // The cart is open on the page for as long as something of it is chosen.
  const openPanel = (k) => { setPanel(k); const w = areaOf(k); if (w ? areaOf(picked.key) !== w : areaOf(picked.key) === 'ct') choose(w ? k : '', true); };
  const seen = useCallback((w, keys) => setHere((h) => ({ ...h, [w]: keys })), []);
  const name = partName(d, picked.key); const sel = page || !name ? '' : picked.key;
  const addPart = (t) => { const r = add(d, t, sel); set(r.d); choose(r.key, true); };
  const onKey = useCallback((k, shift) => (k === 'y' || shift ? redo() : undo()), [redo, undo]);
  useEffect(() => {
    const on = (e) => {
      if (win || clash || e.target.closest?.('input, textarea, select')) return; const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); onKey(k, e.shiftKey); }
      else if (k === 'escape') choose(areaOf(sel) === 'ct' && sel !== 'cart' ? 'cart' : '');
      else if (k === 'delete' && /:/.test(sel)) { const w = areaOf(sel); const next = isPiece(sel) ? removePiece(d, sel) : isRow(sel) ? removeRow(d, sel) : w ? d : remove(d, sel); if (next !== d) { set(next); choose(w === 'ct' ? 'cart' : ''); } }
    };
    window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on);
  }, [win, clash, onKey, choose, sel, d, set]);

  const look = useMemo(() => ({ id, d, name: doc.name }), [id, d, doc.name]);
  const shops = SHOPS[kind]; const shop = shops.find(([s]) => s === slug)?.[1];
  const sold = (theme.versions || []).find((v) => v.kind === 'live'); const changed = theme.version > 0 && !sameDoc(doc, sold?.data);
  const state = theme.version === 0 ? 'Not in the store yet' : changed ? `Version ${theme.version} is in the store, this is newer` : theme.on_sale ? `Version ${theme.version} is in the store` : 'Out of the store';
  const keep = async (label) => { setBusy(true); setNote(''); try { if (await flush()) { fresh(await studioKeep(id, label)); setNote('Kept.'); } } catch (e) { setNote(e.message); } finally { setBusy(false); } };
  // Somebody else saved in the meantime: nothing of either is lost.
  const mine = async () => { setBusy(true); const to = newId(); try { const r = await studioSave(to, 0, { ...doc, name: `${doc.name || 'New theme'} (${me.name || 'mine'})`.slice(0, 40) }); if (r.ok) go(path(`t/${to}`)); } catch (e) { setNote(e.message); } finally { setBusy(false); } };

  const show = { page: () => <PagePanel d={d} set={set} sel={sel} choose={choose} here={[...new Set([...(here.dk || []), ...(here.ph || [])])]} shop={shop} />, add: () => <AddPanel d={d} onAdd={addPart} />, ...Object.fromEntries(Object.entries(AREAS).map(([w, { key }]) => [key, () => <BoardPanel key={w} w={w} d={d} set={set} sel={sel} choose={choose} />])), colours: () => <ColourPanel d={d} set={set} />, letters: () => <LetterPanel d={d} set={set} shop={doc.name} />, shapes: () => <ShapePanel d={d} set={set} />, cards: () => <CardPanel d={d} set={set} />, store: () => <StorePanel doc={doc} write={write} />,
    kept: () => <HistoryPanel theme={theme} busy={busy} onKeep={keep} onBring={(v) => { write(tidy(v.data)); setNote('Brought back. Undo takes you to where you were.'); }} /> };

  return (
    <div className="plst">
      <div className="st-ed">
        <header className="st-top">
          <Tool label="All themes" icon={ArrowLeft} onClick={leave} />
          <button type="button" className="st-name" onClick={() => setPanel('store')}><b>{doc.name || 'New theme'}</b><small className="st-save" data-s={save.s} role="status">{save.s === 'busy' ? 'Saving…' : save.s === 'bad' ? save.text : state}</small></button>
          <select aria-label="Look at it with" value={slug} onChange={(e) => { setHere({}); setSlug(e.target.value); }}>{shops.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>
          <div className="st-seg" role="group" aria-label="Screen">{[['both', 'Both', Columns2], ['dk', 'Computer', Monitor], ['ph', 'Phone', Smartphone]].map(([k, n, I]) => <button key={k} type="button" aria-label={n} title={n} aria-pressed={device === k} onClick={() => setDevice(k)}><I size={17} /></button>)}</div>
          <Tool label="Undo" icon={Undo2} disabled={!back} onClick={undo} /><Tool label="Redo" icon={Redo2} disabled={!forth} onClick={redo} />
          <span style={{ flex: 1 }} />
          {(note || save.why) && <span className="st-note" role="status" style={{ maxWidth: 320 }}>{note || save.why}</span>}
          {!page && <Seg label="Mouse" all={[[false, <><MousePointer2 size={16} />Change</>], [true, <><Play size={16} />Use</>]]} value={use} onChange={setUse} />}
          <button type="button" className="st-b" onClick={async () => { setNote(''); if (await flush()) setWin('test'); }}>{theme.tests.length > 0 && <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 9, background: '#34d399' }} />}Test</button>
          <button type="button" className="st-b" data-k="main" onClick={async () => { setNote(''); if (await flush()) setWin('sell'); }}>{theme.version ? 'In the store' : 'Put in the store'}</button>
        </header>
        <nav className="st-rail" aria-label="Studio">{RAIL.filter(([k]) => !page || !['page', 'add', 'header', 'footer', 'cart', 'cards'].includes(k)).map(([k, label, I]) => <button key={k} type="button" aria-pressed={panel === k} onClick={() => openPanel(k)}><I size={20} />{label}</button>)}</nav>
        {show[panel]()}
        <Stage slug={slug} look={look} mode={use || page ? 'use' : 'pick'} sel={sel} name={name} go={picked.go} device={device} onPick={pick} onHere={seen} onKey={onKey} />
        <Inspector d={d} set={set} sel={sel} choose={choose} onAdd={() => setPanel('add')} />
      </div>
      <div className="st-small"><LayoutGrid size={30} style={{ margin: 'auto', color: '#34d399' }} /><p>Studio needs a wider screen. Open it on a computer.</p><button type="button" className="st-b" onClick={leave}>All themes</button></div>
      {win === 'test' && <TestWindow theme={theme} design={designText(d)} onTheme={fresh} onClose={() => setWin('')} />}
      {win === 'sell' && <SellWindow me={me} theme={theme} doc={doc} changed={changed} getRev={getRev} onTheme={fresh} onWords={() => { setWin(''); setPanel('store'); }} onClose={() => setWin('')} />}
      {clash && clash.why !== 'gone' && !left && (
        <Win title={`${clash.by || 'Somebody'} changed this theme too`} text={`Saved ${ago(clash.at)}. Your last changes are still on your screen and not saved.`} busy={busy} onClose={() => setLeft(true)}>
          <p className="st-note">Keep yours as another theme, or open theirs. Opening theirs drops your last changes.</p>
          <footer><button type="button" className="st-b" disabled={busy} onClick={onReload}>Open theirs</button><button type="button" className="st-b" data-k="main" disabled={busy} onClick={mine}>Keep mine as a new theme</button></footer>
        </Win>
      )}
      {clash?.why === 'gone' && !left && (
        <Win title="Somebody deleted this theme" text="What you see on your screen can still be kept, as a new theme." busy={busy} onClose={() => setLeft(true)}>
          <footer><button type="button" className="st-b" disabled={busy} onClick={() => go(path())}>Let it go</button><button type="button" className="st-b" data-k="main" disabled={busy} onClick={mine}>Keep it as a new theme</button></footer>
        </Win>
      )}
    </div>
  );
}
