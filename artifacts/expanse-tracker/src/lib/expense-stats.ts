import type { Expense } from "@workspace/api-client-react";
import { dateOnly, shiftMonth } from "@/lib/expense-format";

const monthOf = (expense: Expense) => expense.date.slice(0, 7);
const dayOf = (expense: Expense) => Number(dateOnly(expense.date).slice(8));
const sum = (expenses: Expense[]) => expenses.reduce((total, { amount }) => total + amount, 0);

export const newestFirst = (a: Expense, b: Expense) =>
  dateOnly(b.date).localeCompare(dateOnly(a.date)) || b.createdAt.localeCompare(a.createdAt);

// ── Searching ────────────────────────────────────────────────────────────────

export interface ExpenseFilter {
  text: string;
  category: string | null;
  type: Expense["type"] | null;
}

export function filterExpenses(expenses: Expense[], filter: ExpenseFilter): Expense[] {
  const words = filter.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return expenses
    .filter((expense) => {
      if (filter.category && expense.category !== filter.category) return false;
      if (filter.type && expense.type !== filter.type) return false;
      const haystack = `${expense.title} ${expense.note ?? ""} ${expense.category}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort(newestFirst);
}

/** Expects newest first; keeps that order. */
export function groupByMonth(expenses: Expense[]): { month: string; expenses: Expense[] }[] {
  const groups: { month: string; expenses: Expense[] }[] = [];
  for (const expense of expenses) {
    const last = groups[groups.length - 1];
    if (last?.month === monthOf(expense)) last.expenses.push(expense);
    else groups.push({ month: monthOf(expense), expenses: [expense] });
  }
  return groups;
}

// ── Recurring ────────────────────────────────────────────────────────────────

/** Skipped for longer than this, an item is assumed to have ended. */
const MISSED_MONTHS_UNTIL_ENDED = 2;

export interface RecurringItem {
  key: string;
  latest: Expense;
  status: "added" | "due" | "ended";
}

/** One item per title, judged by its latest entry. */
export function recurringItems(expenses: Expense[], month: string): RecurringItem[] {
  const latest = new Map<string, Expense>();
  for (const expense of expenses.filter((e) => e.type === "recurring").sort(newestFirst)) {
    const key = expense.title.trim().toLowerCase();
    if (!latest.has(key)) latest.set(key, expense);
  }
  const endedBefore = shiftMonth(month, -MISSED_MONTHS_UNTIL_ENDED);
  return [...latest].map(([key, expense]) => ({
    key,
    latest: expense,
    status:
      monthOf(expense) >= month ? "added" : monthOf(expense) >= endedBefore ? "due" : "ended",
  }));
}

// ── Insights ─────────────────────────────────────────────────────────────────

export interface MonthInsights {
  /** Days counted: up to today in the current month, otherwise the whole month. */
  days: number;
  daysInMonth: number;
  total: number;
  previousTotal: number;
  /** True when the month is still running, so both months stop at the same day. */
  partial: boolean;
  dailyAverage: number;
  biggest?: Expense;
  daily: { day: number; total: number; count: number }[];
  categories: { category: string; total: number; previous: number }[];
}

export function monthInsights(expenses: Expense[], month: string, today: string): MonthInsights {
  const [year, number] = month.split("-").map(Number);
  const daysInMonth = new Date(year, number, 0).getDate();
  const partial = month === today.slice(0, 7) && Number(today.slice(8)) < daysInMonth;
  const days = partial ? Number(today.slice(8)) : daysInMonth;
  const upToDay = partial ? days : 31;

  const inMonth = (wanted: string) =>
    expenses.filter((expense) => monthOf(expense) === wanted && dayOf(expense) <= upToDay);
  const current = inMonth(month);
  const previous = inMonth(shiftMonth(month, -1));
  const total = sum(current);

  const names = [...new Set([...current, ...previous].map((expense) => expense.category))];
  return {
    days,
    daysInMonth,
    total,
    previousTotal: sum(previous),
    partial,
    dailyAverage: total / days,
    biggest: current.reduce<Expense | undefined>(
      (top, expense) => (!top || expense.amount > top.amount ? expense : top),
      undefined,
    ),
    daily: Array.from({ length: daysInMonth }, (_, index) => {
      const onDay = current.filter((expense) => dayOf(expense) === index + 1);
      return { day: index + 1, total: sum(onDay), count: onDay.length };
    }),
    categories: names
      .map((category) => ({
        category,
        total: sum(current.filter((expense) => expense.category === category)),
        previous: sum(previous.filter((expense) => expense.category === category)),
      }))
      .sort((a, b) => Math.abs(b.total - b.previous) - Math.abs(a.total - a.previous)),
  };
}
