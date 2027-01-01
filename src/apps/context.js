import { createContext, useContext } from 'react';

/** What a shop's page gets from the App store: { set, parts, config }, or null for a shop that has nothing from it. */
export const AppsContext = createContext(null);
export const useShopApps = () => useContext(AppsContext);
