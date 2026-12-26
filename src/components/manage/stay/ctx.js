// What every hotel screen of the dashboard shares (set by StayArea).
import { createContext, useContext } from 'react';

export const StayCtx = createContext(null);
export const useDesk = () => useContext(StayCtx);
export const num = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
