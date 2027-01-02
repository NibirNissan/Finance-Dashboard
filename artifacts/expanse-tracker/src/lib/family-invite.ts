const STORAGE_KEY = "expanse-invite";

/** What the server's own words were, or a plain line when it couldn't be reached. */
export function serverReason(error: unknown): string {
  const reason = (error as { data?: { error?: unknown } | null } | null)?.data?.error;
  return typeof reason === "string" ? reason : "Check your connection, then try again.";
}

export const invitePath = (code: string) => `/join/${encodeURIComponent(code)}`;

/** Holds an invite while the person signs up, which leads through other pages. */
export function keepInvite(code: string | null) {
  try {
    if (code) localStorage.setItem(STORAGE_KEY, code);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Private browsing: they open the link again after signing up. */
  }
}

export function keptInvite(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
