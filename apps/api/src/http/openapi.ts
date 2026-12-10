import { registerStaffPaths } from "./staff-openapi.ts";
import { registerQuotationPaths } from "./quotations-openapi.ts";
import { registerCashBankPaths } from "./cash-bank-openapi.ts";
import { registerOfflinePaths } from './offline-openapi.ts';
import { registerDownloadPaths } from './download-openapi.ts';
import { registerUploadPaths } from './upload-openapi.ts';
import { registerOnlineOrderPaths } from "./online-orders-openapi.ts";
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
  inventorySearchQuerySchema,
  inventorySearchResponseSchema,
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
  deleteItemSchema,
  restoreItemSchema,
  itemActivityResponseSchema,
  businessCatalogsResponseSchema,
  businessProfileResponseSchema,
  patchBusinessSchema,
  emptyQuerySchema,
  defaultOnlineStoreValues,
  onlineStoreSettingsResponseSchema,
  patchOnlineStoreSchema,
  storefrontCatalogQuerySchema,
  storefrontCatalogResponseSchema,
  storefrontParamsSchema,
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
  partySummaryQuerySchema, partySummaryResponseSchema,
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
  403: {
    description: "Business required, current role insufficient, or method disabled",
    content: json(errorResponse),
  },
  503: {
    description:
      "Database connection interrupted (database_unavailable). The operation may already have committed: retain the original mutationId, version and payload and retry the same operation, never create a replacement financial write.",
    content: json(errorResponse),
  },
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
      "Current owner only, rechecked under the business lock. Strict shared schemas; client UUID mutationId, optimistic baseVersion on updates. Identical actor/request retries return the original response. Owner memberships cannot be edited/revoked/promoted through these endpoints. Writes, immutable audit, replay and sanitized sync invalidation commit together. Invitation token is returned only for create/resend, never stored in replay/sync/audit. Manual delivery; no SMS/email is sent. Role labels do not implement granular restrictions yet." +
      (route.key === "member" || route.key === "revoke"
        ? " Assigning the Staff role adds or links a Staff Attendance record for this business. Removing the role or revoking access deactivates attendance-only records. Existing attendance and staff with configured payroll are retained."
        : ""),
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
    "Account authentication, including biz=null, plus a valid capability bound to invitation ID/business/version. No caller-selected tenant. Does not register accounts or change credentials. New users use the configured auth enrollment first. Re-add reuses a revoked membership; old access/refresh tokens remain invalid. Switch business after accepting to obtain its session. Accepting with the Staff role adds or links a Staff Attendance record in that business even when pay is not configured.",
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
const partyListExample = {
  parties: [{
    id: "01900000-0000-7000-8000-000000000001", businessId: "01900000-0000-7000-8000-000000000002",
    name: "Sample customer", type: "customer", phone: null, categoryId: null, version: 1,
    createdAt: "2026-11-30T00:00:00.000Z", updatedAt: "2026-11-30T00:00:00.000Z", archivedAt: null,
    balancePaise: 100000,
  }], totalCount: 3, page: 1, perPage: 1,
};
const partySummaryExample = {
  scope: "active-parties", asOfDate: "2026-11-30", totalParties: 5,
  toCollectPaise: 100000, toPayPaise: 500000,
  overdueReceivablePaise: 25000, overduePayablePaise: 0,
};
const partyListDescription = "Current members of the selected business can read. Authorization: Bearer business access token; no tenant headers/body. All query parameters are optional; their defaults and bounds appear below. Name/phone, category, type, archive and balance-direction filters apply before sorting and pagination. sortBy=balance compares signed net balances, not absolute values; ties use UUID ascending. includeBalance=true returns server-calculated row balances through asOfDate (default today in Asia/Kolkata). The ledger combines openings, sales, purchases, payments, returns and reversals once. Current profile/archive state is used even for a past financial cut-off. totalCount counts every matching row, not this page or the whole business. Call GET /parties/summary separately for cards; never sum page balances. An empty/out-of-range page returns parties=[] while retaining the matching totalCount. Row IDs open GET /parties/{id}; version is the profile edit baseVersion. balancePaise and financial summaries are calculated values, never client input.";
registry.registerPath({
  method: "get", path: openApiPath(apiRoutes.parties, "summary"), tags: ["parties"], security: secured,
  summary: "Read whole-business party totals independently of table pages and filters",
  description: "Call on the Parties page to populate All Parties, To Collect and To Pay cards. Current business members may read, including staff under the existing policy; granular permissions remain deferred. Send Authorization: Bearer business-access-token. Only optional asOfDate is accepted: YYYY-MM-DD inclusive, default today in Asia/Kolkata. No body, party ID, search, category, type, archive, sort or page parameter is accepted. The selected business comes only from the verified token. scope=active-parties means all currently active profiles; totalParties includes settled parties. Financial facts are cut off at asOfDate, but profile/archive status is current. Positive net party balances are summed into toCollectPaise and negative balances as positive toPayPaise; amounts across different parties are never netted together and direction is independent of customer/supplier type. Overdue amounts instead use the existing outstanding report rules for unpaid sales/purchase invoices whose due date is strictly earlier than asOfDate, after dated payments/allocations/returns/revisions/cancellations. They exclude opening balances, undated invoices and unapplied advances and can differ from net balances. Every amount is integer paise, calculated by the server. Read only, Cache-Control: no-store, no financial/sync writes. Keep the same summary when table filters/pages change; refresh after party lifecycle/opening or financial changes. For filtered rows call GET /parties; for supporting invoices use GET /reports/outstanding with direction=receivable or payable and the same asOfDate (that report also includes archived profiles, so compare active-party records only).",
  request: { query: partySummaryQuerySchema },
  responses: {
    200: { description: "Whole-business active-party totals, including zero totals for an empty business", content: { "application/json": {
      schema: partySummaryResponseSchema,
      examples: { balances: { value: partySummaryExample }, empty: { value: { ...partySummaryExample, totalParties: 0, toCollectPaise: 0, toPayPaise: 0, overdueReceivablePaise: 0, overduePayablePaise: 0 } } },
    } } },
    400: { description: "validation_failed: invalid date/unknown query such as page or categoryId. Correct the fields in error.issues (path, code, message and type-specific details).", content: json(errorResponse) },
    401: { description: "unauthorized: missing/invalid/expired bearer token; refresh/sign in.", content: json(errorResponse) },
    403: { description: "forbidden: no selected business or membership revoked; select an accessible business/sign in.", content: json(errorResponse) },
    404: { description: "not_found: selected business no longer exists; reload business selection.", content: json(errorResponse) },
    500: { description: "internal_error: unexpected failure or a total exceeds safe integer paise. No partial/rounded totals returned; retry/report persistent failure.", content: json(errorResponse) },
    503: { description: "database_unavailable: temporary database failure; retry the read. Errors use {error:{code,message?,issues?}}; no SQL/credentials are returned.", content: json(errorResponse) },
  },
});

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
      route.method === "get" && route.key === "collection"
        ? partyListDescription
        : route.method === "get"
        ? "Reads are scoped to the selected business. Bank details require current owner membership and are excluded from profile and sync payloads."
        : partyWriteDescription,
    responses: {
      [route.method === "post" && route.key === "collection" ? 201 : 200]: {
        description: "Result",
        content: route.method === "get" && route.key === "collection"
          ? { "application/json": { schema: route.response, examples: {
            balances: { summary: "GET /parties?includeBalance=true&perPage=1&sortBy=balance&sortOrder=desc", value: partyListExample },
            empty: { summary: "No matches or page beyond final match", value: { parties: [], totalCount: 0, page: 1, perPage: 25 } },
            legacy: { summary: "Without includeBalance, balancePaise is omitted", value: { ...partyListExample, parties: partyListExample.parties.map(({ balancePaise: _balance, ...party }) => party) } },
          } } }
          : json(route.response),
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
  description:
    "Load the net amount the selected customer or supplier owes as of a date. Positive means you are owed money. Negative means you owe the party. Use the ledger to explain individual movements.",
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
  description:
    "Use this for a party statement. Select a date range, then page through the ledger. Show the opening and closing balances with each recorded movement.",
  request: { ...partyParams, query: partyLedgerQuerySchema },
  responses: {
    200: {
      description: "Opening, closing and paged running balances in signed integer paise",
      content: json(partyLedgerResponseSchema),
    },
    ...partyFailures,
  },
});
const transactionParams = {
  params: partyIdParamsSchema.extend({
    id: uuidSchema.describe(
      "ID of the posted transaction from the transaction list or write response.",
    ),
  }),
};
const transactionFailures = {
  ...failures,
  400: {
    description:
      "Invalid request or invoice data. Correct the fields indicated in the error and try again.",
    content: json(errorResponse),
  },
  403: {
    description:
      "A selected business is required. Transaction writes and previews require the current owner.",
    content: json(errorResponse),
  },
  404: {
    description:
      "The transaction or a referenced record was not found in the selected business. Refresh the relevant list or check the supplied IDs.",
    content: json(errorResponse),
  },
  409: {
    description:
      "The operation conflicts with saved data. Reload the current document or stock before correcting the request. A changed payload cannot reuse a previous mutationId.",
    content: json(errorResponse),
  },
};
const invoiceExample = {
  id: "019ab001-0000-7000-8000-000000000001",
  mutationId: "019ab001-0000-7000-8000-000000000002",
  partyId: "019ab001-0000-7000-8000-000000000003",
  kind: "sale",
  number: "INV/C1/2627/0001",
  date: "2026-11-26",
  supplyType: "intra",
  lines: [
    {
      id: "019ab001-0000-7000-8000-000000000004",
      itemId: "019ab001-0000-7000-8000-000000000005",
      qtyMilli: 1000,
      ratePaise: 10000,
      gstRateBp: 1800,
    },
  ],
} satisfies z.input<typeof createTransactionSchema>;

const invoiceExampleResponses = Object.fromEntries(
  (["intra", "inter"] as const).map((supplyType) => {
    const split = supplyType === "intra";
    const totals = {
      taxablePaise: 10000,
      cgstPaise: split ? 900 : 0,
      sgstPaise: split ? 900 : 0,
      igstPaise: split ? 0 : 1800,
      cessPaise: 0,
      subTotalPaise: 11800,
      roundOffPaise: 0,
      totalPaise: 11800,
    };
    const line = invoiceExample.lines[0]!;
    const example = {
      transaction: {
        id: invoiceExample.id,
        version: 1,
        businessId: "019ab001-0000-7000-8000-000000000006",
        createdByUserId: "019ab001-0000-7000-8000-000000000007",
        deviceId: "019ab001-0000-7000-8000-000000000008",
        kind: invoiceExample.kind,
        number: invoiceExample.number,
        date: invoiceExample.date,
        partyId: invoiceExample.partyId,
        partyNameSnapshot: "Example Customer",
        partyGstinSnapshot: null,
        partyAddressSnapshot: null,
        shippingAddressId: null,
        shippingAddressSnapshot: null,
        dueDate: null,
        supplyType,
        sourceId: null,
        note: "",
        lines: [
          {
            ...line,
            cessRateBp: 0,
            discountPaise: 0,
            rateIsInclusive: false,
            itemTypeSnapshot: "service",
            nameSnapshot: "Consultation",
            hsnSnapshot: "9983",
            unitSnapshot: "OTH",
            primaryUnitSnapshot: "OTH",
            primaryQtyPerUnitMilli: 1000,
            stockQtyMilli: 1000,
            sourceLineId: null,
            grossPaise: 10000,
            taxablePaise: totals.taxablePaise,
            cgstPaise: totals.cgstPaise,
            sgstPaise: totals.sgstPaise,
            igstPaise: totals.igstPaise,
            cessPaise: totals.cessPaise,
            totalPaise: totals.totalPaise,
          },
        ],
        payments: [],
        totals,
        balanceEffectPaise: 11800,
        createdAt: "2026-11-26T08:00:00.000Z",
      },
      cancellation: null,
      settledPaise: 0,
      remainingPaise: 11800,
      unallocatedPaise: 0,
      isOverdue: false,
      status: "unpaid",
    } satisfies z.input<typeof transactionResponseSchema>;
    return [
      split ? "intraState" : "interState",
      {
        summary: split ? "Unpaid same-state invoice" : "Unpaid different-state invoice",
        value: example,
      },
    ];
  }),
);

for (const route of [
  {
    key: "collection",
    method: "get",
    summary: "Search, filter and sort posted transactions with totals across all matches",
    description:
      "Use this to build the transaction list. Active members can filter by party, type, status and date. The summary covers all matching documents across pages. Use the returned transaction.id to open a document.",
    request: { query: transactionsQuerySchema },
    response: transactionsResponseSchema,
  },
  {
    key: "byId",
    method: "get",
    summary: "Read transaction snapshots and derived settlement status",
    description:
      "Use the transaction ID from the list or from a write response. Active members get current settlement, cancellation and overdue details alongside the saved document. Refresh after a payment, return or cancellation.",
    request: transactionParams,
    response: transactionResponseSchema,
  },
  {
    key: "collection",
    method: "post",
    summary: "Post an invoice with optional split payments and sales stock allocations",
    description:
      "Owners post a sale or purchase here. Start with POST /transactions/preview where possible. When canPost is true, copy its input and add mutationId and the document number from the registered device. The server validates the GST split, stock and payments again. Split payments are optional and cannot exceed the total. After posting, use transaction.id to view the document or create a linked return.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: createTransactionSchema,
            examples: {
              intraState: { summary: "Same state (CGST + SGST)", value: invoiceExample },
              interState: {
                summary: "Different states (IGST)",
                value: { ...invoiceExample, supplyType: "inter" },
              },
            },
          },
        },
      },
    },
    response: transactionResponseSchema,
  },
  {
    key: "preview",
    method: "post",
    summary:
      "Preview resolved invoice defaults, prices, stock availability and totals without posting",
    description:
      "Owners use this after choosing a party, date and invoice lines. Omit supplyType to resolve it from saved states, and omit line pricing fields to use applicable defaults. Display invoice.totals, issues and warnings. A tax-inclusive line keeps its discounted price before invoice-level adjustments. For example, one ₹100 line inclusive of 18% intra-state GST has taxablePaise=8475, cgstPaise=762, sgstPaise=763 and totalPaise=10000. Resolve all blockers before posting. Preview saves no document and reserves no stock.",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: previewInvoiceSchema,
            example: {
              id: invoiceExample.id,
              partyId: invoiceExample.partyId,
              kind: invoiceExample.kind,
              date: invoiceExample.date,
              lines: invoiceExample.lines.map(({ id, itemId, qtyMilli }) => ({
                id,
                itemId,
                qtyMilli,
              })),
            },
          },
        },
      },
    },
    response: previewInvoiceResponseSchema,
  },
  {
    key: "returns",
    method: "post",
    summary:
      "Return original invoice quantities and stock allocations with historical tax snapshots",
    description:
      "Owners use the original invoice ID as sourceId and original line IDs as sourceLineId. Quantities use the original selling units. Use the original stock locations, batches or serials when applicable. The server uses the original prices and taxes, and prevents returning more than the available original quantity. If an originally unbatched item has since been converted, the historical source allocation stays unchanged and the server posts the return to the conversion batch at the original godown. Use a date on or after conversion.",
    request: { body: body(createTransactionReturnSchema) },
    response: transactionResponseSchema,
  },
  {
    key: "payments",
    method: "post",
    summary: "Record Payment In or Out with optional allocations and advance",
    description:
      "Owners record incoming customer payments or outgoing supplier payments. Payment In can be applied to sales, and Payment Out to purchases, for the same party. Leave allocations empty to hold the full amount as an advance. This records the payment without initiating a transfer.",
    request: { body: body(createTransactionPaymentSchema) },
    response: transactionResponseSchema,
  },
  {
    key: "allocations",
    method: "post",
    summary: "Allocate an available advance payment to pending invoices",
    description:
      "Owners pass the standalone payment ID in the URL and each target invoice ID in the body. Each amount is limited by the available advance and the invoice balance. Refresh the affected invoices to show their new settlement status.",
    request: { ...transactionParams, body: body(allocatePaymentSchema) },
    response: paymentAllocationResponseSchema,
  },
  {
    key: "cancel",
    method: "post",
    summary: "Append a cancellation and reverse ledger and stock effects",
    description:
      "Owners pass the document ID in the URL and give a cancellation date and reason. The server adds a cancellation record and reverses the associated balance and stock effects. For originally unbatched stock that was later converted, use a cancellation date on or after conversion. The stock reversal uses the conversion batch at the original godown. If stock is short for a reversal that removes units, transfer the required quantity back before retrying. Reload the document to see the cancelled status.",
    request: { ...transactionParams, body: body(cancelTransactionSchema) },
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
      route.description +
      (route.method === "post" && route.key !== "preview"
        ? " For an identical retry, keep the same mutationId and payload."
        : ""),
    responses: {
      ...transactionFailures,
      [route.method === "post" && ["collection", "returns", "payments"].includes(route.key)
        ? 201
        : 200]:
        route.method === "post" && route.key === "collection"
          ? {
              description: "Posted invoice and current settlement status",
              content: {
                "application/json": { schema: route.response, examples: invoiceExampleResponses },
              },
            }
          : { description: "Result", content: json(route.response) },
      409:
        route.method === "post" && route.key === "collection"
          ? {
              ...transactionFailures[409],
              description:
                transactionFailures[409].description +
                ". An unpaid sale exceeding the party credit limit returns credit_limit_exceeded.",
            }
          : transactionFailures[409],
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
  description:
    "Use the bank account ID from the bank list. Archived accounts remain readable so historical transactions can still show their references.",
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
  description:
    "Load the selected business settings before showing item pricing and invoice options. Keep the returned version for edits.",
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

registerStaffPaths(registry);
registerQuotationPaths(registry);
registerCashBankPaths(registry);
registerOfflinePaths(registry);
registerDownloadPaths(registry);
registerUploadPaths(registry);
registerOnlineOrderPaths(registry, invoiceExample, invoiceExampleResponses.intraState!.value);

const unsavedStoreExample = {
  onlineStore: {
    businessId: "01990000-0000-7000-8000-000000000001",
    slug: null,
    published: false,
    version: 0,
    updatedAt: null,
    updatedByUserId: null,
    values: defaultOnlineStoreValues,
  },
};
const publishStoreExample = {
  mutationId: "01990000-0000-7000-8000-000000000002",
  baseVersion: 0,
  changes: {
    slug: "balaji-demo",
    published: true,
    tagline: "Your neighbourhood shop",
    minOrderPaise: 5000,
    deliveryChargePaise: 1000,
    freeDeliveryFromPaise: 50000,
  },
};
const publishedStoreExample = {
  onlineStore: {
    ...unsavedStoreExample.onlineStore,
    slug: "balaji-demo",
    published: true,
    version: 1,
    updatedAt: "2026-11-30T10:00:00.000Z",
    updatedByUserId: "01990000-0000-7000-8000-000000000003",
    values: {
      ...defaultOnlineStoreValues,
      tagline: "Your neighbourhood shop",
      minOrderPaise: 5000,
      deliveryChargePaise: 1000,
      freeDeliveryFromPaise: 50000,
    },
  },
};
const publicStoreExample = {
  slug: "balaji-demo",
  name: "Balaji Demo",
  phone: null,
  tagline: "Your neighbourhood shop",
  orderPolicy: null,
  minOrderPaise: 5000,
  deliveryChargePaise: 1000,
  freeDeliveryFromPaise: 50000,
  limitOrdersToStock: true,
  deliveryGstRateBp: 0,
  paymentMethods: ["cod"],
};

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.businesses, "onlineStore"),
  tags: ["online-store"],
  summary: "Read the selected business's online store settings",
  description:
    "Any active business member can read these settings using the selected-business Bearer token. Call before editing and use the returned version as baseVersion. A new business gets unpublished defaults at version 0. The read creates no settings row.",
  security: secured,
  request: { query: emptyQuerySchema },
  responses: {
    200: {
      description: "Current settings, or unpublished defaults before the first save",
      content: {
        "application/json": {
          schema: onlineStoreSettingsResponseSchema,
          examples: {
            unsaved: { value: unsavedStoreExample },
            published: { value: publishedStoreExample },
          },
        },
      },
    },
    ...failures,
    403: {
      description:
        "business_required, membership_revoked or forbidden. Select a business with an active membership.",
      content: json(errorResponse),
    },
    404: {
      description: "not_found. The selected business is unavailable.",
      content: json(errorResponse),
    },
    500: {
      description: "internal_error. Retry later if the failure was transient.",
      content: json(errorResponse),
    },
  },
});

registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.businesses, "onlineStore"),
  tags: ["online-store"],
  summary: "Save and publish or unpublish an online store",
  description:
    "Current owner only. Send the version from GET or PATCH and only the settings you want to change. A non-null slug is reserved even when unpublished. Set published false to disable the catalogue and slug null to release the URL. The settings, replay record and a small sync event commit together. Reuse the original request and mutationId after a lost response. A published store needs COD or an active UPI account. Collections are recorded separately through Payment In.",
  security: secured,
  request: {
    query: emptyQuerySchema,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: patchOnlineStoreSchema,
          examples: {
            publish: { value: publishStoreExample },
            unpublish: {
              value: {
                mutationId: "01990000-0000-7000-8000-000000000004",
                baseVersion: 1,
                changes: { published: false },
              },
            },
          },
        },
      },
    },
  },
  responses: {
    200: {
      description:
        "Saved settings with the next version, or the original response on an identical authorized retry",
      content: {
        "application/json": {
          schema: onlineStoreSettingsResponseSchema,
          examples: {
            published: { value: publishedStoreExample },
            unpublished: {
              value: {
                onlineStore: {
                  ...publishedStoreExample.onlineStore,
                  published: false,
                  version: 2,
                  updatedAt: "2026-11-30T10:10:00.000Z",
                },
              },
            },
          },
        },
      },
    },
    ...failures,
    400: {
      description:
        "validation_failed for invalid fields or bad_request when a published store lacks a slug or payment mode, or the selected UPI account is ineligible. Correct the input and retry.",
      content: json(errorResponse),
    },
    403: {
      description:
        "business_required, membership_revoked or forbidden. Select the business and use its current owner session.",
      content: json(errorResponse),
    },
    404: {
      description: "not_found. The selected business is unavailable.",
      content: json(errorResponse),
    },
    409: {
      description:
        "conflict. Reload settings on a stale version, pick another slug if taken, or use a fresh mutation ID for a changed request.",
      content: json(errorResponse),
    },
    500: {
      description: "internal_error. If retrying, keep the same mutation ID and request.",
      content: json(errorResponse),
    },
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.storefronts, "catalog"),
  tags: ["online-store"],
  summary: "Browse a published store's public catalogue",
  description:
    "No Bearer token required. Use the slug from the store URL. The catalogue returns only active online-visible items and their public fields, with availability from recorded Main Godown movements. Products can be hidden when out of stock. Services have null stock. An eligible store with no matching items returns an empty page. Pass nextOffset with the same filter and page size to continue. For example, GET /storefronts/balaji-demo/catalog?q=rice&limit=30.",
  request: { params: storefrontParamsSchema, query: storefrontCatalogQuerySchema },
  responses: {
    200: {
      description: "Store metadata and one page of matching public items",
      content: {
        "application/json": {
          schema: storefrontCatalogResponseSchema,
          examples: {
            matchingItems: {
              value: {
                store: publicStoreExample,
                categories: [{ id: "01990000-0000-7000-8000-000000000006", name: "Groceries" }],
                items: [
                  {
                    id: "01990000-0000-7000-8000-000000000005",
                    name: "Brown Rice",
                    description: null,
                    category: { id: "01990000-0000-7000-8000-000000000006", name: "Groceries" },
                    unit: "KG",
                    salePricePaise: 9000,
                  wholesale: null,
                    gstRateBp: 500,
                    cessRateBp: 0,
                    priceIsInclusive: true,
                    inStock: true,
                  },
                ],
                nextOffset: null,
              },
            },
            emptySearch: {
              value: {
                store: publicStoreExample,
                categories: [{ id: "01990000-0000-7000-8000-000000000006", name: "Groceries" }],
                items: [],
                nextOffset: null,
              },
            },
          },
        },
      },
    },
    400: {
      description: "validation_failed. Correct the slug or query fields and retry.",
      content: json(errorResponse),
    },
    404: {
      description:
        "not_found. The slug is unrecognized or the storefront is unavailable. Show the unavailable page.",
      content: json(errorResponse),
    },
    500: {
      description: "internal_error. Retry later if the failure was transient.",
      content: json(errorResponse),
    },
    503: {
      description: "database_unavailable. Retry the catalogue read later.",
      content: json(errorResponse),
    },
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
  description:
    "Call before showing a sign-in screen. Use the enabled method to choose between password and OTP sign-in.",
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
  description:
    "Send the refresh token and a business ID from the session response. Replace the stored tokens with the returned tokens before calling APIs for that business.",
  request: { body: body(switchBusinessSchema) },
  responses: { 200: { description: "Switched", content: json(session) }, ...failures },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.auth, "logout"),
  tags: ["auth"],
  summary: "Revoke this device's session",
  description:
    "Call during sign-out. Clear the session tokens from client storage and show the sign-in screen.",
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
  description:
    "Use this after restoring a session to confirm the signed-in user, selected business, role and device. The session response contains the list of available businesses.",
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

const sampleItemId = "01900000-0000-7000-8000-000000000001";
const sampleItemMutation = "01900000-0000-7000-8000-000000000002";
const sampleItem = {
  id: sampleItemId,
  businessId: "01900000-0000-7000-8000-000000000003",
  name: "Sample product",
  type: "product",
  categoryId: null,
  sku: "SKU-001",
  description: null,
  showInOnlineStore: false,
  hsn: "1234",
  unit: "PCS",
  salePricePaise: 10000,
  purchasePricePaise: 6000,
  gstRateBp: 1800,
  cessRateBp: 0,
  priceIsInclusive: 0,
  salePriceIncludesTax: false,
  purchasePriceIncludesTax: false,
  mrpPaise: null,
  lowStockAtMilli: null,
  alternativeUnit: null,
  salesDiscount: null,
  tracking: { mode: "none" },
  customFields: [],
  image: null,
  version: 1,
  createdAt: "2026-11-30T00:00:00.000Z",
  updatedAt: "2026-11-30T00:00:00.000Z",
  deletedAt: null,
};
const itemErrors = {
  ...failures,
  400: {
    description:
      "validation_failed: malformed body/UUID/version; issues contains Zod field paths, codes and messages. bad_request: invalid category, service stock/tracking or alternate-unit combination. Correct the indicated inputs. DELETE requires a JSON baseVersion; a bodyless legacy DELETE is rejected.",
    content: json(errorResponse),
  },
  404: {
    description:
      "not_found: item/business/godown is absent or outside this tenant, or the item was already archived by another request. Same successful delete replay still returns 204.",
    content: json(errorResponse),
  },
  409: {
    description:
      "conflict: stale version, duplicate active SKU/ID, different actor/payload/operation reusing a mutationId, forbidden tracking/unit/type change, or nonzero stock at any godown on delete. Reload and reconcile. Never change the payload under a previous explicit mutationId.",
    content: json(errorResponse),
  },
  500: {
    description:
      "internal_error: unexpected server/sync failure. No internal details are returned. Keep the original request identity for a safe retry; data, replay receipt and sync commit atomically.",
    content: json(errorResponse),
  },
};
const itemWorkflow =
  "Use an authenticated business Bearer token (Authorization: Bearer <accessToken>). Tenant/actor are taken only from that token. Only the current owner can write, checked again under the business lock. Read items with GET /items or GET /inventory/items; keep id and version. POST creates master/setup data only: post openings through the inventory endpoints separately and retain their own mutation IDs. PATCH uses flat editable fields, not a changes wrapper. DELETE requires baseVersion in JSON. Retry each uncertain write with its original mutationId, version and payload. Optional mutationId exists for compatible create/update callers; when absent, a stable server identity is bound to the tenant, actor, operation, item and normalized intent. This fallback is also supported for versioned DELETE. A replay returns the original snapshot/status, not a later edit. If mutationId was omitted originally, omit it again on retry; do not add a new key midway. No private database headers, tenant IDs, uploads or financial totals are accepted here. ";

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "List active item masters",
  security: secured,
  description:
    "Current members can read this tenant's unbounded active catalogue. No query parameters are defined. items is the array of item objects; no stock totals/pagination are returned. Soft-deleted items are excluded. id identifies the item; version is the server baseline for the next PATCH/DELETE. See GET /inventory/items for stock quantities. All money is paise, quantity thresholds are primary-unit thousandths and rates are basis points. salePriceIncludesTax and purchasePriceIncludesTax are booleans. Legacy priceIsInclusive (0/1) mirrors the sale tax basis. mrpPaise is nullable.",
  responses: {
    200: {
      description: "Active tenant item array; empty items means no active records.",
      content: {
        "application/json": { schema: itemsResponseSchema, example: { items: [sampleItem] } },
      },
    },
    ...failures,
  },
});
registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.items, "collection"),
  tags: ["items"],
  summary: "Create an item with atomic replay and sync",
  security: secured,
  description:
    itemWorkflow +
    "Client supplies UUID id/name and optional catalogue fields; defaults are visible in the schema. Send salePriceIncludesTax and purchasePriceIncludesTax independently. When omitted, each inherits the legacy priceIsInclusive boolean, which defaults to false. mrpPaise is optional for products and defaults to null. Services reject a non-null MRP. product is default; service never moves stock or uses alternate stock units/tracking/low-stock thresholds. categoryId must name an active tenant category. sku is case-insensitively unique among active tenant items. Batch/serial identities and intended opening allocations are setup only. Server supplies tenant, timestamps/version and batch creation/archive state. Result is {item}; no mutationId is stored in the public item. On replay the same 201 and original item are returned. No implicit stock, invoice or payment is created.",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: createItemSchema,
          examples: {
            product: {
              summary: "Product with explicit safe retry identity",
              value: {
                id: sampleItemId,
                mutationId: sampleItemMutation,
                name: "Sample product",
                sku: "SKU-001",
                hsn: "1234",
                salePricePaise: 10000,
                purchasePricePaise: 6000,
                salePriceIncludesTax: true,
                purchasePriceIncludesTax: false,
                mrpPaise: 15000,
                gstRateBp: 1800,
              },
            },
            service: {
              summary: "Service, dummy media and no stock tracking",
              value: {
                id: sampleItemId,
                mutationId: sampleItemMutation,
                name: "Repair service",
                type: "service",
                image: { kind: "placeholder" },
                salePricePaise: 50000,
              },
            },
            legacy: {
              summary: "Compatible input; server derives a stable retry identity",
              value: { id: sampleItemId, name: "Sample product" },
            },
            batch: {
              summary: "Batch setup; still requires a separate opening mutation",
              value: {
                id: sampleItemId,
                mutationId: sampleItemMutation,
                name: "Batch product",
                tracking: {
                  mode: "batch",
                  batches: [
                    {
                      id: "01900000-0000-7000-8000-000000000004",
                      number: "LOT-01",
                      openingDate: "2026-11-30",
                      openingAllocations: [{ godownId: "main", qtyMilli: 1000 }],
                    },
                  ],
                },
              },
            },
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "Created, or exact original create response replayed. item.version starts at 1.",
      content: {
        "application/json": {
          schema: itemResponseSchema,
          examples: {
            product: {
              summary: "Created product with separate tax bases",
              value: { item: { ...sampleItem, priceIsInclusive: 1, salePriceIncludesTax: true, mrpPaise: 15000 } },
            },
            service: {
              summary: "Created service with dummy media",
              value: {
                item: {
                  ...sampleItem,
                  name: "Repair service",
                  type: "service",
                  sku: null,
                  hsn: null,
                  salePricePaise: 50000,
                  purchasePricePaise: 0,
                  gstRateBp: 0,
                  image: { kind: "placeholder" },
                },
              },
            },
            batch: {
              summary: "Created batch setup, no stock posted yet",
              value: {
                item: {
                  ...sampleItem,
                  name: "Batch product",
                  sku: null,
                  hsn: null,
                  salePricePaise: 0,
                  purchasePricePaise: 0,
                  gstRateBp: 0,
                  tracking: {
                    mode: "batch",
                    batches: [
                      {
                        id: "01900000-0000-7000-8000-000000000004",
                        number: "LOT-01",
                        manufacturedOn: null,
                        expiresOn: null,
                        salePricePaise: null,
                        purchasePricePaise: null,
                        salePriceIncludesTax: true,
                        purchasePriceIncludesTax: true,
                        openingDate: "2026-11-30",
                        createdAt: sampleItem.createdAt,
                        archivedAt: null,
                        openingAllocations: [{ godownId: "main", qtyMilli: 1000 }],
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    },
    ...itemErrors,
  },
});
registry.registerPath({
  method: "patch",
  path: openApiPath(apiRoutes.items, "byId"),
  tags: ["items"],
  summary: "Update an item without stale overwrites or duplicate retries",
  security: secured,
  description:
    itemWorkflow +
    "Set salePriceIncludesTax and purchasePriceIncludesTax independently. Set product mrpPaise in non-negative integer paise or send null to clear it. Clear a saved MRP in the same request when converting a product to a service. Omission keeps its current value. The tax flags supply defaults when previewing sales and purchases. Post the resolved preview values to preserve those amounts. Existing invoices retain their recorded amounts. id is the item UUID from the catalogue. Send baseVersion plus only fields being edited. Omitted fields are preserved; nullable fields accept null to clear, customFields: [] clears values. tracking/customFields replace their collections. Product and service can switch before there is any stock or posted invoice activity. A posted invoice line still counts after cancellation. The original item must have no batch or serial tracking. To switch to service, pass alternativeUnit=null and lowStockAtMilli=null if either is set. An unchanged type or unit is accepted after activity. Changing the primary unit returns conflict after stock or invoice activity, including on a service that never moved stock. Tracking changes have separate stock restrictions; use batch endpoints for posted/archived batches and retain posted serial identity/location. First accepted update increments version once and emits one item sync event. Same-key exact replay succeeds with the original response even if its baseVersion is now older; a new stale request fails 409.",
  request: {
    params: itemIdParam,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: updateItemSchema,
          examples: {
            rename: {
              summary: "Keep the original version and retry key until confirmed",
              value: { baseVersion: 1, mutationId: sampleItemMutation, name: "Renamed product" },
            },
            clear: {
              summary: "Clear optional values without changing other fields",
              value: {
                baseVersion: 1,
                mutationId: sampleItemMutation,
                image: null,
                description: null,
                salesDiscount: null,
                alternativeUnit: null,
                customFields: [],
              },
            },
            separateTaxAndMrp: {
              summary: "Save inclusive sales, exclusive purchases and MRP",
              value: { baseVersion: 1, mutationId: sampleItemMutation,
                salePriceIncludesTax: true, purchasePriceIncludesTax: false, mrpPaise: 15000 },
            },
            convertUnusedProduct: {
              summary: "Convert an unused, untracked product to a service",
              value: {
                baseVersion: 1,
                mutationId: sampleItemMutation,
                type: "service",
                alternativeUnit: null,
                lowStockAtMilli: null,
              },
            },
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "Updated item with incremented version, or original successful update replayed.",
      content: {
        "application/json": {
          schema: itemResponseSchema,
          examples: {
            renamed: { value: { item: { ...sampleItem, name: "Renamed product", version: 2 } } },
            separateTaxAndMrp: {
              value: { item: { ...sampleItem, priceIsInclusive: 1, salePriceIncludesTax: true,
                purchasePriceIncludesTax: false, mrpPaise: 15000, version: 2 } },
            },
            converted: {
              value: {
                item: {
                  ...sampleItem,
                  type: "service",
                  alternativeUnit: null,
                  lowStockAtMilli: null,
                  version: 2,
                },
              },
            },
          },
        },
      },
    },
    ...itemErrors,
    409: {
      description: itemErrors[409].description,
      content: {
        "application/json": {
          schema: errorResponse,
          examples: {
            invoiceUnitLock: {
              value: {
                error: { code: "conflict", message: "Primary unit cannot change after invoice activity" },
              },
            },
            stockTypeLock: {
              value: {
                error: { code: "conflict", message: "Item type cannot change after stock activity" },
              },
            },
          },
        },
      },
    },
  },
});
registry.registerPath({
  method: "delete",
  path: openApiPath(apiRoutes.items, "byId"),
  tags: ["items"],
  summary: "Version-check and soft-delete an item safely",
  security: secured,
  description:
    itemWorkflow +
    "id is the item UUID. Required baseVersion comes from the displayed item; do not fetch a new version just to bypass a stale confirmation. Stock must be zero separately at every godown (opposite location balances cannot cancel each other). Server sets deletedAt/updatedAt, increments version and emits one tombstone in the same transaction as replay. Original rows/snapshots remain. No ledger movements are invented to force deletion. A matching successful replay returns 204 after the item is hidden. A missing unrelated item returns 404; this is not unconditional deletion success. Raw callers must upgrade bodyless DELETE requests to the versioned body below.",
  request: {
    params: itemIdParam,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: deleteItemSchema,
          example: { baseVersion: 2, mutationId: sampleItemMutation },
        },
      },
    },
  },
  responses: {
    204: {
      description:
        "No response body. Item archived, or the same successful deletion replayed. Refresh the active catalogue; retain historical references.",
    },
    ...itemErrors,
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.items, "activity"),
  tags: ["items"],
  security: secured,
  summary: "Check whether an item has stock or invoice history",
  description: "Send the current business Bearer token and the active item UUID. Any current member can read. No query or body. Use both returned flags before enabling unit or type edits. Either flag locks both edits; tracking also locks type changes. Check PATCH /items/{id} for the final decision. Cancelled invoices and zeroed stock still count. Cache-Control: no-store.",
  request: { params: itemIdParam },
  responses: {
    ...failures,
    200: {
      description: "Item activity flags calculated from posted records.",
      content: {
        "application/json": {
          schema: itemActivityResponseSchema,
          examples: {
            unused: { value: { hasStockActivity: false, hasInvoiceActivity: false } },
            usedService: { value: { hasStockActivity: false, hasInvoiceActivity: true } },
          },
        },
      },
    },
    404: { description: "not_found: item is missing, archived, or in another business.", content: json(errorResponse) },
  },
});

registry.registerPath({
  method: "post",
  path: openApiPath(apiRoutes.items, "restore"),
  tags: ["items"],
  summary: "Restore an archived item",
  security: secured,
  description:
    "Send Authorization: Bearer <business-access-token> for the current owner. Find the item with GET /inventory/items/search?status=archived and pass its id in the path and version as baseVersion. The optional mutationId is a client-generated UUID. Retry an uncertain result with the same path and original body. If you omit the UUID, the server derives a stable retry identity from the business, actor, operation, item and body. To restore an archived category first, get its version from GET /items/categories and send PATCH /items/categories/{id} with archived=false. If the SKU is in use, resolve the active item's SKU before retrying. The returned item has the same ID, a higher version and deletedAt=null. Stock, posted transactions and historical snapshots are unchanged. Use the returned version for later edits and refresh the catalogue.",
  request: {
    params: itemIdParam,
    body: {
      required: true,
      content: {
        "application/json": {
          schema: restoreItemSchema,
          example: { baseVersion: 2, mutationId: sampleItemMutation },
        },
      },
    },
  },
  responses: {
    ...itemErrors,
    401: {
      description: "unauthorized: token is missing, invalid or expired. Refresh or sign in.",
      content: json(errorResponse),
    },
    403: {
      description: "forbidden: select the business and use its current owner account.",
      content: json(errorResponse),
    },
    200: {
      description: "Restored item, or the original result for an identical successful retry.",
      content: {
        "application/json": {
          schema: itemResponseSchema,
          example: { item: { ...sampleItem, version: 3 } },
        },
      },
    },
    400: {
      description:
        "validation_failed: correct the path UUID or fields listed in error.issues. Each issue has a path, code and message. bad_request: restore the item's category first.",
      content: json(errorResponse),
    },
    404: {
      description: "not_found: item or business is unavailable to the caller.",
      content: json(errorResponse),
    },
    409: {
      description:
        "conflict: item is already active, the version is stale, an active item uses the SKU, or another request used this mutationId. Reload and resolve the conflict.",
      content: {
        "application/json": {
          schema: errorResponse,
          examples: {
            staleVersion: {
              value: {
                error: { code: "conflict", message: "Item changed on the server; reload before restoring" },
              },
            },
            skuInUse: {
              value: { error: { code: "conflict", message: "An active item already has this SKU" } },
            },
          },
        },
      },
    },
  },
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
  description:
    "Use for a service health check. HTTP 503 means the API could not reach the database.",
  responses: {
    200: { description: "Healthy", content: json(healthResponseSchema) },
    503: { description: "Database unreachable", content: json(healthResponseSchema) },
  },
});

registry.registerPath({
  method: "get",
  path: openApiPath(apiRoutes.inventory, "search"),
  tags: ["inventory"],
  security: secured,
  summary: "Search and page through inventory items",
  description:
    "Send a business access token in the Authorization Bearer header. Any current member of that business can read. There is no body or path parameter. All query parameters are optional. Filters combine before sorting and paging. status defaults to active. Use archived to find an item to restore, or all for both. Archived rows return their archive timestamp in deletedAt. Summary counts always cover active items only. Search treats wildcard characters as literal text. Category name and stored custom values are included; archived batches are excluded and serial matches identify the item regardless of availability. Query /inventory/serials or /inventory/batches for current availability before selling. For scan mode send exact sku; this is the existing SKU-based workflow. The server assigns stock, low-stock status, totalCount and optional business-wide summary. Use page and perPage to fetch subsequent pages. Reload from page 1 after changing a filter. An out-of-range page is empty and retains totalCount. Use itemId for a direct link; an unavailable UUID gives an empty result. Reads use Cache-Control: no-store. Existing GET /inventory/items retains its full list response.",
  request: { query: inventorySearchQuerySchema },
  responses: {
    ...failures,
    400: {
      description:
        "validation_failed: unknown, repeated or invalid query values. Correct the fields listed in error.issues.",
      content: json(errorResponse),
    },
    404: {
      description: "not_found: the selected business is unavailable. Reload business selection.",
      content: json(errorResponse),
    },
    409: {
      description:
        "conflict: an item's stock exceeds the supported integer quantity range. Inspect its stock movements.",
      content: json(errorResponse),
    },
    200: {
      description: "Paged items and count. summary is present only if requested.",
      content: {
        "application/json": {
          schema: inventorySearchResponseSchema,
          examples: {
            inventory: {
              summary: "GET /inventory/items/search?search=sample&includeSummary=true",
              value: {
                items: [
                  { ...sampleItem, name: "Sample product", stockQtyMilli: 2000, lowStock: false },
                ],
                totalCount: 1,
                page: 1,
                perPage: 25,
                summary: { lowStockCount: 0, categoryCounts: [] },
              },
            },
            archived: {
              summary: "GET /inventory/items/search?status=archived",
              value: {
                items: [{
                  ...sampleItem,
                  version: 2,
                  deletedAt: "2026-11-30T01:00:00.000Z",
                  updatedAt: "2026-11-30T01:00:00.000Z",
                  stockQtyMilli: 0,
                  lowStock: false,
                }],
                totalCount: 1,
                page: 1,
                perPage: 25,
              },
            },
            emptyPage: {
              summary: "GET /inventory/items/search?sku=UNKNOWN&perPage=2",
              value: {
                items: [],
                totalCount: 0,
                page: 1,
                perPage: 2,
              },
            },
          },
        },
      },
    },
  },
});

const inventoryReads = [
  [
    "serials",
    "Read serial stock availability and location",
    "Use the item ID to load available serial numbers and their locations before building a tracked invoice line.",
    itemSerialQuerySchema,
    itemSerialListResponseSchema,
  ],
  [
    "batches",
    "Search item batches and read stock by godown",
    "Use the item ID and filters to find batches. Use the returned batch and godown IDs for stock or invoice allocations.",
    itemBatchListQuerySchema,
    itemBatchListResponseSchema,
  ],
  [
    "catalog",
    "List inventory items with current stock",
    "Load all active items with balances for workflows that need the full set. Use GET /inventory/items/search for paged item lists and pickers.",
    undefined,
    inventoryListResponseSchema,
  ],
  [
    "godowns",
    "List main, active and archived godowns",
    "Use this to populate the location picker. A godown is a warehouse or other stock location. Choose an active location for new movements.",
    undefined,
    godownsResponseSchema,
  ],
  [
    "balances",
    "Read item stock by godown",
    "Use item and location filters to see current quantities by storage location or batch.",
    stockBalanceQuerySchema,
    stockBalanceResponseSchema,
  ],
  [
    "history",
    "Read paginated item stock movements",
    "Filter by item, location and date to show why stock changed. Use pagination for the movement timeline.",
    stockHistoryQuerySchema,
    stockHistoryResponseSchema,
  ],
] as const;
for (const [key, summary, description, query, response] of inventoryReads) {
  registry.registerPath({
    method: "get",
    path: openApiPath(apiRoutes.inventory, key),
    summary,
    description,
    tags: ["inventory"],
    security: secured,
    ...(query ? { request: { query } } : {}),
    responses: { 200: { description: "Inventory data", content: json(response) }, ...failures },
  });
}

const sampleConversionBatchId = "01900000-0000-7000-8000-000000000020";
const sampleBatchConversion = {
  action: "convert",
  itemId: sampleItem.id,
  mutationId: sampleItemMutation,
  baseVersion: 1,
  date: "2026-11-30",
  batch: { id: sampleConversionBatchId, number: "Converted stock" },
};
const sampleConversionMovement = {
  itemId: sampleItem.id,
  godownId: "main",
  serialId: null,
  date: sampleBatchConversion.date,
  note: null,
  reason: "batch_conversion",
  refId: sampleItemMutation,
  createdAt: sampleItem.createdAt,
};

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
    "Save, transfer, archive or convert existing stock to a batch",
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
      key === "batches"
        ? "Send Authorization: Bearer <business-access-token> for the current owner. No path or query parameters. For convert, first get the untracked product's id and version from GET /inventory/items/search. Send action=convert, itemId, baseVersion, a fresh mutationId UUID, a conversion date, optional note, and first-batch metadata. The date must be on or after all stock movements and no later than today in India. The server calculates the opening quantity for each godown. Negative or missing stock blocks conversion. Clear configured wholesale and party prices before converting because automatic advanced pricing is unavailable on batch items. A success moves the same quantities from unbatched stock to the new batch in those godowns, increments the item version and returns both movements and batch balances. Use that batch ID in later stock and invoice operations. Converted batches cannot be archived because older invoice stock changes use this batch. Retry an uncertain result with the same mutationId and body. Other actions: save creates or updates a batch, transfer moves it between godowns, archive removes it from use subject to stock and history checks."
        : "Requires current business owner membership. Retry with the same mutation ID and request.",
    tags: ["inventory"],
    security: secured,
    request: {
      body: {
        required: true,
        content: key === "batches"
          ? { "application/json": { schema: body, example: sampleBatchConversion } }
          : json(body),
      },
      ...(key === "godown" ? { params: z.object({ id: uuidSchema }) } : {}),
    },
    responses: {
      [method === "patch" ? 200 : 201]: {
        description: "Saved, or the original result of an exact retry",
        content: key === "batches" ? {
          "application/json": {
            schema: response,
            example: {
              itemVersion: 2,
              batch: {
                ...sampleBatchConversion.batch, createdAt: sampleItem.createdAt, archivedAt: null,
                openingDate: sampleBatchConversion.date, manufacturedOn: null, expiresOn: null,
                salePricePaise: null, purchasePricePaise: null, salePriceIncludesTax: true, purchasePriceIncludesTax: true,
                openingAllocations: [{ godownId: "main", qtyMilli: 2000 }],
                totalQtyMilli: 2000, balances: [{ godownId: "main", qtyMilli: 2000 }],
              },
              movements: [
                { ...sampleConversionMovement, id: "01900000-0000-7000-8000-000000000021", batchId: null, qtyMilli: -2000 },
                { ...sampleConversionMovement, id: "01900000-0000-7000-8000-000000000022", batchId: sampleConversionBatchId, qtyMilli: 2000 },
              ],
            },
          },
        } : json(response),
      },
      ...failures,
      ...(key === "batches" && {
        400: { description: "validation_failed: fix fields in error.issues. bad_request: invalid date or batch metadata.", content: json(errorResponse) },
        404: { description: "not_found: item, batch or godown is unavailable in this business.", content: json(errorResponse) },
        409: { description: "conflict: reload a stale item, reconcile negative stock, choose a valid date or resolve an archived location. Conversion requires an untracked product with positive stock.", content: json(errorResponse) },
        500: { description: "internal_error: try the original request again if its result is uncertain.", content: json(errorResponse) },
      }),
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
  description:
    "Use the returned categories to populate the catalogue picker and resolve item category IDs.",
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
  description:
    "Create a category for the selected business. Use its returned ID when creating or editing an item.",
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
  description:
    "Pass the category ID from the list and the last saved version of the category. Use the response to refresh the catalogue picker.",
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
        "### Frontend workflows\n" +
        "- **Set up billing.** Select a business, load its profile and invoice settings, then load parties, items and any needed stock locations.\n" +
        "- **Create an invoice.** Preview the draft with `POST /transactions/preview`, fix issues, then post the resolved input to `POST /transactions`. Use `GET /transactions/{id}` to refresh its status.\n" +
        "- **Record a payment.** Use `POST /transactions/payments` for money received or paid. Use its payment ID with `POST /transactions/{id}/allocations` to apply an advance later.\n" +
        "- **Download an offline workspace.** Register the selected-business device, capture with `POST /sync/downloads`, stage its pages, and publish data plus the opaque cursor only after completion. `GET /sync/pull` remains the existing raw invalidation feed with a separate numeric cursor.\n\n" +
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
      {
        name: "items",
        description:
          "Set up categories, products and services before billing. Use item pricing for wholesale and party-specific rates, and inventory for stock on hand.",
      },
      {
        name: "transactions",
        description:
          "Preview and post invoices, record or apply payments, return items, cancel documents and view invoice revisions.",
      },
      {
        name: "reports",
        description:
          "Read unpaid invoice balances or group them by how far past due they are. Use the same as-of date to compare reports.",
      },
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
    "Owner and registered device required. Keeps party, issue date and number. Online order invoices keep their original checkout shipping address. Omit shippingAddressId or send null on those invoices. Requires baseVersion and no initial payments, active allocations or return history. After an untracked item is converted to a batch, the server resolves the original unbatched stock reversal to the conversion batch. Retain the original line ID when editing that line, use an effective date on or after conversion, and send the current allocations for lines split across godowns. Appends revision, stock corrections, ledger delta and sync atomically.",
  request: { ...transactionParams, body: body(reviseInvoiceSchema) },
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
  description:
    "Active members can load all saved versions for the invoice ID. Use this for the invoice history screen and display the currentVersion alongside the historical snapshots.",
  request: { ...transactionParams, query: invoiceHistoryQuerySchema },
  responses: {
    200: {
      description: "Original and revised snapshots",
      content: json(invoiceHistoryResponseSchema),
    },
    ...partyFailures,
  },
});
