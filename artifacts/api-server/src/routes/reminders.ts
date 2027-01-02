import { Router, type IRouter } from "express";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db, pushSubscriptionsTable } from "@workspace/db";
import { isPushEndpoint } from "../lib/dueBills";
import { pushKeys, sendPush } from "../lib/push";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

const Endpoint = z.string().max(2000).refine(isPushEndpoint, "Not a push service address");

// Sizes are fixed by the Web Push standard: a 65-byte key and a 16-byte secret
const SubscribeBody = z.object({
  endpoint: Endpoint,
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}(==)?$/),
  }),
});

const UnsubscribeBody = z.object({ endpoint: Endpoint });

// What a browser needs to subscribe, and which devices of this person already have
router.get("/reminders", requireAuth, async (req, res): Promise<void> => {
  const [{ publicKey }, devices] = await Promise.all([
    pushKeys(),
    db
      .select({ endpoint: pushSubscriptionsTable.endpoint })
      .from(pushSubscriptionsTable)
      .where(eq(pushSubscriptionsTable.userId, req.localUser!.id)),
  ]);
  res.json({ publicKey, endpoints: devices.map(({ endpoint }) => endpoint) });
});

router.post("/reminders/devices", requireAuth, async (req, res): Promise<void> => {
  const parsed = SubscribeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { endpoint, keys } = parsed.data;
  const owner = { userId: req.localUser!.id, ...keys };
  // A shared phone belongs to whoever turned reminders on last
  const [device] = await db
    .insert(pushSubscriptionsTable)
    .values({ endpoint, ...owner })
    .onConflictDoUpdate({
      target: pushSubscriptionsTable.endpoint,
      set: { ...owner, lastCheckedOn: null },
    })
    .returning();

  // Shows right away that notifications get through on this device
  const outcome = await sendPush(device, {
    title: "Bill reminders are on",
    body: "We’ll tell you at 9 AM when a monthly bill isn’t added yet.",
    path: "recurring",
  });
  if (outcome === "gone" || outcome === "failed") {
    await db.delete(pushSubscriptionsTable).where(eq(pushSubscriptionsTable.id, device.id));
    res.status(502).json({ error: "The push service refused this device" });
    return;
  }
  res.sendStatus(204);
});

router.delete("/reminders/devices", requireAuth, async (req, res): Promise<void> => {
  const parsed = UnsubscribeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  await db
    .delete(pushSubscriptionsTable)
    .where(
      and(
        eq(pushSubscriptionsTable.endpoint, parsed.data.endpoint),
        eq(pushSubscriptionsTable.userId, req.localUser!.id),
      ),
    );
  res.sendStatus(204);
});

export default router;
