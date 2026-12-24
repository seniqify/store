// Shop setup (founder, 2026-12-13): everything a shop needs, asked once, in
// one place: an email for invoices, GST and billing, online payments, couriers
// with the pickup address, and where invoices and messages go. Each step uses
// the same card the rest of the dashboard uses (PaymentsConnect,
// ShippingConnect, ShipUpdates, BillingDetailsForm), so nothing works twice.
// Mockup: https://claude.ai/artifact/3eHxcJUrfmbbsqziNf8XDp
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { getStoreBilling, setStoreContact } from '../../utils/billingService';
import { setupProgress, emailLooksRight } from '../../utils/shopSetup';
import BillingDetailsForm, { fieldCls, labelCls } from './BillingDetailsForm';
import PaymentsConnect from './PaymentsConnect';
import ShippingConnect from './ShippingConnect';
import ShipUpdates, { Switch } from './ShipUpdates';

const card = 'rounded-2xl border border-gray-100 bg-white shadow-sm p-5 space-y-4';

function StepHead({ n, total, title, text }) {
  return (
    <header className="space-y-1">
      <p className="m-0 text-xs font-bold uppercase tracking-widest text-gray-400">Step {n} of {total}</p>
      <h2 className="m-0 text-xl font-extrabold text-gray-900">{title}</h2>
      {text && <p className="m-0 text-sm text-gray-500 leading-relaxed">{text}</p>}
    </header>
  );
}

export default function SetupTab({ slug, pin, config, themeColor, isService = false, isRestaurant = false, onConfig, onSaveWith, saveStatus, liveHost, onGoTab }) {
  const [billing, setBilling] = useState(null);
  const [err, setErr] = useState('');
  const [at, setAt] = useState(null);
  const [email, setEmail] = useState('');
  const [sendWa, setSendWa] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    let alive = true;
    getStoreBilling(slug, pin).then((d) => {
      if (!alive) return;
      const b = d || {};
      setBilling(b);
      setEmail(b.email || '');
      setSendWa(b.send_whatsapp !== false);
      setSendEmail(b.send_email !== false);
      setAt(setupProgress(config, b, { isService, isRestaurant }).next);
    }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
    // Load once; the config's own changes are read live below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, pin]);

  if (err) return <p role="alert" className="text-sm text-red-700">{err}</p>;
  if (!billing || at === null) return <p className="text-sm text-gray-500">Loading…</p>;

  const prog = setupProgress(config, billing, { isService, isRestaurant });
  const step = prog.steps[at] || prog.steps[0];
  const total = prog.total;
  const go = (i) => { setMsg(null); setAt(Math.max(0, Math.min(total - 1, i))); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const next = () => go(at + 1);

  async function saveEmail(e) {
    e.preventDefault();
    if (!emailLooksRight(email)) { setMsg({ ok: false, text: 'That email does not look right.' }); return; }
    setBusy(true); setMsg(null);
    try {
      await setStoreContact(slug, pin, { email: email.trim().toLowerCase() });
      setBilling({ ...billing, email: email.trim().toLowerCase(), email_verified: billing.email === email.trim().toLowerCase() && billing.email_verified });
      next();
    } catch (x) { setMsg({ ok: false, text: x.message }); } finally { setBusy(false); }
  }
  async function finish() {
    setBusy(true); setMsg(null);
    try {
      await setStoreContact(slug, pin, { send_whatsapp: sendWa, send_email: sendEmail, setup_done: true });
      setBilling({ ...billing, send_whatsapp: sendWa, send_email: sendEmail, setup_done: true });
      setMsg({ ok: true, text: 'All set. Your shop is ready to sell, ship and get paid.' });
    } catch (x) { setMsg({ ok: false, text: x.message }); } finally { setBusy(false); }
  }

  const primary = 'h-11 px-5 rounded-xl text-sm font-bold text-white disabled:opacity-60';
  return (
    <div className="space-y-4 max-w-3xl">
      <div className={`${card} !space-y-3`}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="m-0 text-sm font-bold text-gray-900">{prog.done} of {total} done</p>
          {prog.finished && <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">Setup finished</span>}
        </div>
        <div className="h-2 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
          <div className="h-2 rounded-full transition-all" style={{ width: `${Math.round((prog.done / total) * 100)}%`, backgroundColor: themeColor }} />
        </div>
        <nav aria-label="Setup steps" className="flex flex-wrap gap-2">
          {prog.steps.map((s, i) => (
            <button key={s.key} type="button" onClick={() => go(i)} aria-current={i === at ? 'step' : undefined}
                    className={`h-10 px-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${i === at ? 'text-white border-transparent' : 'bg-white text-gray-700 border-gray-200'}`}
                    style={i === at ? { backgroundColor: themeColor } : undefined}>
              <span className={`w-5 h-5 rounded-full grid place-items-center text-[11px] ${s.done ? 'bg-emerald-500 text-white' : i === at ? 'bg-white/25' : 'bg-gray-100 text-gray-500'}`}>
                {s.done ? <Check size={12} strokeWidth={3} /> : i + 1}
              </span>
              {s.title}
            </button>
          ))}
        </nav>
      </div>

      <section className={card} aria-live="polite">
        {step.key === 'you' && (
          <form onSubmit={saveEmail} className="space-y-4">
            <StepHead n={at + 1} total={total} title="Your email" text="Your GST invoices, renewal reminders and receipts come here and on WhatsApp." />
            <div>
              <label className={labelCls} htmlFor="setup-email">Email</label>
              <input id="setup-email" type="email" autoComplete="email" className={fieldCls} value={email} onChange={(e) => { setMsg(null); setEmail(e.target.value); }} placeholder="you@gmail.com" required />
              <p className="m-0 mt-1 text-xs text-gray-500">We will confirm it with a short code when invoices by email start.</p>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-3 rounded-xl bg-gray-50 border border-gray-100">
              <span className="min-w-0"><span className="block text-xs text-gray-500">WhatsApp</span><span className="block text-sm font-semibold text-gray-900">+91 {billing.whatsapp || String(config.whatsappNumber || '').slice(-10)}</span></span>
              <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">Verified at sign-up</span>
            </div>
            <button type="submit" disabled={busy} className={primary} style={{ backgroundColor: themeColor }}>{busy ? 'Saving…' : 'Save and continue'}</button>
          </form>
        )}

        {step.key === 'gst' && (
          <div className="space-y-4">
            <StepHead n={at + 1} total={total} title="GST and billing" text="This goes on every invoice we send you. With a GST number you can claim back the 18% GST in your PocketLink payments." />
            <BillingDetailsForm slug={slug} pin={pin} initial={billing} themeColor={themeColor} idPrefix="setup-bill" submitLabel="Save and continue"
                                onSaved={(saved) => { setBilling({ ...billing, ...saved }); next(); }} />
          </div>
        )}

        {step.key === 'pay' && (
          <div className="space-y-4">
            <StepHead n={at + 1} total={total} title="Online payments" text="Customers pay into your own Razorpay account. PocketLink takes no commission." />
            <PaymentsConnect config={config} pin={pin} themeColor={themeColor} onConfig={onConfig}
                             onCod={(codOff) => onSaveWith({ payments: { ...(config.payments || {}), codOff } })}
                             saveStatus={saveStatus} liveHost={liveHost} />
            <button type="button" onClick={next} className={primary} style={{ backgroundColor: themeColor }}>{step.done ? 'Continue' : 'Continue without online payments'}</button>
          </div>
        )}

        {step.key === 'ship' && (
          <div className="space-y-4">
            <StepHead n={at + 1} total={total} title="Delivery" text="Connect a courier with your pickup address. India Post and your own delivery boy need nothing here." />
            <ShippingConnect config={config} pin={pin} themeColor={themeColor} onConfig={onConfig} />
            <div className="flex gap-3 flex-wrap items-center">
              <button type="button" onClick={next} className={primary} style={{ backgroundColor: themeColor }}>{step.done ? 'Continue' : 'Continue without a courier'}</button>
              <button type="button" onClick={() => onGoTab('delivery')} className="h-11 px-4 rounded-xl text-sm font-bold border border-gray-200 text-gray-700">More delivery settings</button>
            </div>
          </div>
        )}

        {step.key === 'msgs' && (
          <div className="space-y-4">
            <StepHead n={at + 1} total={total} title="Invoices and messages" text="Every time you pay PocketLink, for your plan or for Coins, a GST invoice reaches you." />
            <div className="rounded-xl border border-gray-100 divide-y divide-gray-100">
              <div className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0"><span className="block text-sm font-bold text-gray-900">Invoices on WhatsApp</span><span className="block text-xs text-gray-500">The PDF comes with the message. Free, no Coins used.</span></span>
                <Switch on={sendWa} onClick={() => setSendWa(!sendWa)} label="Invoices on WhatsApp" color={themeColor} />
              </div>
              <div className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0"><span className="block text-sm font-bold text-gray-900">Invoices by email</span><span className="block text-xs text-gray-500">{billing.email ? billing.email : 'Add your email in step 1 first.'}</span></span>
                <Switch on={sendEmail && Boolean(billing.email)} onClick={() => setSendEmail(!sendEmail)} label="Invoices by email" color={themeColor} disabled={!billing.email} />
              </div>
            </div>
            {!isService && !isRestaurant && <ShipUpdates slug={slug} pin={pin} themeColor={themeColor} storeName={config.businessName} />}
            <div className="flex gap-3 flex-wrap items-center">
              <button type="button" onClick={finish} disabled={busy} className={primary} style={{ backgroundColor: themeColor }}>{busy ? 'Saving…' : prog.finished ? 'Save' : 'Finish setup'}</button>
              {prog.finished && <button type="button" onClick={() => onGoTab('home')} className="h-11 px-4 rounded-xl text-sm font-bold border border-gray-200 text-gray-700">Back to Home</button>}
            </div>
          </div>
        )}

        {msg && <p role={msg.ok ? 'status' : 'alert'} className={`m-0 text-sm ${msg.ok ? 'text-emerald-700' : 'text-red-700'}`}>{msg.text}</p>}

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-gray-100">
          {at > 0
            ? <button type="button" onClick={() => go(at - 1)} className="h-10 px-2 text-sm font-semibold text-gray-600">← Back</button>
            : <span className="text-xs text-gray-400">Takes about 3 minutes</span>}
          {at < total - 1 && <button type="button" onClick={next} className="h-10 px-2 text-sm font-semibold text-gray-600">Skip for now</button>}
        </div>
      </section>
    </div>
  );
}
