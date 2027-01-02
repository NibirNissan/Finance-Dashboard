import { m } from "framer-motion";
import { Pencil, Trash2 } from "lucide-react";
import type { Expense } from "@workspace/api-client-react";
import { useExpenseEditor } from "@/components/expense-editor";
import { useBook } from "@/hooks/use-book";
import { useLocalUser } from "@/hooks/use-local-user";
import { categoryTint, money, prettyDate } from "@/lib/expense-format";

/** One ledger line. Key it with `rowKeyOf(expense.id)` so it stays put while saving. */
export function ExpenseRow({ expense }: { expense: Expense }) {
  const { colorOf, rowKeyOf, highlighted, openEdit, askDelete } = useExpenseEditor();
  const { canChange } = useBook();
  const { user } = useLocalUser();
  const { addedBy } = expense;
  const saving = expense.id < 0;
  const color = colorOf(expense.category);
  const rowKey = rowKeyOf(expense.id);
  const isNew = rowKey < 0 && !highlighted.current.has(rowKey);

  return (
    <m.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden border-b last:border-0"
    >
      <div onAnimationEnd={() => highlighted.current.add(rowKey)} data-testid={`row-expense-${expense.id}`} className={`group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 md:px-6 ${isNew ? "row-new" : ""}`}>
        <div className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ backgroundColor: categoryTint(color), color: `color-mix(in srgb, ${color} 60%, hsl(var(--foreground)))` }}>
          {expense.title.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{expense.title}</p>
          {expense.note && <p className="truncate text-xs text-muted-foreground">{expense.note}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{expense.category || "No category"}</span><span className="size-1 rounded-full bg-border" /><span className="whitespace-nowrap">{saving ? "Saving…" : prettyDate(expense.date)}</span>
            {addedBy && <><span className="size-1 rounded-full bg-border" /><span data-testid="text-added-by" className="truncate">{addedBy.id === user?.id ? "You" : addedBy.name}</span></>}
          </div>
        </div>
        {/* On phones the buttons go under the amount, which leaves the name its room */}
        <div className="flex shrink-0 flex-col items-end gap-1 md:flex-row md:items-center md:gap-3">
          <span className="whitespace-nowrap font-mono text-sm font-medium">{money(expense.amount)}</span>
          {canChange(expense) && <div className={`-mb-2 -mr-2 flex gap-1 transition md:m-0 ${saving ? "invisible" : "md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100"}`}>
            <button onClick={() => openEdit(expense)} aria-label={`Edit ${expense.title}`} data-testid={`button-edit-expense-${expense.id}`} className="grid size-9 place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"><Pencil size={15} /></button>
            <button onClick={() => askDelete(expense)} aria-label={`Delete ${expense.title}`} data-testid={`button-delete-expense-${expense.id}`} className="grid size-9 place-items-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"><Trash2 size={15} /></button>
          </div>}
        </div>
      </div>
    </m.div>
  );
}
