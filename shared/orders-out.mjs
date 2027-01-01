/**
 * Orders out: a shop's new order, sent to its own Google Sheet or to Zapier,
 * Make, Pabbly, n8n or Integrately (the App store's two order connectors).
 *
 * The address is the shop's own and was checked by the database against the
 * tools we know (app_store_url_ok); it is checked here again. Nothing of our own
 * is sent along, and no answer of theirs is kept but its number.
 */
const SHEET = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,200}\/exec$/;
const TOOLS = /^https:\/\/(hooks\.zapier\.com|hook\.([a-z0-9-]{1,20}\.)?(make|integromat)\.com|(connect|flows)\.pabbly\.com|[a-z0-9-]{1,60}\.app\.n8n\.cloud|webhooks\.integrately\.com)\/[\w./?=&%-]{5,500}$/;
export const urlOk = (item, url) => (item === 'orders-sheet' ? SHEET : item === 'orders-zapier' ? TOOLS : /$^/).test(String(url || ''));

const TEST = { id: 'test', at: null, name: 'Test order', phone: '', address: 'This is only a test. You can delete this line.', pincode: '', items: [{ name: 'Test product', qty: 1, price: 1 }], count: 1, total: 1, method: 'cod', paid: false, advance: 0, notes: '' };

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const itemText = (i) => [clean(i?.name), [i?.size, i?.color, i?.variant].map(clean).filter(Boolean).join(', ')].filter(Boolean).join(' - ') + ` x ${Number(i?.qty) || 1}`;
export const payText = (o) => (o.paid ? 'Paid online' : Number(o.advance) > 0 ? `Advance ${o.advance} paid, rest on delivery` : 'Cash on delivery');
/** India's date and time, written so that a sheet of any country reads the same day: 2027-01-05 14:05. */
export const indiaTime = (at) => new Date((at ? Date.parse(at) : Date.now()) + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ');

/** The order as the tools get it. */
export function orderJson(job) {
  const o = job.test ? { ...TEST, at: new Date().toISOString() } : job.order;
  return {
    event: 'order.new', test: Boolean(job.test), shop: clean(job.shop), order_id: String(o.id), created_at: o.at, created_at_india: indiaTime(o.at),
    customer_name: clean(o.name), customer_phone: clean(o.phone), address: clean(o.address), pincode: clean(o.pincode),
    items: (Array.isArray(o.items) ? o.items : []).slice(0, 100).map((i) => ({ name: clean(i?.name), size: clean(i?.size) || undefined, color: clean(i?.color) || undefined, qty: Number(i?.qty) || 1, price: Number(i?.price) || 0 })),
    items_text: (Array.isArray(o.items) ? o.items : []).slice(0, 100).map(itemText).join('; '),
    pieces: Number(o.count) || 0, total: Number(o.total) || 0, advance_paid: Number(o.advance) || 0, paid: Boolean(o.paid), payment: payText(o), notes: clean(o.notes),
  };
}

export const COLUMNS = ['Order', 'Date', 'Name', 'Phone', 'Address', 'PIN code', 'Items', 'Pieces', 'Total', 'Payment', 'Notes'];
// A cell that starts like a formula would be run by the sheet: a customer's words
// stay words.
const cell = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
/** The order as one line of the sheet, with the heading for an empty sheet. */
export function orderLine(job) {
  const o = orderJson(job);
  // With a # in front, a number like 1E234567 stays a name and is not counted out.
  const id = o.test ? `test ${o.created_at_india}` : `#${o.order_id.slice(0, 8).toUpperCase()}`;
  return { id, columns: COLUMNS,
    row: [id, cell(o.created_at_india), cell(o.customer_name), cell(o.customer_phone), cell(o.address), cell(o.pincode), cell(o.items_text), o.pieces, o.total, cell(o.payment), cell(o.notes)] };
}

/**
 * Sends one. { ok, status }: status is the answer's number, 0 when there was none.
 * Google answers a script's POST by sending the reader on to another address of
 * its own, where our script's "ok" is; a sheet that is not open to "Anyone" sends
 * to the sign-in page instead, which is a no.
 */
export async function sendOrder(job, fetcher = fetch) {
  if (!urlOk(job.item, job.url) || (!job.test && !job.order)) return { ok: false, status: 0 };
  const sheet = job.item === 'orders-sheet';
  try {
    const res = await fetcher(job.url, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sheet ? orderLine(job) : orderJson(job)) });
    if (!sheet) return { ok: res.status >= 200 && res.status < 300, status: res.status };
    const next = res.headers.get('location') || '';
    if (res.status !== 302 || !next.startsWith('https://script.googleusercontent.com/')) return { ok: false, status: res.status === 302 ? 401 : res.status };
    const back = await fetcher(next, { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    return { ok: back.status === 200 && (await back.text()).trim() === 'ok', status: back.status };
  } catch { return { ok: false, status: 0 }; }
}

/**
 * What the owner pastes into their own Google Sheet (Extensions > Apps Script). It
 * runs in their account, adds one line for an order and never the same order twice:
 * we send again when Google was slow to answer.
 */
export const SHEET_SCRIPT = `function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var order = JSON.parse(e.postData.contents);
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) { sheet.appendRow(order.columns); sheet.setFrozenRows(1); }
    var last = sheet.getLastRow();
    var ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getDisplayValues() : [];
    var known = ids.some(function (row) { return row[0] === order.id; });
    if (!known) sheet.appendRow(order.row);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}
`;
