import { useState } from 'react';
import { FESTIVALS, dayWords, indiaDay, nextFestivals, youtube } from '../../../apps/apps.mjs';
import { given } from '../../../apps/made.mjs';
import { BLOCKS } from '../../../looks/blocks.mjs';
import { photoAt } from '../../../looks/kit.js';
import { Choose, Part, Photo, Words } from './AppForm';

/**
 * What the owner fills in of something the team made in PocketLink Studio: a widget,
 * or a theme. `all`: what is asked (design.mjs, asked); `own`: the answers so far,
 * by the name of each. What is left empty keeps the words the team gave it.
 */
function Film({ a, value, onChange }) {
  const [text, setText] = useState(value ? `https://youtu.be/${value}` : ''); const bad = text.trim() && !youtube(text);
  return <Words label={a.ask} note={bad ? 'That is not a YouTube link.' : 'The link of one of your videos on YouTube.'} value={text} max={200} inputMode="url" placeholder="https://youtu.be/…" onChange={(v) => { setText(v.trim()); onChange(youtube(v)?.id || ''); }} />;
}
export default function Asked({ all, own, onChange, config, slug, color }) {
  const put = (id, v) => onChange({ ...own, [id]: v }); const goods = (config.products || []).filter((p) => p?.id != null && p.name);
  return all.map((a) => {
    const team = given(a); const has = typeof own[a.id] === 'string'; const value = has ? own[a.id] : team; const most = BLOCKS[a.p]?.t || BLOCKS[a.p]?.x || 360;
    if (a.p === 'photo') return <Photo key={a.id} label={a.ask} value={value || photoAt(a.x.src, { config, products: goods })?.src || ''} onChange={(v) => put(a.id, v)} slug={slug} config={config} color={color} />;
    if (a.p === 'product') return <Choose key={a.id} label={a.ask} value={value} onChange={(v) => put(a.id, v)} options={[['', 'Let the widget choose'], ...goods.slice(0, 400).map((p) => [String(p.id), p.name])]} />;
    if (a.p === 'video') return <Film key={a.id} a={a} value={value} onChange={(v) => put(a.id, v)} />;
    if (a.p === 'clock') return <Words key={a.id} label={a.ask} type="date" min={indiaDay()} note="It counts down to the end of this day." value={value} onChange={(v) => put(a.id, v)} />;
    const rows = a.p === 'list' ? 4 : a.p === 'text' ? (Math.max(team.length, value.length) > 110 ? 5 : 2) : a.p === 'bar' ? 2 : 0;
    return <Words key={a.id} label={a.ask} note={a.p === 'list' || (a.p === 'bar' && value.includes('\n')) ? 'One on every line.' : undefined} max={most} rows={rows} value={value} placeholder={team.replace(/\n/g, ', ') || undefined} onChange={(v) => put(a.id, v)} />;
  });
}

/** From and until when it shows: always, or the days of a festival, or days of their own. */
export function Days({ set, put, color }) {
  const today = indiaDay(); const some = Boolean(set.from || set.to); const next = nextFestivals(today).filter((f) => f[1]);
  const is = FESTIVALS.find(([, from, to]) => from === set.from && to === set.to)?.[0] || ''; const wrong = set.from && set.to && set.from > set.to;
  return (
    <Part title="On which days">
      <Choose label="It shows" value={some ? is || 'own' : ''} onChange={(v) => { const f = next.find((x) => x[0] === v); put(f ? { from: f[1], to: f[2] } : v ? { from: today, to: today } : { from: '', to: '', yr: false }); }}
        options={[['', 'Every day'], ...next.map(([n, from, to]) => [n, `${n}, ${dayWords(from)}${to === from ? '' : ` to ${dayWords(to)}`}`]), ...(is && !next.some((x) => x[0] === is) ? [[is, is]] : []), ['own', 'On days I choose']]} />
      {some && <>
        <div className="grid grid-cols-2 gap-4"><Words label="First day" type="date" value={set.from} onChange={(from) => put({ from })} /><Words label="Last day" type="date" value={set.to} min={set.from || undefined} onChange={(to) => put({ to })} /></div>
        {wrong ? <p role="alert" className="text-[13px] font-semibold text-rose-700">The last day is before the first day.</p>
          : set.from && set.to && <label className="flex items-center gap-3 min-h-11 text-[14px] text-gray-900"><input type="checkbox" checked={Boolean(set.yr)} onChange={(e) => put({ yr: e.target.checked })} className="w-5 h-5" style={{ accentColor: color }} />On the same days every year</label>}
        <p className="text-[13px] text-gray-500">It comes and goes by itself. Dates differ a little from place to place, so check them.</p>
      </>}
    </Part>
  );
}
