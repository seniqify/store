// The kitchen screen: pocketlink.store/<shop>/kitchen, on any tablet, old phone
// or TV in the kitchen. Opens with the kitchen PIN (Manage › Tables ›
// Settings) or the owner's PIN. Table orders and online orders, oldest first,
// in three columns: New → Cooking → Ready. A chime when a new ticket lands.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ChefHat, Volume2, VolumeX, Lock, WifiOff } from 'lucide-react';
import FoodMark from '../components/product/FoodMark';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors } from '../utils/pinGate';
import { playOrderChime, playTableBell, soundReady } from '../utils/notifySound';
import { kitchenTickets, kitchenButton, KITCHEN_NEXT, clock } from '../utils/dine';
import { askWords } from '../utils/menuText';
import { kitchenHash, dineKitchen, dineRoundSet, dineKitchenOrder } from '../utils/dineService';

const hashKey = (slug) => `pl_kitchen_${slug}`;
const SOUND_KEY = 'pl_kitchen_sound';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/** No answer for this long: say so, in red. Cooks must never trust an old screen. */
const LOST_MS = 14000;

const COLUMNS = [
  { key: 'new',     title: 'New',            dot: 'bg-blue-600' },
  { key: 'cooking', title: 'Cooking',        dot: 'bg-amber-500' },
  { key: 'ready',   title: 'Ready to serve', dot: 'bg-green-600' },
];
const BUTTON_CLASS = {
  new:     'bg-blue-700 text-white',
  cooking: 'bg-green-700 text-white',
  ready:   'bg-white text-gray-900 border border-gray-400',
};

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
  const seen = useRef(null);

  useEffect(() => {
    let alive = true;
    loadBusiness(slug).then((c) => { if (alive) setConfig(c || false); });
    return () => { alive = false; };
  }, [slug]);

  const load = useCallback(async (h) => {
    try {
      const d = await dineKitchen(slug, h);
      setData(d);
      setNow(Date.now());
      setLastOk(Date.now());
      return true;
    } catch (e) {
      if (e.code === '42501') { write(hashKey(slug), null); setHash(null); setData(null); }
      return false;
    }
  }, [slug]);

  // Every 5 seconds while signed in.
  useEffect(() => {
    if (!hash) return undefined;
    let alive = true;
    const tick = () => { if (alive) { setNow(Date.now()); load(hash); } };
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

  const tickets = useMemo(() => {
    const list = kitchenTickets(data, now);
    const products = (config && config.products) || [];
    const typeOf = new Map(products.map((p) => [String(p.id), p.foodType || '']));
    const names = new Map(products.map((p) => [String(p.name), p.foodType || '']));
    return list.map((t) => ({ ...t, items: t.items.map((i) => ({ ...i, foodType: i.foodType || typeOf.get(String(i.productId)) || names.get(i.name) || '' })) }));
  }, [data, now, config]);

  // Chime for tickets that were not on the screen before (not on first load).
  useEffect(() => {
    if (!data) return;
    const keys = new Set(tickets.map((t) => t.key));
    if (seen.current) {
      const fresh = tickets.some((t) => !seen.current.has(t.key));
      if (fresh && sound) playOrderChime();
    }
    seen.current = keys;
  }, [tickets, data, sound]);

  const colors = pinColors(config?.theme?.primary, '#c2410c');

  const signIn = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) { setErr('Type the 4-digit PIN.'); return; }
    setBusy(true); setErr('');
    const h = await kitchenHash(pin);
    const ok = await load(h);
    setBusy(false);
    if (ok) { write(hashKey(slug), h); setHash(h); setPin(''); playOrderChime(); }
    else setErr('That PIN did not match. Use the kitchen PIN from Manage › Tables › Settings.');
  };

  const move = async (t) => {
    const next = KITCHEN_NEXT[t.stage];
    const before = data;
    setUnsaved('');
    setData((d) => {
      if (!d) return d;
      if (t.kind === 'table') return { ...d, rounds: d.rounds.map((r) => (r.id === t.id ? { ...r, status: next } : r)) };
      return { ...d, orders: d.orders.map((o) => (o.id === t.id ? { ...o, kitchen: next } : o)) };
    });
    try {
      if (t.kind === 'table') await dineRoundSet(slug, hash, t.id, next);
      else await dineKitchenOrder(slug, hash, t.id, next);
    } catch {
      // Not saved: put the ticket back, never show it as done.
      setData(before);
      setUnsaved(`${t.title} was not saved. Press the button again when the internet is back.`);
    }
    load(hash);
  };

  const cantMake = async (t) => {
    if (!window.confirm(`Cancel this order for ${t.title}? The table and the counter see it as cancelled.`)) return;
    try { await dineRoundSet(slug, hash, t.id, 'cancelled'); } catch { /* refresh shows the truth */ }
    load(hash);
  };

  const lock = () => { write(hashKey(slug), null); setHash(null); setData(null); };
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

  const byCol = Object.fromEntries(COLUMNS.map((c) => [c.key, tickets.filter((t) => t.stage === c.key)]));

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

      <div className="lg:hidden flex gap-2 p-3 pb-0">
        {COLUMNS.map((c) => (
          <button key={c.key} type="button" aria-pressed={col === c.key} onClick={() => setCol(c.key)}
            className={`flex-1 h-11 rounded-xl text-sm font-extrabold border ${col === c.key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-800 border-gray-300'}`}>
            {c.title} ({byCol[c.key].length})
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
              <span className="ml-auto min-w-[30px] h-7 px-2 rounded-full bg-gray-900 text-white text-sm font-extrabold grid place-items-center">{byCol[c.key].length}</span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5">
              {byCol[c.key].length === 0 && <p className="text-center text-[15px] text-gray-600 pt-5">Nothing here</p>}
              {byCol[c.key].map((t) => (
                <article key={t.key} className={`bg-white rounded-2xl p-3.5 space-y-3 shadow-sm ${t.late ? 'border-2 border-red-600' : 'border border-gray-200'}`}>
                  <div className="flex items-start gap-2.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-[22px] font-extrabold leading-tight">{t.title}</p>
                      <p className="text-[13px] font-bold text-gray-600 mt-1">{t.sub}</p>
                    </div>
                    <span className={`flex-shrink-0 h-8 px-2.5 rounded-[10px] flex items-center text-[15px] font-extrabold ${t.late ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-900'}`}>
                      {t.mins} min{t.late ? ' · late' : ''}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {t.items.map((i, n) => (
                      <p key={n} className="flex items-center gap-2.5 text-lg leading-snug">
                        {i.foodType ? <FoodMark type={i.foodType} size={15} /> : <span className="w-[15px]" />}
                        <b className="min-w-[34px]">{i.qty} ×</b>
                        <span>
                          {i.name}{i.variant ? <span className="text-gray-600"> ({i.variant})</span> : null}
                          {i.asks?.length > 0 && <span className="block text-[15px] font-extrabold text-red-700">{askWords(i.asks)}</span>}
                        </span>
                      </p>
                    ))}
                  </div>
                  {t.note && <p className="px-2.5 py-2 rounded-[10px] bg-amber-100 border border-amber-300 text-[15px] font-bold text-amber-950">{t.note}</p>}
                  <button type="button" onClick={() => move(t)} className={`w-full h-[52px] rounded-xl text-[17px] font-extrabold ${BUTTON_CLASS[t.stage]}`}>
                    {kitchenButton(t)}
                  </button>
                  {t.kind === 'table' && t.stage !== 'ready' && (
                    <button type="button" onClick={() => cantMake(t)} className="w-full min-h-[40px] text-[13px] font-semibold text-gray-600 underline underline-offset-2">
                      Can't make it: cancel this order
                    </button>
                  )}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
