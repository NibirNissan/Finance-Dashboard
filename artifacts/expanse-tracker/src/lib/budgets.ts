import type { Budget } from "@workspace/api-client-react";

/** From this share of the limit on, the bar warns. */
const NEAR_LIMIT = 0.8;

export interface BudgetUse {
  /** ok: under 80% used. near: 80% up to the whole limit. over: past it. */
  state: "ok" | "near" | "over";
  /** Share of the limit used, rounded down so that 100 always means all of it. */
  percent: number;
  /** Below zero once the limit is passed. */
  left: number;
}

export function budgetUse(spent: number, limit: number): BudgetUse {
  // In paisa, so sums like 0.1 + 0.2 can't tip a category over its limit
  const spentPaisa = Math.round(spent * 100);
  const limitPaisa = Math.round(limit * 100);
  const used = spentPaisa / limitPaisa;
  return {
    state: used > 1 ? "over" : used >= NEAR_LIMIT ? "near" : "ok",
    percent: Math.floor((spentPaisa * 100) / limitPaisa),
    left: (limitPaisa - spentPaisa) / 100,
  };
}

/** What was typed for each category. Empty or zero means no limit. */
export function limitsFrom(typed: Record<string, string>): Budget[] {
  return Object.entries(typed)
    .map(([category, amount]) => ({ category, amount: Number(amount) }))
    .filter(({ amount }) => amount > 0);
}
