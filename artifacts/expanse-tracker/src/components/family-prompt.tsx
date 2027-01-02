import { useState } from "react";
import { Link } from "wouter";
import { UsersRound, X } from "lucide-react";
import { useBook } from "@/hooks/use-book";
import { useLocalUser } from "@/hooks/use-local-user";

const STORAGE_KEY = "expanse-family-prompt";

/** For people who signed up as a family but have not started sharing. */
export function FamilyPrompt() {
  const { user } = useLocalUser();
  const { family } = useBook();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "off";
    } catch {
      return false;
    }
  });
  if (dismissed || family !== null || user?.accountType !== "Family") return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(STORAGE_KEY, "off");
    } catch {
      /* Private browsing: it shows again next time. */
    }
  };
  return (
    <div data-testid="family-prompt" className="mb-5 flex items-center gap-3 rounded-2xl border bg-card py-3 pl-4 pr-2 shadow-sm">
      <UsersRound size={19} className="shrink-0 text-primary" />
      <p className="min-w-0 flex-1 text-sm">Keep one book of expenses with your family.</p>
      <Link href="/family" className="flex h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold underline underline-offset-4">Set it up</Link>
      <button onClick={dismiss} aria-label="Dismiss" className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground">
        <X size={16} />
      </button>
    </div>
  );
}
