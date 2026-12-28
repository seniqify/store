// The words of the four business pages, in English (/shops, /restaurants,
// /hotels, /services) and Marathi (/mr/shops and so on). Both have the same keys
// and the same number of lines (a test keeps them equal): change a line here in
// both languages. business.mjs is the shape; the parts to try have their words
// in play-text.mjs. {from}, {n}, {label} are filled in from planLimits.js.
//
// Only what is live today may be promised. What a customer and an owner see on
// the real screens is English today (the table menu has six languages): the
// Marathi pages say so next to the parts to try. Take that line out of a page
// only when its screens speak Marathi.
export const EN = {
  common: {
    back: 'Back', next: 'Next', tryIt: 'Try it here', from: '<b>From {n}</b> a month, 0% commission', all: 'And all of this is in it',
    month: '{n} a month', choose: 'Choose {label}', renew: 'Renews by auto-pay, so your page never stops. Cancel any time. UPI, card or net banking.',
    plans: { quarterly: '3 months', halfyearly: '6 months', yearly: '12 months' }, tags: { halfyearly: 'Most popular', yearly: 'Best value' },
    chat: 'Or chat on WhatsApp', ask: 'Talk to us first', form: { title: 'Want us to call you?', text: 'Leave your number. Someone from PocketLink calls you, in English, Marathi or Hindi.' },
  },

  shop: {
    title: 'Online shop on WhatsApp for small businesses, 0% commission | PocketLink',
    description: 'Give your shop its own online store, with orders, courier booking, payments and WhatsApp messages in one place. 0% commission. From {from} a month.',
    app: 'PocketLink for shops', h1: 'Open your shop on WhatsApp', lead: 'Your own online store, with orders, delivery and payments in one place. We take 0% commission.', start: 'Start your shop',
    ping: ['New order, ₹1,994', 'Asha, Solapur. Paid online'],
    tryTitle: 'Buy something. Watch the phone.', trade: 'What do you sell?', you: 'You, the owner', note: 'Want to walk through a full one? <a href="/demo/aanyaboutique">Open a sample clothes shop</a>. Nothing is charged or sent.',
    orderTitle: 'Follow one order, from tap to bank', orderLabel: 'One order, step by step',
    order: [
      ['10:02 am', 'A customer taps your link', 'From your WhatsApp status, Instagram, a QR code at the counter, or your own domain.'],
      ['10:04 am', 'They choose, order and pay', 'UPI, card or cash on delivery. No app to install and no login.'],
      ['10:04 am', 'WhatsApp confirms the order', 'The message goes by itself. Cash-on-delivery buyers also get a “Confirm my order” button, so you don’t ship to a mistake.'],
      ['10:05 am', 'You see it and book the courier', 'A sound and an alert on your phone. Pick a courier, print the label, done.'],
      ['Two days later', 'Delivered, and the money is yours', 'Online payments go straight to your own Razorpay. PocketLink takes 0%.'],
    ],
    // What is written in the drawings.
    draw: {
      shop: 'Sai Masala House', complete: 'Complete your order', packets: ['Garam Masala', 'Lal Mirchi'], packet: '1 packet', delivery: 'Delivery', pay: 'Pay ₹450 securely',
      thanks: 'Thank you, Asha! We got your order.', total: 'Total ₹450, paid online', reply: 'Thank you! Please send it soon.',
      fresh: 'New order', who: 'Asha Rao, ₹450', what: '2 items, Solapur, paid online', own: 'Own delivery boy', town: 'In town', book: 'Book courier', got: ['Delivered', 'in your own account'],
      profit: ['Customer paid', 'Product', 'Courier', 'Packing', 'You keep'], brand: ['Your Brand', 'Verified shop'],
    },
    works: 'Works with',
    partsTitle: 'The whole shop runs from your phone', partsText: 'One dashboard, locked with your own PIN. <a href="/product">See everything it does</a>', partsLabel: 'What PocketLink does',
    parts: [
      ['Know your real profit, order by order', 'Product cost, packing, courier and ads come off every sale, so you see what you actually kept.'],
      ['Win back carts people left', 'A reminder goes on WhatsApp, in English or Marathi, only to customers who said yes.'],
      ['Your name, not ours', 'Your logo, your colours, your own domain, and no PocketLink branding on the page.'],
    ],
    backTitle: 'Fewer parcels come back when buyers pay first', backText: 'From about 1,400 parcels sent by PocketLink shops until November 2026.',
    bars: ['Cash on delivery', 'Cash on delivery, confirmed on WhatsApp', 'Paid online'],
    backNote: 'PocketLink gives you both: online payment, and a “Confirm my order” button for cash buyers.', backLink: 'What do returns cost you? Work it out',
    inside: ['Coupons and sales', 'Buy 1 Get 1', 'Stock for every size', 'Reviews from real buyers', 'Part now, rest on delivery', 'Cash on delivery on or off', 'Facebook and Instagram ads', 'QR poster for the counter', 'Your own domain', 'Sales statement in PDF and Excel', 'Alerts even when the app is closed', 'Locked with your PIN'],
    planTitle: 'What a shop pays', planText: 'Prices include GST. Everything on this page is in every package.',
    callTitle: 'Not sure yet? We’ll call you.', callText: 'Tell us what you sell. We’ll show you how it would look online and answer your questions, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I want to know more about an online shop.',
    faqTitle: 'Questions shop owners ask',
    faqs: [
      { q: 'Do my customers need to download an app?', a: 'No. Your shop opens in any browser. If they like, they can put it on their home screen.' },
      { q: 'Do you take a commission on my sales?', a: 'Never. Online payments go straight into your own Razorpay account, and cash on delivery is yours.' },
      { q: 'I have only a few products. Is it worth it?', a: 'Yes. You can start with one product and add more on any day. The price stays the same.' },
      { q: 'Which couriers can I use?', a: 'Delhivery and Shadowfax are built in, India Post works through a bulk-booking sheet, and you can send orders with your own delivery boy.' },
    ],
    beginTitle: 'Take your first order today', begin: [['Add your products', 'Photos, prices and sizes, from your phone.'], ['Share your link', 'On WhatsApp status, Instagram, or a QR at the counter.'], ['Pack and ship', 'Orders come in. Book the courier with a tap.']],
  },

  restaurant: {
    title: 'QR and NFC table ordering for restaurants and cafés | PocketLink',
    description: 'Guests scan the card on the table and order from their own phone. The waiter checks, the kitchen gets one slip per dish, and every table keeps one bill.',
    app: 'PocketLink for restaurants', h1: 'Orders go straight to the kitchen', lead: 'Guests scan the card on the table and order from their own phone. No waiting, and nothing gets lost on the way.', start: 'Start your restaurant',
    ping: ['Table 4 ordered', '2 × Masala dosa'], card: ['Swad Family Restaurant', 'Table 4', 'Scan to order'],
    tryTitle: 'Order as a guest. Watch the kitchen.', going: 'Where is the food going?', langs: 'Menu language', menu: 'Menu', note: 'Want to walk through a full one? <a href="/demo/swad">Open a sample restaurant</a>. Nothing is charged or sent.',
    tablesTitle: 'Every table, every bill', tablesText: 'Tap a table. Green is eating, yellow wants the bill.',
    parts: [
      ['The waiter checks first', 'A new order rings on the waiter’s phone. They fix a wrong tap or add a dish, then send it to the kitchen.'],
      ['Any old phone is a kitchen screen', 'Every dish is its own card, or its own paper slip, and goes away when it is done.'],
      ['More than a menu', 'The table page also has Call a waiter, your Google review link, Instagram and the Wi-Fi password.'],
    ],
    inside: ['Sold out for today, one tap', 'Menu in six languages', 'Home delivery and takeaway', 'Offers and coupons', 'Half and full portions', 'Kitchen slips on paper', 'Reviews from real guests', 'Sales statement in PDF and Excel'],
    planTitle: 'What a restaurant pays', planText: 'Prices include GST. As many tables, dishes and orders as you like.',
    callTitle: 'See it on your own tables', callText: 'Leave your number. We’ll call and show you how it works with your menu, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a restaurant. I want to know more.',
    faqTitle: 'Questions restaurant owners ask',
    faqs: [
      { q: 'Do guests have to download something?', a: 'No. They point the camera at the QR on the table and the menu opens.' },
      { q: 'What if a guest taps the wrong dish?', a: 'You can switch on the waiter check. Then a waiter sees the order first, can change it, and sends it to the kitchen.' },
      { q: 'What do I need in the kitchen?', a: 'Any phone, tablet or computer with internet. A printer is only needed if you want paper slips.' },
      { q: 'Can people order from home too?', a: 'Yes. The same menu takes takeaway and home-delivery orders from your own link, with no commission on them.' },
    ],
    beginTitle: 'Put a card on every table', begin: [['Add your dishes', 'Photos, prices, veg and non-veg marks.'], ['Print the table cards', 'Every table gets its own QR.'], ['Cook', 'Orders show up in the kitchen by themselves.']],
  },

  hotel: {
    title: 'Hotel and lodge room booking on your own page, 0% commission | PocketLink',
    description: 'Guests see the free rooms, book and pay on your own page. Front desk, room calendar, room service by QR and one bill for room and food. 0% commission.',
    app: 'PocketLink for hotels', h1: 'Fill your rooms from your own page', lead: 'Guests see the free rooms, book and pay. Your front desk knows at once.', start: 'Start your hotel',
    bar: 'Try a booking', coming: ['Coming', 'Saturday'], staying: 'Staying', who: 'Who', night: ['One night less', 'One night more'], guest: ['One guest less', 'One guest more'], see: 'See free rooms',
    tryTitle: 'Book a room. Watch the keys.', desk: 'Your front desk', note: '',
    screenTitle: 'The whole hotel on one screen', screenText: 'Who comes, who leaves, which room needs cleaning, and today’s money.', screenLabel: 'The front desk', screenAlt: 'The PocketLink front desk of a sample hotel: guests coming and leaving today, free rooms and rooms to clean',
    teaTitle: 'Tea to room 203, without a call', teaText: 'Every room has a card with a QR. Tap one, as the guest.', roomAlt: 'A hotel room', card: ['Hotel Savli', 'Room 203', 'Tea, food or help? Scan'],
    inside: ['Table ordering and kitchen screen', 'Fixed or 24-hour check-out', 'Weekend and season prices', 'Close a room for repair', 'Guest at the desk without a booking', 'Advance on booking', 'Guest register in Excel', 'Ready WhatsApp messages, one tap', 'One bill for room and food', 'Your own domain'],
    planTitle: 'What a hotel pays', planText: 'Prices include GST. As many rooms as you have, and your restaurant is already in it.',
    callTitle: 'See it with your own rooms', callText: 'Leave your number. We’ll call and set up a page with your rooms and prices to look at, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a hotel. I want to know more.',
    faqTitle: 'Questions hotel owners ask',
    faqs: [
      { q: 'Is it like the big booking sites?', a: 'Guests book on your own page, so there is no commission on the room. You can keep using the big sites next to it, and type those bookings in at the front desk.' },
      { q: 'I have a restaurant too. Do I pay twice?', a: 'No. One price covers both: rooms and front desk, and the full restaurant part with table ordering and the kitchen screen.' },
      { q: 'Can two people book the same room?', a: 'No. The moment one guest books it, that room is gone from your page for those nights.' },
      { q: 'My guests stay 24 hours from when they come. Does it fit?', a: 'Yes. You choose a fixed check-out time, or 24 hours from the time the guest arrives.' },
    ],
    beginTitle: 'Give your hotel its own page', begin: [['Add your rooms', 'Photos, prices and how many of each.'], ['Share your link', 'On Google, WhatsApp and Instagram.'], ['Give the key', 'Bookings come in. The front desk is ready.']],
  },

  service: {
    title: 'Online booking for salons, repairs, cleaning and events | PocketLink',
    description: 'Customers pick the work and a free time on your own page. Calendar for your team, prices on request, advance payment and one-tap WhatsApp messages. 0% commission.',
    app: 'PocketLink for services', h1: 'Get booked while you work', lead: 'Customers pick the work and the time by themselves. You open your phone and see your day.', start: 'Start your page',
    ping: ['New booking', 'Bridal makeup, 5:00 pm'],
    tryTitle: 'Pick a time. It lands in your day.', tryText: 'Six kinds of work to try. Yours fits too.', jobs: 'What do you do?', customer: 'Your customer', need: 'What do you need?', when: 'When?', you: 'You', day: 'Saturday', note: 'Want to walk through a full page? <a href="/demo/glowup">Open a sample salon</a>. Nothing is charged or sent.',
    quoteTitle: 'Big work? Send a price first', quoteText: 'Tick what they want and the total is ready. The advance fixes the date.',
    inside: ['At your place or at their home', 'A calendar for each person in your team', 'Customers can move their own time', 'Advance before the day', 'Photos before and after', 'Ready WhatsApp messages, one tap', 'Extra work added to the bill', 'Reviews from real customers', 'Your own domain', 'Alerts even when the app is closed'],
    planTitle: 'What a service business pays', planText: 'Prices include GST. As many bookings as you can take.',
    callTitle: 'Not sure yet? We’ll call you.', callText: 'Tell us what you do. We’ll show you how your page would look and answer your questions, in English, मराठी or Hindi. Nothing to pay.', wa: 'Hi PocketLink, I have a service business. I want to know more.',
    faqTitle: 'Questions service owners ask',
    faqs: [
      { q: 'I go to people’s homes. Does it fit?', a: 'Yes. The customer gives the address while booking, and you see it with the time.' },
      { q: 'Can two people get the same time?', a: 'No. Once a time is taken, nobody else can book it. If you have a team, each person has their own times.' },
      { q: 'My price is different for every job.', a: 'Then leave the price open. The customer asks, you send a price, and they book when they agree.' },
      { q: 'Do I have to say yes to every booking?', a: 'You choose. Confirm each booking yourself, or let free times confirm by themselves.' },
    ],
    beginTitle: 'Let customers book you', begin: [['Add your work', 'Each job with a price and how long it takes.'], ['Set your hours', 'The free times show by themselves.'], ['Say yes', 'One tap sends the confirmation on WhatsApp.']],
  },
};

export const MR = {
  common: {
    back: 'मागे', next: 'पुढे', tryIt: 'इथेच वापरून पाहा', from: 'महिन्याला <b>{n} पासून</b>, 0% कमिशन', all: 'आणि हे सगळे त्यातच आहे',
    month: 'महिन्याला {n}', choose: '{label} निवडा', renew: 'ऑटो-पेने आपोआप रिन्यू होते, त्यामुळे तुमचे पेज बंद पडत नाही. कधीही बंद करता येते. UPI, कार्ड किंवा नेट बँकिंग.',
    plans: { quarterly: '3 महिने', halfyearly: '6 महिने', yearly: '12 महिने' }, tags: { halfyearly: 'सर्वाधिक पसंती', yearly: 'सर्वात फायदेशीर' },
    chat: 'किंवा WhatsApp वर बोला', ask: 'आधी बोलूया', form: { title: 'आम्ही तुम्हाला फोन करू?', text: 'तुमचा नंबर द्या. PocketLink मधून मराठीत फोन येईल.' },
  },

  shop: {
    title: 'WhatsApp वर तुमचे ऑनलाइन दुकान, 0% कमिशन | PocketLink',
    description: 'तुमच्या दुकानाचे स्वतःचे ऑनलाइन स्टोअर. ऑर्डर, कुरियर बुकिंग, पेमेंट आणि WhatsApp मेसेज एकाच ठिकाणी. 0% कमिशन. महिन्याला {from} पासून.',
    app: 'दुकानांसाठी PocketLink', h1: 'तुमचे दुकान आता WhatsApp वर', lead: 'स्वतःचे ऑनलाइन दुकान. ऑर्डर, डिलिव्हरी आणि पेमेंट एकाच ठिकाणी. आम्ही 0% कमिशन घेतो.', start: 'दुकान सुरू करा',
    ping: ['नवीन ऑर्डर, ₹1,994', 'आशा, सोलापूर. ऑनलाइन पैसे दिले'],
    tryTitle: 'एखादी वस्तू घ्या. मग फोन पाहा.', trade: 'तुम्ही काय विकता?', you: 'तुम्ही, दुकानदार', note: 'पूर्ण दुकान पाहायचे आहे? <a href="/demo/aanyaboutique">कपड्यांचे नमुना दुकान उघडा</a>. पैसे लागत नाहीत, मेसेज जात नाही. समजायला सोपे जावे म्हणून वरचा नमुना मराठीत आहे. दुकानाचे पेज, डॅशबोर्ड आणि ऑर्डरचे मेसेज सध्या इंग्रजीत आहेत.',
    orderTitle: 'एक ऑर्डर, सुरुवातीपासून पैसे मिळेपर्यंत', orderLabel: 'एक ऑर्डर, टप्प्याटप्प्याने',
    order: [
      ['सकाळी 10:02', 'ग्राहक तुमची लिंक उघडतो', 'WhatsApp स्टेटस, Instagram, काउंटरवरचा QR किंवा तुमच्या स्वतःच्या डोमेनवरून.'],
      ['सकाळी 10:04', 'वस्तू निवडतो, ऑर्डर करतो, पैसे देतो', 'UPI, कार्ड किंवा कॅश ऑन डिलिव्हरी. अ‍ॅप नको, लॉगिन नको.'],
      ['सकाळी 10:04', 'WhatsApp वर ऑर्डर पक्की होते', 'मेसेज आपोआप जातो. कॅश ऑन डिलिव्हरीच्या ग्राहकाला “Confirm my order” हे बटणही मिळते, म्हणून चुकीची ऑर्डर पाठवली जात नाही.'],
      ['सकाळी 10:05', 'तुम्हाला ऑर्डर दिसते, कुरियर बुक होते', 'फोनवर आवाज आणि सूचना येते. कुरियर निवडा, लेबल प्रिंट करा, झाले.'],
      ['दोन दिवसांनी', 'पार्सल पोहोचले, पैसे तुमचे', 'ऑनलाइन पैसे थेट तुमच्या Razorpay मध्ये. PocketLink चे कमिशन 0%.'],
    ],
    draw: {
      shop: 'साई मसाला हाऊस', complete: 'ऑर्डर पूर्ण करा', packets: ['गरम मसाला', 'लाल मिरची'], packet: '1 पाकीट', delivery: 'डिलिव्हरी', pay: '₹450 सुरक्षित भरा',
      thanks: 'धन्यवाद आशा! तुमची ऑर्डर मिळाली.', total: 'एकूण ₹450, ऑनलाइन भरले', reply: 'धन्यवाद! लवकर पाठवा.',
      fresh: 'नवीन ऑर्डर', who: 'आशा राव, ₹450', what: '2 वस्तू, सोलापूर, पैसे भरले', own: 'स्वतःचा डिलिव्हरी बॉय', town: 'गावात', book: 'कुरियर बुक करा', got: ['पोहोचले', 'तुमच्या खात्यात'],
      profit: ['ग्राहकाने दिले', 'माल', 'कुरियर', 'पॅकिंग', 'तुमचा नफा'], brand: ['तुमचा ब्रँड', 'व्हेरिफाइड दुकान'],
    },
    works: 'यांच्यासोबत चालते',
    partsTitle: 'पूर्ण दुकान फोनवरून चालवा', partsText: 'एकच डॅशबोर्ड, तुमच्या स्वतःच्या PIN ने सुरक्षित. <a href="/product">सगळे पाहा (इंग्रजीत)</a>', partsLabel: 'PocketLink काय काय करते',
    parts: [
      ['प्रत्येक ऑर्डरचा खरा नफा', 'मालाची किंमत, पॅकिंग, कुरियर आणि जाहिरात वजा करून हातात खरे किती राहिले ते दिसते.'],
      ['अर्धवट सोडलेल्या ऑर्डर परत मिळवा', 'ज्या ग्राहकांनी परवानगी दिली आहे त्यांनाच WhatsApp वर मराठीत किंवा इंग्रजीत आठवण जाते.'],
      ['नाव तुमचे, आमचे नाही', 'तुमचा लोगो, तुमचे रंग, तुमचे स्वतःचे डोमेन. पेजवर PocketLink चे नाव नाही.'],
    ],
    backTitle: 'आधी पैसे आले की पार्सल कमी परत येतात', backText: 'PocketLink वरील दुकानांनी नोव्हेंबर 2026 पर्यंत पाठवलेल्या सुमारे 1,400 पार्सलवरून.',
    bars: ['कॅश ऑन डिलिव्हरी', 'कॅश ऑन डिलिव्हरी, WhatsApp वर कन्फर्म', 'ऑनलाइन पैसे'],
    backNote: 'PocketLink मध्ये दोन्ही मिळते: ऑनलाइन पेमेंट आणि कॅशच्या ग्राहकांसाठी “Confirm my order” बटण.', backLink: 'परत आलेली पार्सल किती महाग पडतात? हिशोब करा (इंग्रजीत)',
    inside: ['कूपन आणि सेल', 'एकावर एक मोफत', 'प्रत्येक साइजचा वेगळा स्टॉक', 'खऱ्या ग्राहकांचे रिव्ह्यू', 'थोडे पैसे आता, बाकी डिलिव्हरीला', 'कॅश ऑन डिलिव्हरी चालू किंवा बंद', 'Facebook आणि Instagram जाहिराती', 'काउंटरसाठी QR पोस्टर', 'तुमचे स्वतःचे डोमेन', 'विक्रीचा हिशोब PDF आणि Excel मध्ये', 'अ‍ॅप बंद असले तरी सूचना येते', 'तुमच्या PIN ने सुरक्षित'],
    planTitle: 'दुकानासाठी किंमत', planText: 'किंमतीत GST आहे. या पेजवरचे सगळे प्रत्येक पॅकेजमध्ये आहे.',
    callTitle: 'अजून ठरत नाही? आम्ही फोन करतो.', callText: 'तुम्ही काय विकता ते सांगा. ऑनलाइन कसे दिसेल ते दाखवू आणि तुमच्या प्रश्नांची उत्तरे मराठीत देऊ. याचे पैसे लागत नाहीत.', wa: 'नमस्कार PocketLink, मला ऑनलाइन दुकानाबद्दल माहिती हवी आहे.',
    faqTitle: 'दुकानदार नेहमी विचारतात',
    faqs: [
      { q: 'ग्राहकाला अ‍ॅप डाउनलोड करावे लागते का?', a: 'नाही. तुमचे दुकान कोणत्याही फोनवर लिंकने उघडते. हवे असेल तर ग्राहक ते फोनच्या होम स्क्रीनवर ठेवू शकतो.' },
      { q: 'विक्रीवर कमिशन घेता का?', a: 'नाही, कधीच नाही. ऑनलाइन पैसे थेट तुमच्या Razorpay खात्यात येतात आणि कॅश ऑन डिलिव्हरीचे पैसेही तुमचेच.' },
      { q: 'माझ्याकडे थोड्याच वस्तू आहेत. तरी उपयोग आहे का?', a: 'हो. एका वस्तूपासून सुरुवात करा आणि नंतर कधीही वाढवा. किंमत तीच राहते.' },
      { q: 'कोणते कुरियर वापरता येतात?', a: 'Delhivery आणि Shadowfax आत जोडलेले आहेत. India Post साठी बुकिंगची तयार फाइल मिळते. स्वतःचा डिलिव्हरी बॉयही पाठवता येतो.' },
    ],
    beginTitle: 'पहिली ऑर्डर आजच घ्या', begin: [['वस्तू टाका', 'फोटो, किंमत आणि साइज, फोनवरून.'], ['लिंक पाठवा', 'WhatsApp स्टेटस, Instagram किंवा काउंटरवर QR.'], ['पॅक करा आणि पाठवा', 'ऑर्डर आली की एका टॅपमध्ये कुरियर बुक करा.']],
  },

  restaurant: {
    title: 'रेस्टॉरंट आणि कॅफेसाठी QR आणि NFC टेबल ऑर्डर | PocketLink',
    description: 'ग्राहक टेबलवरचे कार्ड स्कॅन करून स्वतःच्या फोनवरून ऑर्डर देतो. वेटर तपासतो, किचनला प्रत्येक पदार्थाची वेगळी स्लिप मिळते आणि प्रत्येक टेबलचे एकच बिल होते.',
    app: 'रेस्टॉरंटसाठी PocketLink', h1: 'ऑर्डर थेट किचनमध्ये', lead: 'ग्राहक टेबलवरचे कार्ड स्कॅन करतो आणि स्वतःच्या फोनवरून ऑर्डर देतो. वाट पाहणे नाही, ऑर्डर विसरणे नाही.', start: 'रेस्टॉरंट सुरू करा',
    ping: ['टेबल 4 ची ऑर्डर', '2 × मसाला डोसा'], card: ['स्वाद फॅमिली रेस्टॉरंट', 'टेबल 4', 'ऑर्डरसाठी स्कॅन करा'],
    tryTitle: 'ग्राहक बनून ऑर्डर द्या. किचन पाहा.', going: 'जेवण कुठे द्यायचे?', langs: 'मेनूची भाषा', menu: 'मेनू', note: 'पूर्ण पेज पाहायचे आहे? <a href="/demo/swad">नमुना रेस्टॉरंट उघडा</a>. पैसे लागत नाहीत, मेसेज जात नाही. टेबलवरचा मेनू खरोखर सहा भाषांत उघडतो. किचनची स्क्रीन आणि डॅशबोर्ड सध्या इंग्रजीत आहेत.',
    tablesTitle: 'प्रत्येक टेबल, प्रत्येक बिल', tablesText: 'एखादे टेबल दाबा. हिरवे म्हणजे जेवण चालू, पिवळे म्हणजे बिल हवे आहे.',
    parts: [
      ['वेटर आधी तपासतो', 'नवीन ऑर्डर आली की वेटरचा फोन वाजतो. तो चुकीचा पदार्थ बदलतो किंवा अजून एक टाकतो आणि मग किचनला पाठवतो.'],
      ['कोणताही जुना फोन किचनची स्क्रीन होतो', 'प्रत्येक पदार्थाचे वेगळे कार्ड किंवा कागदाची वेगळी स्लिप. पदार्थ झाला की ती निघून जाते.'],
      ['फक्त मेनू नाही', 'टेबलच्या पेजवरून वेटरला बोलवता येते. तुमची Google रिव्ह्यू लिंक, Instagram आणि Wi-Fi चा पासवर्डही तिथेच.'],
    ],
    inside: ['आज संपले, एका टॅपमध्ये', 'सहा भाषांत मेनू', 'होम डिलिव्हरी आणि पार्सल', 'ऑफर आणि कूपन', 'हाफ आणि फुल प्लेट', 'किचनची स्लिप कागदावर', 'खऱ्या ग्राहकांचे रिव्ह्यू', 'विक्रीचा हिशोब PDF आणि Excel मध्ये'],
    planTitle: 'रेस्टॉरंटसाठी किंमत', planText: 'किंमतीत GST आहे. टेबल, पदार्थ आणि ऑर्डर हव्या तितक्या.',
    callTitle: 'तुमच्याच टेबलांवर पाहा', callText: 'तुमचा नंबर द्या. आम्ही फोन करू आणि तुमच्या मेनूसह हे कसे चालते ते मराठीत दाखवू. याचे पैसे लागत नाहीत.', wa: 'नमस्कार PocketLink, माझे रेस्टॉरंट आहे. मला माहिती हवी आहे.',
    faqTitle: 'रेस्टॉरंटचे मालक नेहमी विचारतात',
    faqs: [
      { q: 'ग्राहकाला काही डाउनलोड करावे लागते का?', a: 'नाही. टेबलवरच्या QR कडे कॅमेरा धरला की मेनू उघडतो.' },
      { q: 'ग्राहकाने चुकून दुसराच पदार्थ दाबला तर?', a: 'वेटरची तपासणी चालू करता येते. मग ऑर्डर आधी वेटरला दिसते. तो ती बदलू शकतो आणि मग किचनला पाठवतो.' },
      { q: 'किचनमध्ये काय लागते?', a: 'इंटरनेट असलेला कोणताही फोन, टॅबलेट किंवा कॉम्प्युटर. कागदाची स्लिप हवी असेल तरच प्रिंटर लागतो.' },
      { q: 'लोक घरूनही ऑर्डर देऊ शकतात का?', a: 'हो. त्याच मेनूवर तुमच्या लिंकवरून पार्सल आणि होम डिलिव्हरीच्या ऑर्डर येतात. त्यावर कमिशन नाही.' },
    ],
    beginTitle: 'प्रत्येक टेबलवर कार्ड ठेवा', begin: [['पदार्थ टाका', 'फोटो, किंमत, व्हेज आणि नॉन-व्हेजची खूण.'], ['टेबलची कार्डे प्रिंट करा', 'प्रत्येक टेबलचा स्वतःचा QR.'], ['बनवायला घ्या', 'ऑर्डर आपोआप किचनमध्ये दिसतात.']],
  },

  hotel: {
    title: 'हॉटेल आणि लॉजची रूम बुकिंग स्वतःच्या पेजवर, 0% कमिशन | PocketLink',
    description: 'पाहुणे रिकाम्या खोल्या पाहतात, बुक करतात आणि तुमच्याच पेजवर पैसे देतात. फ्रंट डेस्क, खोल्यांचे कॅलेंडर, QR ने रूम सर्व्हिस, खोली आणि जेवणाचे एकच बिल. 0% कमिशन.',
    app: 'हॉटेलसाठी PocketLink', h1: 'तुमच्याच पेजवरून खोल्या भरा', lead: 'पाहुणे रिकाम्या खोल्या पाहतात, बुक करतात आणि पैसे देतात. तुमच्या फ्रंट डेस्कला लगेच कळते.', start: 'हॉटेल सुरू करा',
    bar: 'बुकिंग करून पाहा', coming: ['येणार', 'शनिवार'], staying: 'मुक्काम', who: 'किती जण', night: ['एक रात्र कमी', 'एक रात्र जास्त'], guest: ['एक पाहुणा कमी', 'एक पाहुणा जास्त'], see: 'रिकाम्या खोल्या पाहा',
    tryTitle: 'खोली बुक करा. चाव्या पाहा.', desk: 'तुमचा फ्रंट डेस्क', note: 'समजायला सोपे जावे म्हणून हा नमुना मराठीत आहे. हॉटेलचे बुकिंग पेज आणि फ्रंट डेस्क सध्या इंग्रजीत आहेत.',
    screenTitle: 'पूर्ण हॉटेल एकाच स्क्रीनवर', screenText: 'कोण येणार, कोण जाणार, कोणती खोली साफ करायची आणि आजचे पैसे.', screenLabel: 'फ्रंट डेस्क', screenAlt: 'नमुना हॉटेलचा PocketLink फ्रंट डेस्क: आज येणारे आणि जाणारे पाहुणे, रिकाम्या खोल्या आणि साफ करायच्या खोल्या',
    teaTitle: 'खोली 203 ला चहा, फोन न करता', teaText: 'प्रत्येक खोलीत QR चे कार्ड असते. पाहुणा बनून एक बटण दाबा.', roomAlt: 'हॉटेलची खोली', card: ['हॉटेल सावली', 'खोली 203', 'काही हवे? स्कॅन करा'],
    inside: ['टेबल ऑर्डर आणि किचन स्क्रीन', 'चेक-आउट ठरलेल्या वेळी किंवा 24 तासांनी', 'वीकेंड आणि सीझनचे दर', 'दुरुस्तीसाठी खोली बंद ठेवा', 'बुकिंगशिवाय आलेला पाहुणा', 'बुकिंगला अ‍ॅडव्हान्स', 'पाहुण्यांची नोंद Excel मध्ये', 'तयार WhatsApp मेसेज, एका टॅपमध्ये', 'खोली आणि जेवणाचे एकच बिल', 'तुमचे स्वतःचे डोमेन'],
    planTitle: 'हॉटेलसाठी किंमत', planText: 'किंमतीत GST आहे. खोल्या कितीही असोत, आणि तुमचे रेस्टॉरंटही त्यातच आहे.',
    callTitle: 'तुमच्याच खोल्यांसह पाहा', callText: 'तुमचा नंबर द्या. आम्ही फोन करू आणि तुमच्या खोल्या आणि दर टाकलेले पेज तयार करून मराठीत दाखवू. याचे पैसे लागत नाहीत.', wa: 'नमस्कार PocketLink, माझे हॉटेल आहे. मला माहिती हवी आहे.',
    faqTitle: 'हॉटेलचे मालक नेहमी विचारतात',
    faqs: [
      { q: 'हे मोठ्या बुकिंग वेबसाइटसारखे आहे का?', a: 'इथे पाहुणे तुमच्या स्वतःच्या पेजवर बुक करतात, म्हणून खोलीवर कमिशन नाही. मोठ्या वेबसाइटही चालू ठेवा आणि त्यांची बुकिंग फ्रंट डेस्कवर लिहून ठेवा.' },
      { q: 'माझे रेस्टॉरंटही आहे. दोनदा पैसे भरायचे का?', a: 'नाही. एकाच किंमतीत दोन्ही मिळते: खोल्या आणि फ्रंट डेस्क, आणि टेबल ऑर्डर व किचन स्क्रीनसह पूर्ण रेस्टॉरंट.' },
      { q: 'एकच खोली दोघांनी बुक केली तर?', a: 'तसे होत नाही. एकाने बुक केली की त्या रात्रींसाठी ती खोली तुमच्या पेजवरून निघते.' },
      { q: 'आमच्याकडे पाहुणा आल्यापासून 24 तास मोजतात. ते चालते का?', a: 'हो. चेक-आउटची ठरलेली वेळ किंवा पाहुणा आल्यापासून 24 तास, यातले एक तुम्ही निवडता.' },
    ],
    beginTitle: 'तुमच्या हॉटेलचे स्वतःचे पेज', begin: [['खोल्या टाका', 'फोटो, दर आणि प्रत्येक प्रकारच्या किती खोल्या.'], ['लिंक पाठवा', 'Google, WhatsApp आणि Instagram वर.'], ['चावी द्या', 'बुकिंग येते. फ्रंट डेस्क तयार असतो.']],
  },

  service: {
    title: 'सलून, दुरुस्ती, सफाई आणि कार्यक्रमांसाठी ऑनलाइन बुकिंग | PocketLink',
    description: 'ग्राहक तुमच्याच पेजवर काम आणि रिकामी वेळ निवडतो. टीमचे कॅलेंडर, विचारल्यावर किंमत, अ‍ॅडव्हान्स आणि एका टॅपमध्ये WhatsApp मेसेज. 0% कमिशन.',
    app: 'सेवांसाठी PocketLink', h1: 'काम करता करता बुकिंग घ्या', lead: 'ग्राहक स्वतःच काम आणि वेळ निवडतात. तुम्ही फोन उघडता आणि पूर्ण दिवस दिसतो.', start: 'तुमचे पेज सुरू करा',
    ping: ['नवीन बुकिंग', 'ब्रायडल मेकअप, सायं. 5:00'],
    tryTitle: 'वेळ निवडा. ती तुमच्या दिवसात दिसते.', tryText: 'सहा प्रकारची कामे वापरून पाहा. तुमचे कामही यात बसते.', jobs: 'तुम्ही काय करता?', customer: 'तुमचा ग्राहक', need: 'काय काम आहे?', when: 'कधी?', you: 'तुम्ही', day: 'शनिवार', note: 'पूर्ण पेज पाहायचे आहे? <a href="/demo/glowup">नमुना सलून उघडा</a>. पैसे लागत नाहीत, मेसेज जात नाही. समजायला सोपे जावे म्हणून वरचा नमुना मराठीत आहे. बुकिंगचे पेज, डॅशबोर्ड आणि तयार मेसेज सध्या इंग्रजीत आहेत.',
    quoteTitle: 'मोठे काम? आधी किंमत पाठवा', quoteText: 'त्यांना काय हवे ते निवडा, एकूण किंमत तयार. अ‍ॅडव्हान्स आला की तारीख पक्की.',
    inside: ['तुमच्याकडे किंवा त्यांच्या घरी', 'टीममधल्या प्रत्येकाचे वेगळे कॅलेंडर', 'ग्राहक स्वतः वेळ बदलू शकतो', 'कामाच्या दिवसाआधी अ‍ॅडव्हान्स', 'कामाआधीचे आणि नंतरचे फोटो', 'तयार WhatsApp मेसेज, एका टॅपमध्ये', 'जास्तीचे काम बिलात जोडा', 'खऱ्या ग्राहकांचे रिव्ह्यू', 'तुमचे स्वतःचे डोमेन', 'अ‍ॅप बंद असले तरी सूचना येते'],
    planTitle: 'सेवा व्यवसायासाठी किंमत', planText: 'किंमतीत GST आहे. बुकिंग हवी तितकी घ्या.',
    callTitle: 'अजून ठरत नाही? आम्ही फोन करतो.', callText: 'तुम्ही काय काम करता ते सांगा. तुमचे पेज कसे दिसेल ते दाखवू आणि तुमच्या प्रश्नांची उत्तरे मराठीत देऊ. याचे पैसे लागत नाहीत.', wa: 'नमस्कार PocketLink, माझा सेवा व्यवसाय आहे. मला माहिती हवी आहे.',
    faqTitle: 'सेवा देणारे नेहमी विचारतात',
    faqs: [
      { q: 'मी लोकांच्या घरी जाऊन काम करतो. हे चालेल का?', a: 'हो. बुकिंग करतानाच ग्राहक पत्ता देतो आणि तो तुम्हाला वेळेसोबत दिसतो.' },
      { q: 'एकच वेळ दोघांना मिळू शकते का?', a: 'नाही. एकदा वेळ भरली की ती दुसरे कोणी बुक करू शकत नाही. टीम असेल तर प्रत्येकाच्या वेळा वेगळ्या असतात.' },
      { q: 'माझ्या प्रत्येक कामाची किंमत वेगळी असते.', a: 'मग किंमत लिहू नका. ग्राहक विचारतो, तुम्ही किंमत पाठवता आणि मान्य असेल तर तो बुक करतो.' },
      { q: 'प्रत्येक बुकिंगला मला हो म्हणावे लागते का?', a: 'ते तुम्ही ठरवता. प्रत्येक बुकिंग स्वतः कन्फर्म करा किंवा रिकाम्या वेळा आपोआप कन्फर्म होऊ द्या.' },
    ],
    beginTitle: 'ग्राहकांना स्वतः बुक करू द्या', begin: [['तुमची कामे टाका', 'प्रत्येक कामाची किंमत आणि लागणारा वेळ.'], ['तुमच्या वेळा ठरवा', 'रिकाम्या वेळा आपोआप दिसतात.'], ['हो म्हणा', 'एका टॅपमध्ये WhatsApp वर कन्फर्मेशन पाठवा.']],
  },
};
