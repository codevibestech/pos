import type { OpenAPIRegistry, RouteConfig } from "@asteasolutions/zod-to-openapi";
import {
  apiRoutes,
  openApiPath,
  errorResponseSchema,
  defaultInvoiceSettingsValues,
  onlineCheckoutSchema,
  onlineInvoicePreviewResponseSchema,
  onlineInvoicePreviewSchema,
  onlineInvoiceResponseSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderCancelSchema,
  onlineOrderDetailResponseSchema,
  onlineOrderParamsSchema,
  merchantOnlineOrdersQuerySchema,
  merchantOnlineOrdersResponseSchema,
  onlineOrderSubmitResponseSchema,
  onlineOrderSubmitSchema,
  onlineQuoteResponseSchema,
  shopperLoginSchema,
  shopperOrdersQuerySchema,
  shopperOrdersResponseSchema,
  onlineShopperProfileResponseSchema,
  shopperRegisterSchema,
  shopperSessionSchema,
  saveOnlineShopperProfileSchema,
  storefrontParamsSchema,
  createTransactionSchema,
  transactionResponseSchema,
} from "@pos/contracts";
import { createUpiPaymentQr } from "@pos/payments";
import type { z } from "zod";

export function registerOnlineOrderPaths(
  registry: OpenAPIRegistry,
  invoiceExample: z.input<typeof createTransactionSchema>,
  postedExample: z.input<typeof transactionResponseSchema>,
) {
  const shopperBearer = registry.registerComponent("securitySchemes", "shopperBearer", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "JWT",
    description: "Send the store-scoped shopper token from storefront registration or login.",
  });
  const shopSecurity = [{ [shopperBearer.name]: [] }];
  const merchantSecurity = [{ bearerAuth: [] }];
  const secretExample = "example-signed-token-replace-with-server-response";
  const customerName = "Example Customer";
  const phone = "+919876543210";
  const credentials = { phone, password: "example-shopper-password" };
  const session = { accessToken: secretExample, expiresAt: "2026-11-26T09:00:00.000Z" };
  const orderId = "019ab001-0000-7000-8000-000000000091";
  const mutationId = "019ab001-0000-7000-8000-000000000092";
  const date = invoiceExample.date;
  const shipping = {
    name: customerName,
    address: "1 Example Road",
    stateCode: 29,
    city: "Bengaluru",
    pincode: "560001",
  };
  const shopperProfile = shipping;
  const profileMutationId = "019ab001-0000-7000-8000-000000000093";
  const line = invoiceExample.lines[0]!;
  const cart = {
    lines: [{ itemId: line.itemId, qtyMilli: line.qtyMilli }],
    shipping,
    paymentMethod: "cod",
  };
  const quote = {
    ...cart,
    lines: [
      {
        ...cart.lines[0],
        name: "Consultation",
        unit: "OTH",
        ratePaise: 10000,
        gstRateBp: 1800,
        cessRateBp: 0,
        rateIsInclusive: false,
        totalPaise: 11800,
      },
    ],
    supplyType: "intra",
    merchandisePaise: 11800,
    merchandiseTaxPaise: 1800,
    deliveryCharge: null,
    deliveryPaise: 0,
    totalPaise: 11800,
  };
  const shopperOrder = {
    id: orderId,
    quotationNumber: "ON-000001",
    date,
    expiresOn: "2026-12-26",
    status: "open",
    paymentMethod: "cod",
    totalPaise: 11800,
    version: 1,
    createdAt: "2026-11-26T08:00:00.000Z",
    upi: null,
  };
  const { upi: _upi, ...baseSummary } = shopperOrder;
  const summary = { ...baseSummary, customerName, customerPhone: phone, invoiceId: null };
  const detail = { ...summary, quote, cancellationReason: null, upiBankAccountId: null };
  const { number: _number, mutationId: _mutation, ...invoice } = invoiceExample;
  const invoicePreviewRequest = { baseVersion: 1, invoice };
  const {
    number: _savedNumber,
    createdAt: _created,
    createdByUserId: _createdBy,
    deviceId: _device,
    ...preparedInvoice
  } = postedExample.transaction;
  const preview = {
    input: {
      ...invoice,
      dueDate: null,
      note: "",
      roundOff: false,
      payments: [],
      shippingAddressId: null,
    },
    invoice: { ...preparedInvoice, shippingAddressSnapshot: { id: orderId, ...shipping } },
    party: {
      id: invoice.partyId,
      version: 1,
      name: customerName,
      address: null,
      shipping: { addresses: [], defaultAddressId: null },
      balancePaise: 0,
      creditLimitPaise: null,
      suggestedDueDate: "2026-12-26",
    },
    settings: {
      version: 0,
      values: defaultInvoiceSettingsValues(),
      terms: "",
      bankAccountId: null,
      paymentQrBankAccountId: null,
    },
    priceSources: [{ lineId: line.id, source: "override", pricingVersion: 0 }],
    availability: [],
    issues: [],
    canPost: true,
    warnings: [
      "Preview does not reserve stock or invoice numbers; posting revalidates current data.",
    ],
  };

  function examples(schema: z.ZodTypeAny, values: Record<string, unknown>) {
    return {
      "application/json": {
        schema,
        examples: Object.fromEntries(
          Object.entries(values).map(([key, value]) => [key, { value }]),
        ),
      },
    };
  }
  function request(schema: z.ZodTypeAny, values: Record<string, unknown>) {
    return { required: true, content: examples(schema, values) };
  }
  function failure(description: string, cases?: Record<string, { code: string; message: string }>) {
    const content = cases
      ? examples(
          errorResponseSchema,
          Object.fromEntries(Object.entries(cases).map(([name, error]) => [name, { error }])),
        )
      : { "application/json": { schema: errorResponseSchema } };
    return { description, content };
  }
  const faults = {
    400: failure(
      "validation_failed for invalid fields or bad_request for invalid order/invoice data. Correct the indicated fields.",
    ),
    401: failure(
      "unauthorized. Sign in with the correct shopper or merchant session for this operation.",
    ),
    404: failure(
      "not_found. Store, order or related data is unavailable to this caller. Check the selected store and identifiers.",
    ),
    500: failure("internal_error. Retry a write using the same mutation UUID and payload."),
    503: failure(
      "database_unavailable. Retry reads later. For a write, keep the original mutation UUID and payload.",
      {
        databaseUnavailable: {
          code: "database_unavailable",
          message:
            "Database connection interrupted. Retry the same operation with its original mutationId and payload; do not create a new operation.",
        },
      },
    ),
  };
  const rate = {
    429: failure(
      "too_many_requests. Sign-in is busy or the store or phone reached its 15-minute request limit. Retry later.",
    ),
  };
  const permission = {
    403: failure(
      "business_required, membership_revoked or forbidden. Select the business and use a session with the required live role.",
    ),
  };
  const invoiceConflicts = {
    409: failure(
      "conflict, invoice_review_required or credit_limit_exceeded. Reload the order, resolve stock, review or credit issues, and preview again. Retry a lost success using the original mutation UUID and payload.",
      {
        changedDraft: {
          code: "invoice_review_required",
          message: "Invoice data or availability changed. Preview and review it again",
        },
        closedOrder: { code: "conflict", message: "Only an open order can be changed" },
      },
    ),
  };

  const routes: RouteConfig[] = [
    {
      method: "post",
      path: openApiPath(apiRoutes.storefronts, "register"),
      summary: "Register a password shopper at a published storefront",
      description:
        "Creates a store-scoped shopper account and returns a one-hour session. Registration does not verify phone ownership or create a merchant account or party. Keep the password secret and never reuse the session for merchant calls.",
      request: {
        params: storefrontParamsSchema,
        body: request(shopperRegisterSchema, { newShopper: credentials }),
      },
      responses: {
        ...faults,
        ...rate,
        201: {
          description: "Shopper created and signed in",
          content: examples(shopperSessionSchema, { session }),
        },
        409: failure(
          "conflict. The phone already has a shopper account in this store, or the store changed. Sign in with its password or retry after confirming the store.",
        ),
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.storefronts, "login"),
      summary: "Sign in a returning shopper with phone and password",
      description:
        "Returns a new one-hour session. Use Authorization: Bearer <accessToken> on storefront quote, submit and tracking requests. Expired sessions require signing in again.",
      request: {
        params: storefrontParamsSchema,
        body: request(shopperLoginSchema, { returningShopper: credentials }),
      },
      responses: {
        ...faults,
        ...rate,
        200: {
          description: "Store-scoped session",
          content: examples(shopperSessionSchema, { session }),
        },
      },
    },
    {
      method: "get",
      path: openApiPath(apiRoutes.storefronts, "profile"),
      security: shopSecurity,
      summary: "Read the signed-in shopper's saved profile",
      description:
        "Call after shopper registration or login when opening Account → Profile or before checkout. The shopper token and store slug select the account. Returns the read-only sign-in phone and saved delivery details, or profile: null if no profile has been saved. This read makes no changes.",
      request: { params: storefrontParamsSchema },
      responses: {
        ...faults,
        200: {
          description: "The shopper's profile for this published store",
          content: examples(onlineShopperProfileResponseSchema, {
            notSaved: { phone, profile: null },
            saved: { phone, profile: shopperProfile },
          }),
        },
      },
    },
    {
      method: "put",
      path: openApiPath(apiRoutes.storefronts, "profile"),
      security: shopSecurity,
      summary: "Save the signed-in shopper's delivery profile",
      description:
        "Call when the shopper saves Account → Profile or their delivery address. Replaces the complete saved profile for this shopper in this store. Phone comes from the authenticated account and cannot be changed. Use a new mutationId for a new save; after an uncertain response retry the exact body with the same mutationId. Earlier order delivery snapshots do not change.",
      request: {
        params: storefrontParamsSchema,
        body: request(saveOnlineShopperProfileSchema, {
          saveDeliveryProfile: { mutationId: profileMutationId, profile: shopperProfile },
        }),
      },
      responses: {
        ...faults,
        200: {
          description: "The saved profile after the update or a matching retry",
          content: examples(onlineShopperProfileResponseSchema, {
            saved: { phone, profile: shopperProfile },
          }),
        },
        409: failure(
          "conflict. The mutationId was already used by another shopper or with a different profile. Use a new UUID for a new save; keep the same UUID only when retrying the original body.",
          {
            changedRetry: {
              code: "conflict",
              message: "Mutation ID already used for another shopper profile request",
            },
          },
        ),
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.storefronts, "quote"),
      security: shopSecurity,
      summary: "Price a basket for shopper review",
      description:
        "Send published item IDs, primary-unit quantities, shipping details and a payment mode from the catalogue. The server applies retail or enabled wholesale rates, taxes and configured delivery. Minimum and free-delivery thresholds use merchandise including tax before delivery. Thresholds are inclusive. Stock checks use Main Godown and skip archived or expired batches. This read creates no order or reservation.",
      request: {
        params: storefrontParamsSchema,
        body: request(onlineCheckoutSchema, {
          cashOnDelivery: cart,
          upi: { ...cart, paymentMethod: "upi" },
        }),
      },
      responses: {
        ...faults,
        200: {
          description: "Calculated terms to review and a ten-minute token",
          content: examples(onlineQuoteResponseSchema, {
            cashOnDelivery: {
              quote,
              quoteToken: secretExample,
              expiresAt: "2026-11-26T08:10:00.000Z",
            },
            upi: {
              quote: { ...quote, paymentMethod: "upi" },
              quoteToken: secretExample,
              expiresAt: "2026-11-26T08:10:00.000Z",
            },
          }),
        },
        409: failure(
          "conflict. The business state, payment mode or basket stock is unavailable. Reload the catalogue or contact the merchant.",
        ),
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.storefronts, "orders"),
      security: shopSecurity,
      summary: "Submit a reviewed checkout as an open quotation",
      description:
        "Send the original basket, address and method with the reviewed quoteToken. Creates an open quotation without reserving stock or posting an invoice, receivable or payment. A retry with the same mutation UUID and body returns the same order identity and current status while the store is available. With UPI, display the amount separately and let the shopper confirm it in their UPI app.",
      request: {
        params: storefrontParamsSchema,
        body: request(onlineOrderSubmitSchema, {
          cashOnDelivery: { ...cart, mutationId, quoteToken: secretExample },
          upi: { ...cart, paymentMethod: "upi", mutationId, quoteToken: secretExample },
        }),
      },
      responses: {
        ...faults,
        201: {
          description: "Order created or matching order replayed",
          content: examples(onlineOrderSubmitResponseSchema, {
            cashOnDelivery: { order: shopperOrder },
            upi: {
              order: {
                ...shopperOrder,
                paymentMethod: "upi",
                upi: createUpiPaymentQr({ upiId: "merchant@upi", payeeName: "Example Shop" }),
              },
            },
          }),
        },
        409: failure(
          "checkout_changed if quoted terms changed or expired. Get a fresh quote and review it. conflict if stock, payment or a reused mutation UUID is invalid.",
          {
            staleQuote: {
              code: "checkout_changed",
              message: "Checkout terms changed. Get a new quote and review it",
            },
            changedRetry: {
              code: "conflict",
              message: "Mutation ID already used for a different order request",
            },
          },
        ),
      },
    },
    {
      method: "get",
      path: openApiPath(apiRoutes.storefronts, "orders"),
      security: shopSecurity,
      summary: "List the signed-in shopper's past orders",
      description:
        "Call when the shopper opens Past Orders. Use the slug from the storefront URL and the shopper Bearer token returned by storefront sign-in. The server identifies the shopper from the token. Orders are sorted newest first and include open, invoiced and cancelled orders. For example, GET /storefronts/your-store/orders?page=1&perPage=25. Enable Next while page is below 100000 and page multiplied by perPage is less than total. Use an order's id with GET /storefronts/{slug}/orders/{id} to open it. This operation reads summaries and makes no changes.",
      request: { params: storefrontParamsSchema, query: shopperOrdersQuerySchema },
      responses: {
        ...faults,
        200: {
          description: "Order summaries and pagination for the signed-in shopper",
          headers: {
            "Cache-Control": {
              schema: { type: "string", example: "no-store" },
              description: "Private order history must not be cached.",
            },
          },
          content: examples(shopperOrdersResponseSchema, {
            populated: {
              orders: [{ ...baseSummary, itemCount: 1 }],
              total: 1,
              page: 1,
              perPage: 25,
            },
            empty: { orders: [], total: 0, page: 1, perPage: 25 },
            beyondLastPage: { orders: [], total: 1, page: 2, perPage: 25 },
          }),
        },
        400: failure(
          "validation_failed. The slug or pagination value is invalid, or an unknown parameter was sent. Check the storefront URL, page and perPage.",
        ),
        401: failure(
          "unauthorized. Sign in again with a shopper account for this store. Merchant access tokens cannot load shopper history.",
        ),
        404: failure(
          "not_found. The storefront is missing or unpublished. Return to the storefront entry page.",
        ),
        500: failure("internal_error. Retry the history read later."),
        503: failure("database_unavailable. Retry the history read later."),
      },
    },
    {
      method: "get",
      path: openApiPath(apiRoutes.storefronts, "order"),
      security: shopSecurity,
      summary: "Track one order using its shopper reference",
      description:
        "Use the shopper token and the order ID from checkout. Returns only orders created by that shopper in the currently published store. The invoiced state reports conversion, independent of collection.",
      request: { params: storefrontParamsSchema.merge(onlineOrderParamsSchema) },
      responses: {
        ...faults,
        200: {
          description: "Current order status",
          content: examples(onlineOrderSubmitResponseSchema, { open: { order: shopperOrder } }),
        },
      },
    },
    {
      method: "get",
      path: openApiPath(apiRoutes.onlineOrders, "collection"),
      security: merchantSecurity,
      summary: "List the selected business's online quotations",
      description:
        "Owner or manager. Use date bounds for the UI presets and pass nextOffset with the same filters to page. Omit dates for all dates.",
      request: { query: merchantOnlineOrdersQuerySchema },
      responses: {
        ...faults,
        ...permission,
        200: {
          description: "Online order page",
          content: examples(merchantOnlineOrdersResponseSchema, {
            found: { orders: [summary], nextOffset: null },
            empty: { orders: [], nextOffset: null },
          }),
        },
      },
    },
    {
      method: "get",
      path: openApiPath(apiRoutes.onlineOrders, "byId"),
      security: merchantSecurity,
      summary: "Read the original quotation and current invoice link",
      description:
        "Owner or manager. Use the order ID from the inbox. Copy the order version into any owner action. Use the linked invoice ID with GET /transactions/{id} for balances, returns or reversal.",
      request: { params: onlineOrderParamsSchema },
      responses: {
        ...faults,
        ...permission,
        200: {
          description: "Order and immutable checkout snapshot",
          content: examples(onlineOrderDetailResponseSchema, { open: { order: detail } }),
        },
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.onlineOrders, "cancel"),
      security: merchantSecurity,
      summary: "Cancel an open online order",
      description:
        "Owner only. Send the current version and a reason before the order is invoiced. This changes the order status only. Any actual movement of money must be handled separately.",
      request: {
        params: onlineOrderParamsSchema,
        body: request(onlineOrderCancelSchema, {
          cancel: { baseVersion: 1, mutationId, reason: "Customer requested cancellation" },
        }),
      },
      responses: {
        ...faults,
        ...permission,
        409: failure(
          "conflict. The order is closed, its version changed, or the mutation UUID was reused with different data. Reload the order before deciding what to do.",
          {
            closedOrder: { code: "conflict", message: "Only an open order can be changed" },
          },
        ),
        200: {
          description: "Cancelled order or identical replay",
          content: examples(onlineOrderDetailResponseSchema, {
            cancelled: {
              order: {
                ...detail,
                status: "cancelled",
                version: 2,
                cancellationReason: "Customer requested cancellation",
              },
            },
          }),
        },
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.onlineOrders, "invoicePreview"),
      security: merchantSecurity,
      summary: "Review an online quotation as a sales invoice",
      description:
        "Owner only. Select or explicitly create an active party first. Omitted rates on matching original items and an omitted additionalCharges list use the original quote. To remove a delivery charge explicitly, send an empty additionalCharges list. The order ship-to is copied to the invoice. Existing party and ship-to states must agree. Current stock and pricing are assessed without writes. Show differences to the merchant and obtain confirmation before posting.",
      request: {
        params: onlineOrderParamsSchema,
        body: request(onlineInvoicePreviewSchema, { draft: invoicePreviewRequest }),
      },
      responses: {
        ...faults,
        ...permission,
        409: failure(
          "conflict or credit_limit_exceeded. Reload the order or resolve the tracked stock or party-credit issue and preview again.",
        ),
        200: {
          description: "Original order, proposed invoice and optional 15-minute review token",
          content: examples(onlineInvoicePreviewResponseSchema, {
            ready: { order: detail, preview, reviewToken: secretExample },
            blocked: {
              order: detail,
              preview: {
                ...preview,
                canPost: false,
                issues: [
                  {
                    code: "insufficient_stock",
                    message: "Insufficient stock at the selected location",
                  },
                ],
              },
              reviewToken: null,
            },
          }),
        },
      },
    },
    {
      method: "post",
      path: openApiPath(apiRoutes.onlineOrders, "invoice"),
      security: merchantSecurity,
      summary: "Post one sales invoice from the reviewed quotation",
      description:
        "Owner with a registered device. Send the exact draft as previewed, review token, device-series invoice number and a new mutation UUID. Posting rechecks stock, party and taxes. The order links to one invoice and underlying stock/ledger writes commit together. Reversal uses the existing invoice workflow. The historical order stays linked. To record COD or confirmed UPI collection, use POST /transactions/payments with an allocation to the invoice.",
      request: {
        params: onlineOrderParamsSchema,
        body: request(onlineInvoiceSubmitSchema, {
          save: {
            ...invoicePreviewRequest,
            number: invoiceExample.number,
            reviewToken: secretExample,
            mutationId,
          },
        }),
      },
      responses: {
        ...faults,
        ...permission,
        ...invoiceConflicts,
        201: {
          description: "The linked invoice and invoiced order, or original replay",
          content: examples(onlineInvoiceResponseSchema, {
            invoiced: {
              order: { ...detail, status: "invoiced", invoiceId: invoice.id, version: 2 },
              invoice: {
                ...postedExample,
                transaction: {
                  ...postedExample.transaction,
                  shippingAddressSnapshot: { id: orderId, ...shipping },
                },
              },
            },
          }),
        },
      },
    },
  ];
  for (const route of routes) registry.registerPath({ ...route, tags: ["online-orders"] });
}
