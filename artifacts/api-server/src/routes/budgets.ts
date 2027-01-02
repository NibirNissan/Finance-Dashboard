import { Router, type IRouter } from "express";
import { asc, eq, sql } from "drizzle-orm";
import { budgetsTable, db } from "@workspace/db";
import { ListBudgetsResponse, ReplaceBudgetsBody, ReplaceBudgetsResponse } from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

const budgetsOf = (userId: number) =>
  db
    .select({ category: budgetsTable.category, amount: budgetsTable.amount })
    .from(budgetsTable)
    .where(eq(budgetsTable.userId, userId))
    .orderBy(asc(budgetsTable.category));

router.get("/budgets", requireAuth, async (req, res): Promise<void> => {
  res.json(ListBudgetsResponse.parse(await budgetsOf(req.localUser!.id)));
});

/** Takes every limit at once; a category left out has no limit any more. */
router.put("/budgets", requireAuth, async (req, res): Promise<void> => {
  const parsed = ReplaceBudgetsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = req.localUser!.id;
  // One row per category, or the insert below would touch the same row twice
  const amounts = new Map(parsed.data.map(({ category, amount }) => [category, amount]));
  const rows = [...amounts].map(([category, amount]) => ({ userId, category, amount }));
  await db.transaction(async (tx) => {
    await tx.delete(budgetsTable).where(eq(budgetsTable.userId, userId));
    if (rows.length === 0) return;
    await tx
      .insert(budgetsTable)
      .values(rows)
      // Two saves at the same moment: the later one wins
      .onConflictDoUpdate({
        target: [budgetsTable.userId, budgetsTable.category],
        set: { amount: sql`excluded.amount` },
      });
  });

  res.json(ReplaceBudgetsResponse.parse(await budgetsOf(userId)));
});

export default router;
