import type { OpenAPIRegistry, RouteConfig } from "@asteasolutions/zod-to-openapi";
import {
  apiRoutes,
  cashBankEntryResponseSchema,
  cashBankStatementQuerySchema,
  cashBankStatementSchema,
  cashBankSummarySchema,
  createCashBankEntrySchema,
  emptyQuerySchema,
  openApiPath,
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
const bank = "01900000-0000-7000-8000-000000000201";
const entryId = "01900000-0000-7000-8000-000000000202";
const sale = "01900000-0000-7000-8000-000000000203";
const owner = "01900000-0000-7000-8000-000000000205";
export const cashBankExampleRequest = {
  id: entryId, mutationId: "01900000-0000-7000-8000-000000000211", kind: "transfer", account: "cash", toAccount: bank,
  amountPaise: 500_000, date: "2026-12-09", remarks: "Deposit counter cash",
} as const;
export const cashBankExampleEntry = {
  id: entryId, kind: "transfer", account: "cash", toAccount: bank, amountPaise: 500_000, date: "2026-12-09",
  remarks: "Deposit counter cash", createdAt: "2026-12-09T10:00:00.000Z", createdByUserId: owner,
} as const;
const statement = {
  account: bank, from: "2026-12-01", to: "2026-12-31", openingBalancePaise: 2_500_000,
  rows: [
    { id: sale + ":0", sourceId: sale, type: "sale", date: "2026-12-08", number: "INV/C1/2627/0042", partyName: "Example Traders", mode: "upi", receivedPaise: 118_000, paidPaise: 0, balancePaise: 2_618_000, remarks: "" },
    { id: entryId + ":in", sourceId: entryId, type: "transfer-in", date: "2026-12-09", number: null, partyName: null, mode: null, receivedPaise: 500_000, paidPaise: 0, balancePaise: 3_118_000, remarks: "Deposit counter cash" },
  ],
  receivedPaise: 618_000, paidPaise: 0, closingBalancePaise: 3_118_000,
};
const summary = {
  accounts: [
    { account: "cash", name: "Cash in hand", archived: false, balancePaise: 120_000, openingDate: "2026-04-01" },
    { account: bank, name: "Shop bank", archived: false, balancePaise: 3_118_000, openingDate: "2026-04-01" },
  ],
  totalPaise: 3_238_000,
};

export function registerCashBankPaths(registry: OpenAPIRegistry) {
  const path = (key: Exclude<keyof typeof apiRoutes.cashBank, "base">) => openApiPath(apiRoutes.cashBank, key);
  const content = (schema: z.ZodTypeAny, example: unknown) => ({ "application/json": { schema, example } });
  const error = (description: string, code: string, message: string) => ({ description, content: content(errorSchema, { error: { code, message } }) });
  const common = {
    400: error("validation_failed for invalid fields or query, or bad_request for a future date, a correction not dated on the opening's date, or an account outside this business.", "bad_request", "Choose today or an earlier date."),
    401: error("Missing or invalid business access token. Sign in again.", "unauthorized", "Missing bearer token"),
    403: error("forbidden: Cash & Bank requires the current owner (reads and writes). membership_revoked means access changed.", "forbidden", "Requires role: owner"),
    500: error("Unexpected failure. Retry a write with the original mutationId and body.", "internal_error", "Something went wrong"),
    503: error("Database unavailable. Retry a write with the original mutationId and body; never with a new mutationId.", "database_unavailable", "Database connection interrupted."),
  };
  const reads = { 400: common[400], 401: common[401], 403: common[403], 500: common[500], 503: common[503] };
  const paths: RouteConfig[] = [
    {
      method: "get", path: path("summary"), summary: "Cash & Bank balances",
      description: "Owner only. Current balance of Cash in hand and every bank account (archived ones too, flagged), and their total. Balances are computed on every request from: bank openings, the Cash in hand opening, opening corrections, payments recorded on Sales and Purchase invoices and Payment In/Out (cash payments to Cash in hand, bank/UPI/cheque to their bank account), a reversal for each cancelled document, add/reduce money and transfers. Nothing is stored or synced as a balance. openingDate is the date an opening correction must use.",
      request: { query: emptyQuerySchema },
      responses: { 200: { description: "Balances of every account.", content: content(cashBankSummarySchema, summary) }, ...reads },
    },
    {
      method: "get", path: path("statement"), summary: "Running statement of one account",
      description: "Owner only. account is \"cash\" or a bank account ID. Rows are in date order; on a day, openings come first, then corrections, then other facts in the order they were recorded. balancePaise is the running balance including every earlier fact; openingBalancePaise is everything before from. A cancelled document keeps its original row and adds a 'cancelled' reversal row on the cancellation date, so a past statement never changes. Transfers appear as transfer-out on the source and transfer-in on the destination. Download formats are built by the client from these rows.",
      request: { query: cashBankStatementQuerySchema },
      responses: { 200: { description: "Statement rows with running balances.", content: content(cashBankStatementSchema, statement) }, ...reads },
    },
    {
      method: "post", path: path("entries"), summary: "Record a Cash & Bank entry",
      description: "Owner only; entries are append-only and never edited or deleted — record another entry to undo one. Generate id and mutationId on the client (UUIDv7) and retry a lost response with the same body. Kinds: cash-opening (the one starting amount of Cash in hand, signed; account must be \"cash\"); opening-correction (signed difference to an account's opening, dated exactly on that opening's date, which GET /cash-bank/summary returns as openingDate); add / reduce (positive amount on one account); transfer (positive amount from account to toAccount, which must differ; toAccount is null for every other kind). Dates are today or earlier in India. Bank accounts must belong to this business and be active. Desktop records entries offline and uploads them as cash-bank.entry through POST /sync/push.",
      request: { query: emptyQuerySchema, body: { required: true, content: content(createCashBankEntrySchema, cashBankExampleRequest) } },
      responses: {
        201: { description: "The saved entry. A replay returns the original entry.", content: content(cashBankEntryResponseSchema, { entry: cashBankExampleEntry }) },
        ...reads,
        409: error("The bank account was archived or removed, Cash in hand already has an opening (record a correction instead), the account has no opening to correct, the entry ID is in use, or the mutationId was used for a different request.", "conflict", "Cash in hand already has an opening. Record an opening correction instead."),
      },
    },
  ];
  for (const route of paths) registry.registerPath({ ...route, tags: ["Cash & Bank"], security: [{ bearerAuth: [] }] });
}
