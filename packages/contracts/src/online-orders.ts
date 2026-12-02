import { z } from "zod";
import { GST_STATES } from "./gst-states.ts";
import { onlineStoreTextSchema } from "./online-store.ts";
import { previewInvoiceResponseSchema, previewInvoiceSchema } from "./invoice-draft.ts";
import { transactionInvoiceChargeSchema } from "./invoice-pricing.ts";
import { calendarDaySchema } from "./payment-preview.ts";
import { partyShippingAddressSchema } from "./parties.ts";
import {
  loginPasswordSchema,
  loginPhoneInputSchema,
  passwordSchema,
  phoneSchema,
  uuidSchema,
} from "./primitives.ts";
import { transactionPaymentSchema, transactionResponseSchema } from "./transactions.ts";

const id = uuidSchema.toLowerCase();
const token = z.string().min(20).max(4096);
const timestamp = z.string().datetime({ offset: true });
const paise = z.number().int().nonnegative().safe();
const qty = z.number().int().positive().safe();
const day = calendarDaySchema.refine(
  (value) => !value.startsWith("0000"),
  "Use a positive calendar year",
);

export const shopperRegisterSchema = z
  .object({
    phone: loginPhoneInputSchema.describe(
      "Shopper sign-in identifier. A ten-digit Indian number is normalized to +91. Password signup does not verify ownership.",
    ),
    password: passwordSchema.describe("New password, 8–128 characters. Spaces are preserved."),
  })
  .strict();
export const shopperLoginSchema = shopperRegisterSchema.extend({
  password: loginPasswordSchema.describe(
    "Existing password, 1–128 characters. Spaces are preserved.",
  ),
});
export const shopperSessionSchema = z
  .object({
    accessToken: token.describe(
      "Store-scoped Bearer token for checkout and order tracking. It does not grant merchant access.",
    ),
    expiresAt: timestamp.describe(
      "UTC expiration of this session. Sign in again after expiration.",
    ),
  })
  .strict();

export const onlineShippingSchema = partyShippingAddressSchema
  .omit({ id: true })
  .extend({
    name: partyShippingAddressSchema.shape.name.describe(
      "Delivery recipient's name. Also shown in the merchant inbox.",
    ),
    address: partyShippingAddressSchema.shape.address.describe(
      "Delivery street address and locality.",
    ),
    stateCode: partyShippingAddressSchema.shape.stateCode
      .unwrap()
      .describe(
        "Required delivery state or union territory code. Used to calculate the GST split.",
      ),
    city: partyShippingAddressSchema.shape.city.unwrap().describe("Required delivery city."),
    pincode: partyShippingAddressSchema.shape.pincode
      .unwrap()
      .describe("Required six-digit delivery postal code."),
  })
  .strict();

export const onlineShopperProfileSchema = onlineShippingSchema
  .extend({
    name: onlineShippingSchema.shape.name
      .max(120)
      .describe("Required recipient name, trimmed and limited to 120 characters."),
    address: onlineShippingSchema.shape.address
      .max(1000)
      .describe("Required delivery address, trimmed and limited to 1000 characters."),
    stateCode: onlineShippingSchema.shape.stateCode.refine(
      (code) => GST_STATES.some((state) => state.code === code),
      "Choose a valid state or union territory",
    ),
  })
  .describe(
    "Saved delivery details for this shopper in this store. The sign-in phone is returned separately and cannot be changed here.",
  );
export const onlineShopperProfileResponseSchema = z
  .object({
    phone: phoneSchema.describe("Read-only phone number used to sign in to this store."),
    profile: onlineShopperProfileSchema
      .nullable()
      .describe("Saved delivery details, or null until the shopper saves a profile."),
  })
  .strict();
export const saveOnlineShopperProfileSchema = z
  .object({
    mutationId: id.describe("Client-generated UUID. Reuse it with the same profile when retrying."),
    profile: onlineShopperProfileSchema.describe("Complete replacement delivery profile to save."),
  })
  .strict();
export type OnlineShopperProfile = z.infer<typeof onlineShopperProfileSchema>;
export type SaveOnlineShopperProfileInput = z.input<typeof saveOnlineShopperProfileSchema>;

const basketLine = z
  .object({
    itemId: id.describe("Published item ID from the public catalogue."),
    qtyMilli: qty
      .max(1_000_000_000)
      .describe("Quantity in thousandths of the primary unit. For example, 1500 is 1.5 units."),
  })
  .strict();
export const onlinePaymentMethodSchema = z
  .enum(["cod", "upi"])
  .describe(
    "cod means pay on delivery. upi means direct payment to the merchant's configured UPI address. Selecting a method never records a receipt.",
  );
export const onlineCheckoutSchema = z
  .object({
    lines: z
      .array(basketLine)
      .min(1)
      .max(100)
      .refine(
        (lines) => new Set(lines.map((line) => line.itemId)).size === lines.length,
        "Send each item once",
      )
      .describe("Basket of 1–100 distinct items. Combine quantities for the same item."),
    shipping: onlineShippingSchema.describe("Required recipient and shipping address."),
    paymentMethod: onlinePaymentMethodSchema.default("cod"),
  })
  .strict();

export const onlineOrderSubmitSchema = onlineCheckoutSchema
  .extend({
    mutationId: id.describe(
      "New UUID for order submission. Retry the exact request with the same UUID.",
    ),
    quoteToken: token.describe(
      "Token from a checkout quote for exactly this basket, shipping address and payment method.",
    ),
  })
  .strict();

const quoteLine = basketLine.extend({
  name: z.string().describe("Item display name at the time of the quote."),
  unit: z.string().describe("Primary selling unit at the time of the quote."),
  ratePaise: paise.describe("Server retail price per primary unit in paise."),
  gstRateBp: z.number().int().min(0).max(10000).describe("GST rate in basis points."),
  cessRateBp: z.number().int().min(0).max(10000).describe("Cess rate in basis points."),
  rateIsInclusive: z.boolean().describe("Whether the retail price includes tax."),
  totalPaise: paise.describe("Final merchandise value of this line including tax, in paise."),
});
export const onlineQuoteSchema = z
  .object({
    lines: z.array(quoteLine).describe("Server-priced merchandise in the submitted order."),
    shipping: onlineShippingSchema,
    paymentMethod: onlinePaymentMethodSchema,
    supplyType: z
      .enum(["intra", "inter"])
      .describe("intra splits GST between CGST and SGST. inter uses IGST."),
    merchandisePaise: paise.describe(
      "Total merchandise value including tax, before delivery, in paise.",
    ),
    merchandiseTaxPaise: paise.describe("Total GST and cess already included in merchandisePaise."),
    deliveryCharge: transactionInvoiceChargeSchema
      .nullable()
      .describe("Server delivery charge and tax rate, or null when free."),
    deliveryPaise: paise.describe("Delivery charge including any configured tax, in paise."),
    totalPaise: paise.describe("Merchandise plus delivery in paise."),
  })
  .strict();
export type OnlineQuote = z.infer<typeof onlineQuoteSchema>;

export const onlineQuoteResponseSchema = z
  .object({
    quote: onlineQuoteSchema,
    quoteToken: token.describe("Signed quote token to include with the unchanged submission."),
    expiresAt: timestamp.describe("UTC time after which the shopper must get a new quote."),
  })
  .strict();

export const onlineOrderStatusSchema = z
  .enum(["open", "invoiced", "cancelled"])
  .describe(
    "open awaits review. invoiced has a linked sales invoice. cancelled ended before posting.",
  );
const onlineOrderSummarySchema = z
  .object({
    id: id.describe("Online order ID. Pass this as id to other order endpoints."),
    quotationNumber: z
      .string()
      .describe("Business-scoped display number for this non-posting quotation."),
    date: day.describe("Order date in the India business calendar."),
    expiresOn: day.describe(
      "Advisory quotation expiry date in the India calendar, 30 days after the order.",
    ),
    status: onlineOrderStatusSchema,
    paymentMethod: onlinePaymentMethodSchema,
    totalPaise: paise.describe("Original checkout amount including tax and delivery, in paise."),
    version: z.number().int().positive().describe("Current order version, starting at 1."),
    createdAt: timestamp.describe("UTC time when checkout created the order."),
  })
  .strict();

const merchantSummary = onlineOrderSummarySchema
  .extend({
    customerName: z.string().describe("Delivery recipient's name, kept as a checkout snapshot."),
    customerPhone: phoneSchema.describe(
      "Shopper's sign-in phone. Password signup does not verify ownership.",
    ),
    invoiceId: id
      .nullable()
      .describe(
        "Linked sale ID, or null. Use GET /transactions/{id} for current invoice reversal and settlement details.",
      ),
  })
  .strict();

const shopperOrder = onlineOrderSummarySchema
  .extend({
    upi: z
      .object({
        upiUri: z
          .string()
          .describe("Static UPI payment link for the payee saved at order submission."),
        svg: z
          .string()
          .describe("Scannable UPI QR as SVG. The shopper confirms the amount in their UPI app."),
      })
      .strict()
      .nullable()
      .describe(
        "Payment instructions for UPI orders, otherwise null. This is not proof of receipt.",
      ),
  })
  .strict();

export const onlineOrderSubmitResponseSchema = z.object({ order: shopperOrder }).strict();
export const onlineOrderParamsSchema = z
  .object({
    id: id.describe("Online order UUID from checkout or the merchant inbox."),
  })
  .strict();
export const onlineOrderDetailResponseSchema = z
  .object({
    order: merchantSummary
      .extend({
        quote: onlineQuoteSchema.describe("Original checkout terms and shipping snapshot."),
        upiBankAccountId: id
          .nullable()
          .describe("Original business bank account selected for UPI collection, or null for COD."),
        cancellationReason: z
          .string()
          .nullable()
          .describe("Merchant cancellation reason when cancelled. Otherwise null."),
      })
      .strict(),
  })
  .strict();

const offset = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .pipe(z.coerce.number().int().min(0).max(10000));
const limit = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .pipe(z.coerce.number().int().min(1).max(100));
export const shopperOrdersQuerySchema = z
  .object({
    page: z
      .union([z.number(), z.string().regex(/^\d+$/)])
      .pipe(z.coerce.number().int().min(1).max(100000))
      .default(1)
      .describe("One-based page number. Defaults to 1, maximum 100000."),
    perPage: limit.default(25).describe("Orders per page. Defaults to 25, from 1 to 100."),
  })
  .strict();

export const shopperOrdersResponseSchema = z
  .object({
    orders: z
      .array(
        onlineOrderSummarySchema.extend({
          itemCount: z
            .number()
            .int()
            .positive()
            .max(100)
            .describe("Number of distinct item lines in the original order."),
        }),
      )
      .describe(
        "This shopper's original order summaries in this store, newest first. Includes open, invoiced and cancelled orders.",
      ),
    total: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .describe("Number of this shopper's orders in this store across all pages."),
    page: z
      .number()
      .int()
      .positive()
      .max(100000)
      .describe("One-based page requested. A page beyond the last order returns an empty list."),
    perPage: z.number().int().min(1).max(100).describe("Page size used by the server."),
  })
  .strict();

export type ShopperOrdersQuery = z.input<typeof shopperOrdersQuerySchema>;

export const merchantOnlineOrdersQuerySchema = z
  .object({
    startDate: day
      .optional()
      .describe("Optional first order date, inclusive, in the India calendar."),
    endDate: day.optional().describe("Optional last order date, inclusive, in the India calendar."),
    status: onlineOrderStatusSchema.optional().describe("Optional order status filter."),
    q: onlineStoreTextSchema
      .min(1)
      .max(100)
      .optional()
      .describe("Optional case-insensitive substring of quotation number, customer name or phone."),
    offset: offset
      .default(0)
      .describe("Number of matching rows to skip, default 0, maximum 10000."),
    limit: limit.default(30).describe("Page size, default 30, maximum 100."),
  })
  .strict()
  .refine(
    (query) => !query.startDate || !query.endDate || query.startDate <= query.endDate,
    "Start date must not follow end date",
  );

export const merchantOnlineOrdersResponseSchema = z
  .object({
    orders: z
      .array(merchantSummary)
      .describe("Orders newest first, with a stable quotation sequence tie-break."),
    nextOffset: offset
      .nullable()
      .describe("Next offset for the same filters, or null if no further accessible rows."),
  })
  .strict();

const orderVersion = z
  .number()
  .int()
  .positive()
  .max(2_147_483_646)
  .describe("Version from the selected order detail.");
export const onlineOrderCancelSchema = z
  .object({
    mutationId: id.describe("New UUID for cancellation; reuse only to retry the same request."),
    baseVersion: orderVersion,
    reason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .regex(/^[^\u0000\uD800-\uDFFF]*$/u)
      .describe("Required reason, 1–500 characters."),
  })
  .strict();

const invoiceForOrder = previewInvoiceSchema
  .omit({ shippingAddressId: true })
  .extend({
    kind: z.literal("sale").describe("Online orders can only be converted to sales invoices."),
    payments: z
      .array(transactionPaymentSchema)
      .max(0)
      .default([])
      .describe("Omit or send an empty list. Record collections separately through Payment In."),
  })
  .strict();
export const onlineInvoicePreviewSchema = z
  .object({
    baseVersion: orderVersion,
    invoice: invoiceForOrder.describe(
      "Complete proposed sales draft. Copy original lines and delivery charge from order details, then edit if necessary.",
    ),
  })
  .strict();

export const onlineInvoicePreviewResponseSchema = z
  .object({
    order: onlineOrderDetailResponseSchema.shape.order,
    preview: previewInvoiceResponseSchema.describe(
      "Current sales invoice preview. Compare the original quote with the proposed line and total values. Resolve any blocking issues.",
    ),
    reviewToken: token
      .nullable()
      .describe(
        "Signed review token. Null when the preview cannot post. Confirm the draft before submitting this token.",
      ),
  })
  .strict();

export const onlineInvoiceSubmitSchema = onlineInvoicePreviewSchema
  .extend({
    mutationId: id.describe(
      "New UUID for invoice posting. Send the same UUID and identical request on retry.",
    ),
    number: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .describe("Sales invoice number from the merchant's registered device series."),
    reviewToken: token.describe(
      "Token returned for this exact preview. Preview again if draft contents have changed.",
    ),
  })
  .strict();
export const onlineInvoiceResponseSchema = z
  .object({
    order: onlineOrderDetailResponseSchema.shape.order,
    invoice: transactionResponseSchema.describe(
      "Posted invoice and its settlement data. The original online quotation remains available.",
    ),
  })
  .strict();

export type ShopperRegisterInput = z.input<typeof shopperRegisterSchema>;
export type ShopperLoginInput = z.input<typeof shopperLoginSchema>;
export type OnlineCheckoutInput = z.input<typeof onlineCheckoutSchema>;
export type OnlineOrderSubmitInput = z.input<typeof onlineOrderSubmitSchema>;
export type MerchantOnlineOrdersQuery = z.input<typeof merchantOnlineOrdersQuerySchema>;
export type OnlineOrderCancelInput = z.input<typeof onlineOrderCancelSchema>;
export type OnlineInvoicePreviewInput = z.input<typeof onlineInvoicePreviewSchema>;
export type OnlineInvoiceSubmitInput = z.input<typeof onlineInvoiceSubmitSchema>;
