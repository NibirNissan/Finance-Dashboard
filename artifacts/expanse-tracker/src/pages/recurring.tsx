import type { ReactNode } from "react";
import { CalendarCheck, Check, Plus, Repeat } from "lucide-react";
import type { Expense } from "@workspace/api-client-react";
import { BillReminders } from "@/components/bill-reminders";
import { useExpenseEditor } from "@/components/expense-editor";
import { EmptyState, WithExpenses } from "@/components/ledger-state";
import { PageHeader } from "@/components/page-header";
import { draftFrom, localDay } from "@/lib/expense-draft";
import { categoryTint, money, monthLabel, prettyDate, thisMonth } from "@/lib/expense-format";
import { recurringItems } from "@/lib/expense-stats";
import type { RecurringItem } from "@/lib/expense-stats";

export default function Recurring() {
  return (
    <>
      <PageHeader eyebrow="What repeats" title="Recurring" />
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithExpenses>{(expenses) => <RecurringList expenses={expenses} />}</WithExpenses>
      </div>
    </>
  );
}

function RecurringList({ expenses }: { expenses: Expense[] }) {
  const { openAdd } = useExpenseEditor();
  const month = thisMonth();
  const items = recurringItems(expenses, month);
  const withStatus = (status: RecurringItem["status"]) => items.filter((item) => item.status === status);
  const due = withStatus("due");
  const added = withStatus("added");
  const ended = withStatus("ended");
  const dueTotal = due.reduce((sum, { latest }) => sum + latest.amount, 0);
  const addedTotal = expenses
    .filter((expense) => expense.type === "recurring" && expense.date.startsWith(month))
    .reduce((sum, expense) => sum + expense.amount, 0);

  if (items.length === 0) {
    return (
      <EmptyState icon={Repeat} title="No repeating costs yet" text="Rent, internet, a gym fee: when you add one, open “Recurring and note” and tick “This repeats every month”. It will be listed here so you never forget to add it.">
        <button onClick={() => openAdd({ ...draftFrom(), type: "recurring" })} className="flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">
          <Plus size={15} /> Add a recurring expense
        </button>
      </EmptyState>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-8">
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="feature-card rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg sm:p-6">
          <p className="text-sm text-primary-foreground/70">Added in {monthLabel(month)}</p>
          <p data-testid="text-recurring-added" className="mt-3 font-mono text-3xl tracking-[-.06em]">{money(addedTotal)}</p>
        </div>
        <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
          <p className="text-sm text-muted-foreground">Still to add, at the last price</p>
          <p data-testid="text-recurring-due" className="mt-3 font-mono text-3xl tracking-[-.06em]">{money(dueTotal)}</p>
        </div>
      </section>

      <BillReminders />

      {due.length > 0 ? (
        <Group title="Not added this month">
          {due.map((item) => (
            <Item key={item.key} item={item}>
              <button
                onClick={() => openAdd({ ...draftFrom(item.latest), date: localDay() })}
                data-testid={`button-add-again-${item.key}`}
                aria-label={`Add ${item.latest.title} for this month`}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-foreground transition"
              >
                <Plus size={15} /> Add
              </button>
            </Item>
          ))}
        </Group>
      ) : (
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
          <CalendarCheck size={18} /> Everything that repeats is in for {monthLabel(month)}.
        </p>
      )}

      {added.length > 0 && (
        <Group title="Added this month">
          {added.map((item) => (
            <Item key={item.key} item={item}>
              <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Check size={15} /> Added
              </span>
            </Item>
          ))}
        </Group>
      )}

      {ended.length > 0 && (
        <Group title="Not added for a while">
          {ended.map((item) => <Item key={item.key} item={item} />)}
        </Group>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 font-serif text-2xl">{title}</h2>
      <div className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">{children}</div>
    </section>
  );
}

function Item({ item: { latest }, children }: { item: RecurringItem; children?: ReactNode }) {
  const { colorOf } = useExpenseEditor();
  const color = colorOf(latest.category);

  return (
    <div className="flex items-center gap-3 px-4 py-4 md:px-6">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ backgroundColor: categoryTint(color), color }}>
        {latest.title.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{latest.title}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">Last on {prettyDate(latest.date)}, {latest.category}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2 sm:flex-row sm:items-center sm:gap-3">
        <span className="font-mono text-sm font-medium">{money(latest.amount)}</span>
        {children}
      </div>
    </div>
  );
}
