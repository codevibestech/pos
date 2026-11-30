import { z } from "zod";
import { godownIdSchema, godownUuidSchema, stockWriteResponseSchema } from "./inventory.ts";
import { itemSerialNumberSchema } from "./items.ts";
import { calendarDaySchema } from "./payment-preview.ts";

export const serialSelectionSchema = z
  .object({
    serialId: godownUuidSchema,
    godownId: godownIdSchema,
  })
  .strict();

export const serialSelectionsSchema = z
  .array(serialSelectionSchema)
  .min(1)
  .max(500)
  .refine(
    (rows) => new Set(rows.map((row) => row.serialId)).size === rows.length,
    "Select each serial once",
  );

export const itemSerialQuerySchema = z
  .object({
    itemId: godownUuidSchema,
  })
  .strict();

export const itemSerialOpeningSchema = itemSerialQuerySchema
  .extend({
    mutationId: godownUuidSchema,
    date: calendarDaySchema,
    serialIds: z
      .array(godownUuidSchema)
      .min(1)
      .max(500)
      .refine((ids) => new Set(ids).size === ids.length, "Serial IDs must be unique"),
  })
  .strict();

export const itemSerialListResponseSchema = z.object({
  itemId: godownUuidSchema,
  serials: z.array(
    z.object({
      id: godownUuidSchema,
      number: itemSerialNumberSchema,
      openingGodownId: godownIdSchema,
      status: z.enum(["unposted", "available", "out"]),
      godownId: godownIdSchema.nullable(),
    }),
  ),
});
export const itemSerialOpeningResponseSchema = stockWriteResponseSchema;
export type ItemSerialQuery = z.input<typeof itemSerialQuerySchema>;
export type ItemSerialOpening = z.input<typeof itemSerialOpeningSchema>;
