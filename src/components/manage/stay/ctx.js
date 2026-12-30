// What every hotel screen of the dashboard shares (set by StayArea).
import { createContext, useContext } from 'react';

export const StayCtx = createContext(null);
export const useDesk = () => useContext(StayCtx);
export const num = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
/** For whom something is booked, { b, name, phone }, as the database wants it; null while it is not complete. */
export const whoArgs = (v) => (v.b && v.b !== 'new' ? { b: v.b } : v.b === 'new' && v.name.trim().length > 1 && (!v.phone || /^[6-9]\d{9}$/.test(v.phone)) ? { name: v.name.trim(), phone: v.phone } : null);
