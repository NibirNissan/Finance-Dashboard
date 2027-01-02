import { and, eq, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { db, expensesTable, pushSubscriptionsTable, usersTable } from "@workspace/db";
import { billsToRemind, oldestRelevantDay, reminderClock, reminderText } from "./dueBills";
import type { RecurringEntry } from "./dueBills";
import { logger } from "./logger";
import { sendPush } from "./push";

const CHECK_INTERVAL_MS = 10 * 60 * 1000;

/** Returns false when some device should be tried again later today. */
export async function remindAll(today: string): Promise<boolean> {
  const activeUsers = db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.status, "active"));

  // Marking and reading in one step: a second server running at the same time gets no rows
  const devices = await db
    .update(pushSubscriptionsTable)
    .set({ lastCheckedOn: today })
    .where(
      and(
        or(isNull(pushSubscriptionsTable.lastCheckedOn), ne(pushSubscriptionsTable.lastCheckedOn, today)),
        inArray(pushSubscriptionsTable.userId, activeUsers),
      ),
    )
    .returning();
  if (devices.length === 0) return true;

  const userIds = [...new Set(devices.map(({ userId }) => userId))];
  const rows = await db
    .select({ userId: expensesTable.userId, title: expensesTable.title, date: expensesTable.date })
    .from(expensesTable)
    .where(
      and(
        inArray(expensesTable.userId, userIds),
        eq(expensesTable.type, "recurring"),
        gte(expensesTable.date, oldestRelevantDay(today)),
      ),
    );
  const entries = new Map<number, RecurringEntry[]>(userIds.map((id) => [id, []]));
  for (const { userId, title, date } of rows) entries.get(userId!)?.push({ title, date });

  const outcomes = await Promise.all(
    devices.map(async (device) => {
      const bills = billsToRemind(entries.get(device.userId)!, today);
      if (bills.length === 0) return "nothing" as const;
      const outcome = await sendPush(device, { ...reminderText(bills), path: "recurring" });
      if (outcome === "retry") {
        await db
          .update(pushSubscriptionsTable)
          .set({ lastCheckedOn: null })
          .where(eq(pushSubscriptionsTable.id, device.id));
      }
      return outcome;
    }),
  );

  const sent = outcomes.filter((outcome) => outcome === "sent").length;
  logger.info({ today, devices: devices.length, sent }, "Bill reminders checked");
  return !outcomes.includes("retry");
}

/**
 * Sends each morning's reminders. Most ticks only look at the clock, so the
 * database can still idle; it is asked once a day, and once after a restart.
 */
export function startBillReminders(): void {
  let doneOn = "";
  let running = false;

  const tick = async () => {
    const { today, open } = reminderClock(new Date());
    if (!open || running || doneOn === today) return;
    running = true;
    try {
      if (await remindAll(today)) doneOn = today;
    } catch (err) {
      logger.error({ err }, "Bill reminders failed");
    } finally {
      running = false;
    }
  };

  setInterval(tick, CHECK_INTERVAL_MS).unref();
  void tick();
}
