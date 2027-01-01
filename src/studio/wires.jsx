// Small drawings of the parts a theme can use, so a choice is seen and not read.
// b x y w h r: strong box; s: soft box; c x y r: strong circle; o: soft circle;
// l x y w: a line of words; h x y w: a heading; p d: a path; k d: a drawn line.
const SHOW = {
  // tops
  'hero-square': 's 0 0 48 34 3;h 5 10 15;h 5 15 11;l 5 21 13;b 5 25 9 4 1;b 27 6 16 22 2', 'hero-arch': 's 0 0 48 34 3;h 5 11 15;l 5 17 13;b 5 23 9 4 1;p M27 30V15a8 8 0 0 1 16 0v15z', 'hero-banner': 's 0 0 48 34 3;b 4 5 40 24 3;w 8 18 17;w 8 22 11', 'hero-words': 's 0 0 48 34 3;h 9 10 30;h 14 15 20;b 19 22 10 4 1',
  'hero-case': 'b 0 0 48 34 3;w 13 20 22;w 17 24 14', 'hero-side': 's 0 0 48 34 3;h 5 11 14;l 5 17 12;b 5 22 9 4 1;b 25 0 23 34 0', 'hero-big': 's 0 0 48 34 3;b 5 6 30 7 1;b 5 15 24 7 1;b 32 14 11 14 1;l 5 27 16', 'hero-pages': 'b 2 3 14 20 0;b 17 3 14 20 0;b 32 3 14 20 0;h 2 27 20',
  'hero-fan': 's 0 0 48 34 3;q 19 7 12 17 -14;q 29 7 12 17 14;b 24 5 12 18 1;h 4 14 13;l 4 19 11', 'hero-box': 's 0 0 48 34 3;h 4 12 14;l 4 17 12;b 23 6 10 10 1;b 34 6 10 10 1;b 23 18 10 10 1;b 34 18 10 10 1', 'hero-label': 's 0 0 48 34 3;b 4 4 40 26 4;w 8 12 14;w 8 17 10;v 34 17 8', 'hero-stitch': 's 0 0 48 34 3;h 4 12 15;l 4 17 12;d 25 6 18 22;b 28 9 12 16 0',
  'hero-petals': 's 0 0 48 34 3;h 4 12 15;l 4 17 12;f 34 17 12;c 34 17 7', 'hero-offers': 'b 2 4 44 12 3;s 2 18 21 12 3;s 25 18 21 12 3',
  // headers
  'header-centre': 's 0 0 48 34 3;k M4 9h5M4 12h5;h 16 9 16;c 42 10 2', 'header-mast': 's 0 0 48 34 3;h 10 7 28;l 9 15 7;l 20 15 7;l 31 15 7', 'header-bold': 's 0 0 48 34 3;c 7 10 3;h 12 9 14;c 37 10 2;c 43 10 2', 'header-tworow': 's 0 0 48 34 3;c 7 8 3;h 12 7 10;b 27 5 16 6 3;l 5 17 7;l 15 17 7;l 25 17 7', 'header-search': 'b 0 0 48 22 3;w 5 6 14;e 4 11 40 7 3', 'header-split': 'b 0 0 48 34 3;w 16 6 16;w 4 6 5;w 39 6 5',
  // footers
  'footer-simple': 's 0 12 48 22 3;h 5 18 14;l 5 24 20;l 5 28 12', 'footer-columns': 's 0 8 48 26 3;h 4 13 9;l 4 19 9;l 4 23 7;h 19 13 9;l 19 19 9;l 19 23 7;h 34 13 9;l 34 19 9;l 34 23 7', 'footer-bigname': 'b 0 8 48 26 3;w 5 14 10;w 20 14 10;u 5 20 38 9',
  // product cards
  'card-plain': 'b 14 2 20 17 2;l 14 22 15;b 14 27 20 5 2', 'card-outline': 'b 14 2 20 17 1;l 17 22 14;n 14 27 20 5 1', 'card-hair': 'b 14 2 20 17 0;l 17 22 14;k M14 29.5h20', 'card-tint': 'b 14 2 20 17 2;l 14 22 15;s 14 27 20 5 2', 'card-ink': 'b 14 2 20 20 0;l 14 25 15;l 14 30 7', 'card-box': 'n 11 1 26 32 3;b 14 4 20 14 2;l 14 21 14;b 14 26 9 4 2', 'card-hard': 'j 12 1 23 31;b 14 3 19 15 0;l 14 21 14;b 14 26 19 4 0', 'card-plus': 'b 14 2 20 21 3;v 30 19 3.4;l 14 26 15;l 14 30 8', 'card-packet': 's 11 1 26 32 2;b 14 6 20 13 1;k M11 3.5h26;l 14 22 14;b 14 27 20 4 1', 'card-stitch': 'd 12 1 24 20;b 15 4 18 14 0;l 14 24 14;n 14 28 20 4 1',
  // sections
  circles: 'c 8 14 6;c 24 14 6;c 40 14 6;l 4 24 8;l 20 24 8;l 36 24 8', arches: 'p M2 24V12a6 6 0 0 1 12 0v12z;p M18 24V12a6 6 0 0 1 12 0v12z;p M34 24V12a6 6 0 0 1 12 0v12z;l 4 28 8;l 20 28 8;l 36 28 8', swatches: 'd 2 6 12 14;d 18 6 12 14;d 34 6 12 14;b 4 8 8 10 0;b 20 8 8 10 0;b 36 8 8 10 0;l 4 25 8;l 20 25 8;l 36 25 8', diamonds: 'p M8 5l8 9-8 9-8-9z;p M24 5l8 9-8 9-8-9z;p M40 5l8 9-8 9-8-9z;l 4 27 8;l 20 27 8;l 36 27 8',
  tiles: 'b 2 3 21 13 2;b 25 3 21 13 2;b 2 18 21 13 2;b 25 18 21 13 2;w 5 11 9;w 28 11 9;w 5 26 9;w 28 26 9', colour: 's 2 6 10 22 2;b 14 6 10 22 2;s 26 6 10 22 2;b 38 6 8 22 2', pair: 'b 2 4 21 26 2;b 25 4 21 26 2;w 5 24 11;w 28 24 11', rows: 'h 2 3 12;b 2 7 9 8 1;b 13 7 9 8 1;b 24 7 9 8 1;b 35 7 9 8 1;h 2 19 12;b 2 23 9 8 1;b 13 23 9 8 1;b 24 23 9 8 1;b 35 23 9 8 1',
  loved: 'h 2 4 16;b 2 10 9 13 1;b 14 10 9 13 1;b 26 10 9 13 1;b 38 10 9 13 1;l 2 26 7;l 14 26 7;l 26 26 7;l 38 26 7', rail: 'h 2 4 16;b 2 10 13 15 1;b 18 10 13 15 1;b 34 10 14 15 1;k M40 30l3-2-3-2', top5: 'h 2 3 16;c 4 12 2;l 9 11 24;c 4 18 2;l 9 17 20;c 4 24 2;l 9 23 26;c 4 30 2;l 9 29 18', star: 's 0 2 48 30 2;b 4 6 18 22 1;h 26 11 17;l 26 17 13;b 26 22 10 4 1', deals: 'h 2 4 14;b 2 10 13 16 1;b 18 10 13 16 1;b 34 10 13 16 1;e 3 11 6 4 1;e 19 11 6 4 1;e 35 11 6 4 1', saving: 's 0 2 48 30 2;h 4 9 17;l 4 15 12;b 4 21 10 5 1;b 27 6 17 22 1;e 28 7 8 5 1', budget: 'b 2 8 13 18 2;s 17.5 8 13 18 2;b 33 8 13 18 2',
  wall: 'b 1 3 15 13 0;b 17 3 15 13 0;b 33 3 14 13 0;b 1 17 15 14 0;b 17 17 15 14 0;b 33 17 14 14 0', strip: 'b 2 6 17 22 1;b 21 6 17 22 1;b 40 6 8 22 1', pages: 'b 2 3 24 28 0;b 29 3 17 12 0;b 29 18 17 13 0', band: 'b 0 5 48 24 0;w 13 14 22;e 19 19 10 4 1',
  say: 'h 5 11 38;h 10 17 28', facts: 'c 7 12 3;c 20 12 3;c 33 12 3;c 44 12 3;l 3 20 8;l 16 20 8;l 29 20 8;l 41 20 6', ticker: 'b 0 12 48 10 0;w 3 16 10;w 17 16 10;w 31 16 10', ask: 's 2 7 44 20 3;h 7 13 18;l 7 18 14;b 31 14 11 6 3', visit: 's 2 4 22 26 2;h 28 8 16;l 28 14 14;l 28 18 10;b 28 23 11 5 1;c 13 15 4', line: 'k M0 17q4-6 8 0t8 0 8 0 8 0 8 0 8 0',
  // edges, patterns, photo shapes
  'edge-': 's 2 4 44 26 0;b 2 4 44 13 0', 'edge-bottom': 's 2 4 44 26 0;p M2 4h44v12a5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0z', 'edge-wave': 's 2 4 44 26 0;p M2 4h44v13c-7 0-7 7-14.6 7S24 17 17 17s-7.5 7-15 7z', 'edge-zigzag': 's 2 4 44 26 0;p M2 4h44v12l-5.5 6-5.5-6-5.5 6-5.5-6-5.5 6-5.5-6-5.5 6L2 16z', 'edge-slant': 's 2 4 44 26 0;p M2 4h44v10L2 26z',
  'cut-': 'b 14 4 20 26 1', 'cut-arch': 'p M14 30V14a10 10 0 0 1 20 0v16z', 'cut-round': 'c 24 17 13', 'ratio-1/1': 'b 13 6 22 22 1', 'ratio-4/5': 'b 14 4 20 26 1', 'ratio-3/4': 'b 14.5 3 19 28 1', 'ratio-4/3': 'b 9 7 30 21 1',
  products: 'h 2 3 14;b 2 8 13 9 1;b 17.5 8 13 9 1;b 33 8 13 9 1;b 2 20 13 9 1;b 17.5 20 13 9 1;b 33 20 13 9 1', header: 's 0 8 48 18 3;h 5 15 14;c 36 17 2;c 42 17 2', footer: 's 0 8 48 18 3;h 5 13 12;l 5 19 18;l 30 13 12',
};
const petals = (x, y, r) => Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx={x} cy={y - r + 2.2} rx="2" ry="3.4" transform={`rotate(${i * 30} ${x} ${y})`} />);
function draw(item, i) {
  const k = item[0]; const rest = item.slice(2); const [x, y, w, h, r] = rest.split(' ').map(Number);
  const light = { fill: 'var(--wb, #131c17)', opacity: 1 };
  if (k === 'p') return <path key={i} d={rest} opacity=".82" />; if (k === 'k') return <path key={i} d={rest} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />;
  if (k === 'b') return <rect key={i} x={x} y={y} width={w} height={h} rx={r} opacity=".82" />; if (k === 's') return <rect key={i} x={x} y={y} width={w} height={h} rx={r} opacity=".2" />; if (k === 'e') return <rect key={i} x={x} y={y} width={w} height={h} rx={r} {...light} />; if (k === 'u') return <rect key={i} x={x} y={y} width={w} height={h} rx="1" {...light} opacity=".8" />;
  if (k === 'n') return <rect key={i} x={x} y={y} width={w} height={h} rx={r} fill="none" stroke="currentColor" strokeWidth="1.3" />; if (k === 'j') return <g key={i}><rect x={x + 2} y={y + 2} width={w} height={h - 1} /><rect x={x} y={y} width={w} height={h - 1} {...light} stroke="currentColor" strokeWidth="1.5" /></g>; if (k === 'd') return <rect key={i} x={x} y={y} width={w} height={h} fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2.4 1.8" />;
  if (k === 'q') return <rect key={i} x={x} y={y} width={w} height={h} rx="1" opacity=".5" transform={`rotate(${r} ${x + w / 2} ${y + h})`} />;
  if (k === 'l') return <rect key={i} x={x} y={y} width={w} height="1.8" rx=".9" opacity=".6" />; if (k === 'h') return <rect key={i} x={x} y={y} width={w} height="2.8" rx="1" />; if (k === 'w') return <rect key={i} x={x} y={y} width={w} height="2.2" rx="1" {...light} />;
  if (k === 'c') return <circle key={i} cx={x} cy={y} r={w} opacity=".82" />; if (k === 'v') return <circle key={i} cx={x} cy={y} r={w} {...light} />; if (k === 'f') return <g key={i} opacity=".5">{petals(x, y, w)}</g>;
  return null;
}
/** One drawing. Nothing when there is none for it. */
export default function Wire({ k, className = '' }) {
  return SHOW[k] ? <svg viewBox="0 0 48 34" fill="currentColor" aria-hidden="true" className={`st-wire ${className}`}>{SHOW[k].split(';').map(draw)}</svg> : null;
}
