import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { adminApi } from "@/components/admin/admin-api";
import type { Stats } from "@/components/admin/admin-api";
import { takaPrice } from "@/hooks/use-plans";
import type { Plan } from "@/hooks/use-plans";
import { monthLabel } from "@/lib/expense-format";

export type AdminTab = "overview" | "users" | "payments" | "pricing" | "design" | "categories" | "settings" | "logs";

interface PaymentSettings { bkashNumber: string; nagadNumber: string }

/** A taka price this far from the dollar price is more likely a slip than a choice. */
const TAKA_PER_DOLLAR = { low: 80, high: 200 };

function todoFrom(plans: Plan[], settings: PaymentSettings): { text: string; tab: AdminTab }[] {
  const todo: { text: string; tab: AdminTab }[] = [];
  if (!settings.bkashNumber && !settings.nagadNumber) {
    todo.push({ text: "Add your bKash number. Nobody can pay until it is there.", tab: "settings" });
  }
  for (const plan of plans.filter(({ isActive }) => isActive)) {
    const rate = plan.priceUsd ? plan.price / plan.priceUsd : null;
    if (plan.price === 0) {
      todo.push({ text: `Set the taka price of ${plan.planName}. Nobody can buy it until then.`, tab: "pricing" });
    } else if (rate !== null && (rate < TAKA_PER_DOLLAR.low || rate > TAKA_PER_DOLLAR.high)) {
      todo.push({ text: `${plan.planName} shows $${plan.priceUsd} but asks for ${takaPrice(plan.price)}. Check the two prices.`, tab: "pricing" });
    }
  }
  return todo;
}

export function OverviewTab({ onOpen }: { onOpen: (tab: AdminTab) => void }) {
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: () => adminApi<Stats>("/stats"), refetchInterval: 60_000 });
  const plans = useQuery({ queryKey: ["admin-pricing-plans"], queryFn: () => adminApi<Plan[]>("/pricing-plans") });
  const settings = useQuery({ queryKey: ["admin-settings"], queryFn: () => adminApi<PaymentSettings>("/settings") });

  if (stats.isError) {
    return (
      <div className="py-16 text-center text-sm text-stone-500">
        <p>Couldn’t load the numbers.</p>
        <button onClick={() => void stats.refetch()} className="mt-3 h-11 rounded-lg border border-stone-200 bg-white px-4 font-medium text-stone-900">Try again</button>
      </div>
    );
  }
  if (!stats.data) return <div className="py-16 text-center text-sm text-stone-500">Loading…</div>;

  const { people, byPlan, pendingPayments, totalRevenue, paymentCount, months } = stats.data;
  const thisMonth = months[months.length - 1];
  const lastMonth = months[months.length - 2];
  const todo = plans.data && settings.data ? todoFrom(plans.data, settings.data) : [];
  const nameOf = (slug: string) => plans.data?.find((plan) => plan.slug === slug)?.planName ?? slug;
  const share = people.total ? Math.round((people.paying / people.total) * 100) : 0;

  return (
    <div className="space-y-6">
      {todo.length > 0 && (
        <section data-testid="admin-todo" className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
          <h2 className="flex items-center gap-2 font-semibold text-stone-900"><AlertTriangle size={17} /> Before people can pay</h2>
          <ul className="mt-2">
            {todo.map(({ text, tab }) => (
              <li key={text}>
                <button onClick={() => onOpen(tab)} className="flex min-h-11 items-center gap-2 text-left text-sm text-stone-800 underline-offset-4 hover:underline">
                  {text} <ArrowRight size={14} className="shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Revenue this month" value={takaPrice(thisMonth.revenue)} note={`${takaPrice(lastMonth.revenue)} last month`} />
        <Tile label="Revenue in all" value={takaPrice(totalRevenue)} note={`${paymentCount} approved ${paymentCount === 1 ? "payment" : "payments"}`} />
        <Tile label="Paying now" value={people.paying} note={`${share}% of everyone`}>
          {byPlan.map(({ slug, people: count }) => <p key={slug}>{nameOf(slug)}: {count}</p>)}
          {people.expiringSoon > 0 && <p>{people.expiringSoon} {people.expiringSoon === 1 ? "plan ends" : "plans end"} within 7 days</p>}
        </Tile>
        <button onClick={() => onOpen("payments")} data-testid="tile-pending" className="rounded-2xl text-left outline-offset-2">
          <Tile label="Payments to check" value={pendingPayments} note={pendingPayments ? "Open the payments" : "Nothing is waiting"} />
        </button>
        <Tile label="Accounts" value={people.total} note={`${people.newThisMonth} joined in the last 30 days`} />
        <Tile label="Used it today" value={people.activeToday} note="Last 24 hours" />
        <Tile label="Used it this week" value={people.activeWeek} note="Last 7 days" />
        <Tile label="Used it this month" value={people.activeMonth} note="Last 30 days" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <MonthBars title="Revenue by month" data={months.map(({ month, revenue }) => ({ month, value: revenue }))} format={takaPrice} empty="No approved payments yet." />
        <MonthBars title="New accounts by month" data={months.map(({ month, signups }) => ({ month, value: signups }))} format={String} empty="No new accounts in the last year." />
      </div>
    </div>
  );
}

function Tile({ label, value, note, children }: { label: string; value: string | number; note: string; children?: ReactNode }) {
  return (
    <section className="h-full rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
      <p className="text-sm text-stone-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">{value}</p>
      <div className="mt-1 text-xs leading-5 text-stone-500"><p>{note}</p>{children}</div>
    </section>
  );
}

const shortMonth = (month: string) => new Intl.DateTimeFormat("en-US", { month: "short" }).format(new Date(`${month}-01T12:00:00`));

function MonthBars({ title, data, format, empty }: { title: string; data: { month: string; value: number }[]; format: (value: number) => string; empty: string }) {
  const tick = { fontSize: 11, fill: "#78716c" };
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-5">
      <h2 className="font-semibold text-stone-900">{title}</h2>
      {data.every(({ value }) => value === 0) ? (
        <p className="grid h-[200px] place-items-center text-sm text-stone-500">{empty}</p>
      ) : (
        <>
          <div className="mt-4">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap="30%">
                <XAxis dataKey="month" tickFormatter={shortMonth} tick={tick} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tickFormatter={(value: number) => (value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(value))} tick={tick} axisLine={false} tickLine={false} width={40} />
                <Tooltip
                  labelFormatter={monthLabel}
                  formatter={(value: number) => [format(value), title.split(" by ")[0]]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: "1px solid #e7e5e4", background: "#fff", color: "#1c1917" }}
                  itemStyle={{ color: "#1c1917" }}
                  cursor={{ fill: "#f5f5f4" }}
                />
                <Bar dataKey="value" fill="#42647b" radius={[4, 4, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="mt-3 text-sm text-stone-600">
            <summary className="cursor-pointer py-1">Show as a table</summary>
            <table className="mt-2 w-full">
              <tbody>
                {[...data].reverse().map(({ month, value }) => (
                  <tr key={month} className="border-t border-stone-100"><td className="py-1.5">{monthLabel(month)}</td><td className="py-1.5 text-right tabular-nums">{format(value)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
