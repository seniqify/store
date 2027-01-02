import { inStudio, TRY_APP } from '../utils/tryOn.js';
import { shopSort } from '../utils/shopSort.js';

/** A design for the page of a product (looks/pages.mjs) is a widget too, but it needs the parts of a theme, not those of the widgets. */
export const isPage = (id) => String(id || '').startsWith('page-');
/** The one this shop shows: the one being tried, else the one put on last; '' for none. */
export function pageOn(config) {
  if (!config || inStudio || shopSort(config) !== 'product') return '';
  if (isPage(TRY_APP?.id)) return TRY_APP.id;
  return Object.entries(config.apps || {}).filter(([id, a]) => isPage(id) && a?.on === true).sort(([, a], [, b]) => (Number(b.at) || 0) - (Number(a.at) || 0))[0]?.[0] || '';
}
