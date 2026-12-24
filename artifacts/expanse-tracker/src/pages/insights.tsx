import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, TrendingUp } from "lucide-react";
import type { Expense } from "@workspace/api-client-react";
import { useExpenseEditor } from "@/components/expense-editor";
import { EmptyState, WithExpenses } from "@/components/ledger-state";
import { PageHeader } from "@/components/page-header";
import { localDay } from "@/lib/expense-draft";
import { money, monthLabel, prettyDate, shiftMonth, thisMonth } from "@/lib/expense-format";
import { monthInsights } from "@/lib/expense-stats";
import type { MonthInsights } from "@/lib/expense-stats";

export default function Insights() {
  const [month, setMonth] = useState(thisMonth);
  const step = "rounded-lg p-3 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35";

  return (
    <>
      <PageHeader eyebrow="Where it goes" title="Insights">
        <div className="mt-5 flex items-center justify-between gap-1 rounded-xl border bg-card p-1 shadow-sm sm:mt-6 sm:w-fit">
          <button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className={step}><ArrowLeft size={15} /></button>
          <span className="min-w-[140px] text-center font-mono text-xs font-medium">{monthLabel(month)}</span>
          <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth()} aria-label="Next month" className={step}><ArrowRight size={15} /></button>
        </div>
      </PageHeader>
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithExpenses>{(expenses) => <MonthView key={month} expenses={expenses} month={month} />}</WithExpenses>
      </div>
    </>
  );
}

function MonthView({ expenses, month }: { expenses: Expense[]; month: string }) {
  const insights = useMemo(() => monthInsights(expenses, month, localDay()), [expenses, month]);
  const previousMonth = monthLabel(shiftMonth(month, -1)).split(" ")[0];
  const against = insights.partial ? `${previousMonth} 1–${insights.days}` : previousMonth;

  if (insights.total === 0) {
    return (
      <EmptyState icon={TrendingUp} title={`Nothing spent in ${monthLabel(month)}`} text="Your daily pattern and what changed since the month before will show here once there are expenses." />
    );
  }

  return (
    <div className="grid gap-5">
      <section className="grid gap-4 sm:grid-cols-3">
        <Stat label="Average per day" value={money(insights.dailyAverage)} note={insights.partial ? `over ${insights.days} days so far` : `over ${insights.days} days`} />
        <Stat
          label={`Compared with ${against}`}
          value={<Change now={insights.total} before={insights.previousTotal} />}
          note={`${money(insights.total)} now, ${money(insights.previousTotal)} then`}
        />
        <Stat
          label="Biggest expense"
          value={money(insights.biggest?.amount ?? 0)}
          note={insights.biggest ? `${insights.biggest.title}, ${prettyDate(insights.biggest.date)}` : ""}
        />
      </section>
      <DailyChart insights={insights} month={month} />
      <CategoryChanges insights={insights} against={against} />
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-3 text-2xl font-semibold tracking-tight lg:text-3xl">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  if (before === 0) return <>{now === 0 ? "No change" : "New"}</>;
  const percent = Math.round(((now - before) / before) * 100);
  if (percent === 0) return <>About the same</>;
  const Icon = percent > 0 ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className="size-[.8em]" aria-hidden />
      {Math.abs(percent)}% {percent > 0 ? "more" : "less"}
    </span>
  );
}

function DailyChart({ insights, month }: { insights: MonthInsights; month: string }) {
  const { daily } = insights;
  const peak = daily.reduce((top, day) => (day.total > top.total ? day : top));
  const [picked, setPicked] = useState<number | null>(null);
  const day = picked === null ? peak : daily[picked - 1];
  const dateOf = (number: number) => prettyDate(`${month}-${String(number).padStart(2, "0")}`);

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h2 className="font-serif text-2xl">Day by day</h2>
        <p data-testid="text-day-readout" className="text-sm text-muted-foreground">
          {picked === null ? "Highest: " : ""}{dateOf(day.day)}, <span className="font-mono font-medium text-foreground">{money(day.total)}</span>
          {day.count > 0 && ` in ${day.count} ${day.count === 1 ? "expense" : "expenses"}`}
        </p>
      </div>
      <div aria-hidden onPointerLeave={() => setPicked(null)} className="mt-6 flex h-44 border-b">
        {daily.map(({ day: number, total }) => (
          <div
            key={number}
            data-testid={`bar-day-${number}`}
            onPointerEnter={() => setPicked(number)}
            onPointerDown={() => setPicked(number)}
            className="group flex h-full flex-1 items-end px-px"
          >
            <div
              className={`bar-grow mx-auto w-full max-w-6 rounded-t bg-primary transition-opacity ${picked !== null && picked !== number ? "opacity-40" : ""}`}
              style={{ height: total > 0 ? `max(3px, ${(total / peak.total) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden className="mt-2 flex text-[11px] text-muted-foreground">
        {daily.map(({ day: number }) => (
          <span key={number} className="flex flex-1 justify-center">
            <span className="w-0 text-center"><span className="-translate-x-1/2 inline-block">{number === 1 || number % 5 === 0 ? number : ""}</span></span>
          </span>
        ))}
      </div>
      <table className="sr-only">
        <caption>Spending per day in {monthLabel(month)}</caption>
        <thead><tr><th>Date</th><th>Spent</th></tr></thead>
        <tbody>
          {daily.filter(({ total }) => total > 0).map(({ day: number, total }) => (
            <tr key={number}><td>{dateOf(number)}</td><td>{money(total)}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function CategoryChanges({ insights, against }: { insights: MonthInsights; against: string }) {
  const { colorOf } = useExpenseEditor();

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:p-8">
      <h2 className="font-serif text-2xl">What changed</h2>
      <p className="mt-1 text-sm text-muted-foreground">Each category against {against}, biggest change first.</p>
      <ul className="mt-5 divide-y">
        {insights.categories.map(({ category, total, previous }) => {
          const change = total - previous;
          const Icon = change > 0 ? ArrowUp : ArrowDown;
          return (
            <li key={category} className="flex items-center gap-3 py-3.5 text-sm">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorOf(category) }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{category || "No category"}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{money(previous)} then, {money(total)} now</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 font-mono font-medium">
                {Math.abs(change) < 0.005 ? "Same" : <><Icon size={14} aria-label={change > 0 ? "Up" : "Down"} />{money(Math.abs(change))}</>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
