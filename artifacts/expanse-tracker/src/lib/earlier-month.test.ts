import assert from "node:assert/strict";
import { test } from "node:test";
import type { Expense } from "@workspace/api-client-react";
import { lastMonthWithExpenses } from "./earlier-month.ts";

const on = (...dates: string[]) => dates.map((date) => ({ date }) as Expense);

test("an empty January points back to December", () => {
  const expenses = on("2026-11-30", "2026-12-31T00:00:00.000Z", "2026-12-01");
  assert.equal(lastMonthWithExpenses(expenses, "2027-01"), "2026-12");
});

test("months without expenses are skipped, and later ones don't count", () => {
  const expenses = on("2026-09-05", "2027-02-01");
  assert.equal(lastMonthWithExpenses(expenses, "2027-01"), "2026-09");
  assert.equal(lastMonthWithExpenses(expenses, "2026-09"), undefined);
});
