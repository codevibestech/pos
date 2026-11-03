import { and, eq, isNull } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { memberships, users } from "../schema/auth.ts";
import { businesses } from "../schema/businesses.ts";
import { AppError, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";

/** Memberships are system auth data: every lookup explicitly names both keys. */
export async function activeMembership(tx: Tx, businessId: string, userId: string) {
  const [row] = await tx.select().from(memberships).where(and(
    eq(memberships.businessId, businessId), eq(memberships.userId, userId), isNull(memberships.revokedAt),
  ));
  return row;
}
export async function requireCurrentMember(tx: Tx, ctx: RequestContext, owner = false) {
  const member = await activeMembership(tx, ctx.businessId, ctx.userId);
  if (!member || (owner && member.role !== "owner")) throw new AppError(403, "forbidden", owner ? "Requires current owner membership" : "Business membership is revoked");
  return member;
}
export async function lockManagedBusiness(tx: Tx, businessId: string, lock = true) {
  const query = tx.select({ id: businesses.id }).from(businesses)
    .where(and(eq(businesses.id, businessId), isNull(businesses.deletedAt)));
  const [row] = await (lock ? query.for("update") : query);
  if (!row) throw notFound("Business not found");
}
export async function memberWithIdentity(tx: Tx, businessId: string, id: string) {
  const [row] = await tx.select({ member: memberships, phone: users.phone, name: users.name }).from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.id, id)));
  if (!row) throw notFound("Member not found");
  return row;
}
