import { useMemo, useState } from "react";
import { useSearch } from "wouter";
import { AnimatePresence } from "framer-motion";
import { HandCoins, Search, X } from "lucide-react";
import type { Income } from "@workspace/api-client-react";
import { useIncomeEditor } from "@/components/income-editor";
import { WithIncomes } from "@/components/income-kinds";
import { IncomeRow } from "@/components/income-row";
import { EmptyState } from "@/components/ledger-state";
import { PageHeader } from "@/components/page-header";
import { money, monthLabel } from "@/lib/expense-format";
import { KINDS } from "@/lib/income-draft";
import { filterIncomes, groupIncomesByMonth, nameKey, namesByUse, sumOf } from "@/lib/income-stats";
import type { IncomeFilter } from "@/lib/income-stats";

const PAGE_SIZE = 50;
const NO_FILTER: IncomeFilter = { text: "", client: null, method: null, kind: null };

export default function IncomePayments() {
  return (
    <>
      <PageHeader eyebrow="Every month, one place" title="All payments" />
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithIncomes>{(incomes) => <Payments incomes={incomes} />}</WithIncomes>
      </div>
    </>
  );
}

function Payments({ incomes }: { incomes: Income[] }) {
  const { kinds, openAdd } = useIncomeEditor();
  // "Who paid" links here with the name in the address
  const search = useSearch();
  const [filter, setFilter] = useState<IncomeFilter>(() => ({ ...NO_FILTER, client: new URLSearchParams(search).get("client") }));
  const [limit, setLimit] = useState(PAGE_SIZE);

  const found = useMemo(() => filterIncomes(incomes, filter), [incomes, filter]);
  // From everything found, so a month cut off by the limit still shows its real total
  const monthTotals = useMemo(
    () => new Map(groupIncomesByMonth(found).map((group) => [group.month, sumOf(group.incomes)])),
    [found],
  );
  const methods = useMemo(() => namesByUse(incomes, "method"), [incomes]);
  const change = (values: Partial<IncomeFilter>) => {
    setFilter((before) => ({ ...before, ...values }));
    setLimit(PAGE_SIZE);
  };

  if (incomes.length === 0) {
    return (
      <EmptyState icon={HandCoins} title="Nothing here yet" text="Once you add income, you can search every payment here, whatever month it came.">
        <button onClick={() => openAdd()} className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Add income</button>
      </EmptyState>
    );
  }

  const chip = (selected: boolean) =>
    `h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition ${selected ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground"}`;

  return (
    <>
      <label className="relative block">
        <span className="sr-only">Search payments</span>
        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          value={filter.text}
          onChange={(event) => change({ text: event.target.value })}
          placeholder="Search by name, work or note"
          data-testid="input-search-incomes"
          className="h-12 w-full rounded-xl border bg-card pl-11 pr-12 text-base shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
        />
        {filter.text && (
          <button onClick={() => change({ text: "" })} aria-label="Clear search" className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg p-3 text-muted-foreground hover:text-foreground"><X size={16} /></button>
        )}
      </label>
      <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto pb-1">
        {filter.client && (
          <button onClick={() => change({ client: null })} aria-label={`Stop showing only ${filter.client}`} className={`${chip(true)} flex items-center gap-1.5`}>
            {filter.client} <X size={13} />
          </button>
        )}
        {kinds.length > 1 && (
          <>
            {kinds.map((kind) => (
              <button key={kind} onClick={() => change({ kind: filter.kind === kind ? null : kind })} aria-pressed={filter.kind === kind} className={chip(filter.kind === kind)}>{KINDS[kind].label}</button>
            ))}
            <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
          </>
        )}
        {methods.map((method) => {
          const selected = filter.method !== null && nameKey(filter.method) === nameKey(method);
          return <button key={method} onClick={() => change({ method: selected ? null : method })} aria-pressed={selected} className={chip(selected)}>{method}</button>;
        })}
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-4" aria-live="polite">
        <p data-testid="text-found-count" className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{found.length}</span> {found.length === 1 ? "payment" : "payments"}</p>
        <p data-testid="text-found-total" className="font-mono text-lg font-medium">{money(sumOf(found))}</p>
      </div>

      {found.length === 0 ? (
        <div className="mt-4">
          <EmptyState icon={Search} title="No matches" text="Try a shorter word, or clear the filters to see everything.">
            <button onClick={() => change(NO_FILTER)} className="h-11 rounded-lg border px-4 text-sm font-semibold transition hover:bg-muted">Clear filters</button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-6">
          {groupIncomesByMonth(found.slice(0, limit)).map((group) => (
            <section key={group.month}>
              <div className="flow-row mb-2 flex items-baseline justify-between gap-4 px-1">
                <h2 className="font-serif text-xl">{monthLabel(group.month)}</h2>
                <span className="font-mono text-xs text-muted-foreground">{money(monthTotals.get(group.month) ?? 0)}</span>
              </div>
              <div className="overflow-clip rounded-2xl border bg-card shadow-sm">
                {/* Remounted when the filter changes: only real edits should animate rows */}
                <AnimatePresence initial={false} key={JSON.stringify(filter)}>
                  {group.incomes.map((income) => <IncomeRow key={income.id} income={income} />)}
                </AnimatePresence>
              </div>
            </section>
          ))}
          {found.length > limit && (
            <button onClick={() => setLimit((before) => before + PAGE_SIZE)} className="h-12 rounded-xl border bg-card text-sm font-semibold text-muted-foreground shadow-sm transition hover:text-foreground">
              Show {Math.min(PAGE_SIZE, found.length - limit)} more
            </button>
          )}
        </div>
      )}
    </>
  );
}
