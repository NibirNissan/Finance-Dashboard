import { BellRing } from "lucide-react";
import { IosSteps } from "@/components/install-app";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { canRemind, useBillReminders } from "@/lib/bill-reminders";
import { useInstallMode } from "@/lib/pwa";

/** Turns the 9 AM notification about missing bills on or off for this device. */
export function BillReminders() {
  const { state, isError, change } = useBillReminders();
  const needsInstall = useInstallMode() === "ios";
  const supported = canRemind();
  if (!supported && !needsInstall) return null;

  const toggle = (on: boolean) =>
    change.mutate(on, {
      onError: () =>
        toast({
          variant: "destructive",
          title: on ? "Couldn’t turn on reminders" : "Couldn’t turn off reminders",
          description: "Check your connection, then try again.",
        }),
    });

  return (
    <section className="flex items-center gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent/25 text-primary">
        <BellRing size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <h2 id="bill-reminders-label" className="text-sm font-semibold">Remind me on this device</h2>
        <p id="bill-reminders-text" className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {!supported ? (
            <>To get reminders on an iPhone, put the app on your home screen first. In Safari: <IosSteps /></>
          ) : state === "blocked" ? (
            "Notifications are blocked for this app. Allow them in your browser or phone settings, then come back."
          ) : isError ? (
            "Couldn’t check your reminders. Reload the page to try again."
          ) : (
            "A notification at 9 AM on a bill’s usual day if it isn’t added yet, and again 3 and 7 days later."
          )}
        </p>
      </div>
      {supported && state !== "blocked" && (
        // The label makes the whole 44px area tappable, not just the small switch
        <label className="-m-2 grid size-14 shrink-0 cursor-pointer place-items-center">
          <Switch
            checked={change.isPending ? change.variables : state === "on"}
            disabled={!state || change.isPending}
            onCheckedChange={toggle}
            aria-labelledby="bill-reminders-label"
            aria-describedby="bill-reminders-text"
            data-testid="switch-bill-reminders"
          />
        </label>
      )}
    </section>
  );
}
