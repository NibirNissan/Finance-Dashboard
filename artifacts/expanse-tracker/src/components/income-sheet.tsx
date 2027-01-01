import { useMemo, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { Check, Loader2 } from "lucide-react";
import type { Income, IncomeKind } from "@workspace/api-client-react";
import { AppSheet } from "@/components/app-sheet";
import {
  AmountField,
  DateField,
  FieldError,
  chip,
  chipOff,
  chipOn,
  taka,
  textInput,
} from "@/components/sheet-fields";
import { NOTE_MAX } from "@/lib/expense-draft";
import {
  KINDS,
  METHOD_MAX,
  PAYER_MAX,
  WORK_MAX,
  incomeErrors,
  methodChoices,
} from "@/lib/income-draft";
import type { IncomeDraft } from "@/lib/income-draft";
import { nameKey, namesByUse } from "@/lib/income-stats";

interface IncomeSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Changes on every opening, so each one starts from its own draft. */
  formKey: number;
  initial: IncomeDraft;
  isEditing: boolean;
  kinds: IncomeKind[];
  incomes: Income[];
  /** Rejects when it could not be saved. */
  onSave: (draft: IncomeDraft) => Promise<void>;
}

export function IncomeSheet(props: IncomeSheetProps) {
  const { open, onOpenChange, formKey, isEditing } = props;
  const amountRef = useRef<HTMLInputElement>(null);

  return (
    <AppSheet
      open={open}
      onOpenChange={onOpenChange}
      title={isEditing ? "Edit income" : "Add income"}
      closeTestId="button-close-income-form"
      // Focusing during the opening tap is what lets phones raise the keypad.
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        amountRef.current?.focus();
      }}
    >
      <IncomeForm key={formKey} {...props} amountRef={amountRef} />
    </AppSheet>
  );
}

const SUGGESTIONS_SHOWN = 8;

function IncomeForm({
  initial,
  isEditing,
  kinds,
  incomes,
  onSave,
  amountRef,
}: IncomeSheetProps & { amountRef: RefObject<HTMLInputElement | null> }) {
  const [draft, setDraft] = useState(initial);
  // Bumped on each refused save, which replays the shake on what is missing.
  const [attempts, setAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const patch = (values: Partial<IncomeDraft>) => setDraft((before) => ({ ...before, ...values }));

  const errors = attempts > 0 ? incomeErrors(draft) : {};
  const words = KINDS[draft.kind];
  const { clients, works } = useMemo(() => {
    const sameKind = incomes.filter((income) => income.kind === draft.kind);
    return {
      clients: namesByUse(sameKind, "client").filter((name) => name !== words.anyPayer),
      works: namesByUse(sameKind, "work"),
    };
  }, [incomes, draft.kind, words]);
  const methods = useMemo(() => methodChoices(namesByUse(incomes, "method")), [incomes]);
  const isListed = methods.some((method) => nameKey(method) === nameKey(draft.method));
  const [otherMethod, setOtherMethod] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const found = incomeErrors(draft);
    if (Object.keys(found).length > 0) {
      setAttempts((n) => n + 1);
      if (found.amount) amountRef.current?.focus();
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      await onSave(draft);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-5 overflow-y-auto overscroll-contain px-5 pb-4 pt-2">
        <AmountField
          inputRef={amountRef}
          value={draft.amount}
          onChange={(amount) => patch({ amount })}
          error={errors.amount}
          attempts={attempts}
          testId="input-income-amount"
        />

        {kinds.length > 1 && (
          <div role="group" aria-label="Earned from">
            <p className="mb-2 text-sm text-muted-foreground">Earned from</p>
            <div className="flex flex-wrap gap-2">
              {kinds.map((kind) => (
                <Chip key={kind} selected={draft.kind === kind} onClick={() => patch({ kind })} testId={`button-kind-${kind}`}>
                  {KINDS[kind].label}
                </Chip>
              ))}
            </div>
          </div>
        )}

        <div key={errors.client ? attempts : "client"} className={errors.client ? "shake" : undefined}>
          <NameField
            label={words.payer}
            example={words.payerExample}
            value={draft.client}
            onChange={(client) => patch({ client })}
            maxLength={PAYER_MAX}
            names={clients}
            testId="input-income-client"
          />
          <FieldError message={errors.client} />
        </div>

        <div
          role="group"
          aria-label="How did it come?"
          key={errors.method ? `method-${attempts}` : "method"}
          className={errors.method ? "shake" : undefined}
        >
          <p className="mb-2 text-sm text-muted-foreground">How did it come?</p>
          <div className="flex flex-wrap gap-2">
            {methods.map((method) => (
              <Chip
                key={method}
                selected={!otherMethod && nameKey(draft.method) === nameKey(method)}
                onClick={() => {
                  setOtherMethod(false);
                  patch({ method });
                }}
                testId={`button-method-${method}`}
              >
                {method}
              </Chip>
            ))}
            <Chip
              selected={otherMethod}
              onClick={() => {
                setOtherMethod(true);
                if (isListed) patch({ method: "" });
              }}
              testId="button-method-other"
            >
              Other
            </Chip>
          </div>
          {otherMethod && (
            <input
              autoFocus
              aria-label="Other way"
              value={draft.method}
              onChange={(event) => patch({ method: event.target.value })}
              maxLength={METHOD_MAX}
              autoComplete="off"
              placeholder="e.g. Wise"
              data-testid="input-income-method"
              className={`${textInput} mt-2`}
            />
          )}
          <FieldError message={errors.method} />
        </div>

        <DateField
          value={draft.date}
          onChange={(date) => patch({ date })}
          error={errors.date}
          testId="input-income-date"
        />

        <NameField
          label={words.work}
          example={words.workExample}
          value={draft.work}
          onChange={(work) => patch({ work })}
          maxLength={WORK_MAX}
          names={works}
          testId="input-income-work"
        />

        <label className="grid gap-2 text-sm text-muted-foreground">
          Note (optional)
          <textarea
            value={draft.note}
            onChange={(event) => patch({ note: event.target.value })}
            maxLength={NOTE_MAX}
            rows={2}
            data-testid="input-income-note"
            className="resize-none rounded-xl border bg-background px-3.5 py-2.5 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
          />
        </label>
      </div>

      <div className="shrink-0 border-t bg-card px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:rounded-b-2xl">
        {failed && (
          <p role="alert" className="mb-2 text-sm font-medium text-destructive">
            Couldn’t save. Check your connection, then try again.
          </p>
        )}
        <button
          disabled={saving}
          data-testid="button-save-income"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-70"
        >
          {saving && <Loader2 size={16} className="animate-spin" />}
          {isEditing ? "Save changes" : Number(draft.amount) > 0 ? `Add ${taka(Number(draft.amount))}` : "Add income"}
        </button>
      </div>
    </form>
  );
}

function Chip({ selected, onClick, testId, children }: { selected: boolean; onClick: () => void; testId: string; children: string }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} data-testid={testId} className={`${chip} ${selected ? chipOn : chipOff}`}>
      {selected && <Check size={14} className="pop" />}
      {children}
    </button>
  );
}

/** A text box with names used before under it, narrowed down while typing. */
function NameField({
  label,
  example,
  value,
  onChange,
  maxLength,
  names,
  testId,
}: {
  label: string;
  example: string;
  value: string;
  onChange: (name: string) => void;
  maxLength: number;
  names: string[];
  testId: string;
}) {
  const typed = nameKey(value);
  const offered = names
    .filter((name) => nameKey(name).includes(typed) && nameKey(name) !== typed)
    .slice(0, SUGGESTIONS_SHOWN);

  return (
    <div>
      <label className="grid gap-2 text-sm text-muted-foreground">
        {label}
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={maxLength}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={example}
          data-testid={testId}
          className={textInput}
        />
      </label>
      {offered.length > 0 && (
        <div className="no-scrollbar -mx-5 mt-2 flex gap-2 overflow-x-auto px-5" data-vaul-no-drag>
          {offered.map((name) => (
            <button key={name} type="button" onClick={() => onChange(name)} className={`${chip} ${chipOff} max-w-[240px]`}>
              <span className="truncate">{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
