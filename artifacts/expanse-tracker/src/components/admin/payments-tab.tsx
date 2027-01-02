import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Search } from "lucide-react";
import { adminApi } from "@/components/admin/admin-api";
import { takaPrice } from "@/hooks/use-plans";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type Status = "pending" | "approved" | "rejected";
interface Payment {
  id: number; userId: number; amount: number; paymentMethod: string; senderNumber: string; trxId: string;
  status: Status; reviewNote: string; createdAt: string;
  userName: string | null; userEmail: string | null; planName: string | null;
}

const STATUS: Record<Status, { label: string; look: string }> = {
  pending: { label: "To check", look: "bg-amber-100 text-amber-800" },
  approved: { label: "Approved", look: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Rejected", look: "bg-red-100 text-red-700" },
};
const FILTERS = ["pending", "approved", "rejected", "all"] as const;

export function PaymentsTab() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [search, setSearch] = useState("");
  const [rejecting, setRejecting] = useState<Payment | null>(null);
  const [note, setNote] = useState("");

  const { data: payments = [], isLoading, isError } = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => adminApi<Payment[]>("/payments"),
    refetchInterval: 15_000,
  });

  const review = useMutation({
    mutationFn: ({ id, approve, reason }: { id: number; approve: boolean; reason?: string }) =>
      adminApi(`/payments/${id}/${approve ? "approve" : "reject"}`, "POST", approve ? undefined : { note: reason }),
    onSuccess: (_, { approve }) => {
      toast(approve
        ? { title: "Payment approved", description: "Their plan is on." }
        : { title: "Payment rejected", description: "They can see the reason and send a new one." });
      setRejecting(null);
    },
    onError: (error: Error) => toast({ title: "Couldn’t save that", description: error.message, variant: "destructive" }),
    onSettled: () => {
      for (const key of ["admin-payments", "admin-users", "admin-stats", "admin-logs"]) void qc.invalidateQueries({ queryKey: [key] });
    },
  });

  const typed = search.trim().toLowerCase();
  const shown = payments.filter(
    (payment) =>
      // A search looks everywhere, so an old transaction is found from any filter
      (typed ? [payment.trxId, payment.senderNumber, payment.userName, payment.userEmail].some((text) => text?.toLowerCase().includes(typed))
        : filter === "all" || payment.status === filter),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-stone-900">Payments</h2>
          <p className="mt-0.5 text-xs text-stone-500">Find the transaction ID in your bKash app first, then approve it here.</p>
        </div>
        <div className="flex overflow-hidden rounded-lg border border-stone-200 bg-white text-sm">
          {FILTERS.map((option) => (
            <button key={option} onClick={() => { setFilter(option); setSearch(""); }} aria-pressed={filter === option && !typed}
              className={cn("h-11 px-3 font-medium transition-colors sm:px-4", filter === option && !typed ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-50")}>
              {option === "all" ? "All" : STATUS[option].label}
            </button>
          ))}
        </div>
      </div>
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transaction ID, number, name or email"
          className="h-11 w-full rounded-lg border border-stone-200 bg-white pl-10 pr-3 text-sm focus:border-stone-400 focus:outline-none" />
      </label>

      <ul className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200 bg-white">
        {shown.map((payment) => (
          <li key={payment.id} data-testid={`payment-${payment.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4 sm:px-6">
            <div className="min-w-44 flex-1">
              <p className="font-medium text-stone-900">{payment.userName ?? `User ${payment.userId}`}</p>
              <p className="break-all text-xs text-stone-500">{payment.userEmail}</p>
              <p className="mt-1 text-xs text-stone-500">{new Date(payment.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
            </div>
            <div className="min-w-40">
              <p className="select-all font-mono text-base font-medium text-stone-900">{payment.trxId}</p>
              <p className="text-xs text-stone-600">{payment.paymentMethod} from <span className="select-all font-mono">{payment.senderNumber}</span></p>
            </div>
            <div className="min-w-24">
              <p className="text-base font-semibold text-stone-900">{takaPrice(payment.amount)}</p>
              <p className="text-xs text-stone-600">{payment.planName}</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end lg:min-w-64">
              {payment.status !== "pending" && (
                <span className={cn("mr-auto rounded-full px-2.5 py-1 text-xs font-medium sm:mr-0", STATUS[payment.status].look)}>
                  {STATUS[payment.status].label}{payment.reviewNote && `: ${payment.reviewNote}`}
                </span>
              )}
              {payment.status !== "approved" && (
                <button onClick={() => review.mutate({ id: payment.id, approve: true })} disabled={review.isPending} data-testid={`approve-${payment.id}`}
                  className={cn("h-11 rounded-lg px-4 text-sm font-semibold transition-colors disabled:opacity-50", payment.status === "pending" ? "flex-1 bg-emerald-700 text-white hover:bg-emerald-800 sm:flex-none" : "border border-stone-200 text-stone-700 hover:bg-stone-50")}>
                  {payment.status === "pending" ? "Approve" : "Approve after all"}
                </button>
              )}
              {payment.status !== "rejected" && (
                <button onClick={() => { setNote(""); setRejecting(payment); }} disabled={review.isPending} data-testid={`reject-${payment.id}`}
                  className={cn("h-11 rounded-lg border border-stone-200 px-4 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50", payment.status === "pending" && "flex-1 sm:flex-none")}>
                  {payment.status === "pending" ? "Reject" : "Take back"}
                </button>
              )}
            </div>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="grid place-items-center gap-2 py-16 text-center text-sm text-stone-500">
            {isLoading ? "Loading…" : isError ? "Couldn’t load the payments. They load again on their own in a moment." : typed ? "No payment matches that." : (
              <><CheckCircle2 className="text-stone-300" />{filter === "pending" ? "Nothing to check right now." : "No payments here yet."}</>
            )}
          </li>
        )}
      </ul>

      {rejecting && (
        <div role="dialog" aria-modal aria-labelledby="reject-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <form onSubmit={(event) => { event.preventDefault(); review.mutate({ id: rejecting.id, approve: false, reason: note }); }} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="reject-title" className="text-lg font-semibold text-stone-900">{rejecting.status === "approved" ? "Take this payment back?" : "Reject this payment?"}</h2>
            <p className="mt-1 text-sm text-stone-600">
              {rejecting.status === "approved" ? "The time it added to their plan is removed, and it no longer counts as revenue." : `${rejecting.userName} will be told that ${rejecting.trxId} couldn’t be confirmed.`}
            </p>
            <label className="mt-4 block text-sm font-medium text-stone-800">
              Reason, shown to them (optional)
              <input autoFocus maxLength={200} value={note} onChange={(event) => setNote(event.target.value)} placeholder="The amount was ৳50 short" className="mt-1.5 h-11 w-full rounded-lg border border-stone-200 px-3 font-normal focus:border-stone-400 focus:outline-none" />
            </label>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => setRejecting(null)} className="h-11 flex-1 rounded-lg border border-stone-200 text-sm font-medium text-stone-700">Cancel</button>
              <button type="submit" disabled={review.isPending} data-testid="confirm-reject" className="h-11 flex-1 rounded-lg bg-red-700 text-sm font-semibold text-white disabled:opacity-60">{rejecting.status === "approved" ? "Take back" : "Reject"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
