import { useEffect, useRef, useState } from 'react';
import { discountPercent } from '../../utils/currency';
import { variantExtrasOf, resolveSelection, buildCartItem } from '../../utils/variants';
import { isSoldOut, lowStockText, openOption } from '../../utils/stockCount';
import { pixelTrack } from '../../utils/metaPixel';
import { fetchProductReviews, reviewStats } from '../../utils/reviewService';

/**
 * What the page of a product knows and does: the size that is chosen, its price and
 * photos, the reviews, adding to the cart, sharing. The ordinary page
 * (ProductDetail.jsx) and a page designed in PocketLink Studio (looks/OwnProduct.jsx)
 * both use it, so a product is sold the same way on both.
 */
export function useProduct({ product, config = {}, onAddToCart }) {
  // Report the product view to the store's Meta Pixel (no-op without a pixel).
  useEffect(() => {
    pixelTrack('ViewContent', {
      content_name: product?.name,
      content_ids:  product?.id != null ? [String(product.id)] : undefined,
      content_type: 'product',
      value:        Number(product?.price) || 0,
      currency:     'INR',
    });
    // Once for each product, not again when its price is read anew.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  // Reviews of THIS product. They can only be written from a delivered order's
  // review link, so every one is a verified purchase.
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!config?.slug || product?.id == null) { setReviews([]); return undefined; }
    fetchProductReviews(config.slug, product.id).then((r) => { if (alive) setReviews(r); });
    return () => { alive = false; };
  }, [config?.slug, product?.id]);

  const variants    = product.variants;
  const hasVariants = !!(variants && variants.options && variants.options.length);
  const extras      = variantExtrasOf(product);
  const hasOptions  = hasVariants || extras.length > 0;

  // The size the customer tapped, while it can be bought; else the first that can.
  const [tapped, setSelVariant] = useState(null);
  const selVariant = openOption(product, tapped);
  const [selExtras,  setSelExtras]  = useState(extras.map((g) => g.options.find((o) => o.name)?.name));
  const [added,  setAdded]  = useState(false);
  const [shared, setShared] = useState(false);

  const { price, mrp, image } = resolveSelection(product, selVariant, selExtras);

  // Gallery = the selected image (follows a variant photo) + the main image + any
  // extra photos, de-duped. Swipeable; the active dot tracks the scroll position.
  const gallery = [...new Set([image, product.image, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean))];
  const [imgIdx, setImgIdx] = useState(0);
  const galleryRef = useRef(null);
  const onGalleryScroll = () => {
    const el = galleryRef.current;
    if (el && el.clientWidth) setImgIdx(Math.round(el.scrollLeft / el.clientWidth));
  };

  const outOfStock = isSoldOut(product);

  function handleAdd() {
    if (outOfStock) return;
    onAddToCart(hasOptions ? buildCartItem(product, selVariant, selExtras) : product, 1);
    setAdded(true);
    setTimeout(() => setAdded(false), 1500);
  }

  async function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) { await navigator.share({ title: product.name, url }); return; }
    } catch { /* user cancelled — fall through to copy */ }
    try { await navigator.clipboard.writeText(url); setShared(true); setTimeout(() => setShared(false), 1800); } catch { /* ignore */ }
  }

  return {
    reviews, rating: reviewStats(reviews),
    variants, hasVariants, extras, selVariant, setSelVariant, selExtras,
    pickExtra: (i, name) => setSelExtras((prev) => prev.map((x, k) => (k === i ? name : x))),
    price, mrp, off: discountPercent(price, mrp), saving: mrp && mrp > price ? mrp - price : 0,
    outOfStock, lowText: outOfStock ? '' : lowStockText(product, selVariant),
    attrs: Array.isArray(product.attributes) ? product.attributes.filter((a) => a && a.value) : [],
    gallery, imgIdx, galleryRef, onGalleryScroll, added, shared, handleAdd, handleShare,
  };
}
