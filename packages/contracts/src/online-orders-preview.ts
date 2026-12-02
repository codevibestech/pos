import { z } from "zod";
import { phoneSchema, stateCodeSchema } from "./primitives.ts";
import { calendarDaySchema } from "./payment-preview.ts";
import { GST_STATES } from "./gst-states.ts";

export const ONLINE_ORDERS_PATH = "/app/home/vouchers/online_orders";
export const ONLINE_ORDER_QUOTATION_PATH = "/app/home/vouchers/quotation/view";
// Local UI preview models only. These do not define a backend API contract.
export const storeSlugSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9]+(?:[_-][a-z0-9]+)*$/);
const money = z.number().int().safe().min(0).max(1_000_000_000_000);
export const storeSettingsValuesSchema = z
  .object({
    enabled: z.boolean(),
    slug: storeSlugSchema,
    phone: phoneSchema.nullable(),
    hidePhone: z.boolean(),
    tagline: z.string().trim().max(200),
    policy: z.string().trim().max(4000),
    cashOnDelivery: z.boolean(),
    branding: z.boolean(),
    showMrp: z.boolean(),
    showWholesale: z.boolean(),
    upiEnabled: z.boolean().default(false),
    upiBankAccountId: z.string().uuid().nullable().optional(),
    deliveryGstRateBp: z.number().int().min(0).max(10000).optional(),
    minimumOrderPaise: money,
    deliveryChargePaise: money,
    freeDeliveryEnabled: z.boolean(),
    freeDeliveryMinimumPaise: money,
    stockOnly: z.boolean(),
    hideOutOfStock: z.boolean(),
  })
  .strict();
export const storeSettingsFormSchema = storeSettingsValuesSchema.superRefine((values, ctx) => {
  if (values.freeDeliveryEnabled && values.freeDeliveryMinimumPaise <= 0)
    ctx.addIssue({
      code: "custom",
      path: ["freeDeliveryMinimumPaise"],
      message: "Please enter a valid amount greater than zero",
    });
});
export const defaultStoreSettings = (slug: string) =>
  storeSettingsValuesSchema.parse({
    enabled: false,
    slug,
    phone: null,
    hidePhone: false,
    tagline: "",
    policy: "",
    cashOnDelivery: true,
    branding: true,
    showMrp: false,
    showWholesale: false,
    minimumOrderPaise: 0,
    deliveryChargePaise: 0,
    freeDeliveryEnabled: false,
    freeDeliveryMinimumPaise: 0,
    stockOnly: false,
    hideOutOfStock: false,
  });
export const storeSettingsResponseSchema = z.object({
  version: z.number().int().nonnegative(),
  values: storeSettingsValuesSchema,
});
export const saveStoreSettingsSchema = z
  .object({
    mutationId: z.string().uuid(),
    baseVersion: z.number().int().nonnegative(),
    values: storeSettingsFormSchema,
  })
  .strict();
export const shopperProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    address: z.string().trim().min(1).max(1000),
    city: z.string().trim().max(200).optional(),
    pincode: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    // Optional on read so previously saved preview profiles/orders stay readable.
    stateCode: stateCodeSchema
      .refine((code) => GST_STATES.some((state) => state.code === code), "Choose a valid state")
      .optional(),
  })
  .strict();
export const shopperProfileFormSchema = shopperProfileSchema.refine(
  (profile) => profile.stateCode !== undefined,
  {
    path: ["stateCode"],
    message: "Choose a state",
  },
);
export function formatShopperDeliveryAddress(profile: z.infer<typeof shopperProfileSchema>) {
  const state = GST_STATES.find((state) => state.code === profile.stateCode)?.label;
  return [profile.address, profile.city, state, profile.pincode].filter(Boolean).join(", ");
}
export const shopperProfileResponseSchema = z.object({
  phone: phoneSchema,
  profile: shopperProfileSchema.nullable(),
});
export const saveShopperProfileSchema = z
  .object({ mutationId: z.string().uuid(), profile: shopperProfileSchema })
  .strict();
export const storeOtpRequestSchema = z.object({ phone: phoneSchema }).strict();
export const storeOtpResponseSchema = z.object({
  challengeId: z.string().uuid(),
  expiresAt: z.string().datetime(),
  retryAfterSeconds: z.number().int(),
  mock: z.boolean(),
});
export const storeOtpVerifySchema = z
  .object({ challengeId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) })
  .strict();
export const shopperSessionResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.string().datetime(),
});
export const storeCartSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            itemId: z.string().uuid(),
            qtyMilli: z.number().int().min(1).max(1_000_000_000),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .superRefine((cart, ctx) => {
    if (new Set(cart.lines.map((line) => line.itemId)).size !== cart.lines.length)
      ctx.addIssue({ code: "custom", path: ["lines"], message: "Combine duplicate item lines" });
  });
export const storeQuoteLineSchema = z.object({
  itemId: z.string().uuid(),
  name: z.string(),
  unit: z.string(),
  qtyMilli: z.number().int(),
  ratePaise: money,
  gstRateBp: z.number().int(),
  cessRateBp: z.number().int(),
  rateIsInclusive: z.boolean(),
  taxablePaise: money,
  taxPaise: money,
  totalPaise: money,
});
export const storeQuoteSchema = z.object({
  review: z
    .object({
      inputKey: z.string(),
      token: z.string(),
      expiresAt: z.string().datetime(),
      paymentMethod: z.enum(["cod", "upi"]),
    })
    .optional(),
  lines: z.array(storeQuoteLineSchema),
  taxablePaise: money,
  taxPaise: money,
  itemsTotalPaise: money,
  deliveryPaise: money,
  totalPaise: money,
});
export const placeStoreOrderSchema = z
  .object({
    id: z.string().uuid(),
    mutationId: z.string().uuid(),
    cart: storeCartSchema,
    expectedQuote: storeQuoteSchema,
    payment: z.literal("cash-on-delivery"),
  })
  .strict();
export const pendingStoreOrderSchema = z
  .object({ phone: phoneSchema, request: placeStoreOrderSchema })
  .strict();
export type PendingStoreOrder = z.infer<typeof pendingStoreOrderSchema>;
export const onlineOrderSchema = z.object({
  id: z.string().uuid(),
  number: z.number().int().positive(),
  createdAt: z.string().datetime(),
  status: z.literal("open"),
  payment: z.literal("cash-on-delivery"),
  phone: phoneSchema,
  recipient: shopperProfileSchema,
  quote: storeQuoteSchema,
});
export const onlineOrderResponseSchema = z.object({ order: onlineOrderSchema });
export const onlineOrdersResponseSchema = z.object({
  orders: z.array(onlineOrderSchema),
  total: z.number().int(),
  page: z.number().int(),
  perPage: z.number().int(),
});
export const onlineOrdersQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    startDate: calendarDaySchema.optional(),
    endDate: calendarDaySchema.optional(),
    sort: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    perPage: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict()
  .refine(
    (q) => !q.startDate || !q.endDate || q.startDate <= q.endDate,
    "Start date must precede end date",
  );
export const publicStoreItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  unit: z.string(),
  categoryId: z.string().uuid().nullable(),
  categoryName: z.string().nullable(),
  pricePaise: money,
  mrpPaise: money.nullable().default(null),
  wholesalePricePaise: money.nullable().default(null),
  wholesaleMinQtyMilli: z.number().int().positive().optional(),
  wholesalePriceIsInclusive: z.boolean().optional(),
  gstRateBp: z.number().int(),
  cessRateBp: z.number().int(),
  priceIsInclusive: z.boolean(),
  inStock: z.boolean().nullable().optional(),
  availableQtyMilli: z.number().int().safe().nullable(),
});
export const publicStoreResponseSchema = z.object({
  name: z.string(),
  slug: storeSlugSchema,
  phone: phoneSchema.nullable(),
  tagline: z.string(),
  policy: z.string(),
  minimumOrderPaise: money,
  deliveryChargePaise: money,
  freeDeliveryEnabled: z.boolean(),
  freeDeliveryMinimumPaise: money,
  cashOnDelivery: z.boolean(),
  branding: z.boolean(),
  stockOnly: z.boolean(),
  mockOtp: z.boolean(),
  nextOffset: z.number().nullable().optional(),
  categories: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
  upiEnabled: z.boolean().optional(),
  items: z.array(publicStoreItemSchema),
});
export type StoreSettingsValues = z.infer<typeof storeSettingsValuesSchema>;
export type StoreSettingsResponse = z.infer<typeof storeSettingsResponseSchema>;
export type SaveStoreSettings = z.infer<typeof saveStoreSettingsSchema>;
export type StoreCart = z.infer<typeof storeCartSchema>;
export type StoreQuote = z.infer<typeof storeQuoteSchema>;
export type OnlineOrder = z.infer<typeof onlineOrderSchema>;
export type OnlineOrdersQuery = z.input<typeof onlineOrdersQuerySchema>;
export type PublicStore = z.infer<typeof publicStoreResponseSchema>;
export type ShopperProfile = z.infer<typeof shopperProfileSchema>;
export type PlaceStoreOrder = z.infer<typeof placeStoreOrderSchema>;
export type OnlineOrdersPage = z.infer<typeof onlineOrdersResponseSchema>;
export const voucherHistoryEntrySchema = z.object({
  id: z.string(),
  version: z.string(),
  at: z.string().datetime(),
  actorName: z.string(),
  action: z.enum(["created", "deleted"]),
});
export type VoucherHistoryEntry = z.infer<typeof voucherHistoryEntrySchema>;
export const onlineOrderHistoryResponseSchema = z.object({
  order: onlineOrderSchema,
  entries: z.array(voucherHistoryEntrySchema),
  deleted: z.boolean(),
});
export type OnlineOrderHistory = z.infer<typeof onlineOrderHistoryResponseSchema>;
export const deleteOnlineOrderPreviewSchema = z
  .object({ id: z.string().uuid(), mutationId: z.string().uuid() })
  .strict();
export type DeleteOnlineOrderPreview = z.infer<typeof deleteOnlineOrderPreviewSchema>;
export type ShopperProfileResponse = z.infer<typeof shopperProfileResponseSchema>;
export type StoreOtpChallenge = z.infer<typeof storeOtpResponseSchema>;
export type ShopperSession = z.infer<typeof shopperSessionResponseSchema>;
export type StorePreviewItem = z.infer<typeof publicStoreItemSchema>;
export const onlineStorePreviewStateSchema = z.object({
  deletedOrders: z
    .record(
      z.object({ mutationId: z.string().uuid(), at: z.string().datetime(), actorName: z.string() }),
    )
    .default({}),
  businessId: z.string(),
  name: z.string(),
  settings: storeSettingsResponseSchema,
  items: z.array(publicStoreItemSchema),
  orders: z.array(onlineOrderSchema),
  shoppers: z.record(z.object({ profile: shopperProfileSchema.nullable() })),
  sessions: z.record(z.object({ phone: phoneSchema, expiresAt: z.string().datetime() })),
  placements: z.record(
    z.object({ phone: phoneSchema, request: placeStoreOrderSchema, order: onlineOrderSchema }),
  ),
});
export const onlineStorePreviewCollectionSchema = z.array(onlineStorePreviewStateSchema);
export type OnlineStorePreviewState = z.infer<typeof onlineStorePreviewStateSchema>;
