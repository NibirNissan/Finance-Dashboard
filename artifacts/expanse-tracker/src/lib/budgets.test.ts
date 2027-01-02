import assert from "node:assert/strict";
import { test } from "node:test";
import { budgetUse, limitsFrom } from "./budgets.ts";

test("warns from 80% and is over only past the limit", () => {
  assert.deepEqual(budgetUse(0, 5000), { state: "ok", percent: 0, left: 5000 });
  assert.deepEqual(budgetUse(3999.99, 5000), { state: "ok", percent: 79, left: 1000.01 });
  assert.deepEqual(budgetUse(4000, 5000), { state: "near", percent: 80, left: 1000 });
  assert.deepEqual(budgetUse(5000, 5000), { state: "near", percent: 100, left: 0 });
  assert.deepEqual(budgetUse(5000.01, 5000), { state: "over", percent: 100, left: -0.01 });
});

test("decimal rounding does not push a category over", () => {
  assert.deepEqual(budgetUse(0.1 + 0.2, 0.3), { state: "near", percent: 100, left: 0 });
});

test("empty and zero mean no limit", () => {
  assert.deepEqual(limitsFrom({ Bazar: "5000", Food: "", Transport: "0", Health: "0.", Other: "99.5" }), [
    { category: "Bazar", amount: 5000 },
    { category: "Other", amount: 99.5 },
  ]);
});
