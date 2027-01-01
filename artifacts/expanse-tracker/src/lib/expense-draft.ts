import type { Expense, ExpenseInput } from "@workspace/api-client-react";

/** Offered when no categories have been set up in the admin panel yet. */
export const DEFAULT_CATEGORIES = [
  "Bazar",
  "Food",
  "Transport",
  "Utilities",
  "Health",
  "Other",
];

export const TITLE_MAX = 120;
export const NOTE_MAX = 500;
/** The amount column is numeric(12, 2). */
export const AMOUNT_MAX = 9_999_999_999.99;

export interface ExpenseDraft {
  amount: string;
  category: string;
  title: string;
  date: string;
  type: "one-time" | "recurring";
  note: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Calendar day in the user's own timezone. `toISOString()` would give the UTC
 * day, which in Bangladesh is still yesterday until 6 AM.
 */
export function localDay(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Keeps digits and one decimal point; Bangla digits become Latin ones. */
export function cleanAmount(raw: string): string {
  const latin = raw
    .replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
    .replace(/[^\d.]/g, "");
  const [whole, ...rest] = latin.split(".");
  const trimmed = whole.replace(/^0+(?=\d)/, "");
  return rest.length ? `${trimmed || "0"}.${rest.join("").slice(0, 2)}` : trimmed;
}

export function draftFrom(expense?: Expense): ExpenseDraft {
  return {
    amount: expense ? String(expense.amount) : "",
    category: expense?.category ?? "",
    title: expense?.title ?? "",
    date: expense?.date.slice(0, 10) ?? localDay(),
    type: expense?.type ?? "one-time",
    note: expense?.note ?? "",
  };
}

export type DraftErrors = Partial<Record<"amount" | "category" | "date", string>>;

export function draftErrors(draft: ExpenseDraft): DraftErrors {
  const errors: DraftErrors = {};
  const amount = Number(draft.amount);
  if (!(amount > 0)) errors.amount = "Enter how much you spent";
  else if (amount > AMOUNT_MAX) errors.amount = "That amount is too large to save";
  if (!draft.category) errors.category = "Pick a category";
  if (!draft.date) errors.date = "Pick a date";
  return errors;
}

/** An empty title falls back to the category, so amount + category is enough. */
export function draftToInput(draft: ExpenseDraft): ExpenseInput {
  return {
    title: draft.title.trim() || draft.category,
    amount: Number(draft.amount),
    category: draft.category,
    date: draft.date,
    type: draft.type,
    note: draft.note.trim() || null,
  };
}

export interface Suggestion {
  title: string;
  amount: number;
  category: string;
}

/** The entries this person repeats most, each with its latest amount. */
export function suggestionsFrom(
  expenses: Expense[],
  categories: string[],
  limit = 6,
): Suggestion[] {
  const seen = new Map<string, Suggestion & { uses: number }>();
  const newestFirst = [...expenses].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  for (const { title, amount, category } of newestFirst) {
    if (title === category || !categories.includes(category)) continue;
    const key = title.trim().toLowerCase();
    const known = seen.get(key);
    if (known) known.uses += 1;
    else seen.set(key, { title, amount, category, uses: 1 });
  }
  // Map order is newest first and the sort is stable, so ties go to the newest.
  return [...seen.values()].sort((a, b) => b.uses - a.uses).slice(0, limit);
}

/** Most used first, so the likely category is always near the thumb. */
export function sortByUse(categories: string[], expenses: Expense[]): string[] {
  const uses = new Map<string, number>();
  for (const { category } of expenses) {
    uses.set(category, (uses.get(category) ?? 0) + 1);
  }
  return [...categories].sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0));
}
