/**
 * Draws one PocketLink GST invoice as an A4 PDF from invoiceView()'s lines
 * (shared/invoice.mjs). pdf-lib is passed in, so this file imports nothing:
 * the invoice-pdf edge function hands it pdf-lib from esm.sh, the tests from
 * npm. Standard Helvetica only (WinAnsi text: invoiceView makes it safe).
 */

const A4 = [595.28, 841.89];
const M = 40;                         // page margin
const INK = [0.07, 0.09, 0.15];
const MUTED = [0.29, 0.33, 0.39];
const LINE = [0.82, 0.84, 0.86];
const SOFT = [0.95, 0.96, 0.96];
const GREEN = [0.09, 0.4, 0.2];

/** Break text into lines no wider than maxW at this font size. */
export function wrapText(font, text, size, maxW) {
  const words = String(text || '').split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) <= maxW || !cur) cur = next;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

export async function drawInvoicePdf(PDFLib, view, logoPng) {
  const { PDFDocument, StandardFonts, rgb } = PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle(`Tax invoice ${view.number}`);
  doc.setAuthor(view.seller[0] || 'PocketLink');
  doc.setCreator('PocketLink');
  const page = doc.addPage(A4);
  const [W, H] = A4;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const c = (a) => rgb(a[0], a[1], a[2]);
  // y is measured from the TOP of the page; pdf-lib counts from the bottom.
  const text = (s, x, top, size = 9, f = font, color = INK) => page.drawText(String(s), { x, y: H - top - size, size, font: f, color: c(color) });
  const right = (s, xr, top, size = 9, f = font, color = INK) => text(s, xr - f.widthOfTextAtSize(String(s), size), top, size, f, color);
  const rect = (x, top, w, h, fill, border) => page.drawRectangle({ x, y: H - top - h, width: w, height: h, color: fill ? c(fill) : undefined, borderColor: border ? c(border) : undefined, borderWidth: border ? 0.8 : 0 });
  const hline = (x1, x2, top, color = LINE) => page.drawLine({ start: { x: x1, y: H - top }, end: { x: x2, y: H - top }, thickness: 0.8, color: c(color) });

  // ── Header ────────────────────────────────────────────────────────────────
  let top = M;
  if (logoPng) {
    try {
      const img = await doc.embedPng(logoPng);
      const h = 30;
      page.drawImage(img, { x: M, y: H - top - h, width: (img.width / img.height) * h, height: h });
    } catch { text('PocketLink', M, top + 4, 20, bold, GREEN); }
  } else {
    text('PocketLink', M, top + 4, 20, bold, GREEN);
  }
  right('TAX INVOICE', W - M, top, 18, bold);
  right('Original for recipient', W - M, top + 24, 8.5, font, MUTED);
  const paidW = bold.widthOfTextAtSize('PAID', 8.5) + 16;
  rect(W - M - paidW, top + 40, paidW, 16, [0.86, 0.99, 0.91]);
  right('PAID', W - M - 8, top + 44, 8.5, bold, GREEN);

  top = M + 44;
  view.seller.forEach((s, i) => { text(s, M, top + i * 12.5, i === 0 ? 10 : 8.5, i === 0 ? bold : font, i === 0 ? INK : MUTED); });
  top += Math.max(view.seller.length * 12.5, 40) + 14;

  // ── Billed to | invoice details ──────────────────────────────────────────
  const boxW = (W - 2 * M - 14) / 2;
  const buyerLines = view.buyer.flatMap((s, i) => wrapText(i === 0 ? bold : font, s, i === 0 ? 10 : 8.5, boxW - 24).map((t) => [t, i === 0]));
  const boxH = Math.max(28 + buyerLines.length * 12.5, 28 + view.meta.length * 15) + 8;
  rect(M, top, boxW, boxH, null, LINE);
  text('BILLED TO', M + 12, top + 10, 7.5, bold, MUTED);
  buyerLines.forEach(([t, isName], i) => text(t, M + 12, top + 26 + i * 12.5, isName ? 10 : 8.5, isName ? bold : font, isName ? INK : MUTED));
  const mx = M + boxW + 14;
  rect(mx, top, boxW, boxH, null, LINE);
  view.meta.forEach(([k, v], i) => {
    text(k, mx + 12, top + 12 + i * 15, 8.5, font, MUTED);
    right(v, mx + boxW - 12, top + 12 + i * 15, 8.5, bold);
  });
  top += boxH + 18;

  // ── The line ──────────────────────────────────────────────────────────────
  const it = view.item;
  // No SAC code yet (the founder's call, 2026-12-19): the column is left out, not shown empty.
  const sac = Boolean(it.sac);
  const cols = (view.sameState
    ? [['#', 12, 'l'], ['Description', 0, 'l'], ['SAC', 42, 'l'], ['Qty', 22, 'r'], ['Taxable value', 62, 'r'], ['CGST 9%', 50, 'r'], ['SGST 9%', 50, 'r'], ['Amount', 58, 'r']]
    : [['#', 12, 'l'], ['Description', 0, 'l'], ['SAC', 42, 'l'], ['Qty', 22, 'r'], ['Taxable value', 66, 'r'], ['IGST 18%', 62, 'r'], ['Amount', 66, 'r']])
    .filter(([h]) => sac || h !== 'SAC');
  const fixed = cols.reduce((a, [, w]) => a + w, 0);
  const tableW = W - 2 * M;
  // 8pt inside each edge of the table, 8pt between columns.
  cols[1][1] = tableW - fixed - 8 * (cols.length - 1) - 16;
  const xs = [];
  let x = M + 8;
  for (const col of cols) { xs.push(x); x += col[1] + 8; }
  const cell = (i, s, t, f = font, size = 8.5, color = INK) => (cols[i][2] === 'r' ? right(s, xs[i] + cols[i][1], t, size, f, color) : text(s, xs[i], t, size, f, color));
  rect(M, top, tableW, 22, SOFT, LINE);
  cols.forEach(([h], i) => cell(i, h, top + 7, bold, 8));
  top += 22;
  const descLines = wrapText(bold, it.description, 9, cols[1][1]);
  const perLines = it.period ? wrapText(font, it.period, 8, cols[1][1]) : [];
  const rowH = Math.max(30, 12 + descLines.length * 12 + perLines.length * 11);
  rect(M, top, tableW, rowH, null, LINE);
  cell(0, '1', top + 9);
  descLines.forEach((d, i) => text(d, xs[1], top + 9 + i * 12, 9, bold));
  perLines.forEach((p, i) => text(p, xs[1], top + 9 + descLines.length * 12 + i * 11, 8, font, MUTED));
  const vals = [...(sac ? [it.sac] : []), ...(view.sameState ? [it.qty, it.taxable, it.cgst, it.sgst, it.amount] : [it.qty, it.taxable, it.igst, it.amount])];
  vals.forEach((v, k) => cell(k + 2, v, top + 9, k === vals.length - 1 ? bold : font));
  top += rowH;
  rect(M, top, tableW, 22, SOFT, LINE);
  cell(1, 'Total (Rs.)', top + 7, bold);
  const tots = view.sameState ? [it.taxable, it.cgst, it.sgst, it.amount] : [it.taxable, it.igst, it.amount];
  tots.forEach((v, k) => cell(cols.length - tots.length + k, v, top + 7, bold));
  top += 22 + 18;

  // ── In words | totals ────────────────────────────────────────────────────
  const leftW = tableW - 210;
  const wordLines = wrapText(font, `In words: ${view.words}`, 9, leftW);
  wordLines.forEach((w, i) => text(w, M, top + i * 13, 9, i === 0 ? font : font));
  const noteLines = wrapText(font, view.note, 8.5, leftW);
  noteLines.forEach((n, i) => text(n, M, top + wordLines.length * 13 + 6 + i * 12, 8.5, font, MUTED));
  const tx = W - M - 190;
  text('Taxable value', tx, top, 9, font, MUTED); right(`Rs. ${view.totals.taxable}`, W - M, top, 9);
  text('GST 18%', tx, top + 16, 9, font, MUTED); right(`Rs. ${view.totals.gst}`, W - M, top + 16, 9);
  hline(tx, W - M, top + 34);
  text('Paid', tx, top + 42, 12, bold); right(`Rs. ${view.totals.total}`, W - M, top + 42, 12, bold);
  top += Math.max(62, wordLines.length * 13 + 6 + noteLines.length * 12) + 16;

  // ── Payment ───────────────────────────────────────────────────────────────
  rect(M, top, tableW, 40, null, LINE);
  const pw = tableW / view.payment.length;
  view.payment.forEach(([k, v], i) => {
    text(k, M + 12 + i * pw, top + 8, 8, font, MUTED);
    text(v, M + 12 + i * pw, top + 21, 9, bold);
  });
  top += 40;

  // ── Footer ───────────────────────────────────────────────────────────────
  const fy = H - M - 64;
  hline(M, W - M, fy);
  text('This is a computer-generated invoice.', M, fy + 12, 8, font, MUTED);
  text('All your invoices: PocketLink dashboard > Settings > Billing and invoices.', M, fy + 25, 8, font, MUTED);
  right(view.signFor, W - M, fy + 12, 8.5, font, MUTED);
  right('Authorised signatory', W - M, fy + 44, 8.5, bold);
  return doc.save();
}
