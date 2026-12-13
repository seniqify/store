// PocketLink Guide, chapters 5-9: the buyer's side, getting a shop started,
// and Manage tool by tool (running, growing, the numbers). Facts follow
// pricingCopy.js / planLimits.js and the live app. See guideContent.js for the
// section types.
import { PRICE } from '../utils/planLimits.js';
import { FREE_ORDER_MESSAGES } from '../utils/pricingCopy.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
// 2026-12: three packages, no monthly plan.
const PACKS = `${inr(PRICE.quarterly)} for 3 months, ${inr(PRICE.halfyearly)} for 6 months or ${inr(PRICE.yearly)} for 12 months`;

export const CHAPTERS_PRODUCT = [
  {
    key: 'g_c5', title: 'What the buyer sees', blurb: 'A walk through a shop page, the checkout, and what happens after an order.',
    lessons: [
      {
        key: 'g_tour_shop', title: 'Walk through a shop page', minutes: 7,
        sections: [
          { p: 'Let us become a customer for a few minutes. Open the example shop on your phone and follow me, part by part.' },
          { shot: 'shop', h: 'A real shop page', caption: 'pocketlink.store/demo/aanyaboutique: the example you can show any clothing shop.' },
          { h: 'From top to bottom', list: [
            'The shop’s name, logo and colours, with a verified badge for paying shops. No PocketLink branding.',
            'Categories (Sarees, Kurtis, Dupattas...) and a search box.',
            'Products with photos and prices. Badges like “Bestseller” and “12 sold” are real, from the shop’s own orders.',
            'Stock: “Only 3 left” or “Sold out”, counted down by itself with every order.',
            'Offers: a sale price, or “Buy 1, get 1 free” style offers the owner turns on.',
            'Reviews from buyers who really ordered.',
          ] },
          { h: 'A product page', list: [
            'Several photos, the price, and choices like size and colour (a choice can have its own price).',
            'A description, and “Add to cart”.',
            'A share button: the customer can send that exact product to a friend.',
          ] },
          { try: 'Search for a product in the example shop, open it, change the size or colour, and share it to yourself on WhatsApp.' },
        ],
        recap: ['Shop’s own brand with a verified badge', 'Categories, search, real badges, stock', 'Product pages with sizes, colours and sharing'],
        check: { q: 'Where do the “12 sold” badges come from?', options: ['They are made up', 'The shop’s own real orders', 'PocketLink adds them for everyone', 'The courier'], answer: 1, why: 'Badges are real: counted from the shop’s own orders.' },
      },
      {
        key: 'g_tour_checkout', title: 'The cart and checkout', minutes: 6,
        sections: [
          { p: 'The checkout is where a customer becomes a buyer. PocketLink keeps it short so people do not give up halfway.' },
          { flow: { h: 'The checkout, step by step', steps: ['Cart: change quantity or remove', 'Name, WhatsApp number and address (filled in for returning buyers)', 'Delivery charge and any cash-on-delivery fee shown clearly', 'Coupon code, if the shop has one', 'Pay online, or choose cash on delivery', 'Place the order'] } },
          { h: 'Things that make buyers trust it', list: [
            'The total stays visible at the bottom while they fill in the form.',
            'Returning buyers do not type everything again.',
            'Online payment is Razorpay’s secure page: UPI, card or net banking.',
            'A box (unticked) lets the buyer agree to receive offers on WhatsApp. Only buyers who tick it get offers.',
          ] },
          { note: 'The shop decides: cash on delivery on or off, a COD fee, delivery charges, and even a small discount for paying online.' },
        ],
        recap: ['Short checkout; total always visible', 'Returning buyers are filled in', 'Online by Razorpay, or cash on delivery', 'Offers only to buyers who agree'],
        check: { q: 'Who receives offer messages on WhatsApp?', options: ['Every buyer', 'Only buyers who ticked the box at checkout', 'Nobody', 'Everyone in the city'], answer: 1, why: 'The box is unticked; only buyers who agree receive offers.' },
      },
      {
        key: 'g_tour_after', title: 'After the order: messages, tracking, reviews', minutes: 6,
        sections: [
          { p: 'The buyer pressed “Place order”. What happens next is what makes them order again.' },
          { flow: { h: 'After the order', steps: ['Order reaches the owner on WhatsApp and in Manage', 'COD buyer gets “Confirm my order” on WhatsApp', 'Owner books the courier and prints the label', 'Buyer gets shipping updates and a tracking page with the shop’s name', 'Delivered', 'Owner asks for a review'] } },
          { h: 'Why each step matters', list: [
            '“Confirm my order” catches fake or careless COD orders before the parcel ships.',
            'Shipping updates (shipped, out for delivery, delivery failed, delivered) stop the “where is my parcel?” calls.',
            'The tracking page carries the shop’s name and logo, so the shop looks professional.',
            'A review from a real buyer helps the next buyer decide.',
          ] },
          { try: 'In the example shop, place a test order with your own WhatsApp number and see the order message arrive.' },
        ],
        recap: ['Order on WhatsApp and in Manage', 'COD confirmation, shipping updates, tracking page', 'Reviews from real buyers'],
        check: { q: 'What stops “where is my parcel?” calls?', options: ['Nothing', 'Shipping updates on WhatsApp and the tracking page', 'Calling every buyer', 'A longer checkout'], answer: 1, why: 'Buyers see where the parcel is without calling.' },
      },
    ],
  },

  {
    key: 'g_c6', title: 'Getting a shop started', blurb: 'Sign-up, products, sharing the link, and paying for the plan.',
    lessons: [
      {
        key: 'g_signup', title: 'Sign-up in four steps', minutes: 6,
        sections: [
          { p: 'Now we switch sides. We are the shop owner. Making a shop takes a few minutes, and you will often do it together with the owner, on their phone.' },
          { flow: { h: 'From nothing to a live shop', steps: ['pocketlink.store/start (open your own sign-up link instead)', 'WhatsApp number + the code that comes on WhatsApp', 'Type of business', 'Shop details: name, WhatsApp, address', 'First items', 'Launch: the shop link is live'] } },
          { h: 'Good to know', list: [
            'Your own sign-up link (in My account) fills in your code, so the shop is credited to you when it pays.',
            'The owner types the WhatsApp code themselves. Never ask for it.',
            'The shop name becomes the link: pocketlink.store/the-shop-name. Short and simple is best.',
            'After launch, the owner sets a PIN for Manage. Only people with the PIN can open the dashboard.',
          ] },
          { try: 'Open pocketlink.store/start and read the first screen. Do not finish: just see what an owner sees.' },
        ],
        recap: ['Start with your own sign-up link', 'WhatsApp code typed by the owner', 'Type, details, items, launch', 'A PIN protects Manage'],
        check: { q: 'Why open your own sign-up link instead of pocketlink.store/start?', options: ['It is faster', 'It records that you brought the shop, so the win is yours when it pays', 'It is cheaper', 'No reason'], answer: 1, why: 'Your link carries your code.' },
      },
      {
        key: 'g_products', title: 'Adding products the right way', minutes: 7,
        sections: [
          { p: 'Products are the heart of the shop. Good products bring orders; bad photos and missing prices bring questions.' },
          { h: 'A good product has', list: [
            'A clear name: “Kanjivaram silk saree, maroon”, not “Saree 12”.',
            'Real photos in daylight, on a plain background, more than one angle.',
            'The price, and the old price if it is on sale.',
            'Choices: sizes and colours (with their own price if it differs), and the stock count.',
            'A short description: fabric, size chart, care, what is in the box.',
            'The weight when packed, if the shop sends parcels (couriers charge by weight).',
          ] },
          { h: 'Helpful tools', list: [
            'AI auto-fill: type the product name (and add a photo) and PocketLink suggests the category, choices and details.',
            'Stock counts go down by themselves with each order, and show “Only N left” or “Sold out”.',
            'Categories keep a big range easy to browse.',
          ] },
          { say: 'Ten products is the minimum to start. Thirty sells far better. Real photos always beat pictures from the internet.' },
        ],
        recap: ['Clear names, real photos, prices', 'Sizes and colours with stock', 'Weight for parcels', 'AI auto-fill helps'],
        check: { q: 'Which product name is better?', options: ['Saree 12', 'Kanjivaram silk saree, maroon', 'New item', 'Product'], answer: 1, why: 'A clear name answers the buyer’s first question.' },
      },
      {
        key: 'g_share', title: 'Sharing the link: QR poster, status, bio', minutes: 5,
        sections: [
          { p: 'A shop nobody visits sells nothing. The link must go everywhere the shop already talks to customers.' },
          { h: 'Where the link goes', list: [
            'WhatsApp status, the same day the shop goes live.',
            'Every WhatsApp reply: “See everything here: [link]”.',
            'The Instagram and Facebook bio.',
            'A printed “Scan to order on WhatsApp” QR poster at the counter (PocketLink makes the poster).',
            'The shop’s visiting card and bills.',
          ] },
          { h: 'Share a product or a category', p: 'Every product and category has its own link. Sharing “Sarees under ₹2,000” as a link works better than the whole shop for one customer.' },
          { try: 'In the example shop, copy the link of one category and send it to yourself.' },
        ],
        recap: ['Status, replies, bios, QR at the counter', 'Product and category links for one customer'],
        check: { q: 'Where should the QR poster go?', options: ['In a drawer', 'At the counter, where walk-in customers see it', 'Nowhere', 'Only on the website'], answer: 1, why: 'Walk-in buyers scan it and can order later from home.' },
      },
      {
        key: 'g_plan', title: 'Paying for the plan', minutes: 5,
        sections: [
          { p: 'When the owner is ready, they pay for the plan themselves, on their own phone. You guide; you never touch the money.' },
          { flow: { h: 'Paying', steps: ['pocketlink.store/plans', 'Monthly or yearly', 'WhatsApp number + code (typed by the owner)', 'Pay by UPI, card or net banking', 'Plan starts at once, with a GST invoice'] } },
          { list: [
            `${PACKS}. GST included.`,
            'When the payment succeeds, the CRM marks your lead Won by itself.',
            'Never take cash or money to your own UPI for the plan.',
          ] },
        ],
        recap: ['pocketlink.store/plans only', 'UPI, card or net banking; GST invoice', 'Never cash, never your UPI'],
        check: { q: 'How does a shop pay for PocketLink?', options: ['Cash to you', 'At pocketlink.store/plans by UPI, card or net banking', 'To your UPI', 'A cheque to the manager'], answer: 1, why: 'Safe, instant, and with a GST invoice.' },
      },
    ],
  },

  {
    key: 'g_c7', title: 'Manage: running the shop', blurb: 'The owner’s dashboard: orders, payments and delivery.',
    lessons: [
      {
        key: 'g_manage_tour', title: 'Manage: the owner’s dashboard', minutes: 6,
        sections: [
          { p: 'Manage is where the owner runs the shop. It opens at pocketlink.store/the-shop-name/manage, on the phone or a computer, after the PIN.' },
          { qa: { h: 'The four groups in the menu', items: [
            ['Run', 'Home, Orders, Payments, Products, Delivery (and Tables for restaurants).'],
            ['Grow', 'WhatsApp, Customers, Reviews, Offers, Ads, Abandoned carts.'],
            ['Understand', 'Stats, AI insights, Assistant.'],
            ['Set up', 'Settings: shop details, delivery, payments and the plan.'],
          ] } },
          { h: 'Home', p: 'Today at a glance: new orders, what needs action, sales, and a sound and banner when a new order arrives.' },
          { say: 'When you explain Manage, follow the owner’s day: an order comes in, they get paid, they ship it, they grow. That is the order of the menu too.' },
        ],
        recap: ['Run, Grow, Understand, Set up', 'Home shows today and new-order alerts', 'Locked with the owner’s PIN'],
        check: { q: 'Which group holds Orders and Delivery?', options: ['Grow', 'Run', 'Understand', 'Set up'], answer: 1, why: 'Run is the daily work: orders, payments, products, delivery.' },
      },
      {
        key: 'g_orders', title: 'Orders, from new to delivered', minutes: 6,
        sections: [
          { p: 'Every order has a journey. Manage shows exactly where each one is.' },
          { flow: { h: 'An order’s journey', steps: ['New', 'Confirmed by the buyer (COD)', 'Packed', 'Shipped', 'Delivered'] } },
          { h: 'What the owner can do with an order', list: [
            'See everything: items, choices, address, payment and total.',
            'Message the buyer on WhatsApp in one tap.',
            '“Request payment”: send the buyer the right payment details for that order.',
            'Book a courier, print the label, or mark it delivered by their own delivery boy.',
            'Search and filter; every order is kept, however many there are.',
          ] },
          { note: 'A COD order whose buyer has not confirmed is worth a quick call before shipping. That one call saves a wasted parcel.' },
        ],
        recap: ['New → confirmed → packed → shipped → delivered', 'WhatsApp the buyer, request payment, book a courier', 'Every order kept and searchable'],
        check: { q: 'What helps collect money for an order?', options: ['Nothing', '“Request payment” sends the buyer the payment details', 'Waiting', 'A new shop'], answer: 1, why: 'It sends the right details for that order’s payment mode.' },
      },
      {
        key: 'g_payments', title: 'Payments: online, UPI, cash on delivery, links', minutes: 6,
        sections: [
          { p: 'Money is the part owners worry about most. Explain it slowly and simply.' },
          { qa: { h: 'Ways a buyer can pay', items: [
            ['Online (Razorpay)', 'The shop connects its own Razorpay account once. Buyers pay by UPI, card or net banking; the money goes straight to the shop. PocketLink takes no commission.'],
            ['UPI to the shop', 'The buyer pays from any UPI app to the shop’s own UPI id.'],
            ['Cash on delivery', 'The buyer pays when the parcel arrives. The shop can add a small COD fee and confirm orders on WhatsApp first.'],
            ['Payment link', 'For a custom order or a balance: the owner makes a link with the amount and sends it on WhatsApp.'],
          ] } },
          { h: 'In Manage → Payments', list: [
            'Every payment received, and what is still to come.',
            'COD money: what each courier still owes the shop.',
            'Lost to returns: what parcels that came back cost the shop.',
          ] },
          { say: 'Your line: “Online money comes straight to your own account. We never hold it, and we never take a cut.”' },
        ],
        recap: ['Own Razorpay, UPI, COD, payment links', 'Money straight to the shop; 0% commission', 'COD money and returns tracked'],
        check: { q: 'An owner asks: “Do you keep my online payments for a few days?” Answer:', options: ['Yes, for a week', 'No: they go straight to your own Razorpay account', 'Only on Sundays', 'Only for COD'], answer: 1, why: 'PocketLink never holds the shop’s money.' },
      },
      {
        key: 'g_delivery', title: 'Delivery: couriers, labels, tracking, RTO and COD money', minutes: 8,
        sections: [
          { p: 'Delivery used to mean calling a courier boy and hoping. In PocketLink it is a few taps.' },
          { flow: { h: 'Shipping an order', steps: ['Open the order', 'Book courier: see the rate for Delhivery and Shadowfax, pick one', 'Print the label and stick it on the parcel', 'Courier picks it up', 'Buyer gets updates and tracks it'] } },
          { h: 'The choices', list: [
            'Delhivery and Shadowfax, chosen per order.',
            'The shop’s own delivery boy: mark it delivered and note the delivery cost.',
            'India Post: a bulk-booking sheet to upload to India Post.',
          ] },
          { h: 'Protection and money', list: [
            'RTO protection: before shipping, risky COD orders (from the shop’s own history) are flagged, so the owner can confirm first. RTO means the parcel returns to the shop unsold.',
            'Automatic shipping updates on WhatsApp: shipped, out for delivery, delivery failed, delivered.',
            'COD money: what each courier has collected and still owes.',
          ] },
          { say: 'Couriers charge by weight. That is why products should have their packed weight saved.' },
        ],
        recap: ['Delhivery or Shadowfax per order; own delivery; India Post sheet', 'Label, pickup, tracking with updates', 'RTO protection and COD money'],
        check: { q: 'What does RTO mean?', options: ['A tax', 'A parcel that returns to the shop unsold', 'A courier name', 'A discount'], answer: 1, why: 'RTO protection flags risky COD orders before they ship.' },
      },
    ],
  },

  {
    key: 'g_c8', title: 'Manage: growing the shop', blurb: 'WhatsApp and Coins, customers and reviews, offers and carts, ads.',
    lessons: [
      {
        key: 'g_whatsapp', title: 'WhatsApp on autopilot, and Coins', minutes: 7,
        sections: [
          { p: 'PocketLink sends useful WhatsApp messages for the shop, so the owner does not have to type them. Here is what goes out, and how it is paid.' },
          { qa: { h: 'The automatic messages', items: [
            ['Order confirmation', '“Confirm my order” to cash-on-delivery buyers. The plan includes ' + FREE_ORDER_MESSAGES + ' free every month.'],
            ['Shipping updates', 'Shipped, out for delivery, delivery failed, delivered.'],
            ['Cart reminders', 'To buyers who added to the cart but did not order.'],
            ['Offers', 'To past buyers who agreed to receive offers.'],
            ['Review requests', 'After delivery, asking for a review.'],
          ] } },
          { h: 'Coins', list: [
            '1 Coin = ₹0.50.',
            `After the ${FREE_ORDER_MESSAGES} free confirmations, a confirmation or a shipping update costs 1 Coin; a cart reminder or an offer costs 3 Coins.`,
            'Coins are added in Manage → WhatsApp, in packs with bonus Coins. They never expire.',
            'A message that cannot be sent gives its Coins back.',
          ] },
          { note: 'Messages in English, and Marathi for cart reminders and offers.' },
        ],
        recap: [`${FREE_ORDER_MESSAGES} free confirmations a month`, 'Updates, reminders, offers, review requests', '1 Coin = ₹0.50; never expire; refunded if not sent'],
        check: { q: 'A cart reminder costs:', options: ['Nothing', '1 Coin', '3 Coins', '₹10'], answer: 2, why: 'Cart reminders and offers are 3 Coins; confirmations and updates are 1.' },
      },
      {
        key: 'g_customers_reviews', title: 'Customers and reviews', minutes: 5,
        sections: [
          { p: 'A shop grows on repeat customers and on trust. Two tools help.' },
          { h: 'Customers', list: [
            'Everyone who ever ordered, with their orders, in one list.',
            'Download it as a spreadsheet. The list is the shop’s own, not PocketLink’s.',
          ] },
          { h: 'Reviews', list: [
            'Reviews come only from buyers who really ordered, so they are trusted.',
            'Manage → Reviews lists delivered orders to ask, one tap each, or all at once. It can also ask by itself after delivery.',
            'The owner can reply to a review.',
          ] },
          { say: 'Ask every happy buyer for a review in the first week. Ten real reviews change how new buyers see the shop.' },
        ],
        recap: ['Customer list with download; it is theirs', 'Reviews from real orders only', 'Ask after delivery, by hand or automatically'],
        check: { q: 'Who can leave a review?', options: ['Anyone', 'Only buyers who really ordered', 'Only the owner', 'Nobody'], answer: 1, why: 'Reviews are tied to real orders.' },
      },
      {
        key: 'g_offers_carts', title: 'Offers, coupons and abandoned carts', minutes: 6,
        sections: [
          { p: 'Offers bring buyers back; cart reminders rescue sales that almost happened.' },
          { h: 'Offers', list: [
            'Coupon codes: a percent or an amount off, with an end date.',
            '“Buy and get free” offers (like buy 1, get 1 free).',
            'An offer link to share on WhatsApp and Instagram.',
            'Offer messages on WhatsApp to buyers who agreed (3 Coins each).',
          ] },
          { h: 'Abandoned carts', list: [
            'Manage → Abandoned shows people who added to the cart but did not order.',
            'The owner can send a WhatsApp reminder from PocketLink, in English or Marathi.',
          ] },
          { try: 'Think of a festival coming up. What offer would a sweets shop run? Say it as a one-line WhatsApp message.' },
        ],
        recap: ['Coupons, buy-and-get-free, offer links', 'Offer messages only to buyers who agreed', 'Cart reminders rescue near-sales'],
        check: { q: 'What is an abandoned cart?', options: ['A broken cart', 'Someone added products to the cart but did not order', 'A cancelled order', 'A returned parcel'], answer: 1, why: 'A reminder often brings them back.' },
      },
      {
        key: 'g_ads', title: 'Facebook and Instagram ads', minutes: 5,
        sections: [
          { p: 'Some owners want more people to find their shop. PocketLink can run ads for them on Facebook and Instagram.' },
          { list: [
            'The owner connects their Facebook page and ad account once.',
            'Ads are built and measured inside PocketLink: how many people saw them, visited and bought.',
            'Nothing spends until the owner approves. The ad budget is paid to Meta by the owner.',
            'The Meta Pixel can be added, so ads find buyers better.',
          ] },
          { note: 'Never promise ad results like “100 orders”. Promise what PocketLink does: building, running and measuring the ads.' },
        ],
        recap: ['Facebook and Instagram ads inside PocketLink', 'Nothing spends until approved', 'Measured from views to sales'],
        check: { q: 'When does an ad start spending money?', options: ['At once', 'Only after the owner approves', 'Every Sunday', 'Never'], answer: 1, why: 'The owner is always in control.' },
      },
    ],
  },

  {
    key: 'g_c9', title: 'Manage: the numbers', blurb: 'Stats and real profit, Hisaab, AI insights and the assistant.',
    lessons: [
      {
        key: 'g_stats', title: 'Stats and real profit', minutes: 6,
        sections: [
          { p: 'Most small shops know their sales, but not their profit. PocketLink shows both.' },
          { h: 'Stats', list: [
            'Sales, orders and visits, by day, week and month.',
            'Best-selling products and categories.',
            'Returning customers and the busy hours of the day.',
          ] },
          { h: 'Real profit', p: 'The owner enters what each product costs them, plus packaging. PocketLink takes away the product cost, packaging, the real courier charge and ads, and shows the profit of each order and each product.' },
          { story: { title: 'Why this matters', text: 'A sweets shop sold a lot of one box, but after packaging and delivery it made almost nothing on it. Stats showed it. The owner changed the price a little and the box became their best earner.' } },
        ],
        recap: ['Sales, orders, visits, best sellers', 'Real profit after product, packing, courier and ads'],
        check: { q: 'What does “real profit” take away?', options: ['Nothing', 'Product cost, packaging, courier and ads', 'Only GST', 'Only the plan price'], answer: 1, why: 'It shows what the shop really keeps.' },
      },
      {
        key: 'g_hisaab', title: 'Hisaab: statements and expenses', minutes: 4,
        sections: [
          { p: '“Hisaab” is the shop’s accounts, in the words owners use.' },
          { list: [
            'A sales statement for any dates, as a PDF or an Excel file, ready for the accountant.',
            'Expenses the owner notes, so the month’s picture is complete.',
          ] },
          { say: 'Your line: “At month end, one tap gives your accountant the sales statement.”' },
        ],
        recap: ['Sales statement in PDF and Excel', 'Expenses noted in one place'],
        check: { q: 'What does an accountant get from Hisaab?', options: ['Nothing', 'A sales statement in PDF or Excel', 'The owner’s PIN', 'A courier label'], answer: 1, why: 'For any dates, in one tap.' },
      },
      {
        key: 'g_ai', title: 'AI insights and the assistant', minutes: 5,
        sections: [
          { p: 'PocketLink also gives ideas from the shop’s own data, in plain words.' },
          { list: [
            'AI insights: ideas like which products to push, what is not selling, and what to fix.',
            'Assistant: the owner asks a question about their shop and gets a clear next step.',
            'AI auto-fill for products, which we saw earlier.',
          ] },
          { note: 'Describe AI simply: “It looks at your own shop and tells you what to do next.” Do not oversell it.' },
        ],
        recap: ['Ideas from the shop’s own data', 'Ask the assistant about the shop', 'Keep the pitch simple'],
        check: { q: 'Where do AI insights come from?', options: ['Other shops’ secrets', 'The shop’s own data', 'Random', 'The courier'], answer: 1, why: 'Only the shop’s own orders and visits.' },
      },
    ],
  },
];
