import { useQuery } from "@tanstack/react-query";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

export interface Plan {
  id: number;
  planName: string;
  slug: string;
  /** In taka. 0 means it can't be bought yet. */
  price: number;
  priceUsd: number | null;
  badge: string;
  durationInMonths: number;
  features: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface SentPayment {
  id: number;
  planName: string;
  amount: number;
  paymentMethod: string;
  trxId: string;
  status: "pending" | "approved" | "rejected";
  reviewNote: string;
  createdAt: string;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`);
  if (!response.ok) throw new Error(`${path} failed: ${response.status}`);
  return response.json();
}

export const usePlans = () =>
  useQuery({ queryKey: ["public-pricing-plans"], queryFn: () => getJson<Plan[]>("/api/pricing-plans") });

export const PAYMENTS_KEY = ["payment-history"];

/** Checks back while a payment waits, so the page opens up soon after it is approved. */
export const useMyPayments = (enabled = true) =>
  useQuery({
    queryKey: PAYMENTS_KEY,
    queryFn: () => getJson<SentPayment[]>("/api/payments/history"),
    enabled,
    refetchInterval: ({ state }) => (state.data?.[0]?.status === "pending" ? 30_000 : false),
  });

const taka = new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 });
export const takaPrice = (amount: number) => `৳${taka.format(amount)}`;

export const planPrice = (plan: Plan) =>
  plan.priceUsd !== null ? `$${plan.priceUsd.toFixed(2)}` : plan.price > 0 ? takaPrice(plan.price) : "Soon";

export const planPeriod = (months: number) =>
  months === 1 ? "month" : months === 12 ? "year" : `${months} months`;

export const dayLabel = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(date));
