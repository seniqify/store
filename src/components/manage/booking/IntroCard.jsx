// Home of a service shop that does not take bookings yet: one card about it,
// gone for 14 days on Later.
import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { snooze, snoozed } from '../../../pwa/pwa.js';

const KEY = (slug) => `pl_bookings_later_${slug}`;

export default function BookingIntroCard({ slug, themeColor = '#0d9488', onOpen }) {
  const [hidden, setHidden] = useState(() => snoozed(KEY(slug)));
  if (hidden) return null;
  return (
    <section aria-labelledby="book-card-h" className="rounded-2xl border bg-white shadow-sm p-4 mb-5" style={{ borderColor: `${themeColor}55` }}>
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ background: themeColor }}><CalendarClock size={20} aria-hidden="true" /></span>
        <div className="flex-1 min-w-0">
          <p id="book-card-h" className="text-[15px] font-extrabold text-gray-900">Let customers book a time</p>
          <p className="text-[13.5px] text-gray-600 mt-0.5">They choose a free time on your page. You get a calendar, a work list for each person, and the money in one place.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onOpen} className="h-11 px-5 rounded-xl text-white text-sm font-bold" style={{ background: themeColor }}>Set it up</button>
        <button type="button" onClick={() => { snooze(KEY(slug), 14); setHidden(true); }} className="h-11 px-4 rounded-xl text-sm font-bold text-gray-600">Later</button>
      </div>
    </section>
  );
}
