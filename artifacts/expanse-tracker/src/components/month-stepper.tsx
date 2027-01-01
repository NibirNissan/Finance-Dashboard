import { ArrowLeft, ArrowRight } from "lucide-react";
import { monthLabel, shiftMonth, thisMonth } from "@/lib/expense-format";

const step = "rounded-lg p-3 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35";

/** Moves month by month, up to the current one. */
export function MonthStepper({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-1 rounded-xl border bg-card p-1 shadow-sm sm:w-fit">
      <button onClick={() => onChange(shiftMonth(month, -1))} aria-label="Previous month" className={step}><ArrowLeft size={15} /></button>
      <span data-testid="text-month" className="min-w-[140px] text-center font-mono text-xs font-medium">{monthLabel(month)}</span>
      <button onClick={() => onChange(shiftMonth(month, 1))} disabled={month >= thisMonth()} aria-label="Next month" className={step}><ArrowRight size={15} /></button>
    </div>
  );
}
