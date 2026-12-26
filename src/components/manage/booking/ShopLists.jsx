// Three small editors of the booking settings: ready lists with a price, the
// shop's own questions, and which parts of the dashboard it uses.
import { Plus, X } from 'lucide-react';
import { Btn, Card, Switch } from '../../booking/parts';
import { cx, inputCls } from '../../booking/ui';

const digits = (v) => v.replace(/\D/g, '').slice(0, 7);
const Head = ({ t, d }) => <div className="px-5 pt-4"><h2 className="text-[16.5px] font-extrabold">{t}</h2><p className="text-[14px] text-gray-700 mt-0.5">{d}</p></div>;

/** items: [{name, price, ask}]; `asks`: customers can choose them while asking. */
export function PriceList({ id, title, hint, items, onChange, asks = false, sample }) {
  const put = (i, p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <Card>
      <Head t={title} d={hint} />
      <ul className="px-5 pt-3">
        {items.map((x, i) => (
          <li key={i} className="py-2 border-t border-gray-100 first:border-0">
            <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
              <input aria-label={`${title}, name ${i + 1}`} id={`${id}-${i}`} placeholder={sample} maxLength={80} value={x.name} onChange={(e) => put(i, { name: e.target.value })} className={inputCls} />
              <span className="relative flex-1 sm:flex-none sm:w-[112px] shrink-0"><span className="absolute left-3 top-3 text-gray-600">₹</span><input aria-label={`${title}, price ${i + 1}`} inputMode="numeric" value={x.price || ''} onChange={(e) => put(i, { price: Number(digits(e.target.value)) || 0 })} className={cx(inputCls, 'pl-7 font-bold')} /></span>
              <button type="button" aria-label={`Remove ${x.name || 'this line'}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>
            </div>
            {asks ? <label className="mt-1 min-h-[34px] inline-flex items-center gap-2 text-[14px] text-gray-700"><input type="checkbox" checked={x.ask !== false} onChange={(e) => put(i, { ask: e.target.checked })} className="w-[18px] h-[18px] accent-[var(--bt)]" />Customers can choose it when they ask</label> : null}
          </li>
        ))}
      </ul>
      <div className="px-5 pb-4 pt-2">{items.length < 40 ? <Btn size="sm" kind="line" icon={Plus} onClick={() => onChange([...items, { name: '', price: 0, ...(asks ? { ask: true } : {}) }])}>Add a line</Btn> : <p className="text-[14px] text-gray-700">40 lines is the most.</p>}</div>
    </Card>
  );
}

export function Questions({ items, onChange }) {
  const put = (i, p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <Card>
      <Head t="Questions customers ask" d="Your own answers, shown on your page above the usual ones." />
      <ul className="px-5 pt-3">
        {items.map((x, i) => (
          <li key={i} className="py-3 border-t border-gray-100 first:border-0 flex gap-2">
            <div className="flex-1 space-y-2">
              <input aria-label={`Question ${i + 1}`} placeholder="For example: do you come on Sundays?" maxLength={120} value={x.q || ''} onChange={(e) => put(i, { q: e.target.value })} className={cx(inputCls, 'font-bold')} />
              <textarea aria-label={`Answer ${i + 1}`} placeholder="Your answer" rows={2} maxLength={400} value={x.a || ''} onChange={(e) => put(i, { a: e.target.value })} className={cx(inputCls, 'py-2.5')} />
            </div>
            <button type="button" aria-label={`Remove question ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="w-10 h-11 shrink-0 grid place-items-center rounded-xl text-gray-600 hover:bg-gray-100"><X size={18} /></button>
          </li>
        ))}
      </ul>
      <div className="px-5 pb-4 pt-2">{items.length < 12 ? <Btn size="sm" kind="line" icon={Plus} onClick={() => onChange([...items, { q: '', a: '' }])}>Add a question</Btn> : <p className="text-[14px] text-gray-700">12 questions is the most.</p>}</div>
    </Card>
  );
}

/** parts: [key, title, on, why it cannot be turned off] */
export function Parts({ list, onChange }) {
  return (
    <Card>
      <Head t="Parts you use" d="Working alone? Turn off Team. The menu gets shorter." />
      <ul className="mt-2 pb-2">
        {list.map(([k, t, on, stuck]) => (
          <li key={k} className="px-5 py-1.5 flex items-center gap-3 border-t border-gray-100 first:border-0"><span className="flex-1 text-[15px] font-semibold">{t}{stuck ? <span className="block text-[13.5px] font-normal text-gray-700">{stuck}</span> : null}</span><Switch on={on} disabled={Boolean(stuck)} label={t} onClick={() => onChange(k, !on)} /></li>
        ))}
      </ul>
    </Card>
  );
}
