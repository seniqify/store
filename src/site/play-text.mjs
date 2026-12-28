// The words of the parts a visitor can try on the business pages (play.mjs), in
// English and Marathi. Both have the same keys and the same number of lines (a
// test keeps them equal): change a line here in both languages. {n}, {name}...
// are filled in by play.mjs. Names, shops and orders are made up.
//
// Dishes are in play.mjs, in the six languages a table menu really has; `own` is
// the one the restaurant itself writes (its kitchen slips and bills).
export const EN = {
  less: 'One less', more: 'One more', put: 'Add {name}', add: '+ Add', total: 'Total',

  shop: {
    trades: {
      jewellery: ['Jewellery', 'Riddhi Jewellery', ['Kundan necklace set', 'American diamond set', 'Gold-plated choker', 'Oxidised earrings', 'Gold-plated jhumka', 'Antique bangles, set of 2']],
      grocery: ['Grocery', 'Laxmi Kirana', ['Vegetable bag for 4 days', 'Sunflower oil, 1 litre', 'Chakki atta, 1 kg', 'Red chilli powder', 'CTC tea, 250 g', 'Basmati rice, 1 kg']],
      electronics: ['Electronics', 'Sai Electronics', ['Wireless headphones', 'Earbuds with case', 'Table fan, 300 mm', 'Water purifier, 8 litres', 'Bluetooth speaker', 'White headphones']],
      footwear: ['Footwear', 'StepUp Footwear', ['Running shoes', 'Women’s flat sandals', 'Men’s flip flops', 'Beige heels', 'Black formal shoes', 'Leather sandals']],
      home: ['Bed and bath', 'Mangal Home Textiles', ['Soft knitted blanket', 'White bedsheets, set of 2', 'Cotton bath towel', 'Solapuri chaddar', 'Bedsheet, 2 pillow covers', 'Cushion covers, set of 2']],
    },
    verified: 'Verified', items: ['1 item', '{n} items'], order: 'Place order', hint: 'Add something, like your customer would',
    today: 'Today', orders: '{n} orders', empty: 'Your phone rings here when a customer orders', fresh: 'New order', who: 'Priya, Solapur', paid: '{items}. Paid by UPI', send: 'Pack and send',
    which: 'Who takes the parcel?', own: 'My delivery boy', out: ['Out for delivery', 'Tap Delivered when it reaches. Your profit is counted by itself.'],
    booked: ['Booked with {by}', 'The label is ready to print, and the customer can track the parcel.'], again: 'Take another order',
  },

  food: {
    own: 0, thali: 'Veg thali', water: 'Water', veg: ['Veg', 'Non-veg'],
    // Where the food goes: [button, name on the slip, what the kitchen says when a dish is ready].
    where: { table: ['At the table', 'Table 4', 'Serve it.'], take: ['Takeaway', 'Token 12', 'Call the token.'], home: ['Home delivery', 'Delivery', 'Give it to the rider.'] },
    table: 'Table {n}', token: 'Token {n}', dishes: ['1 dish', '{n} dishes'], order: 'Order', hint: 'Add a dish, like your guest would',
    kitchen: 'Kitchen', left: '{n} to make', clear: 'All clear', ready: 'Ready', start: 'Order from the phone. Every dish hangs here as its own slip.',
    fresh: 'New order, {to}. Tap Ready when a dish is cooked.', done: '{to}: {dish} is ready. {say}',
    now: { eat: 'eating', bill: 'wants the bill', free: 'free' }, free: 'Table {n} is free', paid: 'Bill paid. Ready for the next guest.', tap: 'Tap a green or yellow table to see its bill.', take: 'Take {sum}',
  },

  stay: {
    rooms: [['Standard room', 'Double bed, for 2'], ['Deluxe room', 'AC and balcony, for 3'], ['Valley view', 'Big window, for 2'], ['Family room', 'Two beds, for 4']],
    people: ['Amit', 'Neha', 'Priya', 'Ganesh', 'Sneha', 'Vijay'], me: 'Farhan',
    nights: ['1 night', '{n} nights'], guests: ['1 guest', '{n} guests'], price: '<b>{sum}</b> for {nights}', book: 'Book', booked: 'Booked',
    start: 'Book a room. Its key leaves the board, and nobody else can take that room.', room: 'Room {no}', taken: 'Room {no} booked', give: 'Give the key', inside: 'Farhan is inside. Food from the room goes on the same bill.',
    asks: ['2 cups of tea', 'Masala dosa', 'Extra blanket', 'Clean my room'], asked: 'Room 203: {ask}', cook: 'The kitchen has it. It goes on the room bill.', desk: 'The front desk has it.',
  },

  work: {
    jobs: {
      salon: ['Salon', ['Haircut and blow dry', 'Hair colour', 'Glow facial']], ac: ['AC repair', ['AC service', 'AC not cooling', 'Gas refill']], clean: ['Cleaning', ['Kitchen deep clean', 'Bathroom', 'Sofa, 5 seats']],
      makeup: ['Makeup', ['Party makeup', 'Bridal trial', 'Saree draping']], mehndi: ['Mehndi', ['Both hands', 'Bridal, hands and feet', 'One hand']], pest: ['Pest control', ['Cockroach', 'Termite check', 'Full home']],
    },
    times: ['11:00 am', '1:00 pm', '2:00 pm', '4:00 pm', '5:00 pm', '6:00 pm'], hours: ['10 am', '11 am', '12 pm', '1 pm', '2 pm', '3 pm', '4 pm', '5 pm', '6 pm'], hr: '{n} hr', min: '{n} min',
    people: ['Asha', 'Imran'], me: 'Kavita', pick: 'Pick a time. It drops into this day.', yes: 'Say yes to Kavita', ready: 'Ready to send on WhatsApp', fixed: 'Kavita, your {work} is fixed for {time}.',
    title: 'Price for Snehal’s wedding', parts: [['Mandap with flowers', 'Marigold and jasmine'], ['Lights, whole hall', '40 metres'], ['Welcome board', 'With both names'], ['Stage chairs, 2', 'Red and gold']],
    send: 'Send this price', sent: ['{sum} sent on WhatsApp', 'The customer pays {now} now and the date is theirs.'], change: 'Change the price',
  },
};

export const MR = {
  less: 'एक कमी करा', more: 'एक वाढवा', put: '{name} घ्या', add: '+ घ्या', total: 'एकूण',

  shop: {
    trades: {
      jewellery: ['ज्वेलरी', 'रिद्धी ज्वेलरी', ['कुंदन नेकलेस सेट', 'अमेरिकन डायमंड सेट', 'गोल्ड प्लेटेड चोकर', 'ऑक्सिडाइज्ड कानातले', 'गोल्ड प्लेटेड झुमके', 'अँटिक बांगड्या, 2 चा सेट']],
      grocery: ['किराणा', 'लक्ष्मी किराणा', ['4 दिवसांची भाजी', 'सूर्यफूल तेल, 1 लिटर', 'चक्की आटा, 1 किलो', 'लाल मिरची पावडर', 'CTC चहा, 250 ग्रॅम', 'बासमती तांदूळ, 1 किलो']],
      electronics: ['इलेक्ट्रॉनिक्स', 'साई इलेक्ट्रॉनिक्स', ['वायरलेस हेडफोन', 'इयरबड्स, केससह', 'टेबल फॅन, 300 मिमी', 'वॉटर प्युरिफायर, 8 लिटर', 'ब्लूटूथ स्पीकर', 'पांढरे हेडफोन']],
      footwear: ['चप्पल आणि बूट', 'स्टेपअप फुटवेअर', ['रनिंग शूज', 'लेडीज फ्लॅट सँडल', 'जेंट्स स्लिपर', 'बेज हिल्स', 'काळे फॉर्मल शूज', 'लेदर सँडल']],
      home: ['चादरी आणि टॉवेल', 'मंगल होम टेक्स्टाइल्स', ['मऊ विणलेले ब्लँकेट', 'पांढऱ्या चादरी, 2 चा सेट', 'कॉटन टॉवेल', 'सोलापुरी चादर', 'बेडशीट, 2 उशी कव्हरसह', 'कुशन कव्हर, 2 चा सेट']],
    },
    verified: 'व्हेरिफाइड', items: ['1 वस्तू', '{n} वस्तू'], order: 'ऑर्डर करा', hint: 'ग्राहकासारखी एखादी वस्तू घ्या',
    today: 'आज', orders: '{n} ऑर्डर', empty: 'ग्राहकाने ऑर्डर केली की तुमचा फोन इथे वाजतो', fresh: 'नवीन ऑर्डर', who: 'प्रिया, सोलापूर', paid: '{items}. UPI ने पैसे दिले', send: 'पॅक करून पाठवा',
    which: 'पार्सल कोण नेणार?', own: 'माझा डिलिव्हरी बॉय', out: ['डिलिव्हरीसाठी निघाले', 'पार्सल पोहोचले की “पोहोचले” दाबा. नफ्याचा हिशोब आपोआप होतो.'],
    booked: ['{by} कडे बुक झाले', 'लेबल प्रिंटसाठी तयार आहे आणि ग्राहक पार्सल ट्रॅक करू शकतो.'], again: 'अजून एक ऑर्डर घ्या',
  },

  food: {
    own: 1, thali: 'व्हेज थाळी', water: 'पाणी', veg: ['व्हेज', 'नॉन-व्हेज'],
    where: { table: ['टेबलवर', 'टेबल 4', 'टेबलवर द्या.'], take: ['पार्सल', 'टोकन 12', 'टोकन पुकारा.'], home: ['होम डिलिव्हरी', 'डिलिव्हरी', 'डिलिव्हरी बॉयकडे द्या.'] },
    table: 'टेबल {n}', token: 'टोकन {n}', dishes: ['1 पदार्थ', '{n} पदार्थ'], order: 'ऑर्डर द्या', hint: 'ग्राहकासारखा एखादा पदार्थ घ्या',
    kitchen: 'किचन', left: '{n} बनवायचे', clear: 'सगळे झाले', ready: 'तयार', start: 'फोनवरून ऑर्डर द्या. प्रत्येक पदार्थाची इथे वेगळी स्लिप लागते.',
    fresh: 'नवीन ऑर्डर, {to}. पदार्थ झाला की “तयार” दाबा.', done: '{to}: {dish} तयार आहे. {say}',
    now: { eat: 'जेवण चालू', bill: 'बिल हवे आहे', free: 'रिकामे' }, free: 'टेबल {n} रिकामे आहे', paid: 'बिल भरले. पुढच्या ग्राहकासाठी तयार.', tap: 'बिल पाहण्यासाठी हिरवे किंवा पिवळे टेबल दाबा.', take: '{sum} घ्या',
  },

  stay: {
    rooms: [['स्टँडर्ड खोली', 'डबल बेड, 2 जणांसाठी'], ['डिलक्स खोली', 'AC आणि बाल्कनी, 3 जणांसाठी'], ['व्हॅली व्ह्यू', 'मोठी खिडकी, 2 जणांसाठी'], ['फॅमिली खोली', 'दोन बेड, 4 जणांसाठी']],
    people: ['अमित', 'नेहा', 'प्रिया', 'गणेश', 'स्नेहा', 'विजय'], me: 'फरहान',
    nights: ['1 रात्र', '{n} रात्री'], guests: ['1 पाहुणा', '{n} पाहुणे'], price: '<b>{sum}</b>, {nights}', book: 'बुक करा', booked: 'बुक झाली',
    start: 'एखादी खोली बुक करा. तिची चावी बोर्डवरून निघते आणि ती खोली दुसऱ्या कोणाला मिळत नाही.', room: 'खोली {no}', taken: 'खोली {no} बुक झाली', give: 'चावी द्या', inside: 'फरहान खोलीत आहेत. खोलीत मागवलेले जेवण याच बिलात येते.',
    asks: ['2 कप चहा', 'मसाला डोसा', 'अजून एक ब्लँकेट', 'खोली साफ करा'], asked: 'खोली 203: {ask}', cook: 'किचनला कळले. हे खोलीच्या बिलात येते.', desk: 'फ्रंट डेस्कला कळले.',
  },

  work: {
    jobs: {
      salon: ['सलून', ['हेअरकट आणि ब्लो ड्राय', 'हेअर कलर', 'ग्लो फेशियल']], ac: ['AC दुरुस्ती', ['AC सर्व्हिस', 'AC थंड होत नाही', 'गॅस भरणे']], clean: ['सफाई', ['किचनची पूर्ण सफाई', 'बाथरूम', 'सोफा, 5 सीट']],
      makeup: ['मेकअप', ['पार्टी मेकअप', 'ब्रायडल ट्रायल', 'साडी नेसवणे']], mehndi: ['मेहंदी', ['दोन्ही हात', 'ब्रायडल, हात आणि पाय', 'एक हात']], pest: ['पेस्ट कंट्रोल', ['झुरळे', 'वाळवी तपासणी', 'पूर्ण घर']],
    },
    times: ['सकाळी 11:00', 'दुपारी 1:00', 'दुपारी 2:00', 'दुपारी 4:00', 'सायं. 5:00', 'सायं. 6:00'], hours: ['स. 10', 'स. 11', 'दु. 12', 'दु. 1', 'दु. 2', 'दु. 3', 'दु. 4', 'सायं. 5', 'सायं. 6'], hr: '{n} तास', min: '{n} मिनिटे',
    people: ['आशा', 'इम्रान'], me: 'कविता', pick: 'वेळ निवडा. ती या दिवसात लगेच दिसते.', yes: 'कविताला हो म्हणा', ready: 'WhatsApp वर पाठवायला तयार', fixed: 'कविता, तुमची वेळ ठरली: {work}, {time}.',
    title: 'स्नेहलच्या लग्नाची सजावट', parts: [['फुलांचा मंडप', 'झेंडू आणि मोगरा'], ['लायटिंग, पूर्ण हॉल', '40 मीटर'], ['स्वागत बोर्ड', 'दोघांच्या नावांसह'], ['स्टेजच्या 2 खुर्च्या', 'लाल आणि सोनेरी']],
    send: 'ही किंमत पाठवा', sent: ['{sum} ची किंमत WhatsApp वर पाठवली', 'ग्राहक आत्ता {now} भरतो आणि तारीख पक्की होते.'], change: 'किंमत बदला',
  },
};

/** The words of one language: 'mr', or English. */
export const wordsIn = (lang) => (lang === 'mr' ? MR : EN);
/** 'Table {n}' with { n: 4 } -> 'Table 4'. */
export const fill = (line, v) => line.replace(/\{(\w+)\}/g, (_, k) => v[k]);
