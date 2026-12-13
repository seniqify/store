// PocketLink GST invoices, part 1 (founder, 2026-12-13): every payment to
// PocketLink's own Razorpay account gets a numbered GST invoice; the shop sees
// and downloads its own; Admin sets PocketLink's details and exports the month.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  taxSplit, financialYear, invoiceNumber, gstinValid, gstinCheckChar, stateFromGstin, cleanGstin, stateLabel,
  amountInWords, numberInWords, coinsDescription, planDescription, rupees, pdfSafe, invoiceView, invoicesCsv,
  indiaDate, indiaDateTime, invoiceFileName, prefixValid, STATES,
} from '../shared/invoice.mjs';
import { razorpayAccounts } from '../shared/razorpay-accounts.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => readFileSync(`${ROOT}${p}`, 'utf8').replace(/\r\n/g, '\n');
const FWD_TEXT = () => read('supabase/invoices-forward.sql');

test('GST split: prices include 18%; same state CGST+SGST, other state IGST; it always adds up', () => {
  assert.deepEqual(taxSplit(749900, true), { amount: 749900, taxable: 635508, gst: 114392, cgst: 57196, sgst: 57196, igst: 0 });
  assert.deepEqual(taxSplit(399900, false), { amount: 399900, taxable: 338898, gst: 61002, cgst: 0, sgst: 0, igst: 61002 });
  assert.deepEqual(taxSplit(1499900, false), { amount: 1499900, taxable: 1271102, gst: 228798, cgst: 0, sgst: 0, igst: 228798 });
  assert.deepEqual(taxSplit(75000, true), { amount: 75000, taxable: 63559, gst: 11441, cgst: 5720, sgst: 5721, igst: 0 }, 'an odd paisa goes to SGST');
  for (let a = 1; a < 20000; a += 7) {
    for (const same of [true, false]) {
      const t = taxSplit(a, same);
      assert.equal(t.taxable + t.cgst + t.sgst + t.igst, a, `${a} ${same}`);
      assert.ok(Math.abs(t.gst - t.taxable * 0.18) <= 1, `${a}: 18% to the paisa`);
    }
  }
});

test('numbers and dates: PL/26-27/000001, a fresh count each April (India time)', () => {
  assert.equal(invoiceNumber('PL', '26-27', 1), 'PL/26-27/000001');
  assert.equal(invoiceNumber('PLK', '26-27', 999999).length, 16, 'GST allows 16 characters: a 3-letter prefix is the most');
  assert.equal(financialYear('2026-12-13T10:00:00Z'), '26-27');
  assert.equal(financialYear('2027-03-31T18:29:59Z'), '26-27', '31 Mar 23:59 IST');
  assert.equal(financialYear('2027-03-31T18:30:00Z'), '27-28', '1 Apr 00:00 IST');
  assert.equal(financialYear('2099-06-01T00:00:00Z'), '99-00');
  assert.equal(indiaDate('2026-12-12T19:00:00Z'), '13 Dec 2026', 'the date in India');
  assert.equal(indiaDateTime('2026-12-13T10:55:00Z'), '13 Dec 2026, 4:25 pm');
  assert.equal(invoiceFileName('PL/26-27/000142'), 'Invoice PL-26-27-000142.pdf');
  assert.ok(prefixValid('PL') && prefixValid('PL2') && !prefixValid('PL26') && !prefixValid('pl') && !prefixValid(''));
  assert.match(FWD_TEXT(), /v_prefix !~ '\^\[A-Z0-9\]\{1,3\}\$'/);
});

test('GSTIN: shape, known state, and the check character', () => {
  for (const g of ['27AAPFU0939F1ZV', '29AAGCB7383J1Z4']) assert.ok(gstinValid(g), g);
  assert.ok(gstinValid(' 27aapfu0939f1zv '), 'cleaned before checking');
  for (const g of ['27AAPFU0939F1ZX', '27ABCDE1234F1Z5', '99AAPFU0939F1ZV', '27AAPFU0939F1Z', '', null]) assert.equal(gstinValid(g), false, String(g));
  assert.equal(gstinCheckChar('27AAPFU0939F1Z'), 'V');
  assert.equal(stateFromGstin('29AAGCB7383J1Z4'), '29');
  assert.equal(stateFromGstin('29AAGCB7383J1Z5'), '');
  assert.equal(cleanGstin(' 27-aapfu 0939f1zv'), '27AAPFU0939F1ZV');
  assert.equal(stateLabel('27'), 'Maharashtra (27)');
  assert.equal(stateLabel('25'), '');
  assert.equal(Object.keys(STATES).length, 37);
});

test('words and descriptions', () => {
  assert.equal(amountInWords(749900), 'Rupees Seven Thousand Four Hundred Ninety-Nine only');
  assert.equal(amountInWords(1499900), 'Rupees Fourteen Thousand Nine Hundred Ninety-Nine only');
  assert.equal(amountInWords(15050), 'Rupees One Hundred Fifty and Fifty Paise only');
  assert.equal(numberInWords(12345678), 'One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight');
  assert.equal(numberInWords(0), 'Zero');
  assert.equal(planDescription('quarterly'), 'PocketLink plan, 3 months');
  assert.equal(planDescription('halfyearly'), 'PocketLink plan, 6 months');
  assert.equal(planDescription('yearly'), 'PocketLink plan, 12 months');
  assert.equal(planDescription('monthly'), 'PocketLink plan, 1 month');
  assert.equal(coinsDescription(75000, 3750), 'WhatsApp Coins, 1,575');
  assert.equal(rupees(749900), '7,499.00');
  assert.equal(rupees(12345678), '1,23,456.78');
  assert.equal(pdfSafe('Sai ₹ – “House” › शिव'), 'Sai Rs. - "House" >', 'only what the PDF font can print');
});

const ROW = {
  invoice_no: 'PL/26-27/000001', issued_at: '2026-12-13T11:00:00Z', paid_at: '2026-12-13T10:55:00Z', pay_method: 'upi',
  payment_id: 'pay_A1', description: 'PocketLink plan, 6 months', period_from: '2026-12-13', period_to: '2027-06-12', sac: '998315',
  amount_paise: 749900, taxable_paise: 635508, cgst_paise: 57196, sgst_paise: 57196, igst_paise: 0, place_of_supply: '27', status: 'issued',
  seller: { legal_name: 'PocketLink Pvt Ltd', gstin: '27AAPFU0939F1ZV', address: 'Office 2', city: 'Solapur', pincode: '413001', state_code: '27', email: 'billing@pocketlink.store' },
  buyer: { name: 'Sai Masala House', gstin: '27AAPFU0939F1ZV', state_code: '27', phone: '9822000011' }, store_slug: 'saimasala',
};

test('the printed invoice: every line from the stored row', () => {
  const v = invoiceView(ROW);
  assert.equal(v.number, 'PL/26-27/000001');
  assert.equal(v.sameState, true);
  assert.deepEqual(v.meta.map(([k]) => k), ['Invoice no.', 'Invoice date', 'Place of supply', 'Reverse charge']);
  assert.ok(v.seller.includes('GSTIN 27AAPFU0939F1ZV') && v.seller.includes('State: Maharashtra (27)'));
  assert.ok(v.buyer[0] === 'Sai Masala House' && v.buyer.includes('GSTIN 27AAPFU0939F1ZV'));
  assert.deepEqual(v.item, { description: 'PocketLink plan, 6 months', period: '13 Dec 2026 to 12 Jun 2027', sac: '998315', qty: '1',
    taxable: '6,355.08', cgst: '571.96', sgst: '571.96', igst: '0.00', amount: '7,499.00' });
  assert.equal(v.words, 'Rupees Seven Thousand Four Hundred Ninety-Nine only');
  assert.match(v.note, /CGST 9% and SGST 9%/);
  const other = invoiceView({ ...ROW, place_of_supply: '29', cgst_paise: 0, sgst_paise: 0, igst_paise: 114392, buyer: { name: 'X', state_code: '29' } });
  assert.equal(other.sameState, false);
  assert.match(other.note, /IGST/);
  assert.ok(other.buyer.includes('GSTIN: not registered'));
});

test('the GST export: issued invoices only, one row each, plain numbers', () => {
  const csv = invoicesCsv([ROW, { ...ROW, status: 'waiting', invoice_no: null }, { ...ROW, invoice_no: 'PL/26-27/000002', buyer: { name: 'A, "B" Ltd' } }]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^Invoice number,Invoice date,Buyer name,Buyer GSTIN,Place of supply,/);
  assert.equal(lines[1], 'PL/26-27/000001,13 Dec 2026,Sai Masala House,27AAPFU0939F1ZV,Maharashtra (27),"PocketLink plan, 6 months",998315,6355.08,18,571.96,571.96,0.00,7499.00,pay_A1,saimasala');
  assert.match(lines[2], /^PL\/26-27\/000002,13 Dec 2026,"A, ""B"" Ltd",,/);
});

test('the PDF drawer imports nothing (runs in Deno and in the tests alike)', () => {
  const src = read('shared/invoice-pdf.mjs');
  assert.equal(/^import\s/m.test(src), false);
  assert.match(src, /export async function drawInvoicePdf\(PDFLib, view, logoPng\)/);
  assert.equal(/^import\s/m.test(read('shared/invoice.mjs')), false);
});

const FWD = read('supabase/invoices-forward.sql');
const RB = read('supabase/invoices-ROLLBACK.sql');
const VER = read('supabase/invoices-verify.sql');

test('database: only PocketLink\'s own account is invoiced; nothing before the switch; never twice', () => {
  assert.match(FWD, /v_status := case when p_account = 'pocketlink' or coalesce\(v_first, false\) then 'waiting' else 'skipped' end;/);
  assert.match(FWD, /on conflict \(payment_id\) do nothing/);
  assert.match(FWD, /if not v_sel\.enabled or cardinality\(public\.pl_seller_missing\(\)\) > 0 then\n\s+return null;/);
  assert.match(FWD, /select \* into v_sel from public\.pl_seller where id for update;/, 'numbers are taken one at a time');
  assert.match(FWD, /update public\.pl_invoice_counters set last = last \+ 1 where fy = v_fy returning last into v_seq;/);
  assert.match(FWD, /payment_id      text not null unique/);
  assert.match(FWD, /constraint pl_invoices_fy_seq unique \(fy, seq\)/);
  assert.match(FWD, /taxable_paise \+ cgst_paise \+ sgst_paise \+ igst_paise = amount_paise/);
  assert.match(FWD, /coalesce\(p_payment_id, ''\) !~ '\^pay_\[A-Za-z0-9\]\+\$'/);
  assert.match(FWD, /It cannot change now\./, 'the prefix is fixed once used');
  assert.match(FWD, /exception when others then\n\s+raise warning 'pl_invoice_from_topup skipped/, 'a Coins credit never fails because of an invoice');
  assert.match(FWD, /after update of status on public\.wallet_topups/);
  assert.match(FWD, /alter table public\.wallet_topups add column if not exists account text;/);
  // Browsers: the PIN-checked shop functions only; recording is server-only.
  assert.match(FWD, /grant execute on function public\.pl_invoice_record\([^)]*\) to service_role;/);
  assert.ok(!/grant execute on function public\.pl_invoice_record[^;]*anon/.test(FWD));
  assert.match(FWD, /if not public\.verify_store_pin\(p_slug, p_hashed_pin\) then\n\s+return null;/);
  assert.match(FWD, /perform public\.admin_require\('system'\);/, 'seller details: Owner only');
  assert.match(FWD, /perform public\.admin_log\('pl_seller_set'/);
  for (const t of ['pl_seller', 'store_billing', 'pl_invoice_counters', 'pl_invoices']) assert.match(FWD, new RegExp(`alter table public\\.${t} +enable row level security;`));
  // The ROLLBACK keeps tax records.
  assert.ok(!/^\s*drop table/m.test(RB), 'issued invoices are never dropped by a rollback');
  assert.match(RB, /drop trigger if exists pl_invoice_from_topup on public\.wallet_topups;/);
  for (const k of ['I1', 'I2', 'I3', 'I4', 'I5', 'I6', 'I7', 'I8', 'I9']) assert.ok(VER.includes(`'${k}`), k);
});

test('the shop sees only its own invoices, and a shop deleted for good takes them along', () => {
  assert.match(FWD, /where i\.store_slug = p_slug and i\.status in \('issued', 'waiting'\)/);
  // admin_delete_store_now moves every table with a store_slug column.
  assert.match(read('supabase/delete-for-good-forward.sql'), /c\.column_name = 'store_slug'/);
  assert.match(FWD, /store_slug        text primary key/);
  assert.match(FWD, /store_slug      text,\n/);
});

test('webhook: every captured plan charge is recorded, with the account that took it', () => {
  const hook = read('supabase/functions/razorpay-webhook/index.ts');
  assert.match(hook, /for \(const hook of hooks\) \{\n\s+if \(timingSafeEqual\(await hmacHex\(hook\.secret, raw\), signature\)\) \{ account = hook\.name; break; \}/);
  assert.match(hook, /if \(!account\) return new Response\('Invalid signature', \{ status: 401 \}\);/);
  assert.match(hook, /if \(type !== 'subscription\.charged' \|\| !pay\?\.id \|\| pay\?\.status !== 'captured'\) return true;/);
  assert.match(hook, /p_account: account, p_slug: slug, p_kind: 'plan',\n\s+p_description: planDescription\(period\), p_amount_paise: Number\(pay\.amount\)/);
  assert.equal((hook.match(/if \(!\(await recordInvoice\(supabase, /g) || []).length, 2, 'for a shop, and for a payment parked before the shop exists');
  assert.match(hook, /return false;   \/\/ 500: Razorpay retries/);
  const acc = razorpayAccounts((n) => ({ RAZORPAY_PL_WEBHOOK_SECRET: 'a', RAZORPAY_WEBHOOK_SECRET: 'b' })[n]);
  assert.deepEqual(acc.webhooks, [{ name: 'pocketlink', secret: 'a' }, { name: 'first', secret: 'b' }]);
});

test('Coins top-ups remember the account; the PDF function checks who asks', () => {
  assert.match(read('supabase/functions/wallet-topup/index.ts'), /bonus_paise: bonus, account: accounts\.preferred\.name,/);
  const fn = read('supabase/functions/invoice-pdf/index.ts');
  assert.match(fn, /service\.rpc\('verify_store_pin', \{ p_slug: body\.slug, p_hashed_pin: body\.hashedPin \}\)/);
  assert.match(fn, /asUser\.rpc\('admin_can', \{ p_what: 'money' \}\)/);
  assert.match(fn, /\.eq\('id', id\)\.eq\('status', 'issued'\)/);
  assert.match(fn, /if \(shop\) q = q\.eq\('store_slug', shop\);/);
  assert.match(fn, /'Content-Type': 'application\/pdf'/);
  assert.match(read('supabase/functions/admin-system/index.ts'), /'invoice-pdf'/);
});

test('screens: Settings › Billing and invoices, and Admin › Invoices', () => {
  const manage = read('src/pages/ManageStore.jsx');
  assert.match(manage, /\{pin && <BillingInvoicesCard slug=\{config\.slug\} pin=\{pin\} themeColor=\{themeColor\} \/>\}/);
  const card = read('src/components/manage/BillingInvoicesCard.jsx');
  assert.match(card, /getStoreBilling\(slug, pin\)/);
  assert.match(card, /downloadInvoice\(\{ id: inv\.id, invoiceNo: inv\.invoice_no, slug, pin \}\)/);
  assert.match(read('src/utils/billingService.js'), /\/functions\/v1\/invoice-pdf/);
  const app = read('src/admin/AdminApp.jsx');
  assert.match(app, /\['invoices', 'Invoices', 'list'\]/);
  assert.match(app, /<Route path="invoices" element=\{<AdminInvoices \/>\} \/>/);
  const page = read('src/admin/AdminInvoices.jsx');
  assert.match(page, /plSellerSave\(/);
  assert.match(page, /invoicesCsv\(d\.rows \|\| \[\]\)/);
});
