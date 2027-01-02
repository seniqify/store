import { X, ShoppingBag, PackageOpen } from 'lucide-react';
import CartItem from './CartItem';
import CartSummary from './CartSummary';
import { formatINR } from '../../utils/currency';
import { useScrollLock } from '../../hooks/useScrollLock';
import { nudgeText } from '../../utils/cartWords';
import { inStudio } from '../../utils/tryOn.js';

/** PocketLink Studio: a click on a part of this cart makes it the theme's own, with that part chosen. */
const part = (k) => (inStudio ? { 'data-st': `ct?${k}` } : null);

/**
 * CartSidebar
 * ───────────────────────────────────────────────────────────────────────────
 * Full-height sliding panel (right edge).
 *
 * Structure:
 *   ┌─ Header ──────────────────────────────── [×] ─┐
 *   │  "Your Cart  (3 items)"                        │
 *   ├────────────────────────────────────────────────┤
 *   │  Scrollable CartItem list                      │  flex-1, overflow-y-auto
 *   ├────────────────────────────────────────────────┤
 *   │  CartSummary (grand total + CTA)               │  sticky bottom
 *   └────────────────────────────────────────────────┘
 *
 * All totals are delegated to CartSummary — this component owns only
 * layout and item list rendering.
 *
 * Props:
 *   cart        CartItem[]
 *   isOpen      boolean
 *   onClose     () => void
 *   onIncrease  (id) => void
 *   onDecrease  (id) => void
 *   onRemove    (id) => void
 *   onCheckout  () => void
 */
export default function CartSidebar({
  cart,
  deal = null,          // applyCartOffers(): free units, gifts, the "add 1 more" nudge
  onAddFree,
  isOpen,
  onClose,
  onIncrease,
  onDecrease,
  onRemove,
  onSetQty,
  limitOf,
  onCheckout,
  pickup = false,       // restaurant takeaway: no delivery charge in the summary
  ctaLabel,             // e.g. 'Send to kitchen' for dine-in (2026-12-11)
}) {
  useScrollLock(isOpen);
  const itemCount = cart.reduce((s, i) => s + i.qty, 0);

  return (
    <>
      {/* ── Backdrop (mobile) ─────────────────────────────────────────── */}
      <div
        onClick={onClose}
        aria-hidden="true"
        className={[
          // z-[55]/panel z-[60] sit ABOVE the mobile StoreTabBar (z-50) so the
          // cart fully covers it and its "Proceed to Checkout" button is tappable.
          'fixed inset-0 bg-black/40 backdrop-blur-sm z-[55] transition-opacity duration-300',
          'lg:hidden',
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      />

      {/* ── Sliding panel ─────────────────────────────────────────────── */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Shopping cart"
        className={[
          'fixed top-0 right-0 z-[60]',
          'h-[100dvh] w-full sm:w-[26rem]',
          'bg-white sm:rounded-l-3xl',
          'flex flex-col overflow-hidden',
          'transition-transform duration-300 ease-in-out',
          isOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full',   // closed, its shadow would still fall on the page
        ].join(' ')}
      >

        {/* ── Header ──────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 flex-shrink-0" {...part('head')}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-brand/10 rounded-xl flex items-center justify-center">
              <ShoppingBag size={18} className="text-brand" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-gray-900 leading-none tracking-tight">
                Your Cart
              </h2>
              <p className="text-xs text-gray-400 font-medium leading-none mt-1">
                {itemCount > 0
                  ? <span className="text-brand-dark">{itemCount} {itemCount === 1 ? 'item' : 'items'}</span>
                  : 'No items yet'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close cart"
            className="p-2 rounded-xl hover:bg-gray-100 text-gray-400
                       hover:text-gray-700 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* ── Item list ───────────────────────────────────────────────── */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5" {...part('lines')}>
          {cart.length === 0 ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center h-full py-16 text-center">
              <div className="w-24 h-24 bg-gradient-to-br from-brand/10 to-brand/5 rounded-3xl flex items-center justify-center mb-5">
                <PackageOpen size={40} className="text-brand/50" />
              </div>
              <p className="font-bold text-gray-800 text-base mb-1">
                Your cart is empty
              </p>
              <p className="text-sm text-gray-400 max-w-[210px] leading-relaxed">
                Browse products and add your favourites to get started.
              </p>
              <button
                onClick={onClose}
                className="mt-6 inline-flex items-center gap-1.5 bg-brand hover:bg-brand-dark
                           text-white text-sm font-bold px-5 py-2.5 rounded-xl
                           transition-colors active:scale-[0.98] shadow-sm"
              >
                Start Shopping
              </button>
            </div>
          ) : (
            <>
            {cart.map((item) => (
              <CartItem
                key={item.id}
                item={item}
                free={deal?.freeByLine?.[item.id] || 0}
                max={limitOf ? limitOf(item) : null}
                onIncrease={onIncrease}
                onDecrease={onDecrease}
                onRemove={onRemove}
                onSetQty={onSetQty}
              />
            ))}
            {(deal?.gifts || []).map((g) => (
              <div key={`gift-${g.id}`} className="py-4 border-b border-gray-100 last:border-0 flex items-center gap-3">
                {g.image
                  ? <img src={g.image} alt="" className="w-14 h-14 rounded-xl object-cover bg-gray-100 flex-shrink-0" />
                  : <span className="w-14 h-14 rounded-xl bg-orange-50 grid place-items-center text-xl flex-shrink-0">🎁</span>}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 truncate">{g.name}</p>
                  <p className="text-xs font-bold text-orange-700 mt-0.5">🎁 Free gift × {g.qty} · {g.offerName}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="block text-base font-extrabold text-orange-700">FREE</span>
                  <s className="block text-xs text-gray-400 tabular-nums">{formatINR(g.mrp * g.qty)}</s>
                </div>
              </div>
            ))}
            {deal?.nudge && (
              <div className="my-3 rounded-xl border border-dashed border-orange-300 bg-orange-50 px-3 py-2.5 flex items-center gap-2 text-[13px] font-semibold text-orange-900">
                <span className="flex-1 min-w-0">🎁 {nudgeText(deal.nudge)}</span>
                {deal.nudge.lineId != null && onAddFree && (
                  <button type="button" onClick={() => onAddFree(deal.nudge.lineId, deal.nudge.add)}
                    className="flex-shrink-0 h-8 px-3 rounded-lg bg-orange-600 text-white text-xs font-extrabold active:scale-95">
                    {deal.nudge.kind === 'gift' ? 'Add' : deal.nudge.add === 1 ? 'Add free one' : `Add ${deal.nudge.add}`}
                  </button>
                )}
              </div>
            )}
            </>
          )}
        </div>

        {/* ── Summary + CTA (only when cart has items) ────────────────── */}
        {cart.length > 0 && (
          <div className="border-t border-gray-100 px-5 py-5 flex-shrink-0 bg-white" {...part('sum')}>
            <CartSummary
              cart={deal ? deal.lines : cart}
              onCheckout={onCheckout}
              pickup={pickup}
              ctaLabel={ctaLabel}
            />
            <button
              onClick={onClose}
              className="mt-2.5 w-full py-2.5 rounded-xl border border-gray-200 text-gray-600
                         text-sm font-semibold hover:bg-gray-50 transition-colors active:scale-[0.99]"
            >
              ＋ Keep shopping
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
