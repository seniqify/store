import { useState, useEffect, useCallback, useRef, useMemo, useDeferredValue, memo } from 'react';
import {
  RefreshCw, Phone, MessageCircle, MapPin, Clock, ShoppingBag, Printer, Check, Truck, CalendarDays, MoreHorizontal, Search, X, Star,
  Bike, Link2, RotateCcw, AlertTriangle, CheckCircle2, ShieldAlert,
} from 'lucide-react';
import { fetchOrders, peekOrders, setOrderStatus, setOrderPaid, markSelfDelivered, waiveAdvance, refundAdvance } from '../../utils/orderService';
import { isBookingRow } from '../../utils/booking';
import AskAdvanceSheet from './AskAdvanceSheet';
import { advanceState, balanceDue, advanceReasonText, advanceSettings, canAskAdvance, advanceAskMessage, advanceRefundOptions } from '../../../shared/advance.mjs';
import { shipmentOp } from '../../utils/shippingConnect';
import ShipBookModal from './ShipBookModal';
import { IndiaPostParcel } from './IndiaPostSheet';
import { formatINR } from '../../utils/currency';
import { openDeliverySlip } from '../../utils/deliverySlip';
import { unitCostForItem } from '../../utils/variants';
import {
  listableRows, isPartialList, isOrdersUnpaid, countUnpaid, statusCounts,
  paymentLabelState, orderDayKey, todayKeys, dayCounts,
} from '../../utils/ordersView';
import { LIST_PAGE_SIZE } from '../../utils/listPage';
import { createPaymentLink, paymentLinkMessage } from '../../utils/paymentLinks';
import { customerHistory, rtoRisk, RTO_DEFAULTS } from '../../utils/rtoRisk';
import { prepayDiscount } from '../../utils/deliveryTools';
import { createReviewInvite } from '../../utils/reviewService';
import { reviewLink, reviewInviteMessage } from '../../utils/reviewShape';
import {
  STAGE_TABS, orderStage, stageTab, tabCounts, orderSteps, nextStep, needsCallFirst, courierProgress, paymentChip, paymentShort,
  withKitchen, foodPill, foodSteps, isPickup, isTableBill, FOOD_TAB_LABEL,
} from '../../utils/orderCard';
import { isStayBill, orderKind, kindTabs, openTables } from '../../utils/orderKind';
import { priceFlagged, priceNote } from '../../utils/priceCheck';
import { stockWentBack } from '../../utils/stockCount';
import { dineBoard } from '../../utils/dineService';
import OrderKindTag from './OrderKindTag';
import TablesNow from './TablesNow';
import { BUCKET_META, courierInfo, classifyBucket } from '../../utils/deliveryStatus';
import { openPendingTab, showPdfIn, showLinkIn, closeTab } from '../../utils/openPdf';

// Two vocabularies over the same rows: product stores see Orders (delivery
// lifecycle); service stores see Leads (inquiry lifecycle). Same status keys in
// the DB, different labels + WhatsApp messages.
const STATUS_ORDERS = {
  new:        { label: 'New',             emoji: '🆕', cls: 'bg-amber-100 text-amber-700' },
  confirmed:  { label: 'Confirmed',       emoji: '✅', cls: 'bg-emerald-100 text-emerald-700' },
  dispatched: { label: 'Out for delivery', emoji: '🛵', cls: 'bg-indigo-100 text-indigo-700' },
  delivered:  { label: 'Delivered',       emoji: '📦', cls: 'bg-blue-100 text-blue-700' },
  cancelled:  { label: 'Cancelled',       emoji: '🚫', cls: 'bg-gray-100 text-gray-500' },
};
const STATUS_LEADS = {
  new:        { label: 'New',       emoji: '🆕', cls: 'bg-amber-100 text-amber-700' },
  confirmed:  { label: 'Contacted', emoji: '💬', cls: 'bg-emerald-100 text-emerald-700' },
  dispatched: { label: 'In talks',  emoji: '🤝', cls: 'bg-indigo-100 text-indigo-700' },
  delivered:  { label: 'Won',       emoji: '🎉', cls: 'bg-blue-100 text-blue-700' },
  cancelled:  { label: 'Lost',      emoji: '✖️', cls: 'bg-gray-100 text-gray-500' },
};
const FILTERS_ORDERS = ['all', 'new', 'confirmed', 'dispatched', 'delivered', 'cancelled'];
const FILTERS_LEADS  = ['all', 'new', 'confirmed', 'delivered', 'cancelled'];

// Accent colour per status — drives the card's left stripe + progress fill.
const STATUS_COLOR = {
  new:        '#d97706',   // amber-600
  confirmed:  '#059669',   // emerald-600
  dispatched: '#4f46e5',   // indigo-600
  delivered:  '#2563eb',   // blue-600
  cancelled:  '#9ca3af',   // gray-400
};

// Customer-facing WhatsApp update for each status change. Sent from the owner's
// own number via a prefilled wa.me link (one tap) — no API needed.
function updateMsg(status, o, storeName, leads = false) {
  const name = o.customer_name?.trim() || 'there';
  const at   = storeName ? ` at ${storeName}` : '';
  if (leads) {
    switch (status) {
      case 'confirmed':
        return `Hi ${name}, thank you for your inquiry${at}! 🙏 I'd love to understand your requirements better — when is a good time to talk?`;
      case 'delivered':
        return `Hi ${name}, wonderful — we're all set to go ahead${at}! Thank you for choosing us 🙏`;
      default:
        return `Hi ${name}, thank you for your inquiry${at}! 🙏`;
    }
  }
  switch (status) {
    case 'confirmed':
      return `Hi ${name}, your order${at} is confirmed ✅ We're preparing it now and will let you know when it's on the way. Thank you! 🙏`;
    case 'dispatched':
      return `Hi ${name}, good news — your order${at} is out for delivery 🛵 It'll reach you shortly!`;
    case 'delivered':
      return `Hi ${name}, your order${at} has been delivered 📦 Thank you for shopping with us — we'd love to serve you again! 🙏`;
    default:
      return `Hi ${name}, thank you for your order${at}! 🙏`;
  }
}

function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);  if (d < 7)  return `${d} day${d > 1 ? 's' : ''} ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

// Fixed defaults: a fresh [] or {} on every render would look like a changed
// prop to every memoised card and redraw the whole list on each keystroke.
const NO_RIDERS = [];
const NO_PAY_INFO = {};
const NO_STORE = {};
const ALL_MODES = 'dinein,takeaway,delivery';   // a restaurant's ways of ordering, as one string (a stable prop)

// A service shop's bookings have their own section: a paid one is an order for
// Stats and Customers, and is left out of the price requests. A hotel guest's
// bill is on the front desk in the same way.
const rowsOf = (raw, hideBookings) => { const rows = listableRows(raw).filter((o) => !isStayBill(o)); return hideBookings ? rows.filter((o) => !isBookingRow(o)) : rows; };

export default function OrdersTab({ slug, pin, themeColor = '#0d9488', storeName = '', mode = 'orders', riders = NO_RIDERS, payInfo = NO_PAY_INFO, store = NO_STORE, rto = RTO_DEFAULTS, searchSeed = null, wide = false, food = false, kitchen = null, modes = ALL_MODES, onOpenTables, hideBookings = false, leadWord = 'lead' }) {
  const leads   = mode === 'leads';
  // Delivery → Ship: the same cards, only the orders still to send.
  const shipOnly = mode === 'ship';
  const STATUS  = leads ? STATUS_LEADS : STATUS_ORDERS;
  const FILTERS = leads ? FILTERS_LEADS : FILTERS_ORDERS;
  const noun    = leads ? leadWord : 'order';

  // null = loading. Opening the tab shows the orders another tab already read
  // (only if nothing changed since), then refreshes them.
  const [loaded,     setOrders]     = useState(() => {
    const seen = peekOrders(slug, { includeAbandoned: true });
    return seen ? rowsOf(seen, hideBookings) : null;
  });
  // The list always opens on All (founder, 2026-10-05); the stage tabs narrow it.
  const [filter,     setFilter]     = useState(shipOnly ? 'to_ship' : 'all');
  const [query,      setQuery]      = useState('');     // find one customer / order fast
  // The box shows every letter at once; the list follows a beat behind, so
  // filtering hundreds of cards never holds up the typing.
  const searchText = useDeferredValue(query);
  // Text typed in the dashboard's own search box lands here (once per hand-off).
  const [seedSeen, setSeedSeen] = useState(null);
  if (searchSeed?.q && searchSeed !== seedSeen) { setSeedSeen(searchSeed); setQuery(searchSeed.q); }
  const [dateFilter, setDateFilter] = useState('all');  // all | today | yesterday | 'YYYY-MM-DD'
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [kind,       setKind]       = useState('all');  // restaurants: all | table | takeaway | delivery
  const [busy,       setBusy]       = useState(false);
  // Computer (wide): the order open on the right of the list.
  const [selectedId, setSelectedId] = useState(null);
  const [acceptingAll, setAcceptingAll] = useState(false);
  // Cards drawn, for one view of the list: a new search or chip starts again at
  // the first page; a refresh keeps what the seller already opened.
  const [more,       setMore]       = useState({ view: '', n: LIST_PAGE_SIZE });
  const dateRef = useRef(null);

  // A restaurant's list carries the kitchen screen's progress on each order.
  const marks = food && kitchen ? JSON.stringify(kitchen) : '';
  const orders = useMemo(() => (loaded && marks ? withKitchen(loaded, JSON.parse(marks)) : loaded), [loaded, marks]);
  const [refreshing, setRefreshing] = useState(false);
  // The list holds the last 30 days (never fewer than the newest 500). Older
  // orders are in the Sales statement, or here after "Show older orders".
  const [win, setWin] = useState(() => peekOrders(slug, { includeAbandoned: true })?.window ?? null);
  const [showAll, setShowAll] = useState(false);
  // Some older orders could not be read (a page failed) - the list says so.
  const [listPartial, setListPartial] = useState(false);
  // The rows on screen, for the silent poll to keep older orders from instead
  // of re-reading the whole history every 20 seconds.
  const shownRef = useRef({ rows: null, partial: false });
  useEffect(() => { shownRef.current = { rows: loaded, partial: listPartial }; }, [loaded, listPartial]);
  // The clock, read once when rows land rather than during render, so "Today"
  // does not quietly change meaning between two renders of the same list.
  const [loadedAt,   setLoadedAt]   = useState(() => (loaded ? Date.now() : null));

  // Initial load shows the skeleton; refresh() updates in place (no flash) so it
  // can run silently on a timer / focus without disrupting the list.
  // fetchOrders reads every order, newest first. `quick` (the silent poll)
  // re-reads only the newest page and keeps the older orders already on screen.
  // `shared` (opening the tab) takes the copy the other tabs share, which is
  // only reused while nothing has changed. Refresh and every action read the
  // whole history again.
  const take = useCallback(async ({ quick = false, shared = false, onFirst } = {}) => {
    const shown = shownRef.current;
    const reuse = quick && Array.isArray(shown.rows) && !shown.partial ? shown.rows : null;
    // The silent poll re-reads the newest page on top of what is shown. Opening
    // the tab takes the shared copy; Refresh and every action read again.
    const raw = reuse
      ? await fetchOrders(slug, pin, { includeAbandoned: true, reuse })
      : await fetchOrders(slug, pin, { includeAbandoned: true, history: showAll ? 'all' : 'recent', fresh: !shared, onFirstPage: onFirst });
    const rows = rowsOf(raw, hideBookings);
    setListPartial(isPartialList(raw));
    if (!reuse) setWin(raw.window ?? null);
    setLoadedAt(Date.now());
    return rows;
  }, [slug, pin, showAll, hideBookings]);

  // Restaurants: the tables that ordered and have not paid yet (they are no
  // order until the bill is paid). A failed look keeps what is on screen.
  const [tablesNow, setTablesNow] = useState({ list: [], at: 0 });
  const tablesRefused = useRef(false);
  const lookAtTables = useCallback(() => {
    if (!food || shipOnly || tablesRefused.current) return;
    dineBoard(slug, pin).then((board) => setTablesNow({ list: openTables(board), at: Date.now() })).catch((e) => { if (e.code === '42501') tablesRefused.current = true; /* else: next look */ });
  }, [food, shipOnly, slug, pin]);

  // A big shop's history takes several requests: show the newest orders the
  // moment they arrive (when nothing is on screen yet) and fill in the rest.
  const [loadingOlder, setLoadingOlder] = useState(false);
  const load = useCallback(async () => {
    lookAtTables();
    let early = false;
    const onFirst = (first) => {
      if (shownRef.current.rows) return;
      early = true;
      setOrders(rowsOf(first, hideBookings));
      setLoadedAt(Date.now());
      setLoadingOlder(true);
    };
    const rows = await take({ shared: true, onFirst });
    setOrders(rows);
    if (early || showAll) setLoadingOlder(false);
  }, [take, showAll, lookAtTables, hideBookings]);
  // "Show older orders": the whole history (one request when the server can).
  // Changing showAll re-runs load() through its effect.
  const showOlder = useCallback(() => {
    setLoadingOlder(true);
    setShowAll(true);
  }, []);

  const refresh = useCallback(async ({ quick = false } = {}) => {
    setRefreshing(true);
    lookAtTables();
    try { setOrders(await take({ quick })); } finally { setRefreshing(false); }
  }, [take, lookAtTables]);

  useEffect(() => { load(); }, [load]);

  // Live updates: a new order placed while this tab is open used to require a
  // manual refresh (it wouldn't just appear). Now we refetch when the tab regains
  // focus and gently poll (~20s) while it's visible.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') refresh({ quick: true }); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    const id = setInterval(onVisible, 20000);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(id);
    };
  }, [refresh]);

  // Stable across renders, so the memoised cards below are not redrawn on
  // every keystroke of the search just because these were remade.
  // The one place this screen writes a status: the merchant's own action (a card
  // button, or "Accept all" below, which is the same action for many orders).
  const saveStatus = useCallback(async (id, status) => { await setOrderStatus(slug, pin, id, status); }, [slug, pin]);

  const changeStatus = useCallback(async (id, status) => {
    setBusy(true);
    setOrders((os) => os.map((o) => (o.id === id ? { ...o, status } : o)));
    await saveStatus(id, status);
    setBusy(false);
    // The database fills in what follows from a status (orders_payment_automation:
    // delivered COD -> paid, delivered_at), so read the row back.
    if (!leads) refresh();
  }, [saveStatus, leads, refresh]);

  // "Accept all": the same plain status change as each card's Accept (no
  // message is sent by itself), for every new order that is a real sale.
  // Pay-online orders the buyer never paid ("not paid") are left alone.
  const acceptAll = useCallback(async (ids) => {
    if (!ids.length) return;
    setAcceptingAll(true);
    setBusy(true);
    setOrders((os) => os.map((o) => (ids.includes(o.id) ? { ...o, status: 'confirmed' } : o)));
    for (const id of ids) await saveStatus(id, 'confirmed');
    setBusy(false);
    setAcceptingAll(false);
    refresh();
  }, [saveStatus, refresh]);

  const markPaid = useCallback(async (id, paid) => {
    setBusy(true);
    setOrders((os) => os.map((o) => (o.id === id ? { ...o, paid } : o)));
    await setOrderPaid(slug, pin, id, paid);
    setBusy(false);
  }, [slug, pin]);

  // Counts over the LOADED list - this screen answers "how many can I open?",
  // never "what are my books?". Accounting totals live on Home/Stats/Payments.
  // Worked out once per list, not once per keystroke of the search.
  // A restaurant's kind chip (Tables, Takeaway, Delivery) comes first: every other
  // chip then counts only that kind, so a number is always the rows it opens.
  const pool = useMemo(
    () => (food && kind !== 'all' ? (orders || []).filter((o) => orderKind(o).group === kind) : orders || []),
    [orders, food, kind],
  );
  const kinds = useMemo(() => (food ? kindTabs(orders, modes.split(',')) : []), [food, orders, modes]);
  const { counts, stages, unpaidCount, dateCounts } = useMemo(() => ({
    counts: statusCounts(pool),
    stages: tabCounts(pool),
    // Unpaid = a real order whose money has not arrived. The SAME predicate runs
    // the filter below, so the chip's number and the rows it opens cannot diverge.
    unpaidCount: countUnpaid(pool, { leads }),
    dateCounts: dayCounts(pool),
  }), [pool, leads]);

  // RTO protection reads each customer's history at this shop.
  // One reading per list (not per render), so the memoised cards stay put while typing.
  const risks = useMemo(() => {
    const history = customerHistory(orders || []);
    return new Map((orders || []).map((o) => [o.id, rtoRisk(o, history, rto)]));
  }, [orders, rto]);

  // Date filtering - collapse the endless list to a single day. Keys are the
  // MERCHANT's civil date (Asia/Kolkata), so "Today" means their today wherever
  // they happen to be looking from.
  const { today: todayKey, yesterday: yestKey } = todayKeys(loadedAt);
  const isSpecificDate = dateFilter !== 'all' && dateFilter !== 'today' && dateFilter !== 'yesterday';
  const prettyDate = (ymd) => new Date(ymd + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  // ── Search — the way to find ONE customer without scrolling ────────────────
  // A search deliberately IGNORES the date/status/unpaid chips and looks at every
  // order. Searching a name while "Today" is selected and getting nothing is the
  // exact frustration this is here to remove — if the order exists, it is found.
  const q         = searchText.trim().toLowerCase();
  const searching = q.length > 0;

  // Worked out only when the list, the chips or the (deferred) search change.
  const filtered = useMemo(() => {
    const qDigits   = q.replace(/\D/g, '');
    // The short reference the customer sees on their order page / WhatsApp
    // ("Order #A7F2C"), so a seller can paste back whatever the buyer quotes.
    const orderRef  = (o) => String(o.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 5);
    const matchQuery = (o) => {
      // Phone: compare digits only, so "98765 43210" and "+919876543210" both hit.
      if (qDigits.length >= 3 && String(o.customer_phone || '').replace(/\D/g, '').includes(qDigits)) return true;
      const hay = [
        o.customer_name, o.destination, o.awb, o.courier, orderRef(o),
        ...(Array.isArray(o.items) ? o.items.map((i) => i?.name) : []),
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    };
    const dateKey  = (iso) => orderDayKey(iso);
    const matchDate = (o) => {
      if (dateFilter === 'all') return true;
      const k = dateKey(o.created_at);
      if (dateFilter === 'today')     return k === todayKey;
      if (dateFilter === 'yesterday') return k === yestKey;
      return k === dateFilter;
    };
    return searching
      ? (orders || []).filter(matchQuery)
      : pool
          .filter((o) => (filter === 'all' ? true : leads ? o.status === filter : stageTab(orderStage(o)) === filter))
          .filter((o) => (unpaidOnly ? isOrdersUnpaid(o) : true))
          .filter(matchDate);
  }, [orders, pool, q, searching, filter, leads, unpaidOnly, dateFilter, todayKey, yestKey]);

  // A page at a time behind "Show more", never silently cut off.
  const view      = `${q}|${kind}|${filter}|${dateFilter}|${unpaidOnly}`;
  const visible   = more.view === view ? more.n : LIST_PAGE_SIZE;
  const pageRows  = filtered.slice(0, visible);
  const remaining = filtered.length - pageRows.length;

  // New orders that are real sales, for "Accept all". One whose total needs a
  // look is accepted on its own card.
  const acceptable = leads || shipOnly ? [] : (orders || []).filter((o) => o.status === 'new' && orderStage(o) === 'to_ship' && !priceFlagged(o));
  // The order open on the right (computer): the one picked, else the first shown.
  const selected = wide ? (pageRows.find((o) => o.id === selectedId) || pageRows[0] || null) : null;
  const cardFor = (o) => (leads
    ? <LeadCard key={o.id} o={o} busy={busy} themeColor={themeColor} slug={slug} pin={pin}
                storeName={storeName} onStatus={changeStatus} onPaid={markPaid} leads riders={riders} payInfo={payInfo} store={store} />
    : <OrderCard key={o.id} o={o} busy={busy} themeColor={themeColor} slug={slug} pin={pin} now={loadedAt}
                 storeName={storeName} onStatus={changeStatus} onPaid={markPaid} riders={riders} payInfo={payInfo} store={store}
                 risk={food && !connectedCouriers(store).length ? null : risks.get(o.id)} rto={rto} onChanged={refresh} food={food} />);
  // The list grouped by the shop's own day, newest first (rows are already in order).
  const dayGroups = [];
  for (const o of wide ? pageRows : []) {
    const k = orderDayKey(o.created_at);
    const g = dayGroups[dayGroups.length - 1];
    if (g && g.key === k) g.rows.push(o); else dayGroups.push({ key: k, rows: [o] });
  }
  const dayLabel = (k) => (k === todayKey ? 'Today' : k === yestKey ? 'Yesterday' : k ? prettyDate(k) : 'Earlier');

  // ── Loading ──
  if (orders === null) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-gray-100 bg-white p-4 animate-pulse">
            <div className="h-3.5 w-1/3 bg-gray-200 rounded mb-3" />
            <div className="h-3 w-2/3 bg-gray-100 rounded mb-2" />
            <div className="h-9 bg-gray-100 rounded-xl mt-3" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
            {leads
              ? <MessageCircle size={18} style={{ color: themeColor }} />
              : <ShoppingBag size={18} style={{ color: themeColor }} />}
            {leads ? `${noun[0].toUpperCase()}${noun.slice(1)}s` : shipOnly ? (food ? 'To send' : 'To ship') : 'Orders'}
          </h2>
          <p className="text-xs text-gray-400 mt-0.5">
            {orders.length === 0 ? `No ${noun}s yet`
              : leads ? `${orders.length} total · ${counts.new || 0} new`
              : `${stages.to_ship} to ${food ? 'send' : 'ship'} · ${stages.on_the_way} on the way`}
          </p>
          {loadingOlder && (
            <p className="text-[11px] text-gray-500 mt-1">Showing your newest {noun}s. Loading older ones…</p>
          )}
          {!loadingOlder && win && !showAll && win.older > 0 && (
            <p className="text-[11px] text-gray-500 mt-1">
              Last {win.days} days. {win.older.toLocaleString('en-IN')} older {win.older === 1 ? noun : `${noun}s`} are in your Sales statement.{' '}
              <button type="button" onClick={showOlder} className="font-semibold text-gray-700 underline underline-offset-2">Show older {noun}s</button>
            </p>
          )}
          {listPartial && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-2 py-1 mt-1.5 inline-block">
              Some older {noun}s didn&rsquo;t load. Tap Refresh to try again.
            </p>
          )}
        </div>
        <button onClick={() => refresh()} disabled={refreshing}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-600 border border-gray-200
                     rounded-xl px-3 py-2 hover:bg-gray-50 active:scale-95 transition disabled:opacity-60">
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      {/* New orders waiting: accept them in one go */}
      {acceptable.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse flex-shrink-0" />
          <p className="flex-1 min-w-0 text-sm font-bold text-amber-900">
            {acceptable.length} new {acceptable.length === 1 ? 'order' : 'orders'} waiting to be accepted
          </p>
          <button type="button" disabled={acceptingAll || busy} onClick={() => acceptAll(acceptable.map((o) => o.id))}
            className="h-8 px-3 rounded-lg bg-amber-600 text-white text-[13px] font-bold hover:bg-amber-700 active:scale-[0.98] transition disabled:opacity-60 flex-shrink-0">
            {acceptingAll ? 'Accepting…' : `Accept all ${acceptable.length}`}
          </button>
        </div>
      )}

      {/* Restaurants: who is eating now, before the paid bills below */}
      {!searching && filter === 'all' && !unpaidOnly && (dateFilter === 'all' || dateFilter === 'today') && (kind === 'all' || kind === 'table') && (
        <TablesNow tables={tablesNow.list} now={tablesNow.at} onOpen={onOpenTables} />
      )}

      {/* Empty state */}
      {orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-gray-50/50 p-10 text-center">
          <div className="text-4xl mb-3">{leads ? '💼' : '🧾'}</div>
          <p className="font-bold text-gray-800">No {noun}s yet</p>
          <p className="text-sm text-gray-400 mt-1 max-w-xs mx-auto">
            {leads
              ? 'When a customer requests a quote from your page, it\'ll show up here — with their details, budget and requirements.'
              : 'When a customer places an order from your page, it\'ll show up here — with their details and items.'}
          </p>
          <p className="text-xs text-gray-400 mt-3">Tip: share your page link on WhatsApp & Instagram to get your first {noun}.</p>
        </div>
      ) : (
        <>
          {/* Search — find one customer or order without scrolling the whole list */}
          <div className="flex items-center gap-2 bg-white rounded-xl border border-gray-200 px-3 py-2">
            <Search size={15} className="text-gray-400 flex-shrink-0" />
            <input value={query} onChange={(e) => setQuery(e.target.value)}
                   placeholder={leads ? 'Search name, number or requirement…' : 'Search name, number, item or order #…'}
                   className="flex-1 min-w-0 bg-transparent text-sm text-gray-900 placeholder-gray-400 focus:outline-none" />
            {query.trim() && (
              <button onClick={() => setQuery('')} aria-label="Clear search"
                className="flex-shrink-0 w-5 h-5 grid place-items-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-600">
                <X size={13} />
              </button>
            )}
          </div>

          {/* Say plainly that a search spans everything, so an empty result is trusted. */}
          {searching && (
            <p className="text-[11px] text-gray-400 px-1 -mt-1">
              {filtered.length === 0
                ? <>No {noun} matches “{searchText.trim()}”.</>
                : <><b className="text-gray-600">{filtered.length}</b> {filtered.length === 1 ? noun : `${noun}s`} found — searching all dates and statuses.</>}
            </p>
          )}

          {/* Chips are hidden while searching — a search overrides them, so leaving
              them looking active would misrepresent what the list is showing. */}
          {/* Restaurants: what kind of order, first of all */}
          {!searching && food && !shipOnly && kinds.length > 1 && (
            <div className="flex gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1" role="tablist" aria-label="Kind of order">
              {[{ key: 'all', label: 'All', n: orders.length }, ...kinds].map(({ key, label, n }) => {
                const active = kind === key;
                return (
                  <button key={key} type="button" role="tab" aria-selected={active} onClick={() => setKind(key)}
                    className={[
                      'flex-shrink-0 px-2.5 sm:px-3.5 py-2 rounded-xl text-[12.5px] sm:text-[13px] font-bold border transition',
                      active ? 'text-white border-transparent' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
                    ].join(' ')} style={active ? { backgroundColor: themeColor } : undefined}>
                    {label}{n > 0 && <span className={active ? 'opacity-75' : 'text-gray-400'}> · {n}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {!searching && !shipOnly && (<>
          {/* Date filter — Today / Yesterday / pick any day, so the list isn't endless */}
          <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
            {[
              { key: 'all',       label: 'All dates', n: pool.length },
              { key: 'today',     label: 'Today',     n: dateCounts[todayKey] || 0 },
              { key: 'yesterday', label: 'Yesterday', n: dateCounts[yestKey] || 0 },
            ].map(({ key, label, n }) => {
              const active = dateFilter === key;
              return (
                <button key={key} onClick={() => setDateFilter(key)}
                  className={[
                    'flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition',
                    active ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                  ].join(' ')}>
                  {label}{n > 0 && <span className={active ? 'opacity-70' : 'text-gray-400'}> ({n})</span>}
                </button>
              );
            })}
            {/* Calendar — jump to any specific day */}
            <label
              onClick={() => { try { dateRef.current?.showPicker(); } catch { /* older browsers just focus the input */ } }}
              className={[
                'flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition',
                isSpecificDate ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
              ].join(' ')}>
              <CalendarDays size={13} />
              {isSpecificDate ? prettyDate(dateFilter) : 'Pick a date'}
              <input ref={dateRef} type="date" max={todayKey} tabIndex={-1}
                value={isSpecificDate ? dateFilter : ''}
                onChange={(e) => setDateFilter(e.target.value || 'all')}
                className="sr-only" />
            </label>
          </div>

          {/* Stage tabs (orders): where each order stands, read from what happened. */}
          {!leads && (
            <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1" role="tablist" aria-label="Order stages">
              {[{ key: 'all', label: 'All' },
                ...STAGE_TABS.filter((t) => t.key === 'to_ship' || t.key === 'on_the_way' || t.key === 'delivered'
                  || stages[t.key] > 0 || filter === t.key)].map(({ key, label }) => {
                const active = filter === key;
                const n = key === 'all' ? pool.length : stages[key];
                return (
                  <button key={key} type="button" role="tab" aria-selected={active} onClick={() => setFilter(key)}
                    className={[
                      'flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition',
                      active ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                    ].join(' ')}>
                    {(food && FOOD_TAB_LABEL[key]) || label}{n > 0 && <span className={active ? 'opacity-70' : 'text-gray-400'}> · {n}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {/* Filter chips */}
          <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-1 px-1">
            {leads && FILTERS.map((f) => {
              const active = filter === f;
              const n = f === 'all' ? orders.length : (counts[f] || 0);
              const label = f === 'all' ? 'All' : STATUS[f].label;
              return (
                <button key={f} onClick={() => setFilter(f)}
                  className={[
                    'flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition',
                    active ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-300',
                  ].join(' ')}>
                  {f !== 'all' && <span className="mr-1">{STATUS[f].emoji}</span>}{label} {n > 0 && <span className={active ? 'opacity-70' : 'text-gray-400'}>({n})</span>}
                </button>
              );
            })}
            {/* Payment filter (orders only) — jump to what's still owed. */}
            {!leads && unpaidCount > 0 && (
              <button onClick={() => setUnpaidOnly((v) => !v)}
                className={[
                  'flex-shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold border transition',
                  unpaidOnly ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-600 border-amber-200 hover:bg-amber-50',
                ].join(' ')}>
                💰 Unpaid <span className={unpaidOnly ? 'opacity-80' : 'text-amber-400'}>({unpaidCount})</span>
              </button>
            )}
          </div>
          </>)}

          {/* How updates work */}
          <p className="flex items-center gap-1.5 text-[11px] text-gray-400 px-1">
            <MessageCircle size={12} className="text-emerald-500 flex-shrink-0" />
            {leads
              ? 'Status buttons just update the lead. Tap “Send update” to WhatsApp the customer a ready-made note — only when you want.'
              : food ? 'Orders follow the kitchen screen: Cooking, Ready, then out for delivery. Table bills appear here once they are paid.'
              : 'Orders move by themselves: the buyer confirms on WhatsApp, the courier updates delivery, and delivered cash-on-delivery turns Paid.'}
          </p>

          {/* Computer: the list on the left, the open order on the right */}
          {wide && pageRows.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)_440px] gap-5 items-start">
              <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
                {dayGroups.map((g) => (
                  <div key={g.key || 'earlier'}>
                    <div className="px-4 py-2 bg-gray-50 border-b border-gray-100 flex justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-gray-500">{dayLabel(g.key)}</span>
                      <span className="text-[12px] font-semibold text-gray-500">{g.rows.length} {g.rows.length === 1 ? noun : `${noun}s`}</span>
                    </div>
                    {g.rows.map((o) => (
                      <OrderRow key={o.id} o={o} active={selected?.id === o.id} themeColor={themeColor}
                                leads={leads} food={food} STATUS={STATUS} onPick={() => setSelectedId(o.id)} />
                    ))}
                  </div>
                ))}
                {remaining > 0 && (
                  <div className="p-3 text-center border-t border-gray-100">
                    <button type="button" onClick={() => setMore({ view, n: visible + LIST_PAGE_SIZE })}
                      className="px-5 py-2.5 rounded-xl bg-white border border-gray-200 text-sm font-bold text-gray-800 hover:bg-gray-50 active:scale-[0.98] transition">
                      Show {Math.min(LIST_PAGE_SIZE, remaining)} more
                    </button>
                    <p className="text-xs text-gray-400 mt-1.5">Showing {pageRows.length} of {filtered.length} {noun}s</p>
                  </div>
                )}
              </div>
              <div className="sticky top-[88px] max-h-[calc(100vh-104px)] overflow-y-auto rounded-2xl">
                {selected && cardFor(selected)}
              </div>
            </div>
          )}

          {/* Phone (and narrow screens): one card after another */}
          <div className="space-y-3">
            {!wide && pageRows.map(cardFor)}
            {/* The searching case already has its own message above the list. */}
            {filtered.length === 0 && !searching && (
              <p className="text-center text-sm text-gray-400 py-8">
                {leads
                  ? <>No {filter === 'all' ? '' : `${STATUS[filter]?.label.toLowerCase()} `}{noun}s</>
                  : filter === 'to_ship' ? <>Nothing to {food ? 'send' : 'ship'}</>
                  : kind === 'table' && filter === 'all' ? <>No paid table bills</>
                  : <>No {filter === 'all' ? '' : `${(STAGE_TABS.find((t) => t.key === filter)?.label || '').toLowerCase()} `}{kind === 'all' ? '' : `${kind} `}orders</>}
                {dateFilter === 'all' ? '' : dateFilter === 'today' ? ' today' : dateFilter === 'yesterday' ? ' yesterday' : ` on ${prettyDate(dateFilter)}`}.
              </p>
            )}

            {/* A page size, never a cap: every order is one tap away. */}
            {!wide && remaining > 0 && (
              <div className="flex flex-col items-center gap-2 pt-1">
                <button type="button"
                  onClick={() => setMore({ view, n: visible + LIST_PAGE_SIZE })}
                  className="px-6 py-3 rounded-xl bg-white border border-gray-200 text-sm font-bold text-gray-800
                             shadow-sm hover:bg-gray-50 active:scale-[0.98] transition-all">
                  Show {Math.min(LIST_PAGE_SIZE, remaining)} more
                </button>
                <p className="text-xs text-gray-400">Showing {pageRows.length} of {filtered.length} {noun}s</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Computer list row ───────────────────────────────────────────────────────
// One line per order in the left-hand list; the full card opens on the right.
const ROW_STAGE = {
  new:        { label: 'New',        color: '#b45309', bg: '#fef3c7' },
  to_ship:    { label: 'To ship',    color: '#047857', bg: '#d1fae5' },
  not_paid:   { label: 'Not paid',   color: '#4b5563', bg: '#f3f4f6' },
  on_the_way: { label: 'On the way', color: '#4338ca', bg: '#e0e7ff' },
  delivered:  { label: 'Delivered',  color: '#1d4ed8', bg: '#dbeafe' },
  returned:   { label: 'Returned',   color: '#b91c1c', bg: '#fee2e2' },
  cancelled:  { label: 'Cancelled',  color: '#4b5563', bg: '#f3f4f6' },
};
// A restaurant's order while the kitchen has it (foodPill).
const FOOD_LOOK = {
  to_send: { color: '#1d4ed8', bg: '#dbeafe', cls: 'bg-blue-50 text-blue-700' },
  cooking: { color: '#b45309', bg: '#fef3c7', cls: 'bg-amber-50 text-amber-800' },
  ready:   { color: '#6d28d9', bg: '#ede9fe', cls: 'bg-violet-50 text-violet-800' },
  served:  { color: '#047857', bg: '#d1fae5', cls: 'bg-emerald-50 text-emerald-700' },
};
const PAY_TONE = { paid: 'text-emerald-700', due: 'text-amber-700', bad: 'text-red-700', muted: 'text-gray-500' };

const OrderRow = memo(function OrderRow({ o, active, themeColor, leads, food, STATUS, onPick }) {
  let st;
  if (leads) {
    const s = STATUS[o.status] || STATUS.new;
    st = { label: s.label, color: '#374151', bg: '#f3f4f6' };
  } else {
    const stage = orderStage(o);
    const key = o.status === 'new' && stage === 'to_ship' ? 'new' : stage === 'not_paid' ? 'not_paid' : stageTab(stage);
    st = ROW_STAGE[key] || ROW_STAGE.to_ship;
    const fp = food ? foodPill(o) : null;
    if (fp && key !== 'new') st = { ...FOOD_LOOK[fp.key], label: fp.label };
  }
  const pay = paymentChip(o);
  const payShort = paymentShort(o);
  const kind = food ? orderKind(o) : null;
  const items = Array.isArray(o.items)
    ? o.items.map((i) => (i?.name ? `${i.name}${Number(i.qty) > 1 ? ` ×${i.qty}` : ''}${i.free ? ' (free)' : ''}` : '')).filter(Boolean).join(', ')
    : '';
  const ref = String(o.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase();
  const name = o.customer_name?.trim() || 'Customer';
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <button type="button" onClick={onPick} aria-current={active ? 'true' : undefined}
      className={`w-full text-left grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 border-b border-gray-100 last:border-b-0 transition ${active ? '' : 'hover:bg-gray-50'}`}
      style={active ? { background: `${themeColor}12`, boxShadow: `inset 3px 0 0 ${themeColor}` } : undefined}>
      <span className="w-9 h-9 rounded-full grid place-items-center text-[13px] font-extrabold flex-shrink-0"
            style={{ background: `${themeColor}1a`, color: themeColor }}>{initials}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 min-w-0">
          <span className={`font-extrabold truncate ${o.status === 'cancelled' ? 'line-through text-gray-400' : 'text-gray-900'}`}>{name}</span>
          <span className="text-[12px] text-gray-400 font-semibold flex-shrink-0">#{ref} · {timeAgo(o.created_at)}</span>
        </span>
        <span className="flex items-center gap-1.5 min-w-0 mt-0.5">
          {kind && <OrderKindTag kind={kind} />}
          <span className="text-[13px] text-gray-500 truncate">
            {items || `${o.item_count || 0} items`}{o.destination && (!kind || kind.key === 'delivery') ? ` · ${o.destination}` : ''}
          </span>
        </span>
      </span>
      <span className="flex flex-col items-end gap-1">
        <span className="font-extrabold tabular-nums text-gray-900">{formatINR(Number(o.total) || 0)}</span>
        <span className="flex items-center gap-1.5">
          {!leads && <span className={`text-[11px] font-bold ${PAY_TONE[pay.tone] || 'text-gray-500'}`}>{payShort}</span>}
          <span className="inline-flex items-center gap-1 h-5 px-2 rounded-full text-[11px] font-bold whitespace-nowrap" style={{ background: st.bg, color: st.color }}>
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: st.color }} />{st.label}
          </span>
        </span>
      </span>
    </button>
  );
});

// The couriers this store has connected (Settings → Shipping), offered in Book courier.
const connectedCouriers = (store) => ['shadowfax', 'delhivery'].filter((c) => store?.shipping?.[c]);

// "Deliver it yourself" (founder, 2026-11-27: opening WhatsApp was annoying):
// mark it delivered right here and note what the delivery cost (delivery boy,
// petrol), so profit counts it like a courier charge. The last amount is
// remembered on this device. Sending the address to the delivery boy on
// WhatsApp stays one tap away for orders that are not delivered yet.
const OWN_COST_KEY = (slug) => `pl_own_delivery_cost_${slug}`;
function OwnDeliveryPanel({ o, slug, pin, themeColor, isCod, totalStr, riderHref, onDispatched, onDone, onClose, title = 'Delivered it yourself?' }) {
  const [cost, setCost] = useState(() => { try { return localStorage.getItem(OWN_COST_KEY(slug)) || ''; } catch { return ''; } });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const unpaidCod = isCod && !o.paid;
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await markSelfDelivered(slug, pin, o.id, cost === '' ? null : Number(cost));
      try { if (cost !== '') localStorage.setItem(OWN_COST_KEY(slug), String(cost)); } catch { /* private mode */ }
      onDone?.();
    } catch (e) {
      setErr(e.message || 'Could not mark it delivered.');
    } finally { setBusy(false); }
  };
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2.5">
      <p className="text-[14px] font-extrabold text-gray-900">{title}</p>
      <div>
        <label htmlFor={`own-cost-${o.id}`} className="block text-[12px] font-bold text-gray-700 mb-1">Delivery cost (₹) <span className="font-normal text-gray-400">optional</span></label>
        <input id={`own-cost-${o.id}`} inputMode="decimal" value={cost} placeholder="e.g. 40"
          onChange={(e) => setCost(e.target.value.replace(/[^0-9.]/g, '').slice(0, 7))}
          className="w-full h-11 rounded-xl border border-gray-200 bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-gray-200" />
        <p className="text-[11px] text-gray-500 mt-1">What this delivery cost you: delivery boy, petrol. Counted in your profit.</p>
      </div>
      {unpaidCod && <p className="text-[12px] font-semibold text-amber-800">{totalStr} cash collected: it is marked received too.</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save}
          className="flex-1 h-11 rounded-xl text-white text-[14px] font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50" style={{ backgroundColor: themeColor }}>
          <Check size={16} /> {busy ? 'Saving…' : unpaidCod ? `Delivered · ${totalStr} collected` : 'Mark delivered'}
        </button>
        <button type="button" disabled={busy} onClick={onClose} className="h-11 px-3 rounded-xl border border-gray-200 bg-white text-[13px] font-semibold text-gray-600">Cancel</button>
      </div>
      {riderHref && (
        <a href={riderHref} target="_blank" rel="noopener noreferrer" onClick={onDispatched}
          className="block text-[12px] font-semibold text-gray-600 underline underline-offset-2">Not delivered yet? Send the address to your delivery boy on WhatsApp</a>
      )}
      {err && <p className="text-[12px] text-red-600 font-semibold">{err}</p>}
    </div>
  );
}

// One-tap dispatch: prefilled WhatsApp to the store's delivery boy (set in
// Settings). Without a saved number it opens WhatsApp's chat picker instead.
function riderLink(o, storeName, phone, riderPhone) {
  const msg = [
    `🛵 *Delivery* — ${storeName || 'Store'}`,
    `👤 ${o.customer_name || 'Customer'}${phone ? ` · +91 ${phone}` : ''}`,
    `📍 ${o.destination || 'Address on order'}`,
    Array.isArray(o.items) && o.items.length
      ? `🛍️ ${o.items.map((it) => `${it.qty}× ${it.name}${it.free ? ' (free)' : ''}`).join(', ')}`
      : `🛍️ ${o.item_count} item${o.item_count === 1 ? '' : 's'}`,
    o.payment_method === 'cod'
      ? `💰 COLLECT ₹${Number(o.total).toLocaleString('en-IN')} (cash on delivery)`
      : `💰 ₹${Number(o.total).toLocaleString('en-IN')} — ${(o.payment_method || 'paid').toUpperCase()}`,
  ].join('\n');
  return riderPhone
    ? `https://wa.me/91${riderPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}

// "Request payment" — prefilled with the details matching the payment mode
// the customer chose at checkout. Deliberately plain text: no emoji (they
// mangle to � on some WhatsApp clients) and no upi:// link (WhatsApp doesn't
// linkify that scheme, so it renders as scammy-looking URL garbage).
// COD orders don't get the button; cash changes hands at the door.
function paymentRequestMessage(o, storeName, payInfo = {}) {
  if (o.payment_method === 'cod' || !(Number(o.total) > 0)) return null;
  const totalStr = `₹${Number(o.total).toLocaleString('en-IN')}`;
  const head = `Hi ${o.customer_name || 'there'}, this is *${storeName || 'our store'}*.\n` +
               `Your order of *${totalStr}* is confirmed.\n\n`;
  const tail = `\n\nOnce paid, kindly send the screenshot here and we will process your order right away. Thank you!`;
  const wantsUpi  = o.payment_method === 'upi' || o.payment_method === 'qr';
  const bank      = payInfo.bank;
  const hasBank   = Boolean(bank?.accountNumber);
  if ((wantsUpi || !hasBank) && payInfo.upi) {
    return head +
      `Please pay using UPI (GPay / PhonePe / Paytm):\n` +
      `UPI ID: *${payInfo.upi}*` +
      tail;
  }
  if (hasBank) {
    return head +
      `Please pay by bank transfer:\n` +
      (bank.accountName ? `Account Name: ${bank.accountName}\n` : '') +
      `Account No: ${bank.accountNumber}\n` +
      (bank.ifsc ? `IFSC: ${bank.ifsc}\n` : '') +
      (bank.bankName ? `Bank: ${bank.bankName}` : '').trim() +
      tail;
  }
  return null;   // no payment details saved in Settings yet
}

// Per-order profit (owner-only) — goods revenue minus this order's cost of
// goods, the ACTUAL courier charge saved at booking (order.shipping_cost, else
// the store's flat delivery cost), and the flat packaging cost. Known only when
// every item in the order has a cost price set, so the number is complete and
// honest. Mirrors the aggregate maths in Stats → Profit. Revenue is what the
// store actually COLLECTS (the order total, delivery and COD fees included).
function orderProfit(o, store = {}) {
  const prodByName = {};
  for (const p of (store.products || [])) { if (p && p.name) prodByName[p.name] = p; }
  const items = Array.isArray(o.items) ? o.items : [];
  let goods = 0, cogs = 0, uncovered = 0;
  for (const it of items) {
    const qty = Number(it.qty) || 0;
    goods += (Number(it.price) || 0) * qty;
    const c = unitCostForItem(prodByName[it.name], it);
    if (c != null) cogs += c * qty; else if (qty) uncovered++;
  }
  const delivery = Number(o.shipping_cost) > 0 ? Number(o.shipping_cost)
                 : Number(store.cart?.deliveryCost) > 0 ? Number(store.cart.deliveryCost) : 0;
  const packing  = Number(store.cart?.packagingCost) > 0 ? Number(store.cart.packagingCost) : 0;
  const collected = Number(o.total) > 0 ? Number(o.total) : goods;
  const known = items.length > 0 && uncovered === 0 && goods > 0 && o.status !== 'cancelled';
  return { known, profit: collected - cogs - delivery - packing, collected, cogs, delivery, packing };
}

// "Ask for a review" — creates a one-order review link on the server (PIN-gated,
// delivered orders only) and opens WhatsApp with it prefilled. Each tap makes a
// fresh link and retires the previous one, so a lost or forwarded link can be
// replaced.
function AskReviewButton({ o, slug, pin, storeName, phone, primary = false, themeColor }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState('');

  async function ask() {
    setErr('');
    setBusy(true);
    // Open the tab inside the tap: browsers block window.open after an await.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const token = await createReviewInvite(slug, pin, o.id);
      const text = reviewInviteMessage({
        customerName: o.customer_name, storeName, link: reviewLink(window.location.origin, token),
      });
      const url = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = url; else window.location.href = url;
    } catch (e) {
      if (win) win.close();
      setErr(e.message || 'Could not create the review link.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" onClick={ask} disabled={busy}
        className={primary
          ? 'w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white active:scale-[0.98] disabled:opacity-60'
          : 'w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-800 border border-amber-200 bg-amber-50 py-2 rounded-xl hover:bg-amber-100 active:scale-95 disabled:opacity-60'}
        style={primary ? { backgroundColor: themeColor } : undefined}
        title="Sends the customer a review link for this order only — nothing sends until you press send in WhatsApp">
        <Star size={primary ? 17 : 13} /> {busy ? 'Creating link…' : 'Ask for a review'}
      </button>
      {err && <p className="text-[11px] text-red-500 mt-1" role="alert">{err}</p>}
    </div>
  );
}

// Leads (service businesses) keep the status-button card: a lead is moved along
// by the conversation, not by a courier. Orders use OrderCard below.
// Both cards are memoised: a card redraws only when its own order (or a prop it
// reads) changes, not on every keystroke of the search above the list.
const LeadCard = memo(function LeadCard({ o, busy, themeColor, slug, pin, storeName, onStatus, onPaid, leads = false, riders = [], payInfo = {}, store = {} }) {
  const STATUS = leads ? STATUS_LEADS : STATUS_ORDERS;
  const st = STATUS[o.status] || STATUS.new;
  const phone = (o.customer_phone || '').replace(/\D/g, '');
  const [moreOpen, setMoreOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMsg, setLinkMsg]   = useState('');
  // The customer chose Pay Online and left before paying. Flagged, not hidden:
  // if money did arrive, the seller taps the chip to mark it paid.
  // One canonical decision for the payment chip, in a stated precedence. It used
  // to be decided here with a COD-only return test that read shipment_outcome
  // alone, so a returned UPI order - or one whose only evidence was a
  // "Returned To Seller" status string - showed as a plain Unpaid.
  const payState = paymentLabelState(o, { leads });
  const payIncomplete  = payState === 'incomplete';
  const payUnconfirmed = payState === 'unconfirmed';
  const codReturned    = payState === 'returned';

  // Per-order profit (owner-only) — goods revenue minus this order's cost of
  // goods, the ACTUAL courier charge saved at booking (order.shipping_cost, else
  // the store's flat delivery cost), and the flat packaging cost. Shown only when
  // every item in the order has a cost price set, so the number is complete and
  // honest. Mirrors the aggregate maths in Stats → Profit.
  const prodByName = {};
  for (const p of (store.products || [])) { if (p && p.name) prodByName[p.name] = p; }
  const oItems = Array.isArray(o.items) ? o.items : [];
  let pGoods = 0, pCogs = 0, pUncovered = 0;
  for (const it of oItems) {
    const qty = Number(it.qty) || 0;
    pGoods += (Number(it.price) || 0) * qty;
    // Per-variant cost: the picked option's own cost, else the product base cost.
    const c = unitCostForItem(prodByName[it.name], it);
    if (c != null) pCogs += c * qty; else if (qty) pUncovered++;
  }
  const pDelivery = Number(o.shipping_cost) > 0 ? Number(o.shipping_cost)
                  : Number(store.cart?.deliveryCost) > 0 ? Number(store.cart.deliveryCost) : 0;
  const pPacking  = Number(store.cart?.packagingCost) > 0 ? Number(store.cart.packagingCost) : 0;
  // Revenue is what the store actually COLLECTS — the order total (product +
  // the delivery fee + COD fee the customer pays, less any discount) — NOT the
  // product subtotal. Using product-only revenue subtracts the courier charge
  // without ever crediting the delivery/COD fee the customer paid toward it,
  // which understates (or flips negative) the real profit.
  const pCollected = Number(o.total) > 0 ? Number(o.total) : pGoods;
  const pProfit    = pCollected - pCogs - pDelivery - pPacking;
  const showProfit = !leads && oItems.length > 0 && pUncovered === 0 && pGoods > 0 && o.status !== 'cancelled';

  const riderWa = (p) => riderLink(o, storeName, phone, p);
  const dispatchRiders = riders.filter((r) => r?.phone);
  const totalStr = `₹${Number(o.total).toLocaleString('en-IN')}`;
  const payMsg = leads ? null : paymentRequestMessage(o, storeName, payInfo);
  const waMsg = encodeURIComponent(
    `Hi ${o.customer_name || 'there'}, thank you for your ${leads ? 'inquiry' : 'order'}${storeName ? ` at ${storeName}` : ''}! 🙏`
  );
  // wa.me link prefilled with the status-update message for `status`.
  const waUpdate = (status) => `https://wa.me/91${phone}?text=${encodeURIComponent(updateMsg(status, o, storeName, leads))}`;

  // Advancing an order is JUST the status change — accepting no longer auto-opens
  // WhatsApp. Notifying the customer is a separate, optional step ("Send update"
  // below), so accepting an order never forces a message to go out.
  function Advance({ to, label, style, className, full }) {
    const size = full ? 'w-full justify-center py-2.5 text-sm' : 'px-3 py-2 text-xs';
    const cls = `inline-flex items-center gap-1.5 font-bold text-white rounded-xl active:scale-95 disabled:opacity-50 ${size} ${className || ''}`;
    return (
      <button type="button" disabled={busy} onClick={() => onStatus(o.id, to)} className={cls} style={style}>
        {label}
      </button>
    );
  }

  // Optional, explicit customer notification for the order's CURRENT status —
  // decoupled from advancing it. Returns a button label, or null when there's no
  // ready-made message worth sending for this status.
  function sendUpdateLabel(status) {
    if (leads) {
      if (status === 'confirmed') return 'Send reply on WhatsApp';
      if (status === 'delivered') return 'Send “we’re on!” message';
      return null;
    }
    if (status === 'confirmed')  return 'Send confirmation to customer';
    if (status === 'dispatched') return 'Send “out for delivery” update';
    if (status === 'delivered')  return 'Send delivered update';
    return null;
  }

  // What goes in the "More" menu (secondary tools), gated by state.
  const canRequestPay = Boolean(payMsg) && Boolean(phone) && o.status !== 'cancelled';
  const canDispatch   = !leads && o.status !== 'cancelled' && o.status !== 'delivered';
  const canCancel     = o.status === 'new' || o.status === 'confirmed' || o.status === 'dispatched';
  // A Razorpay link for this order's exact amount: turns COD (or an unfinished
  // online payment) into prepaid. Not once a courier has it booked as COD.
  const canPayLink    = !leads && !o.paid && Boolean(store.payments?.razorpay) && Boolean(phone)
                        && !o.awb && Number(o.total) > 0 && o.status !== 'cancelled';
  const hasMore       = canRequestPay || canPayLink || canDispatch || canCancel || o.status === 'cancelled';

  async function sendPayLink() {
    setMoreOpen(false); setLinkMsg(''); setLinkBusy(true);
    // Open the tab inside the tap: browsers block window.open after an await.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const r = await createPaymentLink(slug, pin, o.id);
      if (r.paid) { if (win) win.close(); setLinkMsg('This order is already paid — tap Refresh.'); return; }
      const text = paymentLinkMessage({ customerName: o.customer_name, storeName, total: o.total, url: r.url });
      const wa = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = wa; else window.location.href = wa;
    } catch (e) {
      if (win) win.close();
      setLinkMsg(e.message || 'Could not create the payment link.');
    } finally {
      setLinkBusy(false);
    }
  }

  // Status progress (New → … → Delivered/Won). Cancelled sits off the path.
  const accent     = STATUS_COLOR[o.status] || STATUS_COLOR.new;
  const steps      = ['new', 'confirmed', 'dispatched', 'delivered'];
  const stepLabels = leads ? ['New', 'Contacted', 'In talks', 'Won'] : ['New', 'Confirmed', 'Out', 'Delivered'];
  const stepIdx    = steps.indexOf(o.status);

  const toolBtn = 'flex-1 flex flex-col items-center gap-1 py-2 rounded-xl border border-gray-200 text-[10px] font-bold hover:bg-gray-50 active:scale-95';
  const moreItem = 'w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50 border-t border-gray-100 first:border-t-0';

  return (
    <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
      {/* Header — status accent · who + meta · amount + paid */}
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className="w-1 self-stretch rounded-full flex-shrink-0" style={{ backgroundColor: accent }} />
        <div className="flex-1 min-w-0">
          <p className="font-extrabold text-gray-900 leading-tight truncate">{o.customer_name || 'Customer'}</p>
          <div className="flex items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-gray-400 flex-wrap">
            <span className="inline-flex items-center gap-1"><Clock size={10} /> {timeAgo(o.created_at)}</span>
            {o.destination && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" /><span className="inline-flex items-center gap-0.5 min-w-0"><MapPin size={10} /><span className="truncate max-w-[8.5rem]">{o.destination}</span></span></>)}
            {phone && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" /><span className="tabular-nums">+91 {phone}</span></>)}
            {o.payment_method && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" /><span className="uppercase font-semibold text-gray-400">{o.payment_method}</span></>)}
            {/* Buyer confirmation — the RTO / fake-order signal. We show ONLY the
                confirmed state: until the WhatsApp confirm button is live for every
                new order, an "awaiting" chip would light up every historical order
                for no reason. */}
            {!leads && o.customer_confirmed_at && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" />
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700"
                    title={`Buyer confirmed this order on ${new Date(o.customer_confirmed_at).toLocaleString('en-IN')}`}>
                <Check size={9} strokeWidth={3} /> Buyer confirmed
              </span></>)}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          {!leads ? (
            <>
              <p className="text-xl font-extrabold text-gray-900 tabular-nums leading-none">{formatINR(o.total || 0)}</p>
              <button type="button" onClick={() => onPaid(o.id, !o.paid)} disabled={busy}
                className={[
                  'mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full active:scale-95 disabled:opacity-50 transition',
                  o.paid ? 'bg-emerald-100 text-emerald-700'
                    : payIncomplete ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200',
                ].join(' ')}
                title={o.paid ? 'Paid — tap to mark unpaid'
                  : payIncomplete ? 'The customer left the online payment without paying. Tap if you were paid another way.'
                  : 'Tap once you’ve received payment'}>
                {o.paid ? <><Check size={10} strokeWidth={3} /> Paid</> : codReturned ? '↩ Returned' : payIncomplete ? '● Payment not completed' : payUnconfirmed ? '● Payment not confirmed' : '● Unpaid'}
              </button>
            </>
          ) : (
            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${st.cls}`}>{st.emoji} {st.label}</span>
          )}
        </div>
      </div>

      {/* Status progress strip */}
      {o.status === 'cancelled' ? (
        <div className="px-4 pt-2.5"><span className="text-[11px] font-bold text-gray-400">🚫 {leads ? 'Marked lost' : 'Cancelled'}</span></div>
      ) : (
        <div className="px-4 pt-3">
          <div className="flex items-center gap-1.5">
            {steps.map((s, i) => (
              <span key={s} className="flex-1 h-1 rounded-full" style={{ backgroundColor: i <= stepIdx ? accent : '#e5e7eb' }} />
            ))}
          </div>
          <div className="flex justify-between mt-1">
            {stepLabels.map((lbl, i) => (
              <span key={lbl} className="text-[8.5px] font-bold uppercase tracking-wide"
                    style={{ color: i === stepIdx ? accent : '#cbd5d0' }}>{lbl}</span>
            ))}
          </div>
        </div>
      )}

      {/* Items in full — every line stays on the card (no collapse) */}
      <div className="px-4 pt-3">
        {oItems.map((it, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-xs py-0.5">
            <span className="truncate text-gray-600">
              {leads ? '💼 ' : ''}{it.name}{it.variant ? ` (${it.variant})` : it.size ? ` (${it.size})` : ''}{leads ? '' : ` × ${it.qty}`}
              {it.free && <b className="ml-1 text-orange-700">{it.gift ? '· free gift' : '· free'}</b>}
            </span>
            {!leads && <span className="tabular-nums flex-shrink-0 font-semibold text-gray-700">{it.free ? <b className="text-orange-700">FREE</b> : formatINR((it.price || 0) * (it.qty || 0))}</span>}
          </div>
        ))}
        {leads && <p className="text-[11px] text-gray-400 mt-1">{o.item_count} service{o.item_count === 1 ? '' : 's'} requested</p>}
      </div>

      {/* Per-order profit — the real earning on this order, delivery included */}
      {showProfit && (
        <div className="px-4 pt-2.5">
          <div className="rounded-xl bg-emerald-50/70 border border-emerald-100 px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 inline-flex items-center gap-1">💰 Your profit</span>
              <span className="text-sm font-extrabold tabular-nums" style={{ color: pProfit >= 0 ? '#15803d' : '#dc2626' }}>
                {formatINR(Math.round(pProfit))}
              </span>
            </div>
            <p className="text-[10px] text-emerald-700/80 mt-0.5 tabular-nums leading-snug">
              {formatINR(Math.round(pCollected))} collected − {formatINR(Math.round(pCogs))} cost
              {pDelivery > 0 ? ` − ${formatINR(Math.round(pDelivery))} delivery` : ''}
              {pPacking > 0 ? ` − ${formatINR(Math.round(pPacking))} packing` : ''}
            </p>
          </div>
        </div>
      )}

      {o.notes && (
        <p className="px-4 pt-2 text-xs text-gray-500"><span className="font-semibold text-gray-600">Note:</span> {o.notes}</p>
      )}

      {/* Primary next step (pure status change) + optional customer update + courier */}
      <div className="px-4 pt-3 space-y-2">
        {leads ? (
          <>
            {o.status === 'new' && (<Advance to="confirmed" label="Mark contacted" full style={{ backgroundColor: themeColor }} />)}
            {(o.status === 'confirmed' || o.status === 'dispatched') && (<Advance to="delivered" label="Mark won 🎉" full className="bg-blue-600 hover:bg-blue-700" />)}
          </>
        ) : (
          <>
            {o.status === 'new' && !payIncomplete && (<Advance to="confirmed" label="✅ Accept order" full style={{ backgroundColor: themeColor }} />)}
            {o.status === 'new' && payIncomplete && (
              <p className="text-xs text-rose-800 bg-rose-50 border border-rose-100 rounded-xl px-3 py-2.5 leading-relaxed">
                The customer chose <b>Pay Online</b> but didn’t finish paying, so this isn’t a sale yet. Chat with them to help them pay, or cancel it from More.
              </p>
            )}
            {o.status === 'confirmed' && (<Advance to="dispatched" label="🛵 Out for delivery" full className="bg-indigo-600 hover:bg-indigo-700" />)}
            {o.status === 'dispatched' && (<Advance to="delivered" label="📦 Mark delivered" full className="bg-blue-600 hover:bg-blue-700" />)}
          </>
        )}

        {phone && sendUpdateLabel(o.status) && (
          <a href={waUpdate(o.status)} target="_blank" rel="noopener noreferrer"
             className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700 border border-emerald-200 bg-emerald-50 py-2 rounded-xl hover:bg-emerald-100 active:scale-95"
             title="Opens WhatsApp with a ready-made message — nothing sends until you press send">
            <MessageCircle size={13} /> {sendUpdateLabel(o.status)}
          </a>
        )}

        {!leads && o.status === 'delivered' && phone && Number(o.total) > 0 && (
          <AskReviewButton o={o} slug={slug} pin={pin} storeName={storeName} phone={phone} />
        )}

        {!leads && (store.shipping?.delhivery || store.shipping?.shadowfax) && o.destination && !/pickup/i.test(o.destination) && o.status !== 'cancelled' && (
          <ShipBlock o={o} slug={slug} pin={pin} themeColor={themeColor} courier={o.courier || store.shipping?.courier}
            couriers={connectedCouriers(store)} riders={dispatchRiders} riderHref={riderWa}
            products={store.products} boxG={store.boxWeightG}
            onRider={() => onStatus(o.id, 'dispatched')} />
        )}
      </div>

      {(linkBusy || linkMsg) && (
        <p className="px-4 pt-2 text-[11px] font-semibold text-gray-600" role="status">{linkBusy ? 'Creating payment link…' : linkMsg}</p>
      )}

      {/* Tool row — Chat · Call · Slip · More (secondary tools live under More) */}
      <div className="px-4 py-3 mt-2.5 border-t border-gray-100">
        <div className="flex items-stretch gap-2">
          {phone && (
            <a href={`https://wa.me/91${phone}?text=${waMsg}`} target="_blank" rel="noopener noreferrer"
               className={`${toolBtn} text-emerald-600`} title="Chat with the customer on WhatsApp">
              <MessageCircle size={16} /> Chat
            </a>
          )}
          {phone && (
            <a href={`tel:+91${phone}`} className={`${toolBtn} text-gray-600`}>
              <Phone size={15} /> Call
            </a>
          )}
          {!leads && (
            <button type="button" onClick={() => openDeliverySlip(o, store)}
              className={`${toolBtn} text-gray-600`} title="Print a delivery / packing slip">
              <Printer size={15} /> Slip
            </button>
          )}
          {hasMore && (
            <div className="flex-1 relative">
              <button type="button" onClick={() => setMoreOpen((v) => !v)}
                className={`${toolBtn} text-gray-600 w-full`} aria-haspopup="menu" aria-expanded={moreOpen}>
                <MoreHorizontal size={16} /> More
              </button>
              {moreOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                  <div className="absolute right-0 bottom-full mb-2 w-56 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden z-20" role="menu">
                    {canRequestPay && (
                      <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(payMsg)}`} target="_blank" rel="noopener noreferrer"
                         onClick={() => setMoreOpen(false)} className={`${moreItem} text-gray-700`}
                         title="Opens WhatsApp with your payment details + amount prefilled">
                        <span className="text-sm">💰</span> Request payment · {totalStr}
                      </a>
                    )}
                    {canPayLink && (
                      <button type="button" disabled={linkBusy} onClick={sendPayLink}
                        className={`${moreItem} text-gray-700 disabled:opacity-50`}
                        title="Sends a Razorpay link for this order's exact amount. The order turns Paid when Razorpay confirms it.">
                        <span className="text-sm">💳</span> {o.payment_link_url ? 'Resend payment link' : 'Send payment link'}
                      </button>
                    )}
                    {canDispatch && (dispatchRiders.length > 1
                      ? dispatchRiders.map((r) => (
                          <a key={r.phone} href={riderWa(r.phone)} target="_blank" rel="noopener noreferrer"
                             onClick={() => setMoreOpen(false)} className={`${moreItem} text-gray-700`}>
                            <span className="text-sm">🛵</span> Send to {r.name?.trim() || `…${r.phone.slice(-4)}`}
                          </a>
                        ))
                      : (
                        <a href={riderWa(dispatchRiders[0]?.phone)} target="_blank" rel="noopener noreferrer"
                           onClick={() => setMoreOpen(false)} className={`${moreItem} text-gray-700`}
                           title={dispatchRiders.length ? 'Opens WhatsApp to your delivery boy, address prefilled' : 'Opens WhatsApp — pick your delivery boy (save his number in Delivery for one tap)'}>
                          <span className="text-sm">🛵</span> Send to delivery boy
                        </a>
                      ))}
                    {canCancel && (
                      <button type="button" disabled={busy} onClick={() => { setMoreOpen(false); onStatus(o.id, 'cancelled'); }}
                        className={`${moreItem} text-red-500 disabled:opacity-50`}
                        title={leads ? 'Mark this lead as lost' : 'Cancel — removes it from Sales & Profit. The customer is NOT messaged. Restore anytime.'}>
                        <span className="text-sm">🚫</span> {leads ? 'Mark lost' : 'Cancel order'}
                      </button>
                    )}
                    {o.status === 'cancelled' && (
                      <button type="button" disabled={busy} onClick={() => { setMoreOpen(false); onStatus(o.id, 'new'); }}
                        className={`${moreItem} text-gray-700 disabled:opacity-50`}
                        title={leads ? 'Reopen this lead' : 'Restore — counts in Sales & Profit again.'}>
                        <span className="text-sm">↩️</span> {leads ? 'Reopen lead' : 'Restore order'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

// Courier booking state for one order: Book → AWB, then Label / Track / Cancel.
// What this card did itself (a booking, a cancel, a tracking refresh) overrides
// the loaded row until the list catches up; otherwise the row is the truth, so a
// status the courier pushed in the background shows on the next refresh.
function useShipment(o, slug, pin, courier) {
  const [bookedWith, setBookedWith] = useState(null);   // the courier picked in Book courier
  const isSfx = String(bookedWith || courier || '').toLowerCase() === 'shadowfax';
  const isIp = String(bookedWith || courier || '').toLowerCase() === 'indiapost';
  const cName = isSfx ? 'Shadowfax' : isIp ? 'India Post' : 'Delhivery';
  const [over, setOver]     = useState(null);    // { awb, status } set by this card
  const [busy, setBusy]     = useState('');
  const [err, setErr]       = useState('');
  const [modal, setModal]   = useState(false);   // 2-step book modal
  const [pickup, setPickup] = useState(null);    // pickup result from booking
  const awb    = over ? over.awb : (o.awb || null);
  const status = over?.status ?? o.shipment_status ?? '';

  async function run(kind, fn) {
    setErr(''); setBusy(kind);
    try { return await fn(); }
    catch (e) { setErr(e.message || 'Something went wrong.'); }
    finally { setBusy(''); }
  }
  // The tab opens AT THE TAP (a tab opened seconds later is blocked, and the
  // PDF downloaded instead). A PDF sent back (Shadowfax) fills it in the
  // browser's viewer to print; else the courier's link (Delhivery) does.
  const label  = () => {
    const tab = openPendingTab();
    return run('label', async () => {
      try {
        const r = await shipmentOp(slug, pin, o.id, 'label');
        if (r.labelPdf) showPdfIn(tab, r.labelPdf, `label-${awb || o.id}.pdf`);
        else if (r.labelUrl) showLinkIn(tab, r.labelUrl);
        else closeTab(tab);
      } catch (e) {
        closeTab(tab);
        throw e;
      }
    });
  };
  const track  = () => run('track', async () => { const r = await shipmentOp(slug, pin, o.id, 'track'); setOver({ awb, status: r.status || status }); });
  const cancel = () => { if (!window.confirm(`Cancel this ${cName} shipment?`)) return; run('cancel', async () => { const r = await shipmentOp(slug, pin, o.id, 'cancel'); if (r.cancelled) setOver({ awb: null, status: 'Cancelled' }); else setErr(`${cName} could not cancel it.`); }); };
  const booked = (r) => { setBookedWith(r.courier || null); setOver({ awb: r.awb, status: r.status || 'Manifested' }); setPickup(r.pickup || null); setModal(false); };
  return { isSfx, cName, bookedWith, awb, status, busy, err, modal, setModal, pickup, label, track, cancel, booked };
}

const STAGE_PILL = {
  to_ship:    { label: 'To ship',           cls: 'bg-amber-50 text-amber-800' },
  not_paid:   { label: 'Not a sale yet',    cls: 'bg-rose-50 text-rose-700' },
  with_rider: { label: 'With delivery boy', cls: 'bg-blue-50 text-blue-700' },
  delivered:  { label: 'Delivered',         cls: 'bg-emerald-50 text-emerald-700' },
  returned:   { label: 'Returned',          cls: 'bg-gray-100 text-gray-600' },
  cancelled:  { label: 'Cancelled',         cls: 'bg-gray-100 text-gray-600' },
};
const PAY_CHIP = {
  paid:  'bg-emerald-100 text-emerald-700',
  bad:   'bg-rose-50 text-rose-700 border border-rose-200',
  muted: 'bg-gray-100 text-gray-600',
  due:   'bg-amber-50 text-amber-700 border border-amber-200',
};
const NEXT_HINT = {
  book: 'Next: ship it', rider: 'Next: hand it over', picked_up: 'Next: when they collect it',
  pay_link: 'Next: get paid', request_pay: 'Next: get paid', delivered: 'Next: when it reaches them',
  received: 'Next: when the money arrives', review: 'Next: win the next order',
};

// The order card: one next step (founder-approved mockup, 2026-10-05). Where the
// order stands is read from what happened (src/utils/orderCard.js); the shop is
// shown a button only when there is something for it to do.
const OrderCard = memo(function OrderCard({ o, busy, themeColor, slug, pin, storeName, onStatus, onPaid, riders = [], payInfo = {}, store = {}, now, risk, rto = RTO_DEFAULTS, onChanged, food = false }) {
  const phone = (o.customer_phone || '').replace(/\D/g, '');
  const firstName = String(o.customer_name || '').trim().split(/\s+/)[0] || 'the customer';
  const [moreOpen, setMoreOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkMsg, setLinkMsg]   = useState('');
  const [advBusy, setAdvBusy]   = useState(false);
  const [askOpen, setAskOpen]   = useState(false);

  const [ownOpen, setOwnOpen] = useState(false);   // "Deliver it yourself": delivered + delivery cost
  const ship = useShipment(o, slug, pin, o.courier || store.shipping?.courier);
  const live = { ...o, awb: ship.awb, shipment_status: ship.status, courier: ship.bookedWith || o.courier };
  const stage = orderStage(live);
  // A restaurant's "🥡 Takeaway" is a pickup too: the counter hands it over.
  const pickupOrder = isPickup(o);
  const courierConnected = Boolean(store.shipping?.delhivery || store.shipping?.shadowfax) && Boolean(o.destination) && !pickupOrder && !(food && isTableBill(o));
  const isCod = String(o.payment_method || '').toLowerCase() === 'cod';
  const orderIs = food ? orderKind(o) : null;   // a restaurant's table, takeaway or delivery
  const totalStr = `₹${Number(o.total).toLocaleString('en-IN')}`;
  // Advance payment: what is left to collect is the total less an advance paid.
  const adv = advanceState(o);
  const advS = advanceSettings(store);
  const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
  const collectStr = inr(balanceDue(o));
  const payMsg = paymentRequestMessage(o, storeName, payInfo);
  const dispatchRiders = riders.filter((r) => r?.phone);
  const riderWa = (p) => riderLink(o, storeName, phone, p);
  const canRequestPay = Boolean(payMsg) && Boolean(phone) && stage !== 'cancelled';
  const canPayLink = !o.paid && Boolean(store.payments?.razorpay) && Boolean(phone)
                     && !ship.awb && Number(o.total) > 0 && stage !== 'cancelled';
  const step = nextStep(live, {
    courier: courierConnected ? ship.cName : null, pickup: pickupOrder, canPayLink, canRequestPay, now,
  });
  const callFirst = needsCallFirst(live, now);
  const prog = stage === 'courier' ? courierProgress(live) : null;
  const pill = stage === 'courier'
    ? { label: BUCKET_META[prog.bucket]?.label || 'On the way', cls: BUCKET_META[prog.bucket]?.chip || 'bg-blue-50 text-blue-700' }
    : stage === 'not_paid' && adv === 'waiting' ? { label: 'Waiting for advance', cls: 'bg-amber-50 text-amber-800' }
    : STAGE_PILL[stage];
  const kitchenPill = food ? foodPill(live) : null;
  const pay = paymentChip(live);
  const steps = (food ? foodSteps : orderSteps)(live, (iso) => (iso ? timeAgo(iso) : ''));
  const nowColor = stage === 'not_paid' ? '#be123c' : callFirst || (stage === 'to_ship' && steps[1].state === 'now') ? '#d97706' : themeColor;
  const pnl = orderProfit(o, store);   // this one order only
  const facts = [
    o.customer_confirmed_at && 'Buyer confirmed on WhatsApp',
    o.paid && (o.paid_via === 'razorpay' || o.paid_via === 'payment_link') && 'Paid online',
    o.paid && o.paid_via === 'cod_delivery' && ship.awb && `Cash collected by ${courierInfo(o.courier).name}`,
    risk?.level === 'low' && stage === 'to_ship' && `Known customer · ${risk.earlier} earlier order${risk.earlier === 1 ? '' : 's'}`,
  ].filter(Boolean);

  async function sendPayLink() {
    setMoreOpen(false); setLinkMsg(''); setLinkBusy(true);
    // Open the tab inside the tap: browsers block window.open after an await.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const r = await createPaymentLink(slug, pin, o.id);
      if (r.paid) { if (win) win.close(); setLinkMsg('This order is already paid — tap Refresh.'); return; }
      const text = paymentLinkMessage({ customerName: o.customer_name, storeName, total: o.total, url: r.url });
      const wa = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = wa; else window.location.href = wa;
    } catch (e) {
      if (win) win.close();
      setLinkMsg(e.message || 'Could not create the payment link.');
    } finally {
      setLinkBusy(false);
    }
  }

  // RTO protection: a risky cash-on-delivery order, before it ships.
  const highRisk = risk?.level === 'high' && stage === 'to_ship';
  const discount = Math.round(Number(rto.discount) || 0);
  const canOfferPrepay = highRisk && canPayLink && discount > 0 && !o.prepay_discount && Number(o.total) - discount >= 1;
  async function offerPrepay() {
    const newTotal = Number(o.total) - discount;
    if (!window.confirm(`Take ₹${discount} off and send ${firstName} a payment link for ₹${newTotal.toLocaleString('en-IN')}?\n\nThe ₹${discount} stays off even if they still pay cash.`)) return;
    setLinkMsg(''); setLinkBusy(true);
    // Open the tab inside the tap: browsers block window.open after an await.
    const win = window.open('', '_blank');
    if (win) win.opener = null;
    try {
      const d = await prepayDiscount(slug, pin, o.id, discount);
      if (!d?.ok) throw new Error(d?.reason === 'not_allowed' ? 'Only an unpaid cash-on-delivery order that is not shipped can get this offer.' : 'Could not apply the discount.');
      const r = await createPaymentLink(slug, pin, o.id);
      if (r.paid) { if (win) win.close(); setLinkMsg('This order is already paid — tap Refresh.'); return; }
      const text = `₹${discount} off if you pay online now! 🎁\n\n${paymentLinkMessage({ customerName: o.customer_name, storeName, total: d.total, url: r.url })}`;
      const wa = `https://wa.me/91${phone}?text=${encodeURIComponent(text)}`;
      if (win) win.location.href = wa; else window.location.href = wa;
      onChanged?.();
    } catch (e) {
      if (win) win.close();
      setLinkMsg(e.message || 'Could not create the payment link.');
    } finally {
      setLinkBusy(false);
    }
  }
  // Advance payment, part 2: ask one on an unpaid COD order before it ships
  // (live Razorpay only), remind from the owner's own WhatsApp, refund it.
  const canAskAdv = canAskAdvance(store.payments) && isCod && !o.paid && !ship.awb && adv === 'none'
                    && Boolean(phone) && Boolean(o.confirm_token) && ['new', 'confirmed'].includes(o.status) && stage === 'to_ship';
  const advLink = o.confirm_token ? `${typeof window !== 'undefined' ? window.location.origin : 'https://www.pocketlink.store'}/order/${o.confirm_token}` : '';
  const remindHref = adv === 'waiting' && phone && advLink
    ? `https://wa.me/91${phone}?text=${encodeURIComponent(advanceAskMessage({ name: o.customer_name, store: storeName, due: o.advance_due, balance: Number(o.total) - Number(o.advance_due), link: advLink }))}`
    : null;
  const refundable = o.status === 'cancelled' && Number(o.advance_paid) > 0 && !o.advance_refund_ref;
  async function doRefund(amount) {
    if (!window.confirm(`Refund ${inr(amount)} to ${firstName} through your Razorpay? It reaches them in 5–7 working days.`)) return;
    setLinkMsg(''); setAdvBusy(true);
    try { await refundAdvance(slug, pin, o.id, amount); onChanged?.(); }
    catch (e) { setLinkMsg(e.message || 'Could not refund it.'); }
    finally { setAdvBusy(false); }
  }
  // Waiting for an advance: the shop may let it go ahead as plain COD.
  async function acceptCod() {
    if (!window.confirm(`Let this order go ahead as cash on delivery, without the ${inr(o.advance_due)} advance?`)) return;
    setLinkMsg(''); setAdvBusy(true);
    const changed = await waiveAdvance(slug, pin, o.id);
    setAdvBusy(false);
    if (changed) onChanged?.(); else setLinkMsg('Could not change it. Tap Refresh and try again.');
  }
  const holdBooking = highRisk && rto.hold && !o.customer_confirmed_at;
  // The automatic WhatsApp confirmation did not go out (no Coins left, or the
  // send failed): the shop can send the same confirm link from its own number.
  const confirmMissed = stage === 'to_ship' && !o.customer_confirmed_at && (o.confirm_msg === 'skipped' || o.confirm_msg === 'failed');
  const confirmSelfHref = confirmMissed && phone && o.confirm_token
    ? `https://wa.me/91${phone}?text=${encodeURIComponent(`Hi ${firstName}, thank you for your order from ${storeName || 'our shop'} (${totalStr}). Please tap to confirm it: ${typeof window !== 'undefined' ? window.location.origin : 'https://www.pocketlink.store'}/confirm/${o.confirm_token}`)}`
    : null;
  const openBook = () => {
    if (holdBooking && !window.confirm(`This cash-on-delivery order is high risk and ${firstName} has not confirmed it yet. Book it anyway?`)) return;
    ship.setModal(true);
  };

  const primaryCls = 'w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl text-[15px] font-bold text-white active:scale-[0.98] disabled:opacity-50';
  const altCls = 'w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-[13.5px] font-semibold text-gray-700 hover:bg-gray-50 active:scale-[0.98] disabled:opacity-50';
  // One action button. `main` = the card's single filled button.
  function action(kind, main) {
    const cls = main ? primaryCls : altCls;
    const style = main ? { backgroundColor: themeColor } : undefined;
    const icon = main ? 17 : 15;
    switch (kind) {
      case 'book':
        return <button type="button" onClick={openBook} className={cls} style={style}><Truck size={icon} /> Book courier</button>;
      case 'rider':
        if (ownOpen) return null;
        return (
          <button type="button" onClick={() => setOwnOpen(true)} className={cls} style={style}
             title="Mark it delivered and note what the delivery cost">
            <Bike size={icon} /> Deliver it yourself
          </button>
        );
      case 'picked_up':
        return <button type="button" disabled={busy} onClick={() => onStatus(o.id, 'delivered')} className={cls} style={style}><Check size={icon} /> {isCod && !o.paid ? `Picked up · ${collectStr} paid` : 'Mark picked up'}</button>;
      case 'pay_link':
        return <button type="button" disabled={linkBusy} onClick={sendPayLink} className={cls} style={style}><Link2 size={icon} /> {linkBusy ? 'Creating link…' : o.payment_link_url ? 'Resend payment link' : 'Send payment link'}</button>;
      case 'request_pay':
        return <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(payMsg)}`} target="_blank" rel="noopener noreferrer" className={cls} style={style}><MessageCircle size={icon} /> Request payment · {totalStr}</a>;
      case 'delivered':
        if (ownOpen) return null;
        return (
          <button type="button" disabled={busy} onClick={() => setOwnOpen(true)} className={cls} style={style}
            title={isCod && !o.paid ? 'Marks it delivered — the cash your delivery boy collected is marked received too' : undefined}>
            <Check size={icon} /> {isCod && !o.paid ? `Delivered · ${collectStr} collected` : 'Mark delivered'}
          </button>
        );
      case 'received':
        return <button type="button" disabled={busy} onClick={() => onPaid(o.id, true)} className={cls} style={style}><Check size={icon} /> Mark {adv === 'paid' ? collectStr : totalStr} received</button>;
      case 'accept_cod':
        return <button type="button" disabled={busy || advBusy} onClick={acceptCod} className={cls} style={style}><Check size={icon} /> {advBusy ? 'Saving…' : 'Accept as cash on delivery'}</button>;
      case 'review':
        return phone && Number(o.total) > 0
          ? <AskReviewButton o={o} slug={slug} pin={pin} storeName={storeName} phone={phone} primary={main} themeColor={themeColor} />
          : null;
      case 'call':
        return phone ? <a href={`tel:+91${phone}`} className={cls} style={style}><Phone size={icon} /> {stage === 'to_ship' ? `Call ${firstName} first` : `Call ${firstName}`}</a> : null;
      case 'restore':
        return <button type="button" disabled={busy} onClick={() => onStatus(o.id, 'new')} className={cls} style={style}><RotateCcw size={icon} /> Restore order</button>;
      default:
        return null;
    }
  }

  // "More": every other tool, minus whatever is already the card's button.
  const shown = new Set([step.primary, step.alt]);
  const moreRiders = !pickupOrder && (stage === 'to_ship' || stage === 'with_rider') && !(dispatchRiders.length <= 1 && shown.has('rider'));
  const canCancel = o.status !== 'cancelled' && stage !== 'delivered' && stage !== 'returned';
  const toolBtn = 'flex-1 flex flex-col items-center justify-center gap-1 h-[52px] rounded-xl border border-gray-200 text-[10.5px] font-bold hover:bg-gray-50 active:scale-95';
  const moreItem = 'w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold hover:bg-gray-50 border-t border-gray-100 first:border-t-0';
  const calm = (tone, text) => (
    <p className={`mx-4 mt-3 flex gap-2 items-start rounded-xl px-3 py-2.5 text-[12.5px] leading-snug ${tone === 'gray' ? 'bg-gray-50 text-gray-600' : 'bg-emerald-50 text-emerald-800'}`}>
      <CheckCircle2 size={15} className="flex-shrink-0 mt-px" /> <span>{text}</span>
    </p>
  );
  const alert = (tone, text) => (
    <p className={`mx-4 mt-3 flex gap-2 items-start rounded-xl border px-3 py-2.5 text-[12.5px] leading-snug ${
      tone === 'red' ? 'bg-rose-50 border-rose-200 text-rose-800' : tone === 'gray' ? 'bg-gray-50 border-gray-200 text-gray-700' : 'bg-amber-50 border-amber-200 text-amber-900'}`}
      role="note">
      <AlertTriangle size={15} className="flex-shrink-0 mt-px" /> <span>{text}</span>
    </p>
  );

  return (
    <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
      {askOpen && (
        <AskAdvanceSheet o={o} slug={slug} pin={pin} store={store} storeName={storeName} themeColor={themeColor}
          onClose={() => setAskOpen(false)} onDone={() => { setAskOpen(false); onChanged?.(); }} />
      )}
      {ship.modal && (
        <ShipBookModal o={o} slug={slug} pin={pin} themeColor={themeColor} courier={o.courier || store.shipping?.courier}
          couriers={connectedCouriers(store)} riders={dispatchRiders} riderHref={riderWa}
          products={store.products} boxG={store.boxWeightG}
          onRider={() => { ship.setModal(false); onStatus(o.id, 'dispatched'); }}
          onSelfDelivered={async (cost) => { await markSelfDelivered(slug, pin, o.id, cost); ship.setModal(false); onChanged?.(); }}
          onClose={() => ship.setModal(false)} onBooked={ship.booked} />
      )}

      {/* Who · when · where — and the money */}
      <div className="flex items-start gap-3 px-4 pt-4">
        <div className="flex-1 min-w-0">
          <p className="font-extrabold text-gray-900 leading-tight truncate">{o.customer_name || 'Customer'}</p>
          <div className="flex items-center gap-x-2 gap-y-0.5 mt-1 text-[11px] text-gray-500 flex-wrap">
            <span className="inline-flex items-center gap-1"><Clock size={10} /> {timeAgo(o.created_at)}</span>
            {o.destination && (!orderIs || orderIs.key === 'delivery') && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" /><span className="inline-flex items-center gap-0.5 min-w-0"><MapPin size={10} /><span className="truncate max-w-[9.5rem]">{o.destination}</span></span></>)}
            {phone && (<><span className="w-0.5 h-0.5 rounded-full bg-gray-300" /><span className="tabular-nums">+91 {phone}</span></>)}
          </div>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-xl font-extrabold text-gray-900 tabular-nums leading-none">{formatINR(o.total || 0)}</p>
          <button type="button" onClick={() => onPaid(o.id, !o.paid)} disabled={busy}
            className={`mt-1.5 inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-full active:scale-95 disabled:opacity-50 transition ${PAY_CHIP[pay.tone]}`}
            title={o.paid ? 'Paid — tap to mark unpaid' : 'Tap once you’ve received payment'}>
            {pay.tone === 'paid' && <Check size={10} strokeWidth={3} />} {pay.text}
          </button>
        </div>
      </div>

      {/* Where it stands, and what is already known */}
      <div className="flex flex-wrap gap-1.5 px-4 pt-2.5">
        {orderIs && <OrderKindTag kind={orderIs} big />}
        <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${kitchenPill ? FOOD_LOOK[kitchenPill.key].cls : pill.cls}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current" /> {kitchenPill ? kitchenPill.label : pill.label}
        </span>
        {facts.map((f) => (
          <span key={f} className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-full bg-emerald-50 text-emerald-700">
            <Check size={11} strokeWidth={3} /> {f}
          </span>
        ))}
      </div>

      {/* Progress: filled in by what happened, never by a button */}
      {stage !== 'cancelled' && (
        <ol className={`grid ${steps.length === 3 ? 'grid-cols-3' : 'grid-cols-4'} px-4 pt-3.5`} aria-label="Order progress">
          {steps.map((s, i) => {
            const nxt = steps[i + 1];
            const ring = s.state === 'done' ? themeColor : s.state === 'now' ? nowColor : s.state === 'stop' ? '#9ca3af' : '#d1d5db';
            return (
              <li key={s.key} className="min-w-0 flex flex-col gap-0.5">
                <div className="flex items-center">
                  <span className="w-[18px] h-[18px] rounded-full border-2 grid place-items-center flex-shrink-0"
                        style={{ borderColor: ring, backgroundColor: s.state === 'done' ? themeColor : '#fff' }}>
                    {s.state === 'done' && <Check size={10} strokeWidth={4} className="text-white" />}
                  </span>
                  {nxt && <span className="flex-1 h-0.5 mx-1 rounded" style={{ backgroundColor: s.state === 'done' && nxt.state === 'done' ? themeColor : '#e5e7eb' }} />}
                </div>
                <span className={`text-[11px] font-bold ${s.state === 'pending' || s.state === 'stop' ? 'text-gray-400' : 'text-gray-900'}`}>{s.label}</span>
                <span className="text-[10.5px] text-gray-500 leading-tight pr-1 truncate">{s.sub || ' '}</span>
              </li>
            );
          })}
        </ol>
      )}

      {/* Items, profit, note */}
      <div className="px-4 pt-3">
        {(Array.isArray(o.items) ? o.items : []).map((it, i) => (
          <div key={i} className="flex items-center justify-between gap-3 text-[13px] py-0.5">
            <span className="truncate text-gray-700">
              {it.name}{it.variant ? ` (${it.variant})` : it.size ? ` (${it.size})` : ''} <span className="text-gray-500">× {it.qty}</span>
              {it.free && <b className="ml-1 text-orange-700">{it.gift ? '· free gift' : '· free'}</b>}
            </span>
            <span className="tabular-nums flex-shrink-0 font-semibold text-gray-900">{it.free ? <b className="text-orange-700">FREE</b> : formatINR((it.price || 0) * (it.qty || 0))}</span>
          </div>
        ))}
        {pnl.known && (
          <p className="mt-1 text-xs font-bold tabular-nums" style={{ color: pnl.profit >= 0 ? '#047857' : '#dc2626' }}>
            Profit {formatINR(Math.round(pnl.profit))}
            <span className="font-medium text-gray-500">
              {' '}· {formatINR(Math.round(pnl.collected))} collected − {formatINR(Math.round(pnl.cogs))} cost
              {pnl.delivery > 0 ? ` − ${formatINR(Math.round(pnl.delivery))} delivery` : ''}
              {pnl.packing > 0 ? ` − ${formatINR(Math.round(pnl.packing))} packing` : ''}
            </span>
          </p>
        )}
        {o.notes && <p className="mt-1 text-xs text-gray-600"><span className="font-semibold text-gray-700">Note:</span> {o.notes}</p>}
      </div>

      {/* What is going on, when the shop needs to know */}
      {priceFlagged(o) && alert('amber', priceNote(o))}
      {highRisk ? (
        <div className="mx-4 mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1.5" role="note">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-rose-800"><ShieldAlert size={15} /> High return risk</p>
          {risk.reasons.map((r) => <p key={r} className="text-[12px] text-rose-800 leading-snug">• {r}</p>)}
          <p className="text-[12px] text-rose-800 leading-snug">
            • {o.customer_confirmed_at ? 'Confirmed on WhatsApp ✓' : 'Not confirmed on WhatsApp yet: call before you ship'}
          </p>
          {/* Calling is already the card's own button (Call first / Call). */}
          {canAskAdv && (
            <button type="button" onClick={() => setAskOpen(true)}
              className="w-full min-h-11 mt-1 px-2 rounded-lg border border-rose-300 bg-white text-[13px] font-bold text-rose-800">
              Ask an advance before you ship
            </button>
          )}
          {canOfferPrepay && !canAskAdv && (
            <button type="button" disabled={linkBusy} onClick={offerPrepay}
              className="w-full min-h-11 mt-1 px-2 rounded-lg border border-rose-300 bg-white text-[13px] font-bold text-rose-800 disabled:opacity-50">
              {linkBusy ? 'Creating link…' : `Offer ₹${discount} off to pay online`}
            </button>
          )}
          {o.prepay_discount > 0 && <p className="text-[11.5px] text-rose-700">₹{Number(o.prepay_discount).toLocaleString('en-IN')} off offered to pay online.</p>}
          {holdBooking && <p className="text-[11.5px] text-rose-700">Hold is on: Book courier asks before shipping it.</p>}
        </div>
      ) : callFirst && alert('amber', food
        ? 'Not confirmed on WhatsApp yet. Call before the food goes out.'
        : 'Not confirmed on WhatsApp yet. Unconfirmed cash-on-delivery orders are often refused at the door — call before you ship.')}
      {confirmSelfHref && (
        <div className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2" role="note">
          <p className="text-[12.5px] text-amber-900 leading-snug">
            {o.confirm_msg === 'skipped'
              ? 'No WhatsApp confirmation went out: this month’s free ones are used and your Coins ran out.'
              : 'The WhatsApp confirmation did not go through.'} Send it from your own WhatsApp:
          </p>
          <a href={confirmSelfHref} target="_blank" rel="noopener noreferrer"
             className="w-full h-11 rounded-lg bg-white border border-amber-300 text-[13px] font-bold text-amber-900 inline-flex items-center justify-center gap-1.5">
            <MessageCircle size={14} /> Send confirmation yourself
          </a>
        </div>
      )}

      {stage === 'not_paid' && adv === 'waiting' && (
        <div className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1" role="note">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-amber-900"><AlertTriangle size={15} /> Waiting for {inr(o.advance_due)} advance</p>
          {(Array.isArray(o.advance_reasons) ? o.advance_reasons : []).map((code) => advanceReasonText(code, advS)).filter(Boolean).map((t) => (
            <p key={t} className="text-[12px] text-amber-900 leading-snug">• {t}</p>
          ))}
          <p className="text-[12px] text-amber-900 leading-snug">
            {(o.advance_reasons || []).includes('owner')
              ? `You asked ${firstName === 'the customer' ? 'the customer' : firstName} for ${inr(o.advance_due)} now and ${inr(Number(o.total) - Number(o.advance_due))} on delivery. Not paid yet, so this is not a sale yet.`
              : `${firstName === 'the customer' ? 'The customer' : firstName} chose to pay ${inr(o.advance_due)} now and ${inr(Number(o.total) - Number(o.advance_due))} on delivery, but has not paid yet, so this is not a sale yet.`}
            {' '}{(o.advance_unpaid || advS.unpaid.after) === 'cod' ? `Unpaid after ${advS.unpaid.hours} hours, it becomes cash on delivery by itself.` : `Unpaid after ${advS.unpaid.hours} hours, it is cancelled by itself.`}
          </p>
          {o.advance_remind_status === 'sent' && <p className="text-[11.5px] text-amber-800">A WhatsApp reminder went to {firstName === 'the customer' ? 'them' : firstName}.</p>}
          {remindHref && (
            <a href={remindHref} target="_blank" rel="noopener noreferrer"
               className="mt-1 w-full min-h-11 rounded-lg border border-amber-300 bg-white text-[13px] font-bold text-amber-900 inline-flex items-center justify-center gap-1.5">
              <MessageCircle size={14} /> Send reminder now
            </a>
          )}
        </div>
      )}
      {stockWentBack(o, store.products) && (
        <p className="mx-4 mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-[12.5px] text-gray-800" role="note">
          The items you count are back in stock. No need to add them by hand.
        </p>
      )}
      {(refundable || (o.status === 'cancelled' && Number(o.advance_paid) > 0)) && (
        <div className="mx-4 mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-2" role="note">
          {o.advance_refund_ref && Number(o.advance_refunded) > 0
            ? <p className="text-[12.5px] font-semibold text-emerald-800">{inr(o.advance_refunded)} of the {inr(o.advance_paid)} advance refunded to {firstName === 'the customer' ? 'the customer' : firstName}.</p>
            : o.advance_refund_ref
            ? <p className="text-[12.5px] text-gray-700">The refund is on its way. Tap Refresh in a minute.</p>
            : (<>
                <p className="text-[12.5px] text-gray-800">{inr(o.advance_paid)} advance was paid on this cancelled order. Give it back?</p>
                <div className="flex flex-col gap-2">
                  {advanceRefundOptions(advS, o.advance_paid).map((opt) => (
                    <button key={opt.amount} type="button" disabled={advBusy} onClick={() => doRefund(opt.amount)}
                      className="w-full min-h-11 rounded-lg border border-gray-300 bg-white text-[13px] font-bold text-gray-800 disabled:opacity-50">
                      {advBusy ? 'Refunding…' : opt.label}
                    </button>
                  ))}
                </div>
              </>)}
        </div>
      )}
      {stage === 'not_paid' && adv !== 'waiting' && alert('red', `${firstName === 'the customer' ? 'The customer' : firstName} chose Pay Online but left before paying, so this is not a sale yet. Send a payment link — it turns Paid by itself when they pay.`)}

      {stage === 'courier' && String(o.courier).toLowerCase() === 'indiapost' && (
        <div className="mx-4 mt-3"><IndiaPostParcel o={o} slug={slug} pin={pin} themeColor={themeColor} /></div>
      )}
      {stage === 'courier' && String(o.courier).toLowerCase() !== 'indiapost' && (
        <div className="mx-4 mt-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-gray-900"><Truck size={15} style={{ color: themeColor }} /> {ship.cName}</span>
            <span className="text-[11px] font-mono text-gray-500">AWB {ship.awb}</span>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-gray-700">
            <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: BUCKET_META[prog.bucket]?.stripe || '#9ca3af' }} /> {prog.label}
          </p>
          {ship.pickup && (ship.pickup.scheduled
            ? <p className="text-[11px] text-green-700">🚚 {ship.pickup.covered ? (ship.isSfx ? 'Pickup requested' : 'Added to today’s pickup') : `Pickup scheduled${ship.pickup.date ? ` · ${ship.pickup.date}` : ''}`} — {ship.cName} will collect</p>
            : <p className="text-[11px] text-amber-700">⚠️ Auto-pickup didn’t schedule — raise a pickup in {ship.cName} for this parcel.</p>)}
          <div className="flex items-center gap-2 pt-0.5">
            {(!ship.isSfx || prog.bucket === 'pickup') && (
              <button type="button" disabled={!!ship.busy} onClick={ship.label}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1 text-[11.5px] font-semibold text-gray-700 border border-gray-200 bg-white rounded-lg disabled:opacity-50">
                <Printer size={12} /> {ship.busy === 'label' ? '…' : 'Label'}
              </button>
            )}
            <button type="button" disabled={!!ship.busy} onClick={ship.track}
              className="flex-1 h-9 text-[11.5px] font-semibold text-gray-700 border border-gray-200 bg-white rounded-lg disabled:opacity-50">
              {ship.busy === 'track' ? '…' : 'Track'}
            </button>
            <button type="button" disabled={!!ship.busy} onClick={ship.cancel}
              className="h-9 px-3 text-[11.5px] font-semibold text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50">
              {ship.busy === 'cancel' ? '…' : 'Cancel shipment'}
            </button>
          </div>
          {ship.isSfx && prog.bucket === 'pickup' && <span className="block text-[10.5px] text-gray-500 leading-tight">Print the label before pickup, or the rider brings one.</span>}
          {ship.err && <p className="text-[11px] text-red-600">{ship.err}</p>}
        </div>
      )}
      {stage === 'courier' && String(o.courier).toLowerCase() !== 'indiapost' && (prog.bucket === 'cancelled'
        ? alert('gray', `${ship.cName} cancelled this booking at their end. Contact support to ship it again.`)
        : prog.problem
          ? alert('amber', `Delivery problem: ${prog.label}. Call ${firstName} to sort it out, or ${ship.cName} may send it back.`)
          : calm('green', prog.bucket === 'pickup' ? `Nothing to do. Pack it — ${ship.cName} collects it.`
            : prog.bucket === 'ofd' ? `Nothing to do. ${ship.cName} is delivering it today.`
            : 'Nothing to do. It is on the way — tracking updates by itself.'))}

      {stage === 'with_rider' && (
        <div className="mx-4 mt-3 rounded-xl border border-gray-100 bg-gray-50/70 p-3">
          <p className="inline-flex items-center gap-1.5 text-[13px] font-bold text-gray-900"><Bike size={15} style={{ color: themeColor }} /> With your delivery boy</p>
          {isCod && !o.paid && <p className="text-xs text-gray-700 mt-1">Collect {totalStr} cash on delivery</p>}
        </div>
      )}
      {stage === 'returned' && calm('gray', 'It came back to you. No money is due on it.')}
      {stage === 'cancelled' && calm('gray', 'Not counted in your sales. The customer was not messaged.')}
      {stage === 'to_ship' && !ship.awb && ship.err && <p className="px-4 pt-2 text-[11px] text-red-600">{ship.err}</p>}

      {/* The one next step */}
      {step.primary && action(step.primary, true) && (
        <div className="px-4 pt-3.5">
          <p className="text-[10.5px] font-bold uppercase tracking-wider text-gray-500 mb-1.5">{NEXT_HINT[step.primary]}</p>
          {action(step.primary, true)}
        </div>
      )}
      {step.alt && action(step.alt, false) && <div className="px-4 pt-2">{action(step.alt, false)}</div>}
      {ownOpen && (
        <div className="px-4 pt-3">
          <OwnDeliveryPanel o={o} slug={slug} pin={pin} themeColor={themeColor} isCod={isCod} totalStr={collectStr}
            title={stage === 'with_rider' ? 'Delivered?' : 'Delivered it yourself?'}
            riderHref={stage === 'to_ship' ? riderWa(dispatchRiders.length === 1 ? dispatchRiders[0].phone : null) : null}
            onDispatched={() => { setOwnOpen(false); onStatus(o.id, 'dispatched'); }}
            onDone={() => { setOwnOpen(false); onChanged?.(); }} onClose={() => setOwnOpen(false)} />
        </div>
      )}

      {(linkBusy || linkMsg) && (
        <p className="px-4 pt-2 text-[11px] font-semibold text-gray-600" role="status">{linkBusy ? 'Creating payment link…' : linkMsg}</p>
      )}

      {/* Tool row — WhatsApp · Call · Slip · More */}
      <div className="px-4 py-3 mt-3.5 border-t border-gray-100">
        <div className="flex items-stretch gap-2">
          {phone && (
            <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(`Hi ${o.customer_name || 'there'}, thank you for your order${storeName ? ` at ${storeName}` : ''}! 🙏`)}`}
               target="_blank" rel="noopener noreferrer" className={`${toolBtn} text-emerald-700`} title="Chat with the customer on WhatsApp">
              <MessageCircle size={17} /> WhatsApp
            </a>
          )}
          {phone && (<a href={`tel:+91${phone}`} className={`${toolBtn} text-gray-600`}><Phone size={16} /> Call</a>)}
          <button type="button" onClick={() => openDeliverySlip(o, store)} className={`${toolBtn} text-gray-600`} title="Print a delivery / packing slip">
            <Printer size={16} /> Slip
          </button>
          <div className="flex-1 relative">
            <button type="button" onClick={() => setMoreOpen((v) => !v)}
              className={`${toolBtn} text-gray-600 w-full`} aria-haspopup="menu" aria-expanded={moreOpen}>
              <MoreHorizontal size={17} /> More
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMoreOpen(false)} aria-hidden="true" />
                <div className="absolute right-0 bottom-full mb-2 w-60 bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden z-20" role="menu">
                  {canRequestPay && !shown.has('request_pay') && (
                    <a href={`https://wa.me/91${phone}?text=${encodeURIComponent(payMsg)}`} target="_blank" rel="noopener noreferrer"
                       onClick={() => setMoreOpen(false)} className={`${moreItem} text-gray-700`}>
                      <span className="text-sm">💰</span> Request payment · {totalStr}
                    </a>
                  )}
                  {canAskAdv && !highRisk && (
                    <button type="button" onClick={() => { setMoreOpen(false); setAskOpen(true); }} className={`${moreItem} text-gray-700`}>
                      <span className="text-sm">🛡️</span> Ask an advance
                    </button>
                  )}
                  {canPayLink && !shown.has('pay_link') && (
                    <button type="button" disabled={linkBusy} onClick={sendPayLink} className={`${moreItem} text-gray-700 disabled:opacity-50`}>
                      <span className="text-sm">💳</span> {o.payment_link_url ? 'Resend payment link' : 'Send payment link'}
                    </button>
                  )}
                  {moreRiders && (dispatchRiders.length > 1
                    ? dispatchRiders.map((r) => (
                        <a key={r.phone} href={riderWa(r.phone)} target="_blank" rel="noopener noreferrer"
                           onClick={() => { setMoreOpen(false); if (stage === 'to_ship') onStatus(o.id, 'dispatched'); }} className={`${moreItem} text-gray-700`}>
                          <span className="text-sm">🛵</span> Send to {r.name?.trim() || `…${r.phone.slice(-4)}`}
                        </a>
                      ))
                    : (
                      <a href={riderWa(dispatchRiders[0]?.phone)} target="_blank" rel="noopener noreferrer"
                         onClick={() => { setMoreOpen(false); if (stage === 'to_ship') onStatus(o.id, 'dispatched'); }} className={`${moreItem} text-gray-700`}>
                        <span className="text-sm">🛵</span> Send to delivery boy
                      </a>
                    ))}
                  {stage === 'courier' && (
                    <button type="button" disabled={busy} onClick={() => { setMoreOpen(false); onStatus(o.id, 'delivered'); }}
                      className={`${moreItem} text-gray-700 disabled:opacity-50`}
                      title="Only if the courier's tracking is stuck: marks it delivered (cash on delivery counts as collected)">
                      <span className="text-sm">✅</span> Mark delivered
                    </button>
                  )}
                  {canCancel && (
                    <button type="button" disabled={busy} onClick={() => { setMoreOpen(false); onStatus(o.id, 'cancelled'); }}
                      className={`${moreItem} text-red-600 disabled:opacity-50`}
                      title="Cancel — removes it from Sales & Profit. The customer is NOT messaged. Restore anytime.">
                      <span className="text-sm">🚫</span> Cancel order
                    </button>
                  )}
                  {o.status === 'cancelled' && (
                    <button type="button" disabled={busy} onClick={() => { setMoreOpen(false); onStatus(o.id, 'new'); }}
                      className={`${moreItem} text-gray-700 disabled:opacity-50`}>
                      <span className="text-sm">↩️</span> Restore order
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});

// Courier shipping controls for one order (the lead card's old layout).
function ShipBlock({ o, slug, pin, themeColor, courier, couriers, riders, riderHref, onRider, products, boxG }) {
  const { isSfx, cName, awb, status, busy, err, modal, setModal, pickup, label, track, cancel, booked } = useShipment(o, slug, pin, courier);

  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50/70 p-2.5">
      {modal && (
        <ShipBookModal o={o} slug={slug} pin={pin} themeColor={themeColor} courier={courier}
          couriers={couriers} riders={riders} riderHref={riderHref} products={products} boxG={boxG}
          onRider={() => { setModal(false); onRider?.(); }}
          onClose={() => setModal(false)}
          onBooked={booked} />
      )}
      {awb && String(o.courier).toLowerCase() === 'indiapost' ? (
        <IndiaPostParcel o={o} slug={slug} pin={pin} themeColor={themeColor} />
      ) : !awb ? (
        <button onClick={() => setModal(true)}
          className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-bold text-white py-2 rounded-lg active:scale-95"
          style={{ backgroundColor: themeColor }}>
          <Truck size={13} /> Book courier
        </button>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700">
              <Truck size={13} style={{ color: themeColor }} /> {cName}
            </span>
            <span className="text-[11px] font-mono text-gray-500">AWB {awb}</span>
          </div>
          {status && <p className="text-[11px] text-gray-500">Status: <b className="text-gray-700">{status}</b></p>}
          {pickup && (
            pickup.scheduled
              ? <p className="text-[11px] text-green-700">🚚 {pickup.covered ? (isSfx ? 'Pickup requested' : 'Added to today’s pickup') : `Pickup scheduled${pickup.date ? ` · ${pickup.date}` : ''}`} — {cName} will collect</p>
              : <p className="text-[11px] text-amber-700">⚠️ Auto-pickup didn’t schedule — raise a pickup in {cName} for this parcel.</p>
          )}
          {isSfx ? (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5">
                {/* Shadowfax gives a label only until pickup. */}
                {classifyBucket({ shipment_status: status }) === 'pickup' && (
                  <button disabled={!!busy} onClick={label}
                    className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-gray-600 border border-gray-200 py-1.5 rounded-lg hover:bg-white disabled:opacity-50">
                    <Printer size={12} /> {busy === 'label' ? '…' : 'Label'}
                  </button>
                )}
                <button disabled={!!busy} onClick={track}
                  className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-gray-600 border border-gray-200 py-1.5 rounded-lg hover:bg-white disabled:opacity-50">
                  {busy === 'track' ? '…' : 'Track'}
                </button>
                <button disabled={!!busy} onClick={cancel}
                  className="text-[11px] font-semibold text-red-500 px-2 py-1.5 rounded-lg hover:bg-red-50 disabled:opacity-50">
                  {busy === 'cancel' ? '…' : 'Cancel'}
                </button>
              </div>
              {classifyBucket({ shipment_status: status }) === 'pickup' && (
                <span className="block text-[10px] text-gray-400 leading-tight">🏷️ Print the label before pickup, or the rider brings one.</span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button disabled={!!busy} onClick={label}
                className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-gray-600 border border-gray-200 py-1.5 rounded-lg hover:bg-white disabled:opacity-50">
                <Printer size={12} /> {busy === 'label' ? '…' : 'Label'}
              </button>
              <button disabled={!!busy} onClick={track}
                className="flex-1 inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-gray-600 border border-gray-200 py-1.5 rounded-lg hover:bg-white disabled:opacity-50">
                {busy === 'track' ? '…' : 'Track'}
              </button>
              <button disabled={!!busy} onClick={cancel}
                className="text-[11px] font-semibold text-red-500 px-2 py-1.5 rounded-lg hover:bg-red-50 disabled:opacity-50">
                {busy === 'cancel' ? '…' : 'Cancel'}
              </button>
            </div>
          )}
        </div>
      )}
      {err && <p className="text-[11px] text-red-500 mt-1.5">{err}</p>}
    </div>
  );
}
