import { useState } from "react";
import { ChevronRight, Target } from "lucide-react";
import { useListBudgets } from "@workspace/api-client-react";
import { BudgetSheet } from "@/components/budget-sheet";
import { useExpenseEditor } from "@/components/expense-editor";
import { taka } from "@/components/sheet-fields";
import { budgetUse } from "@/lib/budgets";
import { money } from "@/lib/expense-format";

interface CategoryBarsProps {
  categories: { category: string; total: number }[];
  /** Everything spent in the month. */
  total: number;
  onPick: (category: string) => void;
}

/** A bar per category: how much of its limit is used, or its share of the month when it has none. */
export function CategoryBars({ categories, total, onPick }: CategoryBarsProps) {
  const { colorOf, allCategories } = useExpenseEditor();
  const { data: budgets } = useListBudgets();
  const [editing, setEditing] = useState(false);

  return (
    <>
      <div className="mt-5 grid gap-1">
        {categories.map(({ category, total: spent }) => {
          const limit = budgets?.find((budget) => budget.category === category)?.amount;
          const use = limit ? budgetUse(spent, limit) : undefined;
          const width = use ? Math.min(use.percent, 100) : total ? (spent / total) * 100 : 0;
          return (
            <button
              key={category}
              type="button"
              onClick={() => onPick(category)}
              data-testid={`category-row-${category}`}
              data-budget={use?.state}
              title={`See ${category} expenses`}
              className="-mx-2 block rounded-lg px-2 py-2 text-left transition hover:bg-muted/60"
            >
              <span className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 font-medium">{category}</span>
                <span className="flex shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground">
                  {money(spent)}{limit ? ` of ${taka(limit)}` : ""}
                  <ChevronRight aria-hidden size={14} />
                </span>
              </span>
              <span className="block h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className="block h-full rounded-full transition-all duration-700"
                  style={{ width: `${width}%`, backgroundColor: use ? `var(--budget-${use.state})` : colorOf(category) }}
                />
              </span>
              {use && (
                <span className="mt-1.5 flex justify-between text-xs text-muted-foreground">
                  <span>{use.percent}% used</span>
                  <span className={use.state === "ok" ? undefined : "font-semibold text-foreground"}>
                    {use.state === "over" ? `${taka(-use.left)} over the limit` : `${taka(use.left)} left`}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>
      {/* Only once the saved limits are known: saving replaces all of them */}
      {budgets && (
        <>
          <button
            type="button"
            onClick={() => setEditing(true)}
            data-testid="button-edit-budgets"
            className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition hover:bg-muted"
          >
            <Target size={15} /> {budgets.length > 0 ? "Change monthly limits" : "Set monthly limits"}
          </button>
          <BudgetSheet open={editing} onClose={() => setEditing(false)} categories={allCategories} budgets={budgets} />
        </>
      )}
    </>
  );
}
