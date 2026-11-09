import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "./client.ts";
import { mutationRequestHash } from "./mutations.ts";
import { lockManagedBusiness, requireCurrentMember } from "./queries/manage-users.ts";
import { appliedMutations } from "./schema/sync.ts";
import { appendSyncLog, type SyncEntry } from "./sync.ts";
import { withTenant } from "./tenant.ts";
import type { RequestContext } from "../http/context.ts";
import { conflict } from "../http/errors.ts";

type ResourceSync = Omit<SyncEntry, "businessId" | "deviceId">;

export function writeTenantResource<S extends z.ZodTypeAny>(
  ctx: RequestContext,
  operation: string,
  id: string,
  request: { mutationId: string },
  schema: S,
  write: (tx: Tx) => Promise<{ response: z.input<S>; events: ResourceSync[] }>,
): Promise<z.output<S>> {
  const requestHash = mutationRequestHash({ operation, id, request });
  const storedResult = z.object({
    actorId: z.string().uuid(), operation: z.string(), requestHash: z.string(), response: schema,
  }).strict();

  return withTenant(ctx.businessId, async tx => {
    // Resource mutations share this lock. Membership changes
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
