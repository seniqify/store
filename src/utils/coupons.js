/**
 * Promo codes for PocketLink's packages. The codes themselves live in
 * shared/plan-coupons.mjs, which the subscription function reads too.
 *
 *   free      a package free for some days; after that the shop goes through
 *             the usual "plan ended" steps until it picks a package.
 *   discount  rupees off one package, taken off by Razorpay at payment.
 */
import { PLAN_COUPONS, planCoupon, couponFor } from '../../shared/plan-coupons.mjs';

export const COUPONS = PLAN_COUPONS;
export { couponFor };

/** Returns the coupon definition for a code, or null if invalid. Case-insensitive. */
export function validateCoupon(code) {
  return planCoupon(code);
}
