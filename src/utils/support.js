// PocketLink's own help number on WhatsApp, for links inside the app.
export const SUPPORT_WA = '918482840808';

/** A WhatsApp chat with PocketLink, with the first message already written. */
export function supportLink(message) {
  return `https://wa.me/${SUPPORT_WA}?text=${encodeURIComponent(message)}`;
}
