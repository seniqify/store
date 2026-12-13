// Training v3 (founder, 2026-12-03: "the training is very general, I want 5
// deep modules"): the deeper lessons added to the ones in crmTraining.js.
// Same shape as a lesson there: { key, title, minutes, intro, sections,
// mistakes, check, points }; a section may say roles: [...]. Facts follow
// pricingCopy.js / planLimits.js; prices are never typed here.
import { PRICE } from '../utils/planLimits.js';

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
// 2026-12: three packages, no monthly plan.
const PACKS = `${inr(PRICE.quarterly)} for 3 months, ${inr(PRICE.halfyearly)} for 6 months or ${inr(PRICE.yearly)} for 12 months`;
const FROM = inr(Math.round(PRICE.yearly / 12));
const Y = inr(PRICE.yearly);
const PER_DAY = inr(Math.round(PRICE.yearly / 12 / 30));

export const LESSONS_V3 = Object.freeze([
  // ── Module 1: PocketLink inside out ─────────────────────────────────────────
  {
    key: 'l_shop_page', title: 'The shop page, feature by feature', minutes: 8,
    intro: 'What a buyer sees and does on a PocketLink shop, so you can describe it without opening it.',
    sections: [
      { h: 'What the buyer sees', list: [
        'The shop’s own name, logo and colours, with a verified badge. No PocketLink branding.',
        'Every product with photos, price, sizes and colours, sorted into categories, with search.',
        'Stock: “Only 3 left” or “Sold out”, counted down by itself with each order.',
        'Offers: a sale price, or “Buy 1, get 1 free” style offers the owner turns on.',
        'Reviews from real buyers, asked for after the order is delivered.',
      ] },
      { h: 'How a buyer orders', how: [
        'Opens the link in any browser: WhatsApp, Instagram bio, a QR at the counter.',
        'Adds products to the cart and checks out with name, phone and address (returning buyers are filled in).',
        'Pays online (UPI, card, net banking) or picks cash on delivery, if the shop allows it.',
        'The order arrives on the owner’s WhatsApp and in Manage, with everything in one message.',
      ] },
      { h: 'Say it simply', p: '“Your customers see everything with the price, order in one tap, and the order comes to your WhatsApp. No more sending photos one by one.”' },
    ],
    mistakes: ['Saying it is an app: it is a link.', 'Promising a feature you have not seen yourself. Check the demo shop first.'],
    check: { q: 'Where does a new order reach the owner?', options: ['By email the next day', 'On their WhatsApp and in Manage', 'Only on a computer', 'By SMS'], answer: 1, why: 'Every order comes on WhatsApp, with all details, and is listed in Manage.' },
    points: ['The shop’s own brand, not ours', 'Order in one tap, on WhatsApp', 'Stock, offers and real reviews built in'],
  },
  {
    key: 'l_money', title: 'Payments, delivery and WhatsApp', minutes: 9,
    intro: 'The three things that turn a catalogue into a business: getting paid, sending the parcel, and talking to the buyer.',
    sections: [
      { h: 'Payments', list: [
        'Online payments go straight into the shop’s own Razorpay account. PocketLink never holds the money and takes no commission.',
        'Cash on delivery works too. A “Confirm my order” WhatsApp message to the buyer catches fake or careless orders before the parcel ships.',
        'The owner can also send a payment link for a custom order.',
      ] },
      { h: 'Delivery', list: [
        'Built-in couriers: Delhivery and Shadowfax. The owner picks one for each order, prints the label, and the parcel is picked up.',
        'The buyer gets a tracking page with the shop’s name and WhatsApp updates.',
        'Shops that deliver themselves just mark the order delivered.',
      ] },
      { h: 'WhatsApp on autopilot', list: [
        '500 order confirmations every month are included.',
        'Cart reminders, shipping updates, offers and review requests are sent on WhatsApp; messages above the free ones are paid in Coins (1 Coin = ₹0.50).',
      ] },
    ],
    mistakes: ['Saying PocketLink keeps the money for a few days. It never does.', 'Promising free unlimited messages. 500 confirmations are free; the rest are Coins.'],
    check: { q: 'A buyer pays online. Where does the money go?', options: ['PocketLink, paid weekly', 'The shop’s own Razorpay account', 'The courier', 'A PocketLink wallet'], answer: 1, why: 'Straight to the shop’s own Razorpay. No commission.' },
    points: ['Money straight to the shop’s Razorpay', 'Delhivery and Shadowfax built in', '500 free confirmations; then Coins (₹0.50 each)'],
  },
  {
    key: 'l_manage', title: 'What the owner runs from Manage', minutes: 7,
    intro: 'Manage is the owner’s dashboard. Knowing it lets you answer “and after the order?” with confidence.',
    sections: [
      { h: 'Every day', list: [
        'Orders: new ones with a sound, then packed, shipped, delivered. Each card shows payment and delivery.',
        'Products: add a product with photos in a minute; stock counts down by itself.',
        'Customers: everyone who ordered, with their orders; export to Excel.',
      ] },
      { h: 'Money', list: [
        'Stats: sales and real profit after product, packing and delivery costs.',
        'A sales statement (PDF and Excel) for any dates, for the accountant.',
      ] },
      { h: 'Growth', list: [
        'Cart reminders bring back buyers who left items in the cart.',
        'Offers and festival messages to past customers.',
        'Review requests after delivery, so new buyers trust the shop.',
        'Restaurants: table cards, a kitchen screen and the table bill.',
      ] },
    ],
    mistakes: ['Showing everything in Manage on the first call. Show what solves their problem.'],
    check: { q: 'Where can the owner see real profit per order?', options: ['Nowhere', 'Stats in Manage', 'The courier app', 'Their bank only'], answer: 1, why: 'Stats works out profit from the costs the owner enters.' },
    points: ['Orders, products and customers in one place', 'Real profit and sales statements', 'Cart reminders, offers and reviews to grow'],
  },
  {
    key: 'l_price', title: 'Price, plans and an honest pitch', minutes: 7,
    intro: 'Say the price clearly and early. People trust a price they understand.',
    sections: [
      { h: 'The plans', list: [
        `${PACKS}. GST included.`,
        'No setup fee, no contract, no commission on sales.',
        'Cancel any time: the page stays online and only the paid features stop.',
        'Optional: ₹299 a month to lift the shop inside the PocketLink Marketplace.',
      ] },
      { h: 'Make the price small and real', p: `From ${FROM} a month, which is about ${PER_DAY} a day. One extra order a day pays for it, and PocketLink takes nothing from the shop’s sales.` },
      { h: 'Never', list: [
        'A price that is not on pocketlink.store/plans.',
        'A discount or free month your manager has not allowed.',
        'Cash, or money to your own UPI. The shop pays only on pocketlink.store/plans and gets a GST invoice.',
      ] },
    ],
    mistakes: ['Hiding the price until the end.', 'Quoting old prices.'],
    check: { q: 'What does a shop pay to start?', options: ['A setup fee plus the plan', `Only the plan: ${PACKS}`, 'A share of sales', 'Nothing ever'], answer: 1, why: 'No setup fee, no commission, no contract.' },
    points: [`${PACKS}, GST included`, 'No setup fee, no contract, no commission', 'Only on pocketlink.store/plans'],
  },
  {
    key: 'l_who', title: 'Who buys PocketLink and why', minutes: 7,
    intro: 'The same product sells for different reasons to different shops. Lead with their reason.',
    sections: [
      { h: 'Types of business and what they want', list: [
        'Clothing, sarees, footwear: a catalogue with sizes and colours, parcels to other cities.',
        'Sweets, spices, bakeries: festival orders, cash on delivery, repeat customers.',
        'Kirana and daily needs: regular customers ordering from home, delivery nearby.',
        'Restaurants and cafés: a menu link for delivery and takeaway, and table ordering with a kitchen screen.',
        'Salons and services: a page with services and prices, bookings on WhatsApp.',
      ] },
      { h: 'The best fit', list: [
        'Already sells on WhatsApp and sends photos and prices one by one.',
        'Has an Instagram page but no way to take orders from it.',
        'Sends parcels, or wants to.',
      ] },
      { h: 'Show a shop like theirs', p: 'Scripts → By type of business has live examples. Seeing a real shop of their own trade works better than any explanation.' },
    ],
    mistakes: ['Pitching delivery to a shop that only sells to its street.', 'Using a clothing example for a restaurant.'],
    check: { q: 'Which shop gains the most?', options: ['One that never uses WhatsApp', 'One that sends photos and prices one by one on WhatsApp', 'A factory with one buyer', 'A shop with no phone'], answer: 1, why: 'One link replaces a hundred photos.' },
    points: ['Lead with the shop’s own reason', 'WhatsApp sellers are the best fit', 'Show an example of their trade'],
  },

  // ── Module 2: Your day and the CRM ──────────────────────────────────────────
  {
    key: 'l_attendance', title: 'Attendance, leave and a real work day', minutes: 7,
    intro: 'Your attendance makes your pay, so it is counted from real work, fairly, for everyone.',
    sections: [
      { h: 'What counts', list: [
        'Your login time is the first time you open the CRM each day.',
        'A day is present when you do real work: calls, visits or leads checked. Logging in alone shows as “Logged in, no work”.',
        'Late is counted from your first real work of the day (a call, a lead checked), not from opening the CRM. Field executives: from Start my day.',
        'Your weekly off and holidays are paid days. Real work on one of them gives you a paid day off back.',
      ] },
      { roles: ['field'], h: 'Field days', list: [
        'Start my day and End my day save your location.',
        'Your travel is worked out from the distance between your check-ins, at the rate in the salary rules, up to a daily limit.',
      ] },
      { h: 'Leave', how: [
        'Open Attendance and see your paid leave left. Ask for full days or a half day, with a reason: before you send it, you see which days are paid and which are without pay.',
        'Your manager approves it there, or says no with a reason. Approved leave is never absence: it comes from your paid leave first, and past that it is approved without pay.',
        'Sick? You can ask up to 7 days back. You can cancel while it waits, or before it starts.',
      ] },
      { h: 'Respect people’s time', p: 'Call shops only between 9:30 am and 8 pm. Your shift and weekly off are in My account.' },
    ],
    mistakes: ['Opening the CRM and doing nothing: the day is not counted as work.', 'Taking leave without asking in Attendance.'],
    check: { q: 'When is a day present?', options: ['When you open the CRM', 'When you do real work: calls, visits or leads checked', 'Every weekday', 'When the manager says'], answer: 1, why: 'Real work makes a present day.' },
    points: ['Login time = first time you open the CRM', 'Real work makes a present day', 'Ask for leave in Attendance'],
  },
  {
    key: 'l_score', title: 'Your score and targets', minutes: 7,
    intro: 'Your score shows what you did well and the one thing to fix first.',
    sections: [
      { h: 'Five areas', list: [
        'Activity: calls or visits, and talk time.',
        'Reach: how many answered, how many conversations had a note.',
        'Conversion: demos, and demos that became paid shops.',
        'Revenue: the money from your paid shops.',
        'Discipline: follow-ups on time, notes after answered calls.',
      ] },
      { h: 'Bands', list: ['Excellent: 90 and above.', 'Good: 75 and above.', 'Needs work: 60 and above.', 'At risk: below 60.'] },
      { h: 'Use it', how: [
        'Open My score each morning.',
        'Read “Your biggest gap” and work on it first.',
        'Targets are set by your manager for your role; ask in FAQ & help if one looks wrong.',
      ] },
    ],
    mistakes: ['Chasing call counts while follow-ups go late.', 'Not reading your biggest gap.'],
    check: { q: 'What do you do with “Your biggest gap”?', options: ['Ignore it', 'Work on it first', 'Ask for no target', 'Hide it'], answer: 1, why: 'It moves your score the most.' },
    points: ['Activity, Reach, Conversion, Revenue, Discipline', 'Excellent 90+, Good 75+', 'Fix your biggest gap first'],
  },

  // ── Module 3 (callers): The first call ──────────────────────────────────────
  {
    key: 'l_opening', title: 'The first 30 seconds', minutes: 6,
    intro: 'In 30 seconds the owner decides whether to listen. Be clear, polite and quick.',
    sections: [
      { h: 'Say these four things', how: [
        'Who you are: “Namaskar, I am Sneha from PocketLink, Solapur.”',
        'Check it is the owner: “Am I speaking with the owner of Laxmi Sarees?”',
        'Why you call, in one line: “We help shops take orders on WhatsApp from their own online page.”',
        'Ask for time: “Is this a good time for two minutes?” Not a good time? Ask when, and save it.',
      ] },
      { h: 'If the staff answers', p: 'Do not pitch to the staff. Ask when the owner is free, thank them, and save a call-back at that time.' },
      { h: 'Your tone', list: ['Smile while you speak; it is heard.', 'Use their language: Marathi, Hindi or English.', 'Slow down. Short sentences.'] },
    ],
    mistakes: ['Starting with the price.', 'Talking for a minute before checking it is the owner.'],
    check: { q: 'A staff member answers. What do you do?', options: ['Pitch to them', 'Ask when the owner is free and save a call-back', 'Hang up', 'Ask for the owner’s address'], answer: 1, why: 'Only the owner decides.' },
    points: ['Who, owner?, why, good time?', 'Not the owner: save a call-back', 'Their language, short sentences'],
  },
  {
    key: 'l_discovery', title: 'Questions that find the need', minutes: 7,
    intro: 'The owner tells you what to sell them, if you ask. Ask, listen, write it down.',
    sections: [
      { h: 'Good questions', list: [
        '“How do your customers order from you today?”',
        '“Do you send product photos on WhatsApp? How many a day?”',
        '“Do you send parcels to other cities?”',
        '“How do customers pay you now?”',
        '“Who else decides with you?”',
      ] },
      { h: 'Connect the answer to PocketLink', list: [
        'Photos one by one → one link with every product and price.',
        '“Price?” on every photo → prices on the page; customers order themselves.',
        'Parcels → Delhivery and Shadowfax built in, labels and tracking.',
        'Checking UPI screenshots → online payments straight to their Razorpay.',
      ] },
      { h: 'Write the note', p: 'Save their words in the note: “sends 40 photos a day, wants parcels to Pune”. The demo and every later call start from it.' },
    ],
    mistakes: ['Asking yes/no questions only.', 'Not writing the answers down.'],
    check: { q: 'Which question finds the need best?', options: ['Do you want an online shop?', 'How do your customers order from you today?', 'How much do you earn?', 'Do you like apps?'], answer: 1, why: 'Their answer tells you what to show.' },
    points: ['Ask how they sell today', 'Connect each answer to one feature', 'Write their words in the note'],
  },
  {
    key: 'l_booking', title: 'Booking the demo, and after', minutes: 6,
    intro: 'A first call ends well only with a demo booked in the CRM.',
    sections: [
      { h: 'Ask for the demo', p: '“Let me show you in 10 minutes, with your own products. Tomorrow at 11 at your shop, or on a video call?” Two choices, both a yes.' },
      { h: 'Before you hang up', how: [
        'Save the outcome and the demo time in the CRM.',
        'Send a WhatsApp: the time, and the example shop for their trade.',
        'New lead from an ad or the website? Call within 5 minutes of it arriving: speed wins.',
      ] },
      { h: 'No answer', list: [
        'Try again later the same day, at another time.',
        'Three no-answers in a row: the lead rests three days, then you try again.',
      ] },
    ],
    mistakes: ['Ending with “I will call you sometime”.', 'Booking a time but not saving it.'],
    check: { q: 'A website lead arrives at 11 am. When do you call?', options: ['Tomorrow', 'Within 5 minutes', 'After lunch', 'When they call'], answer: 1, why: 'After an hour, half forget they asked.' },
    points: ['Offer two times, both a yes', 'Save it, then WhatsApp it', 'New ad leads: within 5 minutes'],
  },

  // ── Module 3 (field): At the shop counter ───────────────────────────────────
  {
    key: 'l_walk_in', title: 'Walking in: the first 2 minutes', minutes: 6,
    intro: 'A good walk-in respects the shop’s customers and reaches the owner.',
    sections: [
      { h: 'Before you walk in', list: ['Phone charged; the example shop for their trade open.', 'Your sign-up link ready.', 'Look: is the shop busy? Come back in 10 minutes.'] },
      { h: 'At the counter', how: [
        'Greet, say your name and PocketLink, and ask for the owner by name if you know it.',
        'Owner busy with customers? Ask when to come back and save it as a follow-up.',
        'With the owner: one line why you came, then a question: “How do your customers order today?”',
      ] },
      { h: 'Read the shop', list: ['Many WhatsApp chats open? Parcels being packed? Instagram sign at the counter? Good signs.', 'Only walk-in buyers and no phone use? Keep it short.'] },
    ],
    mistakes: ['Pitching while customers wait.', 'Talking to the staff for ten minutes.'],
    check: { q: 'The owner is busy with customers. What do you do?', options: ['Interrupt', 'Ask a time to come back and save it', 'Wait all day', 'Leave and forget'], answer: 1, why: 'A saved time is a lead kept.' },
    points: ['Quiet time, owner only', 'Busy? Save a time to return', 'Read the shop for signs'],
  },
  {
    key: 'l_counter_demo', title: 'The demo on your phone', minutes: 6,
    intro: 'At the counter, showing beats telling. Make it real in two minutes.',
    sections: [
      { h: 'Show', how: [
        'Open the example shop for their trade on your phone.',
        'Place a test order with the owner’s WhatsApp number.',
        'Show the order arriving on their WhatsApp: that is the moment.',
      ] },
      { h: 'Then make theirs', how: [
        'Open your own sign-up link on their phone.',
        'Take photos of three real products together and add them with prices.',
        'Put the new link in their WhatsApp status before you leave.',
      ] },
    ],
    mistakes: ['Showing your own shop instead of the example.', 'Making their shop without your link.'],
    check: { q: 'How do you prove orders come on WhatsApp?', options: ['Tell them', 'Place a test order to their number', 'Show a video', 'Ask them to trust you'], answer: 1, why: 'Seeing it arrive convinces.' },
    points: ['Example shop + test order', 'Your link, three products', 'Link in their status before you leave'],
  },
  {
    key: 'l_visit_log', title: 'Check-in, photo and the note', minutes: 6,
    intro: 'Your visit counts when it is checked in honestly at the shop.',
    sections: [
      { h: 'Every visit', list: ['Location under 150 m (step outside and press Again if weak).', 'A photo of the shop front taken in the check-in, never from the gallery.', 'Who you met, how it went, the next step with a day.', 'A note in the owner’s own words.'] },
      { h: 'What gets flagged', list: ['Far from where the shop was first checked in.', 'A weak location.', 'The same photo used twice.', 'Too many kilometres in a few minutes.'] },
      { h: 'Why it matters', p: 'A flagged visit can be marked “do not count” by your manager and leaves your score. Honest visits always count, and they also make your travel pay.' },
    ],
    mistakes: ['Checking in from the road.', 'A gallery photo.', 'No next step.'],
    check: { q: 'Can you use a gallery photo?', options: ['Yes', 'Never: take it in the check-in at the shop', 'On rainy days', 'For new shops'], answer: 1, why: 'Repeated photos are flagged.' },
    points: ['At the shop, photo in the check-in', 'Who, how, next step, note', 'Flagged visits may not count'],
  },

  // ── Module 4: Demo, objections and closing ──────────────────────────────────
  {
    key: 'l_obj_online', title: 'Objection: “My customers won’t order online”', minutes: 6,
    intro: 'Usually it means: “I am afraid to pay for something nobody uses.”',
    sections: [
      { h: 'What to say', p: '“That is fair. Your customers already message you on WhatsApp, right? PocketLink does not change that. They open your link, see every product with the price, tap what they want, and the order still comes to your WhatsApp. No app and no sign-up for them. Cash on delivery works too.”' },
      { h: 'Show it, do not argue', how: ['Open the example shop.', 'Place a test order while they watch.', 'Show it arriving on WhatsApp.'] },
      { h: 'Never', p: 'Promise a number of orders or “guaranteed sales”. A shop that feels cheated stops paying, and your win does not count.' },
    ],
    mistakes: ['Arguing.', 'Promising results.'],
    check: { q: 'Where does the shop get the order?', options: ['In a new app', 'On their WhatsApp', 'By email', 'By post'], answer: 1, why: 'Orders always reach their WhatsApp.' },
    points: ['They keep WhatsApp', 'Show a test order', 'Never promise results'],
  },
  {
    key: 'l_obj_price', title: 'Objection: “It costs too much”', minutes: 6,
    intro: 'Price objections are often about value. Make the price small and the value real.',
    sections: [
      { h: 'What to say', p: `“From ${FROM} a month, which is about ${PER_DAY} a day. One extra order a day pays for it, and we take nothing from your sales: no commission. The yearly plan is ${Y}, two months free.”` },
      { h: 'Make the value real', list: ['Time saved: no more photos and prices one by one.', 'Orders at night and on Sundays, while the shop is closed.', 'Fewer fake COD orders with the confirm message.'] },
      { h: 'Never', list: ['A discount your manager has not allowed.', 'Saying other apps cost more without knowing.'] },
    ],
    mistakes: ['Dropping the price to close.', 'Arguing about competitors.'],
    check: { q: 'The best answer to “too costly”:', options: ['50% off', `About ${PER_DAY} a day; one extra order a day pays for it; no commission`, 'Others cost more', 'End the call'], answer: 1, why: 'Small, real and honest.' },
    points: [`About ${PER_DAY} a day`, 'One extra order pays for it', 'No unapproved discounts'],
  },
  {
    key: 'l_obj_later', title: '“I’ll think about it”, and closing', minutes: 7,
    intro: '“Later” usually hides one unanswered question. Find it, answer it, then close with a time.',
    sections: [
      { h: 'Find the real question', p: '“Of course. So I can help: what would you like to think about? The price, setting it up, or whether customers will use it?” Answer that one thing.' },
      { h: 'Close with a time', how: [
        'Offer to start together now: “Let us make your shop now, with three products, it takes 10 minutes.”',
        'Not now? Book the exact time: “Thursday at 11, I will call and we start together.” Save it.',
        'Send the plans page only when they are ready to pay, and stay with them while they pay.',
      ] },
      { h: 'Never', list: ['Pressure with a fake deadline or a fake discount.', 'Leave without a date.'] },
    ],
    mistakes: ['Saying “okay, call me” and waiting.', 'Offering a discount to decide today.'],
    check: { q: '“I’ll think about it, call me next week.” You:', options: ['Say okay', 'Ask what they want to think about, answer it, then book a time to start together', 'Give a discount', 'Send the link and wait'], answer: 1, why: 'Answer the real question, then fix a time.' },
    points: ['Ask what is unclear', 'Close with a time to start', 'No fake deadlines'],
  },
  {
    key: 'l_signup_link', title: 'Your sign-up link and code on every sale', minutes: 5,
    intro: 'Your link or code is how the CRM knows a shop is yours. No link, no credit.',
    sections: [
      { h: 'Where it is', list: ['On Today and in My account: your link and your code.', 'Share on WhatsApp, copy the link, or say the code.'] },
      { h: 'Use it every time', how: [
        'Open your link on the owner’s phone before they make the shop.',
        'If they sign up later by themselves, they type your code on the sign-up page: “Have a code from someone at PocketLink?”',
        'When the shop pays, the CRM credits you by itself.',
      ] },
    ],
    mistakes: ['Helping a shop sign up without your link.', 'Not giving your code to shops that say “later”.'],
    check: { q: 'A shop signs up later by itself. How is it still yours?', options: ['It cannot be', 'They type your code on the sign-up page', 'Tell the manager', 'Mark it won'], answer: 1, why: 'The code records that you brought the shop.' },
    points: ['Your link before every new shop', 'Give your code to every shop', 'Paid shops are credited by themselves'],
  },

  // ── Module 5: After the sale, wins and rules ───────────────────────────────
  {
    key: 'l_incentive', title: 'When a win counts, and what you earn', minutes: 6,
    intro: 'Wins and incentives are counted from real payments, fairly and in the open.',
    sections: [
      { h: 'A win counts when', list: ['PocketLink sees the shop’s payment, or', 'your manager approves a win you marked yourself (a shop that paid another way).', 'Tapping “Won, paid” alone does not count.'] },
      { h: 'The incentive', list: ['Earned only if the shop is still paying when it is checked, after 30 days.', 'Cancelled if the shop stops paying before the check.', 'Paid with your salary once earned. See each shop in My incentive.'] },
      { widget: 'incentive' },
    ],
    mistakes: ['Selling to a shop that will not use PocketLink.', 'Forgetting your link.'],
    check: { q: 'A shop stopped paying before its check. The incentive:', options: ['Is paid anyway', 'Is cancelled', 'Is halved', 'Waits a year'], answer: 1, why: 'Only shops that stay earn the incentive.' },
    points: ['Wins come from real payments', 'Incentive after the 30-day check', 'My incentive shows every shop'],
  },
  {
    key: 'l_pay', title: 'Your pay and payslip', minutes: 6,
    intro: 'How your salary is worked out, so nothing is a surprise.',
    sections: [
      { h: 'Your salary', list: [
        'Counted from your joining day. In your first month, days before you joined are not counted.',
        'A day’s pay is your monthly salary divided by the days in the month.',
        'Paid days: present days, weekly offs, holidays and paid leave. Absence without leave is not paid.',
        'Professional Tax and any salary advance are taken off, as set up by the Owner.',
      ] },
      { h: 'Where to see it', list: ['My pay: this month so far, day by day, with how each line is worked out.', 'Your payslip appears there after the month ends and the Owner approves it; save it as a PDF.', 'Something wrong? Ask the manager from the payslip.'] },
      { h: 'Your bank', p: 'Your bank account or UPI is set by the Owner and shown to you in My account as the last 4 digits. Tell the Owner if it changes.' },
    ],
    mistakes: ['Not asking for leave in Attendance: the day counts as absent.', 'Waiting for the payslip to check your days. Look at My pay during the month.'],
    check: { q: 'From which day is your first month counted?', options: ['The 1st', 'Your joining day', 'Your first win', 'The day you pass training'], answer: 1, why: 'Days before you joined are not yours.' },
    points: ['From your joining day', 'Weekly offs and holidays are paid', 'Payslip in My pay after approval'],
  },

  // ── Ads & leads ─────────────────────────────────────────────────────────────
  {
    key: 'l_sources', title: 'Where leads come from', minutes: 6,
    intro: 'Every lead shows where it came from. Knowing the source tells you how warm it is.',
    sections: [
      { h: 'The sources', list: [
        'Facebook and Instagram lead forms (the campaign and form are on the lead).',
        'Google lead forms.',
        'The website “Call me back” form.',
        'Sign-ups who made a shop but did not pay yet: the warmest of all.',
        'Lists you import: expos, Facebook Leads Center, Google downloads.',
      ] },
      { h: 'Test leads', p: 'A lead called “Test lead” from a form is the ad setup testing itself. Close it as Spam so nobody calls it.' },
      { h: 'Lead sources page', p: 'Each campaign from lead to paid shop: leads, real ones, junk, called, demo and paid, and the cost per paid shop once spend is entered.' },
    ],
    mistakes: ['Importing a list without its source and name.'],
    check: { q: 'Which leads are warmest?', options: ['Old lists', 'Sign-ups who did not pay yet', 'People who never asked', 'Job seekers'], answer: 1, why: 'They already want it.' },
    points: ['Every lead has a source', 'Sign-ups who did not pay are warmest', 'Close test leads'],
  },
  {
    key: 'l_speed', title: 'Speed: 30 minutes and 5 minutes', minutes: 5,
    intro: 'Leads cool fast. Two speed targets keep them warm.',
    sections: [
      { h: 'The targets', list: ['You check every ad and website lead within 30 minutes.', 'Callers call new ad and website leads within 5 minutes.'] },
      { h: 'In the CRM', list: ['A card turns amber when an ad lead has waited over 30 minutes for your check.', 'A new lead nobody calls in time can move to the next person.'] },
      { h: 'Your rhythm', how: ['Every 30 minutes, check what is new: ad leads first.', 'Between checks, add and import leads.'] },
    ],
    mistakes: ['Checking once in the morning and once at night.'],
    check: { q: 'What does an amber card mean?', options: ['Paid', 'An ad lead waiting over 30 minutes', 'A duplicate', 'A holiday'], answer: 1, why: 'Check amber leads first.' },
    points: ['Check within 30 minutes', 'Callers call within 5', 'Every 30 minutes, ad leads first'],
  },
  {
    key: 'l_spam', title: 'Spam, wrong numbers and duplicates', minutes: 6,
    intro: 'Closing junk quickly saves the whole team’s time.',
    sections: [
      { h: 'Which result', list: [
        'Spam: random letters, a test, abuse, a bot.',
        'Wrong number: it does not exist, or someone else answers.',
        'Duplicate: the same shop is already a lead.',
        'Not a business: a buyer looking for a product, a job seeker, a student.',
      ] },
      { h: 'When unsure', p: 'Not sure after two tries? Leave it and check again later in the day. Never guess Verified.' },
      { h: 'What happens', p: 'A closed lead is never called again. A duplicate closed means two people never call the same shop.' },
    ],
    mistakes: ['Marking unsure leads Verified.', 'Leaving junk open for callers.'],
    check: { q: 'The same shop is already a lead. You mark:', options: ['Verified', 'Spam', 'Duplicate', 'Wrong number'], answer: 2, why: 'One shop, one lead.' },
    points: ['Spam, Wrong number, Duplicate, Not a business', 'Unsure: try later, never guess', 'Closed leads are never called'],
  },
  {
    key: 'l_verify_call', title: 'The quick check call or WhatsApp', minutes: 5,
    intro: 'One message or one question is usually enough to know a lead is real.',
    sections: [
      { h: 'WhatsApp first', p: '“Namaskar, this is PocketLink. You asked about an online shop for your business. Is this a good time to talk?”' },
      { h: 'One question', p: '“What do you sell?” A clear answer means a real business. A person’s name with a trade (“Ramesh, sarees”) is often real: check it.' },
      { h: 'Do not sell', p: 'If they ask about the price, answer briefly and say a caller will explain everything today. Then verify, fix the details, add a note.' },
    ],
    mistakes: ['Selling on the check call.', 'Long calls: keep it under two minutes.'],
    check: { q: 'Which one question shows a real business?', options: ['Are you rich?', 'What do you sell?', 'Do you like us?', 'What is your OTP?'], answer: 1, why: 'A clear answer means real.' },
    points: ['WhatsApp first', 'Ask what they sell', 'Check, do not sell'],
  },
  {
    key: 'l_spend', title: 'Ad spend and cost per paid shop', minutes: 5,
    intro: 'Without spend the numbers lie. With it, everyone sees which campaign works.',
    sections: [
      { h: 'Enter spend', how: ['Lead sources → Enter ad spend.', 'At least once a week, and on the 1st for last month.', 'Per source, for the month.'] },
      { h: 'Read it', list: ['Cost per paid shop is the number that matters.', 'A campaign with many leads and no paid shops is a bad campaign.', 'A third or more junk: tell your manager the campaign name.'] },
    ],
    mistakes: ['Forgetting spend: cost per paid shop is wrong.', 'Praising a campaign for its number of leads.'],
    check: { q: 'You forgot to enter spend. What goes wrong?', options: ['Nothing', 'The cost per paid shop is wrong', 'Leads stop', 'Your pay stops'], answer: 1, why: 'Spend makes the cost real.' },
    points: ['Spend every week and on the 1st', 'Judge by cost per paid shop', 'Report junk campaigns'],
  },
]);
