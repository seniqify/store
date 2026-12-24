import { createContext, useContext } from 'react';

/**
 * BusinessContext
 * ─────────────────────────────────────────────────────────────────────────────
 * Provides the active business config to the entire component tree.
 *
 * The context value is the full business config object — same shape as
 * BUSINESS_CONFIG in src/config/businessConfig.js.
 *
 * Usage:
 *   // In any component inside <BusinessProvider>:
 *   const config = useBusinessConfig();
 *   const { name, theme, products, cart } = config;
 */

export const BusinessContext = createContext(null);
// Reads the shop's settings again and shows them (prices, stock); see useRefreshShop.
const RefreshContext = createContext(async () => null);

/**
 * Wraps a business storefront with its config.
 * Render this once per route — BusinessShell in App.jsx does this.
 */
export function BusinessProvider({ config, refresh, children }) {
  const page = <BusinessContext.Provider value={config}>{children}</BusinessContext.Provider>;
  return refresh ? <RefreshContext.Provider value={refresh}>{page}</RefreshContext.Provider> : page;
}

/**
 * Hook: a function that loads the shop's settings again and applies them to the
 * page that is open. Checkout calls it so the prices and stock are today's
 * ({ unpaid: true } once the customer has an order waiting to be paid).
 * Resolves with the settings, or null when they could not be read.
 */
// eslint-disable-next-line react-refresh/only-export-components
export const useRefreshShop = () => useContext(RefreshContext);

/**
 * Hook — read the active business config from context.
 * Throws a clear error if called outside of a <BusinessProvider>.
 */
export function useBusinessConfig() {
  const config = useContext(BusinessContext);
  if (!config) {
    throw new Error(
      'useBusinessConfig() called outside of <BusinessProvider>.\n' +
      'Make sure the component is rendered inside a BusinessShell route.'
    );
  }
  return config;
}
