import { z } from "zod";
import {
  godownIdSchema,
  godownUuidSchema,
  stockBalanceResponseSchema,
  stockWriteResponseSchema,
} from "./inventory.ts";
import { itemBatchSchema } from "./items.ts";
import { calendarDaySchema } from "./payment-preview.ts";

export const itemBatchListQuerySchema = z
  .object({
    itemId: godownUuidSchema,
    search: z.string().trim().max(100).optional(),
    status: z.enum(["active", "expired", "unexpired", "archived", "all"]).default("active"),
  })
  .strict();

export const itemBatchStockSchema = itemBatchSchema.extend({
  totalQtyMilli: stockBalanceResponseSchema.shape.totalQtyMilli,
  balances: stockBalanceResponseSchema.shape.balances,
});

export const itemBatchListResponseSchema = z.object({
  itemId: godownUuidSchema,
  itemVersion: z.number().int().positive(),
  batches: z.array(itemBatchStockSchema),
});

const mutation = z
  .object({
    mutationId: godownUuidSchema,
    itemId: godownUuidSchema,
  })
  .strict();
const dated = mutation.extend({
  date: calendarDaySchema,
  note: z.string().trim().max(1000).default(""),
});
export const itemBatchMutationSchema = z
  .discriminatedUnion("action", [
    mutation.extend({
      action: z.literal("save"),
      baseVersion: z.number().int().positive(),
      batch: itemBatchSchema.omit({ createdAt: true, archivedAt: true }),
    }),
    dated.extend({
      action: z.literal("convert"),
      baseVersion: z.number().int().positive().describe("Version of the untracked item returned by the catalogue."),
      batch: itemBatchSchema.omit({
        createdAt: true, archivedAt: true, openingDate: true, openingAllocations: true,
      }).describe("First batch metadata. The server assigns the conversion date and calculates existing stock by location."),
    }),
    dated.extend({
      action: z.literal("transfer"),
      batchId: godownUuidSchema,
      fromGodownId: godownIdSchema,
      toGodownId: godownIdSchema,
      qtyMilli: z.number().int().safe().positive(),
    }),
    dated.extend({
      action: z.literal("archive"),
      batchId: godownUuidSchema,
      baseVersion: z.number().int().positive(),
      writeOffStock: z.boolean().default(false),
    }),
  ])
  .superRefine((request, ctx) => {
    if (request.action === "transfer" && request.fromGodownId === request.toGodownId)
      ctx.addIssue({ code: "custom", path: ["toGodownId"], message: "Choose different godowns" });
    if (
      request.action === "save" &&
      request.batch.openingAllocations.length &&
      !request.batch.openingDate
    )
      ctx.addIssue({
        code: "custom",
        path: ["batch", "openingDate"],
        message: "Enter the opening stock date",
      });
  });

export const itemBatchMutationResponseSchema = stockWriteResponseSchema.extend({
  batch: itemBatchStockSchema,
  itemVersion: z.number().int().positive(),
});

export type ItemBatchListQuery = z.input<typeof itemBatchListQuerySchema>;
export type ItemBatchMutation = z.input<typeof itemBatchMutationSchema>;
