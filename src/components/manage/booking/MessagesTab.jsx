// WhatsApp messages that go by themselves for a shop that takes bookings: which
// ones, in which language, what they cost in Coins, and the last ones sent
// (supabase/service-messages-forward.sql). Everything is off until switched on.
import { useCallback, useEffect, useState } from 'react';
import { MSG_LANGS, messageReady, messagesFor, whenText } from '../../../utils/booking';
import { previewMessage } from '../../../utils/bookingTemplates';
import { svcMsgInfo } from '../../../utils/bookingService';
import WalletCard from '../WalletCard';
import { Btn, Card, Chip, Pill, Problem, Switch } from '../../booking/parts';
import { useBook } from './ctx';

const ST = { sent: ['green', 'Sent'], failed: ['red', 'Not delivered'], skipped: ['gray', 'Not sent'], queued: ['amber', 'Going'], sending: ['amber', 'Going'] };

export default function MessagesTab() {
  const { slug, pin, config, onSaveWith, saveStatus, saveError, shopName, services, today, say, themeColor, event, locked } = useBook();
  const [info, setInfo] = useState(null);             // svc_msg_info; { error } when it cannot be read
  const [see, setSee] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => svcMsgInfo(slug, pin).then(setInfo, (e) => setInfo({ error: e.message })), [slug, pin]);
  useEffect(() => { load(); }, [load]);
  const msg = config.booking?.msg || {}; const lang = MSG_LANGS.some((l) => l[0] === msg.lang) ? msg.lang : 'en';
  const list = messagesFor(config); const on = list.filter(([k]) => msg[k]).length;
  const names = Object.fromEntries(list.map(([k, t]) => [k, t]));
  const service = services.find((s) => s.name)?.name;
  const word = MSG_LANGS.find((l) => l[0] === lang)[1];
  async function save(p, text) {
    setBusy(Object.keys(p)[0]);
    if (await onSaveWith({ booking: { ...config.booking, msg: { ...msg, lang, ...p } } })) say(text);
    setBusy('');
  }
  const low = info && !info.error && on > 0 && info.coins < 20;
  return (
    <div className="space-y-5">
      <WalletCard slug={slug} pin={pin} themeColor={themeColor} storeName={shopName} waPhone={config.whatsappNumber} rates="Booking message = 1 Coin · Service reminder or offer = 3 Coins" />
      {info?.error ? <div className="flex flex-wrap items-center gap-3"><div className="flex-1"><Problem>{info.error}</Problem></div><Btn size="sm" kind="line" onClick={load}>Try again</Btn></div> : null}
      {saveStatus === 'error' ? <Problem>{saveError || 'This could not be saved. Check your internet and try again.'}</Problem> : null}
      {low ? <p className="rounded-xl bg-amber-50 text-amber-900 px-4 py-3 text-[14.5px] font-semibold">Your Coins are almost over. A message without Coins is not sent.</p> : null}
      <Card>
        <div className="px-5 pt-4 pb-4"><h2 className="text-[16.5px] font-extrabold">Messages that go by themselves</h2>
          <p className="text-[14px] text-gray-700 mt-0.5">Sent on WhatsApp from PocketLink’s number, with your shop’s name. 1 Coin is 50 paise.</p>
          <p className="mt-4 text-[13.5px] font-bold text-gray-800 mb-1.5">Language</p>
          <div className="flex flex-wrap gap-2">{MSG_LANGS.map(([k, t]) => <Pill key={k} on={lang === k} disabled={!!busy || locked} onClick={() => save({ lang: k }, `Messages go in ${t}.`)}>{t}</Pill>)}</div>
        </div>
        <ul>
          {list.map(([k, title, when, coins]) => {
            const ready = info && !info.error ? messageReady(info, k, lang) : ''; const p = previewMessage(k, lang, { shopName, service, event });
            return (
              <li key={k} className="border-t border-gray-100 px-5 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-[15.5px] font-bold">{title}</p>
                    <p className="text-[14px] text-gray-700">{when} {coins === 1 ? '1 Coin' : `${coins} Coins`} each.</p>
                    {ready === 'no' ? <p className="mt-0.5 text-[13.5px] font-semibold text-amber-800">Waiting for WhatsApp to approve the words. It starts by itself after that.</p>
                      : ready === 'english' && lang !== 'en' ? <p className="mt-0.5 text-[13.5px] font-semibold text-amber-800">Goes in English until the {word} words are approved.</p> : null}
                  </div>
                  <Switch on={Boolean(msg[k])} disabled={!!busy || locked} label={`Send: ${title}`} onClick={() => save({ [k]: !msg[k] }, msg[k] ? 'Switched off.' : ready === 'no' ? 'Switched on. It starts when WhatsApp approves the words.' : 'Switched on.')} />
                </div>
                <button type="button" aria-expanded={see === k} onClick={() => setSee(see === k ? '' : k)} className="min-h-[36px] text-[14px] font-bold text-[var(--tx)]">{see === k ? 'Hide the message' : 'See the message'}</button>
                {see === k ? (
                  <div className="mt-2 rounded-2xl bg-[#e7ddd3] p-3.5"><div lang={lang} className="max-w-[330px] rounded-xl rounded-tl-sm bg-white shadow-sm text-[15px] text-gray-900">
                    <p className="px-3.5 pt-2.5 pb-2.5 whitespace-pre-line leading-[1.42]">{p.text}</p>
                    <p className="border-t border-gray-100 min-h-[42px] grid place-items-center text-[15px] font-semibold text-[#0b6bcb]">{p.button}</p>
                  </div></div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Card>
      {info?.last ? (
        <Card>
          <h2 className="px-5 pt-4 pb-1 text-[16.5px] font-extrabold">This month: {info.month.sent} sent</h2>
          {info.month.nocoins > 0 ? <p className="px-5 text-[14px] font-semibold text-amber-800">{info.month.nocoins} not sent, because there were no Coins.</p> : null}
          {info.last.length ? <ul className="divide-y divide-gray-100">{info.last.map((m, i) => <li key={i} className="px-5 py-3 flex items-center gap-3 text-[15px]"><span className="flex-1 min-w-0"><b>{m.to}</b><span className="block text-[14px] text-gray-600">{names[m.event] || 'Message'}, {whenText(m.at, today).toLowerCase()}{m.st !== 'sent' && m.why ? `. ${m.why}` : ''}</span></span><Chip tone={(ST[m.st] || ST.queued)[0]}>{(ST[m.st] || ST.queued)[1]}</Chip></li>)}</ul>
            : <p className="px-5 pb-5 text-[15px] text-gray-700">Nothing sent yet. You can always send a message yourself with the WhatsApp button on a booking.</p>}
        </Card>
      ) : null}
    </div>
  );
}
