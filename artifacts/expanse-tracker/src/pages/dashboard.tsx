import { useMemo, useRef, useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalUser } from "@/hooks/use-local-user";
import {
  useGetExpenseHistory,
  useGetMonthlySummary,
  useListExpenses,
  createExpense,
  deleteExpense,
  updateExpense,
  getListExpensesQueryKey,
  getGetMonthlySummaryQueryKey,
  getGetExpenseHistoryQueryKey,
} from "@workspace/api-client-react";
import type { Expense } from "@workspace/api-client-react";
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "framer-motion";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { jsPDF as JsPDF } from "jspdf";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CircleDollarSign,
  Clock,
  Download,
  Loader2,
  Moon,
  Pencil,
  Plus,
  ReceiptText,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { AnimatedMoney } from "@/components/animated-money";
import { ExpenseSheet } from "@/components/expense-sheet";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ToastAction } from "@/components/ui/toast";
import { useScrollingDown } from "@/hooks/use-scrolling-down";
import { toast } from "@/hooks/use-toast";
import {
  DEFAULT_CATEGORIES,
  draftFrom,
  draftToInput,
  localDay,
  sortByUse,
  suggestionsFrom,
} from "@/lib/expense-draft";
import type { ExpenseDraft } from "@/lib/expense-draft";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const CATEGORY_PALETTE = ["#42647b", "#c49435", "#bf6654", "#5c7a5e", "#7b5c78", "#7b6e5c"];
const KNOWN_COLORS: Record<string, string> = { Utilities: "#42647b", Bazar: "#c49435", "One-Time": "#bf6654" };
function getCategoryColor(name: string, index: number): string {
  return KNOWN_COLORS[name] ?? CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
}
/** Fixed colors for the known names; the rest take palette colors nobody uses yet. */
function assignCategoryColors(names: string[]): Record<string, string> {
  const taken = new Set(names.map((name) => KNOWN_COLORS[name]));
  const free = CATEGORY_PALETTE.filter((color) => !taken.has(color));
  const pool = free.length > 0 ? free : CATEGORY_PALETTE;
  let next = 0;
  return Object.fromEntries(
    names.map((name) => [name, KNOWN_COLORS[name] ?? pool[next++ % pool.length]]),
  );
}
const currentMonth = localDay().slice(0, 7);
const money = (amount: number) =>
  `৳${new Intl.NumberFormat("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
const pdfMoney = (amount: number) =>
  `BDT ${new Intl.NumberFormat("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
const dateOnly = (date: string) => date.slice(0, 10);
const prettyDate = (date: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(`${dateOnly(date)}T12:00:00`),
  );
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(`${month}-01T12:00:00`));
const shiftMonth = (month: string, amount: number) => {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + amount);
  return date.toISOString().slice(0, 7);
};

const ROWS_SHOWN = 8;

/** Fades a section up the first time it scrolls into view. */
const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "0px 0px -40px 0px" },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
} as const;

export default function Dashboard() {
  const { user, logout } = useLocalUser();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState<{
    open: boolean;
    key: number;
    initial: ExpenseDraft;
    editing?: Expense;
  }>(() => ({ open: false, key: 0, initial: draftFrom() }));
  const [deleting, setDeleting] = useState<Expense>();
  const [isDeleting, setIsDeleting] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const scrollingDown = useScrollingDown();
  const [filter, setFilter] = useState<string>("All");
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [darkMode, setDarkMode] = useState(false);

  const { data: fetchedCategories = [] } = useQuery<{ id: number; name: string; icon: string | null; isActive: boolean; sortOrder: number }[]>({
    queryKey: ["public-categories"],
    queryFn: async () => { const r = await fetch(`${BASE_URL}/api/categories`); if (!r.ok) throw new Error(`Categories fetch failed: ${r.status}`); return r.json(); },
    staleTime: 60_000,
  });
  const { data: settings } = useQuery<{ announcementText: string; isAnnouncementActive: boolean; allowRegistrations: boolean }>({
    queryKey: ["public-settings"],
    queryFn: async () => { const r = await fetch(`${BASE_URL}/api/settings`); return r.json(); },
    staleTime: 30_000,
  });
  const { data: paymentStatus } = useQuery<{ status: "none" | "pending" | "rejected"; request: { paymentMethod: string; trxId: string } | null }>({
    queryKey: ["payment-my-requests"],
    queryFn: async () => { const r = await fetch(`${BASE_URL}/api/payments/my-requests`); return r.json(); },
    staleTime: 60_000,
    enabled: !!user,
  });

  // History covers the 6 months ending on the selected month
  const historyTo = selectedMonth;
  const historyFrom = useMemo(() => shiftMonth(selectedMonth, -5), [selectedMonth]);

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
    () => sortByUse(sheet.editing ? allCategories : categories, list.data ?? []),
    [sheet.editing, allCategories, categories, list.data],
  );
  const suggestions = useMemo(
    () => suggestionsFrom(list.data ?? [], categories),
    [list.data, categories],
  );
  const summary = useGetMonthlySummary(
    { month: selectedMonth },
    {
      query: {
        queryKey: getGetMonthlySummaryQueryKey({ month: selectedMonth }),
      },
    },
  );
  const history = useGetExpenseHistory(
    { from: historyFrom, to: historyTo },
    {
      query: {
        queryKey: getGetExpenseHistoryQueryKey({ from: historyFrom, to: historyTo }),
      },
    },
  );

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("expanse-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const enabled = savedTheme ? savedTheme === "dark" : prefersDark;
    setDarkMode(enabled);
    document.documentElement.classList.toggle("dark", enabled);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    window.localStorage.setItem("expanse-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  const expenses = useMemo(
    () =>
      (list.data ?? [])
        .filter((expense) => dateOnly(expense.date).startsWith(selectedMonth))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [list.data, selectedMonth],
  );
  const visible = filter === "All" ? expenses : expenses.filter((expense) => expense.category === filter);
  // The full list is the freshest source: it already holds entries still being saved
  const total = list.data
    ? expenses.reduce((sum, expense) => sum + expense.amount, 0)
    : (summary.data?.total ?? 0);
  const count = list.data ? expenses.length : (summary.data?.transactionCount ?? 0);
  const grouped = useMemo(
    () =>
      allCategories.map((category) => ({
        category,
        total: list.data
          ? expenses
              .filter((expense) => expense.category === category)
              .reduce((sum, expense) => sum + expense.amount, 0)
          : (summary.data?.byCategory?.find((item) => item.category === category)?.total ?? 0),
      })),
    [summary.data, list.data, expenses, allCategories],
  );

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
    // Go to where the entry landed, so the person sees it arrive
    setSelectedMonth(input.date.slice(0, 7));
    if (filter !== "All" && filter !== input.category) setFilter("All");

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

  // Press N anywhere on the page to add an expense
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "n" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [role=dialog], [role=alertdialog]")) return;
      event.preventDefault();
      openAdd();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const toggleTheme = () => setDarkMode((enabled) => !enabled);
  const downloadReport = async () => {
    // Loaded on demand: the PDF library is large and most visits never need it
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFillColor(33, 53, 73);
    doc.rect(0, 0, pageWidth, 115, "F");
    doc.setTextColor(250, 248, 242);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(26);
    doc.text("expanse", 42, 52);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.text("Monthly spending report", 42, 76);
    doc.text(monthLabel(selectedMonth), pageWidth - 42, 76, { align: "right" });
    doc.setTextColor(33, 53, 73);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("TOTAL SPENT", 42, 153);
    doc.setFontSize(26);
    doc.text(pdfMoney(total), 42, 185);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(100, 110, 118);
    doc.text(`${count} transactions recorded`, 42, 205);
    doc.setTextColor(33, 53, 73);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("CATEGORY BREAKDOWN", 42, 250);
    autoTable(doc, {
      startY: 264,
      head: [["Category", "Total"]],
      body: grouped.map((item) => [item.category, pdfMoney(item.total)]),
      theme: "plain",
      styles: { font: "helvetica", fontSize: 10, textColor: [33, 53, 73], cellPadding: 7 },
      headStyles: { fillColor: [238, 232, 214], textColor: [33, 53, 73], fontStyle: "bold" },
      columnStyles: { 1: { halign: "right" } },
    });
    const tableEnd = (doc as JsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 350;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("ITEMIZED EXPENSES", 42, tableEnd + 40);
    autoTable(doc, {
      startY: tableEnd + 54,
      head: [["Date", "Expense", "Category", "Type", "Amount"]],
      body: expenses.map((expense) => [
        prettyDate(expense.date),
        expense.title,
        expense.category,
        expense.note ?? "",
        pdfMoney(expense.amount),
      ]),
      theme: "striped",
      styles: { font: "helvetica", fontSize: 9, textColor: [33, 53, 73], cellPadding: 6 },
      headStyles: { fillColor: [33, 53, 73], textColor: [250, 248, 242], fontStyle: "bold" },
      alternateRowStyles: { fillColor: [248, 246, 239] },
      columnStyles: { 4: { halign: "right" } },
    });
    doc.setFontSize(8);
    doc.setTextColor(120, 125, 128);
    doc.text("Generated by expanse · a calmer view of spending", 42, doc.internal.pageSize.getHeight() - 28);
    doc.save(`expanse-${selectedMonth}-report.pdf`);
  };

  return (
    <LazyMotion features={domAnimation} strict>
    <MotionConfig reducedMotion="user">
    <div className="grain min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-[238px] flex-col bg-sidebar px-6 py-7 text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2.5">
          <div className="grid size-8 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
            <CircleDollarSign size={19} />
          </div>
          <span className="font-serif text-[25px] tracking-tight">expanse</span>
        </div>
        <div className="mt-16 text-[10px] font-semibold uppercase tracking-[.18em] text-sidebar-foreground/45">
          Your money, clearly
        </div>
        <nav className="mt-4 grid gap-1">
          <button data-testid="nav-dashboard" className="flex items-center gap-3 rounded-lg bg-sidebar-accent px-3 py-3 text-left text-sm font-semibold">
            <ReceiptText size={17} className="text-sidebar-primary" />
            Overview
          </button>
          <button
            onClick={() => navigate("/profile")}
            className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <User size={17} className="text-sidebar-primary/60" />
            Profile
          </button>
          <button
            onClick={() => navigate("/pricing")}
            className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <Sparkles size={17} className="text-sidebar-primary/60" />
            Pricing
          </button>
          {user?.role === "admin" && (
            <button
              onClick={() => navigate("/admin")}
              className="flex items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-amber-600 transition hover:bg-sidebar-accent"
            >
              <Shield size={17} className="text-amber-500" />
              Admin Panel
            </button>
          )}
        </nav>
        <div className="mt-auto rounded-xl border border-sidebar-border bg-sidebar-accent/60 p-4">
          <Sparkles size={16} className="mb-3 text-sidebar-primary" />
          <p className="text-sm leading-5">Small entries make a steady picture.</p>
          <p className="mt-2 text-xs text-sidebar-foreground/50">Keep going, one day at a time.</p>
        </div>
      </aside>
      <main className="md:ml-[238px]">
        {settings?.isAnnouncementActive && settings?.announcementText && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-3 text-sm text-amber-800 text-center font-medium dark:bg-amber-950/60 dark:border-amber-800 dark:text-amber-300">
            📢 {settings.announcementText}
          </div>
        )}
        {paymentStatus?.status === "pending" && (
          <div className="bg-blue-50 border-b border-blue-200 px-6 py-3 text-sm text-blue-800 text-center font-medium flex items-center justify-center gap-2 dark:bg-blue-950/60 dark:border-blue-800 dark:text-blue-300">
            <Clock size={15} className="flex-shrink-0" />
            <span>Your plan upgrade is pending review. We'll activate it once verified.</span>
          </div>
        )}
        {paymentStatus?.status === "rejected" && (
          <div className="bg-red-50 border-b border-red-200 px-6 py-3 text-sm text-red-800 text-center font-medium flex items-center justify-center gap-2 dark:bg-red-950/60 dark:border-red-800 dark:text-red-300">
            <X size={15} className="flex-shrink-0" />
            <span>
              Your payment could not be verified.{" "}
              <button
                onClick={() => navigate("/pricing")}
                className="underline underline-offset-2 hover:opacity-75"
              >
                Please resubmit on the pricing page.
              </button>
            </span>
          </div>
        )}
        <header className="border-b border-border/70 px-5 py-5 md:px-10 md:py-7">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.16em] text-muted-foreground">Personal ledger</p>
              <h1 className="mt-1 font-serif text-3xl tracking-tight md:text-4xl">
                Good morning, {user?.name?.split(" ")[0] ?? "there"}<span className="text-accent">.</span>
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate("/profile")}
                title={user?.name ?? "Profile"}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground shadow-sm transition hover:opacity-80"
              >
                {(user?.name ?? "U").split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)}
              </button>
              <button
                onClick={toggleTheme}
                data-testid="button-theme-toggle"
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                className="rounded-full border bg-card p-2.5 text-muted-foreground transition hover:text-foreground"
              >
                {darkMode ? <Sun size={17} /> : <Moon size={17} />}
              </button>
              <button
                onClick={refresh}
                data-testid="button-refresh"
                aria-label="Refresh expenses"
                className="hidden rounded-full border bg-card p-2.5 text-muted-foreground transition hover:-rotate-12 hover:text-foreground sm:block"
              >
                <RefreshCw size={17} />
              </button>
              <button
                onClick={() => openAdd()}
                data-testid="button-quick-add"
                title="Add expense (N)"
                className="hidden md:flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:-translate-y-0.5"
              >
                <Plus size={17} /> Add expense
              </button>
            </div>
          </div>
           <div className="mx-auto mt-5 flex max-w-[1240px] flex-wrap items-center justify-between gap-3 sm:mt-6">
            <div className="flex items-center gap-1 rounded-xl border bg-card p-1 shadow-sm">
              <button
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                data-testid="button-previous-month"
                aria-label="Previous month"
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <ArrowLeft size={15} />
              </button>
               <span data-testid="text-selected-month" className="min-w-[140px] text-center font-mono text-xs font-medium">
                {monthLabel(selectedMonth)}
              </span>
              <button
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
                data-testid="button-next-month"
                aria-label="Next month"
                className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <ArrowRight size={15} />
              </button>
            </div>
            <button
              onClick={() => void downloadReport()}
              data-testid="button-download-report"
              className="flex items-center gap-2 rounded-lg border bg-card px-3.5 py-2.5 text-sm font-semibold text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted"
            >
              <Download size={16} />
              <span>Download Monthly Report (PDF)</span>
            </button>
          </div>
        </header>
         <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
             <section className="relative overflow-hidden rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg sm:p-6 md:p-8 rise">
              <div className="absolute -right-10 -top-16 size-64 rounded-full border-[28px] border-accent/20" />
              <div className="absolute -bottom-24 right-28 size-56 rounded-full border border-sidebar-primary/20" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-primary-foreground/65">Spent in {monthLabel(selectedMonth)}</p>
                  <CalendarDays size={18} className="text-accent" />
                </div>
                 <p data-testid="text-total-expenses" className="mt-6 font-mono text-4xl tracking-[-.08em] sm:mt-7 sm:text-5xl md:text-6xl">
                  <AnimatedMoney value={total} format={money} />
                </p>
                <div className="mt-7 flex items-end justify-between">
                  <p className="text-sm text-primary-foreground/60">
                    <span data-testid="text-transaction-count" className="font-semibold text-primary-foreground">{count}</span> transactions recorded
                  </p>
                  <span className="flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground">
                    <ArrowUpRight size={14} /> {selectedMonth === currentMonth ? "this month" : "selected month"}
                  </span>
                </div>
              </div>
            </section>
             <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6 md:p-8 rise delay-1">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[.15em] text-muted-foreground">The shape of it</p>
                 <h2 className="mt-1 font-serif text-xl sm:text-2xl">By category</h2>
                </div>
                <span className="font-mono text-xs text-muted-foreground">{selectedMonth.replace("-", " / ")}</span>
              </div>
              <div className="mt-6 grid gap-4">
                {grouped.map(({ category, total: amount }) => {
                  const percentage = total ? (amount / total) * 100 : 0;
                  return (
                    <div key={category} data-testid={`category-row-${category}`}>
                      <div className="mb-1.5 flex justify-between text-sm">
                        <span className="font-medium">{category}</span>
                        <span className="font-mono text-xs text-muted-foreground">{money(amount)}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${percentage}%`, backgroundColor: categoryColorMap[category] ?? getCategoryColor(category, 0) }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
          {/* Spending trend chart */}
          <m.section {...reveal} className="mt-8 rounded-2xl border bg-card p-6 shadow-sm md:p-8">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-muted-foreground">Month over month</p>
                <h2 className="mt-1 font-serif text-2xl">Spending trends</h2>
              </div>
              <span className="font-mono text-xs text-muted-foreground mt-1">
                {new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(`${historyFrom}-01T12:00:00`))}
                {" – "}
                {new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(`${historyTo}-01T12:00:00`))}
              </span>
            </div>
            {history.isLoading ? (
              <div className="h-[220px] animate-pulse rounded-xl bg-muted" />
            ) : history.isError ? (
              <div className="grid h-[220px] place-items-center text-sm text-muted-foreground">
                Couldn't load trend data.
              </div>
            ) : !history.data || history.data.every((m) => m.total === 0) ? (
              <div className="grid h-[220px] place-items-center gap-2 text-center">
                <p className="text-sm text-muted-foreground">No spending recorded in this period yet.</p>
              </div>
            ) : (() => {
              // Collect ALL categories that have any spending across the history window
              // (includes inactive/legacy categories the API returns alongside active ones)
              const allHistoryCategories: string[] = [];
              for (const m of history.data ?? []) {
                for (const b of m.byCategory) {
                  if (b.total > 0 && !allHistoryCategories.includes(b.category)) {
                    allHistoryCategories.push(b.category);
                  }
                }
              }
              // Build recharts data: one entry per month with every category keyed
              const chartData = (history.data ?? []).map((m) => {
                const entry: Record<string, string | number> = {
                  month: new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(`${m.month}-01T12:00:00`)),
                };
                for (const cat of m.byCategory) {
                  if (cat.total > 0) entry[cat.category] = cat.total;
                }
                return entry;
              });
              // Stable color: prefer palette slot from fetched active categories, fall back to index
              const colorFor = (name: string, fallbackIdx: number) =>
                categoryColorMap[name] ?? getCategoryColor(name, fallbackIdx);
              return (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                      tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <Tooltip
                      formatter={(value: number, name: string) => [money(value), name]}
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid var(--border)", background: "var(--card)", color: "var(--foreground)" }}
                      cursor={{ fill: "var(--muted)", opacity: 0.5 }}
                    />
                    <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 11, paddingTop: 12 }} />
                    {allHistoryCategories.map((name, i) => (
                      <Bar key={name} dataKey={name} stackId="a" fill={colorFor(name, i)} radius={i === allHistoryCategories.length - 1 ? [3, 3, 0, 0] : [0, 0, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              );
            })()}
          </m.section>

          <m.section {...reveal} className="mt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-muted-foreground">The paper trail</p>
                 <h2 className="mt-1 font-serif text-2xl sm:text-3xl">Recent expenses</h2>
              </div>
              <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1">
                {["All", ...allCategories].map((category) => (
                  <button
                    key={category}
                    onClick={() => setFilter(category)}
                    data-testid={`button-filter-${category}`}
                    className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${filter === category ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              {list.isLoading ? (
                <div className="grid gap-3 p-5">{[1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-lg bg-muted" />)}</div>
              ) : list.isError ? (
                <div className="grid place-items-center gap-2 p-14 text-center">
                  <p className="font-serif text-2xl">Couldn’t open the ledger</p>
                  <p className="text-sm text-muted-foreground">Something interrupted the connection.</p>
                  <button onClick={() => list.refetch()} data-testid="button-retry-expenses" className="mt-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-muted">
                    <RefreshCw size={14} /> Try again
                  </button>
                </div>
              ) : visible.length === 0 ? (
                <div className="grid place-items-center gap-3 p-14 text-center">
                  <div className="grid size-12 place-items-center rounded-full bg-accent/25 text-primary"><ReceiptText size={22} /></div>
                  <p className="font-serif text-2xl">{filter === "All" ? "A clean page." : `No ${filter.toLowerCase()} yet.`}</p>
                  <p className="max-w-xs text-sm text-muted-foreground">Add the first expense and your month will start to take shape.</p>
                  <button onClick={() => openAdd()} data-testid="button-empty-add" className="mt-1 flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">
                    <Plus size={15} /> Add expense
                  </button>
                </div>
              ) : (
                <div key={`${selectedMonth}-${filter}`}>
                  <AnimatePresence initial={false}>
                    {(showAll ? visible : visible.slice(0, ROWS_SHOWN)).map((expense) => {
                      const saving = expense.id < 0;
                      const color = categoryColorMap[expense.category] ?? getCategoryColor(expense.category, 0);
                      const rowKey = rowKeys.current.get(expense.id) ?? expense.id;
                      const isNew = rowKey < 0 && !highlighted.current.has(rowKey);
                      return (
                        <m.div
                          key={rowKey}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden border-b last:border-0"
                        >
                          <div onAnimationEnd={() => highlighted.current.add(rowKey)} data-testid={`row-expense-${expense.id}`} className={`group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 md:px-6 ${isNew ? "row-new" : ""}`}>
                            <div className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ backgroundColor: `${color}18`, color }}>
                              {expense.title.slice(0, 1).toUpperCase()}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{expense.title}</p>
                              {expense.note && <p className="truncate text-xs text-muted-foreground">{expense.note}</p>}
                              <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                <span>{expense.category || "No category"}</span><span className="size-1 rounded-full bg-border" /><span className="whitespace-nowrap">{saving ? "Saving…" : prettyDate(expense.date)}</span>
                              </div>
                            </div>
                            <span className="shrink-0 whitespace-nowrap font-mono text-sm font-medium">{money(expense.amount)}</span>
                            <div className={`flex shrink-0 gap-1 transition ${saving ? "invisible" : "md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100"}`}>
                              <button onClick={() => openEdit(expense)} aria-label={`Edit ${expense.title}`} data-testid={`button-edit-expense-${expense.id}`} className="rounded-md p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"><Pencil size={15} /></button>
                              <button onClick={() => setDeleting(expense)} aria-label={`Delete ${expense.title}`} data-testid={`button-delete-expense-${expense.id}`} className="rounded-md p-2 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"><Trash2 size={15} /></button>
                            </div>
                          </div>
                        </m.div>
                      );
                    })}
                  </AnimatePresence>
                  {visible.length > ROWS_SHOWN && (
                    <button
                      onClick={() => setShowAll((shown) => !shown)}
                      data-testid="button-show-all"
                      className="h-12 w-full border-t text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      {showAll ? "Show fewer" : `Show all ${visible.length}`}
                    </button>
                  )}
                </div>
              )}
            </div>
          </m.section>
          <footer className="mt-8 flex items-center justify-between border-t border-border/70 pt-5 text-xs text-muted-foreground">
            <span>Expanse · a calmer view of spending</span><span className="font-mono">{expenses.length} in {monthLabel(selectedMonth)}</span>
          </footer>
        </div>
      </main>
      <button
        onClick={() => openAdd()}
        aria-label="Add expense"
        data-testid="button-fab-add"
        className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-30 flex h-14 items-center rounded-full bg-primary px-4 font-semibold text-primary-foreground shadow-lg transition md:hidden"
      >
        <Plus size={24} />
        <span className={`grid transition-[grid-template-columns,opacity] duration-300 ease-out ${scrollingDown ? "grid-cols-[0fr] opacity-0" : "grid-cols-[1fr] opacity-100"}`}>
          <span className="overflow-hidden whitespace-nowrap"><span className="pl-2 pr-1.5">Add expense</span></span>
        </span>
      </button>
      <ExpenseSheet
        open={sheet.open}
        onOpenChange={(open) => !open && closeSheet()}
        formKey={sheet.key}
        initial={sheet.initial}
        isEditing={!!sheet.editing}
        categories={pickerCategories}
        colorOf={(category) => categoryColorMap[category] ?? getCategoryColor(category, 0)}
        suggestions={suggestions}
        onSave={(draft) => void save(draft)}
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
    </div>
    </MotionConfig>
    </LazyMotion>
  );
}
