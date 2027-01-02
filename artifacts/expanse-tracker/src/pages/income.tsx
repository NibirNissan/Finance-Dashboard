import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { AnimatePresence } from "framer-motion";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarDays, HandCoins, Pencil } from "lucide-react";
import type { Income, IncomeKind } from "@workspace/api-client-react";
import { AnimatedMoney } from "@/components/animated-money";
import { useIncomeEditor } from "@/components/income-editor";
import { KindsSheet, WithIncomes } from "@/components/income-kinds";
import { IncomeRow } from "@/components/income-row";
import { EmptyState } from "@/components/ledger-state";
import { MonthStepper } from "@/components/month-stepper";
import { PageHeader } from "@/components/page-header";
import { money, monthLabel, shiftMonth, thisMonth } from "@/lib/expense-format";
import { KINDS } from "@/lib/income-draft";
import { groupBy, monthOf, sumOf } from "@/lib/income-stats";
import type { IncomeGroup } from "@/lib/income-stats";

const ROWS_SHOWN = 8;
const GROUPS_SHOWN = 5;
const MONTHS_SHOWN = 6;

export default function IncomeOverview() {
  const { kinds, landed } = useIncomeEditor();
  const [month, setMonth] = useState(thisMonth);

  // Go to where a new payment landed, so the person sees it arrive
  const seenLanding = useRef(landed);
  useEffect(() => {
    if (!landed || landed === seenLanding.current) return;
    seenLanding.current = landed;
    setMonth(monthOf(landed));
  }, [landed]);

  return (
    <>
      <PageHeader eyebrow="Money coming in" title="Income">
        {kinds.length > 0 && <div className="mt-5 sm:mt-6"><MonthStepper month={month} onChange={setMonth} /></div>}
      </PageHeader>
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithIncomes>{(incomes) => <Overview incomes={incomes} month={month} />}</WithIncomes>
      </div>
    </>
  );
}

function Overview({ incomes, month }: { incomes: Income[]; month: string }) {
  const { kinds, openAdd } = useIncomeEditor();
  const [kind, setKind] = useState<IncomeKind | null>(null);
  const [choosing, setChoosing] = useState(false);

  const ofKind = useMemo(() => (kind ? incomes.filter((income) => income.kind === kind) : incomes), [incomes, kind]);
  const inMonth = useMemo(() => ofKind.filter((income) => monthOf(income) === month), [ofKind, month]);
  const year = month.slice(0, 4);
  const yearTotal = sumOf(ofKind.filter((income) => income.date.startsWith(year)));
  const clients = groupBy(inMonth, "client");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div className="flex items-center gap-2">
        {kinds.length > 1 ? (
          <div role="group" aria-label="Earned from" className="no-scrollbar flex min-w-0 flex-1 overflow-x-auto rounded-xl border bg-card p-1 shadow-sm sm:flex-none">
            {[null, ...kinds].map((option) => (
              <button
                key={option ?? "all"}
                onClick={() => setKind(option)}
                aria-pressed={kind === option}
                data-testid={`button-show-${option ?? "all"}`}
                className={`h-10 flex-1 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition ${kind === option ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {option ? KINDS[option].label : "All"}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm font-semibold">{KINDS[kinds[0]].label}</p>
        )}
        <button
          onClick={() => setChoosing(true)}
          data-testid="button-change-kinds"
          aria-label="Change how you earn"
          title="Change how you earn"
          className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <Pencil size={15} />
        </button>
        <KindsSheet open={choosing} onOpenChange={setChoosing} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <section className="flow feature-card relative overflow-hidden rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg sm:p-6 md:p-8">
          <div className="flow-drift absolute -right-10 -top-16 size-64 rounded-full border-[28px] border-accent/20" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <p className="text-sm text-primary-foreground/65">Received in {monthLabel(month)}</p>
              <CalendarDays size={18} className="text-accent" />
            </div>
            <p data-testid="text-income-total" className="mt-6 font-mono text-4xl tracking-[-.08em] sm:mt-7 sm:text-5xl md:text-6xl">
              <AnimatedMoney value={sumOf(inMonth)} format={money} />
            </p>
            <div className="mt-7 flex flex-wrap items-end justify-between gap-3 text-sm text-primary-foreground/60">
              <p><span className="font-semibold text-primary-foreground">{inMonth.length}</span> {inMonth.length === 1 ? "payment" : "payments"}</p>
              <p>All of {year}: <span data-testid="text-income-year" className="font-mono font-semibold text-primary-foreground">{money(yearTotal)}</span></p>
            </div>
          </div>
        </section>
        <Breakdown title="Who paid" groups={clients} empty="Nobody has paid in this month yet." />
      </div>

      {ofKind.length === 0 ? (
        <EmptyState icon={HandCoins} title="No income yet" text="Add a payment with who sent it, how much, how it came and when.">
          <button onClick={() => openAdd(kind ?? undefined)} data-testid="button-empty-add-income" className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Add income</button>
        </EmptyState>
      ) : (
        <>
          <MonthsChart incomes={ofKind} month={month} />
          {inMonth.length > 0 && (
            <>
              <div className="grid gap-5 md:grid-cols-2">
                <Breakdown title="How it came" groups={groupBy(inMonth, "method")} empty="" />
                <Breakdown title="For what" groups={groupBy(inMonth, "work")} empty="Fill in the work or product when adding income to see it here." />
              </div>
              <section className="mt-3">
                <div className="flow-row mb-4 flex items-end justify-between gap-3">
                  <h2 className="font-serif text-2xl sm:text-3xl">Payments in {monthLabel(month).split(" ")[0]}</h2>
                  <Link href="/income/payments" className="py-2 text-sm font-semibold text-muted-foreground underline underline-offset-4 transition hover:text-foreground">See all</Link>
                </div>
                <div key={`${month}-${kind}`} className="overflow-clip rounded-2xl border bg-card shadow-sm">
                  <AnimatePresence initial={false}>
                    {inMonth.slice(0, ROWS_SHOWN).map((income) => <IncomeRow key={income.id} income={income} />)}
                  </AnimatePresence>
                </div>
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Breakdown({ title, groups, empty }: { title: string; groups: IncomeGroup[]; empty: string }) {
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  const rest = groups.slice(GROUPS_SHOWN);
  const rows = groups.slice(0, GROUPS_SHOWN).map(({ key, name, total }) => ({ key, name, total }));
  if (rest.length > 0) {
    rows.push({ key: "", name: `${rest.length} more`, total: rest.reduce((sum, group) => sum + group.total, 0) });
  }

  return (
    <section className="flow rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:p-8">
      <h2 className="font-serif text-xl sm:text-2xl">{title}</h2>
      {rows.length === 0 && <p className="mt-4 text-sm text-muted-foreground">{empty}</p>}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4">
        {rows.map((row) => (
          <div key={row.key}>
            <div className="mb-1.5 flex justify-between gap-4 text-sm">
              <span className="truncate font-medium">{row.name}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{money(row.total)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${(row.total / total) * 100}%`, backgroundColor: "var(--category-1)" }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function MonthsChart({ incomes, month }: { incomes: Income[]; month: string }) {
  const data = Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const shown = shiftMonth(month, index - MONTHS_SHOWN + 1);
    return {
      month: shown,
      label: new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(`${shown}-01T12:00:00`)),
      total: sumOf(incomes.filter((income) => monthOf(income) === shown)),
    };
  });
  const tick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };

  return (
    <section className="flow rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:p-8">
      <h2 className="font-serif text-xl sm:text-2xl">Month by month</h2>
      <div className="mt-5">
        {data.every((entry) => entry.total === 0) ? (
          <p className="grid h-[200px] place-items-center text-sm text-muted-foreground">No income in these six months.</p>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="35%">
              <XAxis dataKey="label" tick={tick} axisLine={false} tickLine={false} />
              <YAxis tickFormatter={(value: number) => (value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(value))} tick={tick} axisLine={false} tickLine={false} width={44} />
              <Tooltip
                formatter={(value: number) => [money(value), "Received"]}
                contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", color: "hsl(var(--foreground))" }}
                itemStyle={{ color: "hsl(var(--foreground))" }}
                cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
              />
              <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={56}>
                {data.map((entry) => <Cell key={entry.month} fill="var(--category-1)" fillOpacity={entry.month === month ? 1 : 0.45} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
