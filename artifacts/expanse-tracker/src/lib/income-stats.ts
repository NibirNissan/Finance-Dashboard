import type { Income, IncomeKind } from "@workspace/api-client-react";

const day = (income: Income) => income.date.slice(0, 10);
export const monthOf = (income: Income) => income.date.slice(0, 7);
export const sumOf = (incomes: Income[]) =>
  incomes.reduce((total, { amount }) => total + amount, 0);

/** "Rahim Studio" and "rahim  studio" are one client. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** The spelling already in use, so a slip in capitals doesn't make a second client. */
export function knownSpelling(name: string, known: string[]): string {
  const key = nameKey(name);
  return known.find((other) => nameKey(other) === key) ?? name.trim().replace(/\s+/g, " ");
}

export const newestFirst = (a: Income, b: Income) =>
  day(b).localeCompare(day(a)) || b.createdAt.localeCompare(a.createdAt);

export interface IncomeGroup {
  key: string;
  name: string;
  total: number;
  /** Newest first. */
  incomes: Income[];
}

type GroupField = "client" | "method" | "work";

/** One group per name, biggest total first. Payments without that detail are left out. */
export function groupBy(incomes: Income[], field: GroupField): IncomeGroup[] {
  const groups = new Map<string, IncomeGroup>();
  for (const income of [...incomes].sort(newestFirst)) {
    const name = income[field];
    if (!name) continue;
    const key = nameKey(name);
    const group = groups.get(key);
    if (group) {
      group.total += income.amount;
      group.incomes.push(income);
    } else groups.set(key, { key, name, total: income.amount, incomes: [income] });
  }
  return [...groups.values()].sort((a, b) => b.total - a.total);
}

/** Names already used, the ones used most first. */
export function namesByUse(incomes: Income[], field: GroupField): string[] {
  return groupBy(incomes, field)
    .sort((a, b) => b.incomes.length - a.incomes.length)
    .map((group) => group.name);
}

export interface IncomeFilter {
  text: string;
  client: string | null;
  method: string | null;
  kind: IncomeKind | null;
}

export function filterIncomes(incomes: Income[], filter: IncomeFilter): Income[] {
  const words = filter.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return incomes
    .filter((income) => {
      if (filter.kind && income.kind !== filter.kind) return false;
      if (filter.client && nameKey(income.client) !== nameKey(filter.client)) return false;
      if (filter.method && nameKey(income.method) !== nameKey(filter.method)) return false;
      const haystack =
        `${income.client} ${income.work ?? ""} ${income.method} ${income.note ?? ""}`.toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort(newestFirst);
}

/** Newest month first. */
export function groupIncomesByMonth(incomes: Income[]): { month: string; incomes: Income[] }[] {
  const groups = new Map<string, Income[]>();
  for (const income of [...incomes].sort(newestFirst)) {
    groups.set(monthOf(income), [...(groups.get(monthOf(income)) ?? []), income]);
  }
  return [...groups].map(([month, inMonth]) => ({ month, incomes: inMonth }));
}
