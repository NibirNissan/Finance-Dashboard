import { useEffect } from "react";
import { useLocation } from "wouter";

/** Expenses and income are two separate ledgers in one app. */
export type LedgerMode = "expense" | "income";

const STORAGE_KEY = "expanse-mode";
export const MODE_HOME: Record<LedgerMode, string> = { expense: "/dashboard", income: "/income" };
/** Pages that belong to neither ledger, so they stay in the one the person came from. */
const SHARED_PAGES = ["/profile", "/family", "/pricing"];

/** The ledger last open on this device. */
export function rememberedMode(): LedgerMode {
  try {
    return localStorage.getItem(STORAGE_KEY) === "income" ? "income" : "expense";
  } catch {
    return "expense";
  }
}

export function rememberMode(mode: LedgerMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* Private browsing: the app just opens on expenses next time. */
  }
}

export function useLedgerMode(): LedgerMode {
  const [location] = useLocation();
  const path = location.toLowerCase();
  const shared = SHARED_PAGES.some((page) => path.startsWith(page));
  const mode = shared ? rememberedMode() : /^\/income(\/|$)/.test(path) ? "income" : "expense";

  useEffect(() => rememberMode(mode), [mode]);

  return mode;
}
