// Manage › Menu › Menu languages (restaurants): which languages guests can pick
// on the table page, and every dish's name in each. PocketLink writes the names;
// the owner reads them once and corrects them. Mockup: canvas
// Qf2yCb3EiepaobRhxrSNim, "Menu languages".
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronRight, Languages, Loader2, Utensils } from 'lucide-react';
import { pinColors } from '../../utils/pinGate';
import { inr } from '../../utils/dine';
import { LANGS, hasNames, namesChecked, shopLangs } from '../../utils/menuText';
import { PARALLEL, applyWritten, batchesOf, namesToWrite, withChecked } from '../../utils/menuNames';
import { WRITE_ERRORS, writeNames } from '../../utils/menuNamesService';

const card = 'bg-white rounded-2xl border border-gray-100 shadow-sm';
const labelOf = (x) => x?.label || x?.name || '';
const catsOf = (config) => (config.categories || []).filter((c) => c && c.id && c.id !== 'all');
const dishCount = (n) => `${n} ${n === 1 ? 'dish' : 'dishes'}`;

/** The way in, on top of the Menu tab. */
export function MenuLanguagesCard({ config, themeColor, onOpen }) {
  const colors = pinColors(themeColor);
  const langs = shopLangs(config);
  const products = (config.products || []).filter((p) => p?.name);
  const need = namesToWrite(config, langs).length;
  const checked = products.filter((p) => namesChecked(p, langs)).length;
  return (
    <button type="button" onClick={onOpen} className={`${card} w-full p-4 flex items-center gap-3.5 text-left hover:border-gray-300`}>
      <span className="w-11 h-11 rounded-xl grid place-items-center flex-shrink-0" style={{ backgroundColor: `${colors.accent}1a`, color: colors.button }}><Languages size={21} /></span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-extrabold text-gray-900">Menu languages</span>
        <span className="block text-[13px] text-gray-600 leading-snug">
          {need > 0 ? 'Let guests read the menu in their own language. PocketLink writes the names for you.' : `Guests can read the menu in ${langs.length} ${langs.length === 1 ? 'language' : 'languages'}. You checked ${checked} of ${dishCount(products.length)}.`}
        </span>
      </span>
      <ChevronRight size={18} className="text-gray-500 flex-shrink-0" />
    </button>
  );
}

export default function MenuLanguages({ slug, pin, config, themeColor, onSaveWith, saveStatus, saveError, onBack }) {
  const colors = pinColors(themeColor);
  const langs = shopLangs(config);
  const [open, setOpen] = useState(null);          // 'd:12' | 'c:starters'
  const [writing, setWriting] = useState(null);    // { done, total }
  const [err, setErr] = useState('');
  const latest = useRef({ config, onSaveWith });
  const alive = useRef(true);
  useEffect(() => { latest.current = { config, onSaveWith }; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { window.scrollTo({ top: 0 }); }, []);

  const saving = saveStatus === 'saving';
  const locked = saving || Boolean(writing);
  const products = (config.products || []).filter((p) => p?.name);
  const cats = catsOf(config);
  const need = namesToWrite(config, langs);
  const checked = products.filter((p) => namesChecked(p, langs)).length;
  const catLabel = (id) => labelOf(cats.find((c) => c.id === id));

  const toggle = (code) => {
    const next = langs.includes(code) ? langs.filter((c) => c !== code) : [...langs, code];
    if (next.length) onSaveWith({ menuLangs: LANGS.map((l) => l.code).filter((c) => next.includes(c)) });
  };

  // A few names per request, three requests at a time, saved after each round,
  // so leaving half way keeps what is already written.
  const write = async () => {
    const list = namesToWrite(config, langs);
    const total = list.length;
    setErr(''); setOpen(null); setWriting({ done: 0, total });
    const rounds = batchesOf(batchesOf(list), PARALLEL);
    let done = 0; let failed = '';
    for (const round of rounds) {
      const answers = await Promise.all(round.map((items) => writeNames(slug, pin, langs, items)));
      if (!alive.current) return;
      const written = Object.assign({}, ...answers.map((a) => a.items || {}));
      failed = answers.find((a) => a.error)?.error || failed;
      if (Object.keys(written).length) await latest.current.onSaveWith(applyWritten(latest.current.config, written, langs));
      if (!alive.current) return;
      done += Object.keys(written).length;
      setWriting({ done, total });
      if (failed && WRITE_ERRORS[failed]) break;
    }
    setWriting(null);
    if (failed) setErr(WRITE_ERRORS[failed] || (done ? `${done} of ${total} are written. Press the button again for the rest.` : 'The names could not be written just now. Please try again in a minute.'));
  };

  const entries = [
    ...cats.map((c) => ({ key: `c:${c.id}`, x: c, title: labelOf(c), sub: 'Category' })),
    ...products.map((p) => ({ key: `d:${p.id}`, x: p, title: p.name, sub: [inr(p.price), catLabel(p.category)].filter(Boolean).join(' · '), image: p.image })),
  ];
  const stateOf = (x) => (!hasNames(x, langs) ? 'need' : x.names.ok ? 'ok' : 'check');

  const saveOne = async (entry, draft) => {
    const swap = (list) => list.map((x) => (x === entry.x ? withChecked(x, draft, entry.title) : x));
    const at = entries.findIndex((e) => e.key === entry.key);
    const nextUp = [...entries.slice(at + 1), ...entries.slice(0, at)].find((e) => stateOf(e.x) === 'check');
    await onSaveWith(entry.key.startsWith('c:') ? { categories: swap(config.categories) } : { products: swap(config.products) });
    if (alive.current) setOpen(nextUp?.key || null);
  };

  return (
    <div className="space-y-3 max-w-2xl">
      <div className="flex items-center gap-1">
        <button type="button" onClick={onBack} aria-label="Back to the menu" className="w-11 h-11 -ml-2 grid place-items-center text-gray-900"><ArrowLeft size={20} /></button>
        <h2 className="text-lg font-extrabold text-gray-900">Menu languages</h2>
      </div>

      <div className={`${card} p-4`}>
        <p className="text-[14.5px] font-bold text-gray-900">Guests can read the menu in</p>
        <p className="text-[13px] text-gray-600 mb-3">Tap to show or hide a language. Guests pick theirs when they open the table link.</p>
        <div className="flex flex-wrap gap-2">
          {LANGS.map((l) => {
            const on = langs.includes(l.code);
            return (
              <button key={l.code} type="button" lang={l.code} aria-pressed={on} aria-label={l.en} onClick={() => toggle(l.code)} disabled={locked || (on && langs.length === 1)}
                className={`min-h-[44px] px-3.5 rounded-full border-2 text-[15px] font-bold disabled:opacity-60 ${on ? '' : 'border-gray-200 bg-white text-gray-600'}`}
                style={on ? { borderColor: colors.button, backgroundColor: `${colors.accent}14`, color: colors.button } : undefined}>{l.name}</button>
            );
          })}
        </div>
      </div>

      <div className={`${card} p-4`}>
        {writing ? (
          <div aria-live="polite">
            <p className="text-[14.5px] font-bold text-gray-900 flex items-center gap-2"><Loader2 size={17} className="animate-spin" /> Writing the names: {writing.done} of {writing.total}</p>
            <Bar value={writing.done / writing.total} color={colors.button} />
            <p className="mt-2.5 text-[13px] text-gray-600">Keep this page open. A long menu can take a few minutes. What is written is saved as it goes.</p>
          </div>
        ) : need.length > 0 ? (
          <>
            <p className="text-[14.5px] font-bold text-gray-900">{need.length} {need.length === 1 ? 'name is' : 'names are'} not written yet</p>
            <p className="mt-1 text-[13px] text-gray-600 leading-relaxed">PocketLink writes every dish and category in the languages above. Until then guests see your own spelling.</p>
            <button type="button" onClick={write} disabled={saving} className="mt-3 w-full h-12 rounded-xl text-white text-[15px] font-bold disabled:opacity-60" style={{ backgroundColor: colors.button }}>Write the names for me</button>
          </>
        ) : (
          <>
            <div className="flex justify-between items-baseline gap-3"><p className="text-[14.5px] font-bold text-gray-900">Checked by you</p><p className="text-sm font-bold text-gray-900">{checked} of {dishCount(products.length)}</p></div>
            <Bar value={products.length ? checked / products.length : 0} color="#047857" />
            <p className="mt-2.5 text-[13px] text-gray-600 leading-relaxed">Read the names once and correct what your guests would not say. Ask someone who reads the language if you do not.</p>
          </>
        )}
        {err && <p role="alert" className="mt-3 text-[13px] font-semibold text-red-700">{err}</p>}
        {saveStatus === 'error' && <p role="alert" className="mt-3 text-[13px] font-semibold text-red-700">Not saved. {saveError}</p>}
      </div>

      <div className={`${card} overflow-hidden divide-y divide-gray-100`}>
        {entries.map((e) => (
          <div key={e.key}>
            <button type="button" onClick={() => setOpen(open === e.key ? null : e.key)} aria-expanded={open === e.key} disabled={Boolean(writing)}
              className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-gray-50 disabled:opacity-60">
              {e.image ? <img src={e.image} alt="" loading="lazy" className="w-11 h-11 rounded-xl object-cover bg-gray-100 flex-shrink-0" />
                : <span className="w-11 h-11 rounded-xl bg-gray-100 text-gray-500 grid place-items-center flex-shrink-0"><Utensils size={18} /></span>}
              <span className="flex-1 min-w-0"><span className="block text-[14.5px] font-bold text-gray-900 truncate">{e.title}</span><span className="block text-[12.5px] text-gray-600 truncate">{e.sub}</span></span>
              <Status s={stateOf(e.x)} />
            </button>
            {open === e.key && <Editor key={JSON.stringify([e.x.names, e.x.about])} entry={e} langs={langs} colors={colors} saving={saving} onSave={(draft) => saveOne(e, draft)} />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Bar({ value, color }) {
  return <div className="mt-2.5 h-2 rounded-full bg-gray-200 overflow-hidden"><div className="h-2 rounded-full transition-all" style={{ width: `${Math.round(value * 100)}%`, backgroundColor: color }} /></div>;
}

function Status({ s }) {
  if (s === 'ok') return <span className="inline-flex items-center gap-1 text-[12.5px] font-bold text-emerald-700 flex-shrink-0"><Check size={15} strokeWidth={3} /> Checked</span>;
  return <span className={`h-7 px-2.5 rounded-full inline-flex items-center text-[12px] font-bold flex-shrink-0 ${s === 'need' ? 'bg-gray-100 text-gray-700' : 'bg-amber-100 text-amber-900'}`}>{s === 'need' ? 'Not written' : 'Please check'}</span>;
}

function Editor({ entry, langs, colors, saving, onSave }) {
  const { x, title } = entry;
  const kept = (box, src) => (box && String(box.src || '').trim() === String(src || '').trim() ? box : {});
  const [names, setNames] = useState(() => kept(x.names, title));
  const [about, setAbout] = useState(() => kept(x.about, x.description));
  const rows = LANGS.filter((l) => langs.includes(l.code));
  const field = 'w-full border border-gray-300 rounded-xl px-3 text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-gray-200';
  return (
    <div className="px-4 pb-4 space-y-3 bg-gray-50/60 border-t border-gray-100 pt-3">
      {rows.map((l) => (
        <label key={l.code} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-2.5">
          <span className="text-[13.5px] font-semibold text-gray-700">{l.en}</span>
          <input lang={l.code} value={names[l.code] || ''} maxLength={90} placeholder={l.code === 'en' ? title : 'Not written'} onChange={(e) => { const v = e.target.value; setNames((n) => ({ ...n, [l.code]: v })); }} className={`${field} h-[46px] text-[17px] font-medium`} />
        </label>
      ))}
      {/thali/i.test(title) && langs.includes('ta') && (
        <p className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2.5 text-[13.5px] leading-relaxed text-amber-950">In Tamil the word “thali” also means a wedding necklace, so the menu says <b lang="ta">சாப்பாடு</b> (a full meal).</p>
      )}
      {x.description && (
        <details className="rounded-xl border border-gray-200 bg-white">
          <summary className="px-3 py-3 text-[13.5px] font-bold text-gray-900 cursor-pointer">Description: {x.description}</summary>
          <div className="px-3 pb-3 space-y-2.5">
            {rows.filter((l) => l.code !== 'en' || about.en).map((l) => (
              <label key={l.code} className="block">
                <span className="block text-[12.5px] font-semibold text-gray-700 mb-1">{l.en}</span>
                <textarea lang={l.code} rows={2} maxLength={160} value={about[l.code] || ''} onChange={(e) => { const v = e.target.value; setAbout((n) => ({ ...n, [l.code]: v })); }} className={`${field} py-2 text-[15px] resize-none`} />
              </label>
            ))}
          </div>
        </details>
      )}
      <button type="button" onClick={() => onSave({ names, about })} disabled={saving} className="w-full h-12 rounded-xl text-white text-[15px] font-bold disabled:opacity-60" style={{ backgroundColor: colors.button }}>
        {saving ? 'Saving…' : 'These are right'}
      </button>
    </div>
  );
}
