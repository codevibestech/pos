import { z } from "zod";
import { localRecordSchema, localSaveSchema, localLedgerFactSchema } from "./local-storage.ts";
import { stockMovementSchema } from "./inventory.ts";

/** Trusted adapter snapshot. Never accept this as a renderer write request. */
export const localWorkspaceDataSchema = z
  .object({
    records: z.array(localRecordSchema),
    stock: z.array(stockMovementSchema),
    ledger: z.array(localLedgerFactSchema),
    commands: z.array(
      z
        .object({
          save: localSaveSchema,
          status: z.enum(["pending", "accepted", "conflict", "rejected"]),
          reconciled: z.boolean(),
          resolutionId: z.string().uuid().nullable().optional(),
          receipt: z.unknown().optional(),
        })
        .strict(),
    ),
  })
  .strict();
export type LocalWorkspaceData = z.infer<typeof localWorkspaceDataSchema>;
