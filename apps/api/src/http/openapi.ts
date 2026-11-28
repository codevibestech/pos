import {
  itemSerialQuerySchema,
  itemSerialOpeningSchema,
  itemSerialListResponseSchema,
  itemSerialOpeningResponseSchema,
  itemSettingsResponseSchema,
  patchItemSettingsSchema,
  itemBatchListQuerySchema,
  itemBatchMutationSchema,
  itemBatchListResponseSchema,
  itemBatchMutationResponseSchema,
  createItemCategorySchema,
  updateItemCategorySchema,
  itemCategoriesResponseSchema,
  itemCategoryResponseSchema,
  accountProfileResponseSchema,
  patchAccountProfileSchema,
  inventoryListResponseSchema,
  adjustStockSchema,
  createGodownSchema,
  godownResponseSchema,
  godownsResponseSchema,
  openingStockSchema,
  patchGodownSchema,
  stockBalanceQuerySchema,
  stockBalanceResponseSchema,
  stockHistoryQuerySchema,
  stockHistoryResponseSchema,
  stockWriteResponseSchema,
  transferStockSchema,
  financialReportQuerySchema,
  outstandingResponseSchema,
  ageingResponseSchema,
  allocatePaymentSchema,
  cancelTransactionSchema,
  createTransactionPaymentSchema,
  createTransactionReturnSchema,
  createTransactionSchema,
  partyLedgerQuerySchema,
  partyLedgerResponseSchema,
  partyBalanceQuerySchema,
  partyBalanceResponseSchema,
  paymentAllocationResponseSchema,
  transactionResponseSchema,
  previewInvoiceSchema,
  previewInvoiceResponseSchema,
  transactionsQuerySchema,
  transactionsResponseSchema,
  healthResponseSchema,
  otpRequestResponseSchema,
  uuidSchema,
  errorResponseSchema,
  businessSummarySchema,
  sessionResponseSchema,
  authConfigResponseSchema,
  businessCreatedResponseSchema,
  accountContextResponseSchema,
  itemResponseSchema,
  itemPricingResponseSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
  deleteItemPartyPriceSchema,
  itemsResponseSchema,
  pullQuerySchema,
  pullResponseSchema,
  apiRoutes,
  reviseInvoiceSchema,
  invoiceHistoryQuerySchema,
  invoiceHistoryResponseSchema,
  openApiPath,
  createBusinessSchema,
  refreshSchema,
  requestOtpSchema,
  switchBusinessSchema,
  verifyOtpSchema,
  loginSchema,
  registerSchema,
  createItemSchema,
  updateItemSchema,
  businessCatalogsResponseSchema,
  businessProfileResponseSchema,
  patchBusinessSchema,
  invoiceSettingsResponseSchema,
  invoiceSettingsCatalogsSchema,
  patchInvoiceSettingsSchema,
  bankAccountResponseSchema,
  bankAccountsResponseSchema,
  createBankAccountSchema,
  patchBankAccountSchema,
  archiveBankAccountSchema,
  bankAccountIdParamsSchema,
  bankAccountsQuerySchema,
  paymentQrResponseSchema,
  membersQuerySchema,
  invitationsQuerySchema,
  userActivitiesQuerySchema,
  userActivityFiltersSchema,
  memberResponseSchema,
  membersResponseSchema,
  invitationsResponseSchema,
  invitationResponseSchema,
  invitationDeliveryResponseSchema,
  userRolesResponseSchema,
  userManagementSummarySchema,
  userActivitiesResponseSchema,
  userActivityStatsResponseSchema,
  createUserInvitationSchema,
  patchMemberSchema,
  memberMutationSchema,
  acceptUserInvitationSchema,
  acceptUserInvitationResponseSchema,
  memberIdParamsSchema,
  createPartyOpeningEntrySchema,
  createPartySchema,
  patchPartySchema,
  partiesQuerySchema,
  partyResponseSchema,
  partiesResponseSchema,
  partyMutationSchema,
  partyIdParamsSchema,
  partyDefinitionsQuerySchema,
  partyDefinitionsResponseSchema,
  createPartyDefinitionSchema,
  renamePartyDefinitionSchema,
  partyDefinitionResponseSchema,
  partyBankDetailsResponseSchema,
  partyBankMutationResponseSchema,
  setPartyBankDetailsSchema,
} from "@pos/contracts";
import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

/**
 * The spec is GENERATED from the same zod schemas the routes validate with.
 *
 * A hand-written openapi.yaml is a second source of truth, and it starts lying
 * the first time someone adds a field. Here, changing a schema changes the docs,
 * because they are the same object.
 */
extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

const bearer = registry.registerComponent("securitySchemes", "bearerAuth", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "JWT",
});

const secured = [{ [bearer.name]: [] }];

/* ---------------------------------------------------------------- */
/* Response shapes                                                   */
/* ---------------------------------------------------------------- */

const errorResponse = registry.register("Error", errorResponseSchema);
const businessSummary = registry.register("BusinessSummary", businessSummarySchema);
const session = registry.register("Session", sessionResponseSchema);

const json = <T extends z.ZodTypeAny>(schema: T) => ({ "application/json": { schema } });
const body = <T extends z.ZodTypeAny>(schema: T) => ({ content: json(schema) });

const failures = {
  400: { description: "Validation failed", content: json(errorResponse) },
  401: { description: "Not authenticated", content: json(errorResponse) },
  403: { description: "Business required or method disabled", content: json(errorResponse) },
};

const userFailures = {
  ...failures,
  404: { description: "Business, member or invitation not found", content: json(errorResponse) },
  409: {
    description:
      "Stale version, duplicate membership/invitation, protected owner, expired invitation or replay conflict",
    content: json(errorResponse),
  },
};
for (const route of [
  {
    key: "users",
    query: membersQuerySchema,
    response: membersResponseSchema,
    summary: "Search and paginate business memberships",
  },
  {
    key: "self",
    response: memberResponseSchema,
    summary: "Read your current membership (any active member)",
  },
  {
    key: "member",
    params: memberIdParamsSchema,
    response: memberResponseSchema,
    summary: "Read a member including revoked state",
  },
  {
    key: "roles",
    response: userRolesResponseSchema,
    summary: "Read assignable roles; detailed permission enforcement deferred",
  },
  {
    key: "summary",
    response: userManagementSummarySchema,
    summary: "Active members, pending invitations and configured capabilities",
  },
  {
    key: "invitations",
    query: invitationsQuerySchema,
    response: invitationsResponseSchema,
    summary: "List invitations without bearer tokens",
  },
  {
    key: "activities",
    query: userActivitiesQuerySchema,
    response: userActivitiesResponseSchema,
    summary: "Read immutable user-management activity history",
  },
  {
    key: "activityStats",
    query: userActivityFiltersSchema,
    response: userActivityStatsResponseSchema,
    summary: "Count activities using the same actor/action/time filters as the list",
  },
] as const)
  registry.registerPath({
    method: "get",
    path: openApiPath(apiRoutes.manageUsers, route.key),
    tags: ["manage-users"],
    security: secured,
    summary: route.summary,
    description:
      "Owner only except own membership. Tenant comes from the verified access JWT. Activity from is inclusive, to exclusive RFC3339; no date bounds means all recorded user-management events. Financial transaction events and subscription policy are separate modules.",
    request: {
      ...("query" in route ? { query: route.query } : {}),
      ...("params" in route ? { params: route.params } : {}),
    },
    responses: { 200: { description: "Result", content: json(route.response) }, ...userFailures },
  });
for (const route of [
  {
    key: "invitations",
    method: "post",
    input: createUserInvitationSchema,
    response: invitationDeliveryResponseSchema,
    summary: "Create a seven-day, phone-bound manual invitation",
    created: true,
  },
  {
    key: "resend",
    method: "post",
    input: memberMutationSchema,
    response: invitationDeliveryResponseSchema,
    summary: "Rotate an invitation token and renew expiry",
  },
  {
    key: "cancel",
    method: "post",
    input: memberMutationSchema,
    response: invitationResponseSchema,
    summary: "Cancel a pending or expired invitation",
  },
  {
    key: "member",
    method: "patch",
    input: patchMemberSchema,
    response: memberResponseSchema,
    summary: "Update business-local display name/email or assigned non-owner role",
  },
  {
    key: "revoke",
    method: "post",
    input: memberMutationSchema,
    response: memberResponseSchema,
    summary: "Revoke a non-owner membership and its online business sessions",
  },
] as const)
  registry.registerPath({
    method: route.method,
    path: openApiPath(apiRoutes.manageUsers, route.key),
    tags: ["manage-users"],
    security: secured,
    summary: route.summary,
    description:
      "Current owner only, rechecked under the business lock. Strict shared schemas; client UUID mutationId, optimistic baseVersion on updates. Identical actor/request retries return the original response. Owner memberships cannot be edited/revoked/promoted through these endpoints. Writes, immutable audit, replay and sanitized sync invalidation commit together. Invitation token is returned only for create/resend, never stored in replay/sync/audit. Manual delivery; no SMS/email is sent. Role labels do not implement granular restrictions yet.",
    request: {
      body: body(route.input),
      ...(route.key === "invitations" ? {} : { params: memberIdParamsSchema }),
    },
    responses: {
      ["created" in route ? 201 : 200]: {
        description: "Saved result or original replay",
        content: json(route.response),
      },
      ...userFailures,
    },
  });
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.accountInvitations, "accept"),
  tags: ["manage-users"],
  security: secured,
  summary: "Accept a signed invitation as its authenticated phone account",
  description:
    "Account authentication, including biz=null, plus a valid capability bound to invitation ID/business/version. No caller-selected tenant. Does not register accounts or change credentials. New users use the configured auth enrollment first. Re-add reuses a revoked membership; old access/refresh tokens remain invalid. Switch business after accepting to obtain its session.",
  request: { params: memberIdParamsSchema, body: body(acceptUserInvitationSchema) },
  responses: {
    200: {
      description: "Accepted invitation and active membership",
      content: json(acceptUserInvitationResponseSchema),
    },
    ...userFailures,
  },
});

const partyFailures = {
  ...failures,
  404: { description: "Business, party or definition not found", content: json(errorResponse) },
  409: {
    description:
      "Stale version, duplicate name or ID, lifecycle restriction or mutation replay conflict",
    content: json(errorResponse),
  },
};
const partyWriteDescription =
  "Current owner only. Send a client-generated mutationId and the last baseVersion for edits. Identical retries return the original response. Data, replay result and sync commit together.";
const partyParams = { params: partyIdParamsSchema };
for (const route of [
  {
    key: "collection",
    method: "get",
    summary: "Search and paginate parties with optional current balances",
    request: { query: partiesQuerySchema },
    response: partiesResponseSchema,
  },
  {
    key: "byId",
    method: "get",
    summary: "Read the party profile and original opening entry",
    request: partyParams,
    response: partyResponseSchema,
  },
  {
    key: "collection",
    method: "post",
    summary: "Create a party with an optional immutable opening entry",
    request: { body: body(createPartySchema) },
    response: partyResponseSchema,
  },
  {
    key: "openingEntry",
    method: "post",
    summary: "Add the original opening entry to an active party without accounting history",
    request: { ...partyParams, body: body(createPartyOpeningEntrySchema) },
    response: partyResponseSchema,
  },
  {
    key: "byId",
    method: "patch",
    summary: "Update a party profile, shipping selection or custom values",
    request: { ...partyParams, body: body(patchPartySchema) },
    response: partyResponseSchema,
  },
  {
    key: "archive",
    method: "post",
    summary: "Archive a party without accounting history",
    request: { ...partyParams, body: body(partyMutationSchema) },
    response: partyResponseSchema,
  },
  {
    key: "restore",
    method: "post",
    summary: "Restore an archived party",
    request: { ...partyParams, body: body(partyMutationSchema) },
    response: partyResponseSchema,
  },
  {
    key: "bankDetails",
    method: "get",
    summary: "Read a party's bank details as current owner",
    request: partyParams,
    response: partyBankDetailsResponseSchema,
  },
  {
    key: "bankDetails",
    method: "patch",
    summary: "Replace or clear party bank metadata as current owner",
    request: { ...partyParams, body: body(setPartyBankDetailsSchema) },
    response: partyBankMutationResponseSchema,
  },
] as const)
  registry.registerPath({
    method: route.method,
    path: openApiPath(apiRoutes.parties, route.key),
    tags: ["parties"],
    security: secured,
    summary: route.summary,
    request: route.request,
    description:
      route.method === "get"
        ? "Reads are scoped to the selected business. Bank details require current owner membership and are excluded from profile and sync payloads."
        : partyWriteDescription,
    responses: {
      [route.method === "post" && route.key === "collection" ? 201 : 200]: {
        description: "Result",
        content: json(route.response),
      },
      ...partyFailures,
    },
  });
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.parties, "balance"),
  tags: ["parties"],
  security: secured,
  summary: "Read derived party balance including the original opening exactly once",
  request: { ...partyParams, query: partyBalanceQuerySchema },
  responses: {
    200: {
      description: "Signed integer paise as of the India calendar date",
      content: json(partyBalanceResponseSchema),
    },
    ...partyFailures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.parties, "ledger"),
  tags: ["parties"],
  security: secured,
  summary: "Read immutable party movements and running balances over a date range",
  request: { ...partyParams, query: partyLedgerQuerySchema },
  responses: {
    200: {
      description: "Opening, closing and paged running balances in signed integer paise",
      content: json(partyLedgerResponseSchema),
    },
    ...partyFailures,
  },
});
for (const route of [
  {
    key: "collection",
    method: "get",
    summary: "Search, filter and sort posted transactions with totals across all matches",
    request: { query: transactionsQuerySchema },
    response: transactionsResponseSchema,
  },
  {
    key: "byId",
    method: "get",
    summary: "Read transaction snapshots and derived settlement status",
    request: partyParams,
    response: transactionResponseSchema,
  },
  {
    key: "collection",
    method: "post",
    summary: "Post an invoice with optional split payments and sales stock allocations",
    request: { body: body(createTransactionSchema) },
    response: transactionResponseSchema,
  },
  {
    key: "preview",
    method: "post",
    summary:
      "Preview resolved invoice defaults, prices, stock availability and totals without posting",
    request: { body: body(previewInvoiceSchema) },
    response: previewInvoiceResponseSchema,
  },
  {
    key: "returns",
    method: "post",
    summary:
      "Return original invoice quantities and stock allocations with historical tax snapshots",
    request: { body: body(createTransactionReturnSchema) },
    response: transactionResponseSchema,
  },
  {
    key: "payments",
    method: "post",
    summary: "Record Payment In or Out with optional allocations and advance",
    request: { body: body(createTransactionPaymentSchema) },
    response: transactionResponseSchema,
  },
  {
    key: "allocations",
    method: "post",
    summary: "Allocate an available advance payment to pending invoices",
    request: { ...partyParams, body: body(allocatePaymentSchema) },
    response: paymentAllocationResponseSchema,
  },
  {
    key: "cancel",
    method: "post",
    summary: "Append a cancellation and reverse ledger and stock effects",
    request: { ...partyParams, body: body(cancelTransactionSchema) },
    response: transactionResponseSchema,
  },
] as const)
  registry.registerPath({
    method: route.method,
    path: openApiPath(apiRoutes.transactions, route.key),
    tags: ["transactions"],
    security: secured,
    summary: route.summary,
    request: route.request,
    description:
      route.method === "get"
        ? "Active business members only. Settlement is derived from immutable payments, returns and cancellations."
        : partyWriteDescription +
          " Financial documents require a registered device and its client-assigned series number. " +
          "Product sales and purchases support stockAllocations with primary-unit qtyMilli, godownId and optional batchId. " +
          "Allocations must sum to the converted line stock quantity and stock deductions require sufficient available stock. " +
          "sellingUnit may select the configured alternative unit; quantity and rate use that selling unit. " +
          "Posted lines retain primaryUnitSnapshot, primaryQtyPerUnitMilli and stockQtyMilli. " +
          "Serialised product invoices use serialSelections with serialId and godownId and snapshot serial numbers. " +
          "Sales returns restore original serials; purchase returns remove selected original serials. " +
          "Linked returns use original invoice-unit quantities, conversions and stock allocations. " +
          "Specify allocations for partial returns across multiple locations. Cancellation reverses saved stock allocations. " +
          "Invoices accept invoiceDiscount (before-tax or after-tax, percentage basis points or amount paise), additionalCharges (named tax-exclusive charges), and signed manualRoundOffPaise from -99 to 99. " +
          "Before-tax invoice discounts require zero item discounts. After-tax discounts include charges and leave tax unchanged. " +
          "Manual rounding and automatic roundOff are mutually exclusive. Posted pricing and line shares are immutable; linked returns refund original charge and discount shares.",
    responses: {
      ...partyFailures,
      [route.method === "post" && ["collection", "returns", "payments"].includes(route.key)
        ? 201
        : 200]: { description: "Result", content: json(route.response) },
      409:
        route.method === "post" && route.key === "collection"
          ? {
              ...partyFailures[409],
              description:
                partyFailures[409].description +
                ". An unpaid sale exceeding the party credit limit returns credit_limit_exceeded.",
            }
          : partyFailures[409],
    },
  });
for (const report of ["outstanding", "ageing"] as const)
  registry.registerPath({
    method: "get",
    path: openApiPath(apiRoutes.reports, report),
    tags: ["reports"],
    security: secured,
    summary:
      report === "outstanding"
        ? "Read invoice outstanding amounts as of a calendar date"
        : "Read per-party invoice ageing with explicit due-date buckets",
    description:
      "Active business members only. Scope is posted invoices. Payments, allocations, returns and cancellations are applied by effective date. Unallocated payments are shown separately and are not automatically assigned. Original opening balances and legacy invoices require their separate settlement/backfill workflows.",
    request: { query: financialReportQuerySchema },
    responses: {
      200: {
        description: "Paginated report with totals over all filtered rows",
        content: json(report === "outstanding" ? outstandingResponseSchema : ageingResponseSchema),
      },
      ...partyFailures,
    },
  });
for (const paths of [apiRoutes.partyCategories, apiRoutes.partyCustomFields]) {
  const kind = paths === apiRoutes.partyCategories ? "party category" : "party custom field";
  for (const route of [
    {
      key: "collection",
      method: "get",
      summary: `List ${kind} definitions`,
      request: { query: partyDefinitionsQuerySchema },
      response: partyDefinitionsResponseSchema,
    },
    {
      key: "collection",
      method: "post",
      summary: `Create a ${kind} definition`,
      request: { body: body(createPartyDefinitionSchema) },
      response: partyDefinitionResponseSchema,
    },
    {
      key: "byId",
      method: "patch",
      summary: `Rename a ${kind} definition`,
      request: { ...partyParams, body: body(renamePartyDefinitionSchema) },
      response: partyDefinitionResponseSchema,
    },
    {
      key: "archive",
      method: "post",
      summary: `Archive a ${kind} definition`,
      request: { ...partyParams, body: body(partyMutationSchema) },
      response: partyDefinitionResponseSchema,
    },
    {
      key: "restore",
      method: "post",
      summary: `Restore a ${kind} definition`,
      request: { ...partyParams, body: body(partyMutationSchema) },
      response: partyDefinitionResponseSchema,
    },
  ] as const)
    registry.registerPath({
      method: route.method,
      path: openApiPath(paths, route.key),
      tags: ["parties"],
      security: secured,
      summary: route.summary,
      request: route.request,
      description:
        route.method === "get"
          ? "Selected-business definitions. Archived definitions are optional."
          : partyWriteDescription,
      responses: {
        [route.method === "post" && route.key === "collection" ? 201 : 200]: {
          description: "Result",
          content: json(route.response),
        },
        ...partyFailures,
      },
    });
}

const bankFailures = {
  ...failures,
  404: { description: "Business or account not found", content: json(errorResponse) },
  409: {
    description: "Version, mutation ID, account ID or selected-account conflict",
    content: json(errorResponse),
  },
};
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.bankAccounts, "collection"),
  tags: ["bank-accounts"],
  security: secured,
  summary: "List the selected business's bank accounts",
  request: { query: bankAccountsQuerySchema },
  description:
    "All business roles may read. Active accounts by default; includeArchived=true includes recoverably archived accounts. No running balance is stored or returned.",
  responses: {
    200: { description: "Accounts", content: json(bankAccountsResponseSchema) },
    ...bankFailures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.bankAccounts, "byId"),
  tags: ["bank-accounts"],
  security: secured,
  summary: "Read a bank account, including archived metadata",
  request: { params: bankAccountIdParamsSchema },
  responses: {
    200: { description: "Account", content: json(bankAccountResponseSchema) },
    ...bankFailures,
  },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.bankAccounts, "collection"),
  tags: ["bank-accounts"],
  security: secured,
  summary: "Create a bank account and optional immutable opening entry",
  request: { body: body(createBankAccountSchema) },
  description:
    "Owner only. Client UUIDs identify account, mutation and optional opening entry. Signed integer paise and an explicit calendar date are preserved as one immutable opening fact. Metadata, opening entry, replay and sync events commit together. Details and UPI are independently optional; neither is verified with a bank or PSP. Replay returns the original 201 response.",
  responses: {
    201: {
      description: "Created account or original replay",
      content: json(bankAccountResponseSchema),
    },
    ...bankFailures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.bankAccounts, "byId"),
  tags: ["bank-accounts"],
  security: secured,
  summary: "Edit active bank account metadata",
  request: { params: bankAccountIdParamsSchema, body: body(patchBankAccountSchema) },
  description:
    "Owner only, optimistic version and actor-bound mutation replay. Omitted fields survive; details replaces the whole details object. Opening entry cannot be edited. Clear Invoice Settings selection before removing its required details or UPI ID.",
  responses: {
    200: {
      description: "Updated account or original replay",
      content: json(bankAccountResponseSchema),
    },
    ...bankFailures,
  },
});
for (const operation of ["archive", "restore"] as const)
  registry.registerPath({
    method: "post",
    path: openApiPath(apiRoutes.bankAccounts, operation),
    tags: ["bank-accounts"],
    security: secured,
    summary:
      operation === "archive"
        ? "Recoverably archive a bank account"
        : "Restore an archived bank account",
    request: { params: bankAccountIdParamsSchema, body: body(archiveBankAccountSchema) },
    description:
      "Owner only. Versioned and replay-safe. Clear both Invoice Settings selectors before archiving. Historical opening entries remain intact. Publishes a bank-account update with archivedAt state.",
    responses: {
      200: { description: "Account or original replay", content: json(bankAccountResponseSchema) },
      ...bankFailures,
    },
  });
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.bankAccounts, "paymentQr"),
  tags: ["bank-accounts"],
  security: secured,
  summary: "Generate a static UPI payment URI and scannable SVG QR",
  request: { params: bankAccountIdParamsSchema },
  description:
    "Active account with UPI required. Generates locally from its UPI ID and holder name (or account name). Contains no amount or transaction reference. No bank verification, payment execution, payment status or external QR service. No-store response includes accountVersion for cache freshness.",
  responses: {
    200: {
      description: "Unverified payment identity with encoded QR",
      content: json(paymentQrResponseSchema),
    },
    ...bankFailures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "invoiceSettingsCatalogs"),
  tags: ["invoice-settings"],
  summary: "Invoice Settings catalogs, limits and implementation capabilities",
  security: secured,
  description:
    "Account sessions may read. IDs are POS-owned. Disabled capabilities identify dependent modules, not plan entitlements.",
  responses: {
    200: { description: "Catalogs", content: json(invoiceSettingsCatalogsSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "itemSettings"),
  tags: ["inventory"],
  summary: "Read business-wide Item Settings",
  security: secured,
  responses: {
    200: {
      description: "Settings, including version 0 defaults",
      content: json(itemSettingsResponseSchema),
    },
    ...failures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.businesses, "itemSettings"),
  tags: ["inventory"],
  summary: "Save business-wide Item Settings",
  description:
    "Owner only. Send the current version and a UUID mutationId. Preferences merge by key, custom definitions merge by ID, and archived definitions retain their IDs.",
  security: secured,
  request: { body: body(patchItemSettingsSchema) },
  responses: {
    200: {
      description: "Saved settings or original replay",
      content: json(itemSettingsResponseSchema),
    },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "invoiceSettings"),
  tags: ["invoice-settings"],
  summary: "Read the selected business's Invoice Settings",
  security: secured,
  description:
    "All business roles may read. A business without stored settings gets explicit schema-v1 defaults, version 0 and null audit metadata. GET performs no write. Bank and QR selections are independent tenant-owned account IDs; media stays null.",
  responses: {
    200: { description: "Complete settings", content: json(invoiceSettingsResponseSchema) },
    404: { description: "Business not found", content: json(errorResponse) },
    ...failures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.businesses, "invoiceSettings"),
  tags: ["invoice-settings"],
  summary: "Update Invoice Settings with version checks and safe retries",
  security: secured,
  description:
    "Owner only. Use the last settings version, including 0 on first save, and a fresh UUID mutationId. Group fields merge; arrays replace in order. Terms document maps merge by document type: null inherits defaultText, empty string suppresses terms. bankAccountId requires an active account with bank details; paymentQrBankAccountId requires an active account with UPI, both in this business. Null clears either selection. No invoice recalculation or historical-document mutation. Settings, original actor-bound replay response and one invoice-settings sync event commit together. Retrying an identical mutation returns its original response even after later edits. Rejects unknown financial/tax/asset controls.",
  request: { body: body(patchInvoiceSettingsSchema) },
  responses: {
    200: {
      description: "Saved settings or original replay response",
      content: json(invoiceSettingsResponseSchema),
    },
    404: { description: "Business not found", content: json(errorResponse) },
    409: { description: "Stale version or mutation ID conflict", content: json(errorResponse) },
    ...failures,
  },
});

/* ---------------------------------------------------------------- */
/* Auth                                                              */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.auth, "config"),
  tags: ["auth"],
  summary: "Enabled authentication method",
  responses: { 200: { description: "Configuration", content: json(authConfigResponseSchema) } },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "registrationOtp"),
  tags: ["auth"],
  summary: "Request a mock signup code",
  description:
    "Development/test password signup only. Use 123456 within five minutes. No SMS is sent.",
  request: { body: body(requestOtpSchema) },
  responses: {
    202: { description: "Mock challenge created", content: json(otpRequestResponseSchema) },
    429: { description: "Too many codes requested", content: json(errorResponse) },
    ...failures,
  },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "register"),
  tags: ["auth"],
  summary: "Create a development password account",
  description:
    "Request the mock code for the same phone first. Use an 8–128 character password. " +
    "Supply a client-generated business ID and name. State code and GSTIN are optional. " +
    "Successful signup creates the business and owner membership, saves it as the login default, and issues business-scoped tokens.",
  request: {
    body: {
      content: {
        "application/json": {
          schema: registerSchema,
          example: {
            phone: "+919876543210",
            password: "demo-password",
            code: "123456",
            business: { id: "01900000-0000-7000-8000-000000000001", name: "Example shop" },
          },
        },
      },
    },
  },
  responses: {
    201: { description: "Account and first business created", content: json(session) },
    409: {
      description: "Account, business ID or device ID conflicts",
      content: json(errorResponse),
    },
    429: { description: "Too many requests" },
    ...failures,
    401: { description: "Missing, expired or incorrect signup code", content: json(errorResponse) },
  },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "login"),
  tags: ["auth"],
  summary: "Sign in with phone and password",
  description:
    "Requires AUTH_METHOD=password. Selects the signup business when it is still accessible. " +
    "Accounts without an accessible business receive an account-scoped session.",
  request: { body: body(loginSchema) },
  responses: {
    200: { description: "Signed in", content: json(session) },
    429: { description: "Too many requests" },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "otpRequest"),
  tags: ["auth"],
  summary: "Send a login code",
  description:
    "Always returns 202, whether or not the number is registered — otherwise this " +
    "endpoint could be used to find out which numbers have accounts.\n\n" +
    "Requires AUTH_METHOD=otp. **In development the code is printed to the API server log.** There is no SMS " +
    "provider wired up, so that log line is how you sign in.",
  request: { body: body(requestOtpSchema) },
  responses: {
    202: {
      description: "Code sent (or silently not, if the number is unknown)",
      content: json(otpRequestResponseSchema),
    },
    429: { description: "Too many codes requested", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "otpVerify"),
  tags: ["auth"],
  summary: "Verify the code and start a session",
  description:
    "Creates the user on first use — there is no separate signup. Registers the " +
    "device and allocates its counter code, which is what lets it number invoices " +
    "offline. Requires AUTH_METHOD=otp.\n\nA user with no business gets real account tokens " +
    "with businessId=null. Create a business, then switch or refresh into it.",
  request: { body: body(verifyOtpSchema) },
  responses: {
    200: { description: "Signed in", content: json(session) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "refresh"),
  tags: ["auth"],
  summary: "Rotate tokens",
  description:
    "Returns a new pair and invalidates the one presented. Presenting an " +
    "already-rotated token means it was captured and replayed, so every token in " +
    "that family is revoked and the device must sign in again.",
  request: { body: body(refreshSchema) },
  responses: { 200: { description: "Rotated", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "switchBusiness"),
  tags: ["auth"],
  summary: "Move this session to another business",
  request: { body: body(switchBusinessSchema) },
  responses: { 200: { description: "Switched", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "logout"),
  tags: ["auth"],
  summary: "Revoke this device's session",
  request: { body: body(refreshSchema) },
  responses: { 204: { description: "Revoked" }, ...failures },
});

/* ---------------------------------------------------------------- */
/* Account                                                           */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.account, "businesses"),
  tags: ["account"],
  summary: "Create a business",
  description:
    "The bootstrap: a new user has a token but no tenant. The caller becomes its " +
    "owner. Send a client-generated UUIDv7 as `id`. State is optional: omitting stateCode stores null in the profile, without inferring a GST jurisdiction. Supplied codes are validated; set a known state later through business profile PATCH.",
  security: secured,
  request: { body: body(createBusinessSchema) },
  responses: {
    201: { description: "Created", content: json(businessCreatedResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.account, "me"),
  tags: ["account"],
  summary: "Who this token says you are",
  security: secured,
  responses: {
    200: {
      description: "Current context",
      content: json(accountContextResponseSchema),
    },
    ...failures,
  },
});

/* ---------------------------------------------------------------- */
/* Business profiles                                                 */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "catalogs"),
  tags: ["businesses"],
  summary: "Versioned business classifications",
  security: secured,
  description:
    "Available to account-only and selected-business sessions. IDs belong to this application.",
  responses: {
    200: { description: "Catalogs", content: json(businessCatalogsResponseSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "current"),
  tags: ["businesses"],
  summary: "Read the selected business profile",
  security: secured,
  description:
    "Business selection comes only from the verified token. All three business roles may read. " +
    "Fetch this after selecting a business to bootstrap its current profile.",
  responses: {
    200: { description: "Profile", content: json(businessProfileResponseSchema) },
    404: { description: "Business not found", content: json(errorResponse) },
    ...failures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.businesses, "current"),
  tags: ["businesses"],
  summary: "Update the selected business profile",
  security: secured,
  description:
    "Owner only. Send mutationId, baseVersion and a nonempty changes object. " +
    "Omission preserves a field; null clears nullable fields; arrays replace the entire field. " +
    "Retries of the same normalized request by the same actor return the stored response, " +
    "even after later edits. Changed payloads/actors using that ID conflict. Unknown fields are rejected. " +
    "gstRegistered=true requires a GSTIN; false requires gstin=null. Format checks do not verify registration. " +
    "Profile version, mutation result and one business sync event commit together. " +
    "Online requests resolve the current membership and role; revocation invalidates its access and refresh sessions.",
  request: { body: body(patchBusinessSchema) },
  responses: {
    200: {
      description: "Updated profile or original replay result",
      content: json(businessProfileResponseSchema),
    },
    404: { description: "Business not found", content: json(errorResponse) },
    409: { description: "Stale version or reused mutation ID", content: json(errorResponse) },
    ...failures,
  },
});

/* ---------------------------------------------------------------- */
/* Items                                                             */
/* ---------------------------------------------------------------- */

const itemIdParam = z.object({
  id: uuidSchema.openapi({ param: { name: "id", in: "path" } }),
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "List items",
  description: "Scoped to the business in your token. Soft-deleted items are excluded.",
  security: secured,
  responses: {
    200: { description: "Items", content: json(itemsResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "Create an item",
  description:
    "Money is integer **paise** and rates are **basis points** — ₹99.50 is " +
    "`9950`, and 18% GST is `1800`. Devices create items offline, so `id` is " +
    "generated by the client. Batch and serial opening data is saved as item setup only. " +
    "The image field accepts a placeholder marker.",
  security: secured,
  request: { body: body(createItemSchema) },
  responses: {
    201: { description: "Created", content: json(itemResponseSchema) },
    ...failures,
  },
});

registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.items, "byId"),
  tags: ["items"],
  summary: "Update an item",
  description:
    "Send the `baseVersion` you last read. If it no longer matches, the item " +
    "changed on the server and you get a 409 rather than a silent overwrite. " +
    "Omit tracking, customFields or image to preserve them. Sending tracking or customFields " +
    "replaces that collection, and image can be cleared with null.",
  security: secured,
  request: { params: itemIdParam, body: body(updateItemSchema) },
  responses: {
    200: { description: "Updated", content: json(itemResponseSchema) },
    409: { description: "Changed on the server", content: json(errorResponse) },
    ...failures,
  },
});

registry.registerPath({
  method: "delete",
  path: openApiPath(apiRoutes.items, "byId"),
  tags: ["items"],
  summary: "Delete an item (soft)",
  description: "The row stays — invoices reference it, and other devices need the tombstone.",
  security: secured,
  request: { params: itemIdParam },
  responses: { 204: { description: "Deleted" }, ...failures },
});

/* ---------------------------------------------------------------- */
/* Sync                                                              */
/* ---------------------------------------------------------------- */

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.sync, "pull"),
  tags: ["sync"],
  summary: "Changes since a cursor",
  description:
    "Returns this business's changes with `seq > since`, oldest first. Store " +
    "`nextSeq` and send it back next time. Keep pulling while `hasMore` is true.",
  security: secured,
  request: {
    query: pullQuerySchema,
  },
  responses: {
    200: {
      description: "Changes",
      content: json(pullResponseSchema),
    },
    ...failures,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.ops, "health"),
  tags: ["ops"],
  summary: "Liveness, including a database round-trip",
  responses: {
    200: { description: "Healthy", content: json(healthResponseSchema) },
    503: { description: "Database unreachable", content: json(healthResponseSchema) },
  },
});

const inventoryReads = [
  [
    "serials",
    "Read serial stock availability and location",
    itemSerialQuerySchema,
    itemSerialListResponseSchema,
  ],
  [
    "batches",
    "Search item batches and read stock by godown",
    itemBatchListQuerySchema,
    itemBatchListResponseSchema,
  ],
  ["catalog", "List inventory items with current stock", undefined, inventoryListResponseSchema],
  ["godowns", "List main, active and archived godowns", undefined, godownsResponseSchema],
  ["balances", "Read item stock by godown", stockBalanceQuerySchema, stockBalanceResponseSchema],
  [
    "history",
    "Read paginated item stock movements",
    stockHistoryQuerySchema,
    stockHistoryResponseSchema,
  ],
] as const;
for (const [key, summary, query, response] of inventoryReads) {
  registry.registerPath({
    method: "get",
    path: openApiPath(apiRoutes.inventory, key),
    summary,
    tags: ["inventory"],
    security: secured,
    ...(query ? { request: { query } } : {}),
    responses: { 200: { description: "Inventory data", content: json(response) }, ...failures },
  });
}

const inventoryWrites = [
  [
    "serials",
    "post",
    "Post opening stock for selected serials",
    itemSerialOpeningSchema,
    itemSerialOpeningResponseSchema,
  ],
  [
    "batches",
    "post",
    "Save, transfer or archive a batch",
    itemBatchMutationSchema,
    itemBatchMutationResponseSchema,
  ],
  ["godowns", "post", "Create an additional godown", createGodownSchema, godownResponseSchema],
  [
    "godown",
    "patch",
    "Update, archive or restore a godown",
    patchGodownSchema,
    godownResponseSchema,
  ],
  [
    "opening",
    "post",
    "Record opening stock at a godown",
    openingStockSchema,
    stockWriteResponseSchema,
  ],
  [
    "adjustment",
    "post",
    "Record a signed stock adjustment",
    adjustStockSchema,
    stockWriteResponseSchema,
  ],
  [
    "transfer",
    "post",
    "Transfer stock between godowns atomically",
    transferStockSchema,
    stockWriteResponseSchema,
  ],
] as const;
for (const [key, method, summary, body, response] of inventoryWrites) {
  registry.registerPath({
    method,
    path: openApiPath(apiRoutes.inventory, key),
    summary,
    description:
      "Requires current business owner membership. Retry with the same mutation ID and request.",
    tags: ["inventory"],
    security: secured,
    request: {
      body: { required: true, content: json(body) },
      ...(key === "godown" ? { params: z.object({ id: uuidSchema }) } : {}),
    },
    responses: {
      [method === "patch" ? 200 : 201]: { description: "Saved", content: json(response) },
      ...failures,
    },
  });
}

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.account, "profile"),
  tags: ["account"],
  summary: "Read your personal account profile",
  security: secured,
  description:
    "Available with an account-only or business token. Identity comes from the verified token.",
  responses: {
    200: { description: "Account profile", content: json(accountProfileResponseSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.account, "profile"),
  tags: ["account"],
  summary: "Update your name or email",
  security: secured,
  description:
    "Self only. Send mutationId, baseVersion and changes. Email may be cleared with null and is unverified contact metadata. Phone is read-only. Retries return the original response.",
  request: { body: { required: true, content: json(patchAccountProfileSchema) } },
  responses: {
    200: { description: "Saved profile", content: json(accountProfileResponseSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.items, "categories"),
  tags: ["items"],
  summary: "List item categories",
  security: secured,
  responses: {
    200: { description: "Item categories", content: json(itemCategoriesResponseSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.items, "categories"),
  tags: ["items"],
  summary: "Create an item category",
  security: secured,
  request: { body: { required: true, content: json(createItemCategorySchema) } },
  responses: {
    201: { description: "Created", content: json(itemCategoryResponseSchema) },
    ...failures,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.items, "category"),
  tags: ["items"],
  summary: "Rename, archive or restore an item category",
  security: secured,
  request: {
    params: z.object({ id: uuidSchema }),
    body: { required: true, content: json(updateItemCategorySchema) },
  },
  responses: {
    200: { description: "Saved", content: json(itemCategoryResponseSchema) },
    ...failures,
  },
});

export function buildOpenApiDocument() {
  return new OpenApiGeneratorV3(registry.definitions).generateDocument({
    openapi: "3.0.3",
    info: {
      title: "POS API",
      version: "0.1.0",
      description:
        "GST billing backend.\n\n" +
        "### Signing in\n" +
        "1. `GET /auth/config` identifies the selected method (password by default).\n" +
        "2. For development signup, request a code with `POST /auth/register/otp/request`. Submit phone, password, code 123456 and business details to `POST /auth/register`.\n" +
        "3. Returning users use `/auth/login`. Paste the access token into **Authorize**.\n" +
        "4. Account-only sessions can create a business with `POST /account/businesses` and select it with `POST /auth/switch-business`.\n" +
        "OTP sign-in routes require AUTH_METHOD=otp. Production SMS delivery is not configured.\n\n" +
        "### Conventions\n" +
        "- Money is an integer number of **paise**. ₹1,181.00 is `118100`.\n" +
        "- Quantities are integers scaled by 1000. 1.5 kg is `1500`.\n" +
        "- Tax rates are **basis points**. 18% is `1800`.\n" +
        "- Ids are client-generated UUIDv7, because devices create records offline.",
    },
    servers: [{ url: "/" }],
    tags: [
      {
        name: "auth",
        description: "Phone + password in development. OTP is an explicitly selected alternative.",
      },
      { name: "account", description: "The user, and the businesses they can open." },
      { name: "businesses", description: "Selected-business profile and classification catalogs." },
      {
        name: "invoice-settings",
        description: "Versioned invoice preferences and tenant-owned bank selections.",
      },
      {
        name: "parties",
        description: "Customer and supplier profiles, addresses, definitions and bank metadata.",
      },
      {
        name: "bank-accounts",
        description: "Bank metadata, immutable opening entries and static UPI QR.",
      },
      {
        name: "manage-users",
        description:
          "Business memberships, manual invitations and immutable management activity. Granular permissions deferred.",
      },
      { name: "items", description: "Product catalogue." },
      { name: "inventory", description: "Godowns, stock balances and movements." },
      { name: "sync", description: "Offline change feed." },
      { name: "ops", description: "Health." },
    ],
  });
}

for (const route of [
  {
    method: "get",
    key: "pricing",
    schema: undefined,
    summary: "Read wholesale and party-specific item prices",
  },
  {
    method: "patch",
    key: "pricing",
    schema: patchItemPricingSchema,
    summary: "Set or clear wholesale pricing",
  },
  {
    method: "put",
    key: "partyPrice",
    schema: putItemPartyPriceSchema,
    summary: "Create or replace a party-specific item price",
  },
  {
    method: "delete",
    key: "partyPrice",
    schema: deleteItemPartyPriceSchema,
    summary: "Remove a party-specific item price",
  },
] as const)
  registry.registerPath({
    method: route.method,
    path: openApiPath(apiRoutes.items, route.key),
    tags: ["items"],
    security: secured,
    summary: route.summary,
    description:
      "Tenant-scoped price metadata. Current members can read; current owners can write. Writes require mutationId and the whole pricing resource baseVersion, return the new resource, and publish one atomic item-pricing sync event. Wholesale quantities use primary-unit thousandths, with an inclusive minimum boundary. Prices are primary-unit paise, with independent tax-inclusivity. Set wholesale to null to clear. Party prices need an active party from the same business. Automatic advanced pricing for batched items remains unsupported. Preview applies enabled pricing settings; explicit invoice rates are preserved. Party-over-wholesale precedence is a POS policy pending reference verification.",
    request: {
      params:
        route.key === "partyPrice"
          ? z.object({ id: uuidSchema, partyId: uuidSchema })
          : itemIdParam,
      ...(route.schema ? { body: body(route.schema) } : {}),
    },
    responses: {
      200: { description: "Versioned item pricing", content: json(itemPricingResponseSchema) },
      ...partyFailures,
    },
  });

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.transactions, "revisions"),
  tags: ["transactions"],
  security: secured,
  summary: "Revise an unpaid sales invoice without overwriting its original facts",
  description:
    "Owner and registered device required. Keeps party, issue date and number. Requires baseVersion and no initial payments, active allocations or return history. Appends revision, stock corrections, ledger delta and sync atomically.",
  request: { params: partyParams.params, body: body(reviseInvoiceSchema) },
  responses: {
    201: { description: "Updated invoice snapshot", content: json(transactionResponseSchema) },
    ...partyFailures,
  },
});
registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.transactions, "revisions"),
  tags: ["transactions"],
  security: secured,
  summary: "Read paged immutable invoice revision history",
  request: { params: partyParams.params, query: invoiceHistoryQuerySchema },
  responses: {
    200: {
      description: "Original and revised snapshots",
      content: json(invoiceHistoryResponseSchema),
    },
    ...partyFailures,
  },
});
