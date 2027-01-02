import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { AppSheet } from "@/components/app-sheet";
import { SharedNote } from "@/components/book-switch";
import { AmountField, DateField, FieldError, chip, chipOff, chipOn, taka } from "@/components/sheet-fields";
import {
  NOTE_MAX,
  TITLE_MAX,
  draftErrors,
} from "@/lib/expense-draft";
import type { ExpenseDraft, Suggestion } from "@/lib/expense-draft";

interface ExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Changes on every opening, so each one starts from its own draft. */
  formKey: number;
  initial: ExpenseDraft;
  isEditing: boolean;
  categories: string[];
  colorOf: (category: string) => string;
  suggestions: Suggestion[];
  onSave: (draft: ExpenseDraft) => void;
}

export function ExpenseSheet(props: ExpenseSheetProps) {
  const { open, onOpenChange, formKey, isEditing } = props;
  const amountRef = useRef<HTMLInputElement>(null);

  return (
    <AppSheet
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Edit expense" : "Add expense"}
      closeTestId="button-close-form"
      // Focusing during the opening tap is what lets phones raise the keypad.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        amountRef.current?.focus();
      }}
    >
      {!isEditing && <SharedNote />}
      <ExpenseForm key={formKey} {...props} amountRef={amountRef} />
    </AppSheet>
  );
}

function ExpenseForm({
  initial,
  isEditing,
  categories,
  colorOf,
  suggestions,
  onSave,
  amountRef,
}: ExpenseSheetProps & { amountRef: React.RefObject<HTMLInputElement | null> }) {
  const [draft, setDraft] = useState(initial);
  // Bumped on each refused save, which replays the shake on what is missing.
  const [attempts, setAttempts] = useState(0);
  const [showMore, setShowMore] = useState(
    initial.type === "recurring" || initial.note !== "",
  );
  const patch = (values: Partial<ExpenseDraft>) =>
    setDraft((before) => ({ ...before, ...values }));

  const errors = attempts > 0 ? draftErrors(draft) : {};

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = draftErrors(draft);
    if (Object.keys(found).length > 0) {
      setAttempts((n) => n + 1);
      if (found.amount) amountRef.current?.focus();
      return;
    }
    onSave(draft);
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto overscroll-contain px-5 pb-4 pt-2">
        <AmountField
          inputRef={amountRef}
          value={draft.amount}
          onChange={(amount) => patch({ amount })}
          error={errors.amount}
          attempts={attempts}
          testId="input-expense-amount"
        />

        {!isEditing && suggestions.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">Add again</p>
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5" data-vaul-no-drag>
              {suggestions.map((item) => (
                <button
                  key={item.title}
                  type="button"
                  onClick={() =>
                    patch({
                      title: item.title,
                      amount: String(item.amount),
                      category: item.category,
                    })
                  }
                  data-testid={`button-suggestion-${item.title}`}
                  className={`${chip} ${chipOff} max-w-[240px]`}
                >
                  <span className="truncate">{item.title}</span>
                  <span className="font-mono text-xs text-muted-foreground">{taka(item.amount)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          role="group"
          aria-label="Category"
          key={errors.category ? attempts : "category"}
          className={errors.category ? "shake" : undefined}
        >
          <p className="mb-2 text-sm text-muted-foreground">Category</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((category) => {
              const selected = draft.category === category;
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => patch({ category })}
                  data-testid={`button-category-${category}`}
                  className={`${chip} ${selected ? chipOn : chipOff}`}
                >
                  {selected ? (
                    <Check size={14} className="pop" />
                  ) : (
                    <span className="mx-[2px] size-2.5 rounded-full" style={{ backgroundColor: colorOf(category) }} />
                  )}
                  {category}
                </button>
              );
            })}
          </div>
          <FieldError message={errors.category} />
        </div>

        <label className="grid gap-2 text-sm text-muted-foreground">
          What for? (optional)
          <input
            value={draft.title}
            onChange={(event) => patch({ title: event.target.value })}
            maxLength={TITLE_MAX}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={draft.category || "e.g. Lunch"}
            data-testid="input-expense-title"
            className="h-11 rounded-xl border bg-background px-3.5 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </label>

        <DateField
          value={draft.date}
          onChange={(date) => patch({ date })}
          error={errors.date}
          testId="input-expense-date"
        />

        <div>
          <button
            type="button"
            aria-expanded={showMore}
            onClick={() => setShowMore((shown) => !shown)}
            data-testid="button-more-options"
            className="flex h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
          >
            Recurring and note
            <ChevronDown size={16} className={`transition-transform duration-300 ${showMore ? "rotate-180" : ""}`} />
          </button>
          <div
            inert={!showMore}
            className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${showMore ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
          >
            <div className="overflow-hidden">
              <div className="grid gap-3 p-0.5 pt-1">
                <label className="flex h-11 cursor-pointer items-center justify-between text-sm">
                  This repeats every month
                  <input
                    type="checkbox"
                    checked={draft.type === "recurring"}
                    onChange={(event) =>
                      patch({ type: event.target.checked ? "recurring" : "one-time" })
                    }
                    data-testid="input-expense-recurring"
                    className="size-5 accent-primary"
                  />
                </label>
                <textarea
                  aria-label="Note"
                  value={draft.note}
                  onChange={(event) => patch({ note: event.target.value })}
                  placeholder="Note"
                  maxLength={NOTE_MAX}
                  rows={2}
                  data-testid="input-expense-note"
                  className="resize-none rounded-xl border bg-background px-3.5 py-2.5 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:rounded-b-2xl">
        <button
          data-testid="button-save-expense"
          className="flex h-12 w-full items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110"
        >
          {isEditing
            ? "Save changes"
            : Number(draft.amount) > 0
              ? `Add ${taka(Number(draft.amount))}`
              : "Add expense"}
        </button>
      </div>
    </form>
  );
}
