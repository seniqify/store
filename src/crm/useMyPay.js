// My own pay data and this month's estimate, shared by My pay and My account.
// Worked out on this phone from my own attendance, incentives and visits with
// the same rules Admin uses (utils/payroll.js), so it matches the payslip.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { myPay, attendanceBetween, listHolidays, listLeave, workDays, listIncentives, visitsBetween, leaveBookData } from './crmService.js';
import { istDate, istInstant } from './crmLogic.js';
import { computePay, monthOf, monthEnd } from '../utils/payroll.js';
import { leaveBook } from '../utils/leaveBook.js';

export function useMyPay(me) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    setErr('');
    const today = istDate();
    const month = monthOf(today);
    const end = monthEnd(month);
    try {
      const [pay, rows, holidays, leave, works, incs, visits, book] = await Promise.all([
        myPay(), attendanceBetween(month, end), listHolidays(), listLeave(), workDays(month, today < end ? today : end), listIncentives(),
        me.role === 'field' ? visitsBetween(new Date(istInstant(month)).toISOString(), new Date(istInstant(end) + 86400000).toISOString()) : Promise.resolve([]),
        leaveBookData(me.user_id),
      ]);
      setD({ today, month, pay, rows, holidays, leave, works, incs: incs.filter((i) => i.staff_id === me.user_id), visits, book });
    } catch (x) { setErr(x.message); }
  }, [me.role, me.user_id]);
  useEffect(() => { Promise.resolve().then(load); }, [load]);
  return { d, err, load };
}

/** This month so far, or null when no salary is set up. */
export function usePayEstimate(d, me, settings) {
  return useMemo(() => {
    if (!d?.pay?.person) return null;
    const inSlips = new Set((d.pay.slips || []).filter((s) => s.status === 'approved').flatMap((s) => (s.incentives || []).map((i) => i.lead_id)));
    const incentives = d.incs.filter((i) => i.status === 'earned' && !inSlips.has(i.lead_id)).map((i) => ({ lead_id: i.lead_id, staff_id: i.staff_id, amount: i.incentive, status: 'earned', shop: i.sales_leads?.shop_name }));
    const visits = (d.visits || []).filter((v) => v.review !== 'rejected').map((v) => ({ ...v, at: v.created_at }));
    // Paid leave carried in: the same book the CRM shows (months not yet on a payslip included).
    const bp = d.book?.people?.find((p) => p.user_id === me.user_id);
    const carried = bp ? leaveBook({ person: bp, rules: d.book.rules, slips: bp.slips, leaves: d.book.leaves, holidays: d.book.holidays, comp: d.book.comp, today: d.today, target: d.month }).carryInto(d.month) : null;
    return computePay({
      month: d.month, today: d.today, staff: me, person: d.pay.person, rules: d.pay.settings, workRules: settings?.work,
      attendance: d.rows, holidays: d.holidays, leaves: d.leave, works: d.works, visits, incentives, advances: (d.pay.advances || []).map((a) => ({ ...a, user_id: me.user_id })),
      leaveLeft: carried ?? d.pay.leave_left ?? null,
    });
  }, [d, me, settings]);
}
