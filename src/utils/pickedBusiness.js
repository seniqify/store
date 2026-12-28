// The business someone chose on the website (/start?for=hotel, /plans?for=hotel):
// kept for this visit, so the sign-up opens with it already picked. A hotel is
// the restaurant type with its own category; its rooms are switched on later in
// the dashboard.
const KEY = 'pocketlink_business';
const PICK = Object.freeze({
  shop: { type: 'product', category: '' },
  restaurant: { type: 'restaurant', category: '' },
  hotel: { type: 'restaurant', category: 'Lodge & Stay' },
  service: { type: 'service', category: '' },
});

/** Keep the ?for= of an address, when it is one of the four. */
export function rememberBusiness(search) {
  const id = new URLSearchParams(search).get('for');
  if (!Object.hasOwn(PICK, id ?? '')) return;
  try { sessionStorage.setItem(KEY, id); } catch { /* private mode */ }
}

/** { type, category } for the sign-up, or null when nothing was chosen. */
export function pickedBusiness() {
  try {
    const id = sessionStorage.getItem(KEY) ?? '';
    return Object.hasOwn(PICK, id) ? PICK[id] : null;
  } catch { return null; }
}

export function forgetBusiness() {
  try { sessionStorage.removeItem(KEY); } catch { /* private mode */ }
}
