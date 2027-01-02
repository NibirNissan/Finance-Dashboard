import { and, eq, isNull, or } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { db, expensesTable, familyMembersTable, usersTable } from "@workspace/db";
import type { Book } from "@workspace/api-zod";
import { hasFeature } from "./features";

export interface Membership {
  familyId: number;
  role: "owner" | "member";
}

export async function membershipOf(userId: number): Promise<Membership | null> {
  const [membership] = await db
    .select({ familyId: familyMembersTable.familyId, role: familyMembersTable.role })
    .from(familyMembersTable)
    .where(eq(familyMembersTable.userId, userId))
    .limit(1);
  return membership ?? null;
}

/**
 * One paid plan, the owner's, covers the whole family. Without it the book can
 * be read but not changed, until it is renewed.
 */
export async function familyIsOpen(familyId: number): Promise<boolean> {
  const [owner] = await db
    .select({
      role: usersTable.role,
      subscriptionPlan: usersTable.subscriptionPlan,
      subscriptionExpiry: usersTable.subscriptionExpiry,
    })
    .from(familyMembersTable)
    .innerJoin(usersTable, eq(usersTable.id, familyMembersTable.userId))
    .where(and(eq(familyMembersTable.familyId, familyId), eq(familyMembersTable.role, "owner")))
    .limit(1);
  return !!owner && hasFeature(owner, "family");
}

/** Which entries a book holds, and the family new ones belong to. */
export interface OpenBook {
  entries: SQL;
  familyId: number | null;
}

/** Null when the family book is asked for by someone who is not in a family. */
export async function openBook(userId: number, book: Book = "personal"): Promise<OpenBook | null> {
  if (book === "personal") {
    return {
      entries: and(eq(expensesTable.userId, userId), isNull(expensesTable.familyId))!,
      familyId: null,
    };
  }
  const membership = await membershipOf(userId);
  if (!membership) return null;
  return { entries: eq(expensesTable.familyId, membership.familyId), familyId: membership.familyId };
}

/**
 * People change what they added themselves; a family's owner can change all of
 * its entries. Someone who left can no longer change what stayed behind, and
 * nobody can while the family has no paid plan.
 */
export async function changeableBy(userId: number): Promise<SQL> {
  const own = eq(expensesTable.userId, userId);
  const personal = and(own, isNull(expensesTable.familyId))!;
  const membership = await membershipOf(userId);
  if (!membership || !(await familyIsOpen(membership.familyId))) return personal;
  const shared = eq(expensesTable.familyId, membership.familyId);
  return or(personal, membership.role === "owner" ? shared : and(own, shared))!;
}
