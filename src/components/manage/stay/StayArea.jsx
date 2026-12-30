// The front desk of a hotel, lodge or resort (a restaurant shop with rooms): today,
// the rooms, the calendar, the guest register, housekeeping, the spa, activities,
// the staff, prices and set-up. In Manage, and on the phones of the staff
// (pages/TeamPage.jsx), who see only the screens of their work.
// Approved mockups 9d8d849e-4b4f-45e1-b001-ba41aebbd4a1 (26 December 2026) and
// 0cdc1e42-572a-4854-a074-64ea43ed9d05 (30 December 2026).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { brandVars, waTo } from '../../../utils/booking';
import { hotelAddress, hotelMap, stayMessage, stayRules, stayVars } from '../../../utils/stay';
import { serviceRules } from '../../../utils/resort';
import { alertWords } from '../../../utils/tableAlerts';
import { Btn, Spinner } from '../../booking/parts';
import { StayCtx } from './ctx';
import DeskTab from './DeskTab';
import RoomsTab from './RoomsTab';
import TapeTab from './TapeTab';
import GuestsTab from './GuestsTab';
import SetupTab from './SetupTab';
import HouseTab, { WorkSheet } from './HouseTab';
import SpaTab, { ServSheet, SpaBookSheet } from './SpaTab';
import ActTab, { ActBookSheet, ActListSheet, ActStopSheet } from './ActTab';
import StaffTab from './StaffTab';
import { CheckOutSheet, PaperSheet } from './BillSheets';
import { AddSheet, DoneSheet, RoomSheet } from './DeskSheets';
import { BookingSheet, CancelSheet, ChargeSheet, CheckInSheet, DatesSheet, EditSheet, MoneySheet, MoveSheet } from './BookingSheets';

const SCREENS = { desk: DeskTab, rooms: RoomsTab, roomcal: TapeTab, guests: GuestsTab, house: HouseTab, spa: SpaTab, act: ActTab, staff: StaffTab, prices: SetupTab, stay: SetupTab };
// These open without the board: a housekeeper never gets it, and set-up is there before the first booking.
const ALONE = new Set(['house', 'spa', 'act', 'staff', 'prices', 'stay']);
const SHEETS = { bk: BookingSheet, in: CheckInSheet, out: CheckOutSheet, money: MoneySheet, charge: ChargeSheet, dates: DatesSheet, move: MoveSheet, edit: EditSheet, cancel: CancelSheet, done: DoneSheet, paper: PaperSheet };
// Windows of the services, which are not about one booking.
const WORK = { work: WorkSheet, serv: ServSheet, spanew: SpaBookSheet, actnew: ActBookSheet, actstop: ActStopSheet, actlist: ActListSheet };
const OWNER = { role: 'owner', name: 'Owner' };

/**
 * `stay` is useStay, `services` useTeam; `seed` ({ q, n }) text from the search box; `food` the alerts of the
 * rooms from Kitchen and tables; `part` the part of the set-up to open. `can(tab)`: may this person open it?
 */
export default function StayArea({ tab, part = '', stay, services, can = () => true, slug, pin, config, themeColor, wide, locked = false, pageUrl, food, seed = null, openId = null, onGoTab, onSaveWith, saveStatus, saveError, below = null }) {
  const [sheet, setSheet] = useState(null);           // { k, id, ... }
  const [only, setOnly] = useState('');               // the kind of room shown on the board
  const [note, setNote] = useState(null);             // { text, bad }
  useEffect(() => { if (!note) return undefined; const id = setTimeout(() => setNote(null), note.bad ? 7000 : 3500); return () => clearTimeout(id); }, [note]);
  // An alert was tapped: show that booking.
  const [gave, setGave] = useState(null);
  if (openId && openId !== gave) { setGave(openId); setSheet({ k: 'bk', id: openId.id }); }

  // Another window opens: an old message has nothing to say there.
  const openSheet = useCallback((s) => { setNote((n) => (n?.bad ? null : n)); setSheet(s); }, []);
  const say = useCallback((text, bad = false) => setNote({ text, bad }), []);
  /** Run an action; say what happened. Resolves to false when it did not work. */
  const run = useCallback(async (fn, okText) => {
    try { const x = await fn(); setNote(okText ? { text: okText, bad: false } : null); return x || true; } catch (e) { say(e.message, true); return false; }
  }, [say]);

  const { board } = stay; const { team } = services;
  const { reload: again } = services; const { reload: look } = stay;
  const rules = useMemo(() => stayRules(config), [config]);
  const vars = useMemo(() => { const { '--board': b, '--fob': f } = stayVars(config); return { ...brandVars(themeColor, config.theme?.primaryDark), '--board': b, '--fob': f }; }, [themeColor, config]);
  const waiting = useMemo(() => (food?.waiting || []).filter((a) => a.place === 'room').map((a) => { const w = alertWords(a); return { id: a.key, room: String(a.label), title: w.title, sub: w.detail }; }), [food]);
  const more = useMemo(() => serviceRules(config), [config]);
  const hotel = config.businessName || 'the hotel';
  // What one side changes, the other shows: a request, a treatment and a paid service are on the bill.
  const both = (p, side) => p.then((x) => { side(); return x; });
  const ctx = {
    slug, pin, config, rules, more, vars, wide, locked, stay, board, team, today: board?.today || team?.today, me: team?.who || OWNER, can, part, say, run, pageUrl, saveStatus, saveError, onSaveWith, themeColor, hotel,
    only, setOnly, waiting, seed, go: onGoTab, openSheet, shut: () => openSheet(null),
    reTeam: again,
    show: (id) => openSheet({ k: 'bk', id }),
    act: (id, action, p, okText) => run(() => both(stay.set(id, action, p), again), okText),
    teamDo: (action, p, okText) => run(() => both(services.act(action, p), look), okText),
    wa: (b, kind) => (b.phone ? waTo(b.phone, stayMessage(kind, b, { hotel, rules, address: hotelAddress(config), map: hotelMap(config) })) : ''),
  };
  const Screen = SCREENS[tab];
  const alone = ALONE.has(tab); const ready = board || alone;
  const error = alone ? !team && services.error : stay.error;
  const b = sheet?.id && board?.bookings.find((x) => x.id === sheet.id);
  const Sheet = sheet && SHEETS[sheet.k]; const Work = sheet && team && WORK[sheet.k];
  return (
    <StayCtx.Provider value={ctx}>
      <div style={vars} className="text-gray-900">
        {error && !(ready && ['staff', 'prices', 'stay'].includes(tab)) && !(ready && !alone)
          ? <div className="rounded-2xl bg-white border border-gray-200 p-6 text-center"><p className="text-[15px] text-gray-800">{error}</p><Btn kind="line" size="sm" className="mt-3" onClick={() => { look(); again(); }}>Try again</Btn></div>
          : ready ? <Screen key={tab === 'prices' ? `p${part}` : tab} /> : <Spinner />}
        {/* The day's work first: set-up, app and alert cards come after it. */}
        {tab === 'desk' && ready ? <div className="mt-6">{below}</div> : null}
        {board && sheet?.k === 'add' ? <AddSheet at={sheet} /> : null}
        {board && sheet?.k === 'room' ? <RoomSheet key={sheet.room} room={sheet.room} /> : null}
        {b && Sheet ? <Sheet key={`${sheet.k}${b.id}`} b={b} at={sheet} /> : null}
        {Work ? <Work key={`${sheet.k}${sheet.sid || sheet.item || ''}`} at={sheet} /> : null}
        {note ? createPortal(
          <div role={note.bad ? 'alert' : 'status'} className={`fixed inset-x-0 bottom-[84px] lg:bottom-6 ${note.bad ? 'z-[80]' : 'z-40'} flex justify-center px-4 pointer-events-none`}>
            <p className={`max-w-md rounded-xl px-4 py-3 text-[14.5px] font-semibold text-white shadow-xl ${note.bad ? 'bg-red-700' : 'bg-gray-900'}`}>{note.text}</p>
          </div>, document.body) : null}
      </div>
    </StayCtx.Provider>
  );
}
