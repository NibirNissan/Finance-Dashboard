import assert from "node:assert/strict";
import { test } from "node:test";
import type { Income } from "@workspace/api-client-react";
import { filterIncomes, groupBy, groupIncomesByMonth, knownSpelling, namesByUse } from "./income-stats.ts";

let id = 0;
const income = (client: string, amount: number, method: string, date: string, more: Partial<Income> = {}): Income => ({
  id: ++id, client, amount, method, date: `${date}T00:00:00.000Z`, kind: "freelance", work: null, note: null, createdAt: `${date}T10:00:00.000Z`, ...more,
});
const INCOMES = [
  income("Rahim Studio", 5000, "bKash", "2026-11-30", { work: "Logo design" }),
  income("rahim studio", 7000, "Bank", "2026-12-02"),
  income("Acme", 30000, "Payoneer", "2026-12-20", { note: "$250" }),
  income("Karim", 1000, "bKash", "2027-01-01", { kind: "business" }),
];

test("one client whatever the capitals, biggest total first", () => {
  assert.deepEqual(groupBy(INCOMES, "client").map((g) => [g.name, g.total, g.incomes.length]), [
    ["Acme", 30000, 1],
    ["rahim studio", 12000, 2],
    ["Karim", 1000, 1],
  ]);
});

test("a known client keeps its spelling", () => {
  assert.equal(knownSpelling("  ACME ", ["Acme"]), "Acme");
  assert.equal(knownSpelling(" New  Client ", ["Acme"]), "New Client");
});

test("methods used most come first", () => {
  assert.equal(namesByUse(INCOMES, "method")[0], "bKash");
});

test("search looks at the work and note, together with the filters", () => {
  const find = (text: string, client: string | null = null, method: string | null = null) =>
    filterIncomes(INCOMES, { text, client, method, kind: null }).map((i) => i.amount);
  assert.deepEqual(find("logo"), [5000]);
  assert.deepEqual(find("$250"), [30000]);
  assert.deepEqual(find("", "Rahim Studio"), [7000, 5000]);
  assert.deepEqual(find("", "Rahim Studio", "Bank"), [7000]);
});

test("one kind of earning on its own", () => {
  const filter = { text: "", client: null, method: null, kind: "business" } as const;
  assert.deepEqual(filterIncomes(INCOMES, filter).map((i) => i.amount), [1000]);
});

test("payments without the work named are left out of that breakdown", () => {
  assert.deepEqual(groupBy(INCOMES, "work").map((g) => g.name), ["Logo design"]);
});

test("months across a new year, newest first", () => {
  assert.deepEqual(groupIncomesByMonth(INCOMES).map((g) => [g.month, g.incomes.length]), [
    ["2027-01", 1],
    ["2026-12", 2],
    ["2026-11", 1],
  ]);
});
