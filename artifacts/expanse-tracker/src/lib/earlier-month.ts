import type { Expense } from "@workspace/api-client-react";

/** The latest month before this one that has expenses, if any. */
export function lastMonthWithExpenses(expenses: Expense[], before: string): string | undefined {
  return expenses
    .map((expense) => expense.date.slice(0, 7))
    .filter((month) => month < before)
    .sort()
    .at(-1);
}
