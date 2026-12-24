import { useCallback, useEffect, useState } from 'react';
import { Bell, Smartphone, Monitor, Loader2 } from 'lucide-react';
import { alertKindsFor, alertSettings, listOwnerDevices, removeOwnerDevice, sendTestAlert, addOwnerDevice } from '../../pwa/alertsService.js';
import { pushSupported, pushPermission, enablePush, currentSubscription } from '../../pwa/pwa.js';

/**
 * Settings › Notifications (founder-approved mockup GdiMaiqUcFtbc19rJza1Jt,
 * screen 7). What rings is the shop's choice, saved in config.alerts through
 * the same Save as every setting; the devices that ring are listed from
 * push_owner_devices, each with Remove.
 *
 * Defaults (decided 20 December 2026): on for new order, payment received,
 * COD confirmed, parcel coming back and the 9 pm summary; off for delivered,
 * new review and running out. Quiet hours off until switched on.
 */

const TIMES = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
const label12 = (t) => {
  const h = Number(t.slice(0, 2));
  return `${h % 12 || 12}:00 ${h < 12 ? 'am' : 'pm'}`;
};
const ON_KEY = (slug) => `pl_alerts_on_${slug}`;

export default function NotificationSettings({ config, pin, themeColor = '#0d9488', onSave, saveStatus }) {
  const slug = config?.slug;
  const saved = alertSettings(config);
  const [d, setD] = useState(saved);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const [devices, setDevices] = useState(null);   // null = loading
  const [mine, setMine] = useState('');           // this device's endpoint, if it rings
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');

  const [round, setRound] = useState(0);
  const load = useCallback(() => setRound((n) => n + 1), []);
  useEffect(() => {
    if (!slug || !pin) return undefined;
    let alive = true;
    Promise.all([listOwnerDevices(slug, pin), currentSubscription()]).then(([r, sub]) => {
      if (!alive) return;
      let on = '';
      try { on = localStorage.getItem(ON_KEY(slug)) || ''; } catch { /* private mode */ }
      setDevices(r.ok ? r.devices : []);
      setMine(sub && on === sub.endpoint ? sub.endpoint : '');
    });
    return () => { alive = false; };
  }, [slug, pin, round]);

  const toggle = (key) => setD((x) => ({ ...x, [key]: !x[key] }));
  const sw = (on, onClick, label) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
            className="relative w-12 h-7 rounded-full flex-shrink-0" style={{ backgroundColor: on ? themeColor : '#d1d5db' }}>
      <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${on ? 'right-1' : 'left-1'}`} />
    </button>
  );

  const thisDevice = async () => {
    setBusy('add'); setNote('');
    const r = await enablePush();
    if (!r.ok) {
      setBusy('');
      setNote(r.reason === 'denied' ? 'Alerts are blocked for this site: allow Notifications in the browser’s site settings.'
        : r.reason === 'unsupported' ? 'This browser can’t show alerts. On iPhone, add PocketLink to the home screen first.'
        : r.reason === 'dismissed' ? '' : 'Could not turn alerts on. Try again.');
      return;
    }
    const s = await addOwnerDevice(slug, pin, r.sub);
    if (s.ok) { try { localStorage.setItem(ON_KEY(slug), r.sub.endpoint); } catch { /* private mode */ } }
    else setNote('Could not turn alerts on. Try again.');
    setBusy('');
    load();
  };
  const remove = async (dev) => {
    setBusy(dev.id); setNote('');
    await removeOwnerDevice(slug, pin, { id: dev.id });
    setBusy('');
    load();
  };
  const test = async () => {
    setBusy('test'); setNote('');
    const r = await sendTestAlert(slug, pin);
    setBusy('');
    setNote(r.ok ? `Test alert sent to ${r.devices} ${r.devices === 1 ? 'device' : 'devices'}.`
      : r.reason === 'no_devices' ? 'No device rings yet: turn alerts on for this device first.'
      : r.reason === 'too_soon' ? 'One test at a time: try again in a few seconds.' : 'Could not send the test.');
  };

  const card = 'rounded-2xl border border-gray-100 bg-white p-4 space-y-3';
  const canAdd = pushSupported() && pushPermission() !== 'denied' && !mine;

  return (
    <div className="space-y-3" id="notifications">
      <div className={card}>
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-gray-50">
            <Bell size={20} style={{ color: themeColor }} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[15px] font-extrabold text-gray-900">Notifications</p>
            <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">Alerts on your phone and computer, even when PocketLink is closed. Free, no Coins.</p>
          </div>
        </div>
        <p className="text-[13px] font-bold text-gray-600 pt-1">What rings</p>
        <ul className="list-none m-0 p-0 divide-y divide-gray-100">
          {alertKindsFor(config).map((k) => (
            <li key={k.key} className="flex items-center gap-3 min-h-[54px]">
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-semibold text-gray-900">{k.name}</span>
                <span className="block text-xs text-gray-500">{k.sub}</span>
              </span>
              {sw(d[k.key], () => toggle(k.key), k.name)}
            </li>
          ))}
        </ul>
      </div>

      <div className={card}>
        <div className="flex items-center gap-3">
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-gray-900">Quiet hours</span>
            <span className="block text-xs text-gray-500">Alerts still arrive, just without sound</span>
          </span>
          {sw(d.quiet.on, () => setD((x) => ({ ...x, quiet: { ...x.quiet, on: !x.quiet.on } })), 'Quiet hours')}
        </div>
        {d.quiet.on && (
          <div className="grid grid-cols-2 gap-2">
            {[['from', 'From'], ['to', 'To']].map(([k, l]) => (
              <label key={k} className="block rounded-xl border-[1.5px] border-gray-200 px-3 py-1.5">
                <span className="block text-[11px] text-gray-500">{l}</span>
                <select value={d.quiet[k]} onChange={(e) => setD((x) => ({ ...x, quiet: { ...x.quiet, [k]: e.target.value } }))}
                        className="w-full bg-transparent text-[15px] font-bold text-gray-900 focus:outline-none">
                  {TIMES.map((t) => <option key={t} value={t}>{label12(t)}</option>)}
                </select>
              </label>
            ))}
          </div>
        )}
      </div>

      <button type="button" disabled={!dirty || saveStatus === 'saving'} onClick={() => onSave?.(d)}
              className="h-11 px-5 rounded-xl text-white text-sm font-bold disabled:opacity-40" style={{ backgroundColor: themeColor }}>
        {saveStatus === 'saving' && dirty ? 'Saving…' : 'Save notifications'}
      </button>

      <div className={card}>
        <p className="text-[13px] font-bold text-gray-600">Phones and computers that ring</p>
        {devices === null ? (
          <p className="text-xs text-gray-500 flex items-center gap-2"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Loading…</p>
        ) : devices.length === 0 ? (
          <p className="text-xs text-gray-500">None yet.</p>
        ) : (
          <ul className="list-none m-0 p-0 divide-y divide-gray-100">
            {devices.map((dev) => {
              const computer = /Windows|Mac|Linux|Chromebook|Computer/.test(dev.label || '');
              const Icon = computer ? Monitor : Smartphone;
              const since = dev.created_at ? new Date(dev.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
              return (
                <li key={dev.id} className="flex items-center gap-3 min-h-[54px]">
                  <span className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-gray-50" style={{ color: themeColor }}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-gray-900 truncate">{dev.label || 'A device'}</span>
                    <span className={`block text-xs ${dev.working ? 'text-gray-500' : 'text-amber-700'}`}>
                      {dev.working ? `On since ${since}` : 'Last alert did not arrive'}
                    </span>
                  </span>
                  <button type="button" onClick={() => remove(dev)} disabled={busy === dev.id}
                          className="h-9 px-3 rounded-xl border-[1.5px] border-gray-200 bg-white text-xs font-semibold text-gray-700 disabled:opacity-50">
                    {busy === dev.id ? 'Removing…' : 'Remove'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {canAdd ? (
          <button type="button" onClick={thisDevice} disabled={busy === 'add'}
                  className="w-full h-11 rounded-xl border-[1.5px] text-sm font-bold disabled:opacity-60" style={{ borderColor: themeColor, color: themeColor }}>
            {busy === 'add' ? 'Connecting… (up to a minute the first time)' : 'Turn on alerts for this device'}
          </button>
        ) : (
          <p className="text-xs text-gray-500 leading-relaxed">To add another phone, open PocketLink on it and tap Turn on alerts.</p>
        )}
        {devices?.length > 0 && (
          <button type="button" onClick={test} disabled={busy === 'test'}
                  className="w-full h-11 rounded-xl text-white text-sm font-bold disabled:opacity-60" style={{ backgroundColor: themeColor }}>
            {busy === 'test' ? 'Sending…' : 'Send a test alert'}
          </button>
        )}
        {note && <p className="text-xs text-gray-700" aria-live="polite">{note}</p>}
      </div>
    </div>
  );
}
