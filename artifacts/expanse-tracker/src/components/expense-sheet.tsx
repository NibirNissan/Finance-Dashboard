import { useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Drawer as DrawerPrimitive } from "vaul";
import { CalendarDays, Check, ChevronDown, X } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  NOTE_MAX,
  TITLE_MAX,
  cleanAmount,
  draftErrors,
  localDay,
} from "@/lib/expense-draft";
import type { ExpenseDraft, Suggestion } from "@/lib/expense-draft";

const taka = (amount: number) =>
  `৳${new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(amount)}`;

const shortDate = (day: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(`${day}T12:00:00`),
  );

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

/** Bottom sheet on phones (drag down to close), centred dialog on larger screens. */
export function ExpenseSheet(props: ExpenseSheetProps) {
  const { open, onOpenChange, formKey, isEditing } = props;
  const isMobile = useIsMobile();
  const amountRef = useRef<HTMLInputElement>(null);
  const title = isEditing ? "Edit expense" : "Add expense";
  // Focusing during the opening tap is what lets phones raise the keypad.
  const focusAmount = (event: Event) => {
    event.preventDefault();
    amountRef.current?.focus();
  };
  const form = <ExpenseForm key={formKey} {...props} amountRef={amountRef} />;

  if (isMobile) {
    return (
      <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange} autoFocus>
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Overlay className="fixed inset-0 z-40 bg-[#0c1a28]/50" />
          <DrawerPrimitive.Content
            aria-describedby={undefined}
            onOpenAutoFocus={focusAmount}
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border-t bg-card outline-none"
          >
            <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-border" />
            <SheetHeader
              title={<DrawerPrimitive.Title className="font-serif text-2xl">{title}</DrawerPrimitive.Title>}
              onClose={() => onOpenChange(false)}
            />
            {form}
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    );
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-[#0c1a28]/50 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onOpenAutoFocus={focusAmount}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-full max-w-md -translate-x-1/2 -translate-y-1/2 flex-col rounded-2xl border bg-card shadow-lg outline-none duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <SheetHeader
            title={<DialogPrimitive.Title className="font-serif text-2xl">{title}</DialogPrimitive.Title>}
            onClose={() => onOpenChange(false)}
          />
          {form}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function SheetHeader({ title, onClose }: { title: ReactNode; onClose: () => void }) {
  return (
    <div className="flex shrink-0 items-center justify-between pl-5 pr-3 pt-2 md:pt-4">
      {title}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        data-testid="button-close-form"
        className="grid size-11 place-items-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
      >
        <X size={18} />
      </button>
    </div>
  );
}

const chip =
  "relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition duration-200";
const chipOn = "border-primary bg-primary text-primary-foreground";
const chipOff = "bg-background hover:border-foreground/30 hover:bg-muted";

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
  const today = localDay();
  const yesterday = localDay(-1);
  const otherDate = draft.date !== today && draft.date !== yesterday;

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
        <div>
          <label
            key={errors.amount ? attempts : "amount"}
            className={`flex items-baseline gap-2 border-b-2 pb-1 font-mono transition-colors duration-200 focus-within:border-primary ${errors.amount ? "shake border-destructive" : ""}`}
          >
            <span className="sr-only">Amount in taka</span>
            <span aria-hidden className="text-3xl text-muted-foreground">৳</span>
            <input
              ref={amountRef}
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              value={draft.amount}
              onChange={(event) => patch({ amount: cleanAmount(event.target.value) })}
              placeholder="0"
              aria-invalid={!!errors.amount}
              data-testid="input-expense-amount"
              className="w-full min-w-0 bg-transparent text-5xl tracking-tighter outline-none placeholder:text-muted-foreground/40"
            />
          </label>
          <FieldError message={errors.amount} />
        </div>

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

        <div role="group" aria-label="Date">
          <p className="mb-2 text-sm text-muted-foreground">Date</p>
          <div className="flex flex-wrap gap-2">
            {[
              { label: "Today", day: today },
              { label: "Yesterday", day: yesterday },
            ].map(({ label, day }) => (
              <button
                key={label}
                type="button"
                aria-pressed={draft.date === day}
                onClick={() => patch({ date: day })}
                data-testid={`button-date-${label.toLowerCase()}`}
                className={`${chip} ${draft.date === day ? chipOn : chipOff}`}
              >
                {label}
              </button>
            ))}
            <label
              className={`${chip} focus-within:ring-2 focus-within:ring-ring ${otherDate ? chipOn : chipOff}`}
            >
              <CalendarDays size={15} />
              {otherDate && draft.date ? shortDate(draft.date) : "Other"}
              <input
                type="date"
                aria-label="Other date"
                value={draft.date}
                onChange={(event) => patch({ date: event.target.value })}
                onClick={(event) => {
                  // Desktop browsers only open the picker from its small icon.
                  try {
                    event.currentTarget.showPicker();
                  } catch {
                    /* Unsupported: the browser's own behaviour applies. */
                  }
                }}
                data-testid="input-expense-date"
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </div>
          <FieldError message={errors.date} />
        </div>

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

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-2 text-sm font-medium text-destructive">
      {message}
    </p>
  );
}
