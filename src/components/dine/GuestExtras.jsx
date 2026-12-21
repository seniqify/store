// Google review, Instagram and Wi-Fi rows on the guest's table page.
import { ChevronRight, Star, Wifi } from 'lucide-react';
import InstagramGlyph from './InstagramGlyph';
import { instagramUrl } from '../../utils/dine';
import { fill } from '../../utils/menuText';

export function ExtrasCard({ settings: s, t, compact = false }) {
  const rows = [];
  if (!compact && s.googleReviewUrl) rows.push(
    <a key="g" href={s.googleReviewUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
      <span className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 grid place-items-center flex-shrink-0"><Star size={20} fill="currentColor" /></span>
      <Words title={t.rate} sub={t.rateSub} />
      <ChevronRight size={18} className="text-gray-500" />
    </a>,
  );
  if (s.instagram) rows.push(
    <a key="i" href={instagramUrl(s.instagram)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
      <span className="w-10 h-10 rounded-xl bg-pink-100 text-pink-700 grid place-items-center flex-shrink-0"><InstagramGlyph /></span>
      <Words title={fill(t.follow, { h: s.instagram })} sub={t.followSub} />
      <ChevronRight size={18} className="text-gray-500" />
    </a>,
  );
  if (!compact && s.wifiName) rows.push(
    <div key="w" className="flex items-center gap-3 px-4 py-3 min-h-[60px]">
      <span className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 grid place-items-center flex-shrink-0"><Wifi size={20} /></span>
      <Words title={fill(t.wifi, { n: s.wifiName })} sub={s.wifiPass ? fill(t.wifiPass, { p: s.wifiPass }) : ''} />
    </div>,
  );
  if (!rows.length) return null;
  return <div className="bg-white border-[1.5px] border-gray-200 rounded-[18px] overflow-hidden divide-y divide-gray-200">{rows}</div>;
}

function Words({ title, sub }) {
  return (
    <span className="flex-1 min-w-0">
      <span className="block text-base font-bold text-gray-900 break-words leading-tight">{title}</span>
      {sub && <span className="block text-sm text-gray-600 break-words">{sub}</span>}
    </span>
  );
}
