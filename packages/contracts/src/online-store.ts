import { z } from "zod";
import { itemWholesalePriceSchema } from "./item-pricing.ts";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
import { uuidSchema } from "./primitives.ts";

const paise = z.number().int().nonnegative().safe();
export const onlineStoreTextSchema = z
  .string()
  .trim()
  .regex(/^[^\u0000\uD800-\uDFFF]*$/u, "Use valid text");
export const onlineStoreSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(64)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/)
  .describe(
    "Public store URL segment, 3–64 characters. Use letters and digits separated by single hyphens or underscores. Spaces at the ends are trimmed and letters are lowercased.",
  );

export const onlineStoreValuesSchema = z
  .object({
    wholesaleEnabled: z
      .boolean()
      .default(false)
      .describe(
        "Offer configured wholesale tiers for eligible unbatched items. Defaults to false.",
      ),
    codEnabled: z
      .boolean()
      .default(true)
      .describe("Allow cash on delivery at checkout. Defaults to true."),
    upiBankAccountId: uuidSchema
      .nullable()
      .default(null)
      .describe("Active merchant bank account with a UPI ID. Null disables UPI. Defaults to null."),
    deliveryGstRateBp: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .default(0)
      .describe("GST rate for the delivery charge in basis points. Defaults to 0."),
    showBusinessPhone: z
      .boolean()
      .describe("Expose the saved business contact phone in the catalogue. Defaults to false."),
    tagline: onlineStoreTextSchema
      .max(160)
      .nullable()
      .describe("Public tagline, up to 160 characters. Null clears it. Defaults to null."),
    orderPolicy: onlineStoreTextSchema
      .max(4000)
      .nullable()
      .describe(
        "Public plain-text order policy, up to 4000 characters. Null clears it. Defaults to null.",
      ),
    minOrderPaise: paise.describe(
      "Minimum order value in paise. Zero disables the minimum. Defaults to 0.",
    ),
    deliveryChargePaise: paise.describe("Configured delivery charge in paise. Defaults to 0."),
    freeDeliveryFromPaise: paise
      .nullable()
      .describe(
        "Order value in paise at which free delivery starts. Null disables the threshold. Defaults to null.",
      ),
    limitOrdersToStock: z
      .boolean()
      .describe(
        "Require sufficient stock at checkout when checkout is available. Defaults to true.",
      ),
    hideOutOfStock: z
      .boolean()
      .describe(
        "Hide products with zero or negative recorded stock in Main Godown. Services stay visible. Defaults to false.",
      ),
  })
  .strict();

export type OnlineStoreValues = z.infer<typeof onlineStoreValuesSchema>;

export const defaultOnlineStoreValues: Readonly<OnlineStoreValues> = Object.freeze({
  wholesaleEnabled: false,
  codEnabled: true,
  upiBankAccountId: null,
  deliveryGstRateBp: 0,
  showBusinessPhone: false,
  tagline: null,
  orderPolicy: null,
  minOrderPaise: 0,
  deliveryChargePaise: 0,
  freeDeliveryFromPaise: null,
  limitOrdersToStock: true,
  hideOutOfStock: false,
});

const storeFields = z.object({
  slug: onlineStoreSlugSchema
    .nullable()
    .describe(
      "Public URL segment. Null means no slug is reserved. A published store must have a slug.",
    ),
  published: z.boolean().describe("Whether the public catalogue can be read. Defaults to false."),
});

const settingsChanges = storeFields
  .merge(onlineStoreValuesSchema)
  .partial()
  .strict()
  .refine(
    (changes) => Object.values(changes).some((value) => value !== undefined),
    "Supply at least one store setting",
  );

export const patchOnlineStoreSchema = z
  .object({
    mutationId: uuidSchema.describe(
      "Client-generated UUID. Retry with the same ID, version and payload after an ambiguous result.",
    ),
    baseVersion: z
      .number()
      .int()
      .min(0)
      .max(MAX_PROFILE_VERSION - 1)
      .describe("Last settings version returned by GET or PATCH. Use 0 for the initial save."),
    changes: settingsChanges.describe(
      "Only send fields to change. Omitted fields keep their saved values.",
    ),
  })
  .strict();

export type PatchOnlineStoreInput = z.input<typeof patchOnlineStoreSchema>;

export const onlineStoreSettingsResponseSchema = z
  .object({
    onlineStore: storeFields
      .extend({
        businessId: uuidSchema.describe(
          "ID of the selected business from the authenticated session.",
        ),
        version: z
          .number()
          .int()
          .min(0)
          .max(MAX_PROFILE_VERSION)
          .describe("Server settings version. Zero means nothing has been saved yet."),
        updatedAt: z
          .string()
          .datetime({ offset: true })
          .nullable()
          .describe("ISO 8601 timestamp of the last save, or null before the first save."),
        updatedByUserId: uuidSchema
          .nullable()
          .describe("ID of the owner who last saved the settings, or null before the first save."),
        values: onlineStoreValuesSchema.describe("Complete current store preferences."),
      })
      .strict(),
  })
  .strict();

export const storefrontParamsSchema = z.object({ slug: onlineStoreSlugSchema }).strict();
export const storefrontCatalogQuerySchema = z
  .object({
    q: onlineStoreTextSchema
      .min(1)
      .max(100)
      .optional()
      .describe("Optional case-insensitive substring of an item name. Omit to list all names."),
    categoryId: uuidSchema
      .optional()
      .describe("Optional ID of a public category from a previous catalogue response."),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(30)
      .describe("Maximum items per page. Defaults to 30, at most 100."),
    offset: z.coerce
      .number()
      .int()
      .min(0)
      .max(10000)
      .default(0)
      .describe("Number of matching items to skip. Defaults to 0, at most 10000."),
  })
  .strict();

export type StorefrontCatalogQuery = z.input<typeof storefrontCatalogQuerySchema>;

const categorySchema = z
  .object({
    id: uuidSchema.describe("ID to pass as categoryId to filter the catalogue."),
    name: z.string().describe("Name of the active category."),
  })
  .strict();

const storefrontItemSchema = z
  .object({
    id: uuidSchema.describe("Public item ID. Stable while the item exists."),
    name: z.string().describe("Item display name."),
    description: z
      .string()
      .nullable()
      .describe("Public item description, or null if none is saved."),
    category: categorySchema.nullable().describe("Active category of this item, or null if none."),
    unit: z.string().describe("Primary unit label such as PCS or KG."),
    salePricePaise: paise.describe("Saved retail price in paise for one primary unit."),
    wholesale: itemWholesalePriceSchema
      .extend({
        pricePaise: paise.describe("Wholesale price in paise for one primary unit."),
        priceIncludesTax: z.boolean().describe("Whether the wholesale price includes tax."),
        minQtyMilli: z
          .number()
          .int()
          .positive()
          .safe()
          .describe("Inclusive minimum quantity for the tier, in thousandths of the primary unit."),
      })
      .nullable()
      .describe("Public wholesale tier when enabled and applicable, otherwise null."),
    gstRateBp: z
      .number()
      .int()
      .nonnegative()
      .describe("GST rate in basis points. For example, 1800 means 18%."),
    cessRateBp: z
      .number()
      .int()
      .nonnegative()
      .describe("Percentage cess rate in basis points. Zero means no percentage cess."),
    priceIsInclusive: z.boolean().describe("Whether the saved retail price includes tax."),
    inStock: z
      .boolean()
      .nullable()
      .describe(
        "True for positive recorded Main Godown stock, false otherwise. Null for services. This is an availability indicator.",
      ),
  })
  .strict();

export const storefrontCatalogResponseSchema = z
  .object({
    store: z
      .object({
        slug: onlineStoreSlugSchema,
        name: z.string().describe("Public display name from the business profile."),
        phone: z
          .string()
          .nullable()
          .describe("Business contact phone when the owner has enabled public display, or null."),
        tagline: onlineStoreValuesSchema.shape.tagline,
        orderPolicy: onlineStoreValuesSchema.shape.orderPolicy,
        minOrderPaise: onlineStoreValuesSchema.shape.minOrderPaise,
        deliveryChargePaise: onlineStoreValuesSchema.shape.deliveryChargePaise,
        freeDeliveryFromPaise: onlineStoreValuesSchema.shape.freeDeliveryFromPaise,
        limitOrdersToStock: onlineStoreValuesSchema.shape.limitOrdersToStock,
        deliveryGstRateBp: onlineStoreValuesSchema.shape.deliveryGstRateBp,
        paymentMethods: z
          .array(z.enum(["cod", "upi"]))
          .describe("Payment methods currently available at checkout."),
      })
      .strict(),
    categories: z
      .array(categorySchema)
      .describe(
        "Active categories with visible items, independent of the search and page. Sorted by name then category ID.",
      ),
    items: z
      .array(storefrontItemSchema)
      .describe("Matching item page, sorted by name (case insensitive) then item ID."),
    nextOffset: z
      .number()
      .int()
      .nonnegative()
      .max(10000)
      .nullable()
      .describe(
        "Offset for the next page, or null at the last accessible page. Keep the same search and category.",
      ),
  })
  .strict();
