import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { appliedMutations } from "../../db/schema/sync.ts";
import { appendSyncLog, type SyncEntry } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { conflict } from "../../http/errors.ts";

type PartySync = Omit<SyncEntry, "businessId" | "deviceId">;

export function writePartyResource<S extends z.ZodTypeAny>(
  ctx: RequestContext,
  operation: string,
  id: string,
  request: { mutationId: string },
  schema: S,
  write: (tx: Tx) => Promise<{ response: z.input<S>; events: PartySync[] }>,
): Promise<z.output<S>> {
  const requestHash = mutationRequestHash({ operation, id, request });
  const storedResult = z.object({
    actorId: z.string().uuid(), operation: z.string(), requestHash: z.string(), response: schema,
  }).strict();

  return withTenant(ctx.businessId, async tx => {
    // Definitions, assignment and archive share this lock. Membership changes
    // also take it, so a revoked owner cannot write or replay after revocation.
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx, true);
    const [prior] = await tx.select({ result: appliedMutations.result }).from(appliedMutations)
      .where(and(eq(appliedMutations.businessId, ctx.businessId), eq(appliedMutations.mutationId, request.mutationId)));
    if (prior) {
      const stored = storedResult.safeParse(prior.result);
      if (!stored.success || stored.data.actorId !== ctx.userId ||
          stored.data.operation !== operation || stored.data.requestHash !== requestHash) {
        throw conflict("Mutation ID already used for another actor or request");
      }
      return stored.data.response;
    }

    const result = await write(tx);
    const response = schema.parse(result.response);
    const [record] = await tx.insert(appliedMutations).values({
      businessId: ctx.businessId, mutationId: request.mutationId,
      result: { actorId: ctx.userId, operation, requestHash, response },
    }).onConflictDoNothing({ target: appliedMutations.mutationId }).returning({ id: appliedMutations.mutationId });
    if (!record) throw conflict("Mutation ID is unavailable; use a new ID");
    for (const event of result.events) {
      await appendSyncLog(tx, { ...event, businessId: ctx.businessId, deviceId: ctx.deviceId });
    }
    return response;
  });
}

export function requirePartyVersion(actual: number, expected: number) {
  if (actual !== expected) throw conflict(`Resource changed on the server (version ${actual})`);
}
