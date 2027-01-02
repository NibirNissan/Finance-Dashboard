import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths, cleanPhone, cleanTrxId, featureUnlocked, isMobileNumber, planIsActive, renewedExpiry } from "./plans.ts";
import type { PlanHolder } from "./plans.ts";

const now = new Date("2027-01-02T06:00:00Z");
const holder = (plan: string, expiry: string | null, role: "user" | "admin" = "user"): PlanHolder => ({
  role,
  subscriptionPlan: plan,
  subscriptionExpiry: expiry ? new Date(expiry) : null,
});
const both = ["income", "family"];

test("a paid plan counts only until it runs out", () => {
  assert.equal(planIsActive(holder("monthly", "2027-01-03T00:00:00Z"), now), true);
  assert.equal(planIsActive(holder("monthly", "2027-01-01T00:00:00Z"), now), false);
  assert.equal(planIsActive(holder("monthly", null), now), false);
  assert.equal(planIsActive(holder("free", "2028-01-01T00:00:00Z"), now), false);
});

test("locked features open for payers and admins, and for everyone when the lock is off", () => {
  const free = holder("free", null);
  assert.equal(featureUnlocked(free, "income", both, now), false);
  assert.equal(featureUnlocked(free, "income", ["family"], now), true);
  assert.equal(featureUnlocked(free, "family", ["family"], now), false);
  assert.equal(featureUnlocked(holder("yearly", "2027-06-01T00:00:00Z"), "family", both, now), true);
  assert.equal(featureUnlocked(holder("free", null, "admin"), "income", both, now), true);
});

test("months end on the last day when the next one is shorter", () => {
  assert.equal(addMonths(new Date("2027-01-31T10:00:00Z"), 1).toISOString(), "2027-02-28T10:00:00.000Z");
  assert.equal(addMonths(new Date("2027-11-15T10:00:00Z"), 12).toISOString(), "2028-11-15T10:00:00.000Z");
  assert.equal(addMonths(new Date("2027-01-15T10:00:00Z"), -1).toISOString(), "2026-12-15T10:00:00.000Z");
});

test("renewing early keeps the days left, renewing late starts today", () => {
  assert.equal(renewedExpiry(holder("monthly", "2027-01-20T00:00:00Z"), 1, now).toISOString(), "2027-02-20T00:00:00.000Z");
  assert.equal(renewedExpiry(holder("monthly", "2026-12-20T00:00:00Z"), 1, now).toISOString(), "2027-02-02T06:00:00.000Z");
});

test("numbers and transaction IDs are read however they are typed", () => {
  for (const typed of ["01712345678", "+880 1712-345678", "০১৭১২৩৪৫৬৭৮", "008801712345678"]) {
    assert.equal(cleanPhone(typed), "01712345678");
  }
  assert.equal(isMobileNumber(cleanPhone("0171234567")), false);
  assert.equal(cleanTrxId(" bgd7 k2lm9x "), "BGD7K2LM9X");
});
