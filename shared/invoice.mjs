/**
 * PocketLink's own GST invoices: one for every payment a shop makes to
 * PocketLink (a plan, a renewal, Coins). Founder, 2026-12-13.
 *
 * Pure: no network, no clock unless one is passed. Used by the invoice-pdf edge
 * function, the razorpay-webhook, the dashboard and Admin, and checked against
 * the database's own arithmetic (supabase/invoices-forward.sql) by the tests,
 * so a PDF, a screen and the GST export never disagree by a paisa.
 *
 * Prices are GST-INCLUSIVE (18%): the amount a shop pays is the invoice total.
 */

export const GST_RATE_PCT = 18;

/** GST state codes (the first two digits of a GSTIN). */
export const STATES = Object.freeze({
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
  '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
  '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  '97': 'Other Territory',
});

/** "Maharashtra (27)", or '' for an unknown code. */
export function stateLabel(code) {
  const c = String(code ?? '');
  return STATES[c] ? `${STATES[c]} (${c})` : '';
}

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** The check character a GSTIN's first 14 characters call for. */
export function gstinCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GSTIN_CHARS.indexOf(first14[i]);
    if (v < 0) return null;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

/** A GSTIN cleaned to its standard form (upper case, no spaces). */
export function cleanGstin(g) {
  return String(g ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

/** Is this a well-formed GSTIN with a known state and the right check character? */
export function gstinValid(g) {
  const s = cleanGstin(g);
  return GSTIN_SHAPE.test(s) && Boolean(STATES[s.slice(0, 2)]) && gstinCheckChar(s.slice(0, 14)) === s[14];
}

/** The state code a valid GSTIN belongs to, or ''. */
export function stateFromGstin(g) {
  return gstinValid(g) ? cleanGstin(g).slice(0, 2) : '';
}

/** Indian financial year of an instant, by the date in India: '26-27' for Apr 2026 to Mar 2027. */
export function financialYear(at) {
  const t = new Date(at);
  const ist = new Date(t.getTime() + 330 * 60000);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  const two = (n) => String(n % 100).padStart(2, '0');
  return `${two(start)}-${two(start + 1)}`;
}

/** 'PL/26-27/000142': at most 16 characters, as GST rules allow. */
export function invoiceNumber(prefix, fy, seq) {
  return `${prefix}/${fy}/${String(seq).padStart(6, '0')}`;
}

/** An invoice prefix PocketLink may use: 1 to 3 letters or digits (the number stays within GST's 16 characters). */
export function prefixValid(p) {
  return /^[A-Z0-9]{1,3}$/.test(String(p ?? ''));
}

/**
 * Split a GST-inclusive amount (paise) into taxable value and GST (18%).
 * Same state as PocketLink: CGST 9% + SGST 9% (an odd paisa goes to SGST).
 * Another state: IGST 18%. All in paise.
 */
export function taxSplit(amountPaise, sameState) {
  const amount = Math.round(Number(amountPaise));
  const taxable = Math.round((amount * 100) / (100 + GST_RATE_PCT));
  const gst = amount - taxable;
  if (sameState) {
    const cgst = Math.floor(gst / 2);
    return { amount, taxable, gst, cgst, sgst: gst - cgst, igst: 0 };
  }
  return { amount, taxable, gst, cgst: 0, sgst: 0, igst: gst };
}

/** How long each billing period runs, in months. */
const MONTHS = Object.freeze({ monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 });

/** 'PocketLink plan, 6 months' for a Razorpay billing period. */
export function planDescription(period) {
  const m = MONTHS[period];
  if (!m) return 'PocketLink plan';
  return `PocketLink plan, ${m} ${m === 1 ? 'month' : 'months'}`;
}

/** 'WhatsApp Coins, 1,575' (1 Coin = Rs 0.50, bonus Coins included). */
export function coinsDescription(amountPaise, bonusPaise = 0) {
  const coins = Math.floor((Number(amountPaise) + Number(bonusPaise || 0)) / 50);
  return `WhatsApp Coins, ${coins.toLocaleString('en-IN')}`;
}

/** '7,499.00' from 749900 paise, Indian grouping. */
export function rupees(paise) {
  const v = Math.round(Number(paise) || 0);
  const neg = v < 0;
  const abs = Math.abs(v);
  const whole = Math.floor(abs / 100).toLocaleString('en-IN');
  return `${neg ? '-' : ''}${whole}.${String(abs % 100).padStart(2, '0')}`;
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function upTo99(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}
function upTo999(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? upTo99(r) : ''].filter(Boolean).join(' ');
}
/** 'Seven Thousand Four Hundred Ninety-Nine' (Indian: thousand, lakh, crore). */
export function numberInWords(n) {
  let v = Math.floor(Number(n) || 0);
  if (v === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(v / 10000000); v %= 10000000;
  const lakh = Math.floor(v / 100000); v %= 100000;
  const thousand = Math.floor(v / 1000); v %= 1000;
  if (crore) parts.push(`${numberInWords(crore)} Crore`);
  if (lakh) parts.push(`${upTo99(lakh)} Lakh`);
  if (thousand) parts.push(`${upTo99(thousand)} Thousand`);
  if (v) parts.push(upTo999(v));
  return parts.join(' ');
}
/** 'Rupees Seven Thousand Four Hundred Ninety-Nine only' (and paise when there are any). */
export function amountInWords(paise) {
  const v = Math.round(Number(paise) || 0);
  const r = Math.floor(v / 100);
  const p = v % 100;
  return `Rupees ${numberInWords(r)}${p ? ` and ${upTo99(p)} Paise` : ''} only`;
}

/**
 * Text a PDF's standard font can print (WinAnsi): the rupee sign becomes Rs.,
 * dashes and quotes become plain ones, anything else outside Latin-1 goes.
 */
export function pdfSafe(text) {
  return String(text ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[‐-―−]/g, '-')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[›»]/g, '>')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 'Invoice PL-26-27-000142.pdf' */
export function invoiceFileName(invoiceNo) {
  return `Invoice ${String(invoiceNo || 'draft').replace(/\//g, '-')}.pdf`;
}

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '13 Dec 2026' by the date in India ('' for nothing). */
export function indiaDate(at) {
  if (!at) return '';
  const t = new Date(at);
  if (Number.isNaN(t.getTime())) return '';
  const ist = new Date(t.getTime() + 330 * 60000);
  return `${ist.getUTCDate()} ${MONTH[ist.getUTCMonth()]} ${ist.getUTCFullYear()}`;
}
/** '13 Dec 2026, 4:32 pm' by the time in India. */
export function indiaDateTime(at) {
  if (!at) return '';
  const t = new Date(at);
  if (Number.isNaN(t.getTime())) return '';
  const ist = new Date(t.getTime() + 330 * 60000);
  const h = ist.getUTCHours();
  const m = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${indiaDate(t)}, ${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

const METHOD = Object.freeze({ upi: 'UPI', card: 'Card', netbanking: 'Net banking', wallet: 'Wallet', emandate: 'Bank auto-pay', nach: 'Bank auto-pay' });

/**
 * Everything an issued invoice prints, as plain text lines and numbers, from
 * its stored row (pl_invoices: the buyer and seller were copied in when it was
 * issued, so a later change of address never rewrites an old invoice).
 */
export function invoiceView(row) {
  const s = row?.seller || {};
  const b = row?.buyer || {};
  const same = row?.place_of_supply && s.state_code && row.place_of_supply === s.state_code;
  const total = Number(row?.amount_paise) || 0;
  const gst = (Number(row?.cgst_paise) || 0) + (Number(row?.sgst_paise) || 0) + (Number(row?.igst_paise) || 0);
  const line = (...xs) => pdfSafe(xs.filter(Boolean).join(' '));
  return {
    number: pdfSafe(row?.invoice_no || ''),
    date: indiaDate(row?.issued_at),
    fileName: invoiceFileName(row?.invoice_no),
    sameState: Boolean(same),
    seller: [
      line(s.legal_name),
      line(s.address),
      line(s.city, s.pincode),
      line('GSTIN', s.gstin),
      line('State:', stateLabel(s.state_code)),
      line(s.email, s.phone ? `· ${s.phone}` : ''),
    ].filter(Boolean),
    buyer: [
      line(b.name),
      line(b.address),
      line(b.pincode ? `PIN ${b.pincode}` : ''),
      line(b.state_code ? stateLabel(b.state_code) : ''),
      line(b.gstin ? `GSTIN ${b.gstin}` : 'GSTIN: not registered'),
      line(b.phone ? `+91 ${b.phone}` : '', b.email ? `· ${b.email}` : ''),
    ].filter(Boolean),
    meta: [
      ['Invoice no.', pdfSafe(row?.invoice_no || '')],
      ['Invoice date', indiaDate(row?.issued_at)],
      ['Place of supply', stateLabel(row?.place_of_supply)],
      ['Reverse charge', 'No'],
    ],
    item: {
      description: pdfSafe(row?.description || ''),
      period: row?.period_from && row?.period_to ? `${indiaDate(row.period_from + 'T06:30:00Z')} to ${indiaDate(row.period_to + 'T06:30:00Z')}` : '',
      sac: pdfSafe(row?.sac || ''),
      qty: '1',
      taxable: rupees(row?.taxable_paise),
      cgst: rupees(row?.cgst_paise),
      sgst: rupees(row?.sgst_paise),
      igst: rupees(row?.igst_paise),
      amount: rupees(total),
    },
    totals: { taxable: rupees(row?.taxable_paise), gst: rupees(gst), total: rupees(total) },
    words: amountInWords(total),
    note: same
      ? 'Price includes GST at 18%: CGST 9% and SGST 9%.'
      : 'Price includes GST at 18%: IGST, as the shop is in another state.',
    payment: [
      ['Paid on', indiaDateTime(row?.paid_at)],
      ['Paid by', METHOD[row?.pay_method] || pdfSafe(row?.pay_method || 'Online')],
      ['Razorpay payment', pdfSafe(row?.payment_id || '')],
    ],
    signFor: line('For', s.legal_name),
  };
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const plain = (paise) => ((Number(paise) || 0) / 100).toFixed(2);

/** One row per issued invoice, the columns a CA needs for the monthly GST return. */
export function invoicesCsv(rows) {
  const head = ['Invoice number', 'Invoice date', 'Buyer name', 'Buyer GSTIN', 'Place of supply', 'Description', 'SAC',
    'Taxable value', 'GST rate %', 'CGST', 'SGST', 'IGST', 'Invoice value', 'Razorpay payment', 'Shop link'];
  const lines = rows.filter((r) => r.status === 'issued').map((r) => [
    r.invoice_no, indiaDate(r.issued_at), r.buyer?.name, r.buyer?.gstin || '', stateLabel(r.place_of_supply), r.description, r.sac,
    plain(r.taxable_paise), '18', plain(r.cgst_paise), plain(r.sgst_paise), plain(r.igst_paise), plain(r.amount_paise),
    r.payment_id, r.store_slug || '',
  ]);
  return [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n');
}


/**
 * The line under an invoice in the shop's list: its number and date, and how
 * the WhatsApp copy is going (only when the shop gets invoices on WhatsApp).
 */
export function invoiceStatusLine(inv, sendWhatsapp = true) {
  if (inv?.status !== 'issued') return `Paid ${indiaDate(inv?.paid_at)} · invoice coming soon`;
  const base = `${inv.invoice_no} · ${indiaDate(inv.issued_at)}`;
  if (!sendWhatsapp) return base;
  if (inv.wa_status === 'sent') return `${base} · sent on WhatsApp`;
  if (inv.wa_status === 'failed') return `${base} · WhatsApp did not go through`;
  return `${base} · on its way on WhatsApp`;
}
