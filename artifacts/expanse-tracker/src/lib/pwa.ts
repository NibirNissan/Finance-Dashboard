import { useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallMode =
  /** Already running as an app, or this browser can't install it. */
  | "unavailable"
  /** The browser can show its own install dialog. */
  | "prompt"
  /** iPhone/iPad: only possible by hand, from the Share menu. */
  | "ios";

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // iPadOS reports itself as a Mac
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/** Call once at startup: browsers fire `beforeinstallprompt` early, and only once. */
export function setupPwa() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    installed = true;
    notify();
  });

  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`)
        .catch((err: unknown) => console.warn("Service worker registration failed", err));
    });
  }
}

function getInstallMode(): InstallMode {
  if (installed || isStandalone()) return "unavailable";
  if (deferredPrompt) return "prompt";
  return isIos() ? "ios" : "unavailable";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInstallMode() {
  return useSyncExternalStore(subscribe, getInstallMode);
}

export async function promptInstall() {
  const event = deferredPrompt;
  if (!event) return;
  // A prompt event can only be used once.
  deferredPrompt = null;
  await event.prompt();
  await event.userChoice;
  notify();
}
