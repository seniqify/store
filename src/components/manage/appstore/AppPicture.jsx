import { BarChart3, BookOpen, CalendarClock, Columns2, Gift, Heart, MessageCircleQuestion, MousePointerClick, PanelsTopLeft, PartyPopper, Play, Plus, Ruler, Search, ShoppingBag, Sheet as SheetIcon, Sparkles, Target, Truck, Workflow } from 'lucide-react';
import Festive from '../../../apps/Festive.jsx';
import { firstQuestions, indiaDay, nextFestivals, SIZE_TABLES } from '../../../apps/apps.mjs';
import { isPage } from '../../../apps/pageOn.js';
import { couponsNow, sampleDay, shopPhotos } from '../../../apps/start.mjs';
import { pinColors } from '../../../utils/pinGate';
import '../../../apps/apps.css';

/**
 * What a widget does, in one small picture, made with the shop's own photos, colour
 * and coupons. A connector has its sign instead: it is not seen on the page.
 */
const SIGN = { saved: Heart, 'offer-card': Gift, scratch: Sparkles, arrival: Truck, sizes: Ruler, festive: PartyPopper, videos: Play, questions: MessageCircleQuestion, 'before-after': Columns2, 'day-plan': CalendarClock, story: BookOpen,
   'google-analytics': BarChart3, 'google-ads': Target, clarity: MousePointerClick, 'google-search': Search, 'product-feed': ShoppingBag, 'orders-sheet': SheetIcon, 'orders-zapier': Workflow };
export function AppSign({ id, big = false }) {
  const I = SIGN[id] || (isPage(id) ? PanelsTopLeft : ShoppingBag);
  return <span aria-hidden="true" className={`shrink-0 grid place-items-center rounded-xl bg-[#e9f2ee] text-[#0a4a3a] ${big ? 'w-16 h-16' : 'w-12 h-12'}`}><I size={big ? 30 : 22} strokeWidth={1.9} /></span>;
}

const paper = 'bg-white rounded-xl shadow-[0_6px_18px_rgba(6,19,16,.14)]';
const Photo = ({ src, className = '' }) => (src ? <img src={src} alt="" loading="lazy" className={`object-cover ${className}`} /> : <span className={`block bg-gradient-to-br from-[#cfe0d8] to-[#a9c5b9] ${className}`} />);

const DRAW = {
  saved: ({ photos, color }) => (
    <div className="grid grid-cols-2 gap-3 w-[74%]">
      {[0, 1].map((i) => (
        <div key={i} className={`${paper} p-1.5 ${i ? 'translate-y-4' : ''}`}><div className="relative"><Photo src={photos[i]} className="w-full aspect-square rounded-lg" />
          <span className="absolute right-1.5 top-1.5 w-8 h-8 rounded-full bg-white grid place-items-center shadow" style={{ color: i ? '#6b7280' : color }}><Heart size={17} fill={i ? 'none' : 'currentColor'} strokeWidth={2.3} /></span></div></div>))}
    </div>),
  'offer-card': ({ coupon, color }) => (
    <div className={`${paper} p-4 w-[66%] text-center`}><p className="text-[15px] font-extrabold text-gray-900">A small gift for you</p>
      <p className="mt-2.5 py-2 rounded-lg border-2 border-dashed text-[15px] font-extrabold tracking-wide" style={{ borderColor: color, color }}>{coupon?.code || 'WELCOME'}</p>
      <p className="mt-2.5 py-2 rounded-lg text-[12.5px] font-bold text-white" style={{ background: color }}>See the products</p></div>),
  scratch: ({ prize, color }) => (
    <svg viewBox="0 0 200 116" className="w-[72%] drop-shadow-lg"><defs>
      <linearGradient id="pl-silver" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#e4e8ec" /><stop offset=".45" stopColor="#b3bcc5" /><stop offset=".6" stopColor="#dfe4e9" /><stop offset="1" stopColor="#a4aeb8" /></linearGradient>
      <mask id="pl-scratched"><rect width="200" height="116" fill="#fff" /><path d="M36 74L74 34 64 82 112 32 96 88 142 40 126 84 166 48" fill="none" stroke="#000" strokeWidth="21" strokeLinecap="round" strokeLinejoin="round" /></mask></defs>
      <rect width="200" height="116" rx="13" fill={color} /><text x="100" y="69" textAnchor="middle" fill="#fff" fontSize="29" fontWeight="800">{prize}</text>
      <rect width="200" height="116" rx="13" fill="url(#pl-silver)" mask="url(#pl-scratched)" /></svg>),
  arrival: ({ photos, color }) => (
    <div className={`${paper} p-3 w-[80%]`}><div className="flex items-center gap-2.5"><Photo src={photos[0]} className="w-11 h-11 rounded-lg" /><span className="flex-1 space-y-1.5"><i className="block h-2 w-3/4 rounded bg-gray-200" /><i className="block h-2 w-2/5 rounded bg-gray-200" /></span></div>
      <p className="mt-3 flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12.5px] leading-tight text-gray-600 bg-gray-50"><Truck size={20} style={{ color }} className="shrink-0" /><span>Reaches you by<b className="block text-[14px] text-gray-900">{sampleDay()}</b></span></p></div>),
  sizes: ({ table, color }) => (
    <div className={`${paper} p-3 w-[78%]`}><p className="text-[13px] font-extrabold text-gray-900">{table.title}</p>
      <table className="mt-1.5 w-full text-[11.5px] text-center"><thead><tr className="text-gray-500">{table.head.slice(0, 3).map((h) => <th key={h} className="font-semibold py-1">{h.replace(/ \(.*/, '')}</th>)}</tr></thead>
        <tbody>{table.rows.slice(1, 5).map((r, i) => <tr key={r[0]} className={i === 1 ? 'font-bold text-white' : 'text-gray-800'} style={i === 1 ? { background: color } : undefined}>{r.slice(0, 3).map((x, k) => <td key={k} className="py-1 first:rounded-l-md last:rounded-r-md">{x}</td>)}</tr>)}</tbody></table></div>),
  festive: ({ photos }) => {
    const [, , , art, say] = nextFestivals(indiaDay())[0];
    return <div className={`${paper} w-[86%] overflow-hidden self-end rounded-b-none`}><div className="[&_.ap-fest]:!h-[92px] [&_.ap-fest>p]:!text-[16px]"><Festive o={{ art, say }} /></div><div className="grid grid-cols-3 gap-1.5 p-2">{[0, 1, 2].map((i) => <Photo key={i} src={photos[i]} className="w-full aspect-[4/3] rounded-md" />)}</div></div>;
  },
  videos: ({ photos, color }) => (
    <div className="flex gap-3 items-end w-[82%]">{[['aspect-video flex-[1.75]', 0], ['aspect-[9/14] flex-1', 1]].map(([c, i]) => <div key={i} className={`relative overflow-hidden rounded-xl shadow-lg ${c}`}><Photo src={photos[i]} className="absolute inset-0 w-full h-full" /><span className="absolute inset-0 bg-black/25 grid place-items-center"><b className="w-10 h-10 rounded-full bg-white grid place-items-center" style={{ color }}><Play size={17} fill="currentColor" className="ml-0.5" /></b></span></div>)}</div>),
  questions: ({ asked }) => (
    <div className={`${paper} w-[82%] divide-y divide-gray-100 px-3.5 py-1`}>{asked.slice(0, 3).map((x, i) => <div key={x.q} className="py-2"><p className="flex items-start gap-2 text-[12.5px] font-bold text-gray-900 leading-snug"><span className="flex-1">{x.q}</span><Plus size={15} className={`mt-0.5 shrink-0 text-gray-400 ${i ? '' : 'rotate-45'}`} /></p>{i ? null : <p className="mt-1 text-[11.5px] leading-snug text-gray-500 line-clamp-2">{x.a}</p>}</div>)}</div>),
  'before-after': ({ photos }) => (
    <div className="relative w-[78%] aspect-[3/2] rounded-xl overflow-hidden shadow-lg text-[10.5px] font-bold text-white"><Photo src={photos[0]} className="absolute inset-0 w-full h-full" />
      <div className="absolute inset-y-0 left-0 w-1/2 overflow-hidden"><Photo src={photos[0]} className="absolute inset-y-0 left-0 h-full !w-[200%] max-w-none grayscale brightness-75 contrast-75 sepia-[.35]" /></div>
      <i className="absolute inset-y-0 left-1/2 w-0.5 -ml-px bg-white" /><i className="absolute left-1/2 top-1/2 w-7 h-7 -m-3.5 rounded-full bg-white shadow" />
      <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5">Before</span><span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5">After</span></div>),
  'day-plan': ({ color }) => (
    <ol className={`${paper} w-[76%] px-4 py-3`}>{[['7:00 am', 'Morning tea'], ['11:00 am', 'A walk around'], ['1:00 pm', 'Lunch'], ['7:30 pm', 'Evening fire']].map(([t, w], i) => <li key={t} className="grid grid-cols-[58px_14px_1fr] items-center gap-2 py-1.5 text-[12.5px]"><span className="text-right text-gray-500">{t}</span><i className="w-3 h-3 rounded-full border-2" style={{ borderColor: color, background: i === 1 ? color : '#fff' }} /><b className="text-gray-900">{w}</b></li>)}</ol>),
  story: ({ photos, name }) => (
    <div className={`${paper} w-[80%] p-3 flex gap-3.5 items-center`}><Photo src={photos[0]} className="w-[42%] aspect-[4/5] rounded-lg" /><div className="flex-1 min-w-0"><p className="text-[14px] font-extrabold text-gray-900">Our story</p><p className="text-[11px] text-gray-500">Since 2009</p>{['w-full', 'w-11/12', 'w-full', 'w-3/5'].map((w, i) => <i key={i} className={`block h-1.5 mt-2 rounded bg-gray-200 ${w}`} />)}<p className="mt-2.5 text-[11.5px] font-bold text-gray-900 truncate">{name}</p></div></div>),
};

export default function AppPicture({ id, config, color, className = '' }) {
  const Draw = DRAW[id]; if (!Draw) return null;
  const coupon = couponsNow(config)[0]; const said = [config.category, config.tagline, config.businessName, ...(config.categories || []).map((c) => c?.label)].filter(Boolean).join(' ');
  const prize = !coupon ? '10% off' : coupon.discountType === 'flat' ? `₹${coupon.discountValue} off` : `${coupon.discountValue}% off`;
  return (
    <div inert aria-hidden="true" className={`flex justify-center overflow-hidden bg-[#e9f2ee] ${id === 'festive' ? 'items-end' : 'items-center'} ${className}`}>
      <div className={`w-full max-w-[350px] flex justify-center ${id === 'festive' ? 'items-end' : 'items-center'}`}><Draw photos={shopPhotos(config)} color={pinColors(color).button} coupon={coupon} prize={prize} name={config.businessName} asked={firstQuestions(config)} table={SIZE_TABLES.find((t) => t.match.test(said)) || SIZE_TABLES[0]} /></div>
    </div>
  );
}
