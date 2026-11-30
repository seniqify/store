import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, useParams, useLocation } from 'react-router-dom';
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

// ── Code-split heavy pages — loaded only when first visited ──────────────────
const Landing    = lazy(() => import('./pages/Landing'));
const Start      = lazy(() => import('./pages/Start'));
const Plans      = lazy(() => import('./pages/Plans'));
const Checkout   = lazy(() => import('./pages/Checkout'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const ManageStore = lazy(() => import('./pages/ManageStore'));
const Marketplace = lazy(() => import('./pages/Marketplace'));
const CrmApp     = lazy(() => import('./crm/CrmApp'));
const AdminApp   = lazy(() => import('./admin/AdminApp'));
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
const DineBill    = lazy(() => import('./pages/DineBill'));
const NotFound   = lazy(() => import('./pages/NotFound'));
const StoreNotFound = lazy(() => import('./pages/StoreNotFound'));

function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" />
    </div>
  );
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

  // Strip the slug so Footer doesn't show a "Manage Store" link for demo stores
  const demoConfig = { ...config, slug: null };

  return (
    <BusinessProvider config={demoConfig}>
      <ThemeApplier />
      {/* Demo ribbon */}
      <div className="w-full bg-amber-500 text-white text-center text-xs font-bold py-1.5 px-4 z-[60] relative">
        👁️ Demo page — <a href="/start" className="underline underline-offset-2">create your own free page →</a>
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
  const darkStore = config?.theme?.mode === 'dark';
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
      logStoreView(businessSlug);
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
        logStoreView(cfg.slug);   // count this visit (deduped per device/day)
      } else {
        setNotFound(true);
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [businessSlug]);

  if (loading)  return <LoadingScreen />;
  if (notFound || config?.adminStatus === 'deleted') return slug ? <StoreNotFound /> : <NotFound slug={businessSlug} />;
  if (config?.adminStatus === 'paused') return <ShopClosed name={config.businessName} />;

  return (
    <BusinessProvider config={config}>
      <ThemeApplier />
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

// A shop paused in PocketLink Admin: no products, no ordering, just a note.
function ShopClosed({ name }) {
  return (
    <div className="min-h-screen bg-white flex flex-col items-center justify-center px-4 py-16 text-center">
      <h1 className="text-2xl font-extrabold text-gray-900 mb-2 tracking-tight">{name || 'This shop'} is closed for now</h1>
      <p className="text-gray-500 text-sm leading-relaxed max-w-sm">Ordering is paused. Please check again later.</p>
    </div>
  );
}

// Reset scroll to the top on every route change. Without this, navigating from
// a link low on the page (e.g. the demo cards near the footer) keeps the old
// scroll position and drops you at the bottom of the next page.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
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
      <Analytics />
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
          ) : isMarketHost ? (
            <Routes>
              <Route path="*" element={<ToMainSite />} />
            </Routes>
          ) : (
          <Routes>
            <Route path="/"                      element={<Landing />} />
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
            {/* The Sales CRM (crm.pocketlink.store). /crm/* on the main site
                serves it too, for preview builds; the old Hub sends people there. */}
            <Route path="/crm/*"                 element={<CrmApp base="/crm" />} />
            <Route path="/admin/*"              element={<AdminApp base="/admin" />} />
            <Route path="/hub"                   element={<HubMoved />} />
            <Route path="/console"               element={<Console />} />
            <Route path="/demo/:demoSlug"        element={<ErrorBoundary><DemoShell /></ErrorBoundary>} />
            <Route path="/:businessSlug/manage"  element={<ErrorBoundary><ManageStore /></ErrorBoundary>} />
            {/* Restaurants: the NFC card / QR on a table opens /{slug}/t/{table}-{code};
                the kitchen tablet opens /{slug}/kitchen (kitchen PIN). */}
            <Route path="/:businessSlug/t/:tableKey" element={<ErrorBoundary><TablePage /></ErrorBoundary>} />
            <Route path="/:businessSlug/kitchen" element={<ErrorBoundary><KitchenPage /></ErrorBoundary>} />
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
          )}
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
    </I18nProvider>
  );
}
