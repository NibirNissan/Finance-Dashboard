import assert from "node:assert/strict";
import { test } from "node:test";
import type { Expense, Income } from "@workspace/api-client-react";
import { recordsCsv, recordSheets } from "./export-records.ts";

const expense = (more: Partial<Expense>): Expense => ({
  id: 1, title: "Rice", amount: 1250.5, category: "Bazar", date: "2026-12-31T00:00:00.000Z", type: "one-time", note: null, createdAt: "2026-12-31T10:00:00.000Z", ...more,
});
const income = (more: Partial<Income>): Income => ({
  id: 1, client: "Rahim Studio", amount: 5000, method: "bKash", kind: "freelance", work: "Logo", note: null, date: "2027-01-01T00:00:00.000Z", createdAt: "2027-01-01T10:00:00.000Z", ...more,
});
const lines = (csv: string) => csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");

test("the CSV holds both ledgers, newest first", () => {
  assert.deepEqual(lines(recordsCsv([expense({})], [income({}), income({ date: "2026-11-01", kind: "job", work: null })])), [
    "Date,Record,Name,Category,Type,For what,How it came,Amount (BDT),Note",
    "2027-01-01,Income,Rahim Studio,Freelance,,Logo,bKash,5000.00,",
    "2026-12-31,Expense,Rice,Bazar,One-time,,,1250.50,",
    "2026-11-01,Income,Rahim Studio,Job,,,bKash,5000.00,",
  ]);
});

test("Excel is told the CSV is UTF-8, so Bangla stays readable", () => {
  const csv = recordsCsv([expense({ title: "চাল" })], []);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /,চাল,/);
});

test("commas, quotes and new lines stay inside their cell", () => {
  const csv = recordsCsv([expense({ title: 'Rice, "miniket"', note: "5 kg\nfrom Karim" })], []);
  assert.ok(csv.includes(',"Rice, ""miniket""",'));
  assert.ok(csv.endsWith(',"5 kg\nfrom Karim"\r\n'));
});

test("text that a spreadsheet would run as a formula stays text", () => {
  const csv = recordsCsv([expense({ title: "=1+1", note: "+8801700000000" })], []);
  assert.ok(csv.includes(",'=1+1,"));
  assert.ok(csv.includes(",'+8801700000000"));
});

test("Excel gets one sheet per ledger, with real dates and numbers", () => {
  const [expenses, incomes] = recordSheets([expense({ type: "recurring", note: "=1+1" })], [income({})]);
  assert.deepEqual([expenses.name, incomes.name], ["Expenses", "Income"]);
  assert.deepEqual(expenses.rows, [[new Date("2026-12-31T00:00:00Z"), "Rice", "Bazar", "Recurring", 1250.5, "=1+1"]]);
  assert.deepEqual(incomes.rows, [[new Date("2027-01-01T00:00:00Z"), "Rahim Studio", "Freelance", "Logo", "bKash", 5000, null]]);
  for (const sheet of [expenses, incomes]) assert.equal(sheet.columns.length, sheet.rows[0].length);
});
