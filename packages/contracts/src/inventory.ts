import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";
import { uuidSchema } from "./primitives.ts";

export const MAIN_GODOWN = "main";
export const godownUuidSchema = uuidSchema.transform((id) => id.toLowerCase());
export const godownIdSchema = z.union([z.literal(MAIN_GODOWN), godownUuidSchema]);
const name = z.string().trim().min(1).max(120);
const address = z.string().trim().max(500).nullable();
const version = z.number().int().positive().max(2147483647);
const mutation = z.object({ mutationId: godownUuidSchema }).strict();

export const createGodownSchema = mutation.extend({ id: godownUuidSchema.optional(), name, address: address.default(null) });
export const patchGodownSchema = mutation
  .extend({
    baseVersion: version,
    name: name.optional(),
    address: address.optional(),
    archived: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.address !== undefined || value.archived !== undefined,
    "Provide a change",
  );
export const godownSchema = z.object({
  id: godownIdSchema,
  name,
  address,
  version,
  archived: z.boolean(),
});
export const godownResponseSchema = z.object({ godown: godownSchema });
export const godownsResponseSchema = z.object({ godowns: z.array(godownSchema) });

const stockWrite = mutation.extend({
  date: calendarDaySchema,
  note: z.string().trim().max(1000).default(""),
});
const quantity = z.number().int().safe();
const stockTarget = stockWrite.extend({ itemId: godownUuidSchema, godownId: godownIdSchema });
export const openingStockSchema = stockTarget.extend({ qtyMilli: quantity.positive() });
export const adjustStockSchema = stockTarget.extend({
  qtyMilli: quantity.refine((qty) => qty !== 0, "Quantity must be nonzero"),
});
export const transferStockSchema = stockWrite
  .extend({
    fromGodownId: godownIdSchema,
    toGodownId: godownIdSchema,
    lines: z
      .array(
        z
          .object({
            itemId: godownUuidSchema,
            qtyMilli: quantity.positive(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .refine((value) => value.fromGodownId !== value.toGodownId, "Choose different godowns")
  .refine(
    (value) => new Set(value.lines.map((line) => line.itemId)).size === value.lines.length,
    "Items must be unique",
  );

export const stockMovementSchema = z.object({
  id: godownUuidSchema,
  itemId: godownUuidSchema,
  godownId: godownIdSchema,
  batchId: godownUuidSchema.nullable().optional(),
  serialId: godownUuidSchema.nullable().optional(),
  qtyMilli: quantity,
  reason: z.string(),
  refId: godownUuidSchema.nullable(),
  date: calendarDaySchema,
  note: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export const stockWriteResponseSchema = z.object({ movements: z.array(stockMovementSchema) });
export const stockBalanceQuerySchema = z
  .object({ itemId: godownUuidSchema, godownId: godownIdSchema.optional() })
  .strict();
export const stockBalanceResponseSchema = z.object({
  itemId: godownUuidSchema,
  totalQtyMilli: quantity,
  balances: z.array(z.object({ godownId: godownIdSchema, qtyMilli: quantity })),
});
export const stockHistoryQuerySchema = stockBalanceQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce
    .number()
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER - 100)
    .default(0),
});
export const stockHistoryResponseSchema = stockWriteResponseSchema.extend({
  nextOffset: z.number().int().safe().nonnegative().nullable(),
});

export type Godown = z.infer<typeof godownSchema>;
export type CreateGodownRequest = z.input<typeof createGodownSchema>;
export type PatchGodownRequest = z.input<typeof patchGodownSchema>;
export type OpeningStockRequest = z.input<typeof openingStockSchema>;
export type AdjustStockRequest = z.input<typeof adjustStockSchema>;
export type TransferStockRequest = z.input<typeof transferStockSchema>;
export type StockBalanceQuery = z.input<typeof stockBalanceQuerySchema>;
export type ParsedStockHistoryQuery = z.output<typeof stockHistoryQuerySchema>;
export type StockHistoryQuery = z.input<typeof stockHistoryQuerySchema>;
