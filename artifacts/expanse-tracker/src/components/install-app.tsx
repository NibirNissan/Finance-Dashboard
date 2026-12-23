import { useState } from "react";
import { useLocation } from "wouter";
import { Download, Share, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { promptInstall, useInstallMode } from "@/lib/pwa";

const DISMISSED_KEY = "install-banner-dismissed";
const BANNER_ROUTES = ["/", "/dashboard"];

function wasDismissed() {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

function IosSteps() {
  return (
    <>
      Tap Share <Share className="inline w-3.5 h-3.5 -mt-1" aria-hidden />, then{" "}
      <strong className="font-semibold">Add to Home Screen</strong>.
    </>
  );
}

/** Slim bar above the page on phones. Stays away once dismissed. */
export function InstallBanner() {
  const mode = useInstallMode();
  const [location] = useLocation();
  const [dismissed, setDismissed] = useState(wasDismissed);

  if (mode === "unavailable" || dismissed || !BANNER_ROUTES.includes(location)) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISSED_KEY, "1");
    } catch {
      // Storage is blocked: the banner just comes back next visit.
    }
  };

  return (
    <div className="flex items-center gap-3 bg-stone-900 px-4 py-2.5 text-white md:hidden">
      <img
        src={`${import.meta.env.BASE_URL}icons/icon-192.png`}
        alt=""
        className="w-9 h-9 shrink-0"
      />
      <p className="min-w-0 flex-1 text-sm leading-snug">
        {mode === "ios" ? <IosSteps /> : "Keep this app on your phone"}
      </p>
      {mode === "prompt" && (
        <button
          type="button"
          onClick={() => void promptInstall()}
          className="shrink-0 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-stone-900 transition active:scale-95"
        >
          Install
        </button>
      )}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="-mr-2 shrink-0 p-2 text-white/60 transition hover:text-white"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** Permanent place to install from, for anyone who dismissed the banner. */
export function InstallCard() {
  const mode = useInstallMode();
  if (mode === "unavailable") return null;

  return (
    <div className="bg-white rounded-2xl border border-stone-100 shadow-sm p-6 dark:bg-slate-800 dark:border-slate-700">
      <h2 className="text-sm font-semibold text-stone-700 uppercase tracking-wide mb-2 flex items-center gap-2 dark:text-slate-300">
        <Smartphone className="w-4 h-4" /> Install app
      </h2>
      <p className="text-sm text-stone-500 dark:text-slate-400">
        {mode === "ios" ? <IosSteps /> : "Open it from your home screen, like any other app."}
      </p>
      {mode === "prompt" && (
        <Button
          type="button"
          variant="outline"
          onClick={() => void promptInstall()}
          className="mt-4 w-full rounded-xl"
        >
          <Download className="w-4 h-4 mr-2" />
          Install
        </Button>
      )}
    </div>
  );
}
