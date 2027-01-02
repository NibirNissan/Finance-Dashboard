import { Link } from "wouter";
import { HandCoins, Lock, ReceiptText } from "lucide-react";
import { useFeature } from "@/hooks/use-feature";
import { MODE_HOME } from "@/lib/ledger-mode";
import type { LedgerMode } from "@/lib/ledger-mode";

const MODES = [
  { mode: "expense", label: "Expense", icon: ReceiptText },
  { mode: "income", label: "Income", icon: HandCoins },
] as const;

/** Moves between the two ledgers. `dark` is for the sidebar. */
export function ModeSwitch({ mode, dark = false }: { mode: LedgerMode; dark?: boolean }) {
  const hasIncome = useFeature("income");
  return (
    <nav
      aria-label="Expense or income"
      className={`relative grid grid-cols-2 rounded-xl border p-1 ${dark ? "border-sidebar-border bg-sidebar-accent/60" : "bg-card shadow-sm"}`}
    >
      <span
        aria-hidden
        className={`absolute inset-y-1 left-1 w-[calc(50%-.25rem)] rounded-lg transition-transform duration-[420ms] ease-[cubic-bezier(.22,1,.36,1)] ${dark ? "bg-sidebar-primary" : "bg-primary"} ${mode === "income" ? "translate-x-full" : ""}`}
      />
      {MODES.map(({ mode: to, label, icon: Icon }) => {
        const active = to === mode;
        const color = active
          ? dark ? "text-sidebar-primary-foreground" : "text-primary-foreground"
          : dark ? "text-sidebar-foreground/70 hover:text-sidebar-foreground" : "text-muted-foreground hover:text-foreground";
        return (
          <Link
            key={to}
            href={MODE_HOME[to]}
            // "true", not "page": the page itself is marked in the main menu
            aria-current={active ? "true" : undefined}
            data-testid={`${dark ? "sidebar" : "phone"}-mode-${to}`}
            style={dark && active ? { color: "hsl(var(--sidebar-primary-foreground))" } : undefined}
            className={`relative flex items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-ring ${dark ? "h-9" : "h-11"} ${color}`}
          >
            {to === "income" && !hasIncome ? <Lock size={14} aria-label="Paid plan" /> : <Icon size={15} />}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
