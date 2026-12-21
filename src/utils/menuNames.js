// Menu languages: which names still have to be written, and how the written ones
// go onto the menu. PURE: used by Manage › Menu › Menu languages and by
// api/menu-names.js, which does the writing.
import { hasNames, langInfo } from './menuText.js';

export const BATCH = 6;      // names in one request: a few seconds of writing each
export const PARALLEL = 3;   // requests at the same time

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const same = (a, b) => String(a || '').trim() === String(b || '').trim();

/** Does the description still need its translations? */
export function aboutStale(p, langs) {
  if (!clean(p?.description, 1)) return false;
  return !p.about || !same(p.about.src, p.description) || langs.some((c) => c !== 'en' && !String(p.about[c] || '').trim());
}

/** Dishes and categories that need names in these languages: [{ id, kind, name, about, category, foodType }]. */
export function namesToWrite(config, langs) {
  const cats = (config?.categories || []).filter((c) => c && c.id && c.id !== 'all');
  const label = (id) => { const c = cats.find((x) => x.id === id); return c?.label || c?.name || ''; };
  return [
    ...cats.filter((c) => !hasNames(c, langs)).map((c) => ({ id: `c:${c.id}`, kind: 'category', name: clean(c.label || c.name, 60) })),
    ...(config?.products || []).filter((p) => p && p.name && (!hasNames(p, langs) || aboutStale(p, langs)))
      .map((p) => ({ id: `d:${p.id}`, kind: 'dish', name: clean(p.name, 120), about: clean(p.description, 300), category: label(p.category), foodType: p.foodType || '' })),
  ].filter((x) => x.name);
}

export function batchesOf(list, size = BATCH) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * What came back for one item, made safe to show: one line, not too long, and
 * really in the script it claims (a Tamil name in English letters is dropped,
 * so the guest sees the restaurant's own spelling instead).
 */
export function cleanWritten(row, langs) {
  const take = (from, max) => {
    const box = {};
    for (const c of langs) {
      const s = clean(from?.[c], max);
      if (s && langInfo(c).script.test(s)) box[c] = s;
    }
    return box;
  };
  return { names: take(row?.names, 90), about: take(row?.about, 160) };
}

/** One dish or category with what was written. Names the owner already checked are never replaced. */
function withWritten(x, written, original, langs) {
  if (!written) return x;
  const next = { ...x };
  if (!hasNames(x, langs)) {
    const keep = x.names && same(x.names.src, original) ? x.names : {};
    next.names = { ...written.names, ...onlyFilled(keep), src: original, ok: false };
    if (same(next.names.en, original)) delete next.names.en;
  }
  if (clean(x.description, 1) && Object.keys(written.about).length && aboutStale(x, langs)) {
    const keep = x.about && same(x.about.src, x.description) ? x.about : {};
    next.about = { ...written.about, ...onlyFilled(keep), src: x.description };
    if (same(next.about.en, x.description)) delete next.about.en;
  }
  return next;
}
const onlyFilled = (box) => Object.fromEntries(Object.entries(box).filter(([k, v]) => k !== 'src' && k !== 'ok' && String(v || '').trim()));

/** The menu with everything written so far: { products, categories }. */
export function applyWritten(config, results, langs) {
  return {
    products: (config.products || []).map((p) => withWritten(p, results[`d:${p.id}`], p.name, langs)),
    categories: (config.categories || []).map((c) => withWritten(c, results[`c:${c.id}`], c.label || c.name, langs)),
  };
}

/** The owner's own corrections for one dish or category, marked as checked. */
export function withChecked(x, draft, original) {
  const next = { ...x, names: { ...trimAll(draft.names), src: original, ok: true } };
  if (clean(x.description, 1) && Object.values(draft.about || {}).some((v) => String(v || '').trim())) next.about = { ...trimAll(draft.about), src: x.description };
  return next;
}
const trimAll = (box) => Object.fromEntries(Object.entries(box || {}).filter(([k]) => k !== 'src' && k !== 'ok').map(([k, v]) => [k, clean(v, 160)]).filter(([, v]) => v));
