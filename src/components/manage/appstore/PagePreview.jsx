import { useEffect, useMemo, useState } from 'react';
import { bestPhotos } from '../../../apps/start.mjs';
import { dressed } from '../../../looks/looks.mjs';
import { loadParts } from '../../../looks/useLook.js';
import { applyOffersToProducts } from '../../../utils/offers';
import { isSoldOut } from '../../../utils/stockCount';
import { shopOffers } from '../../../../shared/plan-stage.mjs';
import { card, none } from './kit';
import { Small } from './ThemePreview';

/**
 * The page of one of the shop's own products in a design from the App store
 * (src/looks/pages.mjs), drawn small, in the theme the shop wears. Nothing in it can
 * be pressed, and no reviews are asked for: a design has to be good without them.
 */
export default function PagePreview({ id, config, worn = null, width = 390, height = 640, className = '' }) {
  const [parts, setParts] = useState(null);
  useEffect(() => { let alive = true; loadParts('product').then((m) => { if (alive) setParts(m); }, none); return () => { alive = false; }; }, []);
  const look = useMemo(() => (parts ? parts.withPage(worn || parts.plainLook(config), id, !worn) : null), [parts, worn, config, id]);
  const all = useMemo(() => ({ ...(look ? dressed(config, look) : config), slug: '', products: applyOffersToProducts(config.products || [], shopOffers(config)) }), [config, look]);
  const product = bestPhotos(all);
  if (!look || !product) return <div aria-hidden="true" className={`bg-gray-100 ${className}`} style={{ aspectRatio: `${width} / ${height}` }} />;
  const s = { config: all, look, products: all.products, mostLoved: all.products.filter((p) => !isSoldOut(p)).slice(0, 8), salesMap: null, cart: [], waLink: '#', active: 'all', max: null, add: none, inc: none, dec: none, setQty: none, open: none, category: none, toProducts: none, under: none };
  return <Small look={look} width={width} height={height} className={className}><parts.OwnProduct product={product} look={look} s={s} config={all} still onClose={none} onAddToCart={none} onViewCart={none} /></Small>;
}

/** The same on a computer and a phone, one over the other: for the page of the design itself. */
export function PagePictures({ id, config, worn, wide, className = '' }) {
  return (
    <div className={`${card} p-2 sm:p-4 !bg-gray-100 ${className}`}>
      {wide ? (
        <div className="relative pb-10">
          <PagePreview id={id} config={config} worn={worn} width={1280} height={900} className="rounded-xl shadow-sm w-[88%]" />
          <PagePreview id={id} config={config} worn={worn} height={760} className="!absolute right-0 bottom-0 w-[28%] rounded-[18px] shadow-xl border-4 border-white" />
        </div>
      ) : <PagePreview id={id} config={config} worn={worn} height={480} className="rounded-xl" />}
    </div>
  );
}
