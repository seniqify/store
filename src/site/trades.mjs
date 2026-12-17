// One page per kind of shop, /for/<slug>: for Google searches and for ads aimed
// at one trade. Each page must say something true and useful about THAT trade;
// a page that only swaps the name is worse than no page. Only live features.
export const TRADES = Object.freeze([
  {
    slug: 'saree-shops', name: 'Saree and clothing shops', who: 'saree or clothing shop', demo: 'aanyaboutique', where: 'saree shops',
    title: 'Online shop for saree and clothing stores | PocketLink', h1: 'Sell sarees online without answering “price?” all day',
    description: 'Put every design on one link with its price, colours and sizes. Customers order on their own, pay by UPI or cash, and you ship across India. 0% commission.',
    lead: 'A new stock of sarees means a hundred photos and a thousand “price?” messages. Put each design up once, and customers pick, order and pay by themselves.',
    pains: [
      ['One design, many colours', 'Add a saree once and list its colours and sizes under it, each with its own photo and price if you like. Customers pick one and you see exactly which.'],
      ['Last pieces sell faster', 'Enter how many pieces you have of a design. Customers see “Only 2 left”, and the count goes down by itself with every order.'],
      ['Fewer sarees coming back', 'A cash-on-delivery buyer gets a “Confirm my order” button on WhatsApp. You see who confirmed before you give the parcel to the courier.'],
      ['Festival offers in a minute', 'Run a percentage off, a coupon or Buy 1 Get 1 on chosen items. A sale can start and stop by itself, so you never change prices by hand.'],
    ],
    say: 'New Paithani stock is here! See every colour and price, and order from this link:',
    faqs: [
      { q: 'I get new designs every week. Is it a lot of work?', a: 'A photo, a name and a price are enough to put a design up, and you can do it from your phone. Colours, sizes and stock can be added when you have time.' },
      { q: 'Can customers still ask me questions on WhatsApp?', a: 'Yes. Your shop page has a WhatsApp button. The difference is that the price, colours and sizes are already there, so people message you about the order, not the price.' },
      { q: 'How do I send parcels to other cities?', a: 'Book Delhivery or Shadowfax from the order itself and print the label. Your customer gets tracking on a page with your shop’s name.' },
    ],
  },
  {
    slug: 'sweet-shops', name: 'Sweet and farsan shops', who: 'sweet or farsan shop', demo: 'swad', where: 'sweet shops',
    title: 'Online orders for sweet and farsan shops | PocketLink', h1: 'Take Diwali orders without a notebook',
    description: 'Let customers order mithai and farsan by weight from one link, pay online and choose pickup or delivery. Every order in one list. 0% commission.',
    lead: 'In the festival rush, phone orders get written wrong or forgotten. With your own link, the customer writes the order and you only have to pack it.',
    pains: [
      ['Sell by weight', 'List 250 g, 500 g and 1 kg of the same sweet with their own prices. Customers choose the size, and the total is always right.'],
      ['Every order in one list', 'Name, number, address, items and payment, all in your dashboard, with a sound when a new one comes in. Nothing is lost in a chat.'],
      ['Money before the festival', 'Take payment by UPI or card when the order is placed, straight into your own Razorpay. Big orders stop being a risk.'],
      ['Deliver in town yourself', 'Set a delivery charge and free delivery above an amount you choose. Send your own delivery boy and mark the order delivered.'],
    ],
    say: 'Diwali faral orders are open. See the list with prices and order from this link:',
    faqs: [
      { q: 'What if something runs out on a busy day?', a: 'Turn the item off from your phone and it shows as sold out at once. If you enter stock, it happens by itself.' },
      { q: 'Can I take orders only in my own town?', a: 'You decide where you send orders. Write your delivery area on your shop page, and use your own delivery boy in town and a courier for the rest.' },
      { q: 'Can I put a QR code at the counter?', a: 'Yes. Your shop has its own QR code. People in the queue can scan it and place the order themselves.' },
    ],
  },
  {
    slug: 'kirana-shops', name: 'Kirana and grocery shops', who: 'kirana or grocery shop', demo: 'aanyaboutique', where: 'kirana shops',
    title: 'Online orders for kirana and grocery shops | PocketLink', h1: 'Let the neighbourhood order its monthly list from you',
    description: 'Give your kirana shop its own ordering link. Customers fill the list, you pack it, and your own delivery boy drops it. No commission, no app to download.',
    lead: 'Big apps take the order from the house next door. With your own link, your regulars send the full list in two minutes and it stays your customer.',
    pains: [
      ['The list arrives typed', 'No more reading handwriting or long voice notes. Items, quantity and address come in clearly, one order after another.'],
      ['The next order is quicker', 'A returning customer’s name and address are already filled in on their phone, so the second order takes a few taps.'],
      ['Your own delivery boy', 'Mark an order as delivered by you and note what it cost. No courier is needed for the next lane.'],
      ['See who buys what', 'Your customers, their orders and your best-selling items are in one place, and you can download the customer list.'],
    ],
    say: 'Now order your monthly grocery from home. Fill your list here and we will deliver:',
    faqs: [
      { q: 'I have thousands of items. Must I add them all?', a: 'No. Start with the 50 things people ask for most. You can add as many as you like later; there is no limit on products.' },
      { q: 'My customers pay at month end. Can I still use it?', a: 'Yes. They can choose cash, and you mark the order paid when the money comes.' },
      { q: 'Do I pay a commission like the delivery apps?', a: 'No. PocketLink takes 0% of your sales. You pay only for your plan, and for extra WhatsApp messages if you use them.' },
    ],
  },
  {
    slug: 'jewellery-shops', name: 'Imitation jewellery and bangle shops', who: 'jewellery or bangle shop', demo: 'aanyaboutique', where: 'jewellery',
    title: 'Online shop for imitation jewellery and bangles | PocketLink', h1: 'Turn your Instagram jewellery page into a shop',
    description: 'Move buyers from comments and DMs to a real shop page with prices, sizes and payment. Ship small parcels across India. 0% commission.',
    lead: 'People like your reel, ask “price pls” in the comments and forget by evening. Give them one link where they can buy at that moment.',
    pains: [
      ['One link in your bio', 'Every piece with its price and photo. Share the whole shop, one category such as bangles, or a single product.'],
      ['Sizes without confusion', 'List bangle sizes 2.4, 2.6 and 2.8 as options. The customer picks the size, so you don’t have to ask.'],
      ['Bring back forgotten carts', 'When someone who said yes to messages leaves before paying, a WhatsApp reminder can bring them back.'],
      ['Know what an ad really earned', 'Run Facebook and Instagram ads from your own products, and see the orders and the profit after courier and packing.'],
    ],
    say: 'This set is back in stock. See the price and order here before it goes:',
    faqs: [
      { q: 'My items are cheap. Does courier eat the profit?', a: 'Set a delivery charge, or free delivery above an amount, so people buy two or three pieces together. PocketLink shows the real profit of every order after courier and packing.' },
      { q: 'Customers want to see real reviews. Can I show them?', a: 'Yes. Only people who ordered can review, and those reviews show on your page as verified.' },
      { q: 'Can I keep selling on Instagram?', a: 'Yes, keep posting as you do. Put your shop link in the bio and stories, and the order, payment and address are collected for you.' },
    ],
  },
  {
    slug: 'homemade-food', name: 'Homemade masala, pickles and snacks', who: 'homemade food business', demo: 'aanyaboutique', where: 'homemade food',
    title: 'Sell homemade masala, pickle and snacks online | PocketLink', h1: 'From your kitchen to any city in India',
    description: 'Sell homemade masala, pickles, papad and snacks with your own shop link. Take payment online, print courier labels and see your real profit. 0% commission.',
    lead: 'Your masala is already famous in the family WhatsApp groups. A shop link lets people who don’t have your number buy it too.',
    pains: [
      ['Looks like a real brand', 'Your own name, logo and colours, and your own domain if you have one. No PocketLink name on your page.'],
      ['Pack sizes with their own price', '100 g, 250 g and 1 kg under one product, each with its own price and weight, so the courier is booked for the right weight.'],
      ['Courier from home', 'Book Delhivery or Shadowfax and print the label, or use a ready sheet for India Post. The customer gets tracking on WhatsApp.'],
      ['The profit, honestly', 'Enter what a packet costs you to make. Every order then shows what is left after making, packing and courier.'],
    ],
    say: 'Fresh mango pickle, made this week. See the sizes and order from here:',
    faqs: [
      { q: 'I work alone from home. Can I manage this?', a: 'Yes. Everything runs from your phone: adding a product, seeing an order, booking the courier and checking the money.' },
      { q: 'Do I need a licence to sell food?', a: 'Food sellers in India need FSSAI registration or a licence, whether they sell online or not. Please check the rule for your size of business, and show your number on your page.' },
      { q: 'How do I get my first customers?', a: 'Start with the people who already buy from you. Send them the link, put it in your WhatsApp status and on every packet as a QR code. Our blog has a plan for the first week.' },
    ],
  },
  {
    slug: 'salons', name: 'Salons and beauty studios', who: 'salon or beauty studio', demo: 'glowup', where: 'salons',
    title: 'A website for salons and beauty studios | PocketLink', h1: 'Your services and prices on one link',
    description: 'Show every service with its price and photos, and get enquiries on WhatsApp and in one list. Your own salon page, ready in minutes.',
    lead: 'Clients ask the same three things: what do you do, how much is it, where are you. One link answers all three and brings the enquiry to you.',
    pains: [
      ['A price list that is always right', 'Haircut, facial, bridal: each with its photo and starting price. Change a price once and everyone sees the new one.'],
      ['Enquiries you can count', 'The client ticks the services, leaves a name and a number, and the request reaches you on WhatsApp and in your Leads list.'],
      ['One QR on the mirror', 'Put the QR code on your mirror, your bill and your Instagram. Your page shows your address and timing, and a button to message you.'],
      ['Your work does the talking', 'Put a photo of your own work on every service, so a client has already seen the result before the first call.'],
    ],
    say: 'See our bridal and party makeup packages with prices, and ask for your date here:',
    faqs: [
      { q: 'Does PocketLink book a time slot by itself?', a: 'Not today. The client sends an enquiry with the services they want, and you fix the time with them on WhatsApp.' },
      { q: 'I also sell hair and skin products. Can I list them?', a: 'A salon page shows services and takes enquiries. To sell products with a cart and payment, you would need a shop page. Ask us which one suits you better.' },
      { q: 'Can clients send the page to friends?', a: 'Yes. It is a normal link, so it opens in any phone’s browser and can be shared on WhatsApp.' },
    ],
  },
]);
