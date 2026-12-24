import type { ReactNode } from "react";
import { Link } from "wouter";
import { Mic, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import { useShellTheme } from "@/components/app-shell";
import { useExpenseEditor } from "@/components/expense-editor";
import { useLocalUser } from "@/hooks/use-local-user";

/** Title bar shared by the signed-in pages. Children go in a row under the title. */
export function PageHeader({
  eyebrow,
  title,
  showAdd = true,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  showAdd?: boolean;
  children?: ReactNode;
}) {
  const { user } = useLocalUser();
  const { dark, toggleTheme } = useShellTheme();
  const { openAdd, openVoice, refresh } = useExpenseEditor();
  const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <header className="border-b border-border/70 px-4 py-5 sm:px-5 md:px-10 md:py-7">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[.16em] text-muted-foreground">{eyebrow}</p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight md:text-4xl">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/profile"
            title={user?.name ?? "Profile"}
            aria-label="Profile"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm transition hover:opacity-80"
          >
            {(user?.name ?? "U").split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)}
          </Link>
          <button
            onClick={toggleTheme}
            data-testid="button-theme-toggle"
            aria-label={themeLabel}
            title={themeLabel}
            className="grid size-10 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground transition hover:text-foreground"
          >
            {dark ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {showAdd && (
            <>
              <button
                onClick={refresh}
                data-testid="button-refresh"
                aria-label="Refresh expenses"
                className="hidden size-10 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground transition hover:-rotate-12 hover:text-foreground sm:grid"
              >
                <RefreshCw size={17} />
              </button>
              <button
                onClick={openVoice}
                data-testid="button-voice-add"
                className="hidden items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm font-semibold shadow-sm transition hover:-translate-y-0.5 md:flex"
              >
                <Mic size={17} /> Speak
              </button>
              <button
                onClick={() => openAdd()}
                data-testid="button-quick-add"
                title="Add expense (N)"
                className="hidden items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:-translate-y-0.5 md:flex"
              >
                <Plus size={17} /> Add expense
              </button>
            </>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}
