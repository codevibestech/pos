import { z } from "zod";
import { uuidSchema } from "./primitives.ts";
import { localWorkspaceScopeSchema, localSaveSchema, localRecordSchema } from "./local-storage.ts";
import { commandReceiptSchema } from "./workspace-upload.ts";

export const resolutionMemberSchema = z
  .object({ mutationId: uuidSchema, replacementId: uuidSchema.nullable() })
  .strict();
export const resolutionDecisionSchema = z
  .object({
    id: uuidSchema,
    scope: localWorkspaceScopeSchema,
    deviceId: uuidSchema,
    rootId: uuidSchema,
    action: z.enum(["discard", "replace"]),
    decidedAt: z.string().datetime(),
    members: z.array(resolutionMemberSchema).min(1),
  })
  .strict();
export type ResolutionDecision = z.infer<typeof resolutionDecisionSchema>;
export const localChangeStateSchema = z.enum([
  "pending",
  "blocked",
  "conflict",
  "rejected",
  "accepted",
  "synchronized",
  "resolved",
]);
export const localChangeSummarySchema = z
  .object({
    mutationId: uuidSchema,
    operation: localSaveSchema.shape.command.innerType().shape.operation,
    resourceId: uuidSchema,
    label: z.string(),
    status: localChangeStateSchema,
    message: z.string(),
    stockCount: z.number().int().nonnegative(),
    ledgerCount: z.number().int().nonnegative(),
    resolutionId: uuidSchema.nullable(),
  })
  .strict();
export const localChangePageSchema = z
  .object({
    changes: z.array(localChangeSummarySchema),
    page: z.number().int().positive(),
    perPage: z.number().int().positive(),
    totalCount: z.number().int().nonnegative(),
  })
  .strict();
export const changeInspectionSchema = z
  .object({
    change: localChangeSummarySchema,
    original: localSaveSchema,
    receipt: commandReceiptSchema.nullable(),
    affected: z.array(localChangeSummarySchema),
    confirmed: z.array(localRecordSchema),
    originals: z.array(localSaveSchema),
    blockers: z.array(localChangeSummarySchema).default([]),
    decision: resolutionDecisionSchema.nullable(),
  })
  .strict();
export const resolutionPreviewSchema = z
  .object({
    id: uuidSchema,
    rootId: uuidSchema,
    action: z.enum(["discard", "replace"]),
    expiresAt: z.string().datetime(),
    affected: z.array(localChangeSummarySchema),
    replacements: z.array(localSaveSchema),
    confirmed: z.array(localRecordSchema),
    members: z.array(resolutionMemberSchema),
  })
  .strict();
export type ResolutionPreview = z.infer<typeof resolutionPreviewSchema>;
export type ChangeInspection = z.infer<typeof changeInspectionSchema>;
export const resolutionAuditSchema = z
  .object({
    decision: resolutionDecisionSchema,
    preview: resolutionPreviewSchema,
    basedOn: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export const conflictRequestSchema = z.discriminatedUnion("operation", [
  z
    .object({
      operation: z.literal("list"),
      scope: localWorkspaceScopeSchema,
      page: z.number().int().positive().default(1),
      perPage: z.number().int().min(1).max(50).default(20),
      filter: z.enum(["attention", "all", "resolved"]).default("attention"),
    })
    .strict(),
  z
    .object({
      operation: z.literal("inspect"),
      scope: localWorkspaceScopeSchema,
      mutationId: uuidSchema,
    })
    .strict(),
  z
    .object({
      operation: z.literal("preview"),
      scope: localWorkspaceScopeSchema,
      mutationId: uuidSchema,
      action: z.enum(["discard", "replace"]),
      payload: z.unknown().optional(),
      corrections: z
        .array(z.object({ mutationId: uuidSchema, payload: z.unknown() }).strict())
        .optional(),
      newRecords: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      operation: z.literal("apply"),
      scope: localWorkspaceScopeSchema,
      reviewId: uuidSchema,
    })
    .strict(),
  z.object({ operation: z.literal("refresh"), scope: localWorkspaceScopeSchema }).strict(),
]);
export type ConflictRequest = z.infer<typeof conflictRequestSchema>;
export const conflictResultSchema = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      value: z.union([
        localChangePageSchema,
        changeInspectionSchema,
        resolutionPreviewSchema,
        resolutionDecisionSchema,
        z.object({ refreshed: z.literal(true) }).strict(),
      ]),
    })
    .strict(),
  z.object({ ok: z.literal(false), message: z.string() }).strict(),
]);
export type ConflictResult = z.infer<typeof conflictResultSchema>;
