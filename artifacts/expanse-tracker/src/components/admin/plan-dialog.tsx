import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/components/admin/admin-api";
import type { Plan } from "@/hooks/use-plans";
import { toast } from "@/hooks/use-toast";

interface PlanOwner { id: number; name: string; subscriptionPlan: string; subscriptionExpiry: string | null; planActive: boolean }

const daysAhead = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

/** Gives, extends or ends someone's plan by hand. */
export function PlanDialog({ user, onClose }: { user: PlanOwner; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: plans = [] } = useQuery({ queryKey: ["admin-pricing-plans"], queryFn: () => adminApi<Plan[]>("/pricing-plans") });
  const [plan, setPlan] = useState(user.planActive ? user.subscriptionPlan : "free");
  const [until, setUntil] = useState(user.planActive ? user.subscriptionExpiry!.slice(0, 10) : daysAhead(30));

  const save = useMutation({
    mutationFn: () =>
      // The whole last day counts, in Bangladesh time
      adminApi(`/user/${user.id}/plan`, "PUT", plan === "free" ? { plan } : { plan, expiry: `${until}T23:59:59+06:00` }),
    onSuccess: () => {
      for (const key of ["admin-users", "admin-stats", "admin-logs"]) void qc.invalidateQueries({ queryKey: [key] });
      toast({ title: "Plan changed" });
      onClose();
    },
    onError: (error: Error) => toast({ title: "Couldn’t change the plan", description: error.message, variant: "destructive" }),
  });
  const field = "mt-1.5 h-11 w-full rounded-lg border border-stone-200 bg-white px-3 font-normal focus:border-stone-400 focus:outline-none";

  return (
    <div role="dialog" aria-modal aria-labelledby="plan-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 id="plan-title" className="text-lg font-semibold text-stone-900">Change {user.name}’s plan</h2>
        <p className="mt-1 text-sm text-stone-600">This is not counted as revenue.</p>
        <label className="mt-4 block text-sm font-medium text-stone-800">
          Plan
          <select value={plan} onChange={(event) => setPlan(event.target.value)} data-testid="select-plan" className={field}>
            <option value="free">Free</option>
            {plans.map(({ slug, planName }) => <option key={slug} value={slug}>{planName}</option>)}
          </select>
        </label>
        {plan !== "free" && (
          <label className="mt-4 block text-sm font-medium text-stone-800">
            Last day
            <input type="date" required min={daysAhead(0)} value={until} onChange={(event) => setUntil(event.target.value)} className={field} />
          </label>
        )}
        <div className="mt-5 flex gap-3">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-lg border border-stone-200 text-sm font-medium text-stone-700">Cancel</button>
          <button type="submit" disabled={save.isPending} data-testid="save-plan-change" className="h-11 flex-1 rounded-lg bg-stone-900 text-sm font-semibold text-white disabled:opacity-60">Save</button>
        </div>
      </form>
    </div>
  );
}
