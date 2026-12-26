import { addPhoto } from '../../utils/bookingService';

/** Sends the photos kept by PhotoPick. Resolves to false when one did not go through. */
export async function sendPhotos(who, photos) {
  let ok = true;
  for (const p of photos) { try { await addPhoto(who, p); } catch { ok = false; } }
  return ok;
}
