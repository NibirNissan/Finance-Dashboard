import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { getListIncomesQueryKey, useListIncomes } from "@workspace/api-client-react";
import { AnimatedMoney } from "@/components/animated-money";
import { money } from "@/lib/expense-format";
import { monthOf, sumOf } from "@/lib/income-stats";

const action = "flex min-h-11 items-center gap-1.5 font-semibold text-primary-foreground underline underline-offset-4 transition hover:opacity-80";

/** The month's income and what is left of it. Sits inside the "Spent in" card, under the total. */
export function MonthBalance({ month, spent }: { month: string; spent: number }) {
  // Shares its data with income mode, so a payment added there shows here at once
  const list = useListIncomes({ query: { queryKey: getListIncomesQueryKey() } });
  const income = sumOf((list.data ?? []).filter((payment) => monthOf(payment) === month));
  const left = income - spent;

  return (
    <div className="mt-5 border-t border-primary-foreground/15 pt-4 text-sm text-primary-foreground/65">
      {!list.data ? (
        list.isError ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p>Couldn’t load your income.</p>
            <button onClick={() => void list.refetch()} data-testid="button-retry-balance" className={action}>Try again</button>
          </div>
        ) : (
          <div aria-label="Loading income" className="h-12 animate-pulse rounded-lg bg-primary-foreground/10" />
        )
      ) : income === 0 ? (
        // Without any income, "left" would only repeat the spending as a minus
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <p>No income added for this month.</p>
          <Link href="/income" data-testid="link-add-income" className={action}>Add income to see what’s left <ArrowRight aria-hidden size={14} /></Link>
        </div>
      ) : (
        <dl className="flex flex-wrap justify-between gap-x-6 gap-y-3">
          <div>
            <dt>Income</dt>
            <dd data-testid="text-balance-income" className="mt-1 font-mono text-lg tracking-tight text-primary-foreground sm:text-xl">
              <AnimatedMoney value={income} format={money} />
            </dd>
          </div>
          <div className="sm:text-right">
            <dt>{left < 0 ? "Overspent by" : "Left"}</dt>
            <dd data-testid="text-balance-left" className="mt-1 font-mono text-lg font-semibold tracking-tight text-primary-foreground sm:text-xl">
              <AnimatedMoney value={Math.abs(left)} format={money} />
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}
