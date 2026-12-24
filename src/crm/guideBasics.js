// PocketLink Guide, chapters 1-4: welcome, the problem, the idea, why shops
// need it. Written like a teacher talking to a new team member (founder,
// 2026-12-03). Facts follow pricingCopy.js / planLimits.js. See guideContent.js
// for the section types.
import { PRICE } from '../utils/planLimits.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
// 2026-12: three packages, no monthly plan.
const FROM = inr(Math.round(PRICE.yearly / 12));
const PER_DAY = inr(Math.round(PRICE.yearly / 12 / 30));

export const CHAPTERS_BASICS = [
  {
    key: 'g_c1', title: 'Welcome', blurb: 'What you will learn, and how to read this guide.',
    lessons: [
      {
        key: 'g_welcome', title: 'Welcome to PocketLink', minutes: 4,
        sections: [
          { p: 'Hello, and welcome to the team. Before you call a single shop or walk into one, I want you to understand PocketLink so well that you could explain it to your own family over dinner. That is the goal of this guide.' },
          { p: 'We will go slowly, like a class. First we look at the problem shop owners have today. Then the idea behind PocketLink. Then why people need it. Then we open a real shop page together, look at it from the buyer’s side, and then from the owner’s side, tool by tool.' },
          { say: 'You do not need to be good with technology. If you can use WhatsApp, you can learn all of this.' },
          { h: 'How to read this guide', how: [
            'Read the chapters in order. Each one builds on the last.',
            'Each lesson takes 3 to 8 minutes. Do one or two, then take a break.',
            'When you see “Try it now”, really do it on your phone. Doing is how you remember.',
            'At the end of each lesson there is a short recap and one quick question. It is not a test; it helps you check yourself.',
          ] },
          { h: 'Guide and Training: the difference', list: [
            'This Guide teaches you PocketLink itself: the idea, the reasons, every tool.',
            'Training teaches your job (calls, visits or checking leads) and has the tests your manager looks at.',
            'Read the Guide first. Training will feel easy after it.',
          ] },
          { try: 'Open pocketlink.store/demo/aanyaboutique on your phone and keep it open. We will use this example shop again and again.' },
        ],
        recap: ['Read the chapters in order', 'Do every “Try it now”', 'Guide = PocketLink itself; Training = your job and the tests'],
        check: { q: 'What should you read first?', options: ['Training', 'This Guide', 'Nothing, just start calling', 'Only the price'], answer: 1, why: 'The Guide explains PocketLink itself; Training then teaches your job on top of it.' },
      },
    ],
  },

  {
    key: 'g_c2', title: 'The problem shops face', blurb: 'How a small shop sells today, and where time and money leak.',
    lessons: [
      {
        key: 'g_shop_today', title: 'How a small shop sells today', minutes: 6,
        sections: [
          { p: 'To understand why PocketLink exists, we start with a normal day in a normal shop. Let me tell you a story.' },
          { story: { title: 'Sunita’s saree shop', text: 'Sunita has a saree shop in Navi Peth. Her shop is good, her prices are fair, and her customers love her. Every morning she takes photos of new sarees and posts them in her WhatsApp status. By 11 am her phone starts: “Price?” “Price?” “Is the blue one available?” “Do you have this in red?” She replies one by one, between customers at the counter. Some customers ask and never reply again. Some say “send more photos”. By evening she has sent two hundred photos and made four sales on WhatsApp.' } },
          { p: 'Sunita is not lazy and she is not bad at business. She is selling the only way she knows: one chat at a time. Thousands of shops in Maharashtra sell exactly like this.' },
          { h: 'What this looks like every day', list: [
            'Photos and prices sent one by one, to one customer at a time.',
            'The same question, “price?”, answered fifty times a day.',
            'Orders written in a notebook, or remembered.',
            'Payments checked by looking at UPI screenshots.',
            'Parcels sent by asking a courier boy, with no tracking for the customer.',
            'At night and on Sundays the shop is closed, and so is the selling.',
          ] },
          { say: 'In simple words: the shop owner is the catalogue, the cashier, the order book and the delivery desk, all through one phone.' },
          { try: 'Think of a shop near your home that sells on WhatsApp. Ask yourself: how do they send their products to customers today?' },
        ],
        recap: ['Most small shops sell through WhatsApp chats, one by one', 'The owner answers “price?” all day', 'Orders, payments and parcels are handled by hand'],
        check: { q: 'What is Sunita’s real problem?', options: ['Her sarees are bad', 'She sells one chat at a time, by hand', 'She has no phone', 'Her prices are too high'], answer: 1, why: 'Her products and prices are fine; the way she sells takes all her time.' },
      },
      {
        key: 'g_pain', title: 'Where the time and money leak', minutes: 6,
        sections: [
          { p: 'Now let us count what this way of selling costs. When you understand the cost, you understand the value of PocketLink, and you can explain it honestly.' },
          { h: 'Time', list: [
            'Hours every day sending photos and typing prices.',
            'Writing every order and address by hand.',
            'Calling customers to ask “did you pay?”.',
          ] },
          { h: 'Lost sales', list: [
            'Customers who ask the price and do not wait for the answer.',
            'Customers who see one photo but never see the other hundred products.',
            'Orders that would come at night or on a holiday, when the owner is asleep.',
            'People who find the shop on Instagram but have no easy way to order.',
          ] },
          { h: 'Money', list: [
            'Fake cash-on-delivery orders: the parcel goes out, the buyer refuses it, and the shop pays the courier both ways.',
            'Big marketplaces take a commission on every sale.',
            'A custom website costs a lot and needs someone to build and update it.',
          ] },
          { h: 'Trust', list: [
            'A new customer cannot see the full range, the prices or reviews from other buyers.',
            'There is no record a buyer can trust, like an order message or a tracking page.',
          ] },
          { say: 'Remember this: PocketLink does not change what the shop sells. It changes how easily people can see it, order it and pay for it.' },
        ],
        recap: ['Time lost to photos, prices and notebooks', 'Sales lost to slow replies and closed hours', 'Money lost to fake COD and commissions'],
        check: { q: 'Which of these is a real cost of selling one chat at a time?', options: ['Too many products', 'Customers who ask “price?” and never come back', 'Too many reviews', 'Too much tracking'], answer: 1, why: 'Slow replies lose buyers every day.' },
      },
    ],
  },

  {
    key: 'g_c3', title: 'The idea', blurb: 'PocketLink in one picture, what it is and what it is not.',
    lessons: [
      {
        key: 'g_concept', title: 'PocketLink in one picture', minutes: 7,
        sections: [
          { p: 'Now the idea. I will say it in one line first, then we open it up.' },
          { say: 'PocketLink gives every shop its own online shop on one link. Customers open the link, see everything with the price, order in one tap, and the order comes to the shop’s WhatsApp.' },
          { p: 'Think of the link as the shop’s front door on the internet. The shop puts this one link everywhere: WhatsApp status, Instagram bio, a QR code on the counter. Whoever opens it walks into the shop, any time of day.' },
          { flow: { h: 'What happens when a customer orders', steps: ['Customer opens the shop link', 'Sees every product with photos and price', 'Adds to cart and checks out', 'Pays online or picks cash on delivery', 'Order reaches the owner on WhatsApp and in Manage', 'Owner packs and ships; customer tracks it'] } },
          { h: 'Two sides of PocketLink', list: [
            'The shop page: what customers see. It lives at pocketlink.store/the-shop-name and opens in any browser.',
            'Manage: the owner’s dashboard, at pocketlink.store/the-shop-name/manage, locked with the owner’s PIN. Orders, products, payments, delivery, messages and numbers all live here.',
          ] },
          { compare: { h: 'Sunita’s day, before and after', before: ['Sends 200 photos', 'Answers “price?” 50 times', 'Writes orders in a notebook', 'Checks UPI screenshots', 'Shop closed at night'], after: ['Sends one link', 'Prices are on the page', 'Orders arrive complete on WhatsApp', 'Online payments land in her own account', 'Orders come in at night too'] } },
          { try: 'In the example shop, tap any product, add it to the cart and go to checkout. Stop before placing the order. Notice how the shop never had to send you a photo or a price.' },
        ],
        recap: ['One link = the shop’s online front door', 'Customers order themselves; orders reach WhatsApp', 'Shop page for customers, Manage for the owner'],
        check: { q: 'Where does a new order reach the owner?', options: ['By post', 'On WhatsApp and in Manage', 'Only by email', 'Nowhere until they log in on a computer'], answer: 1, why: 'Every order comes on WhatsApp and is listed in Manage, with a new-order alert.' },
      },
      {
        key: 'g_not', title: 'What PocketLink is, and what it is not', minutes: 5,
        sections: [
          { p: 'People will compare PocketLink with things they already know. Let us be very clear, so you never say anything wrong.' },
          { h: 'PocketLink IS', list: [
            'A ready online shop with its own link and QR code, made for phones.',
            'Orders, payments, delivery, WhatsApp messages and numbers in one place.',
            'One plan with every feature, and 0% commission on sales.',
            'Made for shops, restaurants and service businesses.',
          ] },
          { h: 'PocketLink is NOT', list: [
            'An app to download. Not for the shop, not for its customers. It is a link.',
            'A marketplace that takes a cut of each sale. The money is the shop’s.',
            'A website the owner must design or code. It is ready in minutes.',
            'A replacement for WhatsApp. It works with WhatsApp: orders still come there.',
          ] },
          { note: 'If someone asks for something PocketLink does not do, say so honestly: “That is not there today; I will check with my manager.” Never promise a feature you have not seen.' },
        ],
        recap: ['A link, not an app', 'No commission, ever', 'Works with WhatsApp, not against it'],
        check: { q: 'A customer asks: “Do my buyers need to download your app?” The honest answer:', options: ['Yes', 'No: the shop link opens in any browser', 'Only on Android', 'Only to pay'], answer: 1, why: 'Nobody downloads anything. It is a link.' },
      },
      {
        key: 'g_words', title: 'First words you will hear every day', minutes: 6,
        sections: [
          { p: 'Every trade has its own words. Here are the first ones you will hear in this job, each in plain language. The full glossary is at the end of the guide.' },
          { qa: { h: 'The words', items: [
            ['Shop link', 'The address of the shop page, like pocketlink.store/sunita-sarees. This is what the owner shares.'],
            ['Manage', 'The owner’s dashboard, where every order and setting lives. Locked with a PIN.'],
            ['COD', 'Cash on delivery: the buyer pays the courier or delivery boy when the parcel arrives.'],
            ['Razorpay', 'The payment company the shop connects, so customers can pay online by UPI, card or net banking. The money goes to the shop’s own account.'],
            ['Courier', 'The company that carries the parcel. PocketLink has Delhivery and Shadowfax built in.'],
            ['Coins', 'The small credits that pay for WhatsApp messages PocketLink sends for the shop. 1 Coin = ₹0.50.'],
            ['Plan', `What the shop pays PocketLink: ${inr(PRICE.quarterly)} for 3 months, ${inr(PRICE.halfyearly)} for 6 months or ${inr(PRICE.yearly)} for 12 months.`],
          ] } },
          { try: 'Say each word aloud and explain it in your own language, as if to a shop owner.' },
        ],
        recap: ['Shop link, Manage, COD, Razorpay, courier, Coins, plan', 'Explain each one in one simple line'],
        check: { q: 'What are Coins?', options: ['A discount for buyers', 'Credits that pay for WhatsApp messages PocketLink sends', 'A loyalty card', 'The shop’s earnings'], answer: 1, why: '1 Coin = ₹0.50, used for WhatsApp messages above the free ones.' },
      },
    ],
  },

  {
    key: 'g_c4', title: 'Why shops need it', blurb: 'The reasons owners say yes, by type of business, compared with what they use today.',
    lessons: [
      {
        key: 'g_benefits', title: 'Six reasons a shop owner says yes', minutes: 7,
        sections: [
          { p: 'A shop owner does not buy “software”. They buy a better day and more sales. Here are the six reasons owners choose PocketLink, in their own words.' },
          { h: '1. “I save hours every day”', p: 'No more sending photos and prices one by one. One link shows everything. Customers stop asking “price?” because the price is right there.' },
          { h: '2. “I get orders even when I am busy or closed”', p: 'The shop page works at night, on Sundays and during festivals. Orders wait in Manage and on WhatsApp.' },
          { h: '3. “The money is mine”', p: 'No commission. Online payments go straight into the shop’s own Razorpay account; cash on delivery is theirs.' },
          { h: '4. “I can send parcels anywhere”', p: 'Delhivery and Shadowfax are built in. The owner books, prints the label, and the customer tracks the parcel on a page with the shop’s own name.' },
          { h: '5. “Fewer fake orders”', p: 'Cash-on-delivery buyers get a “Confirm my order” message on WhatsApp. Fake orders show up before the parcel leaves. RTO protection warns about risky orders.' },
          { h: '6. “I look like a big brand”', p: 'The shop’s own name, logo and colours, a verified badge, real reviews from buyers and no PocketLink branding.' },
          { say: `In money terms: from ${FROM} a month, which is about ${PER_DAY} a day. One extra order a day pays for it.` },
          { try: 'Pick the one reason you would care about most if you owned a shop. Practise saying it in one sentence.' },
        ],
        recap: ['Time saved', 'Orders while closed', 'No commission', 'Delivery anywhere', 'Fewer fake orders', 'Looks professional'],
        check: { q: 'Which reason is about money?', options: ['Looks like a big brand', 'No commission: payments go to the shop’s own account', 'Orders at night', 'Real reviews'], answer: 1, why: '0% commission; the shop keeps every rupee of its sales.' },
      },
      {
        key: 'g_types', title: 'Every kind of business, its own reason', minutes: 7,
        sections: [
          { p: 'The same PocketLink helps different businesses in different ways. When you know their world, you speak their language.' },
          { qa: { h: 'Business by business', items: [
            ['Clothing, sarees, footwear', 'Many designs with sizes and colours on one link; parcels to other cities; “N sold” and bestseller badges make buyers trust a design.'],
            ['Sweets, spices, bakeries', 'Festival orders with cash on delivery, repeat customers, offers on WhatsApp to past buyers.'],
            ['Kirana and daily needs', 'Regular customers order from home; the owner’s own delivery boy delivers nearby.'],
            ['Restaurants and cafés', 'A menu link for delivery and takeaway, and table ordering: guests scan a table card, a waiter checks the order, the kitchen gets it dish by dish, the bill is ready at the end.'],
            ['Salons, tailors, classes', 'A service page with prices; customers send an enquiry or booking on WhatsApp.'],
            ['Mobiles, electronics, jewellery', 'Clear photos, specifications and prices build trust for costly items; online payment and tracked delivery.'],
          ] } },
          { note: 'The best fit of all: a shop that already sells on WhatsApp and sends photos one by one. They feel the benefit on the first day.' },
          { try: 'Open pocketlink.store/demo/glowup, the example for services. Compare it with the clothing example. What is different?' },
        ],
        recap: ['Clothing: designs, sizes, parcels', 'Food: festivals and repeat buyers', 'Restaurants: menu and table ordering', 'Services: prices and bookings'],
        check: { q: 'What does a restaurant get that a saree shop does not use?', options: ['A shop link', 'Table ordering with a kitchen screen', 'WhatsApp orders', 'Online payments'], answer: 1, why: 'Restaurants get table cards, a kitchen screen and table bills.' },
      },
      {
        key: 'g_alternatives', title: 'Compared with what they use today', minutes: 6,
        sections: [
          { p: 'Every owner already uses something. Never attack it. Show how PocketLink fits in, or does more.' },
          { qa: { h: 'What they use, and what to say', items: [
            ['Only WhatsApp chats', 'Keep WhatsApp. PocketLink sends the orders there, but customers see everything themselves, so no more photos one by one.'],
            ['An Instagram page', 'Instagram brings people. PocketLink turns them into orders. The link goes in the bio.'],
            ['A big marketplace', 'Marketplaces take a commission and the customer belongs to them. With PocketLink there is no commission and the customer list is the shop’s own.'],
            ['A custom website', 'A website costs a lot and needs a developer for every change. PocketLink is ready in minutes and the owner changes everything from their phone.'],
            ['Nothing yet', 'Start simple: ten products, the link in the WhatsApp status, and the first orders.'],
          ] } },
          { say: 'Your line: “Keep what works for you. PocketLink makes it easier to see, order and pay.”' },
        ],
        recap: ['Never attack what they use', 'Show how PocketLink fits in', 'No commission; the customer list is theirs'],
        check: { q: 'An owner says: “I already have Instagram.” Best answer:', options: ['Instagram is useless', 'Instagram brings people; PocketLink turns them into orders. Put the link in your bio.', 'Delete Instagram', 'You do not need us then'], answer: 1, why: 'They work together.' },
      },
    ],
  },
];
