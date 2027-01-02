import { useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Search, X } from "lucide-react";
import type { Expense } from "@workspace/api-client-react";
import { useExpenseEditor } from "@/components/expense-editor";
import { ExpenseRow } from "@/components/expense-row";
import { EmptyState, WithExpenses } from "@/components/ledger-state";
import { PageHeader } from "@/components/page-header";
import { money, monthLabel } from "@/lib/expense-format";
import { filterExpenses, groupByMonth } from "@/lib/expense-stats";
import type { ExpenseFilter } from "@/lib/expense-stats";

const PAGE_SIZE = 50;
const NO_FILTER: ExpenseFilter = { text: "", category: null, type: null };
const TYPES: { value: ExpenseFilter["type"]; label: string }[] = [
  { value: null, label: "Any kind" },
  { value: "one-time", label: "One-time" },
  { value: "recurring", label: "Recurring" },
];

export default function Expenses() {
  return (
    <>
      <PageHeader eyebrow="Every month, one place" title="All expenses" />
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithExpenses>{(expenses) => <Ledger expenses={expenses} />}</WithExpenses>
      </div>
    </>
  );
}

function Ledger({ expenses }: { expenses: Expense[] }) {
  const { allCategories, rowKeyOf, openAdd } = useExpenseEditor();
  const [filter, setFilter] = useState(NO_FILTER);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const found = useMemo(() => filterExpenses(expenses, filter), [expenses, filter]);
  const shown = useMemo(() => groupByMonth(found.slice(0, limit)), [found, limit]);
  // From everything found, so a month cut off by the limit still shows its real total
  const monthTotals = useMemo(
    () =>
      new Map(
        groupByMonth(found).map((group) => [
          group.month,
          group.expenses.reduce((sum, expense) => sum + expense.amount, 0),
        ]),
      ),
    [found],
  );
  const total = found.reduce((sum, expense) => sum + expense.amount, 0);
  const filtering = filter.text.trim() !== "" || filter.category !== null || filter.type !== null;

  const change = (values: Partial<ExpenseFilter>) => {
    setFilter((before) => ({ ...before, ...values }));
    setLimit(PAGE_SIZE);
  };

  if (expenses.length === 0) {
    return (
      <EmptyState icon={Search} title="Nothing here yet" text="Once you add expenses, you can search all of them here, whatever month they are from.">
        <button onClick={() => openAdd()} className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Add expense</button>
      </EmptyState>
    );
  }

  const chip = (selected: boolean) =>
    `h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition ${selected ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"}`;

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <label className="relative block">
          <span className="sr-only">Search expenses</span>
          <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={filter.text}
            onChange={(event) => change({ text: event.target.value })}
            placeholder="Search by name, note or category"
            data-testid="input-search-expenses"
            className="h-12 w-full rounded-xl border bg-card pl-11 pr-12 text-base shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
          />
          {filter.text && (
            <button onClick={() => change({ text: "" })} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg p-3 text-muted-foreground hover:text-foreground">
              <X size={16} />
            </button>
          )}
        </label>
        <div role="group" aria-label="Kind" className="flex rounded-xl border bg-card p-1 shadow-sm">
          {TYPES.map(({ value, label }) => (
            <button
              key={label}
              onClick={() => change({ type: value })}
              aria-pressed={filter.type === value}
              className={`h-10 flex-1 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition ${filter.type === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div role="group" aria-label="Category" className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
        <button onClick={() => change({ category: null })} aria-pressed={filter.category === null} className={chip(filter.category === null)}>All</button>
        {allCategories.map((category) => (
          <button key={category} onClick={() => change({ category })} aria-pressed={filter.category === category} className={chip(filter.category === category)}>
            {category}
          </button>
        ))}
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-4" aria-live="polite">
        <p data-testid="text-found-count" className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">{found.length}</span> {found.length === 1 ? "expense" : "expenses"}{filtering && " found"}
        </p>
        <p data-testid="text-found-total" className="font-mono text-lg font-medium">{money(total)}</p>
      </div>

      {found.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon={Search} title="No matches" text="Try a shorter word, or clear the filters to see everything.">
            <button onClick={() => change(NO_FILTER)} className="h-11 rounded-lg border px-4 text-sm font-semibold transition hover:bg-muted">Clear filters</button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-6">
          {shown.map((group) => (
            <section key={group.month}>
              <div className="flow-row mb-2 flex items-baseline justify-between gap-4 px-1">
                <h2 className="font-serif text-xl">{monthLabel(group.month)}</h2>
                <span className="font-mono text-xs text-muted-foreground">{money(monthTotals.get(group.month) ?? 0)}</span>
              </div>
              <div className="overflow-clip rounded-2xl border bg-card shadow-sm">
                {/* Remounted when the filter changes: only real edits should animate rows */}
                <AnimatePresence initial={false} key={JSON.stringify(filter)}>
                  {group.expenses.map((expense) => <ExpenseRow key={rowKeyOf(expense.id)} expense={expense} />)}
                </AnimatePresence>
              </div>
            </section>
          ))}
          {found.length > limit && (
            <button onClick={() => setLimit((before) => before + PAGE_SIZE)} data-testid="button-show-more" className="h-12 rounded-xl border bg-card text-sm font-semibold text-muted-foreground shadow-sm transition hover:text-foreground">
              Show {Math.min(PAGE_SIZE, found.length - limit)} more
            </button>
          )}
        </div>
      )}
    </>
  );
}
