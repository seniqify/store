// The dashboard of a service shop that takes bookings: Home, Bookings, Calendar,
// Payments, Services, Team, Booking rules, and who is due again (above Customers).
// Approved mockup BSpJX275KfnnkhHrVUZ8CD, 26 December 2026.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { atIndia, bookingRules, brandVars, firstName, todayIndia } from '../../../utils/booking';
import { Btn, Spinner } from '../../booking/parts';
import { BookCtx } from './ctx';
import BookingHome from './BookingHome';
import BookingsTab from './BookingsTab';
import CalendarTab from './CalendarTab';
import MoneyTab from './MoneyTab';
import ServicesTab from './ServicesTab';
import TeamTab from './TeamTab';
import RulesTab from './RulesTab';
import DueCards from './DueCards';
import { AddSheet, MoveSheet } from './BookingSheets';

const SCREENS = { home: BookingHome, bookings: BookingsTab, calendar: CalendarTab, payments: MoneyTab, products: ServicesTab, team: TeamTab, rules: RulesTab, customers: DueCards };

/**
 * `book` is useBookings; `seed` ({ q, n }) is text handed over by the dashboard's
 * search; `top` shows above Home (setup, install, alerts cards).
 */
export default function BookingArea({ tab, book, slug, pin, config, themeColor, wide, locked = false, pageUrl, seed = null, openId = null, onGoTab, onSaveWith, saveStatus, saveError, top = null, below = null }) {
  const [open, setOpen] = useState(null);             // the booking shown
  const [filter, setFilter] = useState('all');
  const [day, setDay] = useState(todayIndia());
  const [sheet, setSheet] = useState(null);           // { k: 'add' | 'move', ... }
  const [note, setNote] = useState(null);             // { text, bad }
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  useEffect(() => { if (!note) return undefined; const id = setTimeout(() => setNote(null), note.bad ? 7000 : 3500); return () => clearTimeout(id); }, [note]);
  // An alert was tapped: show that booking.
  const [gave, setGave] = useState(null);
  if (openId && openId !== gave) { setGave(openId); setOpen(openId.id); setFilter('all'); }

  // The search box handed over some text: look in every booking.
  const [asked, setAsked] = useState(null);
  if (tab === 'bookings' && seed?.q && seed !== asked) { setAsked(seed); setFilter('all'); setOpen(null); }
  // Coming back to Bookings later shows the list, not the last one opened.
  const [was, setWas] = useState(tab);
  if (tab !== was) { setWas(tab); if (was === 'bookings') setOpen(null); }

  const say = useCallback((text, bad = false) => setNote({ text, bad }), []);
  /** Run an action; say what happened. Resolves to false when it did not work. */
  const run = useCallback(async (fn, okText) => {
    try { const x = await fn(); if (okText) say(okText); return x || true; } catch (e) { say(e.message, true); return false; }
  }, [say]);

  const rules = useMemo(() => bookingRules(config), [config]);
  const vars = useMemo(() => brandVars(themeColor, config.theme?.primaryDark), [themeColor, config.theme?.primaryDark]);
  const ctx = {
    slug, pin, config, rules, vars, wide, locked, book, board: book.board, say, run, pageUrl, saveStatus, saveError, onSaveWith,
    today: atIndia(now).d, now, shopName: config.businessName || '', services: config.products || [],
    open, setOpen, filter, setFilter, day, setDay, setSheet, seed, go: onGoTab,
    show: (id) => { setOpen(id); setFilter('all'); onGoTab('bookings'); },
    worker: (id) => book.board?.team.find((w) => w.id === id) || null,
    act: (b, action, p, okText) => run(() => book.set(b.id, action, p), okText),
    first: firstName,
  };
  const Screen = SCREENS[tab];
  // Services and the rules are the shop's own settings: they open without the board.
  const ready = book.board || tab === 'products' || tab === 'rules';
  return (
    <BookCtx.Provider value={ctx}>
      <div style={vars} className="text-gray-900">
        {tab === 'home' ? top : null}
        {ready ? <Screen /> : tab === 'customers' ? null : book.error
          ? <div className="rounded-2xl bg-white border border-gray-200 p-6 text-center"><p className="text-[15px] text-gray-800">{book.error}</p><Btn kind="line" size="sm" className="mt-3" onClick={book.reload}>Try again</Btn></div>
          : <Spinner />}
        {below}
        {sheet?.k === 'add' ? <AddSheet at={sheet} onClose={() => setSheet(null)} /> : null}
        {sheet?.k === 'move' ? <MoveSheet id={sheet.id} onClose={() => setSheet(null)} /> : null}
        {note ? createPortal(
          <div role={note.bad ? 'alert' : 'status'} className={`fixed inset-x-0 bottom-[84px] lg:bottom-6 ${note.bad ? 'z-[80]' : 'z-40'} flex justify-center px-4 pointer-events-none`}>
            <p className={`max-w-md rounded-xl px-4 py-3 text-[14.5px] font-semibold text-white shadow-xl ${note.bad ? 'bg-red-700' : 'bg-gray-900'}`}>{note.text}</p>
          </div>, document.body) : null}
      </div>
    </BookCtx.Provider>
  );
}
