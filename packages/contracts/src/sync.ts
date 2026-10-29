import { z } from "zod";

export const MAX_PULL = 500;
export const pullQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().positive().max(MAX_PULL).default(MAX_PULL),
});
// Entity/payload stay extensible until each entity has its own versioned contract.
export const syncOperationSchema = z.enum(["create", "update", "delete"]);
export type SyncOperation = z.infer<typeof syncOperationSchema>;
export const syncChangeSchema = z.object({
  businessId: z.string().uuid(), seq: z.number().int(), entity: z.string(), entityId: z.string().uuid(),
  op: syncOperationSchema, version: z.number().int(), payload: z.unknown(),
  deviceId: z.string().uuid().nullable(), createdAt: z.string().datetime({ offset: true }),
});
export const pullResponseSchema = z.object({
  changes: z.array(syncChangeSchema), nextSeq: z.number().int(), hasMore: z.boolean(),
});
export type PullResult = z.infer<typeof pullResponseSchema>;
