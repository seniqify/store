// The rules of a photo on a booking, kept apart so they can be tested
// (supabase/functions/booking-photo).

const TOKEN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const PHOTO_BUCKET = 'booking-photos';
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

/** The first bytes say what a file really is, whatever its name says. */
export function pictureType(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', type: 'image/png' };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { ext: 'webp', type: 'image/webp' };
  return null;
}

/** The picture inside a data: address, or null when it is not one we take. */
export function readPicture(dataUrl) {
  const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || m[1].length > MAX_PHOTO_BYTES * 1.4) return null;
  let bin;
  try { bin = atob(m[1]); } catch { return null; }
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const kind = pictureType(bytes);
  return kind && bytes.length <= MAX_PHOTO_BYTES ? { bytes, ...kind } : null;
}

/** What the browser asked for, or null when it is not usable. */
export function readPhotoRequest(body) {
  const { action, by } = body || {}; const key = String(body?.key || ''); const id = body?.id ? String(body.id) : null;
  if (!['add', 'remove'].includes(action) || !['booking', 'quote', 'work', 'shop'].includes(by)) return null;
  if (id !== null && !TOKEN.test(id)) return null;
  if (['booking', 'quote'].includes(by) ? !TOKEN.test(key) : !/^[A-Za-z0-9-]{2,80}$/.test(key)) return null;
  if (['work', 'shop'].includes(by) && !id) return null;
  if (by === 'shop' && !/^[0-9a-f]{64}$/.test(String(body.pin || ''))) return null;
  const file = action === 'remove' ? String(body.file || '') : null;
  if (action === 'remove' && !/^[A-Za-z0-9._/-]{10,200}$/.test(file)) return null;
  return { action, by, key, id, pin: by === 'shop' ? body.pin : null, kind: ['before', 'after'].includes(body.kind) ? body.kind : null, file };
}
