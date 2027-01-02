const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

/** Calls an admin route and throws the server's own message when it refuses. */
export async function adminApi<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${BASE_URL}/api/admin${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong. Try again in a moment.");
  return data as T;
}

export interface Stats {
  people: {
    total: number;
    newThisMonth: number;
    activeToday: number;
    activeWeek: number;
    activeMonth: number;
    paying: number;
    expiringSoon: number;
  };
  byPlan: { slug: string; people: number }[];
  pendingPayments: number;
  totalRevenue: number;
  paymentCount: number;
  months: { month: string; revenue: number; signups: number }[];
}
