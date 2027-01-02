// The phone of a hotel's staff: pocketlink.store/<shop>/team. Each person opens
// it with their own PIN (Manage › Staff) and sees only their work: the front desk
// the rooms, guests and bills; housekeeping its list; the spa and the activities
// their own day. The same screens as in Manage (StayArea). The database decides
// what a PIN may read and do; nobody here sees the sales or the settings.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BedDouble, CalendarDays, ConciergeBell, Flower2, KeyRound, Lock, Menu, Sailboat, Sparkles, UsersRound, Volume2, WifiOff } from 'lucide-react';
import PinPad from '../components/dine/PinPad';
import StayArea from '../components/manage/stay/StayArea';
import { loadBusiness } from '../utils/BusinessLoader';
import { pinColors } from '../utils/pinGate';
import { storeLogin, storeLogout, loginWords } from '../utils/storeLogin';
import { needsYou, stayOn } from '../utils/stay';
import { ROLES, houseBoard, roleTabs, workFor } from '../utils/resort';
import { stayTeam } from '../utils/stayService';
import { buzz, playTableBell, soundReady } from '../utils/notifySound';
import { registerServiceWorker, setPageApp } from '../pwa/pwa.js';
import { useStay } from '../hooks/useStay';
import { useTeam } from '../hooks/useTeam';

const KEY = (slug) => `pl_team_${slug}`;
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };
const TAB = { desk: ['Today', ConciergeBell], rooms: ['Rooms', KeyRound], roomcal: ['Calendar', CalendarDays], guests: ['Guests', UsersRound], house: ['Housekeeping', Sparkles], spa: ['Spa', Flower2], act: ['Activities', Sailboat] };
const LOST_MS = 45000;
/** While a guest waits for housekeeping, ring again this often. */
const RING_MS = 60000;

export default function TeamPage() {
  const { businessSlug } = useParams();
  const slug = String(businessSlug || '').toLowerCase();
  const [config, setConfig] = useState(null);
  const [hash, setHash] = useState(() => read(KEY(slug)));
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    loadBusiness(slug).then((c) => { if (alive) setConfig(c || false); });
    return () => { alive = false; };
  }, [slug]);
  useEffect(() => {
    if (!config?.businessName) return;
    document.title = `Team · ${config.businessName}`;
    setPageApp({ manifest: `/api/manifest?slug=${encodeURIComponent(slug)}&app=team`, appleIcon: '/apple-touch-icon.png', title: 'Team' });
    registerServiceWorker();
  }, [config, slug]);
  const signOut = useCallback((why = '') => { storeLogout(slug, read(KEY(slug))); write(KEY(slug), null); setHash(null); setErr(why); }, [slug]);
  const colors = pinColors(config?.theme?.primary, '#0f766e');

  if (config === false || (config && !stayOn(config))) return <div className="min-h-screen grid place-items-center p-6 text-center text-gray-700">This hotel was not found.</div>;
  if (!hash || !config) {
    const signIn = async (pin) => {
      setErr('');
      const r = await storeLogin(slug, pin, true);
      if (!r.ok) { setErr(loginWords(r, 'Wrong PIN, or it is switched off.')); return false; }
      const h = r.token;
      try { await stayTeam(slug, h); write(KEY(slug), h); setHash(h); return true; } catch (e) {
        setErr(e.code === '42501' ? 'Wrong PIN, or it is switched off.' : e.message);
        return false;
      }
    };
    return hash ? <Wait /> : <PinPad title="Your PIN" shop={config?.businessName} words="The owner of the hotel gives you this PIN. You see only your own work." colors={colors} err={err} onPin={signIn} />;
  }
  return <Work slug={slug} hash={hash} config={config} colors={colors} signOut={signOut} />;
}
const Wait = () => <div className="min-h-screen grid place-items-center bg-[#f5f6f5]"><div role="status" aria-label="Loading" className="w-8 h-8 border-4 border-gray-200 border-t-gray-700 rounded-full animate-spin" /></div>;

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => { const m = window.matchMedia('(min-width: 1024px)'); const on = () => setWide(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return wide;
}

function Work({ slug, hash, config, colors, signOut }) {
  const wide = useWide();
  const refused = useCallback(() => signOut('Please sign in again. If your PIN does not work, ask the owner.'), [signOut]);
  const services = useTeam({ slug, pin: hash, enabled: true, near: true, every: 8000, onRefused: refused });
  const { team } = services; const role = team?.who?.role; const desk = role === 'desk' || role === 'owner';
  const bell = useCallback(() => { playTableBell(); buzz(); }, []);
  const stay = useStay({ slug, pin: hash, enabled: desk, near: true, onFresh: bell });
  const tabs = useMemo(() => roleTabs(role === 'owner' ? 'desk' : role, team?.kind === 'lodge' ? null : { spa: team?.more?.spa ?? config.stay?.spa?.on, act: team?.more?.act ?? config.stay?.act?.on }), [role, team, config]);
  const [want, setWant] = useState('');
  const [sheet, setSheet] = useState(null);            // the booking an alert opens
  const [more, setMore] = useState(false);
  const [sure, setSure] = useState(false);
  const tab = tabs.includes(want) ? want : tabs[0];
  const go = (to) => { const k = String(to).split(':')[0]; if (tabs.includes(k)) { setWant(k); setMore(false); window.scrollTo(0, 0); } };

  // Ring for new work, and every minute while a guest waits for somebody.
  const heard = useRef(null); const last = useRef(0);
  const work = useMemo(() => (team ? workFor(team) : null), [team]);
  useEffect(() => {
    if (!work) return;
    const fresh = heard.current && work.all.some((k) => !heard.current.has(k));
    if (fresh || (work.waiting && heard.current && Date.now() - last.current > RING_MS)) { last.current = Date.now(); bell(); }
    heard.current = new Set([...(heard.current || []), ...work.all]);
  }, [work, bell]);
  // The browser keeps a page silent until somebody taps it.
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const check = () => setMuted(!soundReady());
    const id = setTimeout(check, 800);
    const tap = () => { soundReady(); setTimeout(check, 300); };
    document.addEventListener('pointerdown', tap);
    return () => { clearTimeout(id); document.removeEventListener('pointerdown', tap); };
  }, []);
  // The answer of the server is older than it should be: the internet is gone.
  const got = useRef(0); const [lost, setLost] = useState(false);
  useEffect(() => { got.current = Date.now(); }, [team]);
  useEffect(() => { const id = setInterval(() => setLost(got.current > 0 && !document.hidden && Date.now() - got.current > LOST_MS), 5000); return () => clearInterval(id); }, []);

  if (!team) return services.error ? <div className="min-h-screen grid place-items-center p-6 text-center bg-[#f5f6f5]"><div className="space-y-3"><p role="alert" className="text-[15px] font-bold text-red-700 max-w-xs">{services.error}</p><button type="button" onClick={services.reload} className="min-h-[44px] px-4 rounded-xl bg-gray-900 text-white font-bold">Try again</button><br /><button type="button" onClick={() => signOut()} className="min-h-[44px] text-sm font-bold underline underline-offset-2">Sign in again</button></div></div> : <Wait />;

  const todo = houseBoard(team.house, team.today, role === 'house' ? team.who.name : '');
  const count = { desk: stay.board ? needsYou(stay.board).filter((n) => n.rank < 4).length : 0, house: team.house ? (role === 'house' ? todo.todo.length + todo.doing.length : todo.todo.length) : 0 };
  const bar = tabs.length > 5 ? tabs.slice(0, 4) : tabs; const rest = tabs.slice(bar.length);
  const Tab = ({ k, className, row }) => { const [t, Icon] = TAB[k]; return <button type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)} className={className}><Icon size={21} strokeWidth={tab === k ? 2.6 : 2} aria-hidden="true" />{t}{count[k] ? <span className={`min-w-[20px] h-5 px-1 rounded-full bg-red-700 text-white text-[12px] font-extrabold grid place-items-center${row ? '' : ' max-lg:absolute max-lg:top-1 max-lg:left-1/2 max-lg:ml-2'}`}>{count[k]}</span> : null}</button>; };
  return (
    <div className="min-h-screen bg-[#f5f6f5] text-gray-900 pb-28 lg:pb-10">
      <header className="sticky top-0 z-20 bg-white border-b border-gray-200">
        <div className="max-w-[1240px] mx-auto px-4 py-2.5 flex items-center gap-3">
          <span className="w-11 h-11 rounded-full grid place-items-center text-white shrink-0" style={{ backgroundColor: colors.button }}><BedDouble size={21} aria-hidden="true" /></span>
          <div className="flex-1 min-w-0"><h1 className="text-[17px] font-extrabold leading-tight truncate">{role === 'owner' ? 'Owner' : team.who.name}</h1><p className="text-[13px] text-gray-600 truncate">{role === 'owner' ? '' : `${ROLES[role]}, `}{config.businessName}</p></div>
          {sure ? <span className="flex items-center gap-2"><button type="button" onClick={() => signOut()} className="min-h-[44px] px-3.5 rounded-xl bg-gray-900 text-white text-[14px] font-bold">Sign out</button><button type="button" onClick={() => setSure(false)} className="min-h-[44px] px-2 text-[14px] font-bold">Stay</button></span>
            : <button type="button" onClick={() => setSure(true)} aria-label="Lock this phone" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center"><Lock size={18} /></button>}
        </div>
        {lost ? <p role="alert" className="px-4 py-2.5 bg-red-700 text-white text-[14.5px] font-extrabold flex items-center justify-center gap-2.5"><WifiOff size={18} className="shrink-0" aria-hidden="true" />No internet. New work is not coming in.</p>
          : muted ? <button type="button" onClick={playTableBell} className="w-full px-4 py-2.5 bg-amber-300 text-amber-950 text-[14.5px] font-extrabold flex items-center justify-center gap-2"><Volume2 size={18} aria-hidden="true" />Tap here to turn on the sound</button> : null}
        {tabs.length > 1 ? <nav className="hidden lg:flex max-w-[1240px] mx-auto px-4 gap-1 pb-2">{tabs.map((k) => <Tab key={k} k={k} className={`min-h-[44px] px-3.5 rounded-xl inline-flex items-center gap-2 text-[14.5px] font-bold ${tab === k ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100'}`} />)}</nav> : null}
      </header>
      <main className="max-w-[1240px] mx-auto px-4 pt-5">
        {tab !== 'desk' || wide ? <h2 className="mb-3 text-[20px] font-extrabold">{TAB[tab][0]}</h2> : null}
        <StayArea tab={tab} stay={stay} services={services} can={(k) => tabs.includes(k)} slug={slug} pin={hash} config={config} themeColor={config.theme?.primary} wide={wide} pageUrl="" openId={sheet} onGoTab={go} />
        {desk && stay.alerts.length && tab !== 'desk' ? <button type="button" onClick={() => { go('desk'); setSheet({ id: stay.alerts[0].id }); }} className="fixed inset-x-4 bottom-[84px] lg:left-auto lg:right-6 lg:w-[360px] lg:bottom-6 z-30 rounded-xl bg-gray-900 text-white px-4 py-3 text-left text-[14.5px] font-semibold shadow-xl">{stay.alerts.length === 1 ? `News: ${stay.alerts[0].name}` : `${stay.alerts.length} guests have news`}<span className="block text-[13px] text-white/80">Tap to see it</span></button> : null}
      </main>
      {tabs.length > 1 ? (
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-gray-200" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {more ? <div className="border-b border-gray-200 p-2 grid grid-cols-2 gap-1">{rest.map((k) => <Tab key={k} k={k} row className={`relative min-h-[50px] px-3 rounded-xl inline-flex items-center gap-2.5 text-[14.5px] font-bold ${tab === k ? 'bg-gray-100' : ''}`} />)}</div> : null}
          <div className="grid" style={{ gridTemplateColumns: `repeat(${bar.length + (rest.length ? 1 : 0)}, minmax(0, 1fr))` }}>
            {bar.map((k) => <Tab key={k} k={k} className={`relative h-16 flex flex-col items-center justify-center gap-0.5 text-[12.5px] ${tab === k ? 'font-extrabold text-gray-900' : 'font-semibold text-gray-600'}`} />)}
            {rest.length ? <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={`h-16 flex flex-col items-center justify-center gap-0.5 text-[12.5px] ${rest.includes(tab) ? 'font-extrabold text-gray-900' : 'font-semibold text-gray-600'}`}><Menu size={21} aria-hidden="true" />More</button> : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
