import type { RefObject } from "react";
import { CalendarDays } from "lucide-react";
import { cleanAmount, localDay } from "@/lib/expense-draft";

// Parts shared by the expense and income forms

export const taka = (amount: number) =>
  `৳${new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format(amount)}`;

const shortDate = (day: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(`${day}T12:00:00`),
  );

export const chip =
  "relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition duration-200";
export const chipOn = "border-primary bg-primary text-primary-foreground";
export const chipOff = "bg-background hover:border-foreground/30 hover:bg-muted";
export const textInput =
  "h-11 w-full rounded-xl border bg-background px-3.5 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15";

export function AmountField({
  inputRef,
  value,
  onChange,
  error,
  attempts,
  testId,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (amount: string) => void;
  error?: string;
  /** Refused saves so far: each one replays the shake. */
  attempts: number;
  testId: string;
}) {
  return (
    <div>
      <label
        key={error ? attempts : "amount"}
        className={`flex items-baseline gap-2 border-b-2 pb-1 font-mono transition-colors duration-200 focus-within:border-primary ${error ? "shake border-destructive" : ""}`}
      >
        <span className="sr-only">Amount in taka</span>
        <span aria-hidden className="text-3xl text-muted-foreground">৳</span>
        <input
          ref={inputRef}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          value={value}
          onChange={(event) => onChange(cleanAmount(event.target.value))}
          placeholder="0"
          aria-invalid={!!error}
          data-testid={testId}
          className="w-full min-w-0 bg-transparent text-5xl tracking-tighter outline-none placeholder:text-muted-foreground/40"
        />
      </label>
      <FieldError message={error} />
    </div>
  );
}

export function DateField({
  value,
  onChange,
  error,
  testId,
}: {
  value: string;
  onChange: (day: string) => void;
  error?: string;
  testId: string;
}) {
  const today = localDay();
  const yesterday = localDay(-1);
  const otherDate = value !== today && value !== yesterday;

  return (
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
            aria-pressed={value === day}
            onClick={() => onChange(day)}
            data-testid={`button-date-${label.toLowerCase()}`}
            className={`${chip} ${value === day ? chipOn : chipOff}`}
          >
            {label}
          </button>
        ))}
        <label
          className={`${chip} focus-within:ring-2 focus-within:ring-ring ${otherDate ? chipOn : chipOff}`}
        >
          <CalendarDays size={15} />
          {otherDate && value ? shortDate(value) : "Other"}
          <input
            type="date"
            aria-label="Other date"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onClick={(event) => {
              // Desktop browsers only open the picker from its small icon.
              try {
                event.currentTarget.showPicker();
              } catch {
                /* Unsupported: the browser's own behaviour applies. */
              }
            }}
            data-testid={testId}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>
      <FieldError message={error} />
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-2 text-sm font-medium text-destructive">
      {message}
    </p>
  );
}
