import { useMemo, useState } from 'react';
import { variantExtrasOf } from '../../../../shared/pricing.mjs';
import { inr, productPrices } from '../../../../shared/wa-text.mjs';
import { codOff, priceChatOrder, productsToday } from '../../../../shared/wa-price.mjs';
import { countsOptions, isSoldOut, openOption, unitsLeft } from '../../../utils/stockCount';
import { Btn, Label, Sheet, cx, inputCls, nick, useWa } from './waUi';
import { Find, Photo } from './WaSendSheets';

/**
 * An order the shop makes for a customer inside the chat. The total comes from
 * the same rules as the shop page (shared/wa-price.mjs), and the server works
 * it out again before it saves the order.
 */
const step = 'w-10 h-10 rounded-lg border border-gray-300 grid place-items-center text-[18px] font-bold disabled:opacity-35';
export default function WaNewOrder({ chat, send, onClose }) {
  const { config, toast } = useWa();
  const [all] = useState(() => productsToday(config).filter((p) => !isSoldOut(p))); const [id] = useState(() => crypto.randomUUID());
  const [q, setQ] = useState(''); const [pick, setPick] = useState({}); const [cart, setCart] = useState([]); const [addr, setAddr] = useState(() => { const o = chat.orders.find((x) => x.destination); return o ? [o.destination, o.pincode && !String(o.destination).includes(o.pincode) ? o.pincode : ''].filter(Boolean).join(', ') : ''; });
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const link = Boolean(config.payments?.razorpay); const cod = !codOff(config);
  const list = all.filter((p) => String(p.name).toLowerCase().includes(q.trim().toLowerCase())); const lines = cart.map(({ productId, variant, extras, qty }) => ({ productId, variant, extras, qty }));
  const quote = useMemo(() => (cart.length ? priceChatOrder(config, cart, { cod }) : null), [cart, config, cod]);
  // Money in advance has no cash-on-delivery fee.
  const paid = useMemo(() => (cart.length && link ? priceChatOrder(config, cart, { cod: false }) : null), [cart, config, link]);
  const t = quote?.ok ? quote.totals : null; const ok = Boolean(t && t.total > 0 && addr.trim().length > 5) && !busy;

  const chosen = (p) => { const s = pick[p.id] || {}; return { variant: openOption(p, s.v ?? null), extras: variantExtrasOf(p).map((g, i) => s.x?.[i] ?? g.options.find((o) => o?.name)?.name ?? null) }; };
  const keyOf = (p, c) => [p.id, c.variant ?? '', ...c.extras].join('|');
  const choose = (p, x) => setPick((s) => ({ ...s, [p.id]: { ...s[p.id], ...x } }));
  function set(p, c, n) {
    setErr(''); const key = keyOf(p, c);
    setCart((l) => (n < 1 ? l.filter((x) => x.key !== key) : l.some((x) => x.key === key) ? l.map((x) => (x.key === key ? { ...x, qty: n } : x)) : [...l, { key, productId: String(p.id), variant: c.variant, extras: c.extras, qty: n }]));
  }
  async function save(pay) {
    setBusy(pay ? 'pay' : 'cod'); setErr('');
    try { const r = await send('new_order', { id, lines, address: addr.trim(), pay }); toast(r.warn || `Order ${r.no} is saved`); onClose(); } catch (e) { setErr(e.message); setBusy(''); }
  }
  const optCls = (on) => cx('min-h-9 px-3 py-1 rounded-lg text-[13px] font-bold border disabled:opacity-40 disabled:line-through', on ? 'bg-[var(--bt)] border-[var(--bt)] text-white' : 'border-gray-300 text-gray-700');
  const rows = t ? [['Items', inr(t.subtotal)], t.tax > 0 && ['Tax', inr(t.tax)], ['Delivery', t.shipping > 0 ? inr(t.shipping) : 'Free'], t.packaging > 0 && ['Packing', inr(t.packaging)], t.codFee > 0 && ['Cash on delivery fee', inr(t.codFee)]].filter(Boolean) : [];
  const less = t && paid?.ok && paid.totals.total < t.total ? paid.totals.total : 0;
  return (
    <Sheet title={`New order for ${nick(chat)}`} onClose={onClose} foot={<>{cod ? <Btn kind="line" className="flex-1 !px-2" disabled={!ok} onClick={() => save(false)}>{busy === 'cod' ? 'Saving…' : 'Cash on delivery'}</Btn> : null}{link ? <Btn className="flex-1 !px-2" disabled={!ok} onClick={() => save(true)}>{busy === 'pay' ? 'Making the link…' : 'Send payment link'}</Btn> : null}</>}>
      <Find q={q} set={setQ} n={all.length} />
      <ul className="divide-y divide-gray-100 -mt-2">{list.slice(0, 80).map((p) => {
        const c = chosen(p); const x = productPrices(p); const extras = variantExtrasOf(p); const key = keyOf(p, c); const n = cart.find((l) => l.key === key)?.qty || 0; const left = unitsLeft(p, c.variant);
        const others = cart.filter((l) => l.productId === String(p.id) && l.key !== key && (!countsOptions(p) || l.variant === c.variant)).reduce((a, l) => a + l.qty, 0);
        const add = extras.reduce((a, g, i) => a + (Number(g.options.find((o) => o?.name === c.extras[i])?.addPrice) || 0), 0); const price = (x.opts.find((o) => o.name === c.variant)?.price ?? x.price) + add;
        const many = (v) => cart.filter((l) => l.productId === String(p.id) && l.variant === v).reduce((a, l) => a + l.qty, 0);
        return <li key={p.id} className="py-3 flex items-start gap-3"><Photo p={p} /><div className="flex-1 min-w-0"><p className="text-[14.5px] font-semibold leading-snug">{p.name}</p><p className="text-[14px] font-bold">{inr(price)}{left !== null && left <= 5 ? <span className="ml-2 text-[13px] font-semibold text-amber-700">Only {left} left</span> : null}</p>
          {x.opts.length ? <div role="group" aria-label={x.label} className="mt-1.5 flex flex-wrap gap-1.5">{x.opts.map((o) => <button key={o.name} type="button" aria-pressed={c.variant === o.name} disabled={countsOptions(p) && unitsLeft(p, o.name) === 0} onClick={() => choose(p, { v: o.name })} className={optCls(c.variant === o.name)}>{o.name}{many(o.name) ? ` × ${many(o.name)}` : ''}</button>)}</div> : null}
          {extras.map((g, i) => <div key={g.label || i} role="group" aria-label={g.label} className="mt-1.5 flex flex-wrap items-center gap-1.5"><span className="text-[13px] text-gray-600">{g.label}</span>{g.options.filter((o) => o?.name).map((o) => <button key={o.name} type="button" aria-pressed={c.extras[i] === o.name} onClick={() => choose(p, { x: { ...pick[p.id]?.x, [i]: o.name } })} className={optCls(c.extras[i] === o.name)}>{o.name}</button>)}</div>)}</div>
          <div className="flex items-center gap-1.5 shrink-0"><button type="button" aria-label={`One less ${p.name}`} disabled={!n} onClick={() => set(p, c, n - 1)} className={step}>−</button><b className="w-5 text-center tabular-nums">{n}</b><button type="button" aria-label={`One more ${p.name}`} disabled={n >= 99 || (left !== null && n + others >= left)} onClick={() => set(p, c, n + 1)} className={step}>+</button></div></li>;
      })}</ul>
      {list.length ? null : <p className="py-4 text-[15px] text-gray-700">{all.length ? 'No product matches.' : 'Your shop has no product to sell right now.'}</p>}
      <div className="mt-3"><Label htmlFor="wa-no-addr">Address</Label><textarea id="wa-no-addr" rows={2} value={addr} maxLength={500} onChange={(e) => setAddr(e.target.value)} placeholder="House, area, city and pincode" className={cx(inputCls, 'py-2.5')} /></div>
      {quote && !quote.ok ? <p role="alert" className="mt-3 text-[14px] font-semibold text-red-700">{quote.reason === 'stock' ? (quote.left ? `Only ${quote.left} of ${quote.name} left.` : `${quote.name} is sold out.`) : 'A product or its price changed. Close this and open it again.'}</p> : null}
      {t ? <dl className="mt-3 text-[14.5px]">{rows.map(([l, v]) => <div key={l} className="flex justify-between py-1"><dt className="text-gray-600">{l}</dt><dd className="font-bold tabular-nums">{v}</dd></div>)}<div className="flex justify-between py-1.5 text-[17px] font-extrabold"><dt>Total</dt><dd className="tabular-nums">{inr(t.total)}</dd></div>{less ? <p className="text-[13.5px] text-gray-600">With a payment link the customer pays {inr(less)}, without the cash on delivery fee.</p> : null}</dl> : null}
      {!cod && !link ? <p className="mt-3 text-[14px] text-gray-700">Turn on cash on delivery or connect Razorpay in Settings first.</p> : null}
      {err ? <p role="alert" className="mt-3 rounded-xl bg-red-50 text-red-800 px-3.5 py-3 text-[14px] font-semibold">{err}</p> : null}
    </Sheet>
  );
}
