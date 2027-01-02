import { date, index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** One row per phone or browser that asked for bill reminders. */
export const pushSubscriptionsTable = pgTable(
  "push_subscriptions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    /** Address at the browser's push service. Whoever holds it can only reach this device. */
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** Day the reminder check last covered this device, so a restart never sends twice. */
    lastCheckedOn: date("last_checked_on", { mode: "string" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("push_subscriptions_user").on(table.userId)],
);

/**
 * The key pair that signs our notifications, in a single row. The server makes
 * it on first use. Devices are tied to it, so replacing it turns reminders off
 * everywhere. Never return private_key from a route.
 */
export const pushKeysTable = pgTable("push_keys", {
  id: integer("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});
