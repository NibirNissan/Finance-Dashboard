import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import {
  useListExpenses,
  createExpense,
  deleteExpense,
  updateExpense,
  getListExpensesQueryKey,
  getGetMonthlySummaryQueryKey,
  getGetExpenseHistoryQueryKey,
} from "@workspace/api-client-react";
import type { Expense } from "@workspace/api-client-react";
import { Loader2, Trash2 } from "lucide-react";
import { ExpenseSheet } from "@/components/expense-sheet";
import { VoiceSheet } from "@/components/voice-sheet";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ToastAction } from "@/components/ui/toast";
import { toast } from "@/hooks/use-toast";
import {
  DEFAULT_CATEGORIES,
  draftFrom,
  draftToInput,
  sortByUse,
  suggestionsFrom,
} from "@/lib/expense-draft";
import type { ExpenseDraft } from "@/lib/expense-draft";
import { assignCategoryColors, getCategoryColor, money, prettyDate } from "@/lib/expense-format";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

interface Landed {
  month: string;
  category: string;
}

interface ExpenseEditor {
  list: UseQueryResult<Expense[], unknown>;
  /** Every category that can be picked, plus any that past expenses still use. */
  allCategories: string[];
  colorOf: (category: string) => string;
  openAdd: (draft?: ExpenseDraft) => void;
  openVoice: () => void;
  openEdit: (expense: Expense) => void;
  askDelete: (expense: Expense) => void;
  refresh: () => void;
  /** Where the latest save went. A new object for every save. */
  landed: Landed | null;
  /** Same key before and after the server gives a new row its real id. */
  rowKeyOf: (id: number) => number;
  /** Rows whose arrival highlight has played. */
  highlighted: RefObject<Set<number>>;
}

const ExpenseEditorContext = createContext<ExpenseEditor | null>(null);

export function useExpenseEditor(): ExpenseEditor {
  const editor = useContext(ExpenseEditorContext);
  if (!editor) throw new Error("useExpenseEditor needs an ExpenseEditorProvider above it");
  return editor;
}

/**
 * Adding, editing and deleting expenses, from any page. It sits above the pages,
 * so a save keeps going when the person moves to another one.
 */
export function ExpenseEditorProvider({
  shortcut,
  children,
}: {
  /** Whether the N key opens the form. */
  shortcut: boolean;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState<{
    open: boolean;
    key: number;
    initial: ExpenseDraft;
    editing?: Expense;
  }>(() => ({ open: false, key: 0, initial: draftFrom() }));
  const [voice, setVoice] = useState<{ open: boolean; key: number; unsaved?: ExpenseDraft[] }>({
    open: false,
    key: 0,
  });
  const [spokenText, setSpokenText] = useState("");
  const [deleting, setDeleting] = useState<Expense>();
  const [isDeleting, setIsDeleting] = useState(false);
  const [landed, setLanded] = useState<Landed | null>(null);

  const { data: fetchedCategories = [] } = useQuery<{ id: number; name: string; icon: string | null; isActive: boolean; sortOrder: number }[]>({
    queryKey: ["public-categories"],
    queryFn: async () => { const r = await fetch(`${BASE_URL}/api/categories`); if (!r.ok) throw new Error(`Categories fetch failed: ${r.status}`); return r.json(); },
    staleTime: 60_000,
  });
  const list = useListExpenses({
    query: { queryKey: getListExpensesQueryKey() },
  });
  // What can be picked for a new expense
  const categories = useMemo(
    () => (fetchedCategories.length > 0 ? fetchedCategories.map((c) => c.name) : DEFAULT_CATEGORIES),
    [fetchedCategories],
  );
  // Plus any that past expenses still use, so their totals never go missing
  const allCategories = useMemo(
    () => [...new Set([...categories, ...(list.data ?? []).map((e) => e.category).filter(Boolean)])],
    [categories, list.data],
  );
  const categoryColorMap = useMemo(
    () => assignCategoryColors(allCategories),
    [allCategories],
  );
  const pickerCategories = useMemo(
    () => sortByUse(sheet.editing || !categories.includes(sheet.initial.category) ? allCategories : categories, list.data ?? []),
    [sheet.editing, sheet.initial.category, allCategories, categories, list.data],
  );
  const suggestions = useMemo(
    () => suggestionsFrom(list.data ?? [], categories),
    [list.data, categories],
  );
  // The newest entry for each name decides; the list comes newest first
  const usualCategories = useMemo(() => {
    const usual = new Map<string, string>();
    for (const { title, category } of list.data ?? []) {
      const name = title.trim().toLowerCase();
      if (!usual.has(name) && categories.includes(category)) usual.set(name, category);
    }
    return usual;
  }, [list.data, categories]);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: getListExpensesQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetMonthlySummaryQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetExpenseHistoryQueryKey() });
  };

  // ── Saving: the list changes at once and the server catches up behind it ────
  const savesInFlight = useRef(0);
  const nextTempId = useRef(-1);
  // Real id -> the temporary id its row was first drawn with, so the row stays put
  const rowKeys = useRef(new Map<number, number>());
  // Rows whose arrival highlight has played, so changing filters doesn't replay it
  const highlighted = useRef(new Set<number>());

  const setExpenses = (change: (before: Expense[]) => Expense[]) =>
    queryClient.setQueryData<Expense[]>(getListExpensesQueryKey(), (before) => change(before ?? []));

  /** Refetching while another save is under way would drop its row from the list. */
  const settle = () => {
    savesInFlight.current -= 1;
    if (savesInFlight.current === 0) refresh();
  };

  const openAdd = (draft: ExpenseDraft = draftFrom()) =>
    setSheet((before) => ({ open: true, key: before.key + 1, initial: draft }));
  const openEdit = (expense: Expense, draft: ExpenseDraft = draftFrom(expense)) =>
    setSheet((before) => ({ open: true, key: before.key + 1, initial: draft, editing: expense }));
  const closeSheet = () => setSheet((before) => ({ ...before, open: false }));

  const openVoice = (unsaved?: ExpenseDraft[]) =>
    setVoice((before) => ({ open: true, key: before.key + 1, unsaved }));

  const removeExpense = async (expense: Expense): Promise<boolean> => {
    savesInFlight.current += 1;
    try {
      await deleteExpense(expense.id);
      await queryClient.cancelQueries({ queryKey: getListExpensesQueryKey() });
      setExpenses((before) => before.filter((item) => item.id !== expense.id));
      return true;
    } catch {
      toast({
        variant: "destructive",
        title: `Couldn’t remove ${expense.title}`,
        description: "Check your connection, then try again.",
      });
      return false;
    } finally {
      settle();
    }
  };

  const save = async (draft: ExpenseDraft) => {
    const editing = sheet.editing;
    const input = draftToInput(draft);
    const tempId = nextTempId.current--;
    const optimistic: Expense = {
      id: editing?.id ?? tempId,
      createdAt: editing?.createdAt ?? new Date().toISOString(),
      ...input,
      type: draft.type,
    };

    closeSheet();
    setLanded({ month: input.date.slice(0, 7), category: input.category });

    savesInFlight.current += 1;
    try {
      await queryClient.cancelQueries({ queryKey: getListExpensesQueryKey() });
      setExpenses((before) =>
        editing
          ? before.map((item) => (item.id === editing.id ? optimistic : item))
          : [optimistic, ...before],
      );
      const saved = editing
        ? await updateExpense(editing.id, input)
        : await createExpense(input);
      if (!editing) rowKeys.current.set(saved.id, tempId);
      setExpenses((before) => before.map((item) => (item.id === optimistic.id ? saved : item)));
      toast({
        title: editing ? "Changes saved" : `Added ${money(saved.amount)}`,
        description: `${saved.title}, ${prettyDate(saved.date)}`,
        action: editing ? undefined : (
          <ToastAction altText="Undo adding this expense" onClick={() => void removeExpense(saved)}>
            Undo
          </ToastAction>
        ),
      });
    } catch {
      setExpenses((before) =>
        editing
          ? before.map((item) => (item.id === editing.id ? editing : item))
          : before.filter((item) => item.id !== tempId),
      );
      toast({
        variant: "destructive",
        duration: 20_000,
        title: `Couldn’t save ${input.title}`,
        description: "Check your connection. What you typed is kept.",
        action: (
          <ToastAction
            altText="Reopen the form and try again"
            onClick={() => (editing ? openEdit(editing, draft) : openAdd(draft))}
          >
            Try again
          </ToastAction>
        ),
      });
    } finally {
      settle();
    }
  };

  /** Saves a checked voice summary. Each entry stands alone, so one failing keeps the rest. */
  const saveMany = async (drafts: ExpenseDraft[]) => {
    const entries = drafts.map((draft) => {
      const input = draftToInput(draft);
      const optimistic: Expense = {
        id: nextTempId.current--,
        createdAt: new Date().toISOString(),
        ...input,
        type: draft.type,
      };
      return { draft, input, optimistic };
    });
    setVoice((before) => ({ ...before, open: false }));
    setSpokenText("");
    setLanded({ month: entries[0].input.date.slice(0, 7), category: entries[0].input.category });

    savesInFlight.current += 1;
    await queryClient.cancelQueries({ queryKey: getListExpensesQueryKey() });
    setExpenses((before) => [...entries.map((entry) => entry.optimistic), ...before]);
    const saved: Expense[] = [];
    const failed: ExpenseDraft[] = [];
    await Promise.all(
      entries.map(async ({ draft, input, optimistic }) => {
        try {
          const expense = await createExpense(input);
          rowKeys.current.set(expense.id, optimistic.id);
          setExpenses((before) => before.map((item) => (item.id === optimistic.id ? expense : item)));
          saved.push(expense);
        } catch {
          setExpenses((before) => before.filter((item) => item.id !== optimistic.id));
          failed.push(draft);
        }
      }),
    );
    settle();

    if (failed.length > 0) {
      toast({
        variant: "destructive",
        duration: 20_000,
        title: `Couldn’t save ${failed.length} of ${entries.length}`,
        description: "Check your connection. The unsaved ones are kept.",
        action: (
          <ToastAction altText="Go back to the unsaved expenses and try again" onClick={() => openVoice(failed)}>
            Try again
          </ToastAction>
        ),
      });
      return;
    }
    toast({
      title: `Added ${money(saved.reduce((sum, expense) => sum + expense.amount, 0))}`,
      description: saved.length === 1 ? saved[0].title : `${saved.length} expenses`,
      action: (
        <ToastAction
          altText="Undo adding these expenses"
          onClick={() => saved.forEach((expense) => void removeExpense(expense))}
        >
          Undo
        </ToastAction>
      ),
    });
  };

  // Press N anywhere on the page to add an expense
  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [role=dialog], [role=alertdialog]")) return;
      event.preventDefault();
      openAdd();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcut]);

  const colorOf = (category: string) =>
    categoryColorMap[category] ?? getCategoryColor(category, 0);

  return (
    <ExpenseEditorContext.Provider
      value={{
        list,
        allCategories,
        colorOf,
        openAdd: (draft) => openAdd(draft),
        openVoice: () => openVoice(),
        openEdit: (expense) => openEdit(expense),
        askDelete: setDeleting,
        refresh,
        landed,
        rowKeyOf: (id) => rowKeys.current.get(id) ?? id,
        highlighted,
      }}
    >
      {children}
      <ExpenseSheet
        open={sheet.open}
        onOpenChange={(open) => !open && closeSheet()}
        formKey={sheet.key}
        initial={sheet.initial}
        isEditing={!!sheet.editing}
        categories={pickerCategories}
        colorOf={colorOf}
        suggestions={suggestions}
        onSave={(draft) => void save(draft)}
      />
      <VoiceSheet
        open={voice.open}
        onOpenChange={(open) => !open && setVoice((before) => ({ ...before, open: false }))}
        formKey={voice.key}
        text={spokenText}
        onTextChange={setSpokenText}
        unsaved={voice.unsaved}
        categories={categories}
        usualCategory={(title) => usualCategories.get(title.trim().toLowerCase())}
        onSave={(drafts) => void saveMany(drafts)}
      />
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !isDeleting && setDeleting(undefined)}>
        <AlertDialogContent className="w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-card">
          <div className="grid size-11 place-items-center rounded-full bg-destructive/10 text-destructive"><Trash2 size={20} /></div>
          <div>
            <AlertDialogTitle className="font-serif text-2xl font-normal">Remove this entry?</AlertDialogTitle>
            <AlertDialogDescription className="mt-1">This can’t be undone, but your other entries will stay right where they are.</AlertDialogDescription>
          </div>
          <div className="mt-2 flex justify-end gap-2">
            <AlertDialogCancel disabled={isDeleting} data-testid="button-cancel-delete" className="mt-0 h-11">Keep it</AlertDialogCancel>
            <button
              disabled={isDeleting}
              onClick={async () => {
                if (!deleting) return;
                setIsDeleting(true);
                await removeExpense(deleting);
                setIsDeleting(false);
                setDeleting(undefined);
              }}
              data-testid="button-confirm-delete"
              className="flex h-11 items-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-destructive-foreground transition disabled:opacity-60"
            >
              {isDeleting && <Loader2 size={14} className="animate-spin" />}Remove
            </button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </ExpenseEditorContext.Provider>
  );
}
