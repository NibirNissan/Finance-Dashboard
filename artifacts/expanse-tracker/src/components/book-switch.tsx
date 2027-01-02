import { User, UsersRound } from "lucide-react";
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
