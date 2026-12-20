/**
 * Install as an app + order alerts (founder-approved mockup, 20 December 2026).
 *
 * What the browser can do, asked in one place:
 *   install    Chrome and Edge (Android, computers) fire `beforeinstallprompt`;
 *              we keep it and open the browser's own "Install app" box from our
 *              button. iPhone has no such box: Safari > Share > Add to Home
 *              Screen, so the screens show a picture guide instead.
 *   alerts     Web Push, through public/sw.js. Android and computers: in the
 *              browser or the installed app. iPhone: only from the home-screen
 *              icon (iOS 16.4+), which is why the iPhone guide comes first.
 *   manifest   the page's app: the dashboard is "PocketLink", a shop page is
 *              that shop (api/manifest.js). Set per page, before install.
 *
 * Nothing here runs at import time except listening for the install event, so
 * a page that never shows these cards pays nothing.
 */
import { VAPID_PUBLIC_KEY } from './pushConfig.js';

let deferred = null;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => { try { fn(); } catch { /* a screen gone */ } });

/** Keep Chrome's install event for our button. Call once, as early as possible (main.jsx). */
export function captureInstallPrompt() {
  if (typeof window === 'undefined' || window.__plInstallCapture) return;
  window.__plInstallCapture = true;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit(); });
  window.addEventListener('appinstalled', () => { deferred = null; emit(); });
}

export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const canPromptInstall = () => Boolean(deferred);

/** Open the browser's own Install box. 'accepted' | 'dismissed' | 'unavailable'. */
export async function promptInstall() {
  const e = deferred;
  if (!e) return 'unavailable';
  deferred = null;
  emit();
  try {
    await e.prompt();
    const choice = await e.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'unavailable';
  }
}

/** Opened from the home-screen icon (or the computer's app window)? */
export function isStandalone() {
  if (typeof window === 'undefined') return false;
  try {
    return window.matchMedia?.('(display-mode: standalone)').matches
      || window.matchMedia?.('(display-mode: minimal-ui)').matches
      || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

/** 'ios' | 'android' | 'desktop', from the browser's own description of itself. */
export function devicePlatform(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touch = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints) {
  const s = String(ua || '');
  if (/iPhone|iPad|iPod/i.test(s) || (/Macintosh/i.test(s) && Number(touch) > 1)) return 'ios';
  if (/Android/i.test(s)) return 'android';
  return 'desktop';
}

/** "Android · Chrome": how a device is listed in Settings › Notifications. */
export function deviceLabel(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touch = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints) {
  const s = String(ua || '');
  const p = devicePlatform(s, touch);
  const os = p === 'ios' ? (/iPad/i.test(s) || /Macintosh/i.test(s) ? 'iPad' : 'iPhone')
    : p === 'android' ? 'Android'
    : /Windows/i.test(s) ? 'Windows' : /Mac OS X|Macintosh/i.test(s) ? 'Mac' : /CrOS/i.test(s) ? 'Chromebook' : /Linux/i.test(s) ? 'Linux' : 'Computer';
  const browser = /EdgA?\//.test(s) ? 'Edge' : /SamsungBrowser/i.test(s) ? 'Samsung Internet' : /OPR\//.test(s) ? 'Opera'
    : /Firefox|FxiOS/i.test(s) ? 'Firefox' : /CriOS|Chrome\//.test(s) ? 'Chrome' : /Safari/i.test(s) ? 'Safari' : 'Browser';
  return `${os} · ${browser}`;
}

/** Can this browser get alerts right now? (iPhone: only from the home-screen icon.) */
export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export const pushPermission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

let registration = null;
/** public/sw.js, for the whole site. It has no fetch handler: pages load as before. */
export function registerServiceWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return Promise.resolve(null);
  registration ??= navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
  return registration;
}

function keyBytes(b64url) {
  const b64 = String(b64url).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const sameKey = (a, b) => {
  if (!a || !b) return false;
  const x = new Uint8Array(a); const y = new Uint8Array(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/** This browser's push subscription as { endpoint, p256dh, auth }, or null. */
export async function currentSubscription() {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    return sub ? subJson(sub) : null;
  } catch {
    return null;
  }
}

function subJson(sub) {
  const j = sub.toJSON();
  return { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth };
}

/**
 * Ask for alerts (the browser's own question) and subscribe.
 * Resolves { ok, sub } or { ok: false, reason: 'unsupported' | 'denied' | 'failed' }.
 * Call it from a tap: browsers only show the question after one.
 */
export async function enablePush() {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };
  let perm = Notification.permission;
  if (perm === 'default') {
    try { perm = await Notification.requestPermission(); } catch { perm = 'denied'; }
  }
  if (perm !== 'granted') return { ok: false, reason: perm === 'denied' ? 'denied' : 'dismissed' };
  try {
    const reg = await registerServiceWorker();
    if (!reg) return { ok: false, reason: 'failed' };
    await navigator.serviceWorker.ready;
    const key = keyBytes(VAPID_PUBLIC_KEY);
    let sub = await reg.pushManager.getSubscription();
    // Made with another key (never, unless the key is changed): start again.
    if (sub && !sameKey(sub.options?.applicationServerKey, key.buffer)) { await sub.unsubscribe(); sub = null; }
    // A browser that can't reach its push service waits forever: give up after
    // a minute. (A fresh browser's very first sign-up with Google can take ~35 s;
    // a phone already in use answers in a second or two.)
    sub ??= await Promise.race([
      reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
      new Promise((_, reject) => { setTimeout(() => reject(new Error('push service did not answer')), 60000); }),
    ]);
    const j = subJson(sub);
    return j.endpoint && j.p256dh && j.auth ? { ok: true, sub: j } : { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Point the page at its app: the manifest, the iPhone icon and name. */
export function setPageApp({ manifest, appleIcon, title } = {}) {
  if (typeof document === 'undefined') return;
  const head = document.head;
  const link = (rel) => head.querySelector(`link[rel="${rel}"]`) || head.appendChild(Object.assign(document.createElement('link'), { rel }));
  const meta = (name) => head.querySelector(`meta[name="${name}"]`) || head.appendChild(Object.assign(document.createElement('meta'), { name }));
  if (manifest) link('manifest').href = manifest;
  if (appleIcon) link('apple-touch-icon').href = appleIcon;
  if (title) meta('apple-mobile-web-app-title').content = String(title).slice(0, 30);
  meta('mobile-web-app-capable').content = 'yes';
  meta('apple-mobile-web-app-capable').content = 'yes';
}

/** Clear the number on the app icon (the owner is looking at the orders now). */
export function clearAppBadge() {
  try { navigator.clearAppBadge?.(); } catch { /* not supported */ }
}

/** Remember a choice on this device, for `days` days. */
export function snoozed(key) {
  try { return Number(localStorage.getItem(key) || 0) > Date.now(); } catch { return false; }
}
export function snooze(key, days) {
  try { localStorage.setItem(key, String(Date.now() + days * 86400000)); } catch { /* private mode */ }
}
