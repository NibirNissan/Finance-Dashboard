import type { ComponentType } from "react";
import { Link } from "wouter";
import { Check, Clock, Lock } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { useFeature } from "@/hooks/use-feature";
import { useLocalUser } from "@/hooks/use-local-user";
import type { PaidFeature } from "@/hooks/use-local-user";
import { planPeriod, planPrice, useMyPayments, usePlans } from "@/hooks/use-plans";

const FEATURES: Record<PaidFeature, { page: string; title: string; text: string; points: string[] }> = {
  income: {
    page: "Income",
    title: "Track what you earn",
    text: "Keep income next to your expenses, whether it comes from a business, freelance work or a job.",
    points: ["Who paid, how it came and for what", "Totals for each month and year", "Every client and customer in one list"],
  },
  family: {
    page: "Family",
    title: "Share one book with your family",
    text: "Everyone adds to the same expenses, each from their own phone.",
    points: ["Invite your family with a link", "See who added what", "Your personal expenses stay private"],
  },
};

/** Stands where a paid feature would be, for people whose plan does not include it. */
export function UpgradeCard({ feature }: { feature: PaidFeature }) {
  const { user } = useLocalUser();
  const { data: plans = [] } = usePlans();
  const { data: payments = [] } = useMyPayments();
  const { title, text, points } = FEATURES[feature];
  const cheapest = [...plans].sort((a, b) => a.durationInMonths - b.durationInMonths)[0];
  const waiting = payments[0]?.status === "pending";
  const ended = !!user && user.subscriptionPlan !== "free" && !user.planActive;

  return (
    <section data-testid={`upgrade-${feature}`} className="mx-auto max-w-xl rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
      <div className="grid size-12 place-items-center rounded-full bg-accent/25 text-primary"><Lock size={20} /></div>
      <h2 className="mt-5 font-serif text-3xl">{ended ? "Your plan has ended" : title}</h2>
      <p className="mt-2 text-muted-foreground">{ended ? `Renew it to open ${FEATURES[feature].page.toLowerCase()} again.` : text}</p>
      <ul className="mt-5 grid gap-2.5 text-sm">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5"><Check size={16} className="mt-0.5 shrink-0 text-muted-foreground" />{point}</li>
        ))}
      </ul>
      {waiting ? (
        <p className="mt-6 flex items-start gap-2.5 rounded-xl bg-muted p-4 text-sm">
          <Clock size={16} className="mt-0.5 shrink-0" /> We are checking your payment. This page opens once it is approved.
        </p>
      ) : (
        <Link
          href="/pricing"
          data-testid="link-see-plans"
          className="mt-6 flex h-12 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110"
        >
          {ended ? "Renew plan" : "See plans"}
        </Link>
      )}
      <p className="mt-4 text-center text-xs text-muted-foreground">
        {!waiting && cheapest && `From ${planPrice(cheapest)} a ${planPeriod(cheapest.durationInMonths)}. `}
        Anything you saved before is kept and comes back when you upgrade.
      </p>
    </section>
  );
}

/** Puts a page behind a paid plan. */
export function paidPage(feature: PaidFeature, Page: ComponentType): ComponentType {
  return function PaidPage() {
    if (useFeature(feature)) return <Page />;
    return (
      <>
        <PageHeader eyebrow="Paid plan" title={FEATURES[feature].page} showAdd={false} />
        <div className="px-4 pb-28 pt-6 sm:px-5 md:px-10 md:py-10"><UpgradeCard feature={feature} /></div>
      </>
    );
  };
}
