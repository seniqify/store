import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, useParams, useLocation, useNavigate } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import Header           from './components/layout/Header';
import Footer           from './components/layout/Footer';
import TemplateRenderer from './templates/TemplateRenderer';
import StoreStatus      from './components/store/StoreStatus';
import StoreReviews     from './components/store/StoreReviews';
import ReviewInvite     from './pages/ReviewInvite';
import ErrorBoundary    from './components/ErrorBoundary';
import { BusinessProvider, useBusinessConfig } from './contexts/BusinessContext';
import { loadBusiness, refreshBusiness, listBusinesses } from './utils/BusinessLoader';
import { logStoreView } from './utils/viewService';
import { applyTheme }   from './utils/theme';
import { I18nProvider } from './i18n/I18nContext';
import { hostMode }     from './utils/hostMode';
import { pocketlinkTarget } from './utils/customDomainRoutes';
import { isCrmHost, CRM_ORIGIN } from './crm/crmHost.js';
import { isAdminHost } from './admin/adminHost.js';
import { isStudioHost } from './studio/studioHost.js';
import { inStudio } from './utils/tryOn.js';
import { planPaused } from '../shared/plan-stage.mjs';
import { whatsappLink } from './utils/theme';
import { asDemo } from './businesses/demo.js';
import { startSiteTags, tagPageView, tagsAllowed } from './config/siteTags.js';
import { setPageApp } from './pwa/pwa.js';
import { shortName } from './pwa/manifest.mjs';
import { mergeLiveStock } from './utils/stockCount.js';
import { bookingMode } from './utils/booking.js';
import { hotelView } from './utils/stay.js';
import { useLook, tryingOn } from './looks/useLook.js';
import { useApps } from './apps/useApps.js';
import { AppsContext } from './apps/context.js';
import { shopPath } from './utils/storeUrls.js';
import { categoryLinkId } from '../api/_categoryLink.js';

// ── Code-split heavy pages — loaded only when first visited ──────────────────
const Start      = lazy(() => import('./pages/Start'));
const Plans      = lazy(() => import('./pages/Plans'));
const Checkout   = lazy(() => import('./pages/Checkout'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const ManageStore = lazy(() => import('./pages/ManageStore'));
const Marketplace = lazy(() => import('./pages/Marketplace'));
const CrmApp     = lazy(() => import('./crm/CrmApp'));
const AdminApp   = lazy(() => import('./admin/AdminApp'));
const StudioApp  = lazy(() => import('./studio/StudioApp'));
const Console    = lazy(() => import('./pages/Console'));
const Terms      = lazy(() => import('./pages/Terms'));
const Privacy    = lazy(() => import('./pages/Privacy'));
const DataDeletion = lazy(() => import('./pages/DataDeletion'));
const OrderTracking = lazy(() => import('./pages/OrderTracking'));
const CartRestore = lazy(() => import('./pages/CartRestore'));
const OfferLink = lazy(() => import('./pages/OfferLink'));
// Restaurants: the table page an NFC card opens, the kitchen screen, the bill.
const TablePage   = lazy(() => import('./pages/TablePage'));
const KitchenPage = lazy(() => import('./pages/KitchenPage'));
const WaiterPage  = lazy(() => import('./pages/WaiterPage'));
const TeamPage    = lazy(() => import('./pages/TeamPage'));
const DineBill    = lazy(() => import('./pages/DineBill'));
// Service shops: the customer's booking, and the work list of one team member.
const BookingPage = lazy(() => import('./pages/BookingPage'));
// Hotels: a guest's booking, room page and bill.
const StayPage = lazy(() => import('./pages/StayPage'));
const QuotePage   = lazy(() => import('./pages/QuotePage'));
const WorkPage    = lazy(() => import('./pages/WorkPage'));
const NotFound   = lazy(() => import('./pages/NotFound'));
const StoreNotFound = lazy(() => import('./pages/StoreNotFound'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" />
    </div>
  );
}

// "/" is the public website (src/site), a page of its own and not part of this
// app: a link to it from inside the app loads it from the server. Should the
// server ever answer with the app instead, show a way on rather than reload again.
const HOME_TRY = 'pl_home_try';
function GoToWebsite() {
  const [stuck] = useState(() => { try { return Date.now() - Number(sessionStorage.getItem(HOME_TRY) || 0) < 8000; } catch { return true; } });
  useEffect(() => {
    if (stuck) return;
    try { sessionStorage.setItem(HOME_TRY, String(Date.now())); } catch { return; }
    window.location.replace('/');
  }, [stuck]);
  if (!stuck) return <PageLoader />;
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-gray-50 px-6 text-center">
      <p className="text-lg font-bold text-gray-900">PocketLink</p>
      <a href="/start" className="inline-flex items-center justify-center bg-emerald-600 text-white font-bold text-sm px-6 h-11 rounded-xl">Start your shop, or sign in</a>
      <a href="/plans" className="text-sm font-semibold text-emerald-700">See the packages</a>
    </div>
  );
}

// PocketLink's own Meta Pixel and Google tag, on its sign-up and payment pages
// only (src/config/siteTags.js): never on a shop, Manage or an order page.
function SiteTags() {
  const { pathname } = useLocation();
  useEffect(() => { if (tagsAllowed(pathname)) { startSiteTags(); tagPageView(pathname); } }, [pathname]);
  return null;
}

function ThemeApplier() {
  const { theme } = useBusinessConfig();
  useEffect(() => { applyTheme(theme); }, [theme]);
  return null;
}

/** Full-screen loading spinner shown while fetching store from DB */
function LoadingScreen() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 gap-4">
      <div className="w-10 h-10 border-4 border-brand border-t-transparent
                      rounded-full animate-spin" />
      <p className="text-sm text-gray-400 font-medium">Loading page…</p>
    </div>
  );
}

/** Demo store shell — loads config from static REGISTRY, never from DB */
function DemoShell() {
  const { demoSlug } = useParams();
  const [cartOpen,  setCartOpen]  = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const handleCartCountChange = useCallback((c) => setCartCount(c), []);

  // Look up the demo config from the in-memory registry (synchronous)
  const allDemos = listBusinesses();
  const config   = allDemos.find(b => b.slug === demoSlug) ?? null;

  // Unknown demo slug — render 404 inline (NotFound is already lazy-loaded above)
  if (!config) return <NotFound slug={demoSlug} />;

  const demoConfig = asDemo(config);

  return (
    <BusinessProvider config={demoConfig}>
      <ThemeApplier />
      {/* Demo ribbon */}
      <div className="w-full bg-amber-500 text-white text-center text-xs font-bold py-1.5 px-4 z-[60] relative">
        Sample shop: try it, nothing is charged or sent. <a href="/start" target="_top" className="underline underline-offset-2 whitespace-nowrap">Start your own</a>
      </div>
      <div className="min-h-screen flex flex-col bg-[#f8fafc] overflow-x-hidden w-full">
        <Header cartCount={cartCount} onCartOpen={() => setCartOpen(true)} />
        <StoreStatus />
        <main className="flex-1">
          <TemplateRenderer
            externalCartOpen={cartOpen}
            onExternalCartClose={() => setCartOpen(false)}
            onCartCountChange={handleCartCountChange}
          />
          <StoreReviews />
        </main>
        <Footer />
      </div>
    </BusinessProvider>
  );
}

// `slug`: set on a merchant's own domain, where the store comes from the server
// (hostMode), never from the URL. On PocketLink it is the /:businessSlug param.
function BusinessShell({ slug } = {}) {
  const params = useParams();
  const place = useLocation();
  const businessSlug = slug ?? params.businessSlug;
  // SSR'd pages embed the config — start hydrated, zero loading frames.
  const pre0 = (typeof window !== 'undefined'
    && window.__PL_CONFIG__?.slug === businessSlug
    && window.__PL_CONFIG__.config?.businessName) ? window.__PL_CONFIG__.config : null;
  const [config,   setConfig]   = useState(pre0 ? { ...pre0, plan: pre0.plan ?? 'free' } : null);
  const [loading,  setLoading]  = useState(!pre0);
  const [notFound, setNotFound] = useState(false);
  const [cartOpen,  setCartOpen]  = useState(false);
  const [cartCount, setCartCount] = useState(0);

  const handleCartCountChange = useCallback((c) => setCartCount(c), []);

  // Premium Dark storefront (opt-in per store, config.theme.mode === 'dark').
  // Flag <html> only while a dark customer store is on screen — this wrapper
  // never mounts for Manage / marketplace / landing, so those stay light. Lives
  // here (not in Home) so it holds steady across the catalog ↔ product routes.
  // The shop is installable as its own app (api/manifest.js app=shop): its
  // name and icon on a customer's home screen (app install + order alerts).
  const shopName = config?.businessName;
  useEffect(() => {
    if (!businessSlug || !shopName) return;
    setPageApp({
      manifest: `/api/manifest?slug=${encodeURIComponent(businessSlug)}&app=shop`,
      appleIcon: `/api/app-icon?slug=${encodeURIComponent(businessSlug)}&size=180`,
      title: shortName(shopName),
    });
  }, [businessSlug, shopName]);

  // A theme from the App store: its colours in the settings, its parts once loaded.
  const { look, parts, waiting, config: shop } = useLook(config);
  const apps = useApps(shop, look);   // its widgets and connectors, or null
  const [askOpen, setAskOpen] = useState(false);
  const navigate = useNavigate();
  const toCategory = (id) => {
    navigate(shopPath(shop, id === 'all' ? {} : { categoryId: categoryLinkId((shop.categories || []).find((c) => c.id === id)) }), { replace: true, state: { keep: true } });
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const darkStore = shop?.theme?.mode === 'dark';
  useEffect(() => {
    const el = document.documentElement;
    if (darkStore) {
      el.setAttribute('data-store-theme', 'dark');
      return () => el.removeAttribute('data-store-theme');
    }
    el.removeAttribute('data-store-theme');
    return undefined;
  }, [darkStore]);

  useEffect(() => {
    let alive = true;
    // Always converge to the DB truth so owner edits (products, logo, cover)
    // appear without a hard refresh — never trust a cached/SSR copy forever.
    const applyFresh = (cfg) => { if (alive && cfg) setConfig({ ...cfg, plan: cfg.plan ?? 'free' }); };

    // Fast path: server-rendered store pages embed their config in the HTML
    // (window.__PL_CONFIG__) — hydrate instantly, no second DB fetch and no
    // "Loading page…" flash. Consumed once; SPA navigations use the loader.
    const pre = typeof window !== 'undefined' ? window.__PL_CONFIG__ : null;
    if (pre?.slug === businessSlug && pre.config?.businessName) {
      delete window.__PL_CONFIG__;
      setConfig({ ...pre.config, plan: pre.config.plan ?? 'free' });
      setNotFound(false);
      setLoading(false);
      if (!tryingOn) logStoreView(businessSlug);
      // The embedded config can be edge-cached (up to the SSR s-maxage), so
      // revalidate against the DB and patch in any newer version.
      refreshBusiness(businessSlug).then(applyFresh).catch(() => {});
      return () => { alive = false; };
    }

    setLoading(true);
    setNotFound(false);
    setConfig(null);

    loadBusiness(businessSlug, { onFresh: applyFresh }).then((cfg) => {
      if (!alive) return;
      if (cfg) {
        setConfig({ ...cfg, plan: cfg.plan ?? 'free' });
        if (!tryingOn) logStoreView(cfg.slug);   // count this visit (deduped per device/day)
      } else {
        setNotFound(true);
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [businessSlug]);

  // Checkout asks for the shop's settings again (useRefreshShop). `unpaid`: the
  // customer's own order is saved but not paid, so it has already lowered the
  // stock. From then on this page keeps the counts it had, or that order would
  // empty the very cart it came from.
  const unpaidHere = useRef(false);
  const refreshShop = useCallback(async ({ unpaid = false } = {}) => {
    if (unpaid) unpaidHere.current = true;
    const cfg = await refreshBusiness(businessSlug).catch(() => null);
    if (cfg) {
      const fresh = { ...cfg, plan: cfg.plan ?? 'free' };
      setConfig((prev) => {
        const next = unpaidHere.current && Array.isArray(fresh.products)
          ? { ...fresh, products: mergeLiveStock(fresh.products, fresh.products, prev?.products) } : fresh;
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    }
    return cfg;
  }, [businessSlug]);

  // A product shop's theme brings a top and an end. The theme of a service shop or
  // a hotel is its one page, and the rest of that shop keeps the ordinary parts.
  const hotel = Boolean(config) && hotelView(config, place);
  const full = Boolean(look && parts.LookHeader);
  const wears = Boolean(look) && (full || Boolean(bookingMode(config)) || hotel);
  const dress = useMemo(() => (wears ? { look, parts } : null), [wears, look, parts]);

  if (loading || waiting)  return <LoadingScreen />;
  if (notFound || config?.adminStatus === 'deleted') return slug ? <StoreNotFound /> : <NotFound slug={businessSlug} />;
  // Paused in Admin, or the plan ended more than 30 days ago (shared/plan-stage.mjs).
  if (config?.adminStatus === 'paused' || planPaused(config)) return <ShopClosed config={config} />;

  return (
    <BusinessProvider config={shop} refresh={refreshShop}><AppsContext.Provider value={apps}>
      <ThemeApplier />
      <div className={`min-h-screen flex flex-col bg-[#f8fafc] ${look ? 'overflow-x-clip' : 'overflow-x-hidden'} w-full`}>
        {/* A shop that takes bookings brings its own top: photo, name, chat, call.
            A hotel's rooms page brings its reviews and its end as well. */}
        {apps?.set.festive && <apps.parts.Festive o={apps.set.festive} />}
        {apps?.parts.OwnBars && <apps.parts.OwnBars />}
        {full
          ? <parts.LookHeader config={shop} look={look} cartCount={cartCount} onCart={() => setCartOpen(true)} onSearch={() => setAskOpen(true)} onCategory={toCategory} onAll={() => toCategory('all')} />
          : !bookingMode(config) && !hotel && <><Header cartCount={cartCount} onCartOpen={() => setCartOpen(true)} /><StoreStatus /></>}
        <main className="flex-1">
          <TemplateRenderer
            externalCartOpen={cartOpen}
            onExternalCartClose={() => setCartOpen(false)}
            onCartCountChange={handleCartCountChange}
            dress={dress}
            externalAskOpen={askOpen}
            onExternalAskClose={() => setAskOpen(false)}
          />
          {apps && !hotel && <apps.parts.Sections skip={full ? parts.shownByTheme(look, shop) : undefined} />}
          {!hotel && <StoreReviews />}
        </main>
        {full ? <parts.LookFooter config={shop} look={look} onCategory={toCategory} onAll={() => toCategory('all')} /> : !hotel && <Footer />}
        {apps && <apps.parts.Over />}
      </div>
    </AppsContext.Provider></BusinessProvider>
  );
}

// A shop that is not taking orders: paused in PocketLink Admin, or its plan
// ended more than 30 days ago. No products, no ordering; the customer can still
// reach the shop on WhatsApp (mockup Kvqoukw2tSsNZ2khNRNkSJ, "Closed").
function ShopClosed({ config }) {
  const name = config?.businessName || 'This shop';
  const color = config?.theme?.primary || '#15803d';
  const wa = config?.whatsappNumber ? whatsappLink(config.whatsappNumber, config.businessName, config.waMessage) : null;
  return (
    <div className="min-h-screen bg-[#f8fafc] flex flex-col">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col">
        <div className="h-[150px] relative" style={{ background: color }}>
          <span className="absolute left-5 -bottom-[34px] w-[72px] h-[72px] rounded-[20px] bg-white border-4 border-white shadow-lg flex items-center justify-center overflow-hidden text-3xl font-extrabold" style={{ color }}>
            {config?.logo ? <img src={config.logo} alt="" className="w-full h-full object-contain" /> : (config?.logoEmoji || name.charAt(0).toUpperCase())}
          </span>
        </div>
        <div className="px-5 pt-[46px]">
          <h1 className="text-[22px] font-extrabold text-gray-900 tracking-tight">{name}</h1>
          {config?.tagline && <p className="mt-1 text-sm text-gray-500">{config.tagline}</p>}
        </div>
        <div className="mx-5 mt-6 bg-white border border-gray-200 rounded-[20px] px-5 py-6 text-center flex flex-col items-center gap-2.5">
          <span className="w-14 h-14 rounded-full bg-gray-100 flex items-center justify-center">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
          </span>
          <h2 className="text-xl font-extrabold text-gray-900">Closed for now</h2>
          <p className="text-[14.5px] leading-relaxed text-gray-600">
            This shop isn’t taking orders on this page right now.{wa ? ' You can still message them on WhatsApp.' : ' Please check again later.'}
          </p>
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer"
              className="mt-2 w-full h-[50px] rounded-[14px] bg-[#25d366] text-white text-[15.5px] font-extrabold flex items-center justify-center gap-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13.3 7.9L3 21l1.2-4.5A9 9 0 1 1 21 12z" /></svg>
              Chat on WhatsApp
            </a>
          )}
        </div>
        <div className="mt-auto p-5 text-center text-[12.5px] text-gray-500">
          Powered by <b className="text-emerald-700">PocketLink</b>
        </div>
      </div>
    </div>
  );
}

// Reset scroll to the top on every route change. Without this, navigating from
// a link low on the page (e.g. the demo cards near the footer) keeps the old
// scroll position and drops you at the bottom of the next page.
// A shop with a theme has a long front page: a category or a product opened from
// it, and the way back, keep the place (state.keep).
function ScrollToTop() {
  const { pathname, state } = useLocation();
  const kept = useRef(false);
  useEffect(() => {
    const keep = Boolean(state?.keep); const back = kept.current;
    kept.current = keep;
    if (keep || back) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);
  return null;
}

// ── Retired consumer subdomain ────────────────────────────────────────────────
// The marketplace now lives at the ROOT of the main domain (pocketlink.store).
// The old market.pocketlink.store 301s to the main domain at the edge
// (vercel.json); this client guard is a belt-and-braces fallback so any request
// that still reaches the SPA on that host bounces to the same path on main.
const MAIN_ORIGIN   = 'https://www.pocketlink.store';
const isMarketHost  = typeof window !== 'undefined' && window.location.hostname.startsWith('market.');

// ── Sales CRM ─────────────────────────────────────────────────────────────────
// crm.pocketlink.store renders ONLY the CRM (the edge middleware sends every
// page there to the SPA). The retired Hub at /hub now opens the CRM.
const isCrm = typeof window !== 'undefined' && isCrmHost(window.location.hostname);
// admin.pocketlink.store renders ONLY PocketLink Admin (same edge handling as the CRM).
const isAdmin = typeof window !== 'undefined' && isAdminHost(window.location.hostname);
// studio.pocketlink.store renders ONLY PocketLink Studio. The one other page there is
// one of our own shops inside Studio's frames, wearing the theme being made.
const isStudio = typeof window !== 'undefined' && isStudioHost(window.location.hostname);

function HubMoved() {
  useEffect(() => {
    const onMain = /(^|\.)pocketlink\.store$/.test(window.location.hostname);
    window.location.replace(onMain ? `${CRM_ORIGIN}/` : '/crm/');
  }, []);
  return <PageLoader />;
}

function ToMainSite() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.location.replace(MAIN_ORIGIN + pathname + search);
  }, [pathname, search]);
  return <PageLoader />;
}

// ── A merchant's own domain ───────────────────────────────────────────────────
// The server marked this page (window.__PL_HOST__, see utils/hostMode.js): the
// SPA shows exactly ONE store -- the one the database says owns this domain --
// at /, /p/{id} and /c/{id}. A PocketLink page (the dashboard, terms, an order
// link...) is left for its PocketLink address; anything else is that store's
// "not found". No other store, and no PocketLink page, can render here.
const HOST = hostMode();

function MerchantElsewhere({ slug }) {
  const { pathname, search } = useLocation();
  const target = pocketlinkTarget(pathname, search, slug);
  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);
  return target ? <PageLoader /> : <StoreNotFound />;
}

function MerchantRoutes({ slug }) {
  const shop = <ErrorBoundary><BusinessShell slug={slug} /></ErrorBoundary>;
  return (
    <Routes>
      <Route path="/"                element={shop} />
      <Route path="/p/:productId"    element={shop} />
      <Route path="/c/:categoryId"   element={shop} />
      <Route path="*"                element={<MerchantElsewhere slug={slug} />} />
    </Routes>
  );
}

// A marker that does not check out: show nothing rather than guess.
function DomainUnavailable() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-6 text-center">
      <p className="text-sm text-gray-500 font-medium">This shop could not be loaded. Please try again.</p>
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
    <BrowserRouter>
      <ScrollToTop />
      {!inStudio && <Analytics />}
      <ErrorBoundary>
        <Suspense fallback={<PageLoader />}>
          {HOST.mode === 'merchant' ? (
            <MerchantRoutes slug={HOST.slug} />
          ) : HOST.mode === 'invalid' ? (
            <DomainUnavailable />
          ) : isCrm ? (
            <Routes>
              <Route path="/*" element={<CrmApp base="" />} />
            </Routes>
          ) : isAdmin ? (
            <Routes>
              <Route path="/*" element={<AdminApp base="" />} />
            </Routes>
          ) : isStudio ? (
            <Routes>
              {inStudio && <Route path="/:businessSlug" element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />}
              {inStudio && <Route path="/:businessSlug/p/:productId" element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />}
              {inStudio && <Route path="/:businessSlug/c/:categoryId" element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />}
              {!inStudio && <Route path="/*" element={<StudioApp base="" />} />}
            </Routes>
          ) : isMarketHost ? (
            <Routes>
              <Route path="*" element={<ToMainSite />} />
            </Routes>
          ) : (
          <>
          <SiteTags />
          <Routes>
            <Route path="/"                      element={<GoToWebsite />} />
            <Route path="/marketplace"           element={<Marketplace />} />
            <Route path="/explore"               element={<Marketplace />} />
            <Route path="/start"                 element={<Start />} />
            <Route path="/plans"                 element={<Plans />} />
            <Route path="/checkout/:plan"        element={<Checkout />} />
            <Route path="/onboarding"            element={<Onboarding />} />
            <Route path="/terms"                 element={<Terms />} />
            <Route path="/privacy"               element={<Privacy />} />
            <Route path="/data-deletion"         element={<DataDeletion />} />
            {/* Both routes render the buyer's order page. /confirm is the link
                inside the WhatsApp order message (it confirms, then shows the
                page); /order is the same page, read-only. */}
            <Route path="/confirm/:token"        element={<OrderTracking />} />
            <Route path="/order/:token"          element={<OrderTracking />} />
            {/* "Complete my order" in the automatic WhatsApp cart reminder. */}
            <Route path="/cart/:token"           element={<CartRestore />} />
            {/* "Shop now" in a WhatsApp offer (counts opens and orders). */}
            <Route path="/o/:token"              element={<OfferLink />} />
            <Route path="/review/:token"         element={<ReviewInvite />} />
            {/* A restaurant table's bill (the guest gets the link once paid). */}
            <Route path="/bill/:token"           element={<DineBill />} />
            {/* Service shops: a customer's booking, a price asked for, and one team member's work list. */}
            <Route path="/booking/:token"        element={<ErrorBoundary><BookingPage /></ErrorBoundary>} />
            <Route path="/quote/:token"          element={<ErrorBoundary><QuotePage /></ErrorBoundary>} />
            <Route path="/stay/:token"           element={<ErrorBoundary><StayPage /></ErrorBoundary>} />
            <Route path="/work/:key"             element={<ErrorBoundary><WorkPage /></ErrorBoundary>} />
            {/* The Sales CRM (crm.pocketlink.store). /crm/* on the main site
                serves it too, for preview builds; the old Hub sends people there. */}
            <Route path="/crm/*"                 element={<CrmApp base="/crm" />} />
            <Route path="/admin/*"              element={<AdminApp base="/admin" />} />
            <Route path="/admin/studio/*"       element={<StudioApp base="/admin/studio" />} />
            <Route path="/hub"                   element={<HubMoved />} />
            <Route path="/console"               element={<Console />} />
            {/* Sample shops. Same element on all three, so the cart stays when a product opens. */}
            <Route path="/demo/:demoSlug/p/:productId"  element={<ErrorBoundary><DemoShell /></ErrorBoundary>} />
            <Route path="/demo/:demoSlug/c/:categoryId" element={<ErrorBoundary><DemoShell /></ErrorBoundary>} />
            <Route path="/demo/:demoSlug"        element={<ErrorBoundary><DemoShell /></ErrorBoundary>} />
            <Route path="/:businessSlug/manage"  element={<ErrorBoundary><ManageStore /></ErrorBoundary>} />
            {/* Restaurants: the NFC card / QR on a table opens /{slug}/t/{table}-{code};
                the kitchen tablet opens /{slug}/kitchen (kitchen PIN); each waiter's
                phone opens /{slug}/waiter (their own PIN). */}
            <Route path="/:businessSlug/t/:tableKey" element={<ErrorBoundary><TablePage /></ErrorBoundary>} />
            <Route path="/:businessSlug/kitchen" element={<ErrorBoundary><KitchenPage /></ErrorBoundary>} />
            <Route path="/:businessSlug/waiter" element={<ErrorBoundary><WaiterPage /></ErrorBoundary>} />
            {/* Hotels: front desk, housekeeping, spa and activities, each with their own PIN. */}
            <Route path="/:businessSlug/team" element={<ErrorBoundary><TeamPage /></ErrorBoundary>} />
            {/* Product page — same BusinessShell element so the store + cart stay
                mounted (the detail opens as a view inside it, driven by :productId). */}
            <Route path="/:businessSlug/p/:productId" element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />
            {/* Category link — /{slug}/c/{categoryId}. Same store page, opened with
                one category already selected, so a seller can share "just the
                masalas" to a broadcast, an Instagram bio, or a printed QR. */}
            <Route path="/:businessSlug/c/:categoryId" element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />
            <Route path="/:businessSlug"         element={<ErrorBoundary><BusinessShell /></ErrorBoundary>} />
            <Route path="*"                      element={<NotFound />} />
          </Routes>
          </>
          )}
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
    </I18nProvider>
  );
}
