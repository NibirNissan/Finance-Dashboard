import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Expense } from "@workspace/api-client-react";
import { useExpenseEditor } from "@/components/expense-editor";

export function WithExpenses({ children }: { children: (expenses: Expense[]) => ReactNode }) {
  const { list } = useExpenseEditor();
  return <WithList list={list}>{children}</WithList>;
}

/** Handles loading and failure, so a page only draws itself once it has its entries. */
export function WithList<T>({ list, children }: { list: UseQueryResult<T[], unknown>; children: (entries: T[]) => ReactNode }) {
  if (list.data) return <>{children(list.data)}</>;
  if (list.isError) {
    return (
      <div className="grid place-items-center gap-2 rounded-2xl border bg-card p-14 text-center shadow-sm">
        <p className="font-serif text-2xl">Couldn’t open the ledger</p>
        <p className="text-sm text-muted-foreground">Check your connection, then try again.</p>
        <button onClick={() => void list.refetch()} className="mt-2 flex h-11 items-center gap-2 rounded-lg border px-4 text-sm font-semibold transition hover:bg-muted">
          <RefreshCw size={14} /> Try again
        </button>
      </div>
    );
  }
  return (
    <div className="grid gap-3" aria-label="Loading">
      {[1, 2, 3, 4].map((item) => <div key={item} className="h-20 animate-pulse rounded-2xl bg-muted" />)}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-3 rounded-2xl border bg-card p-10 text-center shadow-sm sm:p-14">
      <div className="grid size-12 place-items-center rounded-full bg-accent/25 text-primary"><Icon size={22} /></div>
      <p className="font-serif text-2xl">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
