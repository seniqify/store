// Manage › Tables › Settings: who checks a table's order before the kitchen gets
// it, the waiters and their PINs, the parts of the kitchen, the bill
// (GST, FSSAI number, tip), what guests see on the table page (Google review,
// Instagram, Wi-Fi) and the kitchen screen's own PIN.
import { useEffect, useState } from 'react';
import { ChevronLeft, ChefHat, Copy, Check, ExternalLink } from 'lucide-react';
import { pinColors } from '../../utils/pinGate';
import { hashPin } from '../../utils/pinHash';
import { restaurantModes } from '../../utils/dine';
import { dineBoard, dineOffSet, dineSettingsSave } from '../../utils/dineService';
import { placeCats } from '../../utils/dineFlow';
import DineParts from './DineParts';
import DineWaiters from './DineWaiters';

const FIELDS = ['firstOrder', 'undoSec', 'callMin', 'gstOn', 'gstRate', 'gstin', 'fssai', 'tipOn', 'googleReviewUrl', 'instagram', 'wifiName', 'wifiPass'];
const pick = (s = {}) => ({
  firstOrder: s.firstOrder || 'every', undoSec: s.undoSec || 60, callMin: s.callMin || 3, gstOn: Boolean(s.gstOn), gstRate: String(s.gstRate ?? 5), gstin: s.gstin || '',
  fssai: s.fssai || '', tipOn: s.tipOn !== false, googleReviewUrl: s.googleReviewUrl || '', instagram: s.instagram || '',
  wifiName: s.wifiName || '', wifiPass: s.wifiPass || '',
});

function Switch({ on, onChange, label, sub }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex-1 min-w-0"><span className="block text-sm font-bold text-gray-900">{label}</span>{sub && <span className="block text-xs text-gray-600 leading-relaxed mt-0.5">{sub}</span>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
        className={`relative w-[50px] h-[30px] rounded-full flex-shrink-0 transition-colors ${on ? 'bg-green-700' : 'bg-gray-400'}`}>
        <span className={`absolute top-[3px] w-6 h-6 rounded-full bg-white shadow transition-all ${on ? 'left-[23px]' : 'left-[3px]'}`} />
      </button>
    </div>
  );
}

function Field({ id, label, hint, ...rest }) {
  return (
    <div>
      <label htmlFor={id} className="block text-[12.5px] font-bold text-gray-700 mb-1">{label}{hint && <span className="font-normal text-gray-600"> {hint}</span>}</label>
      <input id={id} {...rest} className="w-full h-11 border border-gray-300 rounded-xl px-3 text-sm focus:outline-none focus:ring-2 focus:ring-gray-200" />
    </div>
  );
}

function Choice({ id, label, sub, value, options, unit, onChange }) {
  return (
    <div className="flex items-center gap-3 pt-1.5">
      <label htmlFor={id} className="flex-1 min-w-0"><span className="block text-sm font-bold text-gray-900">{label}</span><span className="block text-xs text-gray-600">{sub}</span></label>
      <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 rounded-xl border border-gray-300 bg-white px-3 text-base font-semibold">
        {options.map((n) => <option key={n} value={n}>{n} {unit}</option>)}
      </select>
    </div>
  );
}

export default function DineSettings({ slug, pin, themeColor, board, config = {}, onSaveWith, saveStatus, onBack }) {
  const colors = pinColors(themeColor);
  const [f, setF] = useState(() => pick(board?.settings));
  const [pinSet, setPinSet] = useState(Boolean(board?.settings?.kitchenPinSet));
  const [parts, setParts] = useState(board?.settings?.parts || []);
  const [waiters, setWaiters] = useState(board?.settings?.waiters || []);
  const [off, setOff] = useState(board?.settings?.off || []);
  const [kpin, setKpin] = useState('');
  const cats = (config.categories || []).filter((c) => c.id !== 'all');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (board) return undefined;
    let alive = true;
    dineBoard(slug, pin)
      .then((b) => { if (alive) { setF(pick(b.settings)); setPinSet(Boolean(b.settings?.kitchenPinSet)); setParts(b.settings?.parts || []); setWaiters(b.settings?.waiters || []); setOff(b.settings?.off || []); } })
      .catch((e) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setNote(''); };
  const kitchenUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/${slug}/kitchen`;

  const save = async (kitchenPin = '') => {
    setErr(''); setNote('');
    if (kpin && !/^\d{4}$/.test(kpin)) { setErr('The kitchen PIN has 4 digits.'); return; }
    setBusy(true);
    try {
      const body = Object.fromEntries(FIELDS.map((k) => [k, f[k]]));
      if (!String(body.gstRate).trim()) body.gstRate = '5';
      body.parts = placeCats(parts, cats);
      const s = await dineSettingsSave(slug, pin, body, kitchenPin === null ? null : kpin);
      setF(pick(s)); setParts(s.parts || []); setPinSet(Boolean(s.kitchenPinSet)); setKpin('');
      setNote(kitchenPin === null ? 'Kitchen PIN removed. Only your own PIN opens the kitchen screen now.' : 'Saved.');
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const back = async (id) => {
    setErr('');
    try { setOff(await dineOffSet(slug, await hashPin(pin), id, false)); } catch (e) { setErr(e.message); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(kitchenUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* not allowed */ } };
  const radio = (on) => `flex items-start gap-3 px-3 py-2.5 rounded-xl cursor-pointer ${on ? 'border-2' : 'border border-gray-200'}`;

  return (
    <div className="space-y-4 pb-6">
      <button type="button" onClick={onBack} className="h-10 -ml-1 pr-3 flex items-center gap-1 text-sm font-bold text-gray-700"><ChevronLeft size={18} /> Tables</button>
      <h2 className="text-xl font-extrabold text-gray-900">Restaurant settings</h2>

      <fieldset className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-2">
        <legend className="sr-only">New orders from a table</legend>
        <p className="text-sm font-extrabold text-gray-900 mb-1">New orders from a table</p>
        {[
          ['every', 'Staff check every order', 'A waiter (or you) confirms or corrects it, then it goes to the kitchen.'],
          ['waiter', 'Staff check only the first order', 'The first order of each table is checked. The next ones go straight in.'],
          ['kitchen', 'Straight to the kitchen', 'For small places without a waiter. The guest gets a short time to undo.'],
        ].map(([v, t, sub]) => (
          <label key={v} className={radio(f.firstOrder === v)} style={f.firstOrder === v ? { borderColor: colors.button, backgroundColor: `${colors.accent}0d` } : undefined}>
            <input type="radio" name="dine-first" checked={f.firstOrder === v} onChange={() => set('firstOrder', v)} className="w-[18px] h-[18px] mt-0.5" style={{ accentColor: colors.button }} />
            <span><span className="block text-sm font-bold text-gray-900">{t}</span><span className="block text-xs text-gray-600 leading-relaxed">{sub}</span></span>
          </label>
        ))}
        {f.firstOrder !== 'kitchen' && (
          <Choice id="dine-call" label="Call me if nobody checks for" sub={waiters.length ? 'Your phone rings when no waiter has answered.' : 'Without waiters, your phone rings at once.'}
            value={f.callMin} options={[2, 3, 5]} unit="min" onChange={(v) => set('callMin', v)} />
        )}
        {f.firstOrder !== 'every' && (
          <Choice id="dine-undo" label="Guest can undo for" sub="When nobody checks the order." value={f.undoSec} options={[30, 60, 90]} unit="sec" onChange={(v) => set('undoSec', v)} />
        )}
      </fieldset>

      <DineWaiters slug={slug} pin={pin} waiters={waiters} colors={colors} onSettings={(s) => setWaiters(s.waiters || [])} />

      {off.length > 0 && (
        <div className="bg-white rounded-2xl border border-amber-300 shadow-sm p-4 space-y-2">
          <p className="text-sm font-extrabold text-gray-900">Sold out today</p>
          {off.map((id) => {
            const name = (config.products || []).find((p) => String(p.id) === String(id))?.name || 'A dish';
            return (
              <div key={id} className="flex items-center gap-3">
                <span className="flex-1 min-w-0 text-[15px] text-gray-900">{name}</span>
                <button type="button" onClick={() => back(id)} aria-label={`${name}: back on the menu`} className="h-11 px-3.5 rounded-xl border border-gray-300 bg-white text-[13px] font-bold">Back on the menu</button>
              </div>
            );
          })}
          <p className="text-xs text-gray-600">They come back by themselves tomorrow morning.</p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3.5">
        <p className="text-sm font-extrabold text-gray-900">The bill</p>
        <Switch on={f.gstOn} onChange={(v) => set('gstOn', v)} label="Add GST to table bills" sub="Shown as CGST + SGST halves. Most restaurants charge 5%." />
        {f.gstOn && (
          <div className="grid grid-cols-[100px_1fr] gap-2">
            <Field id="dine-gst-rate" label="GST %" inputMode="decimal" value={f.gstRate} onChange={(e) => set('gstRate', e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} />
            <Field id="dine-gstin" label="GSTIN" maxLength={15} value={f.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
          </div>
        )}
        <Field id="dine-fssai" label="FSSAI licence number" hint="printed on every bill" inputMode="numeric" maxLength={17} value={f.fssai} onChange={(e) => set('fssai', e.target.value)} />
        <Switch on={f.tipOn} onChange={(v) => set('tipOn', v)} label="Ask guests for an optional tip"
          sub="A service charge cannot be added by default under consumer rules, so guests choose a tip when they pay from the phone." />
      </div>

      {/* A cloud kitchen or tiffin service never shows dine-in: nothing to switch. */}
      {onSaveWith && restaurantModes({ ...config, dineIn: true }).includes('dinein') && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
          <p className="text-sm font-extrabold text-gray-900">On your main page</p>
          <Switch on={config.dineIn !== false} onChange={(v) => { if (saveStatus !== 'saving') onSaveWith({ dineIn: v }); }} label="Show Dine-in"
            sub="Next to Takeaway and Delivery. It shows the menu and tells guests to tap the card on their table. Saves at once." />
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <p className="text-sm font-extrabold text-gray-900">On the table page</p>
        <Field id="dine-review" label="Google review link" hint="from Google Business Profile › Ask for reviews" value={f.googleReviewUrl}
          placeholder="https://g.page/r/..." onChange={(e) => set('googleReviewUrl', e.target.value.trim())} />
        <Field id="dine-insta" label="Instagram" value={f.instagram} placeholder="@yourrestaurant" onChange={(e) => set('instagram', e.target.value.trim())} />
        <div className="grid grid-cols-2 gap-2">
          <Field id="dine-wifi" label="Wi-Fi name" maxLength={40} value={f.wifiName} onChange={(e) => set('wifiName', e.target.value)} />
          <Field id="dine-wifi-pass" label="Password" maxLength={40} value={f.wifiPass} onChange={(e) => set('wifiPass', e.target.value)} />
        </div>
        <p className="text-xs text-gray-600">Leave any of these empty and it does not show. Every guest sees the same Google button: Google does not allow asking only happy guests.</p>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-3">
        <div className="flex items-center gap-2"><ChefHat size={18} className="text-gray-800" /><p className="text-sm font-extrabold text-gray-900">Kitchen screen</p></div>
        <p className="text-[13px] text-gray-700 leading-relaxed">Open this link on any tablet, old phone or smart TV in the kitchen. Give the cooks a kitchen PIN, not your own: they see only orders, no money or settings. Every dish is its own card there. For paper slips, open the link on the computer or tablet your printer is connected to and tap the settings button at the top.</p>
        <div className="flex items-center gap-2">
          <span className="flex-1 min-w-0 h-11 rounded-xl bg-gray-100 px-3 flex items-center text-[13px] font-semibold text-gray-800 truncate">{kitchenUrl.replace(/^https?:\/\/(www\.)?/, '')}</span>
          <button type="button" onClick={copy} aria-label="Copy the kitchen link" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center">{copied ? <Check size={17} /> : <Copy size={17} />}</button>
          <a href={`/${slug}/kitchen`} target="_blank" rel="noopener noreferrer" aria-label="Open the kitchen screen" className="w-11 h-11 rounded-xl border border-gray-300 grid place-items-center"><ExternalLink size={17} /></a>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-40">
            <Field id="dine-kpin" label={pinSet ? 'New kitchen PIN' : 'Kitchen PIN'} type="password" inputMode="numeric" autoComplete="new-password"
              maxLength={4} value={kpin} onChange={(e) => setKpin(e.target.value.replace(/\D/g, '').slice(0, 4))} />
          </div>
          <span className={`text-xs font-bold pb-3 ${pinSet ? 'text-emerald-700' : 'text-orange-800'}`}>{pinSet ? 'A kitchen PIN is set' : 'No kitchen PIN yet: only your own PIN opens it'}</span>
          {pinSet && <button type="button" disabled={busy} onClick={() => save(null)} className="text-xs font-semibold text-gray-600 underline underline-offset-2 pb-3">Remove it</button>}
        </div>
      </div>

      <DineParts parts={parts} categories={cats} colors={colors} onChange={(p) => { setParts(p); setNote(''); }} />

      {err && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-800">{err}</p>}
      {note && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-900">{note}</p>}
      <button type="button" onClick={() => save()} disabled={busy}
        className="h-12 px-6 rounded-xl text-white text-sm font-extrabold disabled:opacity-50" style={{ backgroundColor: colors.button }}>
        {busy ? 'Saving…' : 'Save settings'}
      </button>
    </div>
  );
}
