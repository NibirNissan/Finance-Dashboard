import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useLocalUser } from "@/hooks/use-local-user";
import {
  useGetExpenseHistory,
  useGetMonthlySummary,
  getGetMonthlySummaryQueryKey,
  getGetExpenseHistoryQueryKey,
} from "@workspace/api-client-react";
import { AnimatePresence, m } from "framer-motion";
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
  ChevronRight,
  Clock,
  Download,
  Plus,
  ReceiptText,
  RefreshCw,
  X,
} from "lucide-react";
import { AnimatedMoney } from "@/components/animated-money";
import { APP_ICON_URL } from "@/components/app-icon";
import { useExpenseEditor } from "@/components/expense-editor";
import { ExpenseRow } from "@/components/expense-row";
import { MonthBalance } from "@/components/month-balance";
import { PageHeader } from "@/components/page-header";
import { dateOnly, money, monthLabel, prettyDate, shiftMonth, thisMonth } from "@/lib/expense-format";
import { lastMonthWithExpenses } from "@/lib/earlier-month";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const currentMonth = thisMonth();
const pdfMoney = (amount: number) =>
  `BDT ${new Intl.NumberFormat("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`;
const ROWS_SHOWN = 8;

/** Fades a section up the first time it scrolls into view. */
const reveal = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "0px 0px -40px 0px" },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
} as const;

export default function Dashboard() {
  const { user } = useLocalUser();
  const { list, allCategories, colorOf, openAdd, landed, rowKeyOf } = useExpenseEditor();
  const [, navigate] = useLocation();
  const [showAll, setShowAll] = useState(false);
  const [filter, setFilter] = useState<string>("All");
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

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

  // Go to where a new entry landed, so the person sees it arrive
  const seenLanding = useRef(landed);
  useEffect(() => {
    if (!landed || landed === seenLanding.current) return;
    seenLanding.current = landed;
    setSelectedMonth(landed.month);
    setFilter((before) => (before === landed.category ? before : "All"));
  }, [landed]);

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
  // A new month starts empty, which can look as if the older entries are gone
  const earlierMonth = useMemo(
    () => (list.data && count === 0 ? lastMonthWithExpenses(list.data, selectedMonth) : undefined),
    [list.data, count, selectedMonth],
  );
  const showEarlierMonth = (month: string) => {
    setSelectedMonth(month);
    setFilter("All");
  };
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

  const recentTop = useRef<HTMLDivElement>(null);
  const filterStrip = useRef<HTMLDivElement>(null);
  /** From a category's bar to the entries behind it, further down the page. */
  const showCategory = (category: string) => {
    // Rendered first: the filtered list changes how far the page can scroll
    flushSync(() => {
      setFilter(category);
      setShowAll(false);
    });
    const strip = filterStrip.current;
    const chip = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (strip && chip) {
      // Set directly: a second smooth scroll can cancel the page's own
      const offset = chip.getBoundingClientRect().left - strip.getBoundingClientRect().left;
      strip.scrollLeft += offset - (strip.clientWidth - chip.offsetWidth) / 2;
    }
    chip?.focus({ preventScroll: true });
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    recentTop.current?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  };

  const downloadReport = async () => {
    // Loaded on demand: the PDF library is large and most visits never need it
    const [{ jsPDF }, { default: autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);
    const icon = new Image();
    icon.src = APP_ICON_URL;
    // The report is still worth downloading if the icon can't load
    const hasIcon = await icon.decode().then(() => true, () => false);
    const titleX = hasIcon ? 114 : 42;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFillColor(33, 53, 73);
    doc.rect(0, 0, pageWidth, 115, "F");
    doc.setTextColor(250, 248, 242);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(26);
    if (hasIcon) doc.addImage(icon, "PNG", 42, 28, 58, 58, undefined, "FAST");
    doc.text("Expense Tracker", titleX, 52);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    doc.text("Monthly spending report", titleX, 76);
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
    doc.text("Generated by Expense Tracker · a calmer view of spending", 42, doc.internal.pageSize.getHeight() - 28);
    doc.save(`expense-tracker-${selectedMonth}-report.pdf`);
  };

  return (
    <>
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
        <PageHeader
          eyebrow="Personal ledger"
          title={<>Good morning, {user?.name?.split(" ")[0] ?? "there"}<span className="text-accent">.</span></>}
        >
           <div className="mx-auto mt-5 flex max-w-[1240px] items-center justify-between gap-3 sm:mt-6">
            <div className="flex h-11 flex-1 items-center justify-between gap-1 rounded-xl border bg-card p-1 shadow-sm sm:flex-none">
              <button
                onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
                data-testid="button-previous-month"
                aria-label="Previous month"
                className="grid h-full w-10 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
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
                className="grid h-full w-10 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <ArrowRight size={15} />
              </button>
            </div>
            <button
              onClick={() => void downloadReport()}
              data-testid="button-download-report"
              aria-label="Download monthly report (PDF)"
              className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border bg-card text-sm sm:px-3.5 font-semibold text-foreground shadow-sm transition hover:-translate-y-0.5 hover:bg-muted"
            >
              <Download size={16} />
              <span className="hidden sm:inline">Download Monthly Report (PDF)</span>
            </button>
          </div>
        </PageHeader>
         <div className="mx-auto max-w-[1240px] px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:px-10 md:py-10">
          <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
             <section className="feature-card relative overflow-clip rounded-2xl bg-primary p-5 text-primary-foreground shadow-lg sm:p-6 md:p-8 rise">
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
                {earlierMonth && (
                  <button
                    onClick={() => showEarlierMonth(earlierMonth)}
                    data-testid="button-earlier-month"
                    className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-primary-foreground/25 text-sm font-semibold transition hover:bg-primary-foreground/10"
                  >
                    <ArrowLeft size={15} /> See {monthLabel(earlierMonth)} expenses
                  </button>
                )}
                {(list.data || summary.data) && <MonthBalance month={selectedMonth} spent={total} />}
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
              <div className="mt-5 grid gap-1">
                {grouped.map(({ category, total: amount }) => {
                  const percentage = total ? (amount / total) * 100 : 0;
                  return (
                    <button
                      key={category}
                      type="button"
                      onClick={() => showCategory(category)}
                      data-testid={`category-row-${category}`}
                      title={`See ${category} expenses`}
                      className="-mx-2 block rounded-lg px-2 py-2 text-left transition hover:bg-muted/60"
                    >
                      <span className="mb-1.5 flex items-center justify-between text-sm">
                        <span className="font-medium">{category}</span>
                        <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
                          {money(amount)}
                          <ChevronRight aria-hidden size={14} />
                        </span>
                      </span>
                      <span className="block h-2 overflow-hidden rounded-full bg-muted">
                        <span className="block h-full rounded-full transition-all duration-700" style={{ width: `${percentage}%`, backgroundColor: colorOf(category) }} />
                      </span>
                    </button>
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
              return (
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                    <YAxis
                      tickFormatter={(v: number) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      axisLine={false}
                      tickLine={false}
                      width={38}
                    />
                    <Tooltip
                      formatter={(value: number, name: string) => [money(value), name]}
                      contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", color: "hsl(var(--foreground))" }}
                      itemStyle={{ color: "hsl(var(--foreground))" }}
                      cursor={{ fill: "hsl(var(--muted))", opacity: 0.5 }}
                    />
                    <Legend
                      iconType="square"
                      iconSize={10}
                      wrapperStyle={{ fontSize: 11, paddingTop: 12 }}
                      formatter={(name: string) => <span className="text-muted-foreground">{name}</span>}
                    />
                    {allHistoryCategories.map((name, i) => (
                      <Bar key={name} dataKey={name} stackId="a" fill={colorOf(name)} radius={i === allHistoryCategories.length - 1 ? [3, 3, 0, 0] : [0, 0, 0, 0]} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              );
            })()}
          </m.section>

          {/* Scroll target outside the section, which shifts while it fades in */}
          <div ref={recentTop} className="scroll-mt-[env(safe-area-inset-top)]" />
          <m.section {...reveal} className="mt-8">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-muted-foreground">The paper trail</p>
                 <h2 className="mt-1 font-serif text-2xl sm:text-3xl">Recent expenses</h2>
              </div>
              <div ref={filterStrip} className="no-scrollbar flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1">
                {["All", ...allCategories].map((category) => (
                  <button
                    key={category}
                    onClick={() => setFilter(category)}
                    aria-pressed={filter === category}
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
                  {earlierMonth && (
                    <button
                      onClick={() => showEarlierMonth(earlierMonth)}
                      data-testid="button-empty-earlier-month"
                      className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground"
                    >
                      <ArrowLeft size={15} /> See {monthLabel(earlierMonth)} expenses
                    </button>
                  )}
                </div>
              ) : (
                <div key={`${selectedMonth}-${filter}`}>
                  <AnimatePresence initial={false}>
                    {(showAll ? visible : visible.slice(0, ROWS_SHOWN)).map((expense) => (
                      <ExpenseRow key={rowKeyOf(expense.id)} expense={expense} />
                    ))}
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
            <span>Expense Tracker · a calmer view of spending</span><span className="font-mono">{expenses.length} in {monthLabel(selectedMonth)}</span>
          </footer>
        </div>
    </>
  );
}
