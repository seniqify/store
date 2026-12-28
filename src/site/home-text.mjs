// The words of the home page, in English (/) and Marathi (/mr). Both have the
// same keys (a test keeps them equal): change a line here in both languages.
// {visits}, {free}, {from} are filled in by home.mjs; {n} is the price of one
// business and {name} its name. Lists of four follow KINDS (layout.mjs): shop,
// restaurant, hotel, services.
export const EN = {
  title: 'PocketLink: open your shop, restaurant, hotel or service on WhatsApp',
  description: 'Your own page where customers order, book and pay, for shops, restaurants, hotels and services. You run it from your phone. 0% commission. From {from} a month.',
  h1: 'Open your business on WhatsApp',
  lead: 'Customers order, book and pay on your own page. You run it from your phone, and we take 0% commission.',
  start: 'Start now', tryIt: 'Try it here',
  visits: '<b>{visits}</b> visits to PocketLink shops so far',
  names: ['Shop', 'Restaurant', 'Hotel', 'Services'],
  pings: [['New order, ₹1,349', 'Priya, Solapur'], ['Table 4 ordered', '2 × Masala dosa'], ['Room 203 booked', '2 guests, tonight'], ['New booking', 'Bridal makeup, 5:00 pm']],
  tagFrom: 'from {n}<i> a month</i>', leafFrom: '<b>From {n}</b> a month, 0% commission', cardFrom: '<small>from</small> {n}', cardMonth: 'a month',

  tryTitle: 'Tap once. See both sides.', tryText: 'First you are the customer. Then you are the owner.', which: 'Which business',
  play: { customer: 'Your customer', you: 'You', now: 'Just now', today: 'Today', empty: 'It lands here the moment your customer taps', again: 'Play it again' },
  demo: [
    { top: 'Riddhi Jewellery', name: 'Kundan necklace set', tap: 'Buy now', steps: ['Your customer buys', 'Your phone rings, you pack', 'Parcel goes, money is yours'], ok: 'Order placed', ok2: 'The shop is packing it.', head: 'New order', who: 'Priya, Solapur', tag: 'Paid by UPI', act: 'Pack and send', fin: 'On the way', fin2: 'Arrives Tuesday. Track it any time.', end: 'Sent with Delhivery' },
    { top: 'Table 4', name: 'Masala dosa', tap: 'Send to kitchen', steps: ['Your guest orders at the table', 'The kitchen gets it', 'Food goes out, bill is ready'], ok: 'Order sent', ok2: 'The kitchen is making it.', head: 'Table 4', who: '1 masala dosa', tag: 'Eating here', act: 'Ready', fin: 'Coming to your table', fin2: 'Your bill so far: ₹120', end: 'Served. Bill is ₹120' },
    { top: 'Hotel Savli', name: 'Deluxe room, 1 night', tap: 'Book this room', steps: ['Your guest books a room', 'The front desk knows', 'Key given, room is marked full'], ok: 'Room booked', ok2: 'Come any time after 12 noon.', head: 'Room 203 booked', who: 'Farhan, 2 guests', tag: 'Tonight', act: 'Give the key', fin: 'Welcome to room 203', fin2: 'Order tea from this phone.', end: 'Guest is inside' },
    { top: 'Meera Beauty Studio', name: 'Haircut, today 5:00 pm', tap: 'Book this time', steps: ['Your customer picks a time', 'You say yes', 'Your day is set, nobody waits'], ok: 'Time asked for', ok2: 'The studio will confirm.', head: 'New booking', who: 'Haircut, Kavita', tag: 'Today, 5:00 pm', act: 'Say yes', fin: 'See you at 5:00 pm', fin2: 'Need another time? Change it here.', end: '5:00 pm is taken' },
  ],

  leaves: [
    { title: 'Orders come in. You pack.', text: 'The customer pays online or in cash. You pick the courier, print the label, and WhatsApp tells them the rest.', link: 'See it for shops', card: ['New order', '₹1,349, paid online', 'Book courier', 'Call the customer'], ticket: ['Shadowfax', 'Label is ready', 'Pick-up tomorrow'] },
    { title: 'The table orders. The kitchen cooks.', text: 'Guests scan the card on the table. Every dish shows up in the kitchen by itself, and each table keeps one bill.', link: 'See it for restaurants', card: ['Swad Family Restaurant', 'You’re at Table 4', 'See the menu and order', 'Call a waiter'], ticket: ['Kitchen, Table 4', '2 × Masala dosa', '1 × Paneer tikka'] },
    { title: 'The guest books. The key is ready.', text: 'Free rooms, prices and dates on your own page. The front desk sees who comes, who leaves and which room is clean.', link: 'See it for hotels', card: ['Tonight', 'Room 203, Farhan', 'Give the key', 'Guest’s bill'], ticket: ['Front desk', '8 rooms full', '4 rooms free'] },
    { title: 'They pick a time. You do the work.', text: 'Salon, repairs, makeup, cleaning, events. Customers book the free time, and big work gets a price from you first.', link: 'See it for services', card: ['New booking', 'Fan repair, 5:00 pm', 'Say yes', 'Offer another time'], ticket: ['Your day', '3 bookings', 'Free at 2:00 pm'] },
  ],

  looksTitle: 'This is how your page looks', back: 'Back', next: 'Next', looksLabel: 'Sample pages',
  looks: ['Jewellery', 'Restaurant', 'Hotel', 'Beauty studio', 'Grocery', 'Footwear', 'Home repairs', 'Electronics', 'Wedding decor', 'Bed and bath'],

  videoTitle: 'Watch it in Marathi', videoText: 'Two short films. The first one shows every part of PocketLink, the second is a story of two saree shops on one street.',
  videos: [['See PocketLink in 4 minutes', 'How a shop, an order and a delivery work.'], ['One lane, two shops', 'The same day in two saree shops. Only one has PocketLink.']],

  planTitle: 'One price for each business', planText: 'Prices include GST. Every feature of your business is in it.', planLink: 'See 3, 6 and 12 months', see: 'See {name}',
  nums: [['{visits}', 'visits to PocketLink shops'], ['0%', 'commission on every sale'], ['{free}', 'free WhatsApp confirmations a month']],

  callTitle: 'Not sure yet? We’ll call you.', callText: 'Tell us what you do. We’ll show you how it would look online and answer your questions, in English, मराठी or Hindi. Nothing to pay.', chat: 'Or chat on WhatsApp',
  waText: 'Hi PocketLink, I want to know more for my business.',
  faqTitle: 'Questions owners ask',
  faqs: [
    { q: 'Do my customers need to download an app?', a: 'No. Your page opens in any browser. Customers order or book with a few taps. If they like, they can put it on their home screen.' },
    { q: 'Do you take a commission on my sales?', a: 'Never. Online payments go straight into your own Razorpay account, and cash is yours.' },
    { q: 'Can I use my own domain?', a: 'Yes. Connect a domain you own, like yourbrand.com, from your dashboard. Your PocketLink link keeps working too.' },
    { q: 'What are WhatsApp Coins?', a: 'Coins pay for WhatsApp messages PocketLink sends for you. 1 Coin = ₹0.50. Your plan includes {free} free order confirmations every month.' },
    { q: 'I am not good with computers. Can someone help me start?', a: 'Yes. Leave your number on this page and someone from PocketLink calls you, in English, Marathi or Hindi. You can run everything from your phone.' },
  ],
  beginTitle: 'Start with the phone in your hand', beginAsk: 'Talk to us first',
  begin: [['Pick your business', 'Shop, restaurant, hotel or service.'], ['Add what you sell', 'Products, dishes, rooms or work, from your phone.'], ['Share your link', 'On WhatsApp status, Instagram, or a QR at the counter.']],
};

export const MR = {
  title: 'PocketLink: तुमचे दुकान, रेस्टॉरंट, हॉटेल किंवा सेवा आता WhatsApp वर',
  description: 'तुमचे स्वतःचे पेज, जिथे ग्राहक ऑर्डर देतात, बुकिंग करतात आणि पैसे देतात. दुकान, रेस्टॉरंट, हॉटेल आणि सेवांसाठी. 0% कमिशन. महिन्याला {from} पासून.',
  h1: 'तुमचा व्यवसाय आता WhatsApp वर',
  lead: 'ग्राहक तुमच्याच पेजवर ऑर्डर देतात, बुकिंग करतात आणि पैसे देतात. सगळे फोनवरून चालते. आम्ही 0% कमिशन घेतो.',
  start: 'सुरू करा', tryIt: 'इथेच वापरून पाहा',
  visits: 'PocketLink च्या दुकानांना आतापर्यंत <b>{visits}</b> भेटी',
  names: ['दुकान', 'रेस्टॉरंट', 'हॉटेल', 'सेवा'],
  pings: [['नवीन ऑर्डर, ₹1,349', 'प्रिया, सोलापूर'], ['टेबल 4 ची ऑर्डर', '2 × मसाला डोसा'], ['खोली 203 बुक झाली', '2 पाहुणे, आज रात्री'], ['नवीन बुकिंग', 'ब्रायडल मेकअप, सायं. 5:00']],
  tagFrom: '{n} पासून<i>, महिन्याला</i>', leafFrom: 'महिन्याला <b>{n} पासून</b>, 0% कमिशन', cardFrom: '{n} <small>पासून</small>', cardMonth: 'महिन्याला',

  tryTitle: 'एक टॅप करा. दोन्ही बाजू पाहा.', tryText: 'आधी तुम्ही ग्राहक आहात. मग तुम्ही मालक.', which: 'कोणता व्यवसाय',
  play: { customer: 'तुमचा ग्राहक', you: 'तुम्ही', now: 'आत्ताच', today: 'आज', empty: 'ग्राहकाने टॅप केले की इथे लगेच दिसते', again: 'पुन्हा पाहा' },
  demo: [
    { top: 'रिद्धी ज्वेलरी', name: 'कुंदन नेकलेस सेट', tap: 'विकत घ्या', steps: ['ग्राहक खरेदी करतो', 'तुमचा फोन वाजतो, तुम्ही पॅक करता', 'पार्सल निघते, पैसे तुमचे'], ok: 'ऑर्डर झाली', ok2: 'दुकानदार पॅक करत आहे.', head: 'नवीन ऑर्डर', who: 'प्रिया, सोलापूर', tag: 'UPI ने पैसे दिले', act: 'पॅक करून पाठवा', fin: 'पार्सल निघाले', fin2: 'मंगळवारी पोहोचेल. कधीही ट्रॅक करा.', end: 'Delhivery ने पाठवले' },
    { top: 'टेबल 4', name: 'मसाला डोसा', tap: 'किचनला पाठवा', steps: ['ग्राहक टेबलवरूनच ऑर्डर देतो', 'किचनला लगेच दिसते', 'जेवण टेबलवर, बिल तयार'], ok: 'ऑर्डर गेली', ok2: 'किचनमध्ये तयार होत आहे.', head: 'टेबल 4', who: '1 मसाला डोसा', tag: 'इथेच जेवणार', act: 'तयार', fin: 'तुमच्या टेबलवर येत आहे', fin2: 'आतापर्यंतचे बिल: ₹120', end: 'वाढले. बिल ₹120' },
    { top: 'हॉटेल सावली', name: 'डिलक्स खोली, 1 रात्र', tap: 'ही खोली बुक करा', steps: ['पाहुणा खोली बुक करतो', 'फ्रंट डेस्कला लगेच कळते', 'चावी दिली, खोली भरली'], ok: 'खोली बुक झाली', ok2: 'दुपारी 12 नंतर कधीही या.', head: 'खोली 203 बुक झाली', who: 'फरहान, 2 पाहुणे', tag: 'आज रात्री', act: 'चावी द्या', fin: 'खोली 203 मध्ये स्वागत', fin2: 'याच फोनवरून चहा मागवा.', end: 'पाहुणे खोलीत आहेत' },
    { top: 'मीरा ब्युटी स्टुडिओ', name: 'हेअरकट, आज सायं. 5:00', tap: 'ही वेळ बुक करा', steps: ['ग्राहक वेळ निवडतो', 'तुम्ही हो म्हणता', 'दिवस ठरतो, कोणी थांबत नाही'], ok: 'वेळ मागितली', ok2: 'स्टुडिओ लवकरच कळवेल.', head: 'नवीन बुकिंग', who: 'हेअरकट, कविता', tag: 'आज, सायं. 5:00', act: 'हो म्हणा', fin: 'सायं. 5:00 ला भेटू', fin2: 'वेळ बदलायची आहे? इथेच बदला.', end: 'सायं. 5:00 ची वेळ भरली' },
  ],

  leaves: [
    { title: 'ऑर्डर येते. तुम्ही पॅक करता.', text: 'ग्राहक ऑनलाइन किंवा रोख पैसे देतो. तुम्ही कुरियर निवडता, लेबल प्रिंट करता आणि पुढची माहिती त्याला WhatsApp वर मिळते.', link: 'दुकानांसाठी पाहा', card: ['नवीन ऑर्डर', '₹1,349, ऑनलाइन भरले', 'कुरियर बुक करा', 'ग्राहकाला फोन करा'], ticket: ['Shadowfax कुरियर', 'लेबल तयार आहे', 'उद्या पिक-अप'] },
    { title: 'टेबलवरून ऑर्डर. किचन बनवते.', text: 'ग्राहक टेबलवरचे कार्ड स्कॅन करतो. प्रत्येक पदार्थ आपोआप किचनमध्ये दिसतो आणि प्रत्येक टेबलचे एकच बिल होते.', link: 'रेस्टॉरंटसाठी पाहा', card: ['स्वाद फॅमिली रेस्टॉरंट', 'तुम्ही टेबल 4 वर आहात', 'मेनू पाहा आणि ऑर्डर करा', 'वेटरला बोलवा'], ticket: ['किचन, टेबल 4', '2 × मसाला डोसा', '1 × पनीर टिक्का'] },
    { title: 'पाहुणा बुक करतो. चावी तयार.', text: 'रिकाम्या खोल्या, किंमती आणि तारखा तुमच्याच पेजवर. कोण येणार, कोण जाणार आणि कोणती खोली स्वच्छ आहे ते फ्रंट डेस्कला दिसते.', link: 'हॉटेलसाठी पाहा', card: ['आज रात्री', 'खोली 203, फरहान', 'चावी द्या', 'पाहुण्याचे बिल'], ticket: ['फ्रंट डेस्क', '8 खोल्या भरल्या', '4 खोल्या रिकाम्या'] },
    { title: 'वेळ ते निवडतात. काम तुम्ही करता.', text: 'सलून, दुरुस्ती, मेकअप, सफाई, कार्यक्रम. ग्राहक रिकामी वेळ बुक करतो. मोठ्या कामाची किंमत आधी तुम्ही पाठवता.', link: 'सेवांसाठी पाहा', card: ['नवीन बुकिंग', 'फॅन दुरुस्ती, सायं. 5:00', 'हो म्हणा', 'दुसरी वेळ सुचवा'], ticket: ['तुमचा दिवस', '3 बुकिंग', 'दुपारी 2:00 मोकळे'] },
  ],

  looksTitle: 'तुमचे पेज असे दिसते', back: 'मागे', next: 'पुढे', looksLabel: 'नमुना पेजेस',
  looks: ['ज्वेलरी', 'रेस्टॉरंट', 'हॉटेल', 'ब्युटी स्टुडिओ', 'किराणा', 'चप्पल आणि बूट', 'घरची दुरुस्ती', 'इलेक्ट्रॉनिक्स', 'लग्नाची सजावट', 'चादरी आणि टॉवेल'],

  videoTitle: 'मराठीत पाहा', videoText: 'दोन छोटे व्हिडिओ. पहिल्यात PocketLink चा प्रत्येक भाग, दुसऱ्यात एकाच गल्लीतल्या दोन साडी दुकानांची गोष्ट.',
  videos: [['4 मिनिटांत PocketLink', 'दुकान, ऑर्डर आणि डिलिव्हरी कशी चालते.'], ['एक गल्ली, दोन दुकाने', 'दोन साडी दुकानांचा एकच दिवस. PocketLink फक्त एकाकडे.']],

  planTitle: 'प्रत्येक व्यवसायाची एकच किंमत', planText: 'किंमतीत GST आहे. तुमच्या व्यवसायाच्या सगळ्या सुविधा त्यात आहेत.', planLink: '3, 6 आणि 12 महिन्यांची किंमत (इंग्रजीत)', see: '{name}: पूर्ण माहिती',
  nums: [['{visits}', 'PocketLink च्या दुकानांना भेटी'], ['0%', 'प्रत्येक विक्रीवर कमिशन'], ['{free}', 'WhatsApp कन्फर्मेशन दर महिन्याला मोफत']],

  callTitle: 'अजून ठरत नाही? आम्ही फोन करतो.', callText: 'तुम्ही काय करता ते सांगा. ऑनलाइन कसे दिसेल ते दाखवू आणि तुमच्या प्रश्नांची उत्तरे मराठीत देऊ. याचे पैसे लागत नाहीत.', chat: 'किंवा WhatsApp वर बोला',
  waText: 'नमस्कार PocketLink, मला माझ्या व्यवसायासाठी माहिती हवी आहे.',
  faqTitle: 'व्यावसायिक नेहमी विचारतात',
  faqs: [
    { q: 'ग्राहकाला अ‍ॅप डाउनलोड करावे लागते का?', a: 'नाही. तुमचे पेज कोणत्याही फोनवर लिंकने उघडते. ग्राहक थोड्या टॅपमध्ये ऑर्डर किंवा बुकिंग करतो. हवे असेल तर तो ते फोनच्या होम स्क्रीनवर ठेवू शकतो.' },
    { q: 'विक्रीवर कमिशन घेता का?', a: 'नाही, कधीच नाही. ऑनलाइन पैसे थेट तुमच्या Razorpay खात्यात येतात आणि रोख पैसेही तुमचेच.' },
    { q: 'माझी स्वतःची वेबसाइट (डोमेन) वापरता येते का?', a: 'हो. तुमच्याकडे yourbrand.com सारखे डोमेन असेल तर ते डॅशबोर्डवरून जोडा. PocketLink ची लिंकही चालू राहते.' },
    { q: 'WhatsApp Coins म्हणजे काय?', a: 'PocketLink तुमच्या वतीने जे WhatsApp मेसेज पाठवते त्यासाठी Coins लागतात. 1 Coin = ₹0.50. प्लॅनमध्ये दर महिन्याला {free} ऑर्डर कन्फर्मेशन मोफत आहेत.' },
    { q: 'मला कॉम्प्युटर येत नाही. सुरुवात करायला कोणी मदत करेल का?', a: 'हो. या पेजवर तुमचा नंबर द्या. PocketLink मधून तुम्हाला मराठीत फोन येईल. सगळे काम फोनवरूनच करता येते.' },
  ],
  beginTitle: 'हातातल्या फोनवरूनच सुरुवात करा', beginAsk: 'आधी बोलूया',
  begin: [['व्यवसाय निवडा', 'दुकान, रेस्टॉरंट, हॉटेल किंवा सेवा.'], ['तुम्ही काय विकता ते टाका', 'वस्तू, पदार्थ, खोल्या किंवा कामे, फोनवरून.'], ['लिंक पाठवा', 'WhatsApp स्टेटस, Instagram किंवा काउंटरवर QR.']],
};
