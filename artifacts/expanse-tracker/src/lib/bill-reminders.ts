import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const API = `${import.meta.env.BASE_URL}api/reminders`;
const QUERY_KEY = ["bill-reminders"];

export type ReminderState =
  | "on"
  | "off"
  /** Notifications are blocked for this site; only the person can undo that. */
  | "blocked";

/** False on an iPhone until the app is on the home screen, and in old browsers. */
export const canRemind = () =>
  import.meta.env.PROD &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  "Notification" in window;

async function api(path: string, method = "GET", body?: unknown): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Reminders request failed: ${res.status}`);
  return res;
}

const settings = async (): Promise<{ publicKey: string; endpoints: string[] }> => (await api("")).json();

const pushManager = async () => (await navigator.serviceWorker.ready).pushManager;

async function readState(): Promise<ReminderState> {
  if (Notification.permission === "denied") return "blocked";
  const subscription = await (await pushManager()).getSubscription();
  if (!subscription || Notification.permission !== "granted") return "off";
  // The browser keeps one subscription for everyone who signs in on this device
  return (await settings()).endpoints.includes(subscription.endpoint) ? "on" : "off";
}

async function turnOn(): Promise<ReminderState> {
  // First, while the tap still counts: Safari only asks in response to one
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";

  const [manager, { publicKey }] = await Promise.all([pushManager(), settings()]);
  // One made with another key would refuse our notifications, so start clean
  await (await manager.getSubscription())?.unsubscribe();
  const subscription = await manager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  await api("/devices", "POST", subscription.toJSON());
  return "on";
}

async function turnOff(): Promise<ReminderState> {
  const subscription = await (await pushManager()).getSubscription();
  if (subscription) {
    await api("/devices", "DELETE", { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  return "off";
}

export function useBillReminders() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: readState, enabled: canRemind() });
  const change = useMutation({
    mutationFn: (on: boolean) => (on ? turnOn() : turnOff()),
    onSuccess: (state) => queryClient.setQueryData(QUERY_KEY, state),
  });
  return { state: query.data, isError: query.isError, change };
}

const SIGN_OUT_WAIT_MS = 3000;

/** On sign-out, so this device stops showing one person's bills to the next. Never blocks leaving. */
export async function forgetRemindersOnSignOut(): Promise<void> {
  if (!canRemind() || Notification.permission !== "granted") return;
  await Promise.race([
    turnOff().catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_WAIT_MS)),
  ]);
}
