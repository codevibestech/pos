import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { businesses } from "../../db/schema/businesses.ts";
import { appliedMutations, syncCounters, syncLog } from "../../db/schema/sync.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import { businessProfile } from "./businesses.profile.ts";
import { businessProfileResponseSchema, businessRegistrationIssue, MAX_PROFILE_VERSION, type PatchBusinessInput } from "@pos/contracts";

const operation = "business-profile.patch.v1";
const storedMutationSchema = z.object({
  operation: z.literal(operation), actorId: z.string().uuid(), requestHash: z.string(),
  response: businessProfileResponseSchema,
}).strict();

/** JSON object key order is irrelevant; replacement-array order is significant. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, entry]) => [key, canonical(entry)]));
  }
  return value;
}

export function getBusinessProfile(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => {
    const [row] = await tx.select().from(businesses)
      .where(and(eq(businesses.id, ctx.businessId), isNull(businesses.deletedAt)));
    if (!row) throw notFound("Business not found");
    return { business: businessProfile(row) };
  });
}

export function patchBusinessProfile(ctx: RequestContext, input: PatchBusinessInput) {
  if (ctx.role !== "owner") throw new AppError(403, "forbidden", "Requires role: owner");
  const requestHash = createHash("sha256").update(JSON.stringify(canonical({
    operation, baseVersion: input.baseVersion, changes: input.changes,
  }))).digest("hex");

  return withTenant(ctx.businessId, async (tx) => {
    // Serializes version checks and same-business mutation retries. Re-read
    // mutation state after this lock so concurrent retries see the committed result.
    const [current] = await tx.select().from(businesses)
      .where(and(eq(businesses.id, ctx.businessId), isNull(businesses.deletedAt))).for("update");
    if (!current) throw notFound("Business not found");
    const [existing] = await tx.select().from(appliedMutations)
      .where(and(eq(appliedMutations.mutationId, input.mutationId), eq(appliedMutations.businessId, ctx.businessId)));
    if (existing) {
      const stored = storedMutationSchema.safeParse(existing.result);
      if (!stored.success || stored.data.actorId !== ctx.userId || stored.data.requestHash !== requestHash ||
          stored.data.response.business.id !== ctx.businessId) {
        throw conflict("Mutation ID already used for another actor or request");
      }
      return stored.data.response;
    }
    if (current.version !== input.baseVersion || current.version >= MAX_PROFILE_VERSION) {
      throw conflict(`Business changed on the server (version ${current.version})`);
    }
    const registrationIssue = businessRegistrationIssue({
      gstRegistered: input.changes.gstRegistered === undefined ? current.gstRegistered : input.changes.gstRegistered,
      gstin: input.changes.gstin === undefined ? current.gstin : input.changes.gstin,
    });
    if (registrationIssue) throw badRequest(registrationIssue);
    const [updated] = await tx.update(businesses).set({
      ...input.changes, version: current.version + 1, updatedAt: new Date(), updatedByUserId: ctx.userId,
    }).where(and(eq(businesses.id, ctx.businessId), eq(businesses.version, input.baseVersion))).returning();
    if (!updated) throw conflict("Business changed while updating");
    const response = { business: businessProfile(updated) };

    // The legacy table has a global mutation UUID primary key. A collision
    // hidden by another tenant's RLS becomes a generic conflict, never a replay.
    const [recorded] = await tx.insert(appliedMutations).values({
      mutationId: input.mutationId, businessId: ctx.businessId,
      result: { operation, actorId: ctx.userId, requestHash, response },
    }).onConflictDoNothing({ target: appliedMutations.mutationId }).returning({ id: appliedMutations.mutationId });
    if (!recorded) throw conflict("Mutation ID is unavailable; use a new ID");
    await appendSyncLog(tx, {
      businessId: ctx.businessId, entity: "business", entityId: updated.id, op: "update",
      version: updated.version, payload: response.business, deviceId: ctx.deviceId,
    });
    return response;
  });
}

/** Operator backfill with an explicit tenant ID; never disables or bypasses RLS. */
export function publishLegacyBusinessProfile(businessId: string) {
  return withTenant(businessId, async (tx) => {
    const [row] = await tx.select().from(businesses)
      .where(and(eq(businesses.id, businessId), isNull(businesses.deletedAt))).for("update");
    if (!row) throw notFound("Business not found");
    const [published] = await tx.select({ seq: syncLog.seq }).from(syncLog)
      .where(and(eq(syncLog.entity, "business"), eq(syncLog.entityId, businessId))).limit(1);
    if (published) return { published: false };
    await tx.insert(syncCounters).values({ businessId }).onConflictDoNothing();
    await appendSyncLog(tx, {
      businessId, entity: "business", entityId: row.id, op: "create",
      version: row.version, payload: businessProfile(row),
    });
    return { published: true };
  });
}
