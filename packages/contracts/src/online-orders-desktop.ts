import { z } from "zod";
import { localWorkspaceScopeSchema } from "./local-storage.ts";
import { onlineInvoiceSubmitSchema } from "./online-orders.ts";
import { onlineOrderWriteAttemptSchema } from "./online-orders-ui.ts";

/**
 * Desktop Online Orders bridge (DWP-032–034). Merchant orders stay server-owned:
 * reads go online and fall back to the last encrypted copy, writes and conversion
 * stay online with one durable uncertain attempt per business, exactly like Web.
 */
export const onlineStoreCachedReads = {
  onlineStore: ["current"],
  onlineOrders: ["list", "detail"],
  bankAccounts: ["list"],
} as const;
const readVariants = Object.entries(onlineStoreCachedReads).map(([area, operations]) =>
  z
    .object({
      action: z.literal("read"),
      scope: localWorkspaceScopeSchema,
      area: z.literal(area as keyof typeof onlineStoreCachedReads),
      operation: z.enum(operations as unknown as [string, ...string[]]),
      args: z.array(z.unknown()).max(2),
    })
    .strict(),
);
/** Conversion request: the desktop main process adds the reserved device-series number. */
export const onlineOrderConversionSchema = onlineInvoiceSubmitSchema.omit({ number: true });
export type OnlineOrderConversionInput = z.input<typeof onlineOrderConversionSchema>;
const withScope = <T extends z.ZodRawShape>(shape: T) =>
  z.object({ scope: localWorkspaceScopeSchema, ...shape }).strict();
const requestVariants = [
  ...readVariants,
  withScope({
    action: z.literal("write"),
    attempt: onlineOrderWriteAttemptSchema.refine((value) => value.kind !== "invoice", {
      message: "Convert orders with the convert action.",
    }),
  }),
  withScope({
    action: z.literal("convert"),
    orderId: z.string().uuid(),
    request: onlineOrderConversionSchema,
  }),
  withScope({ action: z.literal("pending") }),
  withScope({ action: z.literal("recover") }),
  withScope({ action: z.literal("release"), orderId: z.string().uuid() }),
] as const;
export const desktopOnlineStoreRequestSchema = z.union(
  requestVariants as unknown as [z.ZodTypeAny, z.ZodTypeAny, ...z.ZodTypeAny[]],
) as z.ZodType<z.infer<(typeof readVariants)[number]> | z.infer<(typeof requestVariants)[number]>>;
export type DesktopOnlineStoreRequest = z.input<typeof desktopOnlineStoreRequestSchema>;

/** A read answered online (cachedAt null) or from the last saved copy when offline. */
export const onlineCachedReadSchema = z
  .object({ value: z.unknown(), cachedAt: z.string().datetime({ offset: true }).nullable() })
  .strict();
export type OnlineCachedRead = z.infer<typeof onlineCachedReadSchema>;

/** An invoice number held for one online order's conversion on this device. */
export const onlineInvoiceReservationSchema = z
  .object({
    id: z.string().uuid(),
    orderId: z.string().uuid(),
    deviceId: z.string().uuid(),
    number: z.string().min(1).max(40),
    year: z.string().regex(/^\d{4}$/),
    serial: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    state: z.enum(["reserved", "issued", "void"]),
  })
  .strict();
export type OnlineInvoiceReservation = z.infer<typeof onlineInvoiceReservationSchema>;
export const onlineStorePendingSchema = z
  .object({
    attempt: onlineOrderWriteAttemptSchema.nullable(),
    reservations: z.array(onlineInvoiceReservationSchema),
  })
  .strict();
export type OnlineStorePending = z.infer<typeof onlineStorePendingSchema>;

/** Stable cache key: the same named read with the same arguments. */
export function onlineStoreCacheKey(area: string, operation: string, args: readonly unknown[]) {
  return JSON.stringify([area, operation, args]);
}
