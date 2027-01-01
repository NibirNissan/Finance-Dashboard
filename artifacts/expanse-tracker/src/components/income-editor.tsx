import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import {
  createIncome,
  deleteIncome,
  getListIncomesQueryKey,
  updateIncome,
  useListIncomes,
} from "@workspace/api-client-react";
import type { Income, IncomeKind } from "@workspace/api-client-react";
import { ConfirmRemove } from "@/components/confirm-remove";
import { IncomeSheet } from "@/components/income-sheet";
import { ToastAction } from "@/components/ui/toast";
import { useLocalUser } from "@/hooks/use-local-user";
import { toast } from "@/hooks/use-toast";
import { money, prettyDate } from "@/lib/expense-format";
import { ALL_KINDS, emptyIncomeDraft, incomeDraftFrom, incomeDraftToInput } from "@/lib/income-draft";
import type { IncomeDraft } from "@/lib/income-draft";
import { namesByUse, newestFirst } from "@/lib/income-stats";

interface IncomeEditor {
  list: UseQueryResult<Income[], unknown>;
  /** The ways this person earns, plus any that past payments still use. */
  kinds: IncomeKind[];
  openAdd: (kind?: IncomeKind) => void;
  openEdit: (income: Income) => void;
  askDelete: (income: Income) => void;
  refresh: () => void;
  /** The latest payment saved. A new object for every save. */
  landed: Income | null;
  /** Call once its highlight has played, so it does not replay on the next page. */
  clearLanded: () => void;
}

const IncomeEditorContext = createContext<IncomeEditor | null>(null);

export function useIncomeEditor(): IncomeEditor {
  const editor = useContext(IncomeEditorContext);
  if (!editor) throw new Error("useIncomeEditor needs an IncomeEditorProvider above it");
  return editor;
}

/** Adding, editing and deleting income, from any income page. */
export function IncomeEditorProvider({
  active,
  shortcut,
  children,
}: {
  /** Whether income mode is open. Nothing is loaded until it is. */
  active: boolean;
  /** Whether the N key opens the form. */
  shortcut: boolean;
  children: ReactNode;
}) {
  const { user } = useLocalUser();
  const queryClient = useQueryClient();
  const queryKey = getListIncomesQueryKey();
  const list = useListIncomes({ query: { queryKey, enabled: active } });
  const [sheet, setSheet] = useState<{ open: boolean; key: number; initial: IncomeDraft; editing?: Income }>(
    () => ({ open: false, key: 0, initial: emptyIncomeDraft("freelance") }),
  );
  const [deleting, setDeleting] = useState<Income>();
  const [landed, setLanded] = useState<Income | null>(null);

  const kinds = useMemo(() => {
    const used = new Set([...(user?.incomeKinds ?? []), ...(list.data ?? []).map((income) => income.kind)]);
    return ALL_KINDS.filter((kind) => used.has(kind));
  }, [user, list.data]);

  const refresh = () => void queryClient.invalidateQueries({ queryKey });
  const change = async (update: (before: Income[]) => Income[]) => {
    // A reply already on its way would put the old list back
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<Income[]>(queryKey, (before) => update(before ?? []).sort(newestFirst));
    refresh();
  };

  const openAdd = (kind?: IncomeKind) => {
    const last = [...(list.data ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    setSheet((before) => ({
      open: true,
      key: before.key + 1,
      initial: emptyIncomeDraft(kind ?? last?.kind ?? kinds[0] ?? "freelance"),
    }));
  };
  const openEdit = (income: Income) =>
    setSheet((before) => ({ open: true, key: before.key + 1, initial: incomeDraftFrom(income), editing: income }));
  const closeSheet = () => setSheet((before) => ({ ...before, open: false }));

  const remove = async (income: Income) => {
    try {
      await deleteIncome(income.id);
      await change((before) => before.filter((item) => item.id !== income.id));
    } catch {
      toast({
        variant: "destructive",
        title: `Couldn’t remove the payment from ${income.client}`,
        description: "Check your connection, then try again.",
      });
    }
  };

  /** Throws when the server refuses, so the form stays open with what was typed. */
  const save = async (draft: IncomeDraft) => {
    const editing = sheet.editing;
    const incomes = list.data ?? [];
    // While editing, the entry's own old spelling must not win over its correction
    const others = incomes.filter((income) => income.id !== editing?.id);
    const input = incomeDraftToInput(draft, {
      clients: namesByUse(others, "client"),
      methods: namesByUse(others, "method"),
      works: namesByUse(others, "work"),
    });
    const saved = editing ? await updateIncome(editing.id, input) : await createIncome(input);
    await change((before) =>
      editing ? before.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...before],
    );
    setLanded(saved);
    closeSheet();
    toast({
      title: editing ? "Changes saved" : `Added ${money(saved.amount)}`,
      description: `${saved.client}, ${prettyDate(saved.date)}`,
      action: editing ? undefined : (
        <ToastAction altText="Undo adding this payment" onClick={() => void remove(saved)}>Undo</ToastAction>
      ),
    });
  };

  // Press N anywhere on an income page to add a payment
  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement).closest("input, textarea, select, [role=dialog], [role=alertdialog]")) return;
      event.preventDefault();
      openAdd();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <IncomeEditorContext.Provider
      value={{ list, kinds, openAdd, openEdit, askDelete: setDeleting, refresh, landed, clearLanded: () => setLanded(null) }}
    >
      {children}
      <IncomeSheet
        open={sheet.open}
        onOpenChange={(open) => !open && closeSheet()}
        formKey={sheet.key}
        initial={sheet.initial}
        isEditing={!!sheet.editing}
        kinds={kinds}
        incomes={list.data ?? []}
        onSave={save}
      />
      <ConfirmRemove entry={deleting} onClose={() => setDeleting(undefined)} onRemove={remove} />
    </IncomeEditorContext.Provider>
  );
}
