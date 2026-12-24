// PocketLink Guide, chapters 10-12: restaurants, services and the
// Marketplace; price, Coins and the plan; putting it all together (explaining
// it, the questions owners ask, the glossary). Facts follow pricingCopy.js /
// planLimits.js. See guideContent.js for the section types.
import { PRICE } from '../utils/planLimits.js';
import { FREE_ORDER_MESSAGES, COIN_PACKS } from '../utils/pricingCopy.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
// 2026-12: three packages, no monthly plan.
const PACKS = `${inr(PRICE.quarterly)} for 3 months, ${inr(PRICE.halfyearly)} for 6 months or ${inr(PRICE.yearly)} for 12 months`;
const FROM = inr(Math.round(PRICE.yearly / 12));
const PER_DAY = inr(Math.round(PRICE.yearly / 12 / 30));
const FIRST_PACK = COIN_PACKS[0]?.price || '';

export const CHAPTERS_MORE = [
  {
    key: 'g_c10', title: 'Restaurants, services and the Marketplace', blurb: 'Special kinds of business, and where buyers discover many shops.',
    lessons: [
      {
        key: 'g_restaurants', title: 'Restaurants and cafés', minutes: 8,
        sections: [
          { p: 'Restaurants work differently from shops: people eat at a table, the kitchen cooks, and the bill comes at the end. PocketLink has a full system for this.' },
          { h: 'The menu link', list: [
            'The restaurant’s page shows the menu as a list, with veg and non-veg marks.',
            'Buyers choose how they order: Dine-in, Takeaway (pay at the counter, no address) or Delivery.',
          ] },
          { flow: { h: 'Ordering at the table', steps: ['Guest scans the table card (QR or NFC tap)', 'Menu opens for that table', 'Guest orders from the phone, and can still change it', 'A waiter checks the order on their own phone', 'Every dish becomes its own card (or paper slip) in the kitchen', 'Kitchen marks a dish ready, and the waiter’s phone rings', 'Guest pays from the phone or at the counter', 'Bill is sent on WhatsApp'] } },
          { h: 'What the restaurant runs', list: [
            'Tables in Manage: every table, what it ordered, what is unpaid.',
            'The waiter page on each waiter’s phone, opened with that waiter’s own PIN: check orders, serve, take the bill. No sales numbers.',
            'The kitchen screen on a tablet or TV, opened with a kitchen PIN. One card per dish; paper slips if they have a printer.',
            'A small place without a waiter can switch the check off: the guest then gets a minute to undo.',
            'Table cards: each table’s link has a secret code, so nobody can order from home.',
            'Payment online (the restaurant’s own Razorpay) or at the counter by cash, UPI or card.',
            'On the table page: buttons for a Google review and the Instagram page.',
          ] },
          { try: 'Open pocketlink.store/swad-demo, the demo restaurant, and choose Takeaway. Notice that no address is asked.' },
        ],
        recap: ['Menu with veg/non-veg; dine-in, takeaway, delivery', 'Table cards → waiter’s check → kitchen, dish by dish → bill', 'Pay from the phone or at the counter'],
        check: { q: 'Why does each table link have a secret code?', options: ['For decoration', 'So nobody can order from home', 'To charge more', 'For the courier'], answer: 1, why: 'Only someone at the table can order for it.' },
      },
      {
        key: 'g_services', title: 'Salons, tailors, classes and other services', minutes: 5,
        sections: [
          { p: 'A salon does not ship parcels. It sells time and skill. PocketLink has a service page for these businesses.' },
          { list: [
            'The page shows services with prices, like a price list: “Haircut ₹200, Facial ₹600”.',
            'Customers send an enquiry or a booking request on WhatsApp.',
            'In Manage, enquiries come in like orders, and the owner replies to each.',
          ] },
          { try: 'Open pocketlink.store/demo/glowup and send yourself an enquiry.' },
        ],
        recap: ['A price list customers can open', 'Enquiries and bookings on WhatsApp', 'Reply to every enquiry from Manage'],
        check: { q: 'What does a service business receive instead of parcels to ship?', options: ['Nothing', 'Enquiries and bookings', 'Couriers', 'Refunds'], answer: 1, why: 'Services work through enquiries and bookings.' },
      },
      {
        key: 'g_marketplace', title: 'The PocketLink Marketplace', minutes: 4,
        sections: [
          { p: 'Besides its own link, a shop can be found by new buyers on the PocketLink Marketplace.' },
          { list: [
            'pocketlink.store/marketplace lists PocketLink shops, so buyers can discover shops they did not know.',
            'A shop needs a WhatsApp number to be listed.',
            'Featured Store, an optional ₹299 a month: a featured badge, priority listing and festival promotions.',
          ] },
          { say: 'The Marketplace is extra reach. The shop’s own link stays the main way it sells.' },
        ],
        recap: ['Marketplace = discovery of many shops', 'Featured Store is optional, ₹299 a month'],
        check: { q: 'Is Featured Store needed for the shop to work?', options: ['Yes, always', 'No, it is an optional boost inside the Marketplace', 'Only for restaurants', 'Only in December'], answer: 1, why: 'The plan works fully without it.' },
      },
    ],
  },

  {
    key: 'g_c11', title: 'Price, plan and Coins', blurb: 'One plan with everything, Coins with examples, renewing and cancelling.',
    lessons: [
      {
        key: 'g_price', title: 'One plan, everything inside', minutes: 6,
        sections: [
          { p: 'Price is simple at PocketLink, and simple is easy to trust. Learn it by heart.' },
          { say: `One plan, every feature: ${PACKS}. GST included.` },
          { list: [
            `6 and 12 months both come to ${FROM} a month; 3 months is ${inr(Math.round(PRICE.quarterly / 3))} a month.`,
            'No tiers, no feature locks, no setup fee, no contract.',
            '0% commission on sales.',
            `${FREE_ORDER_MESSAGES} free WhatsApp order confirmations every month.`,
            'Every new feature comes at no extra cost.',
            'Optional: Featured Store at ₹299 a month.',
          ] },
          { h: 'Make the price feel real', p: `From ${FROM} a month, which is about ${PER_DAY} a day. If PocketLink brings one extra order a day, it has paid for itself.` },
          { note: 'Only the prices on pocketlink.store/plans. Any offer or trial is the manager’s rule (see FAQ & help); never make up a discount.' },
        ],
        recap: [`${PACKS}`, 'Everything included, 0% commission', `About ${PER_DAY} a day`],
        check: { q: 'How many plans does PocketLink have?', options: ['Three tiers', 'One plan with every feature (monthly or yearly)', 'Five', 'It depends on the city'], answer: 1, why: 'One plan; the only choice is monthly or yearly.' },
      },
      {
        key: 'g_coins', title: 'Coins, explained with examples', minutes: 6,
        sections: [
          { p: 'Coins confuse people at first. Let us use simple examples.' },
          { qa: { h: 'The prices', items: [
            ['1 Coin', '₹0.50'],
            ['Order confirmation', `Free for the first ${FREE_ORDER_MESSAGES} a month, then 1 Coin`],
            ['Shipping update', '1 Coin'],
            ['Cart reminder or offer', '3 Coins'],
          ] } },
          { story: { title: 'An example month', text: `A shop gets 300 COD orders. All 300 confirmations are free (under ${FREE_ORDER_MESSAGES}). It ships 200 parcels with 3 updates each: 600 Coins, which is ₹300. It sends 100 cart reminders: 300 Coins, ₹150. The whole month of WhatsApp messages costs ₹450.` } },
          { list: [
            `Coins are bought in Manage → WhatsApp${FIRST_PACK ? `, in packs from ${FIRST_PACK}` : ''}, with bonus Coins on bigger packs.`,
            'Coins never expire.',
            'A message that cannot be sent gives its Coins back.',
            'Each automatic message can be turned on or off.',
          ] },
        ],
        recap: ['1 Coin = ₹0.50', `${FREE_ORDER_MESSAGES} free confirmations a month`, 'Updates 1 Coin; reminders and offers 3', 'Never expire; refunded if not sent'],
        check: { q: '100 shipping updates cost:', options: ['₹10', '100 Coins = ₹50', '300 Coins', 'Nothing'], answer: 1, why: '1 Coin each, and 1 Coin = ₹0.50.' },
      },
      {
        key: 'g_cancel', title: 'Renewing, cancelling, and what happens after', minutes: 4,
        sections: [
          { p: 'Owners often ask “what if I want to stop?”. A clear, honest answer builds trust.' },
          { list: [
            'The plan renews by itself, so the shop never stops by accident.',
            'The owner can cancel any time. No lock-in, no cancelling fee.',
            'After the plan ends, the page stays online, but the paid features stop and the PocketLink badge comes back.',
            'Paying again brings everything back.',
          ] },
          { say: 'Your line: “No contract. If it does not work for you, you can stop any time.” People say yes more easily when they know they can leave.' },
        ],
        recap: ['Renews by itself', 'Cancel any time, no fee', 'Page stays online; paid features stop'],
        check: { q: 'What happens to the page when the plan ends?', options: ['It is deleted', 'It stays online; paid features stop', 'It is sold', 'It moves to the Marketplace'], answer: 1, why: 'Nothing is lost; paying again brings everything back.' },
      },
    ],
  },

  {
    key: 'g_c12', title: 'Putting it together', blurb: 'Explaining PocketLink in your own words, the questions owners ask, and every word in one place.',
    lessons: [
      {
        key: 'g_explain', title: 'Explaining PocketLink in your own words', minutes: 7,
        sections: [
          { p: 'You now know PocketLink better than most shop owners ever will. The last skill is to explain it simply. Here is a ladder: start short, go longer only when they ask.' },
          { h: 'In one breath (5 seconds)', p: '“PocketLink gives your shop its own online page. Customers see everything with the price and order in one tap, and the order comes to your WhatsApp.”' },
          { h: 'In 30 seconds', p: `“Today you send photos and prices one by one. With PocketLink you share one link. Customers see every product, order themselves, and pay online or cash on delivery. Orders come to your WhatsApp, delivery is built in, and there is no commission. It starts from ${FROM} a month, about ${PER_DAY} a day.”` },
          { h: 'In 2 minutes', how: [
            'Ask how they sell today, and listen.',
            'Show the example shop for their trade.',
            'Connect their problem to one feature (photos → one link; fake COD → confirm message; parcels → couriers).',
            'Say the price simply, and that they can cancel any time.',
            'Offer to make their shop together, now.',
          ] },
          { h: 'Always honest', list: ['Promise what PocketLink does, never results like “100 orders”.', 'If you do not know, say “I will check and tell you today”, and do it.', 'Only the prices on pocketlink.store/plans.'] },
          { try: 'Explain PocketLink in one breath to a friend or family member today. If they understand it, you understand it.' },
        ],
        recap: ['One breath, 30 seconds, 2 minutes', 'Connect their problem to one feature', 'Honest, always'],
        check: { q: 'What do you do first in the 2-minute explanation?', options: ['Say the price', 'Ask how they sell today, and listen', 'Read every feature', 'Ask for payment'], answer: 1, why: 'Their answer tells you which feature matters to them.' },
      },
      {
        key: 'g_questions', title: 'The 20 questions shop owners ask', minutes: 9,
        sections: [
          { p: 'These are the questions you will hear again and again, with short, true answers. Read them aloud.' },
          { qa: { h: 'Questions and answers', items: [
            ['How much does it cost?', `${PACKS}. GST included. No setup fee.`],
            ['Are there different plans?', 'No. One plan with every feature.'],
            ['Do you take a commission?', 'Never. 0%.'],
            ['Where does online money go?', 'Straight into your own Razorpay account.'],
            ['Do my customers need an app?', 'No. The link opens in any browser.'],
            ['How do I get orders?', 'On WhatsApp and in Manage, with a new-order alert.'],
            ['How many products can I add?', 'Unlimited, with sizes, colours and stock counts.'],
            ['Will it show your brand?', 'No. Your own name and logo, with a verified badge.'],
            ['Can I take cash on delivery?', 'Yes, and buyers confirm the order on WhatsApp first.'],
            ['Can you deliver outside the city?', 'Yes: Delhivery and Shadowfax are built in, with tracking.'],
            ['What about fake COD orders?', 'The “Confirm my order” message and RTO protection catch most before shipping.'],
            ['What are Coins?', `Credits for WhatsApp messages: 1 Coin = ₹0.50; ${FREE_ORDER_MESSAGES} confirmations a month are free.`],
            ['Can you run ads for me?', 'Yes, Facebook and Instagram, and nothing spends until you approve.'],
            ['Can I see my profit?', 'Yes, real profit per order and product, and statements for your accountant.'],
            ['I am not good with technology.', 'We set it up together. If you can use WhatsApp, you can use PocketLink.'],
            ['I already sell on WhatsApp.', 'Keep it. Orders still come there, without sending photos one by one.'],
            ['Can I cancel?', 'Any time. The page stays online; paid features stop.'],
            ['How do I pay?', 'At pocketlink.store/plans by UPI, card or net banking, with a GST invoice.'],
            ['Does it work for restaurants?', 'Yes: menu, table ordering, kitchen screen and bills.'],
            ['Is there a free trial or discount?', 'That is your manager’s rule: check FAQ & help. Never make one up.'],
          ] } },
        ],
        recap: ['Short, true answers', 'Never invent an offer', 'Check FAQ & help when unsure'],
        check: { q: '“Is there a discount?” What do you do?', options: ['Give 20% off', 'Follow your manager’s rule in FAQ & help; never make one up', 'Say yes and decide later', 'Ignore it'], answer: 1, why: 'Only allowed offers, ever.' },
      },
      {
        key: 'g_glossary', title: 'Glossary: every word in one place', minutes: 6,
        sections: [
          { p: 'Keep this page for when a word slips your mind.' },
          { qa: { h: 'A to Z', items: [
            ['Abandoned cart', 'Products added to the cart but not ordered.'],
            ['AWB', 'The courier’s tracking number for a parcel.'],
            ['Bestseller / “N sold”', 'Badges counted from the shop’s real orders.'],
            ['Category', 'A group of products, like “Sarees” or “Sweets”.'],
            ['COD', 'Cash on delivery.'],
            ['COD fee', 'A small extra charge a shop may add for cash on delivery.'],
            ['COD money', 'Cash a courier collected for the shop and still has to pay.'],
            ['Coins', 'Credits for WhatsApp messages; 1 Coin = ₹0.50.'],
            ['Coupon', 'A code for a discount, like “DIWALI10”.'],
            ['Featured Store', 'An optional ₹299 a month boost in the Marketplace.'],
            ['GST invoice', 'The tax bill the shop gets when it pays for the plan.'],
            ['Hisaab', 'The shop’s accounts: sales statements and expenses.'],
            ['Kitchen screen', 'The restaurant screen where every dish to cook appears as its own card.'],
            ['Label', 'The sticker with the address and AWB, printed for the courier.'],
            ['Manage', 'The owner’s dashboard, locked with a PIN.'],
            ['Marketplace', 'pocketlink.store/marketplace, where buyers discover many shops.'],
            ['Meta Pixel', 'A small Facebook code that helps ads find buyers.'],
            ['Payment link', 'A link with an amount that the owner sends a buyer to pay.'],
            ['PIN', 'The owner’s secret number to open Manage.'],
            ['Plan', `The PocketLink subscription: ${PACKS}.`],
            ['QR poster', 'A printed “Scan to order on WhatsApp” poster for the counter.'],
            ['Razorpay', 'The payment company the shop connects for online payments.'],
            ['Real profit', 'What the shop keeps after product cost, packaging, courier and ads.'],
            ['RTO', 'A parcel that returns to the shop unsold.'],
            ['Shop link', 'pocketlink.store/the-shop-name: the shop’s address online.'],
            ['Sign-up link', 'Your own link that credits a new shop to you.'],
            ['Stock', 'How many pieces are left; counted down with each order.'],
            ['Table card', 'A restaurant table’s QR or NFC card that opens its menu.'],
            ['UPI', 'Paying from a bank app like GPay, PhonePe or Paytm.'],
            ['Variant', 'A choice of a product, like a size or colour.'],
            ['Verified badge', 'The tick paying shops carry.'],
          ] } },
        ],
        recap: ['Come back here whenever a word slips'],
        check: { q: 'What is an AWB?', options: ['A discount', 'The courier’s tracking number', 'A payment', 'A product'], answer: 1, why: 'It is printed on the label.' },
      },
    ],
  },
];
