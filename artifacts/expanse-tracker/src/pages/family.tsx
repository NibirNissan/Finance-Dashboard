import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetFamilyQueryKey,
  getListExpensesQueryKey,
  useCreateFamily,
  useCreateFamilyInvite,
  useLeaveFamily,
  useListExpenses,
  useRemoveFamilyMember,
} from "@workspace/api-client-react";
import type { Family as FamilyInfo, FamilyMember, MyFamily } from "@workspace/api-client-react";
import { Copy, Link2, Loader2, LogOut, Share2, UserMinus } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ReadOnlyNote } from "@/components/book-switch";
import { useExpenseEditor } from "@/components/expense-editor";
import { PageHeader } from "@/components/page-header";
import { UpgradeCard } from "@/components/upgrade-card";
import { bookParams, useBook } from "@/hooks/use-book";
import { useFeature } from "@/hooks/use-feature";
import { useLocalUser } from "@/hooks/use-local-user";
import { useSite } from "@/hooks/use-site";
import { toast } from "@/hooks/use-toast";
import { dateOnly, money, monthLabel, thisMonth } from "@/lib/expense-format";
import { invitePath, serverReason } from "@/lib/family-invite";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const card = "rounded-2xl border bg-card p-5 shadow-sm sm:p-6";
const mainButton =
  "flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60";
const quietButton =
  "flex h-11 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold transition hover:bg-muted disabled:opacity-60";

const sayFailed = (title: string) => (error: unknown) =>
  toast({ variant: "destructive", title, description: serverReason(error) });

/** The server answers every change with the family as it is now. */
function useShowFamily() {
  const queryClient = useQueryClient();
  return (answer: MyFamily) => queryClient.setQueryData(getGetFamilyQueryKey(), answer);
}

export default function Family() {
  const { family } = useBook();
  // Only for starting one: people who were invited need no plan of their own
  const canStart = useFeature("family");
  return (
    <>
      <PageHeader eyebrow="Shared expenses" title={<span className="break-words">{family?.name ?? "Family"}</span>} showAdd={false} />
      <div className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-5 px-4 pb-28 pt-5 sm:px-5 sm:pt-7 md:py-10">
        {family === undefined ? (
          <div aria-label="Loading" className="h-48 animate-pulse rounded-2xl bg-muted" />
        ) : family ? (
          <>
            <ReadOnlyNote />
            <Spending family={family} />
            {family.role === "owner" && family.open && <Invite family={family} />}
            <Leave family={family} />
          </>
        ) : canStart ? (
          <Start />
        ) : (
          <>
            <UpgradeCard feature="family" />
            <p className="text-center text-sm text-muted-foreground">Invited by someone at home? Open their link. You don’t need a plan to join.</p>
          </>
        )}
      </div>
    </>
  );
}

function Start() {
  const { user } = useLocalUser();
  const { setBook } = useBook();
  const showFamily = useShowFamily();
  const [name, setName] = useState(() => `${user?.name.split(" ")[0] ?? "Our"}’s family`);
  const create = useCreateFamily({
    mutation: {
      onSuccess: (answer) => {
        showFamily(answer);
        setBook("family");
      },
      onError: sayFailed("Couldn’t start the family"),
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && !create.isPending) create.mutate({ data: { name: name.trim() } });
  };

  return (
    <form onSubmit={submit} className={`${card} grid gap-5`}>
      <div>
        <h2 className="font-serif text-2xl">One book for everyone at home</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Everyone adds from their own phone, and you all see the same list and total.
          What you have added so far stays private, and so does your income.
        </p>
      </div>
      <label className="grid gap-2 text-sm text-muted-foreground">
        Family name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          autoComplete="off"
          data-testid="input-family-name"
          className="h-11 rounded-xl border bg-background px-3.5 text-base text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
        />
      </label>
      <button disabled={!name.trim() || create.isPending} data-testid="button-create-family" className={mainButton}>
        {create.isPending && <Loader2 size={16} className="animate-spin" />} Start the family book
      </button>
      <p className="text-sm text-muted-foreground">Has someone at home already started one? Ask them for the invite link and open it here.</p>
    </form>
  );
}

/** Who is in it, and what each has spent this month. */
function Spending({ family }: { family: FamilyInfo }) {
  const { user } = useLocalUser();
  const showFamily = useShowFamily();
  const [removing, setRemoving] = useState<FamilyMember>();
  const remove = useRemoveFamilyMember({
    mutation: {
      onSuccess: (answer) => {
        showFamily(answer);
        setRemoving(undefined);
      },
      onError: sayFailed("Couldn’t remove them"),
    },
  });
  const params = bookParams("family");
  const { data: expenses, isError } = useListExpenses(params, { query: { queryKey: getListExpensesQueryKey(params) } });
  const month = thisMonth();

  const people = useMemo(() => {
    const spent = new Map<number, { name: string; total: number }>();
    for (const { date, amount, addedBy } of expenses ?? []) {
      if (!addedBy || !dateOnly(date).startsWith(month)) continue;
      spent.set(addedBy.id, { name: addedBy.name, total: (spent.get(addedBy.id)?.total ?? 0) + amount });
    }
    const members = family.members.map((member) => ({ id: member.id, name: member.name, member, total: spent.get(member.id)?.total ?? 0 }));
    // Without them, the rows would not add up to the total
    const left = [...spent]
      .filter(([id]) => !family.members.some((member) => member.id === id))
      .map(([id, { name, total }]) => ({ id, name, member: undefined, total }));
    return [...members, ...left];
  }, [expenses, family.members, month]);
  const total = people.reduce((sum, person) => sum + person.total, 0);

  return (
    <section className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-serif text-2xl">Spent in {monthLabel(month)}</h2>
        <p data-testid="text-family-total" className="font-mono text-lg font-medium">{expenses ? money(total) : isError ? "Couldn’t load" : "…"}</p>
      </div>
      <ul className="mt-4 divide-y">
        {people.map(({ id, name, member, total: spent }) => (
          <li key={id} data-testid={`member-${id}`} className="flex min-h-16 items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{name}{id === user?.id && " (you)"}</p>
              <p className="text-xs text-muted-foreground">{member ? (member.role === "owner" ? "Owner" : "Member") : "Left the family"}</p>
            </div>
            <span className="shrink-0 font-mono text-sm">{expenses && money(spent)}</span>
            {family.role === "owner" && family.members.length > 1 && (
              member?.role === "member" ? (
                <button onClick={() => setRemoving(member)} aria-label={`Remove ${name}`} data-testid={`button-remove-${id}`} className="grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive">
                  <UserMinus size={17} />
                </button>
              ) : <span className="w-11 shrink-0" />
            )}
          </li>
        ))}
      </ul>
      <Confirm
        open={!!removing}
        title={`Remove ${removing?.name ?? ""}?`}
        text="They can no longer open the family book. What they added stays in it. Your invite link stops working, so they can’t come back with it."
        action="Remove"
        busy={remove.isPending}
        onClose={() => setRemoving(undefined)}
        onConfirm={() => removing && remove.mutate({ id: removing.id })}
      />
    </section>
  );
}

function Invite({ family }: { family: FamilyInfo }) {
  const { brandName } = useSite();
  const showFamily = useShowFamily();
  const create = useCreateFamilyInvite({
    mutation: { onSuccess: showFamily, onError: sayFailed("Couldn’t make a link") },
  });
  const { invite } = family;
  const link = invite && `${window.location.origin}${BASE_URL}${invitePath(invite.code)}`;

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast({ title: "Link copied", description: "Send it to someone at home." });
    } catch {
      toast({ variant: "destructive", title: "Couldn’t copy", description: "Press and hold the link to copy it." });
    }
  };
  const share = () => {
    // Rejects when the person closes the share menu, which needs no message
    navigator.share({ title: family.name, text: `Join ${family.name} on ${brandName}`, url: link }).catch(() => {});
  };

  return (
    <section className={card}>
      <h2 className="font-serif text-2xl">Invite someone</h2>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        Send them a link. They sign up or sign in, then join for free: your plan covers everyone. Anyone with the link can join, so only send it to your family.
      </p>
      {invite && link ? (
        <>
          <p data-testid="text-invite-link" className="mt-4 select-all break-all rounded-xl border bg-background px-3.5 py-3 font-mono text-xs">{link}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {"share" in navigator && <button onClick={share} className={`${mainButton} h-11 flex-1 text-sm`}><Share2 size={16} /> Share</button>}
            <button onClick={() => void copy()} data-testid="button-copy-invite" className={`${quietButton} flex-1`}><Copy size={16} /> Copy link</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground">
            <span>Works until {new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(invite.expiresAt))}</span>
            <button onClick={() => create.mutate()} disabled={create.isPending} title="The link above stops working" className="h-11 font-semibold underline underline-offset-4 transition hover:text-foreground disabled:opacity-60">
              Replace this link
            </button>
          </div>
        </>
      ) : (
        <button onClick={() => create.mutate()} disabled={create.isPending} data-testid="button-create-invite" className={`${mainButton} mt-4 w-full`}>
          {create.isPending ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={17} />} Make an invite link
        </button>
      )}
    </section>
  );
}

function Leave({ family }: { family: FamilyInfo }) {
  const [asking, setAsking] = useState(false);
  const { setBook } = useBook();
  const { refresh } = useExpenseEditor();
  const showFamily = useShowFamily();
  const [, navigate] = useLocation();
  const leave = useLeaveFamily({
    mutation: {
      onSuccess: () => {
        setAsking(false);
        setBook("personal");
        showFamily({ family: null });
        refresh();
        navigate("/dashboard");
        toast({ title: `You left ${family.name}` });
      },
      onError: sayFailed("Couldn’t leave"),
    },
  });
  const isLast = family.members.length === 1;
  const next = family.members.find((member) => member.role === "member");

  return (
    <section className="flex justify-center">
      <button onClick={() => setAsking(true)} data-testid="button-leave-family" className="flex h-11 items-center gap-2 px-4 text-sm font-semibold text-muted-foreground transition hover:text-destructive">
        <LogOut size={16} /> {isLast ? "End the family" : "Leave the family"}
      </button>
      <Confirm
        open={asking}
        title={isLast ? `End ${family.name}?` : `Leave ${family.name}?`}
        text={
          isLast
            ? "You are the only one left. Every expense goes back to the private list of whoever added it."
            : `You can no longer open the family book. What you added stays in it.${family.role === "owner" && next ? ` ${next.name} becomes the owner, and the book can only be read unless they have a paid plan.` : ""}`
        }
        action={isLast ? "End it" : "Leave"}
        busy={leave.isPending}
        onClose={() => setAsking(false)}
        onConfirm={() => leave.mutate()}
      />
    </section>
  );
}

function Confirm({ open, title, text, action, busy, onClose, onConfirm }: {
  open: boolean;
  title: string;
  text: string;
  action: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <AlertDialogContent className="w-[calc(100%-2.5rem)] max-w-sm rounded-2xl bg-card">
        <div>
          <AlertDialogTitle className="break-words font-serif text-2xl font-normal">{title}</AlertDialogTitle>
          <AlertDialogDescription className="mt-2 leading-6">{text}</AlertDialogDescription>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          <AlertDialogCancel disabled={busy} className="mt-0 h-11">Cancel</AlertDialogCancel>
          <button disabled={busy} onClick={onConfirm} data-testid="button-confirm-family" className="flex h-11 items-center gap-2 rounded-md bg-destructive px-4 text-sm font-semibold text-destructive-foreground transition disabled:opacity-60">
            {busy && <Loader2 size={14} className="animate-spin" />}{action}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
