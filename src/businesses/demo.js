// A sample shop anyone can try (/demo/<slug>). It looks and works like a real
// one, but nothing leaves the page: no order is saved, no message is sent and
// nobody can be paid. Its contact buttons reach PocketLink, never the made-up
// number in the sample (a made-up number may belong to a real person).
import { SUPPORT_WA } from '../utils/support.js';

export const asDemo = (config) => ({
  ...config,
  demo:           true,
  demoPath:       `/demo/${config.slug}`,
  slug:           null,            // no Manage link, no reviews, no saving
  whatsappNumber: SUPPORT_WA,
  whatsapp:       SUPPORT_WA,
  waMessage:      `Hi PocketLink, I tried the sample shop "${config.businessName}". I want one for my business.`,
  phone:          `+91 ${SUPPORT_WA.slice(2, 7)} ${SUPPORT_WA.slice(7)}`,
  email:          '',
  upi:            '',
  bank:           null,
  gst:            '',
});
