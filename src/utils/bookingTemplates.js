// The words of the automatic WhatsApp messages of bookings, as they are sent to
// WhatsApp for approval (one template for each event and language). The dashboard
// shows them; supabase/functions/booking-messages fills them. {{n}} are filled by
// supabase/service-messages-forward.sql, in this order. PURE.
import { formatINR } from './currency.js';

const T = (en, hi, mr) => ({ en, hi, mr });
/** event -> { category, body: {en, hi, mr}, button: {en, hi, mr}, link, sample: [...] } */
export const BOOKING_TEMPLATES = Object.freeze({
  confirmed: {
    category: 'Utility', link: 'booking/3f2a9c1e',
    body: T(
      'Hello {{1}}, your booking with {{2}} is confirmed.\n\nWork: {{3}}\nWhen: {{4}}\n\nTap the button to see your booking or change it.',
      'नमस्ते {{1}}, {{2}} के साथ आपकी बुकिंग पक्की हो गई है।\n\nकाम: {{3}}\nकब: {{4}}\n\nबुकिंग देखने या बदलने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, {{2}} सोबत तुमची बुकिंग पक्की झाली आहे.\n\nकाम: {{3}}\nकधी: {{4}}\n\nबुकिंग पाहण्यासाठी किंवा बदलण्यासाठी खालील बटण दाबा.'),
    button: T('See my booking', 'बुकिंग देखें', 'बुकिंग पहा'),
    sample: ['Anita', 'Sparkle Home Services', 'AC service', 'Sat 2 Jan, 10:00 am'],
  },
  going: {
    category: 'Utility', link: 'booking/3f2a9c1e',
    body: T(
      'Hello {{1}}, {{2}} from {{3}} is on the way to you.\n\nYour time: {{4}}\n\nTap the button to follow the work.',
      'नमस्ते {{1}}, {{2}} ({{3}}) आपके पास आने के लिए निकल चुके हैं।\n\nआपका समय: {{4}}\n\nकाम कहां तक पहुंचा, देखने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, {{2}} ({{3}}) तुमच्याकडे यायला निघाले आहेत.\n\nतुमची वेळ: {{4}}\n\nकाम कुठपर्यंत आले ते पाहण्यासाठी खालील बटण दाबा.'),
    button: T('See my booking', 'बुकिंग देखें', 'बुकिंग पहा'),
    sample: ['Anita', 'Ravi', 'Sparkle Home Services', '10:00 am'],
  },
  extra: {
    category: 'Utility', link: 'booking/3f2a9c1e',
    body: T(
      'Hello {{1}}, {{2}} needs your answer about extra work on your booking.\n\nExtra work: {{3}}\nPrice: {{4}}\n\nIt is done only after you say yes. Tap the button to answer.',
      'नमस्ते {{1}}, आपकी बुकिंग में अतिरिक्त काम के लिए {{2}} को आपका जवाब चाहिए।\n\nअतिरिक्त काम: {{3}}\nकीमत: {{4}}\n\nआपकी हां के बाद ही यह काम होगा। जवाब देने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, तुमच्या बुकिंगमधील जादा कामासाठी {{2}} ला तुमचे उत्तर हवे आहे.\n\nजादा काम: {{3}}\nकिंमत: {{4}}\n\nतुमच्या होकारानंतरच हे काम होईल. उत्तर देण्यासाठी खालील बटण दाबा.'),
    button: T('Answer', 'जवाब दें', 'उत्तर द्या'),
    sample: ['Anita', 'Sparkle Home Services', 'Gas top-up', '₹800'],
  },
  bill: {
    category: 'Utility', link: 'booking/3f2a9c1e',
    body: T(
      'Hello {{1}}, the work by {{2}} is done.\n\nWork: {{3}}\nTo pay: {{4}}\n\nTap the button to see the bill and pay.',
      'नमस्ते {{1}}, {{2}} का काम पूरा हो गया है।\n\nकाम: {{3}}\nभुगतान: {{4}}\n\nबिल देखने और भुगतान करने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, {{2}} चे काम पूर्ण झाले आहे.\n\nकाम: {{3}}\nद्यायची रक्कम: {{4}}\n\nबिल पाहण्यासाठी आणि पैसे देण्यासाठी खालील बटण दाबा.'),
    button: T('See the bill', 'बिल देखें', 'बिल पहा'),
    sample: ['Anita', 'Sparkle Home Services', 'AC service', '₹1,399'],
  },
  price: {
    category: 'Utility', link: 'quote/3f2a9c1e',
    body: T(
      'Hello {{1}}, the price you asked {{2}} for is ready.\n\nFor: {{3}}\nTotal: {{4}}\nGood until: {{5}}\n\nTap the button to see what is included and answer.',
      'नमस्ते {{1}}, आपने {{2}} से जो कीमत पूछी थी, वह तैयार है।\n\nकिसके लिए: {{3}}\nकुल: {{4}}\nकब तक मान्य: {{5}}\n\nइसमें क्या शामिल है, देखने और जवाब देने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, तुम्ही {{2}} कडे विचारलेली किंमत तयार आहे.\n\nकशासाठी: {{3}}\nएकूण: {{4}}\nकधीपर्यंत: {{5}}\n\nयात काय काय आहे ते पाहण्यासाठी आणि उत्तर देण्यासाठी खालील बटण दाबा.'),
    button: T('See the price', 'कीमत देखें', 'किंमत पहा'),
    sample: ['Pooja', 'Rang Mandap Decorators', 'Birthday decoration', '₹18,500', '3 Jan'],
  },
  due: {
    category: 'Marketing', link: 'sparkle-home?again=s1',
    body: T(
      'Hello {{1}}, it is time for your next service with {{2}}.\n\nService: {{3}}\n\nTap the button to choose a time that suits you.',
      'नमस्ते {{1}}, {{2}} के साथ आपकी अगली सर्विस का समय हो गया है।\n\nसर्विस: {{3}}\n\nअपनी सुविधा का समय चुनने के लिए नीचे का बटन दबाएं।',
      'नमस्कार {{1}}, {{2}} सोबत तुमच्या पुढील सर्व्हिसची वेळ झाली आहे.\n\nसर्व्हिस: {{3}}\n\nतुमच्या सोयीची वेळ निवडण्यासाठी खालील बटण दाबा.'),
    button: T('Choose a time', 'समय चुनें', 'वेळ निवडा'),
    sample: ['Anita', 'Sparkle Home Services', 'AC service'],
  },
});
export const TEMPLATE_FOOTER = 'Sent by PocketLink for the shop';
export const templateName = (event, lang) => `booking_${event}${lang === 'en' ? '' : `_${lang}`}`;

/** The message as a customer of this shop would read it. */
export function previewMessage(event, lang, { shopName, service, event: whole = false } = {}) {
  const t = BOOKING_TEMPLATES[event]; if (!t) return null;
  const vals = [...t.sample]; const shopAt = event === 'going' ? 2 : 1;
  if (shopName) vals[shopAt] = shopName;
  if (service && event !== 'going' && event !== 'extra') vals[2] = service;
  if (whole && event === 'confirmed') vals[3] = 'Sat 2 Jan';
  if (whole && event === 'bill') vals[3] = formatINR(13500);
  return { text: (t.body[lang] || t.body.en).replace(/\{\{(\d)\}\}/g, (_, n) => vals[n - 1]), button: t.button[lang] || t.button.en };
}
