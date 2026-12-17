// The only script on the website pages: menus, the "Select your business"
// picker, the call-back form and PocketLink's own visitor tags. Every page
// reads and links fine without it.
import './site.css';
import { startSiteTags, tagPageView, tagEvent } from '../config/siteTags.js';

const LEAD_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sales-lead-in?src=web`;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ── Which ad brought this person: kept for the visit, put on their lead ─────
function source() {
  const KEY = 'pl_from';
  try {
    const q = new URLSearchParams(location.search);
    const s = [q.get('utm_source'), q.get('utm_campaign')].filter(Boolean).join('/')
      || (q.get('fbclid') ? 'meta ad' : '') || (q.get('gclid') ? 'google ad' : '');
    if (s) sessionStorage.setItem(KEY, s.replace(/[^\w ./|+-]/g, '').slice(0, 40));
    // A PocketLink team member's link keeps its code for the sign-up (see salesRef.js).
    return sessionStorage.getItem(KEY) || '';
  } catch { return ''; }
}
const from = source();

// The number Meta gave this ad click and this browser. They go with a call-back
// request, so Meta can be told later that the person became a customer (never
// who they are: shared/site-meta.mjs).
function adNumbers() {
  const KEY = 'pl_fbc';
  const cookie = (n) => (document.cookie.match(new RegExp(`(?:^|; )${n}=([^;]*)`)) || [])[1] || '';
  let kept = '';
  try {
    const id = new URLSearchParams(location.search).get('fbclid');
    if (id) sessionStorage.setItem(KEY, `fb.1.${Date.now()}.${id}`);
    kept = sessionStorage.getItem(KEY) || '';
  } catch { /* private window */ }
  return () => ({ fbc: cookie('_fbc') || kept, fbp: cookie('_fbp') });
}
const ad = adNumbers();

// ── Menus: one open at a time, closed by a tap outside or Escape ────────────
const menus = $$('details[data-menu]');
for (const m of menus) m.addEventListener('toggle', () => { if (m.open) for (const o of menus) if (o !== m) o.open = false; });
document.addEventListener('click', (e) => { for (const m of menus) if (m.open && (!m.contains(e.target) || e.target.closest('a'))) m.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') for (const m of menus) if (m.open) { m.open = false; $('summary', m).focus(); } });

// ── Select your business ────────────────────────────────────────────────────
const tabs = $$('[data-kind-tab]');
if (tabs.length) {
  const show = (kind, focus) => {
    if (!tabs.some((t) => t.dataset.kindTab === kind)) return;
    for (const t of tabs) {
      const on = t.dataset.kindTab === kind;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      if (on && focus) t.focus();
    }
    for (const p of $$('[data-kind]')) p.hidden = p.dataset.kind !== kind;
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { show(t.dataset.kindTab); history.replaceState(null, '', `#${t.dataset.kindTab}`); });
    t.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (step) { e.preventDefault(); show(tabs[(i + step + tabs.length) % tabs.length].dataset.kindTab, true); }
    });
  });
  const fromHash = () => show(location.hash.slice(1));
  window.addEventListener('hashchange', fromHash);
  fromHash();
}

// ── A row that moves sideways: its two arrows ───────────────────────────────
const rail = $('[data-rail]');
if (rail) {
  const arrows = $$('[data-rail-go]');
  const step = () => (rail.children[1]?.offsetLeft || 0) - (rail.children[0]?.offsetLeft || 0) || 300;
  const mark = () => { for (const a of arrows) a.disabled = Number(a.dataset.railGo) < 0 ? rail.scrollLeft < 8 : rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8; };
  for (const a of arrows) a.addEventListener('click', () => rail.scrollBy({ left: step() * Number(a.dataset.railGo), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  rail.addEventListener('scroll', mark, { passive: true });
  window.addEventListener('resize', mark);
  mark();
}

// ── What do returned parcels cost you? (the same sum as codCost in more.mjs) ─
const calc = $('form[data-calc]');
if (calc) {
  const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  const work = () => {
    const [parcels, back, courier] = ['parcels', 'back', 'courier'].map((k) => Number(calc.elements[k].value));
    const each = courier * 2;
    const lost = Math.round(parcels * (back / 100) * each);
    const after = Math.round((parcels / 2) * (back / 100) * each + (parcels / 2) * (Math.min(back, 3) / 100) * each);
    const out = { lost: inr(lost), returned: Math.round(parcels * (back / 100)), year: inr(lost * 12), saved: inr(Math.max(0, lost - after)) };
    for (const el of $$('[data-out]', calc)) el.textContent = out[el.dataset.out];
    for (const el of $$('input', calc)) $(`#o-${el.name}`).textContent = el.dataset.unit === '₹' ? `₹${el.value}` : `${el.value}${el.dataset.unit}`;
    // The person who calls back sees the same numbers on the lead.
    const form = $('form[data-callback]');
    if (form) form.dataset.callback = `cod calculator ${parcels}/month ${back}% back`;
  };
  calc.addEventListener('input', work);
  calc.addEventListener('submit', (e) => e.preventDefault());
  work();
}

// ── Call me back ────────────────────────────────────────────────────────────
const mr = document.documentElement.lang === 'mr';
const SAY = mr
  ? { name: 'तुमचे नाव लिहा.', phone: '10 अंकी मोबाईल नंबर लिहा.', busy: 'पाठवत आहे…', fail: 'पाठवता आले नाही. पुन्हा प्रयत्न करा, किंवा WhatsApp वर मेसेज करा.', done: 'धन्यवाद! आम्ही लवकरच फोन करू.', when: 'सकाळी 9:30 ते रात्री 8 या वेळेत. रात्री आलेल्या विनंतीला दुसऱ्या दिवशी सकाळी फोन येतो.' }
  : { name: 'Please enter your name.', phone: 'Please enter a 10-digit mobile number.', busy: 'Sending…', fail: 'Could not send. Please try again, or message us on WhatsApp.', done: 'Thank you! We’ll call you soon.', when: 'Between 9:30 am and 8 pm. A request at night is called the next morning.' };
for (const form of $$('form[data-callback]')) {
  const err = $('.err', form), button = $('button[type=submit]', form), label = button.textContent;
  const val = (n) => (form.elements[n]?.value || '').trim();
  const wrong = (field, text) => { err.textContent = text; err.hidden = false; if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); } };
  form.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); err.hidden = true; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const digits = val('phone').replace(/\D/g, '');
    if (val('name').length < 2) { wrong(form.elements.name, SAY.name); return; }
    if (digits.length < 10 || !/^[6-9]\d{9}$/.test(digits.slice(-10))) { wrong(form.elements.phone, SAY.phone); return; }
    button.disabled = true; button.textContent = SAY.busy;
    try {
      const r = await fetch(LEAD_URL, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // "Page contact · Restaurant or café · facebook/solapur" is what the CRM shows.
        body: JSON.stringify({ name: val('name'), phone: digits.slice(-10), shop: val('shop'), city: val('city'), hp: val('hp'), ...ad(),
          page: [form.dataset.callback, val('type'), from].filter(Boolean).join(' · ').slice(0, 60) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { wrong(null, j.error && !mr ? j.error : SAY.fail); button.disabled = false; button.textContent = label; return; }
      tagEvent('lead', { plan: form.dataset.callback });
      const thanks = document.createElement('div');
      thanks.className = 'thanks'; thanks.setAttribute('role', 'status'); thanks.tabIndex = -1;
      const h = document.createElement('h2'); h.textContent = SAY.done;
      const p = document.createElement('p'); p.textContent = SAY.when;
      thanks.append(h, p); form.replaceChildren(thanks); thanks.focus();
    } catch {
      wrong(null, SAY.fail); button.disabled = false; button.textContent = label;
    }
  });
}

// ── PocketLink's own tags (src/config/siteTags.js; off while the ids are empty) ─
startSiteTags();
tagPageView(document.body.dataset.page || location.pathname);
document.addEventListener('click', (e) => { if (e.target.closest('a[href^="https://wa.me/"]')) tagEvent('whatsapp'); });
