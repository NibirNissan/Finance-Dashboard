/** What a paid plan unlocks. Adding expenses is free for everyone. */
export const PAID_FEATURES = ["income", "family"] as const;
export type PaidFeature = (typeof PAID_FEATURES)[number];

export const FREE_PLAN = "free";

export interface PlanHolder {
  role: "user" | "admin";
  subscriptionPlan: string;
  subscriptionExpiry: Date | null;
}

export function planIsActive(user: PlanHolder, now = new Date()): boolean {
  return user.subscriptionPlan !== FREE_PLAN && user.subscriptionExpiry !== null && user.subscriptionExpiry > now;
}

export function featureUnlocked(
  user: PlanHolder,
  feature: PaidFeature,
  lockedFeatures: string[],
  now = new Date(),
): boolean {
  return !lockedFeatures.includes(feature) || user.role === "admin" || planIsActive(user, now);
}

/** The same day some months away, or that month's last day when it is shorter. */
export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** Paying early adds to the time left instead of losing it. */
export function renewedExpiry(user: PlanHolder, months: number, now = new Date()): Date {
  return addMonths(planIsActive(user, now) ? user.subscriptionExpiry! : now, months);
}

const BANGLA_ZERO = 0x09e6;

/** People type numbers in Bangla digits, with +88, spaces or dashes. */
export function cleanPhone(typed: string): string {
  return typed
    .replace(/[০-৯]/g, (digit) => String(digit.charCodeAt(0) - BANGLA_ZERO))
    .replace(/[^\d]/g, "")
    .replace(/^(00)?88(?=01)/, "");
}

export const isMobileNumber = (phone: string) => /^01[3-9]\d{8}$/.test(phone);

/** One spelling per transaction, so the same one can't be sent twice. */
export const cleanTrxId = (typed: string) => typed.replace(/\s/g, "").toUpperCase();
