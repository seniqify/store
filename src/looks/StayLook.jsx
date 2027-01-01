import { MessageCircle, Phone, Star } from 'lucide-react';
import { Counter } from '../components/stay/GuestParts';
import { formatINR } from '../utils/currency';
import { addDays, dayNear, kmText, many, people, stayPage, stayRules, stayToday } from '../utils/stay';
import { heroWords, pagePhoto } from './looks.mjs';
import { stayLookVars } from './stayVars.js';
import '../components/stay/guest.css';
import './stay.css';

/**
 * The page of a hotel, lodge or resort that wears a theme: Safar, Haveli, Sahyadri
 * or Samudra. The first screen is drawn here. Every other part, the free rooms, the
 * prices and the booking stay in templates/HotelTemplate.jsx, and stay.css gives
 * them the theme's shapes. Loaded only for such a hotel, and in Manage > App store.
 */

function Top({ s }) {
  return (
    <div className="sl-top">
      <p>{s.config.logo ? <img src={s.config.logo} alt="" /> : null}{s.config.city}</p>
      {s.mine || <a href={s.wa} target="_blank" rel="noopener noreferrer" aria-label="Message on WhatsApp"><MessageCircle size={21} /></a>}
      <a href={s.tel} aria-label="Call the hotel"><Phone size={20} /></a>
    </div>
  );
}
const Stars = ({ s }) => (s.stats?.count > 0 ? <a className="sl-stars" href="#said"><Star size={18} fill="currentColor" />{s.stats.avg} from {many(s.stats.count, 'review')}</a> : null);
const Ask = ({ s }) => (
  <div className="sl-ask">
    <button type="button" onClick={s.openDates}><small>Come</small><b>{dayNear(s.from, s.today)}</b></button>
    <button type="button" onClick={s.openDates}><small>Leave</small><b>{dayNear(s.to, s.today)}</b></button>
    <div><span><small>Guests</small><b>{people(s.guests)}</b></span><Counter n={s.guests} lo={1} hi={30} onChange={s.setGuests} less="One guest less" more="One guest more" /></div>
    <button type="button" className="sl-go" onClick={s.toRooms}>See free rooms</button>
  </div>
);
const Name = ({ w, children }) => <div className="sl-name"><h1 data-size={w.size}>{w.title}</h1>{w.sub ? <p>{w.sub}</p> : null}{children}</div>;

// The yellow board of a railway station, on its two posts.
function Safar({ s, w, photo }) {
  const near = stayPage(s.config).far[0];
  return (
    <>
      <div className="sf-sky">{photo ? <img src={photo} alt="" fetchPriority="high" /> : null}<Top s={s} />
        <div className="sf-stand"><div className="sf-board"><h1 data-size={w.size}>{w.title}</h1><p><span>{s.config.city || w.sub}</span>{near ? <span>{near.t} {kmText(near.km)}</span> : null}</p></div></div>
      </div>
      <div className="sf-under"><div>{s.config.city && w.sub ? <p>{w.sub}</p> : null}<Stars s={s} /></div><Ask s={s} /></div>
    </>
  );
}

// Three carved arches in one wall: the photo goes on from one to the next.
const ARCH = 'v-125a18 18 0 0 1 14-30a17 17 0 0 1 20-25a20 20 0 0 1 16-22a20 20 0 0 1 16 22a17 17 0 0 1 20 25a18 18 0 0 1 14 30v125z';
function Haveli({ s, w, photo }) {
  const at = [14, 130, 246];
  return (
    <>
      <div className="hv-wall"><Top s={s} />
        <Name w={w}><Stars s={s} /></Name>
        <svg className="hv-arches" viewBox="0 0 360 226" aria-hidden="true">
          <defs><clipPath id="hv-cut">{at.map((x) => <path key={x} d={`M${x} 220${ARCH}`} />)}</clipPath></defs>
          <rect width="360" height="226" fill="#ffffff" fillOpacity=".07" clipPath="url(#hv-cut)" />
          {photo ? <image href={photo} x="10" y="14" width="340" height="208" preserveAspectRatio="xMidYMid slice" clipPath="url(#hv-cut)" /> : null}
          <g fill="none" stroke="var(--sun)" strokeWidth="1.6">{at.map((x) => <path key={x} d={`M${x} 220${ARCH}`} />)}</g>
          <g fill="none" stroke="var(--sun)" strokeWidth=".7" opacity=".75">{at.map((x) => <path key={x} transform={`translate(${x + 50} 120) scale(1.06 1.045) translate(${-x - 50} -120)`} d={`M${x} 220${ARCH}`} />)}</g>
          <path d="M0 222.5h360" stroke="var(--sun)" strokeWidth="3" />
        </svg>
      </div>
      <Ask s={s} />
    </>
  );
}

// Three ridges, the far one pale, the near one dark, and a small sun.
function Sahyadri({ s, w, photo }) {
  return (
    <div className="sh-hill">{photo ? <img src={photo} alt="" fetchPriority="high" /> : null}<Top s={s} />
      <Name w={w}><Stars s={s} /></Name>
      <div className="sh-range"><i className="sh-sun" aria-hidden="true" /><svg className="sh-ridges" viewBox="0 0 1200 300" preserveAspectRatio="none" aria-hidden="true">
        <path fill="var(--far)" d="M0 168L92 128l58 20 96-74 62 34 74-58 92 66 70-26 88 52 104-88 70 42 92-62 86 70 72-34 144 78v152H0z" />
        <path fill="var(--near)" d="M0 214l118-52 84 30 118-70 96 58 92-28 128 62 126-84 92 54 104-40 110 66 132-46v136H0z" />
        <path fill="var(--board)" d="M0 262l150-46 128 34 168-58 142 52 158-40 148 46 164-52 142 40v62H0z" />
      </svg></div>
      <div className="sh-ask"><Ask s={s} /></div>
    </div>
  );
}

// A travel poster: the photo, three waves over its foot, the name on the water.
const wave = (y, h, n) => { const step = 1200 / n; let d = `M0 ${y}`; for (let i = 0; i < n; i += 1) d += `q${step / 4} ${-h} ${step / 2} 0t${step / 2} 0`; return `${d}V120H0z`; };
function Samudra({ s, w, photo }) {
  return (
    <div className="sm-poster">
      <div className="sm-pic">{photo ? <img src={photo} alt="" fetchPriority="high" /> : <i aria-hidden="true" />}<Top s={s} />
        <svg viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true"><path fill="var(--foam)" d={wave(44, 46, 5)} /><path fill="var(--shallow)" d={wave(66, 40, 4)} /><path fill="var(--board)" d={wave(92, 34, 6)} /></svg>
      </div>
      <Name w={w}><Stars s={s} /></Name>
      <Ask s={s} />
    </div>
  );
}

const PAGES = { safar: Safar, haveli: Haveli, sahyadri: Sahyadri, samudra: Samudra };
export function StayHero({ s }) {
  const Hero = PAGES[s.look.plan];
  return <section className="sl" data-sl={s.look.plan}><Hero s={s} w={heroWords(s.config, s.look)} photo={pagePhoto(s.config, s.look)} /></section>;
}

/* ── the first screen and the rooms, still, for Manage > App store ──────── */
const nothing = () => {};
export function LookPreview({ config, look }) {
  const today = stayToday(); const rules = stayRules(config);
  const s = { config, look, today, from: today, to: addDays(today, 1), guests: 2, setGuests: nothing, openDates: nothing, toRooms: nothing, stats: null, mine: null, wa: '#', tel: '#' };
  return (
    <div className="hs" data-look={look.plan} style={stayLookVars(look)}>
      <StayHero s={s} />
      <div className="sl-rooms"><h2>Rooms</h2>
        {rules.types.filter((t) => t.rooms.length).slice(0, 3).map((t) => <article key={t.id}>{t.photos[0] ? <div className="hs-pics"><img src={t.photos[0]} alt="" loading="lazy" /></div> : null}<h3>{t.name}</h3><p>For {people(t.base)}<b>{formatINR(t.price)}</b></p></article>)}
      </div>
    </div>
  );
}
