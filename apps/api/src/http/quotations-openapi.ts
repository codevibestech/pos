import type { OpenAPIRegistry, RouteConfig } from "@asteasolutions/zod-to-openapi";
import {
  apiRoutes,
  cancelQuotationSchema,
  convertQuotationSchema,
  createQuotationSchema,
  openApiPath,
  quotationIdParamsSchema,
  quotationListQuerySchema,
  quotationListResponseSchema,
  quotationSchema,
  updateQuotationSchema,
} from "@pos/contracts";
import { z } from "zod";

const errorSchema = z.object({
  error: z.object({
    code: z.string().describe("Machine-readable API error code."),
    message: z.string().optional().describe("Error text, when the failure is not a field validation error."),
    issues: z.array(z.object({
      code: z.string().describe("Validator rule that failed."),
      path: z.array(z.union([z.string(), z.number()])).describe("Nested request field names or array positions."),
      message: z.string().describe("Explanation for the invalid field."),
    }).passthrough()).optional().describe("Validation problems, present for validation_failed."),
  }),
});

// Synthetic example IDs only; no real account or business.
const id = "01900000-0000-7000-8000-000000000101";
const partyId = "01900000-0000-7000-8000-000000000102";
const itemId = "01900000-0000-7000-8000-000000000103";
const invoiceId = "01900000-0000-7000-8000-000000000104";
const deviceId = "01900000-0000-7000-8000-000000000105";
const actorId = "01900000-0000-7000-8000-000000000106";
export const quotationExampleDraft = {
  date: "2026-12-09", expiresOn: "2026-12-24",
  party: { id: partyId, name: "Example Traders", phone: "", address: "Example billing address", shippingAddress: "", creditDays: 15 },
  shippingAddress: "", supplyType: "intra",
  lines: [{
    itemId, name: "A5 Notebook", unit: "PCS", description: "", hsn: "4820", batch: "", manufacturedOn: "", expiresOn: "",
    qtyMilli: 10000, ratePaise: 15000, gstRateBp: 1800, cessRateBp: 0, rateIsInclusive: false, discount: { type: "amount", amountPaise: 0 },
  }],
  charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0,
  notes: "", terms: "Prices are valid until the stated validity date.", preparedBy: "",
};
export const quotationExample = quotationSchema.parse({
  id, number: "QTN/C1/2627/0001", deviceId, status: "open", version: 1, partyId, date: "2026-12-09", expiresOn: "2026-12-24",
  invoiceId: null, draft: quotationExampleDraft, createdAt: "2026-12-09T05:30:00.000Z", updatedAt: "2026-12-09T05:30:00.000Z",
  versions: [{ version: 1, action: "created", actorId, actorName: "Example owner", at: "2026-12-09T05:30:00.000Z", draft: quotationExampleDraft }],
});
const converted = quotationSchema.parse({
  ...quotationExample, status: "converted", version: 2, invoiceId, updatedAt: "2026-12-10T05:30:00.000Z",
  versions: [...quotationExample.versions, { ...quotationExample.versions[0]!, version: 2, action: "converted", at: "2026-12-10T05:30:00.000Z" }],
});
export const quotationExampleRequests = {
  create: { id, mutationId: "01900000-0000-7000-8000-000000000111", draft: quotationExampleDraft },
  update: { mutationId: "01900000-0000-7000-8000-000000000112", baseVersion: 1, draft: { ...quotationExampleDraft, expiresOn: "2026-12-31" } },
  cancel: { mutationId: "01900000-0000-7000-8000-000000000113", baseVersion: 1 },
  convert: { mutationId: "01900000-0000-7000-8000-000000000114", baseVersion: 1, invoiceId },
};

export function registerQuotationPaths(registry: OpenAPIRegistry) {
  const path = (key: Exclude<keyof typeof apiRoutes.quotations, "base">) => openApiPath(apiRoutes.quotations, key);
  const content = (schema: z.ZodTypeAny, example: unknown) => ({ "application/json": { schema, example } });
  const body = (schema: z.ZodTypeAny, example: unknown) => ({ required: true, content: content(schema, example) });
  const ok = (schema: z.ZodTypeAny, example: unknown, description = "The quotation with its full version history.") => ({ description, content: content(schema, example) });
  const error = (description: string, code: string, message: string) => ({ description, content: content(errorSchema, { error: { code, message } }) });
  const common = {
    400: error("validation_failed for invalid fields, or bad_request when the number is not this device's quotation series for the date's financial year, an edit moves the date into another financial year, the invoice is for another party, or the session has no registered device.", "bad_request", "Use this device's quotation series for the quotation's financial year."),
    401: error("Missing or invalid business access token. Sign in again.", "unauthorized", "Missing bearer token"),
    403: error("forbidden: writes require the current owner. membership_revoked means access changed.", "forbidden", "Requires role: owner"),
    404: error("No quotation with this ID in the selected business.", "not_found", "Quotation not found"),
    500: error("Unexpected failure. Retry a write with the original mutationId and body.", "internal_error", "Something went wrong"),
    503: error("Database unavailable. Retry a write with the original mutationId and body; never with a new mutationId.", "database_unavailable", "Database connection interrupted."),
  };
  const conflict = error(
    "The quotation changed (stale baseVersion), is already converted or cancelled, the party was archived or an item deleted, the ID or number is in use, the invoice is cancelled, not a Sales Invoice or linked to another quotation, or the mutationId was used for a different request. Reload and decide again; reuse a mutationId only for the exact original request.",
    "conflict", "Reload the quotation before editing it. Current version is 2.");
  const writeErrors = { ...common, 409: conflict };
  const paths: RouteConfig[] = [
    {
      method: "get", path: path("collection"), summary: "List manual quotations",
      description: "Any current member. Newest quotation date first. Pass status to filter and follow nextOffset with the same filters. Returns current content without history; open a quotation for its versions. Totals are not stored: compute them from draft with @pos/domain. A quotation is expired when status is open and expiresOn is before today in India; expiry is shown, not enforced.",
      request: { query: quotationListQuerySchema },
      responses: { 200: ok(quotationListResponseSchema, { quotations: [(({ versions: _versions, ...rest }) => rest)(quotationExample)], nextOffset: null }, "One page of quotations."), 400: common[400], 401: common[401], 403: common[403], 500: common[500], 503: common[503] },
    },
    {
      method: "post", path: path("collection"), summary: "Create a quotation",
      description: "Owner only. Generate id and mutationId on the client. Omit number: the server issues the next QTN/<counter>/<financial year>/<serial> number of your registered device's series for the draft date's financial year, and the number is final. Desktop uploads offline quotations through POST /sync/push with the number it issued. The party and every line item must be saved, active records. Nothing is posted to stock, ledger or GST. Retry a lost response with the same body.",
      request: { body: body(createQuotationSchema, quotationExampleRequests.create) },
      responses: { 201: ok(quotationSchema, quotationExample), ...writeErrors },
    },
    {
      method: "get", path: path("byId"), summary: "Get a quotation with its history",
      description: "Any current member. Returns current content and every version, oldest first. Use version as baseVersion for the next write.",
      request: { params: quotationIdParamsSchema },
      responses: { 200: ok(quotationSchema, quotationExample), 401: common[401], 403: common[403], 404: common[404], 500: common[500], 503: common[503] },
    },
    {
      method: "patch", path: path("byId"), summary: "Edit an open quotation",
      description: "Owner only. Send the full new draft and the version you read. The number never changes, so the date must stay in the same financial year. Appends an updated version; converted and cancelled quotations cannot change.",
      request: { params: quotationIdParamsSchema, body: body(updateQuotationSchema, quotationExampleRequests.update) },
      responses: { 200: ok(quotationSchema, { ...quotationExample, version: 2, versions: [...quotationExample.versions, { ...quotationExample.versions[0]!, version: 2, action: "updated", draft: quotationExampleRequests.update.draft }], draft: quotationExampleRequests.update.draft, expiresOn: "2026-12-31" }), ...writeErrors },
    },
    {
      method: "post", path: path("cancel"), summary: "Cancel an open quotation",
      description: "Owner only. Replaces the demo's delete. The quotation and its number are kept for history with status cancelled; it can no longer be edited or converted.",
      request: { params: quotationIdParamsSchema, body: body(cancelQuotationSchema, quotationExampleRequests.cancel) },
      responses: { 200: ok(quotationSchema, { ...quotationExample, status: "cancelled", version: 2, versions: [...quotationExample.versions, { ...quotationExample.versions[0]!, version: 2, action: "cancelled" }] }), ...writeErrors },
    },
    {
      method: "post", path: path("convert"), summary: "Link an open quotation to its Sales Invoice",
      description: "Owner only. Workflow: 1) open the Sales Invoice editor prefilled from the quotation, 2) save the invoice through the normal invoice workflow (POST /transactions, or desktop native issuance), 3) send this request with that invoiceId. The invoice must be a live Sales Invoice for the quotation's party. One quotation converts to exactly one invoice and an invoice links to at most one quotation, so a second conversion of the same quotation returns 409; the extra invoice stays valid and can be cancelled normally. Desktop uploads this as quotation.convert depending on the invoice's upload. Stock and ledger effects belong to the invoice only.",
      request: { params: quotationIdParamsSchema, body: body(convertQuotationSchema, quotationExampleRequests.convert) },
      responses: { 200: ok(quotationSchema, converted), ...writeErrors },
    },
  ];
  for (const route of paths) registry.registerPath({ ...route, tags: ["Quotations"], security: [{ bearerAuth: [] }] });
}
