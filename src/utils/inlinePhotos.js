// A photo is kept inside the shop's own data (base64) only until it is uploaded
// to storage. A sign-up closed too soon can leave one there, and it makes every
// opening of the shop slow. The dashboard moves it when the owner next opens it.
import { fetchStore, updateStore } from './storeService';
import { isBase64Image, uploadConfigImages, uploadSingleImage } from './imageStorage';

/** Does this shop still carry a photo inside its own data? */
export function hasInlinePhotos(config) {
  return isBase64Image(config?.logo) || isBase64Image(config?.coverImage)
    || (Array.isArray(config?.products) ? config.products : []).some((p) => isBase64Image(p?.image)
      || (Array.isArray(p?.images) && p.images.some(isBase64Image))
      || (Array.isArray(p?.variants?.options) && p.variants.options.some((o) => isBase64Image(o?.image))));
}

/**
 * Upload those photos and save their links, on the shop as it is in the database
 * now. True when something was moved. Never throws: next time will do.
 */
export async function moveInlinePhotos(slug, pin) {
  try {
    const live = await fetchStore(slug);
    if (!hasInlinePhotos(live)) return false;
    const [products, logo, coverImage] = await Promise.all([
      uploadConfigImages(live.products, slug),
      uploadSingleImage(live.logo, slug, 'logo'),
      uploadSingleImage(live.coverImage, slug, 'cover'),
    ]);
    if (JSON.stringify([products, logo, coverImage]) === JSON.stringify([live.products, live.logo, live.coverImage])) return false;
    await updateStore(slug, { ...live, products, logo, coverImage }, pin);
    return true;
  } catch {
    return false;
  }
}
