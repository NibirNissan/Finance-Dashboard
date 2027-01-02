import { useEffect } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetFamilyInviteQueryKey,
  getGetFamilyQueryKey,
  useGetFamilyInvite,
  useJoinFamily,
} from "@workspace/api-client-react";
import { Loader2 } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { rememberBook } from "@/hooks/use-book";
import { useSite } from "@/hooks/use-site";
import { toast } from "@/hooks/use-toast";
import { keepInvite, serverReason } from "@/lib/family-invite";

const mainButton =
  "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground transition hover:brightness-110 disabled:opacity-60";
const quietLink = "flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold text-muted-foreground transition hover:text-foreground";

/** Where an invite link leads. Nothing is joined before the person says so. */
export default function Join({ code }: { code: string }) {
  const { isLoaded, isSignedIn } = useAuth();
  const { brandName } = useSite();

  useEffect(() => {
    // Signing up leads through other pages, which bring them back here
    if (isLoaded) keepInvite(isSignedIn ? null : code);
  }, [isLoaded, isSignedIn, code]);

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-background px-4 py-10">
      <div className="grid w-full max-w-sm gap-6 rounded-2xl border bg-card p-6 text-center shadow-lg sm:p-8">
        <AppIcon className="mx-auto size-14" />
        {!isLoaded ? <Waiting /> : isSignedIn ? <Invited code={code} /> : (
          <>
            <Words title="You’re invited to share expenses">
              Someone at home keeps a family book on {brandName}. Sign up or sign in, and you can join it for free.
            </Words>
            <div className="grid gap-2">
              <Link href="/sign-up" data-testid="link-join-sign-up" className={mainButton}>Create free account</Link>
              <Link href="/sign-in" className={quietLink}>I have an account</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Invited({ code }: { code: string }) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const invite = useGetFamilyInvite(code, {
    query: {
      queryKey: getGetFamilyInviteQueryKey(code),
      retry: (failures, error) => error.status !== 404 && failures < 2,
    },
  });
  const join = useJoinFamily({
    mutation: {
      onSuccess: async (answer) => {
        rememberBook("family");
        queryClient.setQueryData(getGetFamilyQueryKey(), answer);
        // Joining can finish onboarding, and the next page checks for that
        await queryClient.invalidateQueries({ queryKey: ["local-user-profile"] });
        navigate("/dashboard");
      },
      onError: (error) => toast({ variant: "destructive", title: "Couldn’t join", description: serverReason(error) }),
    },
  });

  if (invite.isPending) return <Waiting />;
  if (invite.isError) {
    const ended = invite.error.status === 404;
    return (
      <>
        <Words title={ended ? "This invite has ended" : "Couldn’t open the invite"}>
          {ended ? "Ask whoever sent it for a new link." : "Check your connection, then try again."}
        </Words>
        {ended
          ? <Link href="/dashboard" className={mainButton}>Go to my expenses</Link>
          : <button onClick={() => void invite.refetch()} className={mainButton}>Try again</button>}
      </>
    );
  }
  const { familyName, invitedBy, memberCount } = invite.data;
  return (
    <>
      <Words title={`Join ${familyName}?`}>
        {invitedBy} invited you. {memberCount === 1 ? "You will both" : `You and ${memberCount} others will`} see what is added to the family book.
        Your own expenses and income stay private.
      </Words>
      <div className="grid gap-2">
        <button onClick={() => join.mutate({ data: { code } })} disabled={join.isPending} data-testid="button-join-family" className={mainButton}>
          {join.isPending && <Loader2 size={16} className="animate-spin" />} Join
        </button>
        <Link href="/dashboard" className={quietLink}>Not now</Link>
      </div>
    </>
  );
}

const Waiting = () => <Loader2 aria-label="Loading" className="mx-auto my-6 animate-spin text-muted-foreground" />;

function Words({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h1 className="break-words font-serif text-3xl">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{children}</p>
    </div>
  );
}
