import { Router, type IRouter } from "express";
import { and, desc, eq } from "drizzle-orm";
import { db, incomesTable } from "@workspace/db";
import {
  CreateIncomeBody,
  CreateIncomeResponse,
  DeleteIncomeParams,
  ListIncomesResponse,
  UpdateIncomeBody,
  UpdateIncomeParams,
  UpdateIncomeResponse,
} from "@workspace/api-zod";
import { requireFeature } from "../lib/features";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

const ownIncome = (id: number, userId: number) =>
  and(eq(incomesTable.id, id), eq(incomesTable.userId, userId));

router.get("/incomes", requireAuth, requireFeature("income"), async (req, res): Promise<void> => {
  const incomes = await db
    .select()
    .from(incomesTable)
    .where(eq(incomesTable.userId, req.localUser!.id))
    .orderBy(desc(incomesTable.date), desc(incomesTable.createdAt));

  res.json(ListIncomesResponse.parse(incomes));
});

router.post("/incomes", requireAuth, requireFeature("income"), async (req, res): Promise<void> => {
  const parsed = CreateIncomeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [income] = await db
    .insert(incomesTable)
    .values({
      ...parsed.data,
      userId: req.localUser!.id,
      date: parsed.data.date.toISOString().slice(0, 10),
    })
    .returning();

  res.status(201).json(CreateIncomeResponse.parse(income));
});

router.patch("/incomes/:id", requireAuth, requireFeature("income"), async (req, res): Promise<void> => {
  const params = UpdateIncomeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const parsed = UpdateIncomeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [income] = await db
    .update(incomesTable)
    .set({ ...parsed.data, date: parsed.data.date.toISOString().slice(0, 10) })
    .where(ownIncome(params.data.id, req.localUser!.id))
    .returning();

  if (!income) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }
  res.json(UpdateIncomeResponse.parse(income));
});

router.delete("/incomes/:id", requireAuth, requireFeature("income"), async (req, res): Promise<void> => {
  const params = DeleteIncomeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [income] = await db
    .delete(incomesTable)
    .where(ownIncome(params.data.id, req.localUser!.id))
    .returning({ id: incomesTable.id });

  if (!income) {
    res.status(404).json({ error: "Payment not found" });
    return;
  }
  res.sendStatus(204);
});

export default router;
