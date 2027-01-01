/**
 * Festival dress: a band across the top of the page with one decoration and a
 * greeting. Drawn here, no photos. Nothing in it can be tapped, and it is still for
 * people who ask their phone for less movement.
 */
const every = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const LEAF = 'M0 0c7 8 9 21 0 36C-9 21-7 8 0 0z';

// Each one is a strip that repeats, so it fills a phone and a wide screen alike.
function Toran() {
  return (
    <svg><defs><pattern id="ap-toran" width="92" height="74" patternUnits="userSpaceOnUse">
      <path d="M0 5q46 15 92 0" fill="none" stroke="#f3b33d" strokeWidth="3" />
      {[11, 27, 46, 65, 81].map((x, i) => <g key={x} transform={`translate(${x} ${[8, 10, 12, 10, 8][i]})`}>{i % 2 ? <><path d={LEAF} fill="#5fae56" /><path d="M0 4v27" stroke="#2f7a3a" strokeWidth="1" /></> : <><circle r="6" cy="5" fill="#f59a1b" /><circle r="6" cy="16" fill="#ffb631" /><circle r="6" cy="27" fill="#f59a1b" /><circle r="2" cy="5" fill="#c86a06" /><circle r="2" cy="16" fill="#d98408" /><circle r="2" cy="27" fill="#c86a06" /></>}</g>)}
      <g transform="translate(0 7)"><circle r="7" cy="4" fill="#ffb631" /><circle r="2.4" cy="4" fill="#c86a06" /></g><g transform="translate(92 7)"><circle r="7" cy="4" fill="#ffb631" /><circle r="2.4" cy="4" fill="#c86a06" /></g>
    </pattern></defs><rect width="100%" height="74" fill="url(#ap-toran)" /></svg>
  );
}
const Diyas = () => <div className="ap-row">{every(24, (i) => <svg key={i} viewBox="0 0 60 50" style={{ animationDelay: `${(i % 5) * -0.37}s` }}><g className="ap-flame"><path d="M30 4c8 10 9 17 0 24-9-7-8-14 0-24z" fill="#ffb02e" /><path d="M30 13c4 6 4 10 0 14-4-4-4-8 0-14z" fill="#fff3c4" /></g><path d="M6 28h48c-2 13-12 19-24 19S8 41 6 28z" fill="#b6502a" /><path d="M6 28h48l-1 5H7z" fill="#e07a3f" /></svg>)}</div>;
function Lights() {
  const C = ['#ffcf4d', '#ff6b5e', '#6fd0ff', '#8be28b'];
  return <div className="ap-row ap-bulbs">{every(40, (i) => <svg key={i} viewBox="0 0 44 46"><path d={i % 2 ? 'M0 12Q22 2 44 12' : 'M0 12Q22 24 44 12'} fill="none" stroke="#3f4f73" strokeWidth="2" /><g className="ap-bulb" style={{ animationDelay: `${(i % 4) * -0.5}s` }} transform={`translate(22 ${i % 2 ? 7 : 18})`}><rect x="-3.5" width="7" height="6" rx="1" fill="#65759b" /><path d="M-6 9a6 7 0 0112 0c0 5-3 9-6 12-3-3-6-7-6-12z" fill={C[i % 4]} /></g></svg>)}</div>;
}
function Kites() {
  const K = [[6, 30, '#ffd23f', '#e4572e', 1], [21, 14, '#ff6f91', '#845ec2', 0.72], [72, 12, '#7ae582', '#00798c', 0.8], [88, 34, '#ffd23f', '#d1495b', 1.05], [33, 72, '#fff', '#ef476f', 0.5], [66, 70, '#f9c74f', '#0b3c5d', 0.55]];
  return <>{K.map(([x, y, a, b, s], i) => <svg key={i} className="ap-kite" viewBox="0 0 60 92" style={{ left: `${x}%`, top: `${y - 14}%`, width: 46 * s, animationDelay: `${i * -1.3}s` }}><path d="M30 2l26 28-26 30L4 30z" fill={a} /><path d="M30 2v58L4 30z" fill={b} /><path d="M4 30q26-14 52 0M30 2v58" fill="none" stroke="#fff" strokeOpacity=".7" /><path d="M30 60l-7 10h14zM30 70q9 8-1 20" fill={b} stroke={b} /></svg>)}</>;
}
function Colours() {
  const P = [[3, 20, 120, '#ff4d8d'], [17, 84, 92, '#ffb400'], [34, 2, 74, '#31c48d'], [63, 4, 88, '#7c5cff'], [80, 86, 110, '#ff4d8d'], [96, 18, 128, '#22b8e0'], [49, 102, 80, '#ffb400']];
  return <>{P.map(([x, y, r, c], i) => <svg key={i} className="ap-puff" viewBox="-60 -60 120 120" style={{ left: `calc(${x}% - ${r / 2}px)`, top: `calc(${y}% - ${r / 2}px)`, width: r }}><path fill={c} d="M-8-46C10-60 22-40 34-34c14 6 22 20 12 34-4 8 6 20-6 32-10 10-22 4-32 12-12 8-26-2-32-12-8-10-24-10-24-26 0-12 10-16 10-26 0-16 16-16 30-26z" />{every(9, (k) => <circle key={k} cx={Math.cos(k * 2.4) * (44 + (k % 3) * 6)} cy={Math.sin(k * 2.4) * (44 + (k % 4) * 4)} r={2 + (k % 3)} fill={c} />)}</svg>)}</>;
}
const Flags = () => <svg><defs><pattern id="ap-flags" width="132" height="52" patternUnits="userSpaceOnUse"><path d="M0 4q66 14 132 0" fill="none" stroke="#8a94a8" strokeWidth="1.6" />{[['#ff8a1f', 6, 6], ['#ffffff', 48, 10], ['#138a3c', 90, 8]].map(([c, x, y]) => <path key={c} d={`M${x} ${y}h36l-18 32z`} fill={c} stroke="#c6ccd8" strokeWidth=".7" />)}</pattern></defs><rect width="100%" height="52" fill="url(#ap-flags)" /></svg>;
const Snow = () => <>{every(34, (i) => <i key={i} className="ap-flake" style={{ left: `${(i * 37) % 100}%`, width: 4 + (i % 4) * 2, height: 4 + (i % 4) * 2, animationDuration: `${5 + (i % 5)}s`, animationDelay: `${-((i * 1.7) % 9)}s` }} />)}<svg className="ap-drift" viewBox="0 0 1200 30" preserveAspectRatio="none"><path fill="#fff" d="M0 30V18q150-20 300-4t300-2 300 2 300-6v22z" /></svg></>;

const ART = { toran: Toran, diyas: Diyas, lights: Lights, kites: Kites, colours: Colours, flags: Flags, snow: Snow };
export default function Festive({ o }) {
  const Art = ART[o.art];
  return <div className="ap ap-fest" data-art={o.art}><div aria-hidden="true"><Art /></div>{o.say ? <p>{o.say}</p> : null}</div>;
}
