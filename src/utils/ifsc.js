// Bank and branch from an IFSC, for the salary bank details (CRM and Admin).
// Razorpay's free public lookup; an IFSC names a bank branch, nothing personal.

/** 'SBIN0001234' when it looks like an IFSC, else ''. */
export const cleanIfsc = (v) => {
  const s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s) ? s : '';
};

/** 'State Bank of India, Navi Peth' or '' when unknown or offline. */
export async function ifscLookup(ifsc) {
  const code = cleanIfsc(ifsc);
  if (!code) return '';
  try {
    const r = await fetch(`https://ifsc.razorpay.com/${code}`);
    if (!r.ok) return '';
    const j = await r.json();
    return [j.BANK, j.BRANCH].filter(Boolean).join(', ').slice(0, 120);
  } catch { return ''; }
}
