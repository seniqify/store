// App store: what shops can buy in Manage > App store (themes, widgets and
// connectors), at what price, and every sale. A price counts from the next purchase;
// shops that already bought keep what they have.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from './adminContext.js';
import { appStore, appStoreSet } from './adminService.js';
import { inr, num, whenLabel, canDo } from './adminLogic.js';
import { Chip, Kpi, Panel, Spinner, Notice, Empty } from './ui.jsx';
import { btn, input, label, th, td } from './adminStyles.js';

const rs = (paise) => inr((Number(paise) || 0) / 100);
const KINDS = [['theme', 'Themes'], ['widget', 'Widgets'], ['connector', 'Connectors']];
const FOR = { product: 'Products', restaurant: 'Restaurants', hotel: 'Hotels', service: 'Services', 'service-plain': 'Services' };
const forWhom = (fits) => { const all = [...new Set((fits || []).map((f) => FOR[f] || f))]; return all.length === 4 ? 'Every shop' : all.join(', '); };

function Change({ item, onClose, onDone }) {
  const [price, setPrice] = useState(String(item.price / 100));
  const [onSale, setOnSale] = useState(item.on_sale);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const n = /^\d{1,6}$/.test(price.trim()) ? Number(price) : 0;
  const same = n * 100 === item.price && onSale === item.on_sale;
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await appStoreSet(item.id, n * 100, onSale, reason.trim()); await onDone(`${item.name} is saved.`); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <form onSubmit={save} className="p-4 space-y-3 border-b border-[#1f2b24] bg-[#0e1612]">
      <div className="flex flex-wrap gap-3 items-end">
        <div className="w-36"><label className={label} htmlFor="ap">Price (₹, GST inside)</label><input id="ap" inputMode="numeric" className={input} value={price} onChange={(e) => setPrice(e.target.value)} /></div>
        <label className="flex items-center gap-2 h-10 text-[14px] text-[#e7efe9]"><input type="checkbox" className="w-4 h-4 accent-emerald-500" checked={onSale} onChange={(e) => setOnSale(e.target.checked)} />Shops can buy it</label>
        <div className="flex-[1_1_220px]"><label className={label} htmlFor="ar">Reason (for the audit log)</label><input id="ar" className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. New Year price" /></div>
      </div>
      {n < 1 && <Notice kind="warn">Write a price of ₹1 or more, in whole rupees. Nothing in the App store is free.</Notice>}
      {!onSale && <Notice kind="warn">New shops will not see {item.name}. Shops that bought it keep it.</Notice>}
      {err && <Notice>{err}</Notice>}
      <div className="flex gap-2">
        <button type="submit" className={btn.primary} disabled={busy || n < 1 || same || reason.trim().length < 3}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={onClose}>Leave it</button>
      </div>
    </form>
  );
}

export default function AdminAppStore() {
  const { me, path } = useAdmin();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState('');
  const [msg, setMsg] = useState('');
  const [kind, setKind] = useState('theme');
  const load = useCallback(() => appStore().then(setD, (x) => setErr(x.message)), []);
  useEffect(() => { load(); }, [load]);
  const canSet = canDo(me.role, 'plan');

  if (err) return <Notice>{err}</Notice>;
  if (!d) return <Spinner />;
  const items = d.items || []; const sales = d.sales || [];
  const back = sales.filter((s) => s.twice);
  const open = items.find((i) => i.id === editing);
  return (
    <div className="space-y-5 max-w-[1300px]">
      <header>
        <h1 className="m-0 text-[26px] font-extrabold">App store</h1>
        <p className="m-0 mt-1 text-[14px] text-[#8fa69a]">What shops can buy in their dashboard. Prices have GST inside. A shop pays once and keeps it.</p>
      </header>
      <section aria-label="Key numbers" className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <Kpi label="Earned so far" value={rs(items.reduce((n, i) => n + Number(i.money), 0))} sub="GST inside" />
        {KINDS.map(([k, name]) => <Kpi key={k} label={`${name} sold`} value={num(items.filter((i) => (i.kind || 'theme') === k).reduce((n, i) => n + Number(i.sold), 0))} />)}
      </section>
      {back.length > 0 && <Notice kind="warn">{back.length === 1 ? 'One payment came' : `${back.length} payments came`} for something the shop already had. Give the money back in Razorpay: {back.map((s) => `${s.shop || s.slug} (${s.payment_id})`).join(', ')}.</Notice>}
      {msg && <Notice kind="ok">{msg}</Notice>}

      <div className="flex gap-2" role="group" aria-label="What to show">{KINDS.map(([k, name]) => <button key={k} type="button" aria-pressed={kind === k} className={kind === k ? btn.primary : btn.ghost} onClick={() => { setKind(k); setEditing(''); }}>{name} ({items.filter((i) => (i.kind || 'theme') === k).length})</button>)}</div>
      <Panel title="In the store" className="overflow-hidden">
        {open && <Change key={open.id} item={open} onClose={() => setEditing('')} onDone={async (t) => { await load(); setEditing(''); setMsg(t); }} />}
        <div className="overflow-x-auto"><table className="w-full border-collapse text-[13.5px]">
          <thead><tr>{['Name', 'Made for', 'Price', 'In the store', 'Sold', 'Earned', 'Used now', ''].map((h, i) => <th key={i} scope="col" className={th}>{h || <span className="sr-only">Change</span>}</th>)}</tr></thead>
          <tbody>{items.filter((i) => (i.kind || 'theme') === kind).map((i) => (
            <tr key={i.id}><td className={`${td} font-semibold`}>{i.name}</td><td className={`${td} text-[#8fa69a]`}>{forWhom(i.fits)}</td><td className={`${td} font-bold`}>{rs(i.price)}</td>
              <td className={td}>{i.on_sale ? <Chip tone="ok">Yes</Chip> : <Chip>Hidden</Chip>}</td><td className={td}>{num(i.sold)}</td><td className={td}>{rs(i.money)}</td><td className={td}>{num(i.worn)}</td>
              <td className={`${td} text-right`}>{canSet && <button type="button" className={btn.small} aria-label={`Change ${i.name}`} onClick={() => { setMsg(''); setEditing(i.id); }}>Change</button>}</td></tr>
          ))}</tbody>
        </table></div>
      </Panel>

      <Panel title="Sales" className="overflow-hidden">
        {!sales.length ? <Empty>No sales yet. The first one shows here with its payment id.</Empty> : (
          <div className="overflow-x-auto"><table className="w-full border-collapse text-[13.5px]">
            <thead><tr>{['Shop', 'What', 'Paid', 'When', 'Payment'].map((h) => <th key={h} scope="col" className={th}>{h}</th>)}</tr></thead>
            <tbody>{sales.map((s) => (
              <tr key={s.payment_id}><td className={td}><Link to={path(`stores/${s.slug}`)} className="text-[#e7efe9] font-semibold no-underline hover:underline">{s.shop || s.slug}</Link></td>
                <td className={td}>{s.item}</td><td className={`${td} font-bold`}>{rs(s.amount)}</td><td className={`${td} text-[#8fa69a]`}>{whenLabel(s.paid_at)}</td>
                <td className={`${td} text-[#8fa69a]`}>{s.payment_id} {s.twice && <Chip tone="warn">Give back</Chip>}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Panel>
    </div>
  );
}
