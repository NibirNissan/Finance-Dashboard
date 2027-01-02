import { integer, numeric, pgEnum, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { pricingPlansTable } from "./pricing-plans";

export const paymentMethodEnum = pgEnum("payment_method", ["bKash", "Nagad"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "approved", "rejected"]);

export const paymentRequestsTable = pgTable("payment_requests", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  planId: integer("plan_id")
    .notNull()
    .references(() => pricingPlansTable.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 10, scale: 2, mode: "number" }).notNull(),
  paymentMethod: paymentMethodEnum("payment_method").notNull(),
  senderNumber: text("sender_number").notNull(),
  trxId: text("transaction_id").notNull(),
  status: paymentStatusEnum("status").notNull().default("pending"),
  /** Why it was rejected. The customer sees it. */
  reviewNote: text("review_note").notNull().default(""),
  reviewedBy: integer("reviewed_by").references(() => usersTable.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PaymentRequest = typeof paymentRequestsTable.$inferSelect;
export type NewPaymentRequest = typeof paymentRequestsTable.$inferInsert;
