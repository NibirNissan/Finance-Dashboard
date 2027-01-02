import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Clock, Copy, Loader2 } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { AppSheet } from "@/components/app-sheet";
import { PageHeader } from "@/components/page-header";
import { useLocalUser } from "@/hooks/use-local-user";
import { PAYMENTS_KEY, dayLabel, planPeriod, planPrice, takaPrice, useMyPayments, usePlans } from "@/hooks/use-plans";
import type { Plan, SentPayment } from "@/hooks/use-plans";
import { usePublicSettings, useSite } from "@/hooks/use-site";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");

type Method = "bKash" | "Nagad";
interface PaymentNumber { method: Method; number: string }

/** Only the ways to pay that the admin has given a number for. */
function usePaymentNumbers(): PaymentNumber[] {
  const { data: settings } = usePublicSettings();
  const all: PaymentNumber[] = [
    { method: "bKash", number: settings?.bkashNumber ?? "" },
    { method: "Nagad", number: settings?.nagadNumber ?? "" },
  ];
  return all.filter(({ number }) => number !== "");
}

export default function Pricing({ inShell = false }: { inShell?: boolean }) {
  const { isAuthenticated, user } = useLocalUser();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const site = useSite();
  const numbers = usePaymentNumbers();
  const { data: plans = [], isLoading, isError, refetch } = usePlans();
  const { data: payments = [] } = useMyPayments(isAuthenticated);
  const [buying, setBuying] = useState<Plan | null>(null);

  const waiting = payments[0]?.status === "pending";
  const wasWaiting = useRef(false);
  useEffect(() => {
    // Approved while the page was open: load what the plan unlocked
    if (wasWaiting.current && !waiting) void queryClient.invalidateQueries({ queryKey: ["local-user-profile"] });
    wasWaiting.current = waiting;
  }, [waiting, queryClient]);

  const choose = (plan: Plan) => (isAuthenticated ? setBuying(plan) : navigate("/sign-in"));
  const payWith = numbers.map(({ method }) => method).join(" or ");

  return (
    <div className={inShell ? "" : "min-h-screen bg-background text-foreground"}>
      {inShell ? (
        <PageHeader eyebrow="Plans" title="Pricing" showAdd={false} />
      ) : (
        <div className="sticky top-0 z-30 flex items-center justify-between border-b bg-background px-4 py-3 sm:px-6">
          <button onClick={() => navigate(isAuthenticated ? "/dashboard" : "/")} className="flex h-11 items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground">
            <ArrowLeft size={16} /> Back
          </button>
          <span className="flex min-w-0 items-center gap-2 font-semibold tracking-tight">
            <AppIcon className="size-8" />
            <span className="hidden truncate sm:inline">{site.brandName}</span>
          </span>
          {isAuthenticated ? <span className="w-14" /> : (
            <button onClick={() => navigate("/sign-in")} className="h-10 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Sign in</button>
          )}
        </div>
      )}

      <div className="mx-auto max-w-5xl px-4 pb-16 pt-8 sm:px-6 md:pt-12">
        <div className="text-center">
          <h2 className="font-serif text-4xl tracking-tight md:text-5xl">{site.pricingTitle}</h2>
          <p className="mx-auto mt-3 max-w-md text-muted-foreground">{site.pricingText}</p>
        </div>

        {user && <PlanStatus waiting={waiting} last={payments[0]} />}

        {isLoading ? (
          <div aria-label="Loading plans" className="mt-10 grid gap-5 md:grid-cols-3">
            {[1, 2, 3].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl bg-muted" />)}
          </div>
        ) : isError ? (
          <div className="mt-10 text-center text-sm text-muted-foreground">
            <p>Couldn’t load the plans. Check your connection, then try again.</p>
            <button onClick={() => void refetch()} className="mt-3 h-11 rounded-lg border px-4 font-semibold text-foreground transition hover:bg-muted">Try again</button>
          </div>
        ) : (
          <div className="mt-10 grid items-stretch gap-5 md:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
            <PlanCard name={site.freeName} price="$0" period="forever" features={site.freeFeatures}>
              {user && !user.planActive ? <CurrentPlan /> : !isAuthenticated && (
                <button onClick={() => navigate("/sign-up")} className="h-12 w-full rounded-xl border font-semibold transition hover:bg-muted">{site.heroButton}</button>
              )}
            </PlanCard>
            {plans.map((plan) => {
              const isMine = !!user?.planActive && user.subscriptionPlan === plan.slug;
              const canBuy = plan.price > 0 && numbers.length > 0;
              return (
                <PlanCard
                  key={plan.id}
                  name={plan.planName}
                  price={planPrice(plan)}
                  period={`per ${planPeriod(plan.durationInMonths)}`}
                  taka={plan.priceUsd !== null && plan.price > 0 ? `${takaPrice(plan.price)} by ${payWith || "bKash"}` : undefined}
                  badge={plan.badge}
                  features={plan.features}
                >
                  {isMine && <CurrentPlan />}
                  <button
                    onClick={() => choose(plan)}
                    disabled={!canBuy || waiting}
                    data-testid={`button-buy-${plan.slug}`}
                    className={cn(
                      "h-12 w-full rounded-xl font-semibold transition disabled:cursor-default disabled:opacity-55",
                      plan.badge ? "bg-sidebar-primary text-sidebar-primary-foreground hover:brightness-105" : "bg-primary text-primary-foreground hover:brightness-110",
                    )}
                  >
                    {!canBuy ? "Coming soon" : waiting ? "Checking your payment" : isMine ? "Renew" : `Get ${plan.planName}`}
                  </button>
                </PlanCard>
              );
            })}
          </div>
        )}

        {payWith && (
          <p className="mt-8 text-center text-sm text-muted-foreground">
            Pay with {payWith}, then send us the transaction ID. Your plan starts once we have checked it.
          </p>
        )}
        {site.supportContact && <p className="mt-2 text-center text-sm text-muted-foreground">Need help? {site.supportContact}</p>}
        {payments.length > 0 && <History payments={payments} />}
      </div>

      <AppSheet
        open={buying !== null}
        onOpenChange={(open) => !open && setBuying(null)}
        title={buying ? `Pay for ${buying.planName}` : ""}
        closeTestId="button-close-payment"
      >
        {buying && <PaymentForm plan={buying} numbers={numbers} onDone={() => setBuying(null)} />}
      </AppSheet>
    </div>
  );
}

function PlanStatus({ waiting, last }: { waiting: boolean; last?: SentPayment }) {
  const { user } = useLocalUser();
  const box = "mx-auto mt-6 flex max-w-xl items-start gap-3 rounded-xl border bg-card p-4 text-sm shadow-sm";
  if (waiting) {
    return (
      <p className={box} data-testid="text-payment-waiting">
        <Clock size={17} className="mt-0.5 shrink-0" />
        <span>We got your transaction ID <span className="font-mono">{last?.trxId}</span> and are checking it. You can close this page.</span>
      </p>
    );
  }
  if (last?.status === "rejected") {
    return (
      <p className={cn(box, "border-destructive/40")} data-testid="text-payment-rejected">
        <span>
          We couldn’t confirm the payment with transaction ID <span className="font-mono">{last.trxId}</span>
          {last.reviewNote ? `: ${last.reviewNote}` : "."} If you did pay, check the ID and send it again.
        </span>
      </p>
    );
  }
  if (!user || user.subscriptionPlan === "free" || !user.subscriptionExpiry) return null;
  return (
    <p className={box} data-testid="text-plan-status">
      {user.planActive
        ? <span>Your plan runs until <strong>{dayLabel(user.subscriptionExpiry)}</strong>. Renewing early adds to that date.</span>
        : <span>Your plan ended on <strong>{dayLabel(user.subscriptionExpiry)}</strong>. Renew it to open your paid features again.</span>}
    </p>
  );
}

const CurrentPlan = () => (
  <p className="flex h-11 items-center justify-center gap-2 text-sm font-semibold"><Check size={16} /> Your plan</p>
);

function PlanCard({ name, price, period, taka, badge, features, children }: {
  name: string; price: string; period: string; taka?: string; badge?: string; features: string[]; children?: React.ReactNode;
}) {
  const strong = !!badge;
  const quiet = strong ? "text-sidebar-foreground/70" : "text-muted-foreground";
  return (
    <section className={cn("flex flex-col rounded-2xl border p-6", strong ? "border-sidebar-border bg-sidebar text-sidebar-foreground shadow-lg" : "bg-card shadow-sm")}>
      <div className="flex min-h-7 items-center justify-between gap-3">
        <h3 className="font-semibold">{name}</h3>
        {badge && <span className="rounded-full bg-sidebar-primary px-2.5 py-1 text-xs font-bold text-sidebar-primary-foreground">{badge}</span>}
      </div>
      <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-4xl tracking-tight">{price}</span>
        <span className={cn("text-sm", quiet)}>{period}</span>
      </p>
      <p className={cn("mt-1 min-h-5 text-sm", quiet)}>{taka}</p>
      <ul className="mb-7 mt-5 grid flex-1 content-start gap-2.5 text-sm">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2.5"><Check size={16} className={cn("mt-0.5 shrink-0", strong ? "text-sidebar-primary" : "text-muted-foreground")} />{feature}</li>
        ))}
      </ul>
      {children}
    </section>
  );
}

const field = "mt-1.5 h-12 w-full rounded-xl border bg-background px-3.5 font-mono text-base outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/25";

function PaymentForm({ plan, numbers, onDone }: { plan: Plan; numbers: PaymentNumber[]; onDone: () => void }) {
  const site = useSite();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<PaymentNumber>(numbers[0]);
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      const response = await fetch(`${BASE_URL}/api/payments/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: plan.id, paymentMethod: chosen.method, senderNumber, trxId }),
      });
      if (!response.ok) {
        setError((await response.json().catch(() => null))?.error ?? "Couldn’t send it. Try again in a moment.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: PAYMENTS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["payment-my-requests"] });
      toast({ title: "Transaction ID sent", description: "Your plan starts once we have checked the payment." });
      onDone();
    } catch {
      setError("Couldn’t send it. Check your connection, then try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={(event) => void send(event)} className="overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">
      {numbers.length > 1 && (
        <div role="group" aria-label="Pay with" className="mb-4 grid grid-cols-2 rounded-xl border p-1">
          {numbers.map((option) => (
            <button
              key={option.method}
              type="button"
              aria-pressed={option.method === chosen.method}
              onClick={() => setChosen(option)}
              className={cn("h-10 rounded-lg text-sm font-semibold transition", option.method === chosen.method ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {option.method}
            </button>
          ))}
        </div>
      )}

      <p className="text-sm text-muted-foreground">1. In your {chosen.method} app, choose Send Money.</p>
      <dl className="mt-3 divide-y rounded-xl border bg-background">
        <CopyRow label={`${chosen.method} number`} value={chosen.number} />
        <CopyRow label="Amount" value={takaPrice(plan.price)} copied={String(plan.price)} />
      </dl>
      {site.paymentNote && <p className="mt-3 whitespace-pre-line text-sm">{site.paymentNote}</p>}

      <p className="mt-6 text-sm text-muted-foreground">2. Then tell us about the payment, so we can find it.</p>
      <label className="mt-3 block text-sm font-semibold">
        Number you paid from
        <input type="tel" inputMode="tel" autoComplete="tel" required placeholder="01XXXXXXXXX" value={senderNumber}
          onChange={(event) => setSenderNumber(event.target.value)} data-testid="input-sender" className={field} />
      </label>
      <label className="mt-4 block text-sm font-semibold">
        Transaction ID (TrxID)
        <input type="text" required autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="BGD7K2LM9X" value={trxId}
          onChange={(event) => setTrxId(event.target.value)} data-testid="input-trx" className={cn(field, "uppercase placeholder:normal-case")} />
      </label>
      {error && <p role="alert" className="mt-4 text-sm font-medium text-destructive">{error}</p>}
      <button type="submit" disabled={sending} data-testid="button-send-payment"
        className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60">
        {sending && <Loader2 size={16} className="animate-spin" />} Send transaction ID
      </button>
    </form>
  );
}

function CopyRow({ label, value, copied = value }: { label: string; value: string; copied?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copied);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch {
      /* The value is on screen to type instead. */
    }
  };
  return (
    <div className="flex items-center justify-between gap-3 py-2 pl-4 pr-2">
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="select-all font-mono text-lg">{value}</dd>
      </div>
      <button type="button" onClick={() => void copy()} aria-label={`Copy ${label}`} className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition hover:bg-muted">
        {done ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy</>}
      </button>
    </div>
  );
}

const STATUS_LABEL = { pending: "Checking", approved: "Approved", rejected: "Not confirmed" };

function History({ payments }: { payments: SentPayment[] }) {
  return (
    <section className="mx-auto mt-14 max-w-xl">
      <h2 className="font-serif text-2xl">Your payments</h2>
      <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card shadow-sm">
        {payments.map((payment) => (
          <li key={payment.id} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
            <div className="min-w-0">
              <p className="font-semibold">{payment.planName} · {dayLabel(payment.createdAt)}</p>
              <p className="truncate font-mono text-xs text-muted-foreground">{payment.paymentMethod} {payment.trxId}</p>
            </div>
            <div className="shrink-0 text-right">
              <p className="font-mono">{takaPrice(payment.amount)}</p>
              <p className={cn("text-xs", payment.status === "rejected" ? "text-destructive" : "text-muted-foreground")}>{STATUS_LABEL[payment.status]}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
