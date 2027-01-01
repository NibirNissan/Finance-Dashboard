import { date, index, integer, numeric, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const incomeKindEnum = pgEnum("income_kind", ["business", "freelance", "job"]);

/** Money earned. Never mixed into expenses or their totals. */
export const incomesTable = pgTable(
  "incomes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: incomeKindEnum("kind").notNull(),
    /** Who paid: a client, a customer or an employer. */
    client: text("client").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2, mode: "number" }).notNull(),
    // Free text, not an enum: people are paid in more ways than a list can hold
    method: text("method").notNull(),
    work: text("work"),
    date: date("date", { mode: "string" }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("incomes_user_date").on(table.userId, table.date)],
);

export type Income = typeof incomesTable.$inferSelect;
