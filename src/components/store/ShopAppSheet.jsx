import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, BellRing, X } from 'lucide-react';
import {
  canPromptInstall, onInstallChange, promptInstall, isStandalone, devicePlatform,
  pushSupported, pushPermission, enablePush,
} from '../../pwa/pwa.js';
import { addCustomerDevice } from '../../pwa/alertsService.js';
import IphoneGuide from '../../pwa/IphoneGuide.jsx';

/**
 * After the first order: "Keep {shop} on your phone" (founder-approved mockup
 * GdiMaiqUcFtbc19rJza1Jt, screens 9 and 10). The shop's own name, colour and
 * icon on the customer's home screen (api/manifest.js app=shop), and free
 * "out for delivery" alerts for this order (push_customer_subscribe).
 *
 * Shown once a shop per device, a moment after the order screen appears; never
 * in a sample shop, never when there is nothing it could do here.
 */
const SEEN_KEY = (slug) => `pl_shop_app_seen_${slug}`;
export const ORDER_ALERTS_KEY = (token) => `pl_order_alerts_${token}`;

const useCanPrompt = () => useSyncExternalStore(onInstallChange, canPromptInstall, () => false);

export function ShopTile({ config, size = 56 }) {
  const color = /^#[0-9a-fA-F]{6}$/.test(config?.theme?.primary || '') ? config.theme.primary : '#0d9488';
  const letter = (String(config?.businessName || 'S').match(/[\p{L}\p{N}]/u) || ['S'])[0].toUpperCase();
  return (
    <span className="rounded-2xl flex items-center justify-center overflow-hidden flex-shrink-0 text-white font-extrabold"
          style={{ width: size, height: size, background: config?.logo ? '#ffffff' : color, fontSize: Math.round(size * 0.45), border: config?.logo ? '1px solid #e5e7eb' : 0 }}>
      {config?.logo ? <img src={config.logo} alt="" className="w-full h-full object-cover" /> : (config?.logoEmoji || letter)}
    </span>
  );
}

export default function ShopAppSheet({ config, token }) {
  const slug = config?.slug;
  const name = config?.businessName || 'this shop';
  const color = /^#[0-9a-fA-F]{6}$/.test(config?.theme?.primary || '') ? config.theme.primary : '#0d9488';
  const platform = devicePlatform();
  const canPrompt = useCanPrompt();
  const canAlerts = Boolean(token) && pushSupported() && pushPermission() !== 'denied';
  const canInstall = !isStandalone() && (platform === 'ios' || canPrompt);
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [alerts, setAlerts] = useState('');   // '' | 'busy' | 'on' | 'failed'

  useEffect(() => {
    if (!slug || config?.demo) return undefined;
    let seen;
    try { seen = Boolean(localStorage.getItem(SEEN_KEY(slug))); } catch { seen = true; }
    if (seen) return undefined;
    const t = setTimeout(() => {
      if (!(canPromptInstall() || platform === 'ios' || (Boolean(token) && pushSupported() && pushPermission() !== 'denied'))) return;
      if (isStandalone() && !(Boolean(token) && pushSupported())) return;
      try { localStorage.setItem(SEEN_KEY(slug), String(Date.now())); } catch { /* private mode */ }
      setOpen(true);
    }, 1200);
    return () => clearTimeout(t);
  }, [slug, config?.demo, platform, token]);

  if (!open) return null;

  const install = async () => {
    if (platform === 'ios') { setGuide(true); return; }
    const r = await promptInstall();
    if (r === 'accepted') setInstalled(true);
  };
  const turnOnAlerts = async () => {
    setAlerts('busy');
    const r = await enablePush();
    if (!r.ok) { setAlerts(r.reason === 'dismissed' ? '' : 'failed'); return; }
    const saved = await addCustomerDevice(token, r.sub);
    if (saved.ok) { try { localStorage.setItem(ORDER_ALERTS_KEY(token), '1'); } catch { /* private mode */ } }
    setAlerts(saved.ok ? 'on' : 'failed');
  };
  const perks = [
    'Order again in one tap, your address already filled',
    'See where your order is, any time',
    ...(canAlerts ? ['Get “out for delivery” alerts, free'] : []),
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-gray-900/45" role="dialog" aria-modal="true" aria-labelledby="shop-app-h"
         onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center gap-3.5">
          <ShopTile config={config} />
          <div className="flex-1 min-w-0">
            <h2 id="shop-app-h" className="text-[17px] font-extrabold text-gray-900 leading-snug">Keep {name} on your phone</h2>
            <p className="text-xs text-gray-500 mt-0.5">Free · takes 2 seconds</p>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="w-11 h-11 -mr-2 rounded-xl flex items-center justify-center text-gray-500 hover:bg-gray-100">
            <X size={20} />
          </button>
        </div>
        <ul className="list-none m-0 p-0 space-y-2.5">
          {perks.map((p) => (
            <li key={p} className="flex gap-2.5 items-start text-sm text-gray-800 leading-snug">
              <Check size={18} className="text-emerald-700 flex-shrink-0 mt-px" aria-hidden="true" />{p}
            </li>
          ))}
        </ul>

        {canInstall && !installed && (
          <button type="button" onClick={install} className="w-full h-12 rounded-2xl text-white text-[15px] font-bold" style={{ backgroundColor: color }}>
            Add to home screen
          </button>
        )}
        {installed && (
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-700" aria-live="polite"><Check size={18} aria-hidden="true" />{name} is on your home screen</p>
        )}
        {canAlerts && alerts !== 'on' && (
          <button type="button" onClick={turnOnAlerts} disabled={alerts === 'busy'}
                  className={`w-full h-12 rounded-2xl text-[15px] font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 ${canInstall && !installed ? 'border-[1.5px] border-gray-200 bg-white text-gray-900' : 'text-white'}`}
                  style={canInstall && !installed ? undefined : { backgroundColor: color }}>
            <BellRing size={17} aria-hidden="true" />{alerts === 'busy' ? 'Turning on…' : 'Send me updates for this order'}
          </button>
        )}
        {alerts === 'on' && <p className="flex items-center gap-2 text-sm font-bold text-emerald-700" aria-live="polite"><Check size={18} aria-hidden="true" />You’ll get updates for this order</p>}
        {alerts === 'failed' && <p className="text-xs text-rose-700">Could not turn updates on. You can still track the order from its link.</p>}
        <button type="button" onClick={() => setOpen(false)} className="w-full h-11 text-sm font-semibold text-gray-600">
          {installed || alerts === 'on' ? 'Done' : 'Not now'}
        </button>
      </div>
      <IphoneGuide open={guide} onClose={() => setGuide(false)} name={name} icon={`/api/app-icon?slug=${encodeURIComponent(slug)}&size=192`}
                   themeColor={color} alertsNote={false} />
    </div>
  );
}

/**
 * The order page (/order/{token}): "Get updates on this phone", for a customer
 * who opens the order from WhatsApp, on any device. Hidden where alerts can't
 * work, once this device has them, and once the order is over.
 */
export function OrderAlertsRow({ token, brand = '#0d9488', when = 'When it ships, and when it’s out for delivery.' }) {
  const [state, setState] = useState(() => {
    if (!token || !pushSupported() || pushPermission() === 'denied') return 'hidden';
    try { if (localStorage.getItem(ORDER_ALERTS_KEY(token))) return 'hidden'; } catch { return 'hidden'; }
    return 'card';
  });
  if (state === 'hidden') return null;
  const turnOn = async () => {
    setState('busy');
    const r = await enablePush();
    if (!r.ok) { setState(r.reason === 'dismissed' ? 'card' : r.reason === 'denied' ? 'hidden' : 'failed'); return; }
    const saved = await addCustomerDevice(token, r.sub);
    if (saved.ok) { try { localStorage.setItem(ORDER_ALERTS_KEY(token), '1'); } catch { /* private mode */ } }
    setState(saved.ok ? 'on' : 'failed');
  };
  return (
    <div className="rounded-2xl border border-gray-100 bg-white px-4 py-3 flex items-center gap-3" aria-live="polite">
      <span className="w-9 h-9 rounded-xl grid place-items-center flex-shrink-0" style={{ background: `${brand}1a`, color: brand }}>
        {state === 'on' ? <Check size={18} aria-hidden="true" /> : <BellRing size={18} aria-hidden="true" />}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-bold text-gray-900 leading-tight">{state === 'on' ? 'Updates are on' : 'Get updates on this phone'}</p>
        <p className="text-[11px] text-gray-500 mt-0.5 leading-snug">
          {state === 'on' ? 'We’ll tell you when it ships and when it’s out for delivery.'
            : state === 'failed' ? 'Could not turn them on. Try again.' : `${when} Free.`}
        </p>
      </div>
      {state !== 'on' && (
        <button type="button" onClick={turnOn} disabled={state === 'busy'}
                className="h-10 px-3.5 rounded-xl text-white text-xs font-bold flex-shrink-0 disabled:opacity-60" style={{ background: brand }}>
          {state === 'busy' ? '…' : 'Turn on'}
        </button>
      )}
    </div>
  );
}
