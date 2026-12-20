import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, BellRing, Loader2 } from 'lucide-react';
import {
  canPromptInstall, onInstallChange, promptInstall, isStandalone, devicePlatform,
  pushSupported, pushPermission, enablePush, currentSubscription, snoozed, snooze,
} from '../../pwa/pwa.js';
import { addOwnerDevice, sendTestAlert } from '../../pwa/alertsService.js';
import IphoneGuide from '../../pwa/IphoneGuide.jsx';

/**
 * Manage › Home: "Get the PocketLink app" and "Never miss an order"
 * (founder-approved mockup GdiMaiqUcFtbc19rJza1Jt, screens 1 and 5).
 *
 *   AppInstallCard  Android and computers: our button opens the browser's own
 *                   Install box. iPhone: the 3-tap Safari guide. Gone once the
 *                   app is open from the home screen, or for 14 days on Later.
 *   AlertsCard      the browser's Allow question, then this device rings for
 *                   new orders (push_owner_subscribe), and a test alert.
 *                   Gone once this device rings, or for 7 days on Later.
 */

const PERKS = ['Opens your shop in one tap', 'Full screen, like any app', 'New-order alerts, even when closed (turn them on below)'];
const APP_KEY = (slug) => `pl_app_card_later_${slug}`;
const ALERTS_KEY = (slug) => `pl_alerts_later_${slug}`;
const ON_KEY = (slug) => `pl_alerts_on_${slug}`;

const useCanPrompt = () => useSyncExternalStore(onInstallChange, canPromptInstall, () => false);

export function AppInstallCard({ slug, themeColor = '#0d9488' }) {
  const canPrompt = useCanPrompt();
  const [state, setState] = useState(() => (isStandalone() || snoozed(APP_KEY(slug)) ? 'hidden' : 'card'));
  const [guide, setGuide] = useState(false);
  const [help, setHelp] = useState(false);
  const platform = devicePlatform();
  if (state === 'hidden') return null;

  const install = async () => {
    if (platform === 'ios') { setGuide(true); return; }
    if (!canPromptInstall()) { setHelp(true); return; }
    const r = await promptInstall();
    if (r === 'accepted') setState('done');
  };
  const later = () => { snooze(APP_KEY(slug), 14); setState('hidden'); };

  if (state === 'done') {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 mb-5 flex items-center gap-3" aria-live="polite">
        <Check size={20} className="text-emerald-700 flex-shrink-0" aria-hidden="true" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-emerald-900">PocketLink is on your {platform === 'desktop' ? 'computer' : 'home screen'}</p>
          <p className="text-xs text-emerald-800 mt-0.5">Next: tap <b>Turn on alerts</b> below, so new orders ring on this {platform === 'desktop' ? 'computer' : 'phone'}.</p>
        </div>
        <button type="button" onClick={() => setState('hidden')} className="h-10 px-3 rounded-xl text-xs font-bold text-emerald-800">OK</button>
      </section>
    );
  }

  return (
    <section aria-labelledby="app-card-h" className="rounded-2xl border bg-white shadow-sm p-4 mb-5 space-y-3" style={{ borderColor: `${themeColor}55` }}>
      <div className="flex items-center gap-3">
        <img src="/pocketlink-app-192.png" alt="" className="rounded-[14px] shadow-sm flex-shrink-0" style={{ width: 52, height: 52 }} />
        <div className="flex-1 min-w-0">
          <h2 id="app-card-h" className="text-[15px] font-extrabold text-gray-900">Get the PocketLink app</h2>
          <p className="text-xs text-gray-500 mt-0.5">Free. No Play Store, nothing to download.</p>
        </div>
      </div>
      <ul className="list-none m-0 p-0 space-y-1.5">
        {PERKS.map((p) => (
          <li key={p} className="flex items-center gap-2 text-[13px] text-gray-800">
            <Check size={16} className="text-emerald-700 flex-shrink-0" aria-hidden="true" />{p}
          </li>
        ))}
      </ul>
      {help && (
        <p className="text-xs text-gray-700 bg-gray-50 border border-gray-100 rounded-xl px-3 py-2.5 leading-relaxed" aria-live="polite">
          {platform === 'desktop'
            ? 'In Chrome or Edge: click the Install icon at the right end of the address bar, or open the browser menu and choose “Install PocketLink”.'
            : 'Open the browser menu (⋮ at the top right) and tap “Install app” or “Add to Home screen”. Use Chrome for the best result.'}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={install} className="flex-1 h-11 rounded-xl text-white text-sm font-bold" style={{ backgroundColor: themeColor }}>
          {platform === 'ios' ? 'Add to Home Screen' : canPrompt ? 'Install app' : 'How to install'}
        </button>
        <button type="button" onClick={later} className="h-11 px-4 rounded-xl border-[1.5px] border-gray-200 bg-white text-gray-700 text-[13px] font-semibold">Later</button>
      </div>
      <IphoneGuide open={guide} onClose={() => setGuide(false)} themeColor={themeColor} />
    </section>
  );
}

export function AlertsCard({ slug, pin, themeColor = '#0d9488' }) {
  // 'checking' | 'hidden' | 'card' | 'busy' | 'on' | 'denied' | 'error'
  const [state, setState] = useState(() => (!pushSupported() || snoozed(ALERTS_KEY(slug)) ? 'hidden' : 'checking'));
  const [test, setTest] = useState('');

  useEffect(() => {
    if (state !== 'checking') return undefined;
    let alive = true;
    (async () => {
      const sub = await currentSubscription();
      let mine = '';
      try { mine = localStorage.getItem(ON_KEY(slug)) || ''; } catch { /* private mode */ }
      if (!alive) return;
      if (pushPermission() === 'granted' && sub && mine === sub.endpoint) setState('hidden');
      else setState(pushPermission() === 'denied' ? 'denied' : 'card');
    })();
    return () => { alive = false; };
  }, [state, slug]);

  if (state === 'hidden' || state === 'checking') return null;

  const turnOn = async () => {
    setState('busy');
    const r = await enablePush();
    if (!r.ok) { setState(r.reason === 'denied' ? 'denied' : r.reason === 'dismissed' ? 'card' : 'error'); return; }
    const saved = await addOwnerDevice(slug, pin, r.sub);
    if (!saved.ok) { setState('error'); return; }
    try { localStorage.setItem(ON_KEY(slug), r.sub.endpoint); } catch { /* private mode */ }
    setState('on');
  };
  const sendTest = async () => {
    setTest('sending');
    const r = await sendTestAlert(slug, pin);
    setTest(r.ok ? 'sent' : r.reason === 'too_soon' ? 'wait' : 'failed');
  };

  return (
    <section aria-labelledby="alerts-card-h" className="rounded-2xl border border-gray-100 bg-white shadow-sm p-4 mb-5 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: `${themeColor}1a`, color: themeColor }}>
          <BellRing size={22} aria-hidden="true" />
        </span>
        <div className="flex-1 min-w-0">
          <h2 id="alerts-card-h" className="text-[15px] font-extrabold text-gray-900">{isStandalone() ? 'Turn on new-order alerts' : 'Never miss an order'}</h2>
          <p className="text-[13px] text-gray-600 mt-0.5 leading-relaxed">
            This {devicePlatform() === 'desktop' ? 'computer' : 'phone'} rings the moment an order comes in, even when PocketLink is closed. Free, no Coins used.
          </p>
        </div>
      </div>

      {(state === 'card' || state === 'busy') && (
        <div className="flex gap-2">
          <button type="button" onClick={turnOn} disabled={state === 'busy'}
                  className="flex-1 h-11 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60" style={{ backgroundColor: themeColor }}>
            {state === 'busy' && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}{state === 'busy' ? 'Connecting…' : 'Turn on alerts'}
          </button>
          <button type="button" onClick={() => { snooze(ALERTS_KEY(slug), 7); setState('hidden'); }}
                  className="h-11 px-4 rounded-xl border-[1.5px] border-gray-200 bg-white text-gray-700 text-[13px] font-semibold">Later</button>
        </div>
      )}

      {state === 'busy' && <p className="text-xs text-gray-500" aria-live="polite">The first time can take up to a minute. Keep this page open.</p>}

      {state === 'on' && (
        <div className="space-y-2" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-700"><Check size={18} aria-hidden="true" />Alerts are on for this device</p>
          <button type="button" onClick={sendTest} disabled={test === 'sending'}
                  className="w-full h-11 rounded-xl border-[1.5px] border-gray-200 bg-white text-gray-900 text-sm font-bold disabled:opacity-60">
            {test === 'sending' ? 'Sending…' : 'Send me a test alert'}
          </button>
          {test === 'sent' && <p className="text-xs text-gray-600">Sent. It arrives in a few seconds. Change what rings in Settings › Notifications.</p>}
          {test === 'wait' && <p className="text-xs text-gray-600">One test at a time: try again in a few seconds.</p>}
          {test === 'failed' && <p className="text-xs text-rose-700">Could not send the test. Check your internet and try again.</p>}
        </div>
      )}

      {state === 'denied' && (
        <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 leading-relaxed">
          Alerts are blocked for this site. Tap the lock icon next to the address (or open the browser&rsquo;s site settings), allow Notifications, then come back here.
        </p>
      )}
      {state === 'error' && (
        <div className="flex items-center gap-2">
          <p className="flex-1 text-xs text-rose-700">Could not turn alerts on. Check your internet and try again.</p>
          <button type="button" onClick={() => setState('card')} className="h-10 px-3 rounded-xl border border-gray-200 text-xs font-bold text-gray-800">Try again</button>
        </div>
      )}
    </section>
  );
}
