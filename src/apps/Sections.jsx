import { useState } from 'react';
import { Play, Plus } from 'lucide-react';
import { useShopApps } from './context';

/** The widgets that are a part of the page, above the reviews. Each one is the shop's own words and photos. */

function Videos({ o }) {
  const [on, setOn] = useState('');
  return (
    <section className="ap-sec"><h2>{o.title}</h2>
      <div className="ap-rail">{o.list.map((v) => (
        <figure key={v.id} className={v.tall ? 'tall' : ''}>
          {on === v.id ? <iframe src={`https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&rel=0&playsinline=1`} title={v.t || 'Video'} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            : <button type="button" aria-label={`Play ${v.t || 'the video'}`} onClick={() => setOn(v.id)}><img src={`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" loading="lazy" /><i aria-hidden="true"><Play size={24} fill="currentColor" /></i></button>}
          {v.t ? <figcaption>{v.t}</figcaption> : null}
        </figure>))}</div>
    </section>
  );
}

function Pair({ x }) {
  const [at, setAt] = useState(50);
  return (
    <figure className="ap-pair" style={{ '--at': `${at}%` }}>
      <div><img src={x.a} alt={`Before: ${x.t || 'the work'}`} loading="lazy" /><img src={x.b} alt={`After: ${x.t || 'the work'}`} loading="lazy" /><b>Before</b><b>After</b><i aria-hidden="true" />
        <input type="range" min="0" max="100" value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`Slide from before to after${x.t ? `: ${x.t}` : ''}`} /></div>
      {x.t ? <figcaption>{x.t}</figcaption> : null}
    </figure>
  );
}
const BeforeAfter = ({ o }) => <section className="ap-sec"><h2>{o.title}</h2><div className="ap-pairs" data-n={Math.min(3, o.list.length)}>{o.list.map((x) => <Pair key={x.a + x.b} x={x} />)}</div></section>;

const clock = (m) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'am' : 'pm'}`;
function DayPlan({ o }) {
  // The minute of the day in India, when the page opened.
  const [now] = useState(() => (Math.floor(Date.now() / 60000) + 330) % 1440);
  const on = o.list.reduce((a, x, i) => (x.m <= now ? i : a), -1);
  return (
    <section className="ap-sec"><h2>{o.title}</h2>
      <ol className="ap-day">{o.list.map((x, i) => <li key={`${x.m}${x.t}`} className={i === on ? 'now' : ''}><time>{clock(x.m)}</time><div><b>{x.t}{i === on ? <em>Now</em> : null}</b>{x.d ? <p>{x.d}</p> : null}</div></li>)}</ol>
    </section>
  );
}

const Story = ({ o }) => (
  <section className={`ap-sec ap-story${o.photo ? '' : ' bare'}`}>
    {o.photo ? <img src={o.photo} alt="" loading="lazy" /> : null}
    <div><h2>{o.title}</h2>{o.since ? <p className="ap-since">Since {o.since}</p> : null}<p className="ap-words">{o.text}</p>{o.sign ? <p className="ap-sign">{o.sign}</p> : null}</div>
  </section>
);

const Questions = ({ o }) => (
  <section className="ap-sec"><h2>Questions</h2>
    <div className="ap-ask">{o.list.map((x) => <details key={x.q}><summary>{x.q}<Plus size={20} /></summary><p>{x.a}</p></details>)}</div>
  </section>
);

const ORDER = [['before-after', BeforeAfter], ['videos', Videos], ['day-plan', DayPlan], ['story', Story], ['questions', Questions]];
/** `skip`: what the shop's theme already shows in a section of its own. */
export default function Sections({ skip = [] }) {
  const { set, parts } = useShopApps(); const all = ORDER.filter(([id]) => set[id] && !skip.includes(id));
  return <>{all.length ? <div className="ap ap-secs">{all.map(([id, Part]) => <div key={id} data-app={id}><Part o={set[id]} /></div>)}</div> : null}{parts.OwnSections ? <parts.OwnSections /> : null}</>;
}
