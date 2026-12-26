// Home of a restaurant without rooms: one card about them, gone for 30 days on Later.
import { useState } from 'react';
import { BedDouble } from 'lucide-react';
import { snooze, snoozed } from '../../../pwa/pwa.js';

const KEY = (slug) => `pl_rooms_later_${slug}`;

export default function StayIntroCard({ slug, themeColor = '#0d9488', onOpen }) {
  const [hidden, setHidden] = useState(() => snoozed(KEY(slug)));
  if (hidden) return null;
  return (
    <section aria-labelledby="stay-card-h" className="rounded-2xl border bg-white shadow-sm p-4 mb-5" style={{ borderColor: `${themeColor}55` }}>
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-xl grid place-items-center text-white flex-shrink-0" style={{ background: themeColor }}><BedDouble size={20} aria-hidden="true" /></span>
        <div className="flex-1 min-w-0">
          <p id="stay-card-h" className="text-[15px] font-extrabold text-gray-900">Do you also have rooms?</p>
          <p className="text-[13.5px] text-gray-600 mt-0.5">Guests book a room on your page. You get a front desk, a room calendar, a guest register, and food from the room on one bill.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onOpen} className="h-11 px-5 rounded-xl text-white text-sm font-bold" style={{ background: themeColor }}>Set up rooms</button>
        <button type="button" onClick={() => { snooze(KEY(slug), 30); setHidden(true); }} className="h-11 px-4 rounded-xl text-sm font-bold text-gray-600">We have no rooms</button>
      </div>
    </section>
  );
}
