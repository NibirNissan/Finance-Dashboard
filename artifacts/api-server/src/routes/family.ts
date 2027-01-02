import { randomBytes } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, asc, count, eq, gt } from "drizzle-orm";
import { db, familiesTable, familyMembersTable, usersTable } from "@workspace/db";
import {
  CreateFamilyBody,
  GetFamilyInviteParams,
  GetFamilyInviteResponse,
  GetFamilyResponse,
  JoinFamilyBody,
  RemoveFamilyMemberParams,
} from "@workspace/api-zod";
import { familyIsOpen, membershipOf } from "../lib/books";
import { requireFeature } from "../lib/features";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

const INVITE_DAYS = 7;
const MAX_MEMBERS = 10;
const NO_INVITE = { inviteCode: null, inviteExpiresAt: null };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function familyOf(userId: number) {
  const membership = await membershipOf(userId);
  if (!membership) return GetFamilyResponse.parse({ family: null });

  const [family] = await db
    .select()
    .from(familiesTable)
    .where(eq(familiesTable.id, membership.familyId));
  const members = await db
    .select({ id: usersTable.id, name: usersTable.name, role: familyMembersTable.role })
    .from(familyMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, familyMembersTable.userId))
    .where(eq(familyMembersTable.familyId, membership.familyId))
    .orderBy(asc(familyMembersTable.joinedAt), asc(usersTable.id));
  const live =
    membership.role === "owner" &&
    family.inviteCode &&
    family.inviteExpiresAt &&
    family.inviteExpiresAt > new Date();

  return GetFamilyResponse.parse({
    family: {
      id: family.id,
      name: family.name,
      role: membership.role,
      members,
      open: await familyIsOpen(family.id),
      invite: live ? { code: family.inviteCode, expiresAt: family.inviteExpiresAt } : undefined,
    },
  });
}

const liveInvite = (code: string) =>
  and(eq(familiesTable.inviteCode, code), gt(familiesTable.inviteExpiresAt, new Date()));

/** False when the person is already in a family. */
async function addMember(tx: Tx, familyId: number, userId: number, role: "owner" | "member"): Promise<boolean> {
  const added = await tx
    .insert(familyMembersTable)
    .values({ familyId, userId, role })
    .onConflictDoNothing()
    .returning({ userId: familyMembersTable.userId });
  if (added.length === 0) return false;
  // Also finishes onboarding for someone who signed up from an invite
  await tx.update(usersTable).set({ accountType: "Family" }).where(eq(usersTable.id, userId));
  return true;
}

router.get("/family", requireAuth, async (req, res): Promise<void> => {
  res.json(await familyOf(req.localUser!.id));
});

router.post("/family", requireAuth, requireFeature("family"), async (req, res): Promise<void> => {
  const parsed = CreateFamilyBody.safeParse(req.body);
  const name = parsed.data?.name.trim();
  if (!name) {
    res.status(400).json({ error: "Give the family a name" });
    return;
  }

  const userId = req.localUser!.id;
  if (await membershipOf(userId)) {
    res.status(409).json({ error: "You are already in a family" });
    return;
  }
  const created = await db.transaction(async (tx) => {
    const [family] = await tx.insert(familiesTable).values({ name }).returning({ id: familiesTable.id });
    if (await addMember(tx, family.id, userId, "owner")) return true;
    // Joined one in the meantime, for example by a double tap
    await tx.delete(familiesTable).where(eq(familiesTable.id, family.id));
    return false;
  });
  if (!created) {
    res.status(409).json({ error: "You are already in a family" });
    return;
  }
  res.status(201).json(await familyOf(userId));
});

router.post("/family/invite", requireAuth, async (req, res): Promise<void> => {
  const userId = req.localUser!.id;
  const membership = await membershipOf(userId);
  if (membership?.role !== "owner") {
    res.status(403).json({ error: "Only the family's owner can invite people" });
    return;
  }
  if (!(await familyIsOpen(membership.familyId))) {
    res.status(402).json({ error: "Renew your plan to invite people", code: "upgrade_required", feature: "family" });
    return;
  }

  await db
    .update(familiesTable)
    .set({
      // Hex, so chat apps never cut the link at a symbol
      inviteCode: randomBytes(12).toString("hex"),
      inviteExpiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000),
    })
    .where(eq(familiesTable.id, membership.familyId));
  res.json(await familyOf(userId));
});

router.get("/family/invites/:code", requireAuth, async (req, res): Promise<void> => {
  const params = GetFamilyInviteParams.safeParse(req.params);
  const [family] = params.success
    ? await db.select().from(familiesTable).where(liveInvite(params.data.code))
    : [];
  if (!family) {
    res.status(404).json({ error: "This invite has ended" });
    return;
  }

  const members = await db
    .select({ name: usersTable.name, role: familyMembersTable.role })
    .from(familyMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, familyMembersTable.userId))
    .where(eq(familyMembersTable.familyId, family.id));
  res.json(
    GetFamilyInviteResponse.parse({
      familyName: family.name,
      invitedBy: members.find((member) => member.role === "owner")?.name ?? family.name,
      memberCount: members.length,
    }),
  );
});

router.post("/family/join", requireAuth, async (req, res): Promise<void> => {
  const parsed = JoinFamilyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const userId = req.localUser!.id;
  const [invited] = await db.select({ id: familiesTable.id }).from(familiesTable).where(liveInvite(parsed.data.code));
  if (invited && !(await familyIsOpen(invited.id))) {
    // Not upgrade_required: it is the owner's plan, not this person's
    res.status(409).json({ error: "This family's plan has ended. Its owner has to renew it first." });
    return;
  }
  const problem = await db.transaction(async (tx) => {
    // Locked, so joining, leaving and removing in one family take turns
    const [family] = await tx
      .select({ id: familiesTable.id })
      .from(familiesTable)
      .where(liveInvite(parsed.data.code))
      .for("update");
    if (!family) return { status: 404, error: "This invite has ended" };
    const [{ members }] = await tx
      .select({ members: count() })
      .from(familyMembersTable)
      .where(eq(familyMembersTable.familyId, family.id));
    if (members >= MAX_MEMBERS) return { status: 409, error: `A family can have up to ${MAX_MEMBERS} people` };
    if (!(await addMember(tx, family.id, userId, "member"))) {
      return { status: 409, error: "You are already in a family" };
    }
    return null;
  });
  if (problem) {
    res.status(problem.status).json({ error: problem.error });
    return;
  }
  res.json(await familyOf(userId));
});

router.post("/family/leave", requireAuth, async (req, res): Promise<void> => {
  const userId = req.localUser!.id;
  const membership = await membershipOf(userId);
  const left = membership && await db.transaction(async (tx) => {
    const { familyId } = membership;
    await tx.select({ id: familiesTable.id }).from(familiesTable).where(eq(familiesTable.id, familyId)).for("update");
    const [gone] = await tx
      .delete(familyMembersTable)
      .where(and(eq(familyMembersTable.userId, userId), eq(familyMembersTable.familyId, familyId)))
      .returning({ role: familyMembersTable.role });
    if (!gone) return false;

    const [next] = await tx
      .select({ userId: familyMembersTable.userId })
      .from(familyMembersTable)
      .where(eq(familyMembersTable.familyId, familyId))
      .orderBy(asc(familyMembersTable.joinedAt), asc(familyMembersTable.userId))
      .limit(1);
    if (!next) {
      // The entries' link to the family empties, which puts them back in the
      // personal book of whoever added each one
      await tx.delete(familiesTable).where(eq(familiesTable.id, familyId));
    } else if (gone.role === "owner") {
      await tx
        .update(familyMembersTable)
        .set({ role: "owner" })
        .where(eq(familyMembersTable.userId, next.userId));
      // The one who left still knows this link
      await tx.update(familiesTable).set(NO_INVITE).where(eq(familiesTable.id, familyId));
    }
    return true;
  });
  if (!left) {
    res.status(404).json({ error: "You are not in a family" });
    return;
  }
  res.sendStatus(204);
});

router.delete("/family/members/:id", requireAuth, async (req, res): Promise<void> => {
  const params = RemoveFamilyMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const userId = req.localUser!.id;
  const membership = await membershipOf(userId);
  if (membership?.role !== "owner") {
    res.status(403).json({ error: "Only the family's owner can remove people" });
    return;
  }

  const { familyId } = membership;
  const removed = await db.transaction(async (tx) => {
    await tx.select({ id: familiesTable.id }).from(familiesTable).where(eq(familiesTable.id, familyId)).for("update");
    const gone = await tx
      .delete(familyMembersTable)
      .where(
        and(
          eq(familyMembersTable.userId, params.data.id),
          eq(familyMembersTable.familyId, familyId),
          // The owner leaves instead, which hands the family on
          eq(familyMembersTable.role, "member"),
        ),
      )
      .returning({ userId: familyMembersTable.userId });
    // Or they could walk straight back in
    if (gone.length > 0) await tx.update(familiesTable).set(NO_INVITE).where(eq(familiesTable.id, familyId));
    return gone.length > 0;
  });
  if (!removed) {
    res.status(404).json({ error: "They are not in your family" });
    return;
  }
  res.json(await familyOf(userId));
});

export default router;
