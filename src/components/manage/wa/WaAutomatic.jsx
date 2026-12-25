import { useCallback, useEffect, useState } from 'react';
import { Check, Clock } from 'lucide-react';
import WhatsAppTab from '../WhatsAppTab';
import WalletCard from '../WalletCard';
import { Switch } from '../ShipUpdates';
import { getShipUpdates, setShipUpdates } from '../../../utils/deliveryTools';
import { fetchCartReminderSummary, setCartReminders } from '../../../utils/cartReminderService';
import { fetchReviewAskAuto, saveReviewAskAuto } from '../../../utils/reviewService';
import { waSetAuto } from '../../../utils/waService';
import { phoneText } from '../../../utils/waView';
import { AUTO_GROUPS } from '../../../../shared/wa-text.mjs';
import { Card, Chip, Dot, Head, cols, cx, useWa } from './waUi';

/**
 * The messages PocketLink sends by itself, and from which number they go. A
 * message goes from the shop's number once Meta has approved its template;
 * until then, and on "PocketLink's number", it goes as every shop's does today.
 */
export default function WaAutomatic() {
  const { slug, pin, state, refresh, phone, name, config, themeColor, cartAllowed, onGoTab, wide, toast } = useWa();
  const a = state.account; const connected = Boolean(a?.connected); const own = connected && a.own_auto;
  const [set, setSet] = useState({}); const [busy, setBusy] = useState('');
  const classic = <WhatsAppTab slug={slug} pin={pin} themeColor={themeColor} storeName={name} waPhone={config.whatsappNumber} cartAllowed={cartAllowed} onGoTab={onGoTab} wide={wide} />;

  const load = useCallback(() => {
    const put = (k, v) => setSet((s) => ({ ...s, [k]: v }));
    getShipUpdates(slug, pin).then((r) => put('ship', r), () => put('ship', { error: true }));
    fetchCartReminderSummary(slug, pin).then((r) => put('cart', r.ok ? r.data : { error: true }));
    fetchReviewAskAuto(slug, pin).then((r) => put('review', r.ok ? r.data : { error: true }));
  }, [slug, pin]);
  useEffect(() => { if (own) load(); }, [own, load]);

  async function change(k, f) {
    setBusy(k);
    try { await f(); } catch (e) { toast(e?.message || 'It did not work. Please try again.'); } finally { setBusy(''); }
  }
  if (!connected) return classic;

  const from = (v) => change('own', async () => { if (v !== a.own_auto) { await waSetAuto(slug, pin, { own: v }); await refresh(); } });
  const rows = [
    ['order', 'Order confirmation', 'With a button to confirm cash on delivery orders', a.auto_confirm, () => change('order', async () => { await waSetAuto(slug, pin, { confirm: !a.auto_confirm }); await refresh(); })],
    ['ship', 'Shipping updates', 'Shipped, out for delivery, delivered', set.ship?.enabled, () => change('ship', async () => { await setShipUpdates(slug, pin, !set.ship.enabled, set.ship.events); load(); })],
    ['cart', 'Cart reminder', cartAllowed ? 'One hour after someone leaves their cart' : 'Comes with a paid plan', set.cart?.enabled, () => change('cart', async () => { await setCartReminders(slug, pin, !set.cart.enabled); load(); })],
    ['review', 'Ask for a review', `${set.review?.days || 3} day${set.review?.days === 1 ? '' : 's'} after delivery`, set.review?.on, () => change('review', async () => { await saveReviewAskAuto(slug, pin, { ...set.review, on: !set.review.on }); load(); })],
  ];
  const mark = (k) => {
    if (state.own?.[k]) return <Chip tone="green" icon={Check}>Your number</Chip>;
    const mine = (state.auto || []).filter((t) => AUTO_GROUPS[k].includes(t.key) && t.lang === 'en');
    const waiting = mine.length < AUTO_GROUPS[k].length || mine.some((t) => t.status === 'waiting');
    return waiting && a.reason !== 'token' && a.card !== 'missing' ? <Chip tone="amber" icon={Clock}>Meta is checking</Chip> : <Chip>PocketLink&rsquo;s number</Chip>;
  };
  const all = Object.keys(AUTO_GROUPS).every((k) => state.own?.[k]);
  return (
    <div className="space-y-4">
      <Head title="Automatic messages" sub="PocketLink sends these by itself when something happens to an order" />
      <Card className="p-5"><p className="text-[15.5px] font-extrabold">Send them from</p>
        <div role="radiogroup" aria-label="Send them from" className="mt-3 grid gap-2.5" style={cols(phone ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))')}>{[[true, 'My number', `${phoneText(a.phone)}. Meta takes the cost from your card.`], [false, 'PocketLink’s number', 'As today. Paid with your Coins.']].map(([v, t, d]) => (
          <button key={t} type="button" role="radio" aria-checked={a.own_auto === v} disabled={busy === 'own'} onClick={() => from(v)} className={cx('text-left rounded-2xl border p-4 flex gap-3', a.own_auto === v ? 'border-[var(--ac)] ring-1 ring-[var(--ac)] bg-[var(--tint)]' : 'border-gray-300')}><Dot on={a.own_auto === v} /><span><b className="block text-[15px]">{t}</b><span className="block text-[14px] text-gray-600">{d}</span></span></button>))}</div></Card>
      {own ? <>
        <Card><ul className="divide-y divide-gray-100">{rows.map(([k, t, d, on, f]) => { const off = (k === 'cart' && !cartAllowed) || (k !== 'order' && (!set[k] || set[k].error)); return (
          <li key={k} className="px-5 py-3 flex items-center gap-3 min-h-[64px]"><div className="flex-1 min-w-0"><p className="text-[15px] font-bold flex flex-wrap items-center gap-x-2 gap-y-1">{t}{on ? mark(k) : null}</p><p className="text-[14px] text-gray-600">{set[k]?.error ? 'Couldn’t load this setting' : d}</p></div><Switch on={Boolean(on)} label={t} color={themeColor} disabled={off || busy === k} onClick={f} /></li>); })}</ul></Card>
        {all ? null : <p className="text-[14px] text-gray-600">Meta reads each message once, usually within minutes. Until it is approved, PocketLink sends it from its own number, and your Coins pay for it.</p>}
        <p className="pt-2 text-[15.5px] font-extrabold">Coins</p>
        <p className="!mt-1 text-[14px] text-gray-600">Only for messages that go from PocketLink&rsquo;s number.</p>
        <WalletCard slug={slug} pin={pin} themeColor={themeColor} storeName={name} waPhone={config.whatsappNumber} version={0} />
      </> : classic}
    </div>
  );
}
