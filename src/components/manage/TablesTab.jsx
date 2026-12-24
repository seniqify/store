// Manage › Tables (restaurants): the floor. Every table's state at a glance,
// alerts (calling a waiter, wants the bill, an order waiting for OK), the
// selected table's orders and bill, and taking payment at the counter.
// From the approved mockup (design canvas 5yw2Es7tPSeB4goUchbGTB). Data comes
// from dine_board every 8 seconds; see supabase/restaurant-forward.sql.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Plus, ChefHat, Settings2, Nfc, BellRing, Receipt, Check, X, Printer, MessageCircle, ArrowRightLeft,
  Users, Clock, ExternalLink, Utensils, Volume2, VolumeX,
} from 'lucide-react';
import { pinColors } from '../../utils/pinGate';
import {
  tableState, TABLE_LOOK, ROUND_LOOK, boardAlerts, boardSummary, areasOf, inr, agoLabel, clock, gstHalves,
  billMessage, waLink, mergedLines, placeName,
} from '../../utils/dine';
import { askWords } from '../../utils/menuText';
import {
  dineBoard, dinePaid, dinePrint, dineClear, dineAlertDone, dineMove, dineRoundSetOwner, dineBillFix,
} from '../../utils/dineService';
import { tableSoundOn, setTableSoundOn, playTableBell } from '../../utils/notifySound';
import DineOrderModal from './DineOrderModal';
import DineSetup from './DineSetup';
import DineSettings from './DineSettings';

const PAID_WORD = { online: 'Paid online', cash: 'Cash', upi: 'UPI', card: 'Card' };
const COUNTER = ['cash', 'upi', 'card'];
const BIG_ORDER = 30;   // plates; dine_add_round holds a bigger one for an OK

export default function TablesTab({ slug, pin, themeColor, config, wide, onAnswered, onSaveWith, saveStatus }) {
  const colors = pinColors(themeColor);
  const [board, setBoard] = useState(null);
  const [err, setErr] = useState('');
  const [view, setView] = useState('floor');
  const [selId, setSelId] = useState(null);
  const [area, setArea] = useState('all');
  const [orderFor, setOrderFor] = useState(null);   // { tableId } | { tableId: null }
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  const [sound, setSound] = useState(tableSoundOn);
  const toggleSound = () => { const v = !sound; setSound(v); setTableSoundOn(v); if (v) playTableBell(); };

  const load = useCallback(async () => {
    try { setBoard(await dineBoard(slug, pin)); setErr(''); } catch (e) { setErr(e.message); }
  }, [slug, pin]);

  useEffect(() => {
    if (view !== 'floor') return undefined;
    let alive = true;
    const tick = () => { if (alive && !document.hidden) load(); };
    tick();
    const id = setInterval(tick, 8000);
    return () => { alive = false; clearInterval(id); };
  }, [view, load]);

  const tables = useMemo(() => board?.tables || [], [board]);
  const alerts = useMemo(() => boardAlerts(tables), [tables]);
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

  const kitchenHref = `/${slug}/kitchen`;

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
        <button type="button" onClick={toggleSound} aria-pressed={sound}
          title="Rings on this device when a table orders, calls a waiter or asks for the bill"
          className={`h-11 px-4 rounded-xl border text-sm font-bold flex items-center gap-2 ${sound ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-900'}`}>
          {sound ? <Volume2 size={17} /> : <VolumeX size={17} />} {sound ? 'Sound on' : 'Sound off'}
        </button>
      </div>

      {err && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">{err}</p>}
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
          {alerts.length > 0 && (
            <div className="space-y-2">
              {alerts.map((a) => (
                <AlertRow key={a.key} a={a} busy={busy === a.key}
                  onOpen={() => setSelId(a.table.id)}
                  onWaiter={() => act(a.key, () => dineAlertDone(slug, pin, a.table.id, 'waiter'))}
                  onAccept={() => act(a.key, () => dineRoundSetOwner(slug, pin, a.round.id, 'new'), `${placeName(a.table)}'s order went to the kitchen.`)}
                  onReject={() => { if (window.confirm(`Cancel ${placeName(a.table)}'s order?`)) act(a.key, () => dineRoundSetOwner(slug, pin, a.round.id, 'cancelled')); }} />
              ))}
            </div>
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
                  <TableDetail t={sel} tables={tables} slug={slug} pin={pin} colors={colors} config={config} busy={busy} act={act}
                    onOrder={() => setOrderFor({ tableId: sel.id })} />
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
            <TableDetail t={sel} tables={tables} slug={slug} pin={pin} colors={colors} config={config} busy={busy} act={act}
              onOrder={() => setOrderFor({ tableId: sel.id })} />
          </div>
        </div>
      )}

      {orderFor && (
        <DineOrderModal slug={slug} pin={pin} themeColor={themeColor} config={config} tables={tables} tableId={orderFor.tableId}
          onClose={() => setOrderFor(null)}
          onSent={(b, label) => { setBoard(b); setOrderFor(null); setNote(`Order sent to the kitchen for ${placeName(tables.find((x) => x.id === orderFor.tableId) || { label })}.`); }} />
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

function AlertRow({ a, busy, onOpen, onWaiter, onAccept, onReject }) {
  const t = a.table;
  const look = a.kind === 'waiter'
    ? { box: 'bg-red-50 border-red-300', icon: 'text-red-800', Icon: BellRing, title: `${placeName(t)} is calling a waiter` }
    : a.kind === 'bill'
      ? { box: 'bg-orange-50 border-orange-300', icon: 'text-orange-800', Icon: Receipt, title: `${placeName(t)} asked for the bill${t.session ? ` · ${inr(t.session.total)}` : ''}` }
      : { box: 'bg-sky-50 border-sky-300', icon: 'text-sky-800', Icon: Utensils, title: `${placeName(t)} sent an order: ${a.round.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}`,
          warn: a.round.items.reduce((n, i) => n + (Number(i.qty) || 0), 0) > BIG_ORDER ? 'Very big order. Check that these guests are at the table before you OK it.' : '' };
  const { Icon } = look;
  return (
    <div className={`flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 rounded-2xl border ${look.box}`}>
      <span className={`w-9 h-9 rounded-xl bg-white grid place-items-center flex-shrink-0 ${look.icon}`}><Icon size={18} /></span>
      <p className="flex-1 min-w-[180px] text-sm text-gray-900"><b>{look.title}</b> <span className="text-gray-600">· {agoLabel(a.at)}</span>{look.warn && <span className="block text-[13px] font-semibold text-red-800">{look.warn}</span>}</p>
      <div className="flex gap-2">
        {a.kind === 'waiter' && <button type="button" disabled={busy} onClick={onWaiter} className="h-10 px-3.5 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">On my way</button>}
        {a.kind === 'bill' && <button type="button" onClick={onOpen} className="h-10 px-3.5 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">Open bill</button>}
        {a.kind === 'held' && (
          <>
            <button type="button" disabled={busy} onClick={onAccept} className="h-10 px-3.5 rounded-xl bg-gray-900 text-white text-[13px] font-bold">OK, to the kitchen</button>
            <button type="button" disabled={busy} onClick={onReject} className="h-10 px-3 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">Cancel</button>
          </>
        )}
      </div>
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
      Tables turn amber while food cooks, green once served, red when they ask for the bill, violet when paid. Clear a paid table when it is cleaned; one nobody clears is free again after 8 hours.
    </p>
  );
}

function TableDetail({ t, tables, slug, pin, colors, config, busy, act, onOrder }) {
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
            {s.rounds.map((r) => {
              const rl = ROUND_LOOK[r.status] || ROUND_LOOK.new;
              const live = ['new', 'cooking', 'ready'].includes(r.status);
              return (
                <div key={r.id} className={`rounded-xl border border-gray-100 px-3 py-2.5 space-y-1.5 ${r.status === 'cancelled' ? 'opacity-60' : ''}`}>
                  <div className="flex items-center gap-2">
                    <p className="flex-1 text-[12.5px] font-extrabold text-gray-600">Order {r.no} · {clock(r.createdAt)}{r.byStaff ? ' · waiter' : ''}</p>
                    <span className={`px-2 py-0.5 rounded-full border text-[11px] font-extrabold ${rl.chip}`}>{rl.label}</span>
                  </div>
                  {r.items.map((i, n) => (
                    <div key={n} className="flex justify-between gap-2 text-[13.5px] text-gray-900">
                      <span className="min-w-0">
                        {i.qty} × {i.name}{i.variant ? <span className="text-gray-600"> ({i.variant})</span> : null}
                        {i.asks?.length > 0 && <span className="block text-xs font-bold text-red-700">{askWords(i.asks)}</span>}
                      </span>
                      <span className="font-semibold">{inr(i.qty * i.price)}</span>
                    </div>
                  ))}
                  {r.note && <p className="text-xs text-amber-800">Note: {r.note}</p>}
                  {(live || r.status === 'held') && s.status === 'open' && (
                    <div className="flex gap-3 pt-0.5">
                      {r.status === 'held' && <button type="button" disabled={!!busy} onClick={() => act(`r-${r.id}`, () => dineRoundSetOwner(slug, pin, r.id, 'new'))} className="text-[12.5px] font-bold underline underline-offset-2" style={{ color: colors.button }}>OK, to the kitchen</button>}
                      {live && r.status !== 'held' && <button type="button" disabled={!!busy} onClick={() => act(`r-${r.id}`, () => dineRoundSetOwner(slug, pin, r.id, 'served'))} className="text-[12.5px] font-bold underline underline-offset-2" style={{ color: colors.button }}>Mark served</button>}
                      <button type="button" disabled={!!busy} onClick={() => { if (window.confirm(`Cancel order ${r.no} of ${placeName(t)}?`)) act(`r-${r.id}`, () => dineRoundSetOwner(slug, pin, r.id, 'cancelled')); }} className="text-[12.5px] font-semibold text-gray-600 underline underline-offset-2">Cancel</button>
                    </div>
                  )}
                </div>
              );
            })}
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
              <p className="text-xs text-gray-600">Guests who pay from their phone turn paid by themselves.</p>
              <button type="button" onClick={() => { if (window.confirm(`Guests at ${placeName(t)} left without paying, or opened it by mistake? This cancels the orders.`)) act(`cx-${t.id}`, () => dineClear(slug, pin, t.id, true), `${placeName(t)} cancelled and free.`); }}
                className="text-[12.5px] font-semibold text-gray-600 underline underline-offset-2">{room ? 'Cancel this room’s bill' : 'Cancel this table'}</button>
            </div>
          )}

          {s.status === 'paid' && (
            <div className="space-y-2.5">
              <p className="rounded-xl border border-violet-300 bg-violet-50 px-3 py-2.5 text-[13.5px] text-violet-950">
                <b>Paid {inr(s.total)} · {PAID_WORD[s.paidBy] || 'Paid'}</b>{s.billNo ? ` · Bill ${s.billNo}` : ''}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={openBill} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5"><ExternalLink size={15} /> View bill</button>
                <button type="button" onClick={sendBill} disabled={!s.guestPhone} className="h-11 rounded-xl border border-gray-300 bg-white text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"><MessageCircle size={15} /> Bill on WhatsApp</button>
              </div>
              <button type="button" disabled={!!busy} onClick={() => act(`clr-${t.id}`, () => dineClear(slug, pin, t.id, false), `${placeName(t)} is free.`)}
                className="w-full h-12 rounded-xl bg-gray-900 text-white text-sm font-extrabold flex items-center justify-center gap-2">
                <Check size={17} /> {room ? 'Room ready: make it free' : 'Table cleaned: make it free'}
              </button>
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
