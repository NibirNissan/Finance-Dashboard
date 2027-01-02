import { Router, type IRouter } from "express";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, expensesTable, categoriesTable, usersTable } from "@workspace/db";
import {
  CreateExpenseBody,
  CreateExpenseQueryParams,
  CreateExpenseResponse,
  CreateLiveCaptionsResponse,
  DeleteExpenseParams,
  GetExpenseHistoryQueryParams,
  GetExpenseHistoryResponse,
  GetMonthlySummaryQueryParams,
  GetMonthlySummaryResponse,
  ListExpensesQueryParams,
  ListExpensesResponse,
  ReadSpokenExpensesBody,
  ReadSpokenExpensesResponse,
  UpdateExpenseBody,
  UpdateExpenseParams,
  UpdateExpenseResponse,
} from "@workspace/api-zod";
import { requireAuth } from "../middlewares/auth";
import { changeableBy, familyIsOpen, openBook } from "../lib/books";
import { createCaptionPass } from "../lib/liveCaptions";
import { extractSpokenExpenses, isSpeechAiConfigured } from "../lib/spokenExpenses";

const router: IRouter = Router();

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function monthBounds(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  const endYear = monthNumber === 12 ? year + 1 : year;
  const endMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return {
    start: `${month}-01`,
    end: `${endYear}-${String(endMonth).padStart(2, "0")}-01`,
  };
}

const NO_FAMILY = { error: "You are not in a family" };

/** Names who added an entry, in the family book only. */
function withAdder(
  expense: typeof expensesTable.$inferSelect,
  adder: { id: number; name: string } | null,
) {
  return expense.familyId !== null && adder ? { ...expense, addedBy: { id: adder.id, name: adder.name } } : expense;
}

router.get("/expenses", requireAuth, async (req, res): Promise<void> => {
  const query = ListExpensesQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const book = await openBook(req.localUser!.id, query.data.book);
  if (!book) {
    res.status(404).json(NO_FAMILY);
    return;
  }

  const rows = await db
    .select({ expense: expensesTable, adder: { id: usersTable.id, name: usersTable.name } })
    .from(expensesTable)
    .leftJoin(usersTable, eq(usersTable.id, expensesTable.userId))
    .where(book.entries)
    .orderBy(desc(expensesTable.date), desc(expensesTable.createdAt));

  res.json(ListExpensesResponse.parse(rows.map(({ expense, adder }) => withAdder(expense, adder))));
});

router.post("/expenses", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateExpenseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const query = CreateExpenseQueryParams.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: query.error.message });
    return;
  }
  const book = await openBook(req.localUser!.id, query.data.book);
  if (!book) {
    res.status(404).json(NO_FAMILY);
    return;
  }
  if (book.familyId !== null && !(await familyIsOpen(book.familyId))) {
    res.status(402).json({ error: "The family's plan has ended", code: "upgrade_required", feature: "family" });
    return;
  }

  const [expense] = await db
    .insert(expensesTable)
    .values({
      ...parsed.data,
      userId: req.localUser!.id,
      familyId: book.familyId,
      date: parsed.data.date.toISOString().slice(0, 10),
    })
    .returning();

  res.status(201).json(CreateExpenseResponse.parse(withAdder(expense, req.localUser!)));
});

// Everyone shares one free AI quota, so one person can't use it all up.
const SPEECH_LIMIT = 10;
const SPEECH_WINDOW_MS = 60_000;

function speechLimiter(): (userId: number) => boolean {
  const recent = new Map<number, number[]>();
  return (userId) => {
    const now = Date.now();
    for (const [id, times] of recent) {
      const fresh = times.filter((time) => now - time < SPEECH_WINDOW_MS);
      if (fresh.length > 0) recent.set(id, fresh);
      else recent.delete(id);
    }
    const mine = recent.get(userId) ?? [];
    if (mine.length >= SPEECH_LIMIT) return true;
    recent.set(userId, [...mine, now]);
    return false;
  };
}

const overSpeechLimit = speechLimiter();
const overCaptionLimit = speechLimiter();

/** Only reads what was said. The person checks it, then saves through POST /expenses. */
router.post("/expenses/from-speech", requireAuth, async (req, res): Promise<void> => {
  const parsed = ReadSpokenExpensesBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (!parsed.data.audio && !parsed.data.text?.trim()) {
    res.status(400).json({ error: "Send a recording or text" });
    return;
  }
  if (!isSpeechAiConfigured()) {
    res.status(503).json({ error: "No AI service is set up" });
    return;
  }
  if (overSpeechLimit(req.localUser!.id)) {
    res.status(429).json({ error: "Too many requests. Try again in a minute." });
    return;
  }

  try {
    const reading = await extractSpokenExpenses(parsed.data, (err) =>
      req.log.warn({ err }, "A model could not read spoken expenses"),
    );
    res.json(ReadSpokenExpensesResponse.parse(reading));
  } catch {
    // Each model's failure is already logged
    res.status(502).json({ error: "The AI service failed" });
  }
});

router.post("/expenses/live-captions", requireAuth, async (req, res): Promise<void> => {
  if (!isSpeechAiConfigured()) {
    res.status(503).json({ error: "No AI service is set up" });
    return;
  }
  if (overCaptionLimit(req.localUser!.id)) {
    res.status(429).json({ error: "Too many requests. Try again in a minute." });
    return;
  }
  try {
    res.json(CreateLiveCaptionsResponse.parse(await createCaptionPass()));
  } catch (err) {
    req.log.warn({ err }, "Live captions could not start");
    res.status(502).json({ error: "The AI service failed" });
  }
});

router.patch("/expenses/:id", requireAuth, async (req, res): Promise<void> => {
  const params = UpdateExpenseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const parsed = UpdateExpenseBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const [expense] = await db
    .update(expensesTable)
    .set({
      ...parsed.data,
      date: parsed.data.date.toISOString().slice(0, 10),
    })
    .where(
      and(
        eq(expensesTable.id, params.data.id),
        await changeableBy(req.localUser!.id),
      ),
    )
    .returning();

  if (!expense) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  // A family's owner can change what someone else added, and it stays theirs
  const [adder] = expense.familyId !== null && expense.userId !== null
    ? await db.select({ id: usersTable.id, name: usersTable.name }).from(usersTable).where(eq(usersTable.id, expense.userId))
    : [];
  res.json(UpdateExpenseResponse.parse(withAdder(expense, adder ?? null)));
});

router.delete("/expenses/:id", requireAuth, async (req, res): Promise<void> => {
  const params = DeleteExpenseParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [expense] = await db
    .delete(expensesTable)
    .where(
      and(
        eq(expensesTable.id, params.data.id),
        await changeableBy(req.localUser!.id),
      ),
    )
    .returning({ id: expensesTable.id });

  if (!expense) {
    res.status(404).json({ error: "Expense not found" });
    return;
  }

  res.sendStatus(204);
});

const MAX_HISTORY_MONTHS = 24;

function isValidCalendarMonth(month: string): boolean {
  const [, m] = month.split("-").map(Number);
  return m >= 1 && m <= 12;
}

router.get(
  "/expenses/history",
  requireAuth,
  async (req, res): Promise<void> => {
    const parsedParams = GetExpenseHistoryQueryParams.safeParse(req.query);
    if (!parsedParams.success) {
      res.status(400).json({ error: parsedParams.error.message });
      return;
    }

    const book = await openBook(req.localUser!.id, parsedParams.data.book);
    if (!book) {
      res.status(404).json(NO_FAMILY);
      return;
    }
    const toMonth = parsedParams.data.to ?? currentMonth();
    const fromMonth = (() => {
      if (parsedParams.data.from) return parsedParams.data.from;
      // Default to 5 months ago so we get 6 months total (from..to inclusive)
      const [year, month] = toMonth.split("-").map(Number);
      const d = new Date(year, month - 1 - 5, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    })();

    // Semantic validation: calendar months must be valid (01-12) and ordered
    if (!isValidCalendarMonth(fromMonth)) {
      res.status(400).json({ error: `Invalid month: ${fromMonth}` });
      return;
    }
    if (!isValidCalendarMonth(toMonth)) {
      res.status(400).json({ error: `Invalid month: ${toMonth}` });
      return;
    }
    if (fromMonth > toMonth) {
      res.status(400).json({ error: "'from' must not be after 'to'" });
      return;
    }

    // Build month list first so we can enforce the max range before any DB query
    const months: string[] = [];
    let cursor = fromMonth;
    while (cursor <= toMonth) {
      months.push(cursor);
      if (months.length > MAX_HISTORY_MONTHS) {
        res.status(400).json({ error: `Date range exceeds maximum of ${MAX_HISTORY_MONTHS} months` });
        return;
      }
      const [y, m] = cursor.split("-").map(Number);
      const next = new Date(y, m, 1);
      cursor = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
    }

    const { start } = monthBounds(fromMonth);
    const { end } = monthBounds(toMonth);

    // Get all expenses in the range, grouped by month (YYYY-MM), category, and type
    const rows = await db
      .select({
        month: sql<string>`to_char(${expensesTable.date}, 'YYYY-MM')`,
        category: expensesTable.category,
        type: expensesTable.type,
        total: sql<number>`coalesce(sum(${expensesTable.amount}), 0)`,
        count: sql<number>`count(*)`,
      })
      .from(expensesTable)
      .where(
        and(
          book.entries,
          gte(expensesTable.date, start),
          lt(expensesTable.date, end),
        ),
      )
      .groupBy(
        sql`to_char(${expensesTable.date}, 'YYYY-MM')`,
        expensesTable.category,
        expensesTable.type,
      )
      .orderBy(sql`to_char(${expensesTable.date}, 'YYYY-MM')`);

    // Fetch active categories for zero-filling
    const activeCategories = await db
      .select({ name: categoriesTable.name })
      .from(categoriesTable)
      .where(eq(categoriesTable.isActive, true))
      .orderBy(asc(categoriesTable.sortOrder), asc(categoriesTable.name));
    const knownCategoryNames = activeCategories.map((c) => c.name);

    const summaries = months.map((month) => {
      const monthRows = rows.filter((r) => r.month === month);
      const total = monthRows.reduce((s, r) => s + Number(r.total), 0);
      const transactionCount = monthRows.reduce((s, r) => s + Number(r.count), 0);
      const recurringTotal = monthRows
        .filter((r) => r.type === "recurring")
        .reduce((s, r) => s + Number(r.total), 0);
      const oneTimeTotal = monthRows
        .filter((r) => r.type === "one-time")
        .reduce((s, r) => s + Number(r.total), 0);

      // Category totals
      const categoryMap = new Map<string, number>();
      for (const r of monthRows) {
        categoryMap.set(r.category, (categoryMap.get(r.category) ?? 0) + Number(r.total));
      }
      // Include extra categories not in known list
      const extraNames = [...categoryMap.keys()].filter((c) => !knownCategoryNames.includes(c));
      const allNames = [...knownCategoryNames, ...extraNames];
      const byCategory = allNames.map((category) => ({
        category,
        total: categoryMap.get(category) ?? 0,
      }));

      return { month, total, transactionCount, recurringTotal, oneTimeTotal, byCategory };
    });

    res.json(GetExpenseHistoryResponse.parse(summaries));
  },
);

router.get(
  "/expenses/summary/monthly",
  requireAuth,
  async (req, res): Promise<void> => {
    const parsedParams = GetMonthlySummaryQueryParams.safeParse(req.query);
    if (!parsedParams.success) {
      res.status(400).json({ error: parsedParams.error.message });
      return;
    }

    const book = await openBook(req.localUser!.id, parsedParams.data.book);
    if (!book) {
      res.status(404).json(NO_FAMILY);
      return;
    }
    const month = parsedParams.data.month ?? currentMonth();
    const { start, end } = monthBounds(month);
    const where = and(
      book.entries,
      gte(expensesTable.date, start),
      lt(expensesTable.date, end),
    );

    const [totals] = await db
      .select({
        total: sql<number>`coalesce(sum(${expensesTable.amount}), 0)`,
        transactionCount: sql<number>`count(*)`,
        recurringTotal: sql<number>`coalesce(sum(case when ${expensesTable.type} = 'recurring' then ${expensesTable.amount} else 0 end), 0)`,
        oneTimeTotal: sql<number>`coalesce(sum(case when ${expensesTable.type} = 'one-time' then ${expensesTable.amount} else 0 end), 0)`,
      })
      .from(expensesTable)
      .where(where);

    const categoryRows = await db
      .select({
        category: expensesTable.category,
        total: sql<number>`coalesce(sum(${expensesTable.amount}), 0)`,
      })
      .from(expensesTable)
      .where(where)
      .groupBy(expensesTable.category)
      .orderBy(asc(expensesTable.category));

    // Fetch active categories for zero-filling
    const activeCategories = await db
      .select({ name: categoriesTable.name })
      .from(categoriesTable)
      .where(eq(categoriesTable.isActive, true))
      .orderBy(asc(categoriesTable.sortOrder), asc(categoriesTable.name));

    const knownNames = activeCategories.map((c) => c.name);
    // Include any categories in expenses that may not be in the categories table
    const extraNames = categoryRows
      .map((r) => r.category)
      .filter((c) => !knownNames.includes(c));
    const allNames = [...knownNames, ...extraNames];

    const byCategory = allNames.map((category) => ({
      category,
      total: Number(categoryRows.find((row) => row.category === category)?.total ?? 0),
    }));

    res.json(
      GetMonthlySummaryResponse.parse({
        month,
        total: Number(totals?.total ?? 0),
        transactionCount: Number(totals?.transactionCount ?? 0),
        recurringTotal: Number(totals?.recurringTotal ?? 0),
        oneTimeTotal: Number(totals?.oneTimeTotal ?? 0),
        byCategory,
      }),
    );
  },
);

export default router;
