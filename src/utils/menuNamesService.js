import { hashPin } from './pinHash';

/**
 * Ask /api/menu-names to write a few names (see utils/menuNames.js BATCH).
 * Resolves { items: { id: { names, about } } } or { error }. Never throws.
 */
export async function writeNames(slug, pin, langs, items) {
  try {
    const r = await fetch('/api/menu-names', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, hashedPin: await hashPin(pin), langs, items }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data?.error || !data?.items) return { error: data?.error || `http_${r.status}` };
    return data;
  } catch {
    return { error: 'failed' };
  }
}

export const WRITE_ERRORS = {
  plan: 'Your plan has ended. Renew it, then the names can be written.',
  pin: 'Your PIN was not accepted. Lock the dashboard, sign in again and retry.',
  kind: 'Menu languages are for restaurants.',
};
