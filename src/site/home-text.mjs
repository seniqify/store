// The words of the home page, in English (/) and Marathi (/mr). Both have the
// same keys (a test keeps them equal): change a line here in both languages.
// {visits}, {free}, {from} are filled in by home.mjs.
export const EN = {
  title: 'PocketLink: your own online shop on WhatsApp, 0% commission',
  description: 'Give your shop its own online store, with orders, delivery, payments and WhatsApp messages in one dashboard. 0% commission. From {from} a month.',
  h1: 'Open your shop on WhatsApp',
  lead: 'Your own online store, with orders, delivery and payments in one place. We take 0% commission.',
  start: 'Start your shop', tryIt: 'Try a sample shop',
  visits: '<b>{visits}</b> visits to PocketLink shops so far',
  ping: ['New order · ₹1,994', 'Asha, Solapur · Paid online'], example: 'Example',

  orderTitle: 'Follow one order, from tap to bank', back: 'Back', next: 'Next', orderLabel: 'One order, step by step',
  order: [
    ['10:02 am', 'A customer taps your link', 'From your WhatsApp status, Instagram, a QR code at the counter, or your own domain.'],
    ['10:04 am', 'They choose, order and pay', 'UPI, card or cash on delivery. No app to install and no login.'],
    ['10:04 am', 'WhatsApp confirms the order', 'The message goes by itself. Cash-on-delivery buyers also get a “Confirm my order” button, so you don’t ship to a mistake.'],
    ['10:05 am', 'You see it and book the courier', 'A sound and an alert on your phone. Pick a courier, print the label, done.'],
    ['Two days later', 'Delivered, and the money is yours', 'Online payments go straight to your own Razorpay. PocketLink takes 0%.'],
  ],
  packet: '1 packet', complete: 'Complete your order', delivery: 'Delivery', pay: 'Pay ₹450 securely',
  thanks: 'Thank you, Asha! We got your order.', total: 'Total ₹450, paid online', reply: 'Thank you! Please send it soon.',
  newOrder: 'New order', two: '2 items · Solapur · Paid online', own: 'Own delivery boy', inTown: 'In town', book: 'Book courier',
  delivered: 'Delivered', inAccount: 'in your own account', works: 'Works with',

  tryTitle: 'Don’t read about it. Try one.', tryText: 'Open a sample shop and place an order, just like your customer would. Nothing is charged or sent.',
  shops: [['Clothes shop', 'Open a saree, add it to the cart, check out.'], ['Restaurant', 'Pick dishes, choose takeaway or delivery, order.'], ['Salon', 'See the services and ask for a price.']],
  openShop: 'Try this shop', other: 'A hotel, or something else?', otherLink: 'See how your page would look',

  partsTitle: 'The whole shop runs from your phone', partsText: 'One dashboard, locked with your own PIN.', partsLink: 'See everything it does', partsLabel: 'What PocketLink does',
  parts: [
    ['Know your real profit, order by order', 'Product cost, packing, courier and ads come off every sale, so you see what you actually kept.'],
    ['Win back carts people left', 'A reminder goes on WhatsApp, in English or Marathi, only to customers who said yes.'],
    ['Ads made from your own products', 'Facebook and Instagram ads, measured by real orders. Nothing is spent until you approve it.'],
    ['Your name, not ours', 'Your logo, your colours, your own domain, and no PocketLink branding on the page.'],
    ['See what each courier owes you', 'Cash-on-delivery money, courier by courier, next to what is already in your account.'],
  ],
  profit: ['Customer paid', 'Product', 'Courier', 'Packing', 'You keep'],
  adTitle: 'Khada Masala, fresh this week', adSub: 'Instagram · ₹200 a day', adDo: 'Approve this ad',
  brand: 'Your Brand', verified: 'Verified shop', week: 'Payments this week', hand: 'In your hand', courier: 'With the courier',

  tableTitle: 'Guests tap the card on the table. The waiter checks, the kitchen cooks.',
  tableText: 'Every table and room has its own link, for an NFC sticker or a QR code. The waiter confirms the order on a phone, every dish shows on the kitchen screen, and each table keeps one bill.',
  tableLink: 'See it for restaurants', at: 'You’re at Table 5', menu: 'See the menu and order', waiter: 'Call a waiter', kitchen: 'Kitchen · Table 5',

  backTitle: 'Fewer parcels come back when buyers pay first', backText: 'From about 1,400 parcels sent by PocketLink shops until November 2026.',
  bars: ['Cash on delivery', 'Cash on delivery, confirmed on WhatsApp', 'Paid online'],
  backNote: 'PocketLink gives you both: online payment, and a “Confirm my order” button for cash buyers.', calc: 'What do returns cost you? Work it out',
  nums: [['{visits}', 'visits to PocketLink shops'], ['0%', 'commission on every sale'], ['{free}', 'free WhatsApp confirmations a month']],

  videoTitle: 'Watch it in Marathi', videoText: 'Two short films. The first one shows every part of PocketLink, the second is a story of two saree shops on one street.',
  videos: [['See PocketLink in 4 minutes', 'How a shop, an order and a delivery work.'], ['One lane, two shops', 'The same day in two saree shops. Only one has PocketLink.']],

  planTitle: 'One plan. Every feature. Pick how long.', planText: 'Prices include GST. Renews by auto-pay, cancel any time.', planLink: 'See full pricing',
  callTitle: 'Not sure yet? We’ll call you.', callText: 'Tell us what you sell. We’ll show you how it would look online and answer your questions, in English, मराठी or Hindi. Nothing to pay.', chat: 'Or chat on WhatsApp',
  waText: 'Hi PocketLink, I want to know more about an online shop.',
  readTitle: 'Guides for shop owners', readAll: 'All articles', faqTitle: 'Questions shop owners ask',
  faqs: [
    { q: 'Do my customers need to download an app?', a: 'No. Your shop opens in any browser. Customers order with a few taps and get updates on WhatsApp, which they already have.' },
    { q: 'Do you take a commission on my sales?', a: 'Never. Online payments go straight into your own Razorpay account, and cash on delivery is yours.' },
    { q: 'Can I use my own domain?', a: 'Yes. Connect a domain you own, like yourbrand.com, from your dashboard. Your PocketLink link keeps working too.' },
    { q: 'Which couriers can I use?', a: 'Delhivery and Shadowfax are built in, India Post works through a bulk-booking sheet, and you can send orders with your own delivery boy.' },
    { q: 'What are WhatsApp Coins?', a: 'Coins pay for WhatsApp messages PocketLink sends for you. 1 Coin = ₹0.50. Your plan includes {free} free order confirmations every month.' },
    { q: 'I am not good with computers. Can someone help me start?', a: 'Yes. Leave your number on this page and someone from PocketLink calls you, in English, Marathi or Hindi. You can run the whole shop from your phone.' },
  ],
  beginTitle: 'Take your first order today', beginAsk: 'Talk to us first',
  begin: [['Add your products', 'Photos, prices and sizes, from your phone.'], ['Share your link', 'On WhatsApp status, Instagram, or a QR at the counter.'], ['Pack and ship', 'Orders come in. Book the courier with a tap.']],
};

export const MR = {
  title: 'PocketLink: तुमचे स्वतःचे ऑनलाइन दुकान WhatsApp वर, 0% कमिशन',
  description: 'तुमच्या दुकानासाठी स्वतःचे ऑनलाइन स्टोअर. ऑर्डर, डिलिव्हरी, पेमेंट आणि WhatsApp मेसेज एकाच ठिकाणी. 0% कमिशन. महिन्याला {from} पासून.',
  h1: 'तुमचे दुकान आता WhatsApp वर',
  lead: 'स्वतःचे ऑनलाइन दुकान. ऑर्डर, डिलिव्हरी आणि पेमेंट एकाच ठिकाणी. आम्ही 0% कमिशन घेतो.',
  start: 'दुकान सुरू करा', tryIt: 'नमुना दुकान पाहा',
  visits: 'PocketLink च्या दुकानांना आतापर्यंत <b>{visits}</b> भेटी',
  ping: ['नवीन ऑर्डर · ₹1,994', 'आशा, सोलापूर · ऑनलाइन पैसे दिले'], example: 'उदाहरण',

  orderTitle: 'एक ऑर्डर, सुरुवातीपासून पैसे मिळेपर्यंत', back: 'मागे', next: 'पुढे', orderLabel: 'एक ऑर्डर, टप्प्याटप्प्याने',
  order: [
    ['सकाळी 10:02', 'ग्राहक तुमची लिंक उघडतो', 'WhatsApp स्टेटस, Instagram, काउंटरवरचा QR किंवा तुमच्या स्वतःच्या वेबसाइटवरून.'],
    ['सकाळी 10:04', 'वस्तू निवडतो, ऑर्डर करतो, पैसे देतो', 'UPI, कार्ड किंवा कॅश ऑन डिलिव्हरी. अ‍ॅप नको, लॉगिन नको.'],
    ['सकाळी 10:04', 'WhatsApp वर ऑर्डर पक्की होते', 'मेसेज आपोआप जातो. कॅश ऑन डिलिव्हरीच्या ग्राहकाला “Confirm my order” हे बटणही मिळते, म्हणून चुकीची ऑर्डर पाठवली जात नाही.'],
    ['सकाळी 10:05', 'तुम्हाला ऑर्डर दिसते, कुरियर बुक होते', 'फोनवर आवाज आणि सूचना येते. कुरियर निवडा, लेबल प्रिंट करा, झाले.'],
    ['दोन दिवसांनी', 'पार्सल पोहोचले, पैसे तुमचे', 'ऑनलाइन पैसे थेट तुमच्या Razorpay मध्ये. PocketLink चे कमिशन 0%.'],
  ],
  packet: '1 पाकीट', complete: 'ऑर्डर पूर्ण करा', delivery: 'डिलिव्हरी', pay: '₹450 सुरक्षित भरा',
  thanks: 'धन्यवाद आशा! तुमची ऑर्डर मिळाली.', total: 'एकूण ₹450, ऑनलाइन भरले', reply: 'धन्यवाद! लवकर पाठवा.',
  newOrder: 'नवीन ऑर्डर', two: '2 वस्तू · सोलापूर · पैसे भरले', own: 'स्वतःचा डिलिव्हरी बॉय', inTown: 'गावात', book: 'कुरियर बुक करा',
  delivered: 'पोहोचले', inAccount: 'तुमच्या खात्यात', works: 'यांच्यासोबत चालते',

  tryTitle: 'वाचू नका. वापरून पाहा.', tryText: 'नमुना दुकान उघडा आणि तुमच्या ग्राहकासारखी ऑर्डर करून पाहा. पैसे लागत नाहीत, मेसेज जात नाही.',
  shops: [['कपड्यांचे दुकान', 'साडी उघडा, कार्टमध्ये टाका, ऑर्डर करा.'], ['रेस्टॉरंट', 'पदार्थ निवडा, पार्सल किंवा डिलिव्हरी घ्या.'], ['सलून', 'सेवा पाहा आणि किंमत विचारा.']],
  openShop: 'हे दुकान वापरून पाहा', other: 'हॉटेल किंवा दुसरा व्यवसाय?', otherLink: 'तुमचे पेज कसे दिसेल ते पाहा',

  partsTitle: 'पूर्ण दुकान फोनवरून चालवा', partsText: 'एकच डॅशबोर्ड, तुमच्या स्वतःच्या PIN ने सुरक्षित.', partsLink: 'सगळे पाहा', partsLabel: 'PocketLink काय काय करते',
  parts: [
    ['प्रत्येक ऑर्डरचा खरा नफा', 'मालाची किंमत, पॅकिंग, कुरियर आणि जाहिरात वजा करून हातात खरे किती राहिले ते दिसते.'],
    ['अर्धवट सोडलेल्या ऑर्डर परत मिळवा', 'ज्या ग्राहकांनी परवानगी दिली आहे त्यांनाच WhatsApp वर मराठीत किंवा इंग्रजीत आठवण जाते.'],
    ['तुमच्याच वस्तूंच्या जाहिराती', 'Facebook आणि Instagram वर. खऱ्या ऑर्डर मोजल्या जातात. तुम्ही हो म्हणेपर्यंत एक रुपयाही खर्च होत नाही.'],
    ['नाव तुमचे, आमचे नाही', 'तुमचा लोगो, तुमचे रंग, तुमची स्वतःची वेबसाइट. पेजवर PocketLink चे नाव नाही.'],
    ['कोणत्या कुरियरकडे किती पैसे', 'कॅश ऑन डिलिव्हरीचे पैसे कुठे अडकले आहेत आणि खात्यात किती आले, दोन्ही एकत्र दिसते.'],
  ],
  profit: ['ग्राहकाने दिले', 'माल', 'कुरियर', 'पॅकिंग', 'तुमचा नफा'],
  adTitle: 'खडा मसाला, ताजा', adSub: 'Instagram · दिवसाला ₹200', adDo: 'जाहिरात सुरू करा',
  brand: 'तुमचे दुकान', verified: 'Verified shop', week: 'या आठवड्याचे पैसे', hand: 'हातात आले', courier: 'कुरियरकडे',

  tableTitle: 'ग्राहक टेबलवरच्या कार्डला फोन लावतो. वेटर तपासतो, किचन बनवते.',
  tableText: 'प्रत्येक टेबल आणि खोलीची स्वतःची लिंक, NFC स्टिकर किंवा QR साठी. वेटर फोनवर ऑर्डर पक्की करतो, प्रत्येक पदार्थ किचनच्या स्क्रीनवर दिसतो आणि प्रत्येक टेबलचे एकच बिल होते.',
  tableLink: 'रेस्टॉरंटसाठी पाहा', at: 'तुम्ही टेबल 5 वर आहात', menu: 'मेनू पाहा आणि ऑर्डर करा', waiter: 'वेटरला बोलवा', kitchen: 'किचन · टेबल 5',

  backTitle: 'आधी पैसे आले की पार्सल कमी परत येतात', backText: 'PocketLink वरील दुकानांनी नोव्हेंबर 2026 पर्यंत पाठवलेल्या सुमारे 1,400 पार्सलवरून.',
  bars: ['कॅश ऑन डिलिव्हरी', 'कॅश ऑन डिलिव्हरी, WhatsApp वर कन्फर्म', 'ऑनलाइन पैसे'],
  backNote: 'PocketLink मध्ये दोन्ही मिळते: ऑनलाइन पेमेंट आणि कॅशच्या ग्राहकांसाठी “Confirm my order” बटण.', calc: 'परत आलेली पार्सल तुम्हाला किती महाग पडतात? हिशोब करा',
  nums: [['{visits}', 'PocketLink च्या दुकानांना भेटी'], ['0%', 'प्रत्येक विक्रीवर कमिशन'], ['{free}', 'WhatsApp कन्फर्मेशन दर महिन्याला मोफत']],

  videoTitle: 'मराठीत पाहा', videoText: 'दोन छोटे व्हिडिओ. पहिल्यात PocketLink चा प्रत्येक भाग, दुसऱ्यात एकाच गल्लीतल्या दोन साडी दुकानांची गोष्ट.',
  videos: [['4 मिनिटांत PocketLink', 'दुकान, ऑर्डर आणि डिलिव्हरी कशी चालते.'], ['एक गल्ली, दोन दुकाने', 'दोन साडी दुकानांचा एकच दिवस. PocketLink फक्त एकाकडे.']],

  planTitle: 'एकच प्लॅन. सगळ्या सुविधा. फक्त कालावधी निवडा.', planText: 'किंमतीत GST आहे. ऑटो-पेने आपोआप रिन्यू होते, कधीही बंद करता येते.', planLink: 'पूर्ण माहिती (इंग्रजीत)',
  callTitle: 'अजून ठरत नाही? आम्ही फोन करतो.', callText: 'तुम्ही काय विकता ते सांगा. ऑनलाइन कसे दिसेल ते दाखवू आणि तुमच्या प्रश्नांची उत्तरे मराठीत देऊ. याचे पैसे लागत नाहीत.', chat: 'किंवा WhatsApp वर बोला',
  waText: 'नमस्कार PocketLink, मला ऑनलाइन दुकानाबद्दल माहिती हवी आहे.',
  readTitle: 'दुकानदारांसाठी माहिती', readAll: 'सगळे लेख', faqTitle: 'दुकानदार नेहमी विचारतात',
  faqs: [
    { q: 'ग्राहकाला अ‍ॅप डाउनलोड करावे लागते का?', a: 'नाही. तुमचे दुकान कोणत्याही फोनवर लिंकने उघडते. ग्राहक थोड्या टॅपमध्ये ऑर्डर करतो आणि त्याला WhatsApp वर माहिती मिळते.' },
    { q: 'विक्रीवर कमिशन घेता का?', a: 'नाही, कधीच नाही. ऑनलाइन पैसे थेट तुमच्या Razorpay खात्यात येतात आणि कॅश ऑन डिलिव्हरीचे पैसेही तुमचेच.' },
    { q: 'माझी स्वतःची वेबसाइट (डोमेन) वापरता येते का?', a: 'हो. तुमच्याकडे yourbrand.com सारखे डोमेन असेल तर ते डॅशबोर्डवरून जोडा. PocketLink ची लिंकही चालू राहते.' },
    { q: 'कोणते कुरियर वापरता येतात?', a: 'Delhivery आणि Shadowfax आत जोडलेले आहेत. India Post साठी बुकिंगची तयार फाइल मिळते. गावात स्वतःचा डिलिव्हरी बॉयही पाठवता येतो.' },
    { q: 'WhatsApp Coins म्हणजे काय?', a: 'PocketLink तुमच्या वतीने जे WhatsApp मेसेज पाठवते त्यासाठी Coins लागतात. 1 Coin = ₹0.50. प्लॅनमध्ये दर महिन्याला {free} ऑर्डर कन्फर्मेशन मोफत आहेत.' },
    { q: 'मला कॉम्प्युटर येत नाही. सुरुवात करायला कोणी मदत करेल का?', a: 'हो. या पेजवर तुमचा नंबर द्या. PocketLink मधून तुम्हाला मराठीत फोन येईल. पूर्ण दुकान फोनवरूनच चालवता येते.' },
  ],
  beginTitle: 'पहिली ऑर्डर आजच घ्या', beginAsk: 'आधी बोलूया',
  begin: [['वस्तू टाका', 'फोटो, किंमत आणि साइज, फोनवरून.'], ['लिंक पाठवा', 'WhatsApp स्टेटस, Instagram किंवा काउंटरवर QR.'], ['पॅक करा आणि पाठवा', 'ऑर्डर आली की एका टॅपमध्ये कुरियर बुक करा.']],
};
// Plan names in Marathi, by package key (planLimits.js).
export const PLAN_MR = {
  quarterly: ['3 महिने', 'एका सीझनसाठी वापरून पाहा'], halfyearly: ['6 महिने', 'दोन सीझन, एकदाच पैसे'], yearly: ['12 महिने', 'वर्षातून एकदाच पैसे'],
  tags: { 'Most popular': 'सर्वाधिक पसंती', 'Best value': 'सर्वात फायदेशीर' }, month: 'महिन्याला', choose: 'निवडा',
};
