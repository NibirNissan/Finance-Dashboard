import { useEffect } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Link } from "wouter";
import { LazyMotion, MotionConfig, domAnimation } from "framer-motion";
import {
  Coins,
  LayoutDashboard,
  Mic,
  Plus,
  ReceiptText,
  Repeat,
  Shield,
  Sparkles,
  TrendingUp,
  User,
  Users,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { BookSwitch, ReadOnlyNote } from "@/components/book-switch";
import { ExpenseEditorProvider, useExpenseEditor } from "@/components/expense-editor";
import { IncomeEditorProvider, useIncomeEditor } from "@/components/income-editor";
import { ModeSwitch } from "@/components/mode-switch";
import { BookProvider, useBook } from "@/hooks/use-book";
import { useFeature } from "@/hooks/use-feature";
import { useLocalUser } from "@/hooks/use-local-user";
import { useScrollingDown } from "@/hooks/use-scrolling-down";
import { useSite } from "@/hooks/use-site";
import { rememberMode, useLedgerMode } from "@/lib/ledger-mode";
import type { LedgerMode } from "@/lib/ledger-mode";

interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar, which only has room for five. */
  tab?: boolean;
  /** Has the add button and its N shortcut. */
  canAdd?: boolean;
}

const SHARED_ITEMS: NavItem[] = [
  { path: "/profile", label: "Profile", icon: User, tab: true },
  { path: "/family", label: "Family", icon: UsersRound },
  { path: "/pricing", label: "Pricing", icon: Sparkles },
];
const EXPENSE_ITEMS: NavItem[] = [
  { path: "/dashboard", label: "Overview", icon: LayoutDashboard, tab: true, canAdd: true },
  { path: "/expenses", label: "Expenses", icon: ReceiptText, tab: true, canAdd: true },
  { path: "/insights", label: "Insights", icon: TrendingUp, tab: true, canAdd: true },
  { path: "/recurring", label: "Recurring", icon: Repeat, tab: true, canAdd: true },
];
const INCOME_ITEMS: NavItem[] = [
  { path: "/income", label: "Overview", icon: LayoutDashboard, tab: true, canAdd: true },
  { path: "/income/payments", label: "Payments", icon: Coins, tab: true, canAdd: true },
  { path: "/income/clients", label: "Who paid", icon: Users, tab: true, canAdd: true },
];
const NAV_ITEMS: Record<LedgerMode, NavItem[]> = {
  expense: [...EXPENSE_ITEMS, ...SHARED_ITEMS],
  income: [...INCOME_ITEMS, ...SHARED_ITEMS],
};
const ADMIN_ITEM: NavItem = { path: "/admin", label: "Admin Panel", icon: Shield };

/** h-11 rows with a gap-1 between them. */
const NAV_ROW_PX = 48;

/** The page is already open, so choosing it again glides back to its top. */
const backToTop = (event: MouseEvent) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  event.preventDefault();
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
};

/**
 * Frame around every signed-in page. It stays mounted while pages change, which
 * is what lets the sidebar highlight slide and the content fade in.
 */
export function AppShell(props: { path: string; children: ReactNode }) {
  return (
    <BookProvider>
      <Shell {...props} />
    </BookProvider>
  );
}

function Shell({ path, children }: { path: string; children: ReactNode }) {
  const mode = useLedgerMode();
  const { book, readOnly } = useBook();
  const hasIncome = useFeature("income");
  const isLocked = mode === "income" && !hasIncome;
  const canAdd = !isLocked && NAV_ITEMS[mode].some((item) => item.path === path && item.canAdd);

  // Someone who only looked at a locked ledger should not find it again when they next open the app
  useEffect(() => {
    if (isLocked) rememberMode("expense");
  }, [isLocked, path]);

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <ExpenseEditorProvider shortcut={canAdd && mode === "expense" && !readOnly}>
          <IncomeEditorProvider active={mode === "income" && hasIncome} shortcut={canAdd && mode === "income"}>
            <div className="app-canvas grain min-h-[100dvh] bg-background">
              <Sidebar path={path} mode={mode} />
              <main className="pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:ml-[238px] md:pb-0">
                {/* Above the page, so the highlight slides while the page under it changes */}
                <div className="px-4 pt-3 sm:px-5 md:hidden">
                  <ModeSwitch mode={mode} />
                  {canAdd && mode === "expense" && <BookSwitch />}
                </div>
                {/* A new key for the other book too, so no filter or month carries over */}
                <div key={canAdd ? `${path} ${book}` : path} className="page-enter">
                  {canAdd && mode === "expense" && readOnly && <div className="px-4 pt-4 sm:px-5 md:px-10"><ReadOnlyNote /></div>}
                  {children}
                </div>
              </main>
              {canAdd && (mode === "income" ? <AddIncomeButton /> : !readOnly && <AddButtons />)}
              <TabBar path={path} mode={mode} />
            </div>
          </IncomeEditorProvider>
        </ExpenseEditorProvider>
      </MotionConfig>
    </LazyMotion>
  );
}

function Sidebar({ path, mode }: { path: string; mode: LedgerMode }) {
  const { user } = useLocalUser();
  const { brandName } = useSite();
  const items = user?.role === "admin" ? [...NAV_ITEMS[mode], ADMIN_ITEM] : NAV_ITEMS[mode];
  const activeIndex = items.findIndex((item) => item.path === path);

  return (
    <aside className="app-sidebar no-scrollbar fixed inset-y-0 left-0 z-10 hidden w-[238px] flex-col overflow-y-auto bg-sidebar px-6 py-7 text-sidebar-foreground md:flex">
      <div className="flex items-center gap-2.5">
        <AppIcon />
        <span className="min-w-0 truncate font-serif text-[23px] tracking-tight">{brandName}</span>
      </div>
      <div className="mt-8">
        <ModeSwitch mode={mode} dark />
        {mode === "expense" && <BookSwitch dark />}
      </div>
      <div className="mt-7 text-[10px] font-semibold uppercase tracking-[.18em] text-sidebar-foreground/45">
        {mode === "income" ? "What you earn" : "Your money, clearly"}
      </div>
      <nav aria-label="Main" className="relative mt-4 grid gap-1">
        <span
          aria-hidden
          data-testid="nav-highlight"
          className="nav-highlight absolute inset-x-0 top-0 h-11 rounded-lg bg-sidebar-accent transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(.22,1,.36,1)]"
          style={{ transform: `translateY(${Math.max(activeIndex, 0) * NAV_ROW_PX}px)`, opacity: activeIndex < 0 ? 0 : 1 }}
        >
          <span className="absolute inset-y-3 left-0 w-[3px] rounded-full bg-sidebar-primary" />
        </span>
        {items.map(({ path: to, label, icon: Icon }) => {
          const active = to === path;
          return (
            <Link
              key={to}
              href={to}
              onClick={active ? backToTop : undefined}
              aria-current={active ? "page" : undefined}
              data-testid={`nav-${to.slice(1)}`}
              className={`group relative flex h-11 items-center gap-3 rounded-lg px-3 text-sm outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-sidebar-ring ${active ? "font-semibold text-sidebar-foreground" : "font-medium text-sidebar-foreground/70 hover:text-sidebar-foreground"}`}
            >
              <Icon
                size={17}
                className={`transition duration-300 ${active ? "text-sidebar-primary" : "text-sidebar-primary/60 group-hover:translate-x-0.5 group-hover:text-sidebar-primary"}`}
              />
              <span className={`transition-transform duration-300 ${active ? "" : "group-hover:translate-x-0.5"}`}>{label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto pt-6">
        <div className="rounded-xl border border-sidebar-border bg-sidebar-accent/60 p-4">
          <Sparkles size={16} className="mb-3 text-sidebar-primary" />
          <p className="text-sm leading-5">Small entries make a steady picture.</p>
          <p className="mt-2 text-xs text-sidebar-foreground/50">Keep going, one day at a time.</p>
        </div>
      </div>
    </aside>
  );
}

function TabBar({ path, mode }: { path: string; mode: LedgerMode }) {
  const tabs = NAV_ITEMS[mode].filter((item) => item.tab);
  const activeIndex = tabs.findIndex((item) => item.path === path);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="relative grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        <span
          aria-hidden
          className="absolute left-0 top-0 h-0.5 px-5 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(.22,1,.36,1)]"
          style={{ width: `${100 / tabs.length}%`, transform: `translateX(${Math.max(activeIndex, 0) * 100}%)`, opacity: activeIndex < 0 ? 0 : 1 }}
        >
          <span className="block h-full rounded-full bg-primary" />
        </span>
        {tabs.map(({ path: to, label, icon: Icon }) => {
          const active = to === path;
          return (
            <Link
              key={to}
              href={to}
              onClick={active ? backToTop : undefined}
              aria-current={active ? "page" : undefined}
              data-testid={`tab-${to.slice(1)}`}
              className={`flex h-14 flex-col items-center justify-center gap-1 text-[11px] transition-colors duration-300 ${active ? "font-semibold text-foreground" : "font-medium text-muted-foreground"}`}
            >
              <Icon size={19} />
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Phones only: larger screens have the buttons in the page header. */
function AddButtons() {
  const { openAdd, openVoice } = useExpenseEditor();
  const scrollingDown = useScrollingDown();

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 items-stretch rounded-full bg-primary p-1 font-semibold text-primary-foreground shadow-lg md:hidden">
      <button
        onClick={openVoice}
        aria-label="Add by voice"
        data-testid="button-fab-voice"
        className="grid w-12 place-items-center rounded-full transition"
      >
        <Mic size={22} />
      </button>
      <span aria-hidden className="my-3 w-px bg-primary-foreground/25" />
      <button
        onClick={() => openAdd()}
        aria-label="Add expense"
        data-testid="button-fab-add"
        className="flex min-w-12 items-center justify-center rounded-full px-3 transition"
      >
        <Plus size={24} />
        <span className={`grid transition-[grid-template-columns,opacity] duration-300 ease-out ${scrollingDown ? "grid-cols-[0fr] opacity-0" : "grid-cols-[1fr] opacity-100"}`}>
          <span className="overflow-hidden whitespace-nowrap"><span className="pl-1.5 pr-1.5">Add</span></span>
        </span>
      </button>
    </div>
  );
}

function AddIncomeButton() {
  const { kinds, openAdd } = useIncomeEditor();
  if (kinds.length === 0) return null;
  return (
    <button
      onClick={() => openAdd()}
      data-testid="button-fab-add-income"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 items-center gap-1.5 rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-lg transition md:hidden"
    >
      <Plus size={24} /> Add income
    </button>
  );
}
