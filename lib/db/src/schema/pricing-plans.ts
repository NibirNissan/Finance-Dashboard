import { boolean, integer, numeric, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const pricingPlansTable = pgTable("pricing_plans", {
  id: serial("id").primaryKey(),
  planName: text("plan_name").notNull(),
  slug: text("slug").notNull().unique(),
  /** In taka: what the customer sends. 0 means not set yet, so nobody can buy it. */
  price: numeric("price", { precision: 10, scale: 2, mode: "number" }).notNull(),
  /** The dollar price shown on the card. Null shows the taka price alone. */
  priceUsd: numeric("price_usd", { precision: 10, scale: 2, mode: "number" }),
  /** A short label such as "Save 30%". A plan with one is highlighted. */
  badge: text("badge").notNull().default(""),
  durationInMonths: integer("duration_in_months").notNull(),
  features: text("features").array().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertPricingPlanSchema = createInsertSchema(pricingPlansTable).omit({
  id: true,
  createdAt: true,
});

export type InsertPricingPlan = z.infer<typeof insertPricingPlanSchema>;
export type PricingPlan = typeof pricingPlansTable.$inferSelect;
