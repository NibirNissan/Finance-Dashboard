import { useState } from "react";
import type { ReactNode } from "react";
import { BriefcaseBusiness, Check, Laptop, Loader2, Store } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Income, IncomeKind } from "@workspace/api-client-react";
import { AppSheet } from "@/components/app-sheet";
import { useIncomeEditor } from "@/components/income-editor";
import { WithList } from "@/components/ledger-state";
import { useLocalUser } from "@/hooks/use-local-user";
import { ALL_KINDS, KINDS } from "@/lib/income-draft";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const ICONS: Record<IncomeKind, LucideIcon> = { business: Store, freelance: Laptop, job: BriefcaseBusiness };

const QUESTION = "How do you earn?";

/** The same question again, for changing the answer later. */
export function KindsSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <AppSheet open={open} onOpenChange={onOpenChange} title={QUESTION} closeTestId="button-close-kinds">
      <div className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <KindsForm label="Save" onDone={() => onOpenChange(false)} />
      </div>
    </AppSheet>
  );
}

/** They can pick more than one. */
function KindsForm({ label, onDone }: { label: string; onDone?: () => void }) {
  const { user, updateUser } = useLocalUser();
  const [picked, setPicked] = useState<IncomeKind[]>(user?.incomeKinds ?? []);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const response = await fetch(`${BASE_URL}/api/user/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ incomeKinds: picked }),
      });
      if (!response.ok) throw new Error(`Saving income kinds failed: ${response.status}`);
      updateUser(await response.json());
      onDone?.();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <p className="mt-1 text-sm text-muted-foreground">Pick all that fit you. You can change this later.</p>
      <div className="mt-5 grid gap-3">
        {ALL_KINDS.map((kind) => {
          const Icon = ICONS[kind];
          const selected = picked.includes(kind);
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={selected}
              onClick={() => setPicked(selected ? picked.filter((other) => other !== kind) : [...picked, kind])}
              data-testid={`button-earn-${kind}`}
              className={`flex items-center gap-4 rounded-xl border p-4 text-left transition ${selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "bg-background hover:border-foreground/30"}`}
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent/25 text-primary"><Icon size={20} /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{KINDS[kind].label}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{KINDS[kind].about}</span>
              </span>
              <span className={`grid size-6 shrink-0 place-items-center rounded-md border ${selected ? "border-primary bg-primary text-primary-foreground" : ""}`}>
                {selected && <Check size={15} className="pop" />}
              </span>
            </button>
          );
        })}
      </div>
      {failed && <p role="alert" className="mt-4 text-sm font-medium text-destructive">Couldn’t save. Check your connection, then try again.</p>}
      <button
        type="button"
        disabled={picked.length === 0 || saving}
        onClick={() => void save()}
        data-testid="button-save-kinds"
        className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-50"
      >
        {saving && <Loader2 size={16} className="animate-spin" />}{label}
      </button>
    </>
  );
}

/** Draws an income page once its payments are here and the person has said how they earn. */
export function WithIncomes({ children }: { children: (incomes: Income[]) => ReactNode }) {
  const { list, kinds } = useIncomeEditor();
  return (
    <WithList list={list}>
      {(incomes) =>
        kinds.length > 0 ? children(incomes) : (
          <section className="mx-auto max-w-xl rounded-2xl border bg-card p-5 shadow-sm sm:p-8">
            <h2 className="font-serif text-2xl sm:text-3xl">{QUESTION}</h2>
            <KindsForm label="Start" />
          </section>
        )
      }
    </WithList>
  );
}
