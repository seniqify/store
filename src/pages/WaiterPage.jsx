// The waiter's phone: pocketlink.store/<shop>/waiter. Each waiter opens it with
// their own PIN (Manage › Tables › Settings), and every change carries their
// name. Three tabs: orders to check and guests to answer, dishes to carry out,
// and the tables. It rings while something waits, and with "Ring this phone"
// on, also when the screen is locked. A waiter never sees sales, phone numbers,
// menu prices to edit, or the owner's settings: the database does not send them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BellRing, ChevronLeft, Check, Delete, ListChecks, Lock, Plus, UserRound, Users, Utensils, Volume2, WifiOff } from 'lucide-react';
import CheckOrder from '../components/dine/CheckOrder';
import { AskCard, CallCard, CantCard, Card, DARK, HeldCard, LIGHT, ReadyCard, RoundCard } from '../components/dine/FloorCards';
import DineOrderModal from '../components/manage/DineOrderModal';
import IphoneGuide from '../pwa/IphoneGuide';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors } from '../utils/pinGate';
import { hashPin } from '../utils/pinHash';
import { TABLE_LOOK, clock, inr, placeName, tableState } from '../utils/dine';
import { floorAlerts, floorKeys, ownerOnly, plural, readyTables, takenOver, withOff } from '../utils/dineFlow';
import { floorApi } from '../utils/dineService';
import { playTableBell, buzz, soundReady } from '../utils/notifySound';
import { currentSubscription, devicePlatform, enablePush, isStandalone, pushSupported, registerServiceWorker, setPageApp } from '../pwa/pwa.js';
import { useServerNow } from '../hooks/useServerNow';

const hashKey = (slug) => `pl_waiter_${slug}`;
const ringKey = (slug) => `pl_waiter_ring_${slug}`;       // this phone's push address, once it rings when locked
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

const POLL_MS = 5000;
const LOST_MS = 16000;
/** While something waits, ring again this often. */
const RING_MS = 60000;
const PAID_BY = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card']];

export default function WaiterPage() {
  const { businessSlug } = useParams();
  const slug = String(businessSlug || '').toLowerCase();
  const [config, setConfig] = useState(null);
  const [hash, setHash] = useState(() => read(hashKey(slug)));
  const [board, setBoard] = useState(null);
  const [tab, setTab] = useState('check');
  const [openRound, setOpenRound] = useState(null);     // round id being checked
  const [tableId, setTableId] = useState(null);
  const [orderFor, setOrderFor] = useState(null);       // table id
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [muted, setMuted] = useState(false);
  const turn = useRef(0);
  const now = useServerNow(board?.now);

  useEffect(() => {
    let alive = true;
    loadBusiness(slug).then((c) => { if (alive) setConfig(c || false); });
    return () => { alive = false; };
  }, [slug]);
  useEffect(() => {
    if (!config?.businessName) return;
    document.title = `Waiter · ${config.businessName}`;
    setPageApp({ manifest: `/api/manifest?slug=${encodeURIComponent(slug)}&app=waiter`, appleIcon: '/apple-touch-icon.png', title: 'Waiter' });
  }, [config, slug]);

  const api = useMemo(() => floorApi(slug, async () => hash), [slug, hash]);
  const signOut = useCallback(() => { write(hashKey(slug), null); write(ringKey(slug), null); setHash(null); setBoard(null); setOpenRound(null); setTableId(null); setOrderFor(null); }, [slug]);

  /** true, or the words to show. A refused PIN signs this phone out: asking again would lock the shop's PIN. */
  const load = useCallback(async () => {
    const mine = turn.current;
    try {
      const b = await api.floor();
      if (mine === turn.current) setBoard(b);
      return true;
    } catch (e) {
      if (e.code === '42501') { signOut(); return 'Your PIN was changed or switched off. Ask the owner.'; }
      return e.code ? e.message : '';
    }
  }, [api, signOut]);

  useEffect(() => {
    if (!hash) return undefined;
    let alive = true;
    const tick = () => load().then((r) => { if (alive && typeof r === 'string' && r) setErr(r); });
    tick();
    const id = setInterval(tick, POLL_MS);
    const seen = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', seen);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', seen); };
  }, [hash, load]);

  const act = async (key, fn, okNote = '') => {
    setBusy(key); setErr(''); setNote('');
    turn.current += 1;
    try {
      const b = await fn();
      if (b?.tables) setBoard(b);
      if (okNote) setNote(okNote);
      return true;
    } catch (e) {
      if (e.code === '42501') { signOut(); return false; }
      setErr(e.code ? e.message : 'No internet. Nothing was saved, please try again.');
      return false;
    } finally { turn.current += 1; setBusy(''); load(); }
  };
  useEffect(() => {
    if (!note) return undefined;
    const id = setTimeout(() => setNote(''), 5000);
    return () => clearTimeout(id);
  }, [note]);

  const tables = useMemo(() => board?.tables || [], [board]);
  const alerts = useMemo(() => floorAlerts(tables), [tables]);
  const ready = useMemo(() => readyTables(tables), [tables]);

  // Ring for something new, and every minute while somebody waits.
  const heard = useRef(null); const lastRing = useRef(0);
  useEffect(() => {
    if (!board) { heard.current = null; return; }
    const k = floorKeys(tables);
    const all = [...k.waiting, ...k.ready];
    const fresh = all.some((x) => !heard.current?.has(x));
    if (fresh || (k.waiting.length > 0 && Date.now() - lastRing.current > RING_MS)) {
      lastRing.current = Date.now();
      playTableBell(); buzz();
    }
    heard.current = new Set(all);
  }, [board, tables]);

  // The browser keeps a page silent until somebody taps it.
  const signedIn = Boolean(hash && board);
  useEffect(() => {
    if (!signedIn) return undefined;
    const check = () => setMuted(!soundReady());
    const id = setTimeout(check, 800);
    const tap = () => { soundReady(); setTimeout(check, 300); };
    document.addEventListener('pointerdown', tap);
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', tap); };
  }, [signedIn]);

  const colors = pinColors(config?.theme?.primary, '#0f766e');
  const products = useMemo(() => withOff((config && config.products) || [], board?.settings?.off), [config, board]);

  const signIn = async (pin) => {
    setErr('');
    const h = await hashPin(pin);
    try {
      const b = await floorApi(slug, async () => h).floor();
      write(hashKey(slug), h); setBoard(b); setHash(h); setTab('check');
      return true;
    } catch (e) {
      setErr(e.code === '42501' ? 'Wrong PIN, or this waiter is switched off.' : e.code ? e.message : 'No internet. Please try again.');
      return false;
    }
  };
  const lock = async () => {
    if (!window.confirm('Lock this phone? It stops ringing until somebody signs in again.')) return;
    const sub = await currentSubscription();
    try { await api.push(sub, false); } catch { /* the owner can switch this waiter off too */ }
    signOut();
  };

  if (config === false) return <div className="min-h-screen grid place-items-center p-6 text-center text-gray-700">This restaurant was not found.</div>;
  if (!hash) return <PinPad shop={config?.businessName} colors={colors} err={err} onPin={signIn} />;
  if (!board) {
    return (
      <div className="min-h-screen grid place-items-center p-6 text-center bg-[#f5f6f5]">
        <div className="space-y-4">
          {err ? <p role="alert" className="text-[15px] font-bold text-red-700 max-w-xs">{err}</p> : <div className="mx-auto w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" />}
          <button type="button" onClick={signOut} className="min-h-[44px] text-sm font-bold text-gray-700 underline underline-offset-2">Sign in again</button>
        </div>
      </div>
    );
  }

  const owner = board.who?.role === 'owner';
  const lost = now - new Date(board.now).getTime() > LOST_MS;
  // What only the owner can answer is on the owner's phone too; it does not count here.
  const mine = alerts.filter((a) => owner || a.kind !== 'ask' || !ownerOnly(a.line)).length;
  const carry = ready.reduce((n, x) => n + x.dishes.length, 0);
  const table = tables.find((t) => t.id === tableId) || null;
  const check = tables.flatMap((t) => (t.session?.status === 'open' ? t.session.rounds.filter((r) => r.id === openRound && r.status === 'held').map((round) => ({ table: t, round })) : []))[0];
  const gone = check ? '' : takenOver(tables, openRound);
  const taking = tables.find((t) => t.id === orderFor);
  const openCheck = (r) => { setErr(''); setOpenRound(r.id); };
  // Answered here: close it, so only somebody else's answer is told.
  const mineNow = async (p) => { const b = await p; setOpenRound(null); return b; };

  const card = (a) => {
    const on = busy === a.key;
    if (a.kind === 'held') return <HeldCard key={a.key} a={a} now={now} owner={owner} callMin={board.settings?.callMin} onOpen={() => openCheck(a.round)} />;
    if (a.kind === 'ask') return <AskCard key={a.key} a={a} owner={owner} busy={on} onAnswer={(yes, why) => act(a.key, () => api.answer(a.round.id, a.line.lid, yes, why))} />;
    if (a.kind === 'cant') return <CantCard key={a.key} a={a} busy={on} onTold={() => act(a.key, () => api.told(a.round.id, a.line.lid))} />;
    return <CallCard key={a.key} a={a} now={now} busy={on} onComing={() => act(a.key, () => api.done(a.table.id, 'waiter'))} onBill={() => { setTab('tables'); setTableId(a.table.id); }} />;
  };

  return (
    <div className="min-h-screen bg-[#f5f6f5] text-gray-900 pb-24">
      <div className="max-w-xl mx-auto">
        <header className="sticky top-0 z-20 bg-white border-b border-gray-200 px-3.5 py-2.5 flex items-center gap-3">
          {tab === 'tables' && table
            ? <button type="button" onClick={() => setTableId(null)} aria-label="Back to the tables" className="w-11 h-11 -ml-1.5 rounded-xl grid place-items-center"><ChevronLeft size={24} /></button>
            : <span className="w-11 h-11 rounded-full grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: colors.button }}><UserRound size={21} /></span>}
          <div className="flex-1 min-w-0">
            <h1 className="text-lg font-extrabold leading-tight truncate">{tab === 'tables' && table ? placeName(table) : board.who?.name || 'Waiter'}</h1>
            <p className="text-[13px] text-gray-600 truncate">{tab === 'tables' && table
              ? (table.session ? `${table.session.guestName || 'Walk-in'} · since ${clock(table.session.openedAt)}` : 'No guests')
              : `${owner ? 'Owner' : 'Waiter'} · ${config?.businessName || ''}`}</p>
          </div>
          <button type="button" onClick={lock} aria-label="Lock this phone" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center"><Lock size={18} /></button>
        </header>

        {lost && <p role="alert" className="px-3.5 py-3 bg-red-700 text-white text-[15px] font-extrabold flex items-center gap-2.5"><WifiOff size={20} className="flex-shrink-0" /> No internet. New orders are not coming in.</p>}
        {muted && !lost && <button type="button" onClick={playTableBell} className="w-full px-3.5 py-3 bg-amber-300 text-amber-950 text-[15px] font-extrabold flex items-center justify-center gap-2"><Volume2 size={19} /> Tap here to turn on the sound</button>}

        <main className="p-3.5 space-y-3">
          {err && !check && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-800">{err}</p>}
          {gone && (
            <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 pl-3.5 pr-1.5 py-1.5 flex items-center gap-2 text-sm font-bold text-amber-950">
              <span className="flex-1 min-w-0">{gone}</span><button type="button" onClick={() => setOpenRound(null)} className="min-h-[44px] px-3 underline underline-offset-2">OK</button>
            </div>
          )}
          {note && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-900">{note}</p>}

          {tab === 'check' && (
            <>
              {!owner && <RingCard slug={slug} api={api} colors={colors} />}
              {alerts.map(card)}
              {alerts.length === 0 && <Empty Icon={Check} title="Nothing to check" text={board.settings?.firstOrder === 'kitchen' ? 'Orders go straight to the kitchen in this restaurant. Calls and bills still show here.' : 'A new order rings here.'} />}
            </>
          )}
          {tab === 'serve' && (
            <>
              {ready.map((x) => <ReadyCard key={x.table.id} x={x} busy={busy} onServed={(r, l) => act(`s-${r.id}-${l.lid}`, () => api.serve(r.id, l.lid))} />)}
              {ready.length === 0 && <Empty Icon={Utensils} title="No dish is ready" text="Each dish shows here the moment the kitchen marks it ready." />}
            </>
          )}
          {tab === 'tables' && !table && (
            <div className="grid grid-cols-3 gap-2.5">
              {tables.map((t) => {
                const look = TABLE_LOOK[tableState(t)];
                return (
                  <button key={t.id} type="button" onClick={() => { setErr(''); setTableId(t.id); }} aria-label={`${placeName(t)}, ${look.label}`}
                    className={`min-h-[112px] rounded-2xl border p-3 text-left flex flex-col gap-1.5 ${look.tile}`}>
                    <span className="text-[22px] font-extrabold leading-none break-words">{t.label}</span>
                    <span className={`self-start px-2 py-0.5 rounded-full text-[11.5px] font-extrabold ${look.pill}`}>{look.label}</span>
                    {t.session && <b className="mt-auto text-sm">{inr(t.session.total)}</b>}
                  </button>
                );
              })}
            </div>
          )}
          {tab === 'tables' && table && (
            <TableView t={table} owner={owner} busy={busy} colors={colors}
              onOrder={() => setOrderFor(table.id)} onCheck={openCheck}
              onStop={(r, l, why) => act(`x-${r.id}-${l.lid}`, () => api.stop(r.id, l.lid, why), !owner && l.st !== 'new' ? 'The owner was asked.' : '')}
              onPaid={(m, w) => { if (window.confirm(`${placeName(table)}: ${inr(table.session.total)} paid by ${w}?`)) act('paid', () => api.paid(table.session.id, m), `${placeName(table)} paid.`); }}
              onClear={() => act('clear', () => api.clear(table.id), `${placeName(table)} is free.`)} />
          )}
        </main>
      </div>

      <nav className="fixed bottom-0 inset-x-0 z-20 bg-white border-t border-gray-200" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="max-w-xl mx-auto grid grid-cols-3">
          {[['check', ListChecks, 'To check', mine], ['serve', Utensils, 'Serve', carry], ['tables', Users, 'Tables', 0]].map(([k, Icon, label, n]) => (
            <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => { setTab(k); setTableId(null); setErr(''); }}
              className={`relative h-16 flex flex-col items-center justify-center gap-0.5 text-[13px] ${tab === k ? 'font-extrabold text-gray-900' : 'font-semibold text-gray-600'}`}>
              <Icon size={22} strokeWidth={tab === k ? 2.6 : 2} />{label}
              {n > 0 && <span className="absolute top-1.5 left-1/2 ml-2 min-w-[22px] h-[22px] px-1 rounded-full bg-red-700 text-white text-xs font-extrabold grid place-items-center">{n}</span>}
            </button>
          ))}
        </div>
      </nav>

      {check && (
        <CheckOrder key={check.round.id} table={check.table} round={check.round} now={now} products={products} categories={config?.categories} colors={colors}
          busy={busy === 'send'} err={err} onBack={() => { setOpenRound(null); setErr(''); }}
          onSend={(lines, text) => act('send', () => mineNow(api.check(check.round.id, check.round.rev, lines, text)), `${placeName(check.table)}: sent to the kitchen.`)}
          onCancel={(why) => act('send', () => mineNow(api.cancel(check.round.id, why)), `${placeName(check.table)}: order cancelled.`)} />
      )}
      {taking && (
        <DineOrderModal themeColor={config?.theme?.primary} config={{ ...config, products }} tables={tables} tableId={taking.id}
          onSend={api.order} onClose={() => setOrderFor(null)}
          onSent={(b, label) => { turn.current += 1; setBoard(b); setOrderFor(null); setNote(`Sent to the kitchen for ${placeName(tables.find((t) => t.label === label) || taking)}.`); }} />
      )}
    </div>
  );
}

function Empty({ Icon, title, text }) {
  return (
    <div className="py-14 px-6 text-center">
      <span className="mx-auto w-14 h-14 rounded-full bg-white border border-gray-200 grid place-items-center text-gray-700"><Icon size={26} /></span>
      <p className="mt-3 text-[17px] font-extrabold">{title}</p>
      <p className="mt-1 text-[15px] text-gray-600 leading-relaxed">{text}</p>
    </div>
  );
}

function PinPad({ shop, colors, err, onPin }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const key = async (k) => {
    if (busy) return;
    const next = k === 'x' ? pin.slice(0, -1) : (pin + k).slice(0, 4);
    setPin(next);
    if (next.length < 4 || k === 'x') return;
    setBusy(true);
    const ok = await onPin(next);
    if (!ok) { setBusy(false); setPin(''); }
  };
  useEffect(() => {
    const onKey = (e) => { if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('x'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-5">
      <div className="w-full max-w-xs text-center space-y-5">
        <div>
          <span className="mx-auto w-14 h-14 rounded-2xl grid place-items-center text-white" style={{ backgroundColor: colors.button }}><UserRound size={27} /></span>
          <h1 className="mt-3 text-xl font-extrabold text-gray-900">Waiter PIN</h1>
          <p className="mt-1 text-sm text-gray-600">{shop || 'Loading…'}</p>
        </div>
        <div className="flex justify-center gap-3.5" aria-label={`${pin.length} of 4 digits`} role="status">
          {[0, 1, 2, 3].map((i) => <span key={i} className="w-4 h-4 rounded-full border-2 border-gray-900" style={{ backgroundColor: i < pin.length ? '#111827' : 'transparent' }} />)}
        </div>
        <p role="alert" className="min-h-[20px] text-sm font-bold text-red-700">{busy ? '' : err}</p>
        <div className="grid grid-cols-3 gap-2.5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'x'].map((k) => (k === '' ? <span key="gap" /> : (
            <button key={k} type="button" disabled={busy} onClick={() => key(String(k))} aria-label={k === 'x' ? 'Delete' : undefined}
              className="h-16 rounded-2xl bg-gray-100 active:bg-gray-200 text-2xl font-extrabold text-gray-900 grid place-items-center disabled:opacity-50">{k === 'x' ? <Delete size={24} /> : k}</button>
          )))}
        </div>
        <p className="text-[13px] text-gray-600 leading-relaxed">Your restaurant’s owner gives you this PIN. It opens tables and orders only.</p>
      </div>
    </div>
  );
}

/** "Ring this phone when it is locked": Android in the browser, iPhone from the home-screen icon. */
function RingCard({ slug, api, colors }) {
  const [state, setState] = useState(() => (read(ringKey(slug)) ? 'on' : 'off'));   // off | busy | on | denied | failed
  const [guide, setGuide] = useState(false);
  const ios = devicePlatform() === 'ios' && !isStandalone();
  // The browser can drop a phone's push address: then ask again.
  useEffect(() => {
    if (!read(ringKey(slug))) return undefined;
    let alive = true;
    currentSubscription().then((sub) => { if (alive && sub?.endpoint !== read(ringKey(slug))) { write(ringKey(slug), null); setState('off'); } });
    return () => { alive = false; };
  }, [slug]);
  if (state === 'on' || (!ios && !pushSupported())) return null;
  const turnOn = async () => {
    if (ios) { setGuide(true); return; }
    setState('busy');
    registerServiceWorker();
    const r = await enablePush();
    if (!r.ok) { setState(r.reason === 'denied' ? 'denied' : r.reason === 'dismissed' ? 'off' : 'failed'); return; }
    try {
      const saved = await api.push(r.sub, true);
      if (!saved?.ok) { setState('failed'); return; }
      write(ringKey(slug), r.sub.endpoint); setState('on');
    } catch { setState('failed'); }
  };
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ backgroundColor: colors.button }}><BellRing size={19} /></span>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-extrabold">Ring this phone when it is locked</p>
          <p className="text-sm text-gray-700">{state === 'denied' ? 'This phone blocks alerts for this page. Allow notifications in the browser’s settings, then come back.'
            : state === 'failed' ? 'That did not work. Check the internet and try again.' : 'New orders, calls and ready dishes ring even in your pocket.'}</p>
        </div>
      </div>
      {state !== 'denied' && <button type="button" disabled={state === 'busy'} onClick={turnOn} className={`${DARK} w-full`}>{state === 'busy' ? 'Turning it on…' : 'Turn on'}</button>}
      <IphoneGuide open={guide} onClose={() => setGuide(false)} name="Waiter" themeColor={colors.button} />
    </Card>
  );
}

function TableView({ t, owner, busy, onOrder, onCheck, onStop, onPaid, onClear }) {
  const s = t.session;
  const open = s?.status === 'open';
  const rounds = s?.rounds || [];
  const left = rounds.filter((r) => ['new', 'cooking', 'ready'].includes(r.status)).flatMap((r) => r.items).filter((l) => l.st !== 'served').length;
  return (
    <>
      {rounds.map((r) => <RoundCard key={r.id} round={r} open={open} owner={owner} busy={busy} onCheck={() => onCheck(r)} onStop={(l, why) => onStop(r, l, why)} />)}
      {!s && <Empty Icon={Users} title="Nobody here" text="Take an order for guests who do not use a phone." />}
      {(!s || open) && <button type="button" onClick={onOrder} className={`${LIGHT} w-full`}><Plus size={17} /> Take an order</button>}
      {s && Number(s.subtotal) > 0 && (
        <Card tone={open ? 'white' : 'green'}>
          <div className="flex items-baseline justify-between"><b className="text-[15px]">{s.gstOn ? 'Bill with GST' : 'Bill'}</b><b className="text-xl">{inr(s.total)}</b></div>
          {open ? (
            <>
              {left > 0 && <p className="text-sm font-bold text-red-700">{plural(left, 'dish')} not served yet.</p>}
              <p className="text-sm text-gray-700">Mark it paid by</p>
              <div className="grid grid-cols-3 gap-2">{PAID_BY.map(([m, w]) => <button key={m} type="button" disabled={!!busy} onClick={() => onPaid(m, w)} className={DARK}>{w}</button>)}</div>
            </>
          ) : (
            <>
              <p className="text-[15px]">Paid{s.paidBy ? ` ${{ online: 'online', cash: 'in cash', upi: 'by UPI', card: 'by card' }[s.paidBy] || ''}` : ''}.</p>
              {left > 0 && <p className="text-sm font-bold text-red-700">{plural(left, 'dish')} not served yet.</p>}
              <button type="button" disabled={!!busy} onClick={onClear} className={`${DARK} w-full`}>Clear the table</button>
            </>
          )}
        </Card>
      )}
    </>
  );
}
