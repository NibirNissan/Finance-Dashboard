import { integer, numeric, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

/** The most a person wants to spend in a category each month. No row means no limit. */
export const budgetsTable = pgTable(
  "budgets",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    // A name rather than an id, as in expenses
    category: text("category").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2, mode: "number" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.category] })],
);

export type Budget = typeof budgetsTable.$inferSelect;
