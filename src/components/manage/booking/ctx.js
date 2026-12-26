// What every booking screen of the dashboard shares (set by BookingArea).
import { createContext, useContext } from 'react';

export const BookCtx = createContext(null);
export const useBook = () => useContext(BookCtx);
