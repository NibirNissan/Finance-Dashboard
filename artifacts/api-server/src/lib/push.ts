import { eq } from "drizzle-orm";
import { generateVAPIDKeys, sendNotification, WebPushError } from "web-push";
import { db, pushKeysTable, pushSubscriptionsTable } from "@workspace/db";
import { logger } from "./logger";

const KEY_ROW = 1;
const SEND_TIMEOUT_MS = 15 * 1000;
/** A phone that is off gets it when it comes back, but not the next day. */
const TTL_SECONDS = 12 * 60 * 60;
/** Push services want a way to reach whoever runs the site. */
const CONTACT =
  process.env["RENDER_EXTERNAL_URL"] ?? "https://finance-dashboard-rbh4.onrender.com";

export interface PushMessage {
  title: string;
  body: string;
  /** Page to open, relative to the app. */
  path: string;
}

type Subscription = typeof pushSubscriptionsTable.$inferSelect;
type Keys = { publicKey: string; privateKey: string };

let cachedKeys: Keys | undefined;

/** Made once and kept in the database, so nobody has to set up environment variables. */
export async function pushKeys(): Promise<Keys> {
  if (cachedKeys) return cachedKeys;
  const read = () => db.select().from(pushKeysTable).where(eq(pushKeysTable.id, KEY_ROW));

  let [row] = await read();
  if (!row) {
    // Two servers may start together during a deploy: the first row wins
    await db
      .insert(pushKeysTable)
      .values({ id: KEY_ROW, ...generateVAPIDKeys() })
      .onConflictDoNothing();
    [row] = await read();
  }
  cachedKeys = { publicKey: row.publicKey, privateKey: row.privateKey };
  return cachedKeys;
}

/**
 * "gone": the device no longer wants notifications, and its row is removed.
 * "retry": the push service had a passing problem.
 */
export async function sendPush(
  { id, endpoint, p256dh, auth }: Subscription,
  message: PushMessage,
): Promise<"sent" | "gone" | "retry" | "failed"> {
  try {
    await sendNotification(
      { endpoint, keys: { p256dh, auth } },
      JSON.stringify(message),
      {
        vapidDetails: { subject: CONTACT, ...(await pushKeys()) },
        TTL: TTL_SECONDS,
        urgency: "high",
        timeout: SEND_TIMEOUT_MS,
      },
    );
    return "sent";
  } catch (err) {
    const status = err instanceof WebPushError ? err.statusCode : undefined;
    if (status === 404 || status === 410) {
      await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, id));
      return "gone";
    }
    // Not the whole error: it holds the device's address
    logger.warn({ subscriptionId: id, status, reason: (err as Error).message }, "Push failed");
    return status === undefined || status === 429 || status >= 500 ? "retry" : "failed";
  }
}
