import { useState } from "react";
import type { FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { getListBudgetsQueryKey, replaceBudgets } from "@workspace/api-client-react";
import type { Budget } from "@workspace/api-client-react";
import { AppSheet } from "@/components/app-sheet";
import { textInput } from "@/components/sheet-fields";
import { toast } from "@/hooks/use-toast";
import { limitsFrom } from "@/lib/budgets";
import { AMOUNT_MAX, cleanAmount } from "@/lib/expense-draft";

interface BudgetSheetProps {
  open: boolean;
  onClose: () => void;
  categories: string[];
  budgets: Budget[];
}

/** One monthly limit per category, all on one form. */
export function BudgetSheet(props: BudgetSheetProps) {
  return (
    <AppSheet
      open={props.open}
      onOpenChange={(open) => !open && props.onClose()}
      title="Monthly limits"
      closeTestId="button-close-budget-form"
    >
      {/* Mounted on each opening, so it starts from what is saved */}
      <BudgetForm {...props} />
    </AppSheet>
  );
}

function BudgetForm({ categories, budgets, onClose }: BudgetSheetProps) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(categories.map((category) => [category, ""])),
    // Also limits on categories that are gone, so they can still be cleared
    ...Object.fromEntries(budgets.map(({ category, amount }) => [category, String(amount)])),
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const limits = limitsFrom(typed);
    const tooLarge = limits.find(({ amount }) => amount > AMOUNT_MAX);
    if (tooLarge) {
      setError(`The limit for ${tooLarge.category} is too large to save.`);
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      const saved = await replaceBudgets(limits);
      // A reply already on its way would put the old limits back
      await queryClient.cancelQueries({ queryKey: getListBudgetsQueryKey() });
      queryClient.setQueryData(getListBudgetsQueryKey(), saved);
      onClose();
      toast({ title: "Limits saved" });
    } catch {
      setError("Couldn’t save. Check your connection, then try again.");
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 pt-1">
        <p className="mb-4 text-sm text-muted-foreground">
          The most you want to spend each month. Leave a category empty for no limit.
        </p>
        <div className="grid gap-3">
          {Object.entries(typed).map(([category, amount]) => (
            <label key={category} className="flex items-center justify-between gap-4 text-sm font-medium">
              <span className="min-w-0 break-words">{category}</span>
              <span className="relative w-40 shrink-0">
                <span aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-muted-foreground">৳</span>
                <input
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => setTyped((before) => ({ ...before, [category]: cleanAmount(event.target.value) }))}
                  placeholder="No limit"
                  aria-label={`Monthly limit for ${category} in taka`}
                  data-testid={`input-budget-${category}`}
                  className={`${textInput} pl-8 text-right font-mono placeholder:font-sans placeholder:text-sm`}
                />
              </span>
            </label>
          ))}
        </div>
      </div>
      <div className="shrink-0 border-t bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:rounded-b-2xl">
        {error && <p role="alert" className="mb-2 text-sm font-medium text-destructive">{error}</p>}
        <button
          disabled={saving}
          data-testid="button-save-budgets"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-70"
        >
          {saving && <Loader2 size={16} className="animate-spin" />}
          Save limits
        </button>
      </div>
    </form>
  );
}
