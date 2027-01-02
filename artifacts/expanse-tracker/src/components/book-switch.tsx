import { Link } from "wouter";
import { Lock, User, UsersRound } from "lucide-react";
import { useBook } from "@/hooks/use-book";

/** Picks whose expenses are open. Only for people in a family; others have one book. */
export function BookSwitch({ dark = false }: { dark?: boolean }) {
  const { book, family, setBook } = useBook();
  if (!family) return null;

  const options = [
    { value: "personal", label: "Only me", icon: User },
    { value: "family", label: "Family", icon: UsersRound },
  ] as const;
  return (
    <div role="group" aria-label="Whose expenses" className="mt-2 grid grid-cols-2 gap-1">
      {options.map(({ value, label, icon: Icon }) => {
        const active = value === book;
        const color = dark
          ? active ? "bg-sidebar-accent text-sidebar-foreground" : "text-sidebar-foreground/70 hover:text-sidebar-foreground"
          : active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground";
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            onClick={() => setBook(value)}
            data-testid={`${dark ? "sidebar" : "phone"}-book-${value}`}
            className={`flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-[13px] font-semibold outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-ring ${dark ? "h-9" : "h-11"} ${color}`}
          >
            <Icon size={15} className="shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Why nothing can be added, and who can change that. */
export function ReadOnlyNote() {
  const { family } = useBook();
  if (!family || family.open) return null;
  const owner = family.members.find((member) => member.role === "owner");
  return (
    <div data-testid="family-read-only" className="flex flex-wrap items-center gap-x-3 rounded-2xl border bg-card px-4 py-2 text-sm shadow-sm">
      <Lock size={16} className="shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 py-2">
        {family.role === "owner"
          ? "The family book needs your paid plan. Until then everyone can read it, but nobody can add to it."
          : `You can read the family book, but not add to it, until ${owner?.name ?? "its owner"} renews the plan.`}
      </p>
      {family.role === "owner" && <Link href="/pricing" className="flex h-11 items-center font-semibold underline underline-offset-4">See plans</Link>}
    </div>
  );
}

/** Said before saving, so nobody shares an expense without meaning to. */
export function SharedNote() {
  const { book, family } = useBook();
  if (book !== "family" || !family) return null;
  return (
    <p data-testid="text-shared-note" className="mx-5 mt-1 flex items-center gap-2 text-sm text-muted-foreground">
      <UsersRound size={15} className="shrink-0" />
      <span className="truncate">Everyone in {family.name} will see this</span>
    </p>
  );
}
