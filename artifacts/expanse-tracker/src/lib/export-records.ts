import type { Expense, Income } from "@workspace/api-client-react";

const AMOUNT = "Amount (BDT)";
const day = (record: { date: string }) => record.date.slice(0, 10);
const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

const CSV_COLUMNS = ["Date", "Record", "Name", "Category", "Type", "For what", "How it came", AMOUNT, "Note"];

/** Text starting like a formula would be run by the spreadsheet, and "+880…" turned into a number. */
function csvText(value: string | null | undefined): string {
  const text = /^[=+\-@\t\r]/.test(value ?? "") ? `'${value}` : (value ?? "");
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Every record in one table, newest first. */
export function recordsCsv(expenses: Expense[], incomes: Income[]): string {
  const rows = [
    ...expenses.map((e) => [day(e), "Expense", e.title, e.category, capital(e.type), "", "", e.amount.toFixed(2), e.note]),
    ...incomes.map((i) => [day(i), "Income", i.client, capital(i.kind), "", i.work, i.method, i.amount.toFixed(2), i.note]),
  ].sort((a, b) => b[0]!.localeCompare(a[0]!));
  // Without the mark at the start, Excel garbles Bangla
  return `\uFEFF${[CSV_COLUMNS, ...rows].map((row) => `${row.map(csvText).join(",")}\r\n`).join("")}`;
}

export interface RecordSheet {
  name: string;
  columns: { title: string; width: number }[];
  rows: (string | number | Date | null)[][];
}

/** One sheet per ledger, so the two are never added up together by mistake. */
export function recordSheets(expenses: Expense[], incomes: Income[]): RecordSheet[] {
  // The writer reads dates in UTC
  const date = (record: { date: string }) => new Date(`${day(record)}T00:00:00Z`);
  return [
    {
      name: "Expenses",
      columns: [
        { title: "Date", width: 12 },
        { title: "Expense", width: 28 },
        { title: "Category", width: 16 },
        { title: "Type", width: 12 },
        { title: AMOUNT, width: 15 },
        { title: "Note", width: 36 },
      ],
      rows: expenses.map((e) => [date(e), e.title, e.category, capital(e.type), e.amount, e.note || null]),
    },
    {
      name: "Income",
      columns: [
        { title: "Date", width: 12 },
        { title: "Who paid", width: 28 },
        { title: "Earned from", width: 14 },
        { title: "For what", width: 24 },
        { title: "How it came", width: 14 },
        { title: AMOUNT, width: 15 },
        { title: "Note", width: 36 },
      ],
      rows: incomes.map((i) => [date(i), i.client, capital(i.kind), i.work || null, i.method, i.amount, i.note || null]),
    },
  ];
}

export async function recordsXlsx(expenses: Expense[], incomes: Income[]): Promise<Blob> {
  // Loaded on demand: most visits never need it
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  return writeExcelFile(
    recordSheets(expenses, incomes).map(({ name, columns, rows }) => ({
      sheet: name,
      stickyRowsCount: 1,
      columns: columns.map(({ width }) => ({ width })),
      data: [
        columns.map(({ title }) => ({ value: title, fontWeight: "bold" as const })),
        ...rows.map((row) =>
          row.map((value) => {
            if (value instanceof Date) return { value, format: "yyyy-mm-dd" };
            if (typeof value === "number") return { value, format: "#,##0.00" };
            return value;
          }),
        ),
      ],
    })),
  ).toBlob();
}
