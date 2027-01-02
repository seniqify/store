import { Fragment, useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShoppingCart, MessageCircle, Check, Star, Share2, ChevronDown, ArrowLeft, X, Search } from 'lucide-react';
import ProductGrid from '../components/product/ProductGrid';
import ProductDetail from '../components/product/ProductDetail';
import CategoryCircles from '../components/product/CategoryCircles';
import { useScrollLock } from '../hooks/useScrollLock';
import CartSidebar from '../components/cart/CartSidebar';
import CheckoutSheet from '../components/cart/CheckoutSheet';
import CartSummary from '../components/cart/CartSummary';
import CustomerDetailsForm, { INITIAL_CUSTOMER_DETAILS } from '../components/form/CustomerDetailsForm';
import StoreTabBar from '../components/layout/StoreTabBar';
import StoreSearchBar from '../components/store/StoreSearchBar';
import HeroBanner from '../components/store/HeroBanner';
import StoreSaleBanner from '../components/store/StoreSaleBanner';
import RestaurantMenu, { OrderModes, ModeNote } from '../components/store/RestaurantMenu';
import { restaurantModes, defaultMode } from '../utils/dine';
import { withOff } from '../utils/dineFlow';
import { dineOff } from '../utils/dineService';
import { GUEST_FONT, catName, dishAbout, dishName, fontHref, shopLangs } from '../utils/menuText';
import { useCart } from '../hooks/useCart';
import { useBusinessConfig, useRefreshShop } from '../contexts/BusinessContext';
import { whatsappLink } from '../utils/theme';
import { calcCartTotals, formatINR, discountPercent } from '../utils/currency';
import { isVerified, effectivePlan, hasFeature } from '../utils/planLimits';
import { pinColors } from '../utils/pinGate';
import { resolveSelection, buildCartItem } from '../utils/variants';
import { fetchReviews, reviewStats } from '../utils/reviewService';
import { fetchProductSales, proofFor } from '../utils/salesService';
import { applyOffersToProducts, isOfferLive, applyCartOffers } from '../utils/offers';
import { initMetaPixel, pixelTrack } from '../utils/metaPixel';
import { resolveCategory, categoryLinkId } from '../../api/_categoryLink.js';
import { shopPath } from '../utils/storeUrls';
import { onlineOnly } from '../utils/codChoice';
import { shopOffers } from '../../shared/plan-stage.mjs';
import { takeRestoreIntent, restoreCartLines, syncCart, syncNote } from '../utils/cartRestore';
import { isSoldOut, lineLimit, openOption } from '../utils/stockCount';
import { lowest } from '../looks/looks.mjs';
import { inStudio } from '../utils/tryOn.js';
import { useShopApps } from '../apps/context.js';
import { useOwnPage } from '../looks/useOwnPage.js';

/**
 * Home — the main storefront page.
 *
 * All business data (products, categories, hero, theme) comes from
 * BusinessContext via useBusinessConfig(). No hardcoded business data here.
 *
 * Layout:
 *   Hero → Trust strip → [ProductGrid + OrderForm] | [Sticky cart] → Footer
 */
export default function Home({ externalCartOpen, onExternalCartClose, onCartCountChange, dress = null, externalAskOpen = false, onExternalAskClose }) {
  const [cartOpen,        setCartOpen]        = useState(false);
  const [checkoutOpen,    setCheckoutOpen]    = useState(false);
  const [askOpen,         setAskOpen]         = useState(false);   // mobile search/AI overlay
  const [catsOpen,        setCatsOpen]        = useState(false);   // mobile category picker
  const [localCategory, setLocalCategory] = useState("all");   // only while a product view is open (the URL then holds the product)
  const [customerDetails, setCustomerDetails] = useState(INITIAL_CUSTOMER_DETAILS);
  useScrollLock(askOpen);
  useScrollLock(catsOpen);

  const {
    cart,
    itemCount,
    addToCart,
    increaseQty,
    decreaseQty,
    setQty,
    removeItem,
    clearCart,
    replaceCart,
  } = useCart();

  // Business config from context — changes when the route changes
  const config = useBusinessConfig();
  const apps = useShopApps();   // widgets of the App store, or null
  const refreshShop = useRefreshShop();
  const { products: allProducts, categories, features, businessName, tagline, whatsappNumber, promoText, theme, logo, logoEmoji, coverImage } = config;

  // Product page: /{slug}/p/{id} keeps this same store page mounted (so the cart
  // survives) and opens the product as a full-screen view over the grid.
  // Category link: /{slug}/c/{categoryId} opens the same page with one category
  // already selected.
  const { productId, categoryId } = useParams();
  const navigate = useNavigate();

  const primary     = theme?.primary ?? '#0d9488';
  const primaryDark = theme?.primaryDark ?? '#0f766e';
  const freeAbove   = config.cart?.freeShippingAbove ?? 0;
  const premium     = theme?.mode === 'dark';   // Premium Dark storefront → redesigned cards + product page
  // A theme from the App store draws the top, the sections and the list's frame
  // (src/looks). The products, cart, checkout and product page below stay these.
  const look        = dress?.look ?? null;
  const keep        = look ? { state: { keep: true } } : {};
  const [under, setUnder] = useState(null);   // "₹199 and below", picked in a theme's budget tiles

  // Food stores read better with menu vocabulary ("Browse menu", "7 dishes").
  const isRestaurant = config.businessType === 'restaurant';
  // What the kitchen marked sold out for today cannot be ordered here either.
  const [offToday, setOffToday] = useState([]);
  useEffect(() => {
    if (!isRestaurant || !config.slug) return undefined;
    let alive = true;
    dineOff(config.slug).then((ids) => { if (alive) setOffToday(ids); });
    return () => { alive = false; };
  }, [isRestaurant, config.slug]);
  // Restaurants: dine-in (order from the table card), takeaway (no address) or
  // delivery. The choice sets the checkout's pickup / delivery.
  const modes = isRestaurant ? restaurantModes(config) : [];
  // The shop colour 20% darker (readable under white text), from the colour itself.
  const menuColor = pinColors(primary, '#c2410c').button;
  const [mode, setModeState] = useState(() => defaultMode(modes));
  const setMode = (m) => {
    setModeState(m);
    setCustomerDetails((d) => ({ ...d, fulfillment: m === 'takeaway' ? 'pickup' : 'delivery' }));
  };
  // Dine-in (founder, 2026-12-11): guests order from their table's or room's own
  // link (NFC card / QR), which tells the staff where the order came from. The main
  // page shows the menu and how to order; it never sends a dine-in order through
  // the delivery checkout.
  const dineIn = isRestaurant && mode === 'dinein';
  // What is on the bar bill (alcohol) is only for guests at a table or in a room.
  const products = withOff(dineIn ? allProducts : (allProducts || []).filter((p) => !p?.bar), offToday);
  const [dineHint, setDineHint] = useState(false);
  // The menu in the guest's language: the same choice as on the table page, kept
  // on this phone. English until the guest picks one.
  const langs = isRestaurant ? shopLangs(config) : ['en'];
  const [pickedLang, setPickedLang] = useState(() => { try { return JSON.parse(localStorage.getItem('pl_dine_lang')); } catch { return null; } });
  const lang = langs.includes(pickedLang) ? pickedLang : langs.includes('en') ? 'en' : langs[0];
  const pickLang = (c) => { setPickedLang(c); try { localStorage.setItem('pl_dine_lang', JSON.stringify(c)); } catch { /* private mode */ } };
  useEffect(() => {
    const id = `pl-font-${lang}`;
    if (lang === 'en' || document.getElementById(id)) return;
    document.head.appendChild(Object.assign(document.createElement('link'), { id, rel: 'stylesheet', href: fontHref(lang) }));
  }, [lang]);
  const menuFont = lang === 'en' ? undefined : { fontFamily: GUEST_FONT };
  const catalogWord  = isRestaurant ? 'menu'   : 'products';
  const itemsWord    = isRestaurant ? 'dishes' : 'products';
  const itemsEmoji   = isRestaurant ? '🍽️'    : '🛍️';

  // Scheduled sales (Premium): bake live sale prices into the products customers
  // see + add to cart, and surface a live sale banner with countdown.
  const offers       = shopOffers(config);   // none while the plan is limited
  const liveOffers   = offers.filter((o) => isOfferLive(o));
  const saleProducts = applyOffersToProducts(products, offers);
  // "Buy X Get Y free" sales: the cart's free units become their own ₹0 lines.
  // pricedCart drives every total and the order; the cart itself stays what the
  // customer added, so + and − behave as they always have.
  const deal       = applyCartOffers(cart, offers, saleProducts);
  const pricedCart = deal.lines;
  const addFree    = (id, n) => { const line = cart.find((i) => i.id === id); if (line) setLineQty(id, line.qty + n); };

  // Never more in the cart than the shop has (of the product, or of that size).
  const [cartNote, setCartNote] = useState('');
  useEffect(() => {
    if (!cartNote) return undefined;
    const t = setTimeout(() => setCartNote(''), 4000);
    return () => clearTimeout(t);
  }, [cartNote]);
  const limitOf = (line) => lineLimit(saleProducts, cart, line);
  const sayLimit = (line, max) => setCartNote(max > 0 ? `Only ${max} left${line.variant ? ` of ${line.name} (${line.variant})` : ` of ${line.name}`}` : `No more ${line.name} left`);
  function setLineQty(id, qty) {
    const line = cart.find((i) => i.id === id);
    const max = line ? limitOf(line) : null;
    if (max !== null && qty > max) { sayLimit(line, max); setQty(id, Math.max(max, 1)); return; }
    setQty(id, qty);
  }
  const moreOf = (id) => {
    const line = cart.find((i) => i.id === id);
    const max = line ? limitOf(line) : null;
    if (max !== null && line.qty >= max) { sayLimit(line, max); return; }
    increaseQty(id);
  };

  // The shop's settings arrived again (a newer copy on load, or because checkout
  // opened): the cart takes today's prices, and nothing that is finished stays in it.
  const syncedConfig = useRef(config);
  useEffect(() => {
    if (syncedConfig.current === config) return;
    syncedConfig.current = config;
    const r = syncCart(saleProducts, cart);
    if (!r.changed) return;
    replaceCart(r.cart);
    const note = syncNote(r);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (note) setCartNote(note);
    // Only when the settings change, never on a cart change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  // Arrived from a WhatsApp cart reminder (/cart/<token>): refill the cart with
  // what this customer left behind — rebuilt from today's catalogue and prices,
  // leaving out anything no longer available — and open it.
  useEffect(() => {
    const items = takeRestoreIntent(config.slug);
    if (!items) return;
    const { lines } = restoreCartLines(saleProducts, items);
    for (const { line, qty } of lines) addToCart(line, qty);
    // One-time, on arrival from the link — not a render loop.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (lines.length) setCartOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.slug]);

  // The product to show full-screen (sale price applied), or null for the grid.
  // PocketLink Studio opens one of them while the page of a product is being designed: the one chosen there, or a good one.
  const [sample, setSample] = useState(false);
  const detailProduct = productId && !sample ? saleProducts.find((p) => String(p.id) === String(productId))
    : inStudio && sample ? saleProducts.find((p) => String(p.id) === sample) || saleProducts.find((p) => p.image && !isSoldOut(p) && p.variants?.options?.length > 1) || saleProducts.find((p) => p.image) || null : null;
  // The page of a product: one the shop bought on its own, else the one its theme brings, else the ordinary one (below).
  const bought = useOwnPage(config, look); const pageLook = bought?.look || look; const pageParts = bought?.parts || (pageLook?.pp ? dress.parts : null);
  const OwnProduct = detailProduct && pageParts?.OwnProduct; const PageBox = bought?.Wrap || Fragment;

  // AI "Ask" / product search — kept inline on desktop, but on mobile it opens
  // from the bottom-nav "Ask" tab so the hero space goes back to the products.
  const aiAskEnabled = Boolean(config.slug) && hasFeature(effectivePlan(config), 'aiEmployee');
  const searchable   = products.length > 0 || aiAskEnabled;

  // Parse promo text for the offer ribbon
  const promoEmoji = promoText
    ? (promoText.match(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}]+/u)?.[0] ?? null)
    : null;
  const promoWithoutEmoji = promoText
    ? promoText.replace(/^[\p{Emoji_Presentation}\p{Extended_Pictographic}]+\s*/u, '').trim()
    : '';
  const promoParts   = promoWithoutEmoji.split(/\s*[·•\-–]\s*/);
  const promoHeading = promoParts[0] ?? '';
  const promoSubtext = promoParts[1] ?? null;

  const waLink      = whatsappLink(whatsappNumber, businessName, config.waMessage);
  // A restaurant takeaway has no delivery charge (the checkout drops it too).
  const takeaway    = isRestaurant && mode === 'takeaway';
  const { total }   = calcCartTotals(pricedCart, takeaway || dineIn ? { ...config.cart, shippingCharge: 0 } : config.cart);

  // Slim trust ribbon — the store's own signals, as small pills.
  const trustPills = [
    isVerified(effectivePlan(config)) ? '✓ Verified shop' : null,
    ...(features || []).slice(0, 2).map((f) => `${f.emoji || '•'} ${f.title}`),
    config.delivery?.mode !== 'pickup' ? (onlineOnly(config.payments) ? '💳 Pay online' : '💵 COD available') : null,
  ].filter(Boolean);

  // Real per-product sales (units sold, this-week demand), keyed by product name.
  // Fetched once per store (cached) by the effect further down; null until then.
  const [salesMap, setSalesMap] = useState(null);

  // "Most loved" bestseller rail — ranked by REAL units sold when we have sales
  // data, so it's true popularity, not just the owner's order. Falls back to the
  // owner's first-8 order until the sales aggregate resolves (or if none exist).
  // Never one that is sold out: its Add button could not be used.
  const mostLoved = (() => {
    const toSell = saleProducts.filter((p) => !isSoldOut(p));
    if (salesMap && salesMap.size) {
      const ranked = toSell
        .map((p) => ({ p, sold: salesMap.get(p.name)?.sold || 0 }))
        .filter((x) => x.sold > 0)
        .sort((a, b) => b.sold - a.sold)
        .map((x) => x.p);
      if (ranked.length >= 4) return ranked.slice(0, 8);
    }
    return toSell.slice(0, 8);
  })();

  // Primary hero action: send shoppers into the catalog (browse → cart → checkout,
  // a recorded order) instead of straight to a WhatsApp chat that leaves no order.
  const scrollToProducts = () =>
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Pick a category from the mobile Categories sheet → filter, close, jump to grid.
  // The URL is the source of truth for the selected category, so a shared
  // /{slug}/c/{id} link lands on it, Back works, and the address bar always
  // holds a link worth copying. An unknown or deleted id falls back to showing
  // everything rather than an empty shop — a link printed on a leaflet outlives
  // the category it pointed at.
  // Resolved by readable slug OR original id, so a link written before the
  // category was renamed still lands on it (see api/_categoryLink.js).
  const urlCategory = categoryId ? (resolveCategory(categories, categoryId)?.id || 'all') : 'all';
  const activeCategory = productId ? localCategory : urlCategory;

  const selectCategory = (id) => {
    setCatsOpen(false);
    if (productId) { setLocalCategory(id); scrollToProducts(); return; }
    const cat = (categories || []).find((c) => c.id === id);
    const to = id === 'all' ? shopPath(config) : shopPath(config, { categoryId: categoryLinkId(cat) });
    // replace: true — browsing categories must not stack history entries
    // between the shop and wherever the shopper came from.
    if ((config.slug || config.demoPath) && to !== window.location.pathname) navigate(to, { replace: true, ...keep });
    setLocalCategory(id);
    scrollToProducts();
  };

  const openProduct = (id) => { setSample(false); const go = () => navigate(shopPath(config, { productId: id }), keep); if (pageParts?.glide && !inStudio) pageParts.glide(go); else go(); };

  // What this customer looked at, for a theme that shows it again. It stays on their phone.
  const seenId = look && detailProduct ? detailProduct.id : null; const noteSeen = dress?.parts.noteSeen;
  useEffect(() => { if (seenId !== null) noteSeen?.(config.slug, seenId); }, [seenId, noteSeen, config.slug]);

  // A theme's front page is long: a link to one category lands on its products.
  const landed = useRef(false);
  useEffect(() => {
    if (!look || landed.current) return;
    landed.current = true;
    if (categoryId) setTimeout(() => document.getElementById('products')?.scrollIntoView({ behavior: 'instant', block: 'start' }), 80);
  }, [look, categoryId]);

  // ── Hero social proof: approved-review aggregate → ★ pill next to the name ──
  const [heroRating, setHeroRating] = useState(null);
  useEffect(() => {
    if (!config.slug) return;
    let alive = true;
    fetchReviews(config.slug).then((r) => { if (alive) setHeroRating(reviewStats(r)); });
    return () => { alive = false; };
  }, [config.slug]);

  // ── Real sales → social-proof badges + a genuinely-ranked bestseller rail ──
  // One cached RPC per store (off the render path); cards enhance in when it lands.
  useEffect(() => {
    if (!config.slug) return;
    let alive = true;
    fetchProductSales(config.slug).then((m) => { if (alive) setSalesMap(m); });
    return () => { alive = false; };
  }, [config.slug]);

  // Share the store like a profile — native share sheet where available,
  // clipboard fallback on desktop.
  const [shareCopied, setShareCopied] = useState(false);
  async function shareStore() {
    const url = window.location.href.split('?')[0];
    if (navigator.share) {
      try { await navigator.share({ title: businessName, text: `Order from ${businessName} on WhatsApp`, url }); } catch { /* dismissed */ }
    } else {
      navigator.clipboard?.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }
  }

  // ── SEO: update document title + meta tags for this store ────────────────
  const prevTitle = useRef(document.title);
  useEffect(() => {
    const title = `${businessName} — Order via WhatsApp`;
    document.title = title;

    const setMeta = (name, content, prop = false) => {
      const sel = prop ? `meta[property="${name}"]` : `meta[name="${name}"]`;
      let el = document.querySelector(sel);
      if (!el) {
        el = document.createElement('meta');
        prop ? el.setAttribute('property', name) : el.setAttribute('name', name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const desc = `Browse ${businessName}'s ${itemsWord} and place orders instantly via WhatsApp. ${products.length} ${itemsWord} available.`;
    setMeta('description', desc);
    setMeta('og:title',       title,        true);
    setMeta('og:description', desc,         true);
    setMeta('og:type',        'website',    true);
    setMeta('twitter:card',   'summary');
    setMeta('twitter:title',  title);

    return () => {
      document.title = prevTitle.current;
    };
  }, [businessName, products.length]);

  // ── Sync badge count ──────────────────────────────────────────────────────
  useEffect(() => {
    onCartCountChange?.(itemCount);
  }, [itemCount, onCartCountChange]);

  // ── PocketLink Studio opens the cart while it is being designed ───────────
  const away = useRef(null);
  useEffect(() => { away.current = () => { setSample(false); if (productId) navigate(shopPath(config), keep); }; });
  useEffect(() => {
    if (!inStudio) return undefined;
    const show = (e) => setCartOpen(Boolean(e.detail));
    const see = (e) => { if (e.detail) setSample(e.detail); else away.current(); };
    window.addEventListener('pl-cart', show); window.addEventListener('pl-product', see);
    return () => { window.removeEventListener('pl-cart', show); window.removeEventListener('pl-product', see); };
  }, []);

  // ── Header cart button → open sidebar ────────────────────────────────────
  useEffect(() => {
    if (externalCartOpen) {
      setCartOpen(true);
      onExternalCartClose?.();
    }
  }, [externalCartOpen, onExternalCartClose]);

  // ── A theme's own search button → the search screen ──────────────────────
  useEffect(() => {
    if (!externalAskOpen) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAskOpen(true);
    onExternalAskClose?.();
  }, [externalAskOpen, onExternalAskClose]);

  // Load the store's Meta Pixel (paid plans) so their Facebook/Instagram ads can
  // track conversions: the pixel the owner added and, when different, the one
  // their PocketLink ads optimise on. A store with neither clears the last store's.
  useEffect(() => {
    initMetaPixel(config && hasFeature(effectivePlan(config), 'metaPixel') ? [config.metaPixelId, config.meta?.pixelId] : []);
  }, [config?.metaPixelId, config?.meta?.pixelId, config?.plan]);

  // Add to cart + report it to the store's Meta Pixel (no-op without a pixel).
  function handleAddToCart(item, qty = 1) {
    const max = limitOf(item);
    const have = cart.find((i) => i.id === item.id)?.qty || 0;
    if (max !== null && have + qty > max) {
      sayLimit(item, max);
      if (have >= max) return;
      qty = max - have;
    }
    addToCart(item, qty);
    pixelTrack('AddToCart', {
      content_name: item?.name,
      content_ids:  item?.id != null ? [String(item.id)] : undefined,
      content_type: 'product',
      value:        (Number(item?.price) || 0) * (qty || 1),
      currency:     'INR',
    });
  }

  // ── "Place Order" → close cart, open the checkout sheet ──────────────────
  function handleCheckout() {
    if (dineIn) {
      // Dine-in never uses the delivery checkout: dine-in orders come from the table / room link.
      setCartOpen(false);
      setDineHint(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    pixelTrack('InitiateCheckout', { value: total, currency: 'INR', num_items: itemCount });
    // Prices and stock may have changed since this page was opened. Not awaited:
    // the form opens at once and the cart updates under it if anything did.
    void refreshShop();
    setCartOpen(false);
    setCheckoutOpen(true);
  }

  const grid = (
    <ProductGrid
      products={under ? saleProducts.filter((p) => lowest(p) <= under) : saleProducts}
      categories={categories}
      cart={cart}
      onAddToCart={handleAddToCart}
      onIncrease={moreOf}
      onDecrease={decreaseQty}
      onSetQty={setLineQty}
      onOpenDetail={openProduct}
      activeCategory={activeCategory}
      onCategoryChange={selectCategory}
      categoryRailClassName="hidden"   /* category nav now lives in the pills above */
      showSearch={false}   /* the hero StoreSearchBar above already searches */
      salesMap={salesMap}  /* real social proof on each card */
      premium={premium || Boolean(look)}
      showUnit={Boolean(look?.unit)}
    />
  );
  const saleBanner = liveOffers.length > 0 ? <StoreSaleBanner offers={liveOffers} primary={primary} primaryDark={primaryDark} /> : null;
  const forLook = look || pageParts ? {
    config, look: look || pageLook, products: saleProducts, mostLoved, salesMap, cart, waLink, active: activeCategory, max: under,
    add: handleAddToCart, inc: moreOf, dec: decreaseQty, setQty: setLineQty, open: openProduct, category: selectCategory, toProducts: scrollToProducts,
    under: (n) => { setUnder(n); if (n) { if (activeCategory !== 'all') selectCategory('all'); else scrollToProducts(); } },
  } : null;

  const basket = {
    cart, deal, onAddFree: addFree, isOpen: cartOpen, onClose: () => setCartOpen(false), onIncrease: moreOf, onDecrease: decreaseQty, onRemove: removeItem,
    onSetQty: setLineQty, limitOf, onCheckout: handleCheckout, pickup: takeaway || dineIn,
  };

  return (
    <div className={look ? 'min-h-screen bg-[#f8fafc] w-full lg:pb-0' : `min-h-screen bg-[#f8fafc] w-full overflow-x-hidden lg:pb-0 ${itemCount > 0 ? 'pb-32' : 'pb-16'}`}>
      {look ? (
        <>
          <dress.parts.LookTop s={forLook} sale={saleBanner} />
          {apps?.parts.Above && <apps.parts.Above />}
          <dress.parts.LookProducts s={forLook}>{grid}</dress.parts.LookProducts>
          <dress.parts.LookAfter s={forLook} />
          {dress.parts.LookOver && <dress.parts.LookOver s={forLook} />}
        </>
      ) : (<>

      {/* ── Store hero: cover image OR branded gradient + personal-brand card ── */}
      <header className="relative w-full">
        <div className="relative w-full h-40 sm:h-52 overflow-hidden">
          {coverImage ? (
            <img src={coverImage} alt={businessName} className="w-full h-full object-cover" />
          ) : (
            <HeroBanner style={config.theme?.banner} primary={primary} primaryDark={primaryDark} />
          )}
          {/* darken the bottom so the overlay text stays legible on any cover */}
          <div className="absolute inset-0"
               style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.68) 0%, rgba(0,0,0,0.04) 60%)' }} />
          {/* Share — floats on the banner like a profile action */}
          <button type="button" onClick={shareStore} aria-label="Share this store"
            className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/90 backdrop-blur
                       border border-white/60 text-gray-600 flex items-center justify-center shadow-md active:scale-95">
            {shareCopied ? <Check size={15} className="text-emerald-600" /> : <Share2 size={15} />}
          </button>
          {/* Overlay: live-offer ribbon + one-line tagline (identity lives in the sticky header) */}
          <div className="absolute inset-x-0 bottom-0 max-w-7xl mx-auto px-4 sm:px-6 pb-3.5 sm:pb-5">
            {promoHeading && (
              <span className="inline-block text-[11px] font-extrabold text-gray-900 bg-white/95 px-2.5 py-1 rounded-full mb-2 shadow-sm">
                {promoEmoji ?? '🎉'} {promoHeading}
              </span>
            )}
            {(tagline || config.category) && (
              <p className="text-white font-bold text-[15px] sm:text-xl leading-snug max-w-[24rem] drop-shadow-md line-clamp-2"
                 style={{ fontFamily: "'Poppins', system-ui, sans-serif" }}>
                {tagline || `${config.category}${config.city ? ` · ${config.city}` : ''}`}
              </p>
            )}
          </div>
        </div>

      </header>

      {/* ── Shop controls: search + category pills + trust ribbon, right under
             the cover so products are one tap away. ─────────────────────────── */}
      <div className="max-w-7xl mx-auto px-3 sm:px-4 mt-3.5 space-y-3">
        {/* Search — mobile opens the Ask/search overlay; desktop uses the inline
            StoreSearchBar rendered just below. */}
        {searchable && (
          <button type="button" onClick={() => setAskOpen(true)}
            className="lg:hidden w-full flex items-center gap-2.5 bg-white border border-gray-200 rounded-2xl px-4 py-3
                       text-sm text-gray-400 shadow-sm active:scale-[0.99] transition">
            <Search size={17} className="text-gray-400 flex-shrink-0" />
            {aiAskEnabled ? `Ask anything, or search ${itemsWord}…` : `Search ${itemsWord}…`}
          </button>
        )}

        {/* Category pills */}
        {categories.length > 1 && (
          <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-3 px-3 pb-0.5">
            {categories.map((c) => {
              const on = activeCategory === c.id;
              return (
                <button key={c.id} type="button" onClick={() => selectCategory(c.id)}
                  className={[
                    'flex-shrink-0 inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-2 rounded-full border transition active:scale-95',
                    on ? 'bg-brand text-white border-brand shadow-sm' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300',
                  ].join(' ')}>
                  {c.id !== 'all' && c.emoji ? <span className="text-sm leading-none">{c.emoji}</span> : null}
                  {c.id === 'all' ? 'All' : catName(c, lang)}
                </button>
              );
            })}
          </div>
        )}

        {/* Trust strip — one clean scrolling line (dot-separated), not boxed
            pills that wrap awkwardly. */}
        {trustPills.length > 0 && (
          <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-hide -mx-3 px-3
                          text-[11.5px] font-semibold text-gray-500">
            {trustPills.map((t, i) => (
              <span key={t} className="flex items-center gap-2.5 flex-shrink-0 whitespace-nowrap">
                {i > 0 && <span className="w-1 h-1 rounded-full bg-gray-300" aria-hidden />}
                <span>{t}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Scroll hint (desktop) — a gently bouncing cue that the catalog is below */}
      {products.length > 0 && (
        <div className="hidden lg:flex justify-center mt-1">
          <button type="button" onClick={scrollToProducts} aria-label="Scroll down to products"
            className="flex flex-col items-center gap-0.5 text-gray-400 hover:text-gray-600 transition-colors">
            <span className="text-[10.5px] font-bold uppercase tracking-wider">Scroll to shop</span>
            <ChevronDown size={18} className="motion-safe:animate-bounce" style={{ color: primary }} />
          </button>
        </div>
      )}

      {/* Search / AI ask — inline on desktop; on mobile it opens from the Ask tab
          (below), so the hero space goes back to the products. */}
      {searchable && (
        <div className="hidden lg:block">
          <StoreSearchBar
            products={saleProducts}
            primary={primary}
            onAddToCart={handleAddToCart}
            slug={config.slug}
            businessName={businessName}
            waLink={waLink}
            aiEnabled={aiAskEnabled}
            referrals={config.localReferrals !== false}
            onOpenProduct={(id) => navigate(shopPath(config, { productId: id }))}
          />
        </div>
      )}

      {/* ── Sale banner (live scheduled sale) → else static promo ribbon ───── */}
      {saleBanner ?? (promoText ? (
        <div className="w-full px-3 sm:px-4 mt-4">
          <div className="max-w-7xl mx-auto relative overflow-hidden rounded-2xl shadow-sm"
               style={{ background: `linear-gradient(135deg, ${primary}, ${primaryDark})` }}>
            <div className="absolute inset-0"
                 style={{ opacity: 0.18, backgroundImage: 'radial-gradient(#fff 1px, transparent 1px)', backgroundSize: '14px 14px' }} />
            <div className="relative flex items-center gap-3 px-4 py-3">
              <span className="text-2xl flex-shrink-0 drop-shadow-sm">{promoEmoji ?? '🎉'}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-sm text-white leading-tight">{promoHeading}</p>
                {promoSubtext && <p className="text-xs text-white/80 mt-0.5 leading-snug">{promoSubtext}</p>}
              </div>
              <button
                onClick={() => document.getElementById('products')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="flex-shrink-0 text-xs font-bold px-3.5 py-2 rounded-lg bg-white transition-all active:scale-95 shadow-sm"
                style={{ color: primaryDark }}>
                Shop now →
              </button>
            </div>
          </div>
        </div>
      ) : null)}

      {/* Feature badges now live under the store name in the hero (see above). */}

      {/* ── Main content ──────────────────────────────────────────────────── */}
      <div id="products" className="w-full max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-8 overflow-hidden">
        <div className="flex flex-col lg:flex-row gap-6 xl:gap-8 items-start w-full">

          {/* ── Left: Products + Order form ─────────────────────────────── */}
          <div className="w-full lg:flex-1 min-w-0 overflow-hidden space-y-6">

            {/* ── "Most loved" bestseller rail — instant social proof + a fast
                   path to popular items, above the full grid. ────────────────── */}
            {/* ── Restaurants: dine-in / takeaway / delivery, then the menu list ── */}
            {isRestaurant && (
              <div className="space-y-2.5" lang={lang} style={menuFont}>
                <OrderModes modes={modes} mode={mode} onMode={setMode} primary={menuColor} lang={lang} />
                <ModeNote mode={mode} primary={menuColor} hint={dineIn && dineHint} lang={lang} />
              </div>
            )}

            {!isRestaurant && mostLoved.length > 3 && activeCategory === 'all' && (
              <section>
                <h2 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5 mb-2.5">
                  ⭐ Most loved
                </h2>
                <div className="flex gap-3 overflow-x-auto scrollbar-hide -mx-3 px-3 pb-1">
                  {mostLoved.map((p) => {
                    // Resolve the SAME default selection ProductCard shows (first
                    // price-variant option + first of each extra). Reading p.price
                    // directly showed the base price here while the grid showed the
                    // default variant's price — same product, two prices.
                    // A finished size is never the one shown here.
                    const pick   = openOption(p);
                    const sel    = resolveSelection(p, pick, []);
                    const img    = sel.image || (Array.isArray(p.images) ? p.images[0] : null);
                    const hasMrp = Number(sel.mrp) > Number(sel.price);
                    const rp     = salesMap ? proofFor(salesMap.get(p.name)) : null;
                    return (
                      <div key={p.id} className="flex-shrink-0 w-[146px] bg-white border border-gray-100 rounded-2xl overflow-hidden shadow-sm">
                        <button type="button" onClick={() => navigate(shopPath(config, { productId: p.id }))} className="block w-full text-left">
                          <div className="h-28 bg-gray-50 relative">
                            {img
                              ? <img src={img} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                              : <div className="w-full h-full flex items-center justify-center text-2xl">{itemsEmoji}</div>}
                            {hasMrp && (
                              <span className="absolute top-1.5 left-1.5 text-[9px] font-extrabold text-white bg-brand px-1.5 py-0.5 rounded">
                                {discountPercent(sel.price, sel.mrp)}% OFF
                              </span>
                            )}
                          </div>
                          <div className="px-2.5 pt-2">
                            <p className="text-xs font-semibold text-gray-800 leading-tight line-clamp-2 h-8">{p.name}</p>
                            <div className="flex items-baseline gap-1.5 mt-1">
                              <span className="text-sm font-extrabold text-gray-900 tabular-nums">{formatINR(sel.price)}</span>
                              {hasMrp && <span className="text-[10px] text-gray-400 line-through tabular-nums">{formatINR(sel.mrp)}</span>}
                            </div>
                            {rp && (
                              <span className={[
                                'inline-flex items-center gap-1 text-[10px] font-bold leading-none mt-1',
                                rp.hot ? 'text-orange-600' : 'text-gray-500',
                              ].join(' ')}>
                                {rp.hot ? '🔥' : '📈'} {rp.text}
                              </span>
                            )}
                          </div>
                        </button>
                        <div className="px-2.5 pb-2.5">
                          <button type="button" onClick={() => handleAddToCart(buildCartItem(p, pick, []))}
                            className="mt-2 w-full py-1.5 rounded-lg border border-brand text-brand bg-brand/5
                                       text-[11px] font-extrabold active:scale-95 transition hover:bg-brand/10">
                            ＋ Add
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {isRestaurant ? (
              <div lang={lang} style={menuFont}>
              <RestaurantMenu
                lang={lang}
                langs={langs}
                onLang={pickLang}
                products={saleProducts}
                categories={categories}
                activeCategory={activeCategory}
                cart={cart}
                onAdd={handleAddToCart}
                onIncrease={moreOf}
                onDecrease={decreaseQty}
                onOpenDetail={(id) => navigate(shopPath(config, { productId: id }))}
                readOnly={dineIn}
                primary={menuColor}
              />
              </div>
            ) : (<>
            {apps?.parts.Above && <apps.parts.Above />}
            {/* Shop all heading */}
            {products.length > 0 && (
              <h2 className="text-base font-extrabold text-gray-900 -mb-2">
                Shop all <span className="text-gray-400 font-bold">· {products.length} {itemsWord}</span>
              </h2>
            )}

            {grid}
            </>)}

          </div>

          {/* ── Right: Sticky cart (desktop only) ───────────────────────── */}
          <aside className="hidden lg:block w-72 xl:w-80 flex-shrink-0">
            <div className="sticky top-24">
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">

                {/* Cart header */}
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-gray-100">
                  <div className="flex items-center gap-2">
                    <ShoppingCart size={15} className="text-brand" />
                    <span className="font-bold text-gray-900 text-sm">Your Cart</span>
                  </div>
                  {itemCount > 0 && (
                    <span className="text-xs bg-brand/10 text-brand-dark font-semibold px-2 py-0.5 rounded-full">
                      {itemCount} {itemCount === 1 ? 'item' : 'items'}
                    </span>
                  )}
                </div>

                {/* Empty state */}
                {itemCount === 0 && (
                  <div className="px-4 py-8 text-center">
                    <p className="text-2xl mb-2">🛒</p>
                    <p className="text-sm font-semibold text-gray-700 mb-1">Cart is empty</p>
                    <p className="text-xs text-gray-400">Add products to get started</p>
                  </div>
                )}

                {/* Items + summary */}
                {itemCount > 0 && (
                  <>
                    <div className="overflow-y-auto max-h-60 px-4 py-3 space-y-3">
                      {pricedCart.map((item) => (
                        <div key={`${item.id}${item.free ? '#free' : ''}`} className="flex items-start gap-2.5">
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-10 h-10 rounded-lg object-cover bg-gray-100 flex-shrink-0"
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-gray-800 truncate leading-tight">
                              {item.name}
                            </p>
                            {(item.variant || item.size) && (
                              <p className="text-[11px] text-gray-400 truncate">{item.variant || item.size}</p>
                            )}
                            <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
                              {item.free ? <span className="font-bold text-orange-700">🎁 {item.gift ? 'Free gift' : 'Free'} × {item.qty}</span> : <>{formatINR(item.price)} × {item.qty}</>}
                            </p>
                          </div>
                          <p className="text-xs font-bold text-brand-dark tabular-nums flex-shrink-0 pt-0.5">
                            {item.free ? <span className="text-orange-700">FREE</span> : formatINR(item.price * item.qty)}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-gray-100 px-4 pb-4 pt-3">
                      <CartSummary
                        cart={pricedCart}
                        compact
                        onCheckout={handleCheckout}
                        ctaLabel="Place Order"
                        pickup={takeaway || dineIn}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
      </>)}

      {/* ── Mobile Ask / search overlay — opened from the bottom-nav Ask tab ── */}
      {searchable && askOpen && (
        <div className={[look ? '' : 'lg:hidden', 'fixed inset-0 z-[70] bg-[#f8fafc] flex flex-col'].join(' ')}>
          <div className="flex items-center gap-2 px-3 py-3 bg-white border-b border-gray-100 flex-shrink-0">
            <button type="button" onClick={() => setAskOpen(false)} aria-label="Close"
              className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition-colors">
              <ArrowLeft size={20} />
            </button>
            <span className="text-sm font-bold text-gray-800">
              {aiAskEnabled ? 'Ask anything' : `Search ${itemsWord}`}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto pb-10">
            <StoreSearchBar
              products={saleProducts}
              primary={primary}
              onAddToCart={handleAddToCart}
              slug={config.slug}
              businessName={businessName}
              waLink={waLink}
              aiEnabled={aiAskEnabled}
              referrals={config.localReferrals !== false}
              onOpenProduct={(id) => { setAskOpen(false); openProduct(id); }}
            />
          </div>
        </div>
      )}

      {/* ── Mobile Categories sheet — opened from the bottom-nav Categories tab ── */}
      {catsOpen && categories.length > 1 && (
        <div className="lg:hidden fixed inset-0 z-[70] flex flex-col justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setCatsOpen(false)} />
          <div className="relative bg-white rounded-t-3xl max-h-[80vh] overflow-y-auto shadow-2xl pb-8 animate-in fade-in duration-200">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 sticky top-0 bg-white z-10">
              <p className="text-base font-extrabold text-gray-900">Shop by category</p>
              <button type="button" onClick={() => setCatsOpen(false)} aria-label="Close"
                className="p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 transition-colors">
                <X size={20} />
              </button>
            </div>
            <div className="px-4 pt-2">
              <CategoryCircles categories={categories} products={saleProducts} selected={activeCategory} onChange={selectCategory} wrap />
            </div>
          </div>
        </div>
      )}

      {/* ── Product page (full-screen, shares this store's cart) ─────────────
          Driven by /{slug}/p/{id}; renders over the grid so the cart persists. */}
      {OwnProduct ? (
        <PageBox {...(bought && !look ? { look: pageLook } : {})}><OwnProduct
          key={detailProduct.id}
          product={detailProduct} look={pageLook} s={{ ...forLook, look: pageLook }} config={config} rating={heroRating} itemCount={itemCount}
          onClose={() => away.current()}
          onAddToCart={handleAddToCart}
          onViewCart={() => { away.current(); setCartOpen(true); }}
        /></PageBox>
      ) : bought?.waiting && detailProduct ? (
        <div className="fixed inset-0 z-[60]" style={{ background: theme?.mode === 'dark' ? '#121614' : '#ffffff' }} />
      ) : detailProduct && (
        <ProductDetail
          product={detailProduct}
          shown={isRestaurant && lang !== 'en' ? { name: dishName(detailProduct, lang), about: dishAbout(detailProduct, lang) } : null}
          rating={heroRating}
          itemCount={itemCount}
          onClose={() => away.current()}
          onAddToCart={handleAddToCart}
          onViewCart={() => { away.current(); setCartOpen(true); }}
          premium={premium}
          config={config}
        />
      )}

      {/* ── Cart Sidebar: the theme's own when it brings one ─────────────── */}
      {look?.ct ? <dress.parts.OwnCart {...basket} {...forLook} /> : <CartSidebar {...basket} {...(inStudio && look && !cart.length ? { cart: dress.parts.sampleCart?.(saleProducts) || cart, deal: null } : {})} />}

      {/* ── Checkout Sheet (order form) ──────────────────────────────────── */}
      <CheckoutSheet
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        onBack={() => { setCheckoutOpen(false); setCartOpen(true); }}
      >
        <CustomerDetailsForm formData={customerDetails} onChange={setCustomerDetails} cart={pricedCart} onOrderPlaced={clearCart} />
      </CheckoutSheet>

      {/* A short word about the cart: only 2 left, a price changed */}
      {cartNote && (
        <div role="status" className="fixed left-1/2 -translate-x-1/2 top-3 z-[90] w-max max-w-[92vw] px-4 py-2.5 rounded-xl bg-gray-900 text-white text-[13px] font-semibold text-center shadow-xl">
          {cartNote}
        </div>
      )}

      {/* ── Mobile bottom bar ───────────────────────────────────────────── */}
      <StoreTabBar
        itemCount={itemCount}
        cartTotal={total}
        onCartClick={() => setCartOpen(true)}
        onAskClick={searchable ? () => setAskOpen(true) : undefined}
        askLabel={aiAskEnabled ? 'Ask' : 'Search'}
        onCategoriesClick={categories.length > 1 ? () => setCatsOpen(true) : undefined}
        categoriesTarget="products"
      />
    </div>
  );
}

// Small rounded trust chip used in the store hero — tinted with the store's
// brand colour (bg-brand/* reads the per-store theme CSS vars).
function Chip({ children }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-600
                     bg-brand/5 border border-brand/15 rounded-full px-2.5 py-1 whitespace-nowrap">
      {children}
    </span>
  );
}
