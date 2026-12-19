// Invoices: PocketLink's own GST invoices, one for every payment a shop makes
// to PocketLink (plan, renewal, Coins). PocketLink's seller details and the
// switch that starts invoicing (Owner only), the month's register and totals,
// each invoice's PDF, and an export for the monthly GST return.
// The database makes, numbers and locks every invoice (supabase/invoices-forward.sql).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAdmin } from './adminContext.js';
import { plSeller, plSellerSave, plInvoices, plIssueWaiting, plInvoicePdf, plInvoiceResend } from './adminService.js';
import { inr, num, canDo } from './adminLogic.js';
import { Kpi, Panel, Spinner, Notice, Empty, Chip } from './ui.jsx';
import { btn, input, label, th, td } from './adminStyles.js';
import { STATES, gstinValid, stateFromGstin, cleanGstin, rupees, indiaDate, stateLabel, invoicesCsv } from '../../shared/invoice.mjs';

const STATE_LIST = Object.entries(STATES).sort((a, b) => a[1].localeCompare(b[1]));
const FIELDS = ['legal_name', 'gstin', 'address', 'city', 'pincode', 'state_code', 'email', 'phone', 'sac_plan', 'sac_coins', 'prefix'];

/** The last 12 months, newest first: { key: '2026-12', label: 'December 2026', from, to }. */
function months(now = new Date()) {
  const ist = new Date(now.getTime() + 330 * 60000);
  const out = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - i, 1));
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    out.push({
      key: d.toISOString().slice(0, 7),
      label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
      from: d.toISOString().slice(0, 10),
      to: end.toISOString().slice(0, 10),
    });
  }
  return out;
}

export default function AdminInvoices() {
  const { me, path } = useAdmin();
  const monthList = useMemo(() => months(), []);
  const [month, setMonth] = useState(monthList[0].key);
  const [seller, setSeller] = useState(null);
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [pdfBusy, setPdfBusy] = useState('');

  const cur = monthList.find((m) => m.key === month) || monthList[0];
  const load = useCallback(() => Promise.all([plSeller(), plInvoices(cur.from, cur.to)])
    .then(([s, list]) => {
      setSeller(s);
      setF((old) => old || Object.fromEntries([...FIELDS.map((k) => [k, s?.[k] || '']), ['enabled', Boolean(s?.enabled)], ['invoice_first_account', Boolean(s?.invoice_first_account)]]));
      setD(list);
    })
    .catch((x) => setErr(x.message)), [cur.from, cur.to]);
  useEffect(() => {
    Promise.all([plSeller(), plInvoices(cur.from, cur.to)])
      .then(([s, list]) => {
        setSeller(s);
        setF((old) => old || Object.fromEntries([...FIELDS.map((k) => [k, s?.[k] || '']), ['enabled', Boolean(s?.enabled)], ['invoice_first_account', Boolean(s?.invoice_first_account)]]));
        setD(list);
      })
      .catch((x) => setErr(x.message));
  }, [cur.from, cur.to]);

  if (err) return <Notice>{err}</Notice>;
  if (!seller || !d || !f) return <Spinner />;

  const canEdit = Boolean(seller.can_edit);
  const canIssue = canDo(me.role, 'plan');
  const gstin = cleanGstin(f.gstin);
  const gstinOk = !gstin || gstinValid(gstin);
  const set = (k) => (e) => { setMsg(null); setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }); };
  const missing = seller.missing || [];
  const t = d.totals || {};

  const save = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const r = await plSellerSave({ ...f, gstin, state_code: stateFromGstin(gstin) || f.state_code, prefix: String(f.prefix || '').toUpperCase() }, reason);
      setMsg({ kind: 'ok', text: r.issued ? `Saved. ${num(r.issued)} waiting ${r.issued === 1 ? 'payment was' : 'payments were'} invoiced.` : 'Saved.' });
      setReason('');
      setF(null);
      await load();
    } catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };
  const issueNow = async () => {
    setBusy(true); setMsg(null);
    try { const n = await plIssueWaiting(); setMsg({ kind: 'ok', text: n ? `${num(n)} invoiced.` : 'Nothing could be invoiced yet. Check the seller details.' }); await load(); }
    catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setBusy(false); }
  };
  const exportCsv = () => {
    const blob = new Blob([String.fromCharCode(0xfeff) + invoicesCsv(d.rows || [])], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href; a.download = `PocketLink invoices ${cur.key}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  };
  const resend = async (r) => {
    setPdfBusy(r.id); setMsg(null);
    try { await plInvoiceResend(r.id); setMsg({ kind: 'ok', text: `${r.invoice_no} will be sent on WhatsApp again in a few minutes.` }); await load(); }
    catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setPdfBusy(''); }
  };
  const WA = { sent: ['ok', 'Sent'], failed: ['bad', 'Failed'], pending: ['warn', 'Sending'], off: ['off', 'Off'] };
  const pdf = async (r) => {
    setPdfBusy(r.id);
    try { await plInvoicePdf(r.id, r.invoice_no); } catch (x) { setMsg({ kind: 'error', text: x.message }); } finally { setPdfBusy(''); }
  };

  const rows = d.rows || [];
  return (
    <div className="space-y-5 max-w-[1300px]">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[26px] font-extrabold">Invoices</h1>
          <p className="m-0 mt-1 text-[14px] text-[#8fa69a]">A GST invoice for every payment into PocketLink's own Razorpay account: plans, renewals and Coins.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="inv-month" className="sr-only">Month</label>
          <select id="inv-month" className={`${input} w-48`} value={month} onChange={(e) => { setMonth(e.target.value); setD(null); }}>
            {monthList.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </select>
          <button type="button" className={btn.primary} onClick={exportCsv} disabled={!t.count}>Export for GST (Excel)</button>
        </div>
      </header>

      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}

      {!seller.enabled && (
        <Notice kind="warn">
          Invoicing is off. {seller.waiting ? `${num(seller.waiting)} ${seller.waiting === 1 ? 'payment is' : 'payments are'} waiting and will be invoiced, oldest first, the moment it is switched on.` : 'Payments will wait until it is switched on.'}
          {missing.length ? ` Still needed: ${missing.join(', ')}.` : ''}
        </Notice>
      )}
      {seller.enabled && seller.waiting > 0 && (
        <Notice kind="warn">
          {num(seller.waiting)} {seller.waiting === 1 ? 'payment has' : 'payments have'} no invoice yet.{' '}
          {canIssue && <button type="button" className={btn.small} onClick={issueNow} disabled={busy}>Invoice them now</button>}
        </Notice>
      )}

      <section aria-label="This month" className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        <Kpi label="Invoices" value={num(t.count)} sub={cur.label} />
        <Kpi label="Collected" value={inr((t.amount || 0) / 100)} />
        <Kpi label="Taxable value" value={`₹${rupees(t.taxable)}`} />
        <Kpi label="CGST + SGST" value={`₹${rupees((t.cgst || 0) + (t.sgst || 0))}`} />
        <Kpi label="IGST" value={`₹${rupees(t.igst)}`} />
      </section>

      <div className="flex flex-wrap gap-5 items-start">
        <Panel title="Register" className="flex-[2_1_620px] min-w-0 overflow-hidden" right={<Chip tone={seller.enabled ? 'ok' : 'warn'}>{seller.enabled ? 'Invoicing on' : 'Invoicing off'}</Chip>}>
          {!rows.length ? <Empty>No invoices in {cur.label}.</Empty> : (
            <div className="overflow-x-auto"><table className="w-full border-collapse text-[13.5px]">
              <thead><tr>
                <th scope="col" className={th}>Invoice</th><th scope="col" className={th}>Date</th><th scope="col" className={th}>Shop</th>
                <th scope="col" className={th}>For</th><th scope="col" className={`${th} text-right`}>Taxable</th><th scope="col" className={`${th} text-right`}>GST</th>
                <th scope="col" className={`${th} text-right`}>Total</th><th scope="col" className={th}>WhatsApp</th><th scope="col" className={th}><span className="sr-only">PDF</span></th>
              </tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className={`${td} text-left font-semibold`}>{r.status === 'issued' ? r.invoice_no : <Chip tone="warn">Waiting</Chip>}</th>
                  <td className={td}>{indiaDate(r.issued_at || r.paid_at)}</td>
                  <td className={td}>{r.store_slug ? <Link to={path(`stores/${r.store_slug}`)} className="text-[#e7efe9] no-underline hover:underline">{r.buyer?.name || r.store_slug}</Link> : (r.buyer?.name || 'No shop yet')}</td>
                  <td className={td}>{r.description}</td>
                  <td className={`${td} text-right`}>{r.status === 'issued' ? rupees(r.taxable_paise) : ''}</td>
                  <td className={`${td} text-right`}>{r.status === 'issued' ? `${rupees((r.cgst_paise || 0) + (r.sgst_paise || 0) + (r.igst_paise || 0))} ${r.igst_paise ? 'IGST' : 'C+S'}` : ''}</td>
                  <td className={`${td} text-right font-bold`}>{rupees(r.amount_paise)}</td>
                  <td className={td} title={r.wa_error || ''}>
                    {r.status === 'issued' && <Chip tone={(WA[r.wa_status] || WA.pending)[0]}>{(WA[r.wa_status] || WA.pending)[1]}</Chip>}
                    {r.status === 'issued' && canIssue && (r.wa_status === 'failed' || r.wa_status === 'sent') && (
                      <button type="button" className={`${btn.small} ml-2`} onClick={() => resend(r)} disabled={pdfBusy === r.id}>Send again</button>
                    )}
                  </td>
                  <td className={td}>{r.status === 'issued' && <button type="button" className={btn.small} onClick={() => pdf(r)} disabled={pdfBusy === r.id} aria-label={`PDF of ${r.invoice_no}`}>{pdfBusy === r.id ? '…' : 'PDF'}</button>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <p className="m-0 px-4 py-3 text-[12.5px] text-[#8fa69a] border-t border-[#18231d]">C+S = CGST 9% + SGST 9% (shop in PocketLink's state). IGST 18% for other states. {seller.skipped ? `${num(seller.skipped)} payments into the first Razorpay account are not invoiced here.` : ''}</p>
        </Panel>

        <Panel title="PocketLink's details on invoices" className="flex-[1_1_380px] min-w-0">
          <form onSubmit={save} className="p-4 space-y-3">
            {!canEdit && <Notice kind="warn">Only the Owner can change these.</Notice>}
            <fieldset disabled={!canEdit || busy} className="space-y-3 border-0 p-0 m-0">
              <div><label className={label} htmlFor="s-name">Legal name (as on the GST certificate)</label><input id="s-name" className={input} value={f.legal_name} onChange={set('legal_name')} /></div>
              <div><label className={label} htmlFor="s-gstin">GSTIN</label><input id="s-gstin" className={`${input} uppercase`} value={f.gstin} onChange={set('gstin')} aria-invalid={!gstinOk} />
                {gstin && <p className={`m-0 mt-1 text-[12.5px] ${gstinOk ? 'text-emerald-300' : 'text-red-300'}`}>{gstinOk ? stateLabel(stateFromGstin(gstin)) : 'Not a valid GSTIN yet.'}</p>}</div>
              <div><label className={label} htmlFor="s-addr">Registered address</label><input id="s-addr" className={input} value={f.address} onChange={set('address')} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={label} htmlFor="s-city">City</label><input id="s-city" className={input} value={f.city} onChange={set('city')} /></div>
                <div><label className={label} htmlFor="s-pin">PIN code</label><input id="s-pin" inputMode="numeric" className={input} value={f.pincode} onChange={set('pincode')} /></div>
              </div>
              <div><label className={label} htmlFor="s-state">State</label>
                <select id="s-state" className={input} value={stateFromGstin(gstin) || f.state_code} onChange={set('state_code')} disabled={Boolean(stateFromGstin(gstin))}>
                  <option value="">Choose</option>{STATE_LIST.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </select></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={label} htmlFor="s-email">Billing email</label><input id="s-email" className={input} value={f.email} onChange={set('email')} placeholder="billing@pocketlink.store" /></div>
                <div><label className={label} htmlFor="s-phone">Support phone</label><input id="s-phone" className={input} value={f.phone} onChange={set('phone')} /></div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div><label className={label} htmlFor="s-sacp">SAC, plan <span className="font-normal text-gray-400">(optional)</span></label><input id="s-sacp" inputMode="numeric" className={input} value={f.sac_plan} onChange={set('sac_plan')} placeholder="6 digits" /></div>
                <div><label className={label} htmlFor="s-sacc">SAC, Coins <span className="font-normal text-gray-400">(optional)</span></label><input id="s-sacc" inputMode="numeric" className={input} value={f.sac_coins} onChange={set('sac_coins')} placeholder="6 digits" /></div>
                <div><label className={label} htmlFor="s-pre">Prefix</label><input id="s-pre" className={`${input} uppercase`} value={f.prefix} onChange={set('prefix')} maxLength={3} /></div>
              </div>
              <p className="m-0 text-[12.5px] text-[#8fa69a]">Numbers look like {String(f.prefix || 'PL').toUpperCase()}/26-27/000001 and start again each April. The prefix cannot change once an invoice uses it.</p>
              <label className="flex items-start gap-2.5 text-[13.5px]"><input type="checkbox" className="mt-0.5 w-4 h-4 accent-emerald-500" checked={f.enabled} onChange={set('enabled')} /><span><b>Invoicing on.</b> Waiting payments are invoiced at once, oldest first.</span></label>
              <label className="flex items-start gap-2.5 text-[13.5px]"><input type="checkbox" className="mt-0.5 w-4 h-4 accent-emerald-500" checked={f.invoice_first_account} onChange={set('invoice_first_account')} /><span>Also invoice payments into the first Razorpay account (only if that money belongs to this GSTIN).</span></label>
              <div><label className={label} htmlFor="s-why">Why are you changing this?</label><input id="s-why" className={input} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Details from the GST certificate" /></div>
              <button type="submit" className={`${btn.primary} w-full`} disabled={!reason.trim() || !gstinOk}>{busy ? 'Saving…' : 'Save'}</button>
            </fieldset>
          </form>
        </Panel>
      </div>
    </div>
  );
}
