// Where the main page keeps the guest's dine-in pick (2026-12-11).
export const GUEST_KEY = 'pl_dine_guest';            // the same name / phone the table page remembers
export const pendKey = (slug) => `pl_dine_pick_${slug}`;
export const placeKey = (slug) => `pl_dine_place_${slug}`;
export const read = (store, k) => { try { return JSON.parse(store.getItem(k) || 'null'); } catch { return null; } };
export const write = (store, k, v) => { try { if (v == null) store.removeItem(k); else store.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
