// Manage › Tables (restaurants): the floor. Every table's state at a glance,
// what waits for somebody (an order to check, a guest who wants to change a
// dish, a call, a bill, a ready dish), the selected table's orders dish by dish,
// its bill, and taking payment at the counter.
// From the approved mockup (design canvas 5yw2Es7tPSeB4goUchbGTB). Data comes
// from dine_board every 8 seconds; see supabase/restaurant-forward.sql.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus, ChefHat, Settings2, Nfc, History, Receipt, Check, X, Printer, MessageCircle, ArrowRightLeft,
  Users, Clock, ExternalLink, Utensils, Volume2, VolumeX,
} from 'lucide-react';
import { pinColors } from '../../utils/pinGate';
import {
  tableState, TABLE_LOOK, boardSummary, areasOf, inr, agoLabel, clock, gstHalves,
  billMessage, waLink, mergedLines, placeName,
} from '../../utils/dine';
import { floorAlerts, readyTables, takenOver, withOff } from '../../utils/dineFlow';
import {
  dineBoard, dinePaid, dinePrint, dineClear, dineMove, dineRoundSetOwner, dineBillFix, floorApi,
} from '../../utils/dineService';
import { hashPin } from '../../utils/pinHash';
import { stayOn } from '../../utils/stay';
import { stayGuests, stayTableBill } from '../../utils/stayService';
import { tableSoundOn, setTableSoundOn, playTableBell } from '../../utils/notifySound';
import { useServerNow } from '../../hooks/useServerNow';
import CheckOrder from '../dine/CheckOrder';
import { AskCard, CallCard, CantCard, HeldCard, ReadyCard, RoundCard } from '../dine/FloorCards';
import RoomBill from '../dine/RoomBill';
import DineOrderModal from './DineOrderModal';
import DineSetup from './DineSetup';
import DineSettings from './DineSettings';
import DineChanges from './DineChanges';

const PAID_WORD = { online: 'Paid online', cash: 'Cash', upi: 'UPI', card: 'Card', room: 'On the room bill' };
const COUNTER = ['cash', 'upi', 'card'];

export default function TablesTab({ slug, pin, themeColor, config, wide, onAnswered, onSaveWith, saveStatus }) {
  const colors = pinColors(themeColor);
  const [board, setBoard] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('floor');
  const [selId, setSelId] = useState(null);
  const [area, setArea] = useState('all');
  const [orderFor, setOrderFor] = useState(null);   // { tableId } | { tableId: null }
  const [checkId, setCheckId] = useState(null);     // the order being checked
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [sound, setSound] = useState(tableSoundOn);
  const toggleSound = () => { const v = !sound; setSound(v); setTableSoundOn(v); if (v) playTableBell(); };

  const refused = useRef(false);
  const load = useCallback(async () => {
    if (refused.current) return;
    try { setBoard(await dineBoard(slug, pin)); setErr(''); } catch (e) {
      if (e.code === '42501') refused.current = true;   // the PIN was changed elsewhere: asking again would lock it
      setErr(e.message);
    }
  }, [slug, pin]);

  useEffect(() => {
    if (view !== 'floor') return undefined;
    refused.current = false;
    let alive = true;
    const tick = () => { if (alive && !document.hidden) load(); };
    tick();
    const id = setInterval(tick, 8000);
    return () => { alive = false; clearInterval(id); };
  }, [view, load]);

  const tables = useMemo(() => board?.tables || [], [board]);
  const alerts = useMemo(() => floorAlerts(tables), [tables]);
  const ready = useMemo(() => readyTables(tables), [tables]);
  const now = useServerNow(board?.now);
  const api = useMemo(() => floorApi(slug, () => hashPin(pin)), [slug, pin]);
  const products = useMemo(() => withOff(config.products || [], board?.settings?.off), [config.products, board]);
  const checking = tables.flatMap((t) => (t.session?.status === 'open' ? t.session.rounds.filter((r) => r.id === checkId && r.status === 'held').map((round) => ({ table: t, round })) : []))[0];
  const sum = boardSummary(tables, board?.today);
  const areas = areasOf(tables);
  const shown = tables.filter((t) => area === 'all' || (t.area || '') === area);
  const sel = tables.find((t) => t.id === selId) || null;

  const act = async (key, fn, okNote = '') => {
    setBusy(key); setErr(''); setNote('');
    try {
      const b = await fn();
      if (b && b.tables) setBoard(b); else await load();
      if (okNote) setNote(okNote);
      onAnswered?.();   // the badge and the bell on every screen
      return true;
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  if (view === 'setup') {
    return <DineSetup slug={slug} pin={pin} themeColor={themeColor} config={config} board={board}
      onBoard={setBoard} onBack={() => { setView('floor'); load(); }} />;
  }
  if (view === 'settings') {
    return <DineSettings slug={slug} pin={pin} themeColor={themeColor} board={board} config={config} onSaveWith={onSaveWith} saveStatus={saveStatus}
      onBack={() => { setView('floor'); load(); }} />;
  }

  if (view === 'changes') return <DineChanges slug={slug} pin={pin} onBack={() => { setView('floor'); load(); }} />;

  const kitchenHref = `/${slug}/kitchen`;
  const openCheck = (r) => { setErr(''); setCheckId(r.id); };
  // Answered here: close it, so only a waiter's answer is told.
  const mineNow = async (p) => { const b = await p; setCheckId(null); return b; };
  const gone = checking ? '' : takenOver(tables, checkId);
  const card = (a) => {
    const on = busy === a.key;
    if (a.kind === 'held') return <HeldCard key={a.key} a={a} now={now} owner callMin={board.settings?.callMin} onOpen={() => openCheck(a.round)} />;
    if (a.kind === 'ask') return <AskCard key={a.key} a={a} owner busy={on} onAnswer={(yes, why) => act(a.key, () => api.answer(a.round.id, a.line.lid, yes, why))} />;
    if (a.kind === 'cant') return <CantCard key={a.key} a={a} busy={on} onTold={() => act(a.key, () => api.told(a.round.id, a.line.lid))} />;
    return <CallCard key={a.key} a={a} now={now} busy={on} onComing={() => act(a.key, () => api.done(a.table.id, 'waiter'))} onBill={() => setSelId(a.table.id)} />;
  };

  return (
    <div className="space-y-4">
      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setOrderFor({ tableId: sel && tableState(sel) !== 'paid' ? sel.id : null })} disabled={!tables.length}
          className="h-11 px-4 rounded-xl text-white text-sm font-extrabold flex items-center gap-2 disabled:opacity-50" style={{ backgroundColor: colors.button }}>
          <Plus size={17} strokeWidth={2.6} /> Take an order
        </button>
        <a href={kitchenHref} target="_blank" rel="noopener noreferrer"
          className="h-11 px-4 rounded-xl border border-gray-300 bg-white text-gray-900 text-sm font-bold flex items-center gap-2">
          <ChefHat size={17} /> Kitchen screen
        </a>
        <button type="button" onClick={() => setView('setup')} className="h-11 px-4 rounded-xl border border-gray-300 bg-white text-gray-900 text-sm font-bold flex items-center gap-2">
          <Nfc size={17} /> Tables &amp; NFC cards
        </button>
        <button type="button" onClick={() => setView('settings')} className="h-11 px-4 rounded-xl border border-gray-300 bg-white text-gray-900 text-sm font-bold flex items-center gap-2">
          <Settings2 size={17} /> Settings
        </button>
        <button type="button" onClick={() => setView('changes')} className="h-11 px-4 rounded-xl border border-gray-300 bg-white text-gray-900 text-sm font-bold flex items-center gap-2">
          <History size={17} /> Changes
        </button>
        <button type="button" onClick={toggleSound} aria-pressed={sound}
          title="Rings on this device when a table orders, calls a waiter or asks for the bill"
          className={`h-11 px-4 rounded-xl border text-sm font-bold flex items-center gap-2 ${sound ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-900'}`}>
          {sound ? <Volume2 size={17} /> : <VolumeX size={17} />} {sound ? 'Sound on' : 'Sound off'}
        </button>
      </div>

      {err && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">{err}</p>}
      {gone && (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 pl-3.5 pr-1.5 py-1.5 flex items-center gap-2 text-sm font-semibold text-amber-950">
          <span className="flex-1 min-w-0">{gone}</span><button type="button" onClick={() => setCheckId(null)} className="min-h-[44px] px-3 font-bold underline underline-offset-2">OK</button>
        </div>
      )}
      {note && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900">{note}</p>}

      {board === null && !err && <div className="h-40 rounded-2xl bg-white border border-gray-100 animate-pulse" />}

      {board && tables.length === 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center space-y-3">
          <span className="mx-auto w-14 h-14 rounded-2xl grid place-items-center text-white" style={{ backgroundColor: colors.button }}><Utensils size={26} /></span>
          <p className="text-lg font-extrabold text-gray-900">Add your tables</p>
          <p className="text-sm text-gray-600 max-w-md mx-auto leading-relaxed">
            Each table gets its own NFC card or QR sticker. Guests tap it, see your menu, order, and the order reaches your kitchen screen. They pay from the phone or at the counter.
          </p>
          <button type="button" onClick={() => setView('setup')} className="h-11 px-5 rounded-xl text-white text-sm font-extrabold" style={{ backgroundColor: colors.button }}>
            Add tables
          </button>
        </div>
      )}

      {board && tables.length > 0 && (
        <>
          {alerts.length > 0 && <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 items-start">{alerts.map(card)}</div>}

          {ready.length > 0 && (
            <section aria-label="Ready to serve" className="space-y-2">
              <h2 className="text-sm font-extrabold text-gray-900">Ready to serve</h2>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 items-start">
                {ready.map((x) => <ReadyCard key={x.table.id} x={x} busy={busy} onServed={(r, l) => act(`s-${r.id}-${l.lid}`, () => api.serve(r.id, l.lid))} />)}
              </div>
            </section>
          )}

          <Unsettled bills={board.unsettled || []} slug={slug} pin={pin} config={config} colors={colors} busy={busy} act={act} />

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Busy tables" value={<>{sum.busy} <span className="text-sm font-semibold text-gray-600">of {tables.length}</span></>} />
            <Stat label="Open bills" value={inr(sum.open)} />
            <Stat label="Waiting for food" value={<>{sum.cooking} <span className="text-sm font-semibold text-gray-600">{sum.cooking === 1 ? 'table' : 'tables'}</span></>} />
            <Stat label="Paid today" value={<>{inr(sum.paidTotal)} <span className="text-sm font-semibold text-gray-600">· {sum.paidBills} {sum.paidBills === 1 ? 'bill' : 'bills'}</span></>} />
          </div>

          <div className={wide ? 'flex gap-4 items-start' : ''}>
            <div className="flex-1 min-w-0 space-y-3">
              {areas.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {['all', ...areas].map((a) => (
                    <button key={a || 'none'} type="button" aria-pressed={area === a} onClick={() => setArea(a)}
                      className={`h-9 px-3.5 rounded-full border text-[13px] font-bold ${area === a ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 text-gray-700'}`}>
                      {a === 'all' ? 'All' : a || 'Other'} ({a === 'all' ? tables.length : tables.filter((t) => (t.area || '') === a).length})
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
                {shown.map((t) => <Tile key={t.id} t={t} on={t.id === selId} onPick={() => setSelId(t.id)} />)}
              </div>
              <Legend />
            </div>

            {wide && (
              <aside className="w-[400px] flex-shrink-0 sticky top-20">
                {sel ? (
                  <TableDetail t={sel} tables={tables} slug={slug} pin={pin} colors={colors} config={config} busy={busy} act={act} api={api}
                    onCheck={openCheck} onOrder={() => setOrderFor({ tableId: sel.id })} />
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center text-sm text-gray-600">Click a table to see its orders and bill.</div>
                )}
              </aside>
            )}
          </div>
        </>
      )}

      {!wide && sel && (
        <div className="fixed inset-0 z-40 bg-black/45 flex items-end" role="dialog" aria-modal="true" aria-label={`${placeName(sel)}`}>
          <div className="w-full max-h-[88vh] overflow-y-auto bg-[#f5f6f5] rounded-t-3xl p-3 pb-6">
            <div className="flex justify-end mb-1">
              <button type="button" onClick={() => setSelId(null)} aria-label="Close" className="w-11 h-11 rounded-xl bg-white border border-gray-200 grid place-items-center"><X size={18} /></button>
            </div>
            <TableDetail t={sel} tables={tables} slug={slug} pin={pin} colors={colors} config={config} busy={busy} act={act} api={api}
              onCheck={openCheck} onOrder={() => setOrderFor({ tableId: sel.id })} />
          </div>
        </div>
      )}

      {orderFor && (
        <DineOrderModal themeColor={themeColor} config={{ ...config, products }} tables={tables} tableId={orderFor.tableId}
          onSend={api.order} onClose={() => setOrderFor(null)}
          onSent={(b, label) => { setBoard(b); setOrderFor(null); setNote(`Order sent to the kitchen for ${placeName(tables.find((x) => x.id === orderFor.tableId) || { label })}.`); }} />
      )}

      {checking && (
        <CheckOrder key={checking.round.id} table={checking.table} round={checking.round} now={now} products={products} categories={config.categories} colors={colors}
          busy={busy === 'check'} err={err} onBack={() => { setCheckId(null); setErr(''); }}
          onSend={(lines, text) => act('check', () => mineNow(api.check(checking.round.id, checking.round.rev, lines, text)), `${placeName(checking.table)}'s order went to the kitchen.`)}
          onCancel={(why) => act('check', () => mineNow(api.cancel(checking.round.id, why)), `${placeName(checking.table)}'s order is cancelled.`)} />
      )}
    </div>
  );
}

/**
 * Bills of guests who are gone: a table with no order for 8 hours and an unpaid
 * bill (dine_sync_paid). The next guest never gets this bill; the owner takes
 * the money late, or writes it off.
 */
function Unsettled({ bills, slug, pin, config, colors, busy, act }) {
  const [open, setOpen] = useState(false);
  if (!bills.length) return null;
  const total = bills.reduce((a, b) => a + (Number(b.total) || 0), 0);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const view = async (b, send) => {
    const win = window.open('', '_blank');
    try {
      const r = await dinePrint(slug, pin, b.id);
      const link = `${origin}/bill/${r.token}`;
      const text = billMessage({ shop: config.businessName, guest: b.guestName, table: b.label, kind: b.kind, total: b.total, paid: false, link });
      if (win) win.location.href = send ? waLink(b.guestPhone, text) : link;
    } catch { if (win) win.close(); }
  };
  return (
    <section aria-label="Unsettled bills" className="bg-white rounded-2xl border border-amber-300 shadow-sm overflow-hidden">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full px-4 py-3 flex items-center gap-3 text-left bg-amber-50">
        <span className="w-9 h-9 rounded-xl bg-white grid place-items-center flex-shrink-0 text-amber-800"><Receipt size={18} /></span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-extrabold text-gray-900">{bills.length} unsettled {bills.length === 1 ? 'bill' : 'bills'} · {inr(total)}</span>
          <span className="block text-[12.5px] text-gray-700">These guests left and the bill was never marked paid.</span>
        </span>
        <span className="text-[13px] font-bold text-amber-900">{open ? 'Hide' : 'Check'}</span>
      </button>
      {open && (
        <ul className="list-none m-0 p-0 divide-y divide-gray-100">
          {bills.map((b) => (
            <li key={b.id} className="px-4 py-3 space-y-2">
              <div className="flex justify-between gap-3">
                <p className="text-sm text-gray-900 min-w-0"><b>{placeName(b)}</b> · {b.guestName || 'Walk-in'}{b.guestPhone ? <> · <a href={`tel:+91${b.guestPhone}`} className="underline underline-offset-2">+91 {b.guestPhone}</a></> : null}
                  <span className="block text-[12.5px] text-gray-600">{new Date(b.openedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}, {clock(b.openedAt)} · {(b.lines || []).map((l) => `${l.qty} × ${l.name}`).join(', ')}</span>
                </p>
                <b className="text-base text-gray-900 flex-shrink-0">{inr(b.total)}</b>
              </div>
              <div className="flex flex-wrap gap-2">
                {COUNTER.map((m) => (
                  <button key={m} type="button" disabled={!!busy}
                    onClick={() => { if (window.confirm(`${placeName(b)}: mark ${inr(b.total)} paid by ${m === 'upi' ? 'UPI' : m}?`)) act(`left-${b.id}`, () => dinePaid(slug, pin, b.id, m, null), `${inr(b.total)} marked paid.`); }}
                    className="h-10 px-3.5 rounded-xl text-white text-[13px] font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>{PAID_WORD[m]}</button>
                ))}
                <button type="button" onClick={() => view(b, false)} className="h-10 px-3 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">See bill</button>
                {b.guestPhone && <button type="button" onClick={() => view(b, true)} className="h-10 px-3 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">Send on WhatsApp</button>}
                <button type="button" disabled={!!busy}
                  onClick={() => { if (window.confirm(`Remove this ${inr(b.total)} bill? It will not count as a sale.`)) act(`left-${b.id}`, () => dineBillFix(slug, pin, b.id, 'cancel'), 'Bill removed.'); }}
                  className="h-10 px-2 text-[12.5px] font-semibold text-gray-600 underline underline-offset-2">Not coming: remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Stat({ label, value }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm px-4 py-3">
      <p className="text-[12.5px] text-gray-600">{label}</p>
      <p className="mt-1 text-xl font-extrabold text-gray-900">{value}</p>
    </div>
  );
}

function Tile({ t, on, onPick }) {
  const st = tableState(t);
  const look = TABLE_LOOK[st];
  const s = t.session;
  return (
    <button type="button" onClick={onPick} aria-pressed={on} aria-label={`${placeName(t)}, ${look.label}`}
      className={`min-h-[120px] text-left rounded-2xl p-3 flex flex-col gap-1.5 border ${look.tile} ${on ? 'ring-2 ring-gray-900 shadow-md' : ''}`}>
      <span className="flex justify-between items-start gap-1">
        <span className="text-[22px] font-extrabold leading-none text-gray-900">{t.label}</span>
        {t.waiterCalledAt && <span className="h-6 px-2 rounded-full bg-red-600 text-white text-[10.5px] font-extrabold inline-flex items-center">Calling</span>}
      </span>
      {(t.area || t.seats) && <span className="text-xs text-gray-600 truncate">{[t.area, t.seats ? `${t.seats} ${Number(t.seats) === 1 ? 'seat' : 'seats'}` : ''].filter(Boolean).join(' · ')}</span>}
      <span className={`self-start px-2 py-0.5 rounded-full text-[11.5px] font-extrabold ${look.pill}`}>{look.label}</span>
      {s && (
        <span className="mt-auto flex justify-between items-baseline gap-1 text-xs text-gray-700">
          <span>{agoLabel(s.openedAt)}</span>
          <b className="text-sm text-gray-900">{inr(s.total)}</b>
        </span>
      )}
    </button>
  );
}

function Legend() {
  return (
    <p className="text-xs text-gray-600 leading-relaxed">
      Tables turn blue while an order waits for a check, amber while food cooks, green once served, red when they ask for the bill, violet when paid. Clear a paid table when it is cleaned; one nobody clears is free again after 8 hours.
    </p>
  );
}

function TableDetail({ t, tables, slug, pin, colors, config, busy, act, api, onCheck, onOrder }) {
  const [moving, setMoving] = useState(false);
  const [fixing, setFixing] = useState(false);
  const room = t.kind === 'room';
  const st = tableState(t);
  const look = TABLE_LOOK[st];
  const s = t.session;
  const free = tables.filter((x) => !x.session && x.id !== t.id);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const openBill = async () => {
    const win = window.open('', '_blank');
    try {
      const r = await dinePrint(slug, pin, s.id);
      if (win) win.location.href = `${origin}/bill/${r.token}`;
    } catch { if (win) win.close(); }
  };
  const sendBill = async () => {
    const win = window.open('', '_blank');
    try {
      const r = await dinePrint(slug, pin, s.id);
      const text = billMessage({ shop: config.businessName, guest: s.guestName, table: t.label, kind: t.kind, total: s.total, paid: s.status === 'paid', link: `${origin}/bill/${r.token}` });
      if (win) win.location.href = waLink(s.guestPhone, text);
    } catch { if (win) win.close(); }
  };
  const markPaid = (method) => {
    if (!window.confirm(`${placeName(t)}: mark ${inr(s.total)} paid by ${method === 'upi' ? 'UPI' : method}?`)) return;
    act(`pay-${t.id}`, () => dinePaid(slug, pin, s.id, method, null), `${placeName(t)} paid. ${room ? 'Free it when it is ready' : 'Clear it when it is cleaned'}.`);
  };
  const [cgst, sgst] = gstHalves(s?.gst);
  const onRoom = s?.paidBy === 'room';

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3.5">
      <div className="flex justify-between items-start gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-extrabold text-gray-900">{placeName(t)}{t.area && <span className="text-sm font-semibold text-gray-600"> · {t.area}</span>}</h2>
          {s ? (
            <p className="text-[13px] text-gray-700 mt-1 flex flex-wrap gap-x-2 gap-y-0.5">
              <span className="inline-flex items-center gap-1"><Users size={13} /> {s.guestName || 'Walk-in'}</span>
              {s.guestPhone && <a href={`tel:+91${s.guestPhone}`} className="underline underline-offset-2">+91 {s.guestPhone}</a>}
              <span className="inline-flex items-center gap-1"><Clock size={13} /> since {clock(s.openedAt)}</span>
            </p>
          ) : <p className="text-[13px] text-gray-600 mt-1">No guests</p>}
        </div>
        <span className={`flex-shrink-0 px-2.5 py-1 rounded-full text-xs font-extrabold ${look.pill}`}>{look.label}</span>
      </div>

      {!s && (
        <div className="space-y-2.5">
          <p className="text-[13.5px] text-gray-700 leading-relaxed">Guests tap the NFC card {room ? 'in the room' : 'on the table'} to order, or take their order here.</p>
          <button type="button" onClick={onOrder} className="w-full h-12 rounded-xl text-white text-sm font-extrabold" style={{ backgroundColor: colors.button }}>
            Take an order for {placeName(t)}
          </button>
        </div>
      )}

      {s && (
        <>
          <div className="space-y-2.5">
            {s.rounds.map((r) => (
              <RoundCard key={r.id} round={r} open={s.status === 'open'} owner busy={busy} onCheck={() => onCheck(r)}
                onStop={(l, why) => act(`x-${r.id}-${l.lid}`, () => api.stop(r.id, l.lid, why))}>
                {['new', 'cooking', 'ready'].includes(r.status) && (
                  <button type="button" disabled={!!busy} onClick={() => act(`r-${r.id}`, () => dineRoundSetOwner(slug, pin, r.id, 'served'))}
                    className="min-h-[36px] text-[12.5px] font-bold underline underline-offset-2" style={{ color: colors.button }}>Mark all served</button>
                )}
              </RoundCard>
            ))}
          </div>

          <div className="space-y-1 text-[13.5px] text-gray-700">
            <div className="flex justify-between"><span>Subtotal · {mergedLines(s.rounds).reduce((a, l) => a + l.qty, 0)} items</span><span>{inr(s.subtotal)}</span></div>
            {s.gstOn && <div className="flex justify-between"><span>CGST {s.gstRate / 2}% + SGST {s.gstRate / 2}%</span><span>{inr(cgst + sgst)}</span></div>}
            {Number(s.tip) > 0 && <div className="flex justify-between"><span>Tip</span><span>{inr(s.tip)}</span></div>}
            <div className="flex justify-between items-baseline text-gray-900"><b className="text-[15px]">Total</b><b className="text-xl">{inr(s.total)}</b></div>
          </div>

          {s.status === 'open' && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={onOrder} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5"><Plus size={15} /> Add dishes</button>
                <button type="button" onClick={openBill} disabled={Number(s.subtotal) <= 0} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><Printer size={15} /> Print bill</button>
                <button type="button" onClick={sendBill} disabled={!s.guestPhone || Number(s.subtotal) <= 0} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><MessageCircle size={15} /> Bill on WhatsApp</button>
                <button type="button" onClick={() => setMoving((m) => !m)} disabled={!free.length} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><ArrowRightLeft size={15} /> {room ? 'Change room' : 'Move table'}</button>
              </div>
              {moving && (
                <div className="rounded-xl border border-gray-200 p-2.5 space-y-2">
                  <p className="text-[12.5px] font-bold text-gray-700">Move these guests to:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {free.map((x) => (
                      <button key={x.id} type="button" onClick={() => { setMoving(false); act(`mv-${t.id}`, () => dineMove(slug, pin, s.id, x.id), `Moved to ${placeName(x)}.`); }}
                        className="h-9 px-3 rounded-lg border border-gray-300 bg-white text-[13px] font-bold">{x.label}</button>
                    ))}
                  </div>
                </div>
              )}
              <p className="text-[12.5px] font-extrabold text-gray-600 pt-1">Paid at the counter? Mark it:</p>
              <div className="grid grid-cols-3 gap-2">
                {['cash', 'upi', 'card'].map((m) => (
                  <button key={m} type="button" disabled={!!busy || Number(s.subtotal) <= 0} onClick={() => markPaid(m)}
                    className="h-12 rounded-xl text-white text-sm font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>
                    {m === 'upi' ? 'UPI' : m[0].toUpperCase() + m.slice(1)}
                  </button>
                ))}
              </div>
              {stayOn(config) && !room && Number(s.subtotal) > 0 && (
                <RoomBill total={s.total} load={() => stayGuests(slug, pin)} busy={!!busy} buttonStyle={{ backgroundColor: colors.button }}
                  onPut={(g) => act(`pay-${t.id}`, () => stayTableBill(slug, pin, s.id, g.id), `${placeName(t)}: on the bill of room ${g.rooms[0]}. Clear it when it is cleaned.`)} />
              )}
              <p className="text-xs text-gray-600">Guests who pay from their phone turn paid by themselves.</p>
              <button type="button" onClick={() => { if (window.confirm(`Guests at ${placeName(t)} left without paying, or opened it by mistake? This cancels the orders.`)) act(`cx-${t.id}`, () => dineClear(slug, pin, t.id, true), `${placeName(t)} cancelled and free.`); }}
                className="text-[12.5px] font-semibold text-gray-600 underline underline-offset-2">{room ? 'Cancel this room’s bill' : 'Cancel this table'}</button>
            </div>
          )}

          {s.status === 'paid' && (
            <div className="space-y-2.5">
              <p className="rounded-xl border border-violet-300 bg-violet-50 px-3 py-2.5 text-[13.5px] text-violet-950">
                <b>{onRoom ? `${inr(s.total)}, on the room bill. They pay at check-out.` : <>Paid {inr(s.total)} · {PAID_WORD[s.paidBy] || 'Paid'}</>}</b>{s.billNo ? ` · Bill ${s.billNo}` : ''}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={openBill} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5"><ExternalLink size={15} /> View bill</button>
                <button type="button" onClick={sendBill} disabled={!s.guestPhone} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><MessageCircle size={15} /> Bill on WhatsApp</button>
              </div>
              <button type="button" disabled={!!busy} onClick={() => act(`clr-${t.id}`, () => dineClear(slug, pin, t.id, false), `${placeName(t)} is free.`)}
                className="w-full h-12 rounded-xl bg-gray-900 text-white text-sm font-extrabold flex items-center justify-center gap-2">
                <Check size={17} /> {room ? 'Room ready: make it free' : 'Table cleaned: make it free'}
              </button>
              {onRoom && <button type="button" disabled={!!busy} onClick={() => act(`fx-${t.id}`, () => stayTableBill(slug, pin, s.id, null), `${placeName(t)} is open again.`)} className="min-h-[44px] text-[13px] font-semibold text-gray-600 underline underline-offset-2">Wrong room? Take it back</button>}
              {COUNTER.includes(s.paidBy) && (fixing ? (
                <div className="rounded-xl border border-gray-200 p-2.5 space-y-2">
                  <p className="text-[12.5px] font-bold text-gray-700">How was it really paid?</p>
                  <div className="grid grid-cols-3 gap-2">
                    {COUNTER.map((m) => (
                      <button key={m} type="button" disabled={!!busy || m === s.paidBy} aria-pressed={m === s.paidBy}
                        onClick={() => { setFixing(false); act(`fx-${t.id}`, () => dineBillFix(slug, pin, s.id, m), `${placeName(t)}: changed to ${PAID_WORD[m]}.`); }}
                        className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold aria-pressed:bg-gray-100 aria-pressed:text-gray-500">{PAID_WORD[m]}</button>
                    ))}
                  </div>
                  <button type="button" disabled={!!busy}
                    onClick={() => { if (window.confirm(`${placeName(t)} has not paid yet? The bill opens again.`)) { setFixing(false); act(`fx-${t.id}`, () => dineBillFix(slug, pin, s.id, 'unpaid'), `${placeName(t)} is open again.`); } }}
                    className="w-full h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">Not paid yet: open the bill again</button>
                </div>
              ) : (
                <button type="button" onClick={() => setFixing(true)} className="text-[12.5px] font-semibold text-gray-600 underline underline-offset-2">Marked by mistake? Correct it</button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
