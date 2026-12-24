// SQL files are applied by copy-paste into the Supabase editor. On Windows a
// clipboard copy can mis-read UTF-8 (Windows PowerShell 5.1 reads files as ANSI),
// turning '••••' into 'â€¢â€¢â€¢â€¢'. In a comment that is harmless; in code it
// silently changes what production returns. So: no non-ASCII outside comments
// in anything that changes the database. Display-only labels in read-only
// checks are allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');

const CHANGES_THE_DATABASE = [
  'supabase/orders-one-call-forward.sql',
  'supabase/orders-one-call-ROLLBACK.sql',
  'supabase/orders-phone-index-forward.sql',
  'supabase/orders-phone-index-ROLLBACK.sql',
  'supabase/manage-queue-forward.sql',
  'supabase/manage-queue-ROLLBACK.sql',
  'supabase/hotel-asks-forward.sql',
  'supabase/hotel-asks-ROLLBACK.sql',
  'supabase/hotel-fixes-forward.sql',
  'supabase/hotel-fixes-ROLLBACK.sql',
  'supabase/waiter-check-forward.sql',
  'supabase/order-kind-alerts-forward.sql',
  'supabase/order-kind-alerts-ROLLBACK.sql',
  'supabase/pin-bypass-closure-forward.sql',
  'supabase/pin-bypass-closure-ROLLBACK-EMERGENCY.sql',
  'supabase/pin-whatsapp-mask-fix.sql',
  'supabase/reviews-verified-forward.sql',
  'supabase/reviews-verified-rollback.sql',
  'supabase/payments-tracking.sql',
  'supabase/payments-tracking-rollback.sql',
  'supabase/payments-automation.sql',
  'supabase/payments-automation-rollback.sql',
  'supabase/payments-automation-schedule.sql',
  'supabase/meta-ads-mcp-forward.sql',
  'supabase/meta-ads-mcp-rollback.sql',
  'supabase/security-phase-1-forward.sql',
  'supabase/security-phase-1-ROLLBACK.sql',
  'supabase/orders-authenticated-insert-forward.sql',
  'supabase/orders-authenticated-insert-ROLLBACK.sql',
  'supabase/orders-authenticated-insert-PROOF.sql',
  'supabase/order-integrity-phase2-forward.sql',
  'supabase/order-integrity-phase2-ROLLBACK.sql',
  'supabase/security-phase-3a-forward.sql',
  'supabase/security-phase-3a-ROLLBACK.sql',
  'supabase/plan-entitlements-forward.sql',
  'supabase/plan-entitlements-ROLLBACK.sql',
  'supabase/plan-activation-forward.sql',
  'supabase/plan-activation-ROLLBACK.sql',
  'supabase/order-facts-forward.sql',
  'supabase/order-facts-ROLLBACK.sql',
  'supabase/paid-at-guard-forward.sql',
  'supabase/paid-at-guard-ROLLBACK.sql',
  'supabase/custom-domains-forward.sql',
  'supabase/custom-domains-ROLLBACK.sql',
  'supabase/custom-domains-lease-forward.sql',
  'supabase/custom-domains-lease-ROLLBACK.sql',
  'supabase/review-asks-forward.sql',
  'supabase/review-asks-ROLLBACK.sql',
  'supabase/review-asks-auto-forward.sql',
  'supabase/review-asks-auto-ROLLBACK.sql',
  'supabase/review-asks-schedule.sql',
  'supabase/subscription-sync-forward.sql',
  'supabase/subscription-sync-ROLLBACK.sql',
  'supabase/subscription-sync-schedule.sql',
  'supabase/sales-crm-forward.sql',
  'supabase/sales-crm-import.sql',
  'supabase/sales-crm-ROLLBACK.sql',
  'supabase/sales-crm-cutover.sql',
  'supabase/sales-crm-part2-forward.sql',
  'supabase/sales-crm-part2-ROLLBACK.sql',
  'supabase/sales-crm-part3-forward.sql',
  'supabase/sales-crm-part3-ROLLBACK.sql',
  'supabase/sales-crm-part3-schedule.sql',
  'supabase/sales-crm-part4-forward.sql',
  'supabase/sales-crm-part4-ROLLBACK.sql',
  'supabase/sales-crm-part4-schedule.sql',
  'supabase/sales-crm-training-v2.sql',
  'supabase/sales-crm-part5-forward.sql',
  'supabase/sales-crm-part5-ROLLBACK.sql',
  'supabase/admin-part1-forward.sql',
  'supabase/admin-part1-ROLLBACK.sql',
  'supabase/admin-part2-forward.sql',
  'supabase/admin-part2-ROLLBACK.sql',
  'supabase/admin-part3-forward.sql',
  'supabase/admin-part3-ROLLBACK.sql',
  'supabase/sales-crm-part6-forward.sql',
  'supabase/sales-crm-part6-ROLLBACK.sql',
  'supabase/salary-forward.sql',
  'supabase/salary-ROLLBACK.sql',
  'supabase/indiapost-sheet-forward.sql',
  'supabase/indiapost-sheet-ROLLBACK.sql',
  'supabase/self-delivered-forward.sql',
  'supabase/self-delivered-ROLLBACK.sql',
  'supabase/restaurant-forward.sql',
  'supabase/restaurant-ROLLBACK.sql',
  'supabase/crm-delete-person-forward.sql',
  'supabase/crm-delete-person-ROLLBACK.sql',
  'supabase/crm-first-login-forward.sql',
  'supabase/crm-first-login-ROLLBACK.sql',
  'supabase/admin-crm-people-forward.sql',
  'supabase/admin-crm-people-ROLLBACK.sql',
  'supabase/crm-profile-forward.sql',
  'supabase/crm-profile-ROLLBACK.sql',
  'supabase/crm-training-v3-forward.sql',
  'supabase/crm-training-v3-ROLLBACK.sql',
  'supabase/crm-leave-salary-forward.sql',
  'supabase/crm-leave-salary-ROLLBACK.sql',
  'supabase/admin-people-money-forward.sql',
  'supabase/admin-people-money-verify.sql',
  'supabase/admin-people-money-ROLLBACK.sql',
  'supabase/crm-department-scope-forward.sql',
  'supabase/crm-department-scope-verify.sql',
  'supabase/crm-department-scope-ROLLBACK.sql',
  'supabase/crm-team-lead-forward.sql',
  'supabase/crm-team-lead-verify.sql',
  'supabase/crm-team-lead-ROLLBACK.sql',
  'supabase/advance-part3-forward.sql',
  'supabase/advance-part3-verify.sql',
  'supabase/push-alerts-forward.sql',
  'supabase/push-alerts-verify.sql',
  'supabase/push-alerts-schedule.sql',
  'supabase/shop-rules-1-forward.sql',
  'supabase/shop-rules-1-verify.sql',
  'supabase/shop-rules-1-ROLLBACK.sql',
  'supabase/shop-rules-2-forward.sql',
  'supabase/shop-rules-2-verify.sql',
  'supabase/shop-rules-2-ROLLBACK.sql',
  'supabase/push-alerts-ROLLBACK.sql',
  'supabase/stock-back-forward.sql',
  'supabase/stock-back-verify.sql',
  'supabase/stock-back-ROLLBACK.sql',
];

for (const file of CHANGES_THE_DATABASE) {
  test(`${file}: code is plain ASCII (comments may not be)`, () => {
    const offending = read(file).split(/\r?\n/)
      .map((line, i) => [i + 1, line.replace(/--.*$/, '')])
      .filter(([, code]) => /[^\x00-\x7F]/.test(code))
      .map(([n, code]) => `${n}: ${code.trim()}`);
    assert.deepEqual(offending, []);
  });
}

test('the WhatsApp key mask is built from chr(8226), never pasted bullets', () => {
  for (const file of ['supabase/pin-bypass-closure-forward.sql',
                      'supabase/pin-bypass-closure-ROLLBACK-EMERGENCY.sql',
                      'supabase/pin-whatsapp-mask-fix.sql']) {
    assert.match(read(file), /repeat\(chr\(8226\), 4\) \|\| right\(w\.api_key, 4\)/, file);
  }
});
