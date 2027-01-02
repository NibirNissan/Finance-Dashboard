import { Router, type IRouter } from "express";
import { z } from "zod";
import { count, desc, eq, ne, and, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db, usersTable, expensesTable, adminLogsTable, paymentRequestsTable, pricingPlansTable } from "@workspace/db";
import { FREE_PLAN, addMonths, planIsActive, renewedExpiry } from "../lib/plans";
import { requireAuth } from "../middlewares/auth";
import { requireAdmin } from "../middlewares/admin";

const router: IRouter = Router();

// ── Helpers ───────────────────────────────────────────────────────────────────

function publicUser(user: typeof usersTable.$inferSelect) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    accountType: user.accountType,
    role: user.role,
    subscriptionPlan: user.subscriptionPlan,
    subscriptionExpiry: user.subscriptionExpiry?.toISOString() ?? null,
    planActive: planIsActive(user),
    lastSeenAt: user.lastSeenAt?.toISOString() ?? null,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
}

async function insertLog(adminId: number, actionType: string, description: string) {
  await db.insert(adminLogsTable).values({ adminId, actionType, description });
}

// ── Stats ─────────────────────────────────────────────────────────────────────

const DAY_MS = 24 * 60 * 60 * 1000;
const MONTHS_SHOWN = 12;

router.get("/admin/stats", requireAuth, requireAdmin, async (_req, res): Promise<void> => {
  const now = new Date();
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const paying = and(ne(usersTable.subscriptionPlan, FREE_PLAN), gt(usersTable.subscriptionExpiry, now));
  const countWhere = (condition: SQL | undefined) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
  // Months as they are in Bangladesh, whatever the server's clock is set to
  const monthIn = (column: SQL | AnyPgColumn) => sql<string>`to_char(${column} at time zone 'Asia/Dhaka', 'YYYY-MM')`;
  const paidAt = sql`coalesce(${paymentRequestsTable.reviewedAt}, ${paymentRequestsTable.createdAt})`;

  const [[people], byPlan, signups, revenue, [{ pending }]] = await Promise.all([
    db
      .select({
        total: count(),
        newThisMonth: countWhere(gt(usersTable.createdAt, daysAgo(30))),
        activeToday: countWhere(gt(usersTable.lastSeenAt, daysAgo(1))),
        activeWeek: countWhere(gt(usersTable.lastSeenAt, daysAgo(7))),
        activeMonth: countWhere(gt(usersTable.lastSeenAt, daysAgo(30))),
        paying: countWhere(paying),
        expiringSoon: countWhere(and(paying, lt(usersTable.subscriptionExpiry, daysAgo(-7)))),
      })
      .from(usersTable),
    db
      .select({ slug: usersTable.subscriptionPlan, people: count() })
      .from(usersTable)
      .where(paying)
      .groupBy(usersTable.subscriptionPlan),
    db.select({ month: monthIn(usersTable.createdAt), people: count() }).from(usersTable).groupBy(sql`1`),
    db
      .select({
        month: monthIn(paidAt),
        taka: sql<number>`sum(${paymentRequestsTable.amount})`.mapWith(Number),
        payments: count(),
      })
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.status, "approved"))
      .groupBy(sql`1`),
    db.select({ pending: count() }).from(paymentRequestsTable).where(eq(paymentRequestsTable.status, "pending")),
  ]);

  const thisMonth = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const months = Array.from({ length: MONTHS_SHOWN }, (_, index) => {
    const month = new Date(Date.UTC(thisMonth.getUTCFullYear(), thisMonth.getUTCMonth() - MONTHS_SHOWN + 1 + index, 1))
      .toISOString()
      .slice(0, 7);
    return {
      month,
      revenue: revenue.find((row) => row.month === month)?.taka ?? 0,
      signups: signups.find((row) => row.month === month)?.people ?? 0,
    };
  });

  res.json({
    people,
    byPlan,
    pendingPayments: pending,
    totalRevenue: revenue.reduce((sum, row) => sum + row.taka, 0),
    paymentCount: revenue.reduce((sum, row) => sum + row.payments, 0),
    months,
  });
});

// ── Users ─────────────────────────────────────────────────────────────────────

router.get("/admin/users", requireAuth, requireAdmin, async (_req, res): Promise<void> => {
  const [users, entries, paid] = await Promise.all([
    db.select().from(usersTable).orderBy(desc(usersTable.createdAt)),
    db.select({ userId: expensesTable.userId, entries: count() }).from(expensesTable).groupBy(expensesTable.userId),
    db
      .select({ userId: paymentRequestsTable.userId, taka: sql<number>`sum(${paymentRequestsTable.amount})`.mapWith(Number) })
      .from(paymentRequestsTable)
      .where(eq(paymentRequestsTable.status, "approved"))
      .groupBy(paymentRequestsTable.userId),
  ]);
  const entriesOf = new Map(entries.map((row) => [row.userId, row.entries]));
  const paidBy = new Map(paid.map((row) => [row.userId, row.taka]));

  res.json(users.map((user) => ({
    ...publicUser(user),
    expenseCount: entriesOf.get(user.id) ?? 0,
    totalPaid: paidBy.get(user.id) ?? 0,
  })));
});

router.post(
  "/admin/user/:id/toggle-status",
  requireAuth,
  requireAdmin,
  async (req, res): Promise<void> => {
    const id = parseInt(String(req.params.id), 10);
    if (isNaN(id)) { res.status(400).json({ error: "Invalid user ID" }); return; }

    const [existing] = await db
      .select({ status: usersTable.status, name: usersTable.name })
      .from(usersTable)
      .where(eq(usersTable.id, id))
      .limit(1);

    if (!existing) { res.status(404).json({ error: "User not found" }); return; }

    const newStatus = existing.status === "active" ? "suspended" : "active";
    const [user] = await db
      .update(usersTable)
      .set({ status: newStatus })
      .where(eq(usersTable.id, id))
      .returning();

    // Activity log
    const actionType = newStatus === "suspended" ? "suspend_user" : "unban_user";
    const verb = newStatus === "suspended" ? "Suspended" : "Unbanned";
    await insertLog(
      req.localUser!.id,
      actionType,
      `${verb} user "${existing.name}" (id: ${id})`,
    );

    res.json(publicUser(user));
  },
);

const PlanChangeBody = z.union([
  z.object({ plan: z.literal(FREE_PLAN) }),
  z.object({ plan: z.string().min(1).max(40), expiry: z.coerce.date() }),
]);

// Gives, extends or ends a plan by hand. No payment is recorded, so revenue stays as it is.
router.put("/admin/user/:id/plan", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid user ID" }); return; }
  const parsed = PlanChangeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Pick a plan and the day it ends" }); return; }

  const { plan } = parsed.data;
  const expiry = "expiry" in parsed.data ? parsed.data.expiry : null;
  if (expiry) {
    const [known] = await db.select({ id: pricingPlansTable.id }).from(pricingPlansTable).where(eq(pricingPlansTable.slug, plan)).limit(1);
    if (!known) { res.status(404).json({ error: "Plan not found" }); return; }
  }

  const [user] = await db
    .update(usersTable)
    .set({ subscriptionPlan: plan, subscriptionExpiry: expiry })
    .where(eq(usersTable.id, id))
    .returning();
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  await insertLog(
    req.localUser!.id,
    "change_plan",
    `Set "${user.name}" to ${plan}${expiry ? ` until ${expiry.toISOString().slice(0, 10)}` : ""}`,
  );
  res.json(publicUser(user));
});

// ── Activity Logs ─────────────────────────────────────────────────────────────

router.get("/admin/logs", requireAuth, requireAdmin, async (_req, res): Promise<void> => {
  const logs = await db
    .select()
    .from(adminLogsTable)
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(500);

  res.json(
    logs.map((l) => ({
      id: l.id,
      adminId: l.adminId,
      actionType: l.actionType,
      description: l.description,
      createdAt: l.createdAt.toISOString(),
    })),
  );
});

// ── Payment Verification ──────────────────────────────────────────────────────

router.get("/admin/payments", requireAuth, requireAdmin, async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: paymentRequestsTable.id,
      userId: paymentRequestsTable.userId,
      planId: paymentRequestsTable.planId,
      amount: paymentRequestsTable.amount,
      reviewNote: paymentRequestsTable.reviewNote,
      paymentMethod: paymentRequestsTable.paymentMethod,
      senderNumber: paymentRequestsTable.senderNumber,
      trxId: paymentRequestsTable.trxId,
      status: paymentRequestsTable.status,
      createdAt: paymentRequestsTable.createdAt,
      userName: usersTable.name,
      userEmail: usersTable.email,
      planName: pricingPlansTable.planName,
      planSlug: pricingPlansTable.slug,
      durationInMonths: pricingPlansTable.durationInMonths,
    })
    .from(paymentRequestsTable)
    .leftJoin(usersTable, eq(paymentRequestsTable.userId, usersTable.id))
    .leftJoin(pricingPlansTable, eq(paymentRequestsTable.planId, pricingPlansTable.id))
    .orderBy(desc(paymentRequestsTable.createdAt))
    .limit(500);

  res.json(rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })));
});

// Also takes a payment that was rejected by mistake: its transaction ID can't be sent again
router.post("/admin/payments/:id/approve", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }

  const approved = await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(paymentRequestsTable)
      .set({ status: "approved", reviewNote: "", reviewedBy: req.localUser!.id, reviewedAt: new Date() })
      .where(and(eq(paymentRequestsTable.id, id), inArray(paymentRequestsTable.status, ["pending", "rejected"])))
      .returning();
    if (!payment) return null;

    const [plan] = await tx.select().from(pricingPlansTable).where(eq(pricingPlansTable.id, payment.planId));
    // Locked, so two payments approved at once both add their time
    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, payment.userId)).for("update");
    await tx
      .update(usersTable)
      .set({ subscriptionPlan: plan.slug, subscriptionExpiry: renewedExpiry(user, plan.durationInMonths) })
      .where(eq(usersTable.id, user.id));
    return { payment, plan, user };
  });

  if (!approved) { res.status(409).json({ error: "This payment is already approved, or no longer exists" }); return; }

  const { payment, plan, user } = approved;
  await insertLog(req.localUser!.id, "approve_payment", `Approved ৳${payment.amount} from "${user.name}" (TrxID ${payment.trxId}) for ${plan.planName}`);
  res.json({ ok: true });
});

const RejectBody = z.object({ note: z.string().trim().max(200).default("") });

// Also takes an approved payment back, along with the time it gave
router.post("/admin/payments/:id/reject", requireAuth, requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (isNaN(id)) { res.status(400).json({ error: "Invalid ID" }); return; }
  const parsed = RejectBody.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ error: "The reason is too long" }); return; }

  const rejected = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(paymentRequestsTable).where(eq(paymentRequestsTable.id, id)).for("update");
    if (!before || before.status === "rejected") return null;
    await tx
      .update(paymentRequestsTable)
      .set({ status: "rejected", reviewNote: parsed.data.note, reviewedBy: req.localUser!.id, reviewedAt: new Date() })
      .where(eq(paymentRequestsTable.id, id));

    const [user] = await tx.select().from(usersTable).where(eq(usersTable.id, before.userId)).for("update");
    if (before.status === "approved" && user.subscriptionExpiry) {
      const [plan] = await tx.select().from(pricingPlansTable).where(eq(pricingPlansTable.id, before.planId));
      const expiry = addMonths(user.subscriptionExpiry, -plan.durationInMonths);
      const stillPaid = expiry > new Date();
      await tx
        .update(usersTable)
        .set(stillPaid ? { subscriptionExpiry: expiry } : { subscriptionPlan: FREE_PLAN, subscriptionExpiry: null })
        .where(eq(usersTable.id, user.id));
    }
    return { before, user };
  });

  if (!rejected) { res.status(409).json({ error: "This payment is already rejected, or no longer exists" }); return; }

  const { before, user } = rejected;
  const verb = before.status === "approved" ? "Took back" : "Rejected";
  await insertLog(req.localUser!.id, "reject_payment", `${verb} ৳${before.amount} from "${user.name}" (TrxID ${before.trxId})${parsed.data.note ? `: ${parsed.data.note}` : ""}`);
  res.json({ ok: true });
});

// ── Orphan cleanup ────────────────────────────────────────────────────────────

router.post(
  "/admin/expenses/purge-orphaned",
  requireAuth,
  requireAdmin,
  async (_req, res): Promise<void> => {
    const deleted = await db
      .delete(expensesTable)
      .where(isNull(expensesTable.userId))
      .returning({ id: expensesTable.id });

    res.json({ deleted: deleted.length, ids: deleted.map((r) => r.id) });
  },
);

export default router;
