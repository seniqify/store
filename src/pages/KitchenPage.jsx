// The kitchen screen: pocketlink.store/<shop>/kitchen, on any tablet, old phone
// or TV in the kitchen. Opens with the kitchen PIN (Manage › Tables ›
// Settings) or the owner's PIN. One card per dish, from tables and online
// orders, oldest first, in three columns: New → Cooking → Ready. A chime when a
// new dish lands, a bell when one must stop, and a paper slip per dish when a
// printer is connected. Big kitchens pick their own part (tandoor, drinks…).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChefHat, Volume2, VolumeX, Lock, WifiOff, Settings2, Undo2 } from 'lucide-react';
import { DishCard, StopCard } from '../components/kitchen/KitchenCards';
import KitchenPanel from '../components/kitchen/KitchenPanel';
import SlipPrinter from '../components/kitchen/SlipPrinter';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors } from '../utils/pinGate';
import { playOrderChime, playTableBell, soundReady } from '../utils/notifySound';
import { clock } from '../utils/dine';
import { KITCHEN_NEXT, kitchenCards, printedKeys, slipsToPrint } from '../utils/dineFlow';
import { dineKitchen, dineLineSet, dineKitchenLine, dineCantMake, dineStopSeen, dineOffSet } from '../utils/dineService';
import { storeLogin, storeLogout, loginWords } from '../utils/storeLogin';

const hashKey = (slug) => `pl_kitchen_${slug}`;
const partKey = (slug) => `pl_kitchen_part_${slug}`;
const slipsKey = (slug) => `pl_kitchen_slips_${slug}`;    // the slips this device printed
const SOUND_KEY = 'pl_kitchen_sound';
const PAPER_KEY = 'pl_kitchen_paper';                      // '' | '80' | '58' (mm)
const paperPartKey = (slug) => `pl_kitchen_paper_part_${slug}`;
const readSet = (k) => { try { const a = JSON.parse(read(k) || '[]'); return new Set(Array.isArray(a) ? a : []); } catch { return new Set(); } };
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/** No answer for this long: say so, in red. Cooks must never trust an old screen. */
const LOST_MS = 14000;

const COLUMNS = [
  { key: 'new',     title: 'New',            dot: 'bg-blue-600' },
  { key: 'cooking', title: 'Cooking',        dot: 'bg-amber-500' },
  { key: 'ready',   title: 'Ready',          dot: 'bg-green-600' },
];
export default function KitchenPage() {
  const { businessSlug } = useParams();
  const slug = String(businessSlug || '').toLowerCase();
  const [config, setConfig] = useState(null);
  const [hash, setHash] = useState(() => read(hashKey(slug)));
  const [data, setData] = useState(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(() => read(SOUND_KEY) !== '0');
  const [col, setCol] = useState('new');
  const [now, setNow] = useState(() => Date.now());
  const [lastOk, setLastOk] = useState(0);        // when the orders last arrived
  const [unsaved, setUnsaved] = useState('');
  const [muted, setMuted] = useState(false);      // the browser blocks sound until a tap
  const [part, setPart] = useState(() => read(partKey(slug)) || '');
  const [paper, setPaper] = useState(() => read(PAPER_KEY) || '');
  const [paperPart, setPaperPart] = useState(() => read(paperPartKey(slug)) || '');   // the part whose slips print here
  const [panel, setPanel] = useState(false);
  const [undo, setUndo] = useState(null);         // the last tap: { card, was }
  const [busyOff, setBusyOff] = useState('');
  const [printing, setPrinting] = useState([]);
  const seen = useRef(null);
  const printed = useRef(null);
  const truth = useRef(null);                     // the last thing the database said
  const turn = useRef(0);                         // an answer asked before the last tap is old news

  useEffect(() => {
    let alive = true;
    loadBusiness(slug).then((c) => { if (alive) setConfig(c || false); });
    return () => { alive = false; };
  }, [slug]);

  const load = useCallback(async (h) => {
    const mine = turn.current;
    try {
      const d = await dineKitchen(slug, h);
      if (mine === turn.current) { truth.current = d; setData(d); }
      setNow(Date.now());
      setLastOk(Date.now());
      return true;
    } catch (e) {
      if (e.code === '42501') { write(hashKey(slug), null); setHash(null); setData(null); return false; }
      return e.code ? e.message : '';
    }
  }, [slug]);

  // Every 5 seconds while signed in.
  useEffect(() => {
    if (!hash) return undefined;
    let alive = true;
    const tick = () => { if (alive) { setNow(Date.now()); load(hash).then((r) => { if (alive && r) setErr(r === true ? '' : r); }); } };
    tick();
    const id = setInterval(tick, 5000);
    return () => { alive = false; clearInterval(id); };
  }, [hash, load]);

  // Without internet the last orders stay on screen; the red bar says how old
  // they are, and it rings once so somebody looks.
  const lost = Boolean(data) && lastOk > 0 && now - lastOk > LOST_MS;
  useEffect(() => { if (lost && sound) playTableBell(); }, [lost, sound]);

  // A tablet that restarted by itself: the browser keeps it silent until one tap.
  const signedIn = Boolean(hash && data);
  useEffect(() => {
    if (!signedIn) return undefined;
    const check = () => setMuted(!soundReady());
    const id = setTimeout(check, 800);
    const tap = () => { soundReady(); setTimeout(check, 300); };
    document.addEventListener('pointerdown', tap);
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', tap); };
  }, [signedIn]);

  // Keep the screen awake on tablets that support it.
  useEffect(() => {
    if (!hash || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    const take = async () => { try { lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } };
    take();
    const again = () => { if (!document.hidden) take(); };
    document.addEventListener('visibilitychange', again);
    return () => { document.removeEventListener('visibilitychange', again); try { lock?.release(); } catch { /* gone */ } };
  }, [hash]);

  const products = useMemo(() => (config && config.products) || [], [config]);
  const parts = useMemo(() => data?.parts || [], [data]);
  const shownPart = parts.some((p) => p.id === part) ? part : '';
  const { cards, stops, waiting } = useMemo(() => kitchenCards(data, { products, now }), [data, products, now]);
  const inPart = useCallback((c) => !shownPart || c.part === shownPart, [shownPart]);
  const partName = (c) => parts.find((p) => p.id === c.part)?.name || '';

  // A chime for a dish that was not here before (not on the first look), a bell for a stop.
  useEffect(() => {
    if (!data) return;
    const keys = new Set([...cards.map((c) => c.key), ...stops.map((c) => `${c.key}-x`)]);
    if (seen.current && sound) {
      if (stops.some((c) => inPart(c) && !seen.current.has(`${c.key}-x`))) playTableBell();
      else if (cards.some((c) => inPart(c) && !seen.current.has(c.key))) playOrderChime();
    }
    seen.current = keys;
  }, [cards, stops, data, sound, inPart]);

  // Paper: what this device has not printed yet, a batch at a time.
  const printPart = parts.some((p) => p.id === paperPart) ? paperPart : '';
  useEffect(() => {
    if (!paper || !data || !config || printing.length) return undefined;
    printed.current ??= readSet(slipsKey(slug));
    const next = slipsToPrint({ cards, stops }, printed.current, printPart);
    if (!next.length) return undefined;
    const id = setTimeout(() => {
      // Remember first: a slip that prints twice is cooked twice.
      for (const k of printedKeys(next)) printed.current.add(k);
      write(slipsKey(slug), JSON.stringify([...printed.current].slice(-600)));
      setPrinting(next);
    }, 0);
    return () => clearTimeout(id);
  }, [paper, data, config, cards, stops, printPart, printing, slug]);

  /** From now on: dishes already on the screen don't print all at once. */
  const skipOld = () => {
    printed.current = new Set([...readSet(slipsKey(slug)), ...printedKeys(slipsToPrint({ cards, stops }, new Set())), ...stops.map((c) => `${c.key}-x`)]);
    write(slipsKey(slug), JSON.stringify([...printed.current].slice(-600)));
  };
  const choosePaper = (v) => { if (v && !paper) skipOld(); setPaper(v); write(PAPER_KEY, v || null); };
  const choosePaperPart = (v) => { skipOld(); setPaperPart(v); write(paperPartKey(slug), v || null); };
  const testSlip = () => setPrinting([{ slip: 'new', slipKey: `test-${Date.now()}`, kind: 'table', kot: 'TEST', at: new Date().toISOString(), place: 'Table 1', no: 1, of: 1, qty: 2, name: 'Test dish', asks: ['no_onion'], note: 'It works', by: 'PocketLink', part: '' }]);

  // "Undo" stays for a few seconds after a tap.
  useEffect(() => {
    if (!undo) return undefined;
    const id = setTimeout(() => setUndo(null), 7000);
    return () => clearTimeout(id);
  }, [undo]);

  const colors = pinColors(config?.theme?.primary, '#c2410c');

  const signIn = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) { setErr('Type the 4-digit PIN.'); return; }
    setBusy(true); setErr('');
    const r = await storeLogin(slug, pin, true);
    if (!r.ok) { setBusy(false); setErr(loginWords(r, 'That PIN did not match. Use the kitchen PIN from Manage › Tables › Settings.')); return; }
    const h = r.token;
    const ok = await load(h);
    setBusy(false);
    if (ok === true) { write(hashKey(slug), h); setHash(h); setPin(''); playOrderChime(); }
    else setErr(ok === false ? 'That PIN did not match. Use the kitchen PIN from Manage › Tables › Settings.' : ok || 'No internet. Please try again.');
  };

  /** Show a tap at once; what the database says next is the truth. */
  const paint = (c, stage) => setData((d) => {
    if (!d) return d;
    if (c.kind === 'table') return { ...d, rounds: d.rounds.map((r) => (r.id === c.id ? { ...r, items: r.items.map((l) => (l.lid === c.lid ? { ...l, st: stage } : l)) } : r)) };
    return { ...d, orders: d.orders.map((o) => (o.id === c.id ? { ...o, lines: { ...o.lines, [c.n]: stage } } : o)) };
  });
  const save = async (fn, what) => {
    turn.current += 1; setUnsaved('');
    try { await fn(); } catch (e) {
      // Not saved: say so, and put the card back so the same button works again.
      if (truth.current) setData(truth.current);
      setUndo(null);
      setUnsaved(e.code && e.code !== '42501' ? `${what}: ${e.message}` : `${what} was not saved. Press the button again when the internet is back.`);
    }
    turn.current += 1;
    load(hash);
  };
  const send = (c, stage) => (c.kind === 'table' ? dineLineSet(slug, hash, c.id, c.lid, stage) : dineKitchenLine(slug, hash, c.id, c.n, stage));
  const move = (c) => {
    const next = KITCHEN_NEXT[c.stage];
    paint(c, next); setUndo({ card: c, to: next });
    save(() => send(c, next), `${c.place}, ${c.name}`);
  };
  const undoLast = () => {
    const { card } = undo;
    setUndo(null); paint(card, card.stage);
    save(() => send(card, card.stage), `${card.place}, ${card.name}`);
  };
  const cantMake = (c, from) => {
    setData((d) => ({ ...d, rounds: d.rounds.map((r) => (r.id === c.id ? { ...r, items: r.items.filter((l) => l.lid !== c.lid) } : r)) }));
    save(() => dineCantMake(slug, hash, c.id, c.lid, from), `${c.place}, ${c.name}`);
  };
  const stopSeen = (c) => {
    setData((d) => ({ ...d, rounds: d.rounds.map((r) => (r.id === c.id ? { ...r, stops: r.stops.filter((g) => g.lid !== c.lid) } : r)) }));
    save(() => dineStopSeen(slug, hash, c.id, c.lid), `${c.place}, ${c.name}`);
  };
  const backOnMenu = async (id) => { setBusyOff(id); await save(() => dineOffSet(slug, hash, id, false), 'The menu'); setBusyOff(''); };

  const lock = () => { storeLogout(slug, hash); write(hashKey(slug), null); setHash(null); setData(null); };
  const toggleSound = () => { const v = !sound; setSound(v); write(SOUND_KEY, v ? '1' : '0'); if (v) playOrderChime(); };

  if (config === false) {
    return <div className="min-h-screen grid place-items-center p-6 text-center text-gray-700">This restaurant was not found.</div>;
  }

  if (!hash || !data) {
    return (
      <div className="min-h-screen bg-[#061310] flex items-center justify-center p-4"
           style={{ backgroundImage: `radial-gradient(circle at 85% 0%, ${colors.accent}40, transparent 45%)` }}>
        <form onSubmit={signIn} className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 text-center">
          <span className="mx-auto w-14 h-14 rounded-2xl grid place-items-center text-white" style={{ backgroundColor: colors.button }}><ChefHat size={28} /></span>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900">Kitchen screen</h1>
            <p className="text-sm text-gray-600 mt-1">{config?.businessName || 'Loading…'}</p>
          </div>
          <label htmlFor="kitchen-pin" className="block text-sm font-bold text-gray-800">Kitchen PIN</label>
          <input id="kitchen-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            className="w-40 mx-auto block h-14 text-center text-2xl tracking-[0.5em] border border-gray-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-gray-300" />
          {err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
          <button type="submit" disabled={busy || hash != null}
            className="w-full h-12 rounded-xl text-white font-extrabold disabled:opacity-60" style={{ backgroundColor: colors.button }}>
            {busy || hash ? 'Opening…' : 'Open the kitchen'}
          </button>
          <p className="text-xs text-gray-600 leading-relaxed">Set the kitchen PIN in Manage › Tables › Settings. Cooks see only orders: no money, no settings.</p>
        </form>
      </div>
    );
  }

  const mine = cards.filter(inPart);
  const byCol = Object.fromEntries(COLUMNS.map((c) => [c.key, mine.filter((t) => t.stage === c.key)]));
  const myStops = stops.filter(inPart);
  const count = (key) => byCol[key].length + (key === 'new' ? myStops.length : 0);
  const waitingIn = (id) => cards.filter((c) => (!id || c.part === id) && c.stage !== 'ready').length;
  const pickPart = (id) => { setPart(id); write(partKey(slug), id || null); };
  const off = (data.off || []).map((id) => ({ id: String(id), name: products.find((p) => String(p.id) === String(id))?.name || 'A dish' }));

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#eceeed] text-gray-900">
      <header className="h-[68px] flex-shrink-0 px-4 bg-white border-b border-gray-200 flex items-center gap-3">
        <span className="w-[42px] h-[42px] rounded-xl grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: colors.button }}><ChefHat size={22} /></span>
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-extrabold leading-tight">Kitchen</h1>
          <p className="text-xs sm:text-[13px] text-gray-600 truncate">{config?.businessName} · tables, delivery and takeaway</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={toggleSound} aria-pressed={sound}
            className={`h-11 px-3 rounded-xl border flex items-center gap-2 text-sm font-bold ${sound ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-700'}`}>
            {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}<span className="hidden sm:inline">{sound ? 'Sound on' : 'Sound off'}</span>
          </button>
          <span className="hidden sm:flex h-11 px-3.5 rounded-xl bg-gray-100 items-center text-lg font-extrabold tabular-nums">{clock(new Date(now).toISOString())}</span>
          <button type="button" onClick={() => setPanel(true)} aria-label="Kitchen settings: paper slips and sold out dishes" className="w-11 h-11 rounded-xl border border-gray-300 bg-white grid place-items-center text-gray-700"><Settings2 size={18} /></button>
          <button type="button" onClick={lock} aria-label="Lock the kitchen screen" className="w-11 h-11 rounded-xl border border-gray-300 bg-white grid place-items-center text-gray-700"><Lock size={18} /></button>
        </div>
      </header>

      {lost && (
        <p role="alert" className="px-4 py-3 bg-red-700 text-white text-[17px] font-extrabold flex items-center gap-3">
          <WifiOff size={22} className="flex-shrink-0" />
          <span>No internet. New orders are not coming in. Last updated {clock(new Date(lastOk).toISOString())}.</span>
        </p>
      )}
      {unsaved && !lost && (
        <button type="button" onClick={() => setUnsaved('')} className="w-full px-4 py-3 bg-amber-100 text-amber-950 text-[15px] font-bold text-left">{unsaved}</button>
      )}
      {sound && muted && !lost && (
        <button type="button" onClick={() => { playOrderChime(); }} className="w-full px-4 py-3 bg-amber-300 text-amber-950 text-[17px] font-extrabold flex items-center justify-center gap-2.5">
          <Volume2 size={21} /> Tap here to turn on the sound
        </button>
      )}

      {parts.length > 0 && (
        <div className="flex gap-2 px-3 pt-3 overflow-x-auto no-scrollbar flex-shrink-0" role="group" aria-label="Part of the kitchen">
          {[{ id: '', name: 'Whole kitchen' }, ...parts].map((p) => (
            <button key={p.id || 'all'} type="button" aria-pressed={shownPart === p.id} onClick={() => pickPart(p.id)}
              className={`flex-shrink-0 h-11 px-4 rounded-xl border text-[15px] font-extrabold flex items-center gap-2 ${shownPart === p.id ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-900'}`}>
              {p.name}{waitingIn(p.id) > 0 && <span className={`min-w-[26px] h-[26px] px-1.5 rounded-full grid place-items-center text-[13px] ${shownPart === p.id ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'}`}>{waitingIn(p.id)}</span>}
            </button>
          ))}
        </div>
      )}
      {waiting.length > 0 && (
        <p className="mx-3 mt-3 px-3.5 py-2.5 rounded-xl bg-sky-100 text-sky-950 text-[15px] font-bold flex-shrink-0">
          {waiting.length} {waiting.length === 1 ? 'order' : 'orders'} with the waiter: {waiting.join(', ')}
        </p>
      )}

      <div className="lg:hidden flex gap-2 p-3 pb-0">
        {COLUMNS.map((c) => (
          <button key={c.key} type="button" aria-pressed={col === c.key} onClick={() => setCol(c.key)}
            className={`flex-1 h-11 rounded-xl text-sm font-extrabold border ${col === c.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-800 border-gray-300'}`}>
            {c.title} ({count(c.key)})
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-3 gap-3.5 p-3.5">
        {COLUMNS.map((c) => (
          <section key={c.key} aria-label={c.title}
            className={`${col === c.key ? 'flex' : 'hidden'} lg:flex min-h-0 flex-col gap-2.5 bg-[#f7f7f6] rounded-[18px] p-3 border border-gray-200`}>
            <div className="flex items-center gap-2.5 px-1">
              <span className={`w-3 h-3 rounded-full ${c.dot}`} />
              <h2 className="text-lg font-extrabold">{c.title}</h2>
              <span className="ml-auto min-w-[30px] h-7 px-2 rounded-full bg-gray-900 text-white text-sm font-extrabold grid place-items-center">{count(c.key)}</span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5">
              {count(c.key) === 0 && <p className="text-center text-[15px] text-gray-600 pt-5">Nothing here</p>}
              {c.key === 'new' && myStops.map((t) => <StopCard key={`${t.key}-x`} card={t} onSeen={stopSeen} />)}
              {byCol[c.key].map((t) => <DishCard key={t.key} card={t} partName={shownPart ? '' : partName(t)} onNext={move} onCant={cantMake} />)}
            </div>
          </section>
        ))}
      </div>

      {undo && (
        <div role="status" className="fixed z-30 left-1/2 -translate-x-1/2 bottom-4 w-[calc(100%-24px)] max-w-md rounded-2xl bg-gray-900 text-white pl-4 pr-2 py-2 flex items-center gap-3 shadow-lg">
          <span className="flex-1 min-w-0 text-[15px] font-bold truncate">{undo.card.name}: {{ cooking: 'cooking', ready: 'ready', served: 'gone from the screen' }[undo.to]}</span>
          <button type="button" onClick={undoLast} className="h-12 px-4 rounded-xl bg-white text-gray-900 text-[15px] font-extrabold flex items-center gap-2"><Undo2 size={18} /> Undo</button>
        </div>
      )}
      {panel && <KitchenPanel paper={paper} onPaper={choosePaper} parts={parts} part={printPart} onPart={choosePaperPart} onTest={testSlip} off={off} onBack={backOnMenu} busy={busyOff} onClose={() => setPanel(false)} />}
      <SlipPrinter slips={printing} width={paper} partName={partName} onDone={() => setPrinting([])} />
    </div>
  );
}
