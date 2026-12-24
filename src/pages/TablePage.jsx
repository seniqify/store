// The page an NFC card (or QR sticker) on a restaurant table opens:
// pocketlink.store/<shop>/t/<table>-<code>. In the guest's own language, with a
// photo menu (mockup canvas Qf2yCb3EiepaobRhxrSNim, 2026-12-21; the first
// version was 5yw2Es7tPSeB4goUchbGTB). Language, welcome, menu and dish are in
// components/dine/GuestMenu.jsx; this file loads the table and holds the order,
// its status and the bill. Prices and totals come from the database (dine_*
// functions); this page only shows them.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { BellRing, Check, ChevronRight, ExternalLink, Lock, Plus, Receipt, Star, Truck } from 'lucide-react';
import { LangScreen, HomeScreen, MenuScreen, DishScreen } from '../components/dine/GuestMenu';
import { ExtrasCard } from '../components/dine/GuestExtras';
import { BottomBar, LangButton, Photo, Stepper, TopBar } from '../components/dine/GuestUI';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors } from '../utils/pinGate';
import { payOnline } from '../utils/onlinePayment';
import { codeFromKey, inr, gstHalves, cleanPhone, clock, cartTotals, orderPayload, mergedLines, dishAvailable, waiterButton, waiterState } from '../utils/dine';
import { frontRound, safeBrand } from '../utils/dineCart';
import { dineTable, dineOrder, dineCall, dinePayStart } from '../utils/dineService';
import { fetchProductSales } from '../utils/salesService';
import { TEXT, GUEST_FONT, askWords, dishName, fill, fontHref, optionLine, placeText, popularDishes, serverText, shopLangs } from '../utils/menuText';
import { planPaused } from '../../shared/plan-stage.mjs';

const GUEST_KEY = 'pl_dine_guest';
const LANG_KEY = 'pl_dine_lang';
// The table bills this phone ordered on or paid. A paid bill is shown only to
// those phones: the next party at a table nobody cleared yet sees a fresh page.
const MINE_KEY = 'pl_dine_mine';
const cartKey = (slug, code) => `pl_dine_cart_${slug}_${code}`;
const readJson = (store, key, fallback) => {
  try { const v = JSON.parse(store.getItem(key)); return v ?? fallback; } catch { return fallback; }
};
const writeJson = (store, key, value) => { try { store.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
const readMine = () => { const v = readJson(localStorage, MINE_KEY, []); return Array.isArray(v) ? v : []; };
const readCart = (slug, code) => { const v = code ? readJson(sessionStorage, cartKey(slug, code), []) : []; return Array.isArray(v) ? v : []; };

function Spinner() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" />
    </div>
  );
}

function Problem({ title, text }) {
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-extrabold text-gray-900 mb-2">{title}</h1>
      <p className="text-base text-gray-600 max-w-xs leading-relaxed">{text}</p>
    </div>
  );
}

export default function TablePage() {
  const { businessSlug, tableKey: key } = useParams();
  const slug = String(businessSlug || '').toLowerCase();
  const code = codeFromKey(key);

  const [config, setConfig] = useState(null);
  const [configMissing, setConfigMissing] = useState(false);
  const [data, setData] = useState(undefined);   // undefined: loading, null: link not valid
  const [cart, setCart] = useState(() => readCart(slug, code));
  const [menu, setMenu] = useState({ cat: '', vegOnly: false, query: '' });   // kept while a dish is open
  const [sales, setSales] = useState(null);
  const [picked, setPicked] = useState(() => readJson(localStorage, LANG_KEY, null));
  const [mine, setMine] = useState(readMine);
  const remember = useCallback((sessionId) => {
    if (!sessionId) return;
    setMine((m) => {
      if (m.includes(sessionId)) return m;
      const next = [...m, sessionId].slice(-20);
      writeJson(localStorage, MINE_KEY, next);
      return next;
    });
  }, []);

  // Which screen: kept in the browser's history, so the phone's Back button goes
  // back one screen instead of leaving the menu.
  const here = useLocation();
  const navigate = useNavigate();
  const view = here.state?.v || 'home';
  const depth = here.state?.n || 0;
  const path = here.pathname + here.search;
  const go = useCallback((v, { dish = null, replace = false } = {}) => {
    navigate(path, { replace, state: { v, dish, n: replace ? depth : depth + 1 } });
  }, [navigate, path, depth]);
  const back = useCallback((v = 'home') => { if (depth > 0) navigate(-1); else go(v, { replace: true }); }, [navigate, depth, go]);
  const openDish = useCallback((p) => go('dish', { dish: p.id }), [go]);

  // The shop: menu, colours, cover.
  useEffect(() => {
    let alive = true;
    loadBusiness(slug, { onFresh: (c) => { if (alive && c) setConfig(c); } }).then((c) => {
      if (!alive) return;
      if (c) setConfig(c); else setConfigMissing(true);
    });
    fetchProductSales(slug).then((s) => { if (alive) setSales(s); });
    return () => { alive = false; };
  }, [slug]);

  // The table: refreshed every 10 seconds while the page is on screen.
  const refresh = useCallback(async () => {
    if (!code) return null;
    try {
      const d = await dineTable(slug, code);
      setData(d ?? null);
      return d;
    } catch {
      setData((prev) => (prev === undefined ? null : prev));
      return null;
    }
  }, [slug, code]);

  useEffect(() => {
    if (!code) return undefined;
    let alive = true;
    const tick = () => { if (alive && !document.hidden) refresh(); };
    tick();
    const id = setInterval(tick, 10000);
    const onShow = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
  }, [code, refresh]);

  useEffect(() => { if (code) writeJson(sessionStorage, cartKey(slug, code), cart); }, [cart, slug, code]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [view]);

  // The language: the guest's own pick, if this restaurant shows it.
  const langs = shopLangs(config);
  const lang = langs.includes(picked) ? picked : langs.length === 1 ? langs[0] : null;
  const pickLang = (c) => { setPicked(c); writeJson(localStorage, LANG_KEY, c); };
  useEffect(() => {
    if (!lang) return;
    const id = `pl-guest-font-${lang}`;
    if (document.getElementById(id)) return;
    document.head.appendChild(Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href: fontHref(lang) }));
  }, [lang]);

  const colors = useMemo(() => pinColors(config?.theme?.primary, '#c2410c'), [config?.theme?.primary]);
  const brand = useMemo(() => safeBrand(colors.button), [colors.button]);
  const products = useMemo(() => config?.products || [], [config?.products]);
  const popular = useMemo(() => popularDishes(products.filter(dishAvailable), (p) => sales?.get(p.name)?.sold), [products, sales]);

  const say = TEXT[picked] || TEXT.en;
  if (!code) return <Problem title={say.p1t} text={say.p1x} />;
  if (configMissing) return <Problem title={say.p2t} text={say.p2x} />;
  if (!config || data === undefined) return <Spinner />;
  if (config.adminStatus === 'paused' || config.adminStatus === 'deleted' || planPaused(config) || data === null) {
    return <Problem title={say.p3t} text={say.p3x} />;
  }

  const session = data.session;
  const liveSession = session && session.status === 'open' ? session : null;
  const paidSession = session && session.status === 'paid' && mine.includes(session.id) ? session : null;
  const t = TEXT[lang] || TEXT.en;
  const ctx = {
    slug, code, config, data, colors, brand, t, lang, many: langs.length > 1, products, popular, cart, setCart, menu, setMenu,
    refresh, setData, go, back, openDish, liveSession, paidSession, remember, mine,
  };

  // A tab kept open from an earlier visit has no order or bill to show any more.
  const shown =
    view === 'done' && !paidSession ? (liveSession ? 'pay' : 'home') :
    (view === 'status' || view === 'pay') && !liveSession && !paidSession ? 'home' : view;
  const dish = view === 'dish' ? products.find((p) => String(p.id) === String(here.state?.dish)) : null;
  const screen =
    !lang || shown === 'lang' ? <LangScreen {...ctx} langs={langs} place={data.table} onPick={(c) => { pickLang(c); if (view === 'lang') back('home'); }} /> :
    shown === 'menu' || shown === 'dish' ? <MenuScreen {...ctx} /> :
    shown === 'review' ? <ReviewScreen {...ctx} /> :
    shown === 'status' ? <StatusScreen {...ctx} /> :
    shown === 'pay'    ? <PayScreen {...ctx} /> :
    shown === 'done'   ? <DoneScreen {...ctx} /> :
                        <HomeScreen {...ctx} />;

  return (
    <div className="min-h-screen bg-gray-100" lang={lang || 'en'} style={{ fontFamily: GUEST_FONT }}>
      <div className="max-w-md mx-auto min-h-screen bg-white relative">
        {screen}
        {lang && dish && <DishScreen key={dish.id} p={dish} {...ctx} />}
      </div>
    </div>
  );
}

function Empty({ title, text, t, brand, go, back }) {
  return (
    <div>
      <TopBar title={title} t={t} onBack={() => back('home')} />
      <div className="p-8 text-center space-y-4">
        <p className="text-lg text-gray-600">{text}</p>
        <button type="button" onClick={() => go('menu')} className="min-h-[54px] px-6 rounded-[18px] text-white text-lg font-bold" style={{ backgroundColor: brand }}>{t.openMenu}</button>
      </div>
    </div>
  );
}

const field = 'w-full h-[52px] border-[1.5px] border-gray-300 rounded-[13px] bg-white px-3.5 text-[17px] text-gray-900 placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-gray-300';

// ── Check and send ───────────────────────────────────────────────────────────
function ReviewScreen({ slug, code, data, brand, t, lang, products, cart, setCart, go, back, liveSession, setData, remember, mine }) {
  const saved = readJson(localStorage, GUEST_KEY, {});
  const [note, setNote] = useState('');
  const [name, setName] = useState(saved.name || '');
  const [phone, setPhone] = useState(saved.phone || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { count, subtotal } = cartTotals(cart);
  const needGuest = !liveSession;
  // Somebody else's bill is open at this table: a friend's, or guests who left.
  const othersBill = liveSession && !mine.includes(liveSession.id) ? liveSession : null;
  const waiter = waiterButton(waiterState(data), t);
  const callWaiter = async () => { setBusy(true); try { setData(await dineCall(slug, code, 'waiter')); } catch { /* the button stays */ } finally { setBusy(false); } };
  const step = (k, d) => setCart((c) => c.map((l) => (l.key === k ? { ...l, qty: Math.max(0, Math.min(50, l.qty + d)) } : l)).filter((l) => l.qty > 0));

  const send = async () => {
    setErr('');
    if (needGuest && !name.trim()) { setErr(t.needName); return; }
    if (needGuest && !cleanPhone(phone)) { setErr(t.needPhone); return; }
    setBusy(true);
    try {
      const d = await dineOrder(slug, code, orderPayload(cart), note.trim(), name.trim(), cleanPhone(phone));
      if (needGuest) writeJson(localStorage, GUEST_KEY, { name: name.trim(), phone: cleanPhone(phone) });
      remember(d?.session?.id);
      setData(d);
      setCart([]);
      go('status', { replace: true });
    } catch (e) {
      setErr(serverText(e.message, lang, products));
    } finally {
      setBusy(false);
    }
  };

  if (count === 0) return <Empty title={t.yourOrder} text={t.nothing} t={t} brand={brand} go={go} back={back} />;

  return (
    <div className="pb-48">
      <TopBar title={t.yourOrder} sub={placeText(t, data.table)} t={t} onBack={() => back('menu')} />
      <div className="px-5 pt-1">
        {cart.map((l) => {
          const p = products.find((x) => String(x.id) === String(l.id)) || l;
          const label = dishName(p, lang);
          const extra = [l.variant, ...(l.extras || [])].filter(Boolean).join(', ');
          return (
            <div key={l.key} className="flex items-center gap-3 py-3.5 border-b border-gray-200">
              <Photo src={p.image} tint={brand} icon={22} className="w-16 h-16 rounded-2xl flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-lg font-bold text-gray-900 leading-tight break-words">{label}</p>
                {extra && <p className="text-[15px] text-gray-600 leading-snug">{optionLine(extra, lang)}</p>}
                {l.asks?.length > 0 && <p className="text-[15px] font-semibold text-orange-800 leading-snug">{askWords(l.asks, lang)}</p>}
                <p className="text-[17px] font-bold text-gray-900">{inr(l.qty * l.price)}</p>
              </div>
              <Stepper qty={l.qty} t={t} name={label} brand={brand} onLess={() => step(l.key, -1)} onMore={() => step(l.key, 1)} className="flex-shrink-0" />
            </div>
          );
        })}
        <button type="button" onClick={() => go('menu')} className="flex items-center gap-2 min-h-[54px] text-lg font-bold" style={{ color: brand }}>
          <Plus size={20} strokeWidth={2.6} /> {t.addMore}
        </button>

        <label className="block mt-1">
          <span className="block text-[17px] font-bold text-gray-900 mb-1.5">{t.noteTitle}</span>
          <textarea rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.notePh}
            className="w-full resize-none border-[1.5px] border-gray-300 rounded-[13px] px-3.5 py-2.5 text-[17px] text-gray-900 placeholder:text-gray-600 focus:outline-none focus:ring-2 focus:ring-gray-300" />
        </label>

        {othersBill && (
          <div className="mt-4 rounded-[18px] bg-amber-50 border-[1.5px] border-amber-300 p-4 space-y-2.5">
            <div>
              <p className="text-lg font-bold text-gray-900 leading-tight break-words">{fill(t.openBill, { name: othersBill.guestName || placeText(t, data.table) })} · {inr(othersBill.total)}</p>
              <p className="text-[15px] text-gray-700 leading-snug mt-1">{t.openBillSub}</p>
            </div>
            <button type="button" onClick={callWaiter} disabled={busy || waiterState(data) === 'sent'}
              className="min-h-[46px] px-4 rounded-[14px] border-[1.5px] border-gray-400 bg-white text-base font-semibold text-gray-900 flex items-center gap-2">
              {waiter.on ? <Check size={18} /> : <BellRing size={18} />} <span aria-live="polite">{waiter.label}</span>
            </button>
          </div>
        )}
        {needGuest && (
          <div className="mt-4 rounded-[18px] bg-gray-100 p-4 space-y-2.5">
            <div>
              <p className="text-lg font-bold text-gray-900 leading-tight">{t.billWa}</p>
              <p className="text-[15px] text-gray-600 leading-snug mt-1">{t.billWaSub}</p>
            </div>
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={t.name} aria-label={t.name} className={field} />
            <div className="flex items-center gap-2">
              <span className="text-[17px] font-bold text-gray-700">+91</span>
              <input inputMode="numeric" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^\d ]/g, '').slice(0, 12))} placeholder={t.phone} aria-label={t.phone} className={field} />
            </div>
          </div>
        )}
        <p className="pt-4 text-[15px] text-gray-600 leading-snug">{t.payEnd}</p>
      </div>

      <BottomBar>
        {err && <p role="alert" className="text-base font-semibold text-red-700 leading-snug">{err}</p>}
        <div className="flex justify-between items-baseline gap-3">
          <span className="text-[17px] text-gray-900">{t.total} {data.settings?.gstOn && <span className="text-[15px] text-gray-600">({t.gst})</span>}</span>
          <span className="text-[23px] font-extrabold text-gray-900">{inr(subtotal)}</span>
        </div>
        <button type="button" onClick={send} disabled={busy} className="w-full min-h-[62px] rounded-[20px] text-white text-xl font-bold leading-tight px-3 disabled:opacity-60" style={{ backgroundColor: brand }}>
          {busy ? t.sending : t.send}
        </button>
      </BottomBar>
    </div>
  );
}

// ── Sent: the order as a kitchen ticket, live ────────────────────────────────
const STEP = { new: 0, cooking: 1, ready: 2, served: 3 };

function StatusScreen({ slug, code, data, brand, t, lang, many, products, go, liveSession, paidSession, setData }) {
  const [calling, setCalling] = useState(false);
  const session = liveSession || paidSession;
  const front = frontRound(session.rounds);
  const rest = [...session.rounds].reverse().filter((r) => r !== front);
  const status = front?.status || 'new';
  const title = { held: t.heldTitle, new: t.sentTitle, cooking: t.cookTitle, ready: t.readyTitle, served: t.servedTitle }[status] || t.st.cancelled;
  const sub = { held: t.heldSub, served: t.servedSub }[status] || (status === 'cancelled' ? t.eAsk : t.selfUpdate);
  const billed = session.rounds.some((r) => r.status !== 'cancelled' && r.status !== 'held');
  const waiter = waiterButton(waiterState(data), t);
  const callWaiter = async () => { setCalling(true); try { setData(await dineCall(slug, code, 'waiter')); } catch { /* stays */ } finally { setCalling(false); } };
  const outline = 'min-h-[54px] rounded-[18px] border-[1.5px] border-white text-white text-base font-semibold leading-tight px-1.5 py-1 flex items-center justify-center gap-1.5 disabled:opacity-60';

  return (
    <div className="min-h-screen flex flex-col px-5 pt-3" style={{ backgroundColor: brand, minHeight: '100dvh' }}>
      <div className="flex justify-between items-center">
        <button type="button" onClick={() => go('home')} className="h-11 -ml-1 px-1 text-white text-base font-semibold">{placeText(t, data.table)}</button>
        {many && <LangButton t={t} light onClick={() => go('lang')} />}
      </div>
      <div className="text-center text-white pt-4 pb-5" aria-live="polite">
        <h1 className="text-[27px] font-extrabold leading-[1.22]">{title}</h1>
        <p className="text-base leading-snug mt-1.5">{sub}</p>
      </div>

      {front && <Ticket r={front} place={placeText(t, data.table)} brand={brand} t={t} lang={lang} products={products} />}
      {rest.map((r) => (
        <div key={r.id} className="mt-3 bg-white rounded-[18px] px-5 py-4">
          <div className="flex justify-between items-baseline gap-3">
            <p className="text-[17px] font-bold text-gray-900">{t.orderNo} {r.no} <span className="text-sm font-medium text-gray-600">· {clock(r.createdAt)}</span></p>
            <p className={`text-[15px] font-bold ${r.status === 'cancelled' ? 'text-gray-600' : ''}`} style={r.status === 'cancelled' ? undefined : { color: brand }}>{t.st[r.status] || t.st.new}</p>
          </div>
          <Items r={r} lang={lang} t={t} products={products} />
        </div>
      ))}

      <div className="mt-auto pt-5 space-y-2.5" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
        {billed && (
          <div className="flex justify-between items-baseline gap-3 text-white pb-1">
            <span className="text-[17px]">{t.billSoFar}{session.gstOn ? ' + GST' : ''}</span>
            <b className="text-[22px] font-extrabold">{inr(session.total - (Number(session.tip) || 0))}</b>
          </div>
        )}
        {session.status === 'open' && (
          <button type="button" onClick={() => go('menu')} className="w-full min-h-[60px] rounded-[18px] bg-white text-xl font-bold leading-tight px-3" style={{ color: brand }}>{t.orderMore}</button>
        )}
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={callWaiter} disabled={calling || waiterState(data) === 'sent'} aria-pressed={waiter.on} className={outline}>
            {waiter.on ? <Check size={19} className="flex-shrink-0" /> : <BellRing size={19} className="flex-shrink-0" />} <span aria-live="polite">{waiter.label}</span>
          </button>
          <button type="button" onClick={() => go(session.status === 'paid' ? 'done' : 'pay')} disabled={!billed} className={outline}>
            <Receipt size={19} className="flex-shrink-0" /> {t.bill}
          </button>
        </div>
      </div>
    </div>
  );
}

function Items({ r, lang, t, products }) {
  return (
    <>
      {r.items.map((i, n) => {
        const p = products.find((x) => String(x.id) === String(i.productId));
        return (
          <div key={n} className="flex gap-3 py-2.5 border-b border-gray-200 last:border-b-0">
            <span className="text-[19px] font-extrabold text-gray-900 min-w-[34px]">{i.qty} ×</span>
            <span className="flex-1 min-w-0 text-lg font-semibold text-gray-900 leading-tight break-words">
              {p && p.name === i.name ? dishName(p, lang) : i.name}
              {i.variant && <span className="block text-[15px] font-medium text-gray-600">{optionLine(i.variant, lang)}</span>}
              {i.asks?.length > 0 && <span className="block text-[15px] text-orange-800">{askWords(i.asks, lang)}</span>}
            </span>
          </div>
        );
      })}
      {r.note && <p className="text-[15px] text-orange-800 pt-1 break-words">{t.note}: {r.note}</p>}
      {r.byStaff && <p className="text-[15px] text-gray-600 pt-1">{t.byWaiter}</p>}
    </>
  );
}

function Ticket({ r, place, brand, t, lang, products }) {
  const step = STEP[r.status] ?? -1;
  return (
    <div>
      <div className="bg-white rounded-t-[22px] px-[22px] pt-5 pb-4">
        <div className="flex justify-between items-end gap-3">
          <div>
            <p className="text-base text-gray-600">{t.orderNo}</p>
            <p className="text-[68px] font-extrabold text-gray-900 leading-[0.95]">{r.no}</p>
          </div>
          <div className="text-right mb-1">
            <p className="text-[21px] font-bold text-gray-900 leading-tight">{place}</p>
            <p className="text-[15px] text-gray-600">{clock(r.createdAt)}</p>
          </div>
        </div>
        {step < 0 ? <p className="mt-4 text-[17px] font-bold text-gray-900">{t.st[r.status]}</p> : (
          <ol className="mt-4 grid grid-cols-3 gap-2">
            {t.steps.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined}>
                <span className="block h-2 rounded-full" style={{ backgroundColor: i <= step ? brand : '#dfe3e6' }} />
                <span className={`block mt-1.5 text-sm break-words leading-tight ${i === step ? 'font-bold' : 'font-medium'}`} style={{ color: i <= step ? brand : '#545b62', fontStretch: '80%' }}>{s}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div aria-hidden="true" style={{ height: 14, background: `radial-gradient(circle at 8px 14px, ${brand} 6px, #ffffff 6.5px) repeat-x 0 0 / 16px 14px` }} />
      <div className="bg-white rounded-b-[22px] px-[22px] pt-1.5 pb-4 -mt-px">
        <Items r={r} lang={lang} t={t} products={products} />
        <div className="flex justify-between pt-3 border-t border-gray-200 text-lg text-gray-900"><span>{t.total}</span><b className="font-extrabold">{inr(r.items.reduce((a, i) => a + i.qty * (Number(i.price) || 0), 0))}</b></div>
      </div>
    </div>
  );
}

// ── Pay ──────────────────────────────────────────────────────────────────────
function PayScreen({ slug, code, config, data, brand, t, lang, products, go, back, liveSession, paidSession, setData, remember, refresh }) {
  const s = data.settings || {};
  const [tip, setTip] = useState(0);
  const [method, setMethod] = useState(data.payOnline ? 'online' : 'counter');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [told, setTold] = useState(Boolean(data.billAsked));
  const session = liveSession || paidSession;
  const doneRef = useRef(false);

  useEffect(() => {
    if (paidSession && !doneRef.current) { doneRef.current = true; go('done', { replace: true }); }
  }, [paidSession, go]);

  const lines = mergedLines(session.rounds);
  const tipNow = s.tipOn ? tip : 0;
  const base = Number(session.total) - (Number(session.tip) || 0) - (Number(session.roundOff) || 0);
  const total = Math.round(base + tipNow);
  const [cgst, sgst] = gstHalves(session.gst);
  const held = session.rounds.some((r) => r.status === 'held');
  const nameOf = (line) => { const p = products.find((x) => x.name === line.name); return p ? dishName(p, lang) : line.name; };

  const payNow = async () => {
    setBusy(true); setErr('');
    try {
      remember(session.id);
      const start = await dinePayStart(slug, code, tipNow);
      const res = await payOnline({
        slug, orderRowId: start.orderId,
        customer: { name: session.guestName || '', phone: '' },
        storeName: config.businessName, themeColor: brand,
      });
      if (res?.paid) {
        await refresh();
        if (!doneRef.current) { doneRef.current = true; go('done', { replace: true }); }
      }
    } catch (e) {
      const said = serverText(e.message, lang, products);
      setErr(said === t.eOther ? t.payFail : said);
    } finally {
      setBusy(false);
    }
  };
  const tellCounter = async () => {
    setBusy(true); setErr('');
    try { remember(session.id); setData(await dineCall(slug, code, 'bill')); setTold(true); } catch (e) { setErr(serverText(e.message, lang, products)); } finally { setBusy(false); }
  };

  return (
    <div className="pb-48">
      <TopBar title={t.billTitle} sub={session.billNo ? `${t.billNo} ${session.billNo}` : placeText(t, data.table)} t={t} onBack={() => back('status')} />
      <div className="px-5 pt-4 space-y-5">
        <div>
          {lines.map((l) => (
            <div key={l.key} className="flex justify-between gap-3 py-2 text-[17px] text-gray-900">
              <span className="min-w-0 break-words leading-tight">{nameOf(l)}{l.variant ? ` (${optionLine(l.variant, lang)})` : ''} <span className="text-[15px] text-gray-600 whitespace-nowrap">{l.qty} × {inr(l.price)}</span></span>
              <b className="flex-shrink-0">{inr(l.qty * l.price)}</b>
            </div>
          ))}
          <div className="h-px bg-gray-300 my-2" />
          <Row label={t.subtotal} value={inr(session.subtotal)} />
          {session.gstOn && <Row label={`CGST ${session.gstRate / 2}%`} value={inr(cgst)} />}
          {session.gstOn && <Row label={`SGST ${session.gstRate / 2}%`} value={inr(sgst)} />}
          {tipNow > 0 && <Row label={t.tip} value={inr(tipNow)} />}
          <div className="flex justify-between items-baseline pt-2 text-gray-900"><span className="text-xl font-bold">{t.total}</span><span className="text-[28px] font-extrabold">{inr(total)}</span></div>
        </div>

        {s.tipOn && (
          <div className="space-y-2">
            <p className="text-lg font-bold text-gray-900">{t.tip} <span className="text-[15px] font-medium text-gray-600">({t.optional})</span></p>
            <div className="flex gap-2">
              {[0, 20, 50, 100].map((v) => (
                <button key={v} type="button" aria-pressed={tip === v} onClick={() => setTip(v)}
                  className={`min-h-[50px] rounded-[14px] border-2 px-2.5 text-base font-bold leading-tight ${v === 0 ? 'flex-none' : 'flex-1 min-w-0'} ${tip === v ? '' : 'border-gray-300 text-gray-900 bg-white'}`}
                  style={tip === v ? { borderColor: brand, color: brand, backgroundColor: `${brand}14` } : undefined}>
                  {v === 0 ? t.noTip : inr(v)}
                </button>
              ))}
            </div>
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="text-lg font-bold text-gray-900 mb-2">{t.payWith}</legend>
          {data.payOnline && <PayOption on={method === 'online'} onPick={() => setMethod('online')} brand={brand} title={t.payHere} sub={t.payHereSub} />}
          <PayOption on={method === 'counter'} onPick={() => setMethod('counter')} brand={brand} title={t.payCounter} sub={t.payCounterSub} />
          {data.payOnline && <p className="text-sm text-gray-600 leading-snug pt-1">{t.payVia}</p>}
        </fieldset>
      </div>

      <BottomBar>
        {err && <p role="alert" className="text-base font-semibold text-red-700 leading-snug">{err}</p>}
        {held && <p className="text-base font-semibold text-sky-900 leading-snug">{t.heldPay}</p>}
        {method === 'online' ? (
          <button type="button" onClick={payNow} disabled={busy || held}
            className="w-full min-h-[62px] rounded-[20px] text-white text-xl font-bold flex items-center justify-center gap-2.5 disabled:opacity-50" style={{ backgroundColor: brand }}>
            <Lock size={19} /> {busy ? t.opening : fill(t.payBtn, { amt: inr(total) })}
          </button>
        ) : (
          <>
            {told && <p className="rounded-[14px] bg-emerald-50 border border-emerald-300 px-3.5 py-2.5 text-[15px] text-emerald-900 leading-snug">{t.told}</p>}
            <button type="button" onClick={tellCounter} disabled={busy || told}
              className="w-full min-h-[62px] rounded-[20px] text-white text-xl font-bold leading-tight px-3 disabled:opacity-60" style={{ backgroundColor: brand }}>
              {told ? t.waitCounter : t.willCounter}
            </button>
          </>
        )}
      </BottomBar>
    </div>
  );
}

function Row({ label, value }) {
  return <div className="flex justify-between text-base text-gray-700 py-0.5"><span>{label}</span><span>{value}</span></div>;
}

function PayOption({ on, onPick, title, sub, brand }) {
  return (
    <label className={`flex items-center gap-3 min-h-[64px] px-4 py-2.5 rounded-[16px] border-2 cursor-pointer ${on ? '' : 'border-gray-300'}`}
           style={on ? { borderColor: brand, backgroundColor: `${brand}0d` } : undefined}>
      <input type="radio" name="dine-pay" checked={on} onChange={onPick} className="w-5 h-5 flex-shrink-0" style={{ accentColor: brand }} />
      <span className="flex-1 min-w-0"><span className="block text-[17px] font-bold text-gray-900 leading-tight">{title}</span><span className="block text-sm text-gray-600 leading-snug">{sub}</span></span>
    </label>
  );
}

// ── Paid ─────────────────────────────────────────────────────────────────────
function DoneScreen({ slug, data, config, brand, t, paidSession }) {
  const s = data.settings || {};
  const [rating, setRating] = useState(0);
  return (
    <div className="px-5 pt-9 pb-8 space-y-3.5">
      <div className="flex flex-col items-center text-center gap-1.5 pb-2">
        <span className="w-16 h-16 rounded-full bg-emerald-700 text-white grid place-items-center"><Check size={32} strokeWidth={3} /></span>
        <h1 className="text-[30px] font-extrabold text-gray-900 leading-tight mt-2">{fill(t.paidAmt, { amt: inr(paidSession.total) })}</h1>
        <p className="text-lg text-gray-900">{t.thanks}{paidSession.guestName ? `, ${paidSession.guestName}` : ''}. {t.comeAgain}</p>
        <p className="text-[15px] text-gray-600">{[config.businessName, t.by[paidSession.paidBy], placeText(t, data.table), paidSession.billNo ? `${t.billNo} ${paidSession.billNo}` : ''].filter(Boolean).join(' · ')}</p>
      </div>

      <a href={`/bill/${paidSession.billToken}`} className="rounded-[18px] border-[1.5px] border-gray-300 p-4 flex gap-3 items-center">
        <Receipt size={24} className="text-gray-900 flex-shrink-0" />
        <span className="flex-1 min-w-0"><span className="block text-lg font-bold text-gray-900 leading-tight">{t.yourBill}</span><span className="block text-[15px] text-gray-600 leading-snug">{t.yourBillSub}</span></span>
        <ChevronRight size={20} className="text-gray-600" />
      </a>

      {s.googleReviewUrl && (
        <div className="rounded-[18px] bg-gray-100 p-5 flex flex-col items-center gap-3 text-center">
          <p className="text-xl font-bold text-gray-900 leading-tight">{t.howMeal}</p>
          <p className="text-[15px] text-gray-600 leading-snug">{t.reviewHelps}</p>
          {/* Every star opens the same Google page: Google does not allow sending only happy guests there. */}
          <div className="flex gap-1" role="group" aria-label={t.rate}>
            {[1, 2, 3, 4, 5].map((n) => (
              <a key={n} href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer" onClick={() => setRating(n)}
                 aria-label={fill(t.stars, { n })} className="w-12 h-12 grid place-items-center"
                 style={{ color: n <= rating ? '#d97706' : '#6b7280' }}>
                <Star size={34} strokeWidth={1.6} fill={n <= rating ? '#f59e0b' : 'none'} />
              </a>
            ))}
          </div>
          <a href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer"
             className="w-full min-h-[54px] rounded-[16px] bg-gray-900 text-white flex items-center justify-center gap-2 text-[17px] font-bold px-3">
            {t.writeReview} <ExternalLink size={17} className="flex-shrink-0" />
          </a>
        </div>
      )}

      {s.instagram && <ExtrasCard settings={{ instagram: s.instagram }} t={t} compact />}

      <a href={`/${slug}`} className="flex items-center gap-3 p-4 rounded-[18px]" style={{ backgroundColor: `${brand}14` }}>
        <Truck size={24} style={{ color: brand }} className="flex-shrink-0" />
        <span className="flex-1 min-w-0"><span className="block text-lg font-bold text-gray-900 leading-tight">{t.atHome}</span><span className="block text-[15px] text-gray-700 leading-snug">{t.atHomeSub}</span></span>
        <ChevronRight size={20} className="text-gray-600" />
      </a>
    </div>
  );
}
