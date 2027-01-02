import { Link } from "wouter";
import { ChevronRight, Users } from "lucide-react";
import type { Income } from "@workspace/api-client-react";
import { useIncomeEditor } from "@/components/income-editor";
import { WithIncomes } from "@/components/income-kinds";
import { kindColor } from "@/components/income-row";
import { EmptyState } from "@/components/ledger-state";
import { PageHeader } from "@/components/page-header";
import { categoryTint, dateOnly, money } from "@/lib/expense-format";
import { ALL_KINDS, KINDS } from "@/lib/income-draft";
import { groupBy, sumOf } from "@/lib/income-stats";

const fullDate = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${dateOnly(date)}T12:00:00`),
  );

export default function IncomeClients() {
  return (
    <>
      <PageHeader eyebrow="Clients and customers" title="Who paid" />
      <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
        <WithIncomes>{(incomes) => <Clients incomes={incomes} />}</WithIncomes>
      </div>
    </>
  );
}

function Clients({ incomes }: { incomes: Income[] }) {
  const { kinds, openAdd } = useIncomeEditor();
  const clients = groupBy(incomes, "client");

  if (clients.length === 0) {
    return (
      <EmptyState icon={Users} title="Nobody yet" text="Everyone who pays you will be listed here, with how much they have paid in total.">
        <button onClick={() => openAdd()} className="h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Add income</button>
      </EmptyState>
    );
  }

  return (
    <>
      <div className="mb-3 flex items-baseline justify-between gap-4 px-1">
        <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground">{clients.length}</span> in total, all time</p>
        <p className="font-mono text-lg font-medium">{money(sumOf(incomes))}</p>
      </div>
      <ul className="overflow-clip rounded-2xl border bg-card shadow-sm">
        {clients.map((client) => {
          const color = kindColor(client.incomes[0].kind);
          const clientKinds = ALL_KINDS.filter((kind) => client.incomes.some((income) => income.kind === kind));
          return (
            <li key={client.key} className="flow-row border-b last:border-0">
              <Link href={`/income/payments?client=${encodeURIComponent(client.name)}`} data-testid={`link-client-${client.key}`} className="flex items-center gap-3 px-4 py-4 outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 md:px-6">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ backgroundColor: categoryTint(color), color: `color-mix(in srgb, ${color} 60%, hsl(var(--foreground)))` }}>
                  {client.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{client.name}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {kinds.length > 1 && `${clientKinds.map((kind) => KINDS[kind].label).join(", ")}. `}
                    {client.incomes.length} {client.incomes.length === 1 ? "payment" : "payments"}, last on {fullDate(client.incomes[0].date)}
                  </span>
                </span>
                <span className="whitespace-nowrap font-mono text-sm font-medium">{money(client.total)}</span>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
