import {
  financialDocumentSchema,
  bankAccountsResponseSchema,
  invoiceSettingsResponseSchema,
  financialIntentSchema,
  transactionResponseSchema,
  paymentAllocationResponseSchema,
  previewInvoiceResponseSchema,
  financialIssueSchema,
  type FinancialIntentInput,
  type PreviewInvoiceInput,
  type FinancialIssue,
  type FinancialWorkspaceOperation,
} from "@pos/contracts";
import type { createApiClient } from "./index.ts";

type Client = ReturnType<typeof createApiClient>;
export type FinancialWorkspaceApi = {
  issue(
    input: FinancialIntentInput,
  ): Promise<
    | ReturnType<typeof transactionResponseSchema.parse>
    | ReturnType<typeof paymentAllocationResponseSchema.parse>
  >;
  preview(
    input: PreviewInvoiceInput,
  ): Promise<ReturnType<typeof previewInvoiceResponseSchema.parse>>;
  issues(): Promise<FinancialIssue[]>;
  issueDetail(id: string): Promise<FinancialIssue | null>;
  document(id: string): Promise<ReturnType<typeof financialDocumentSchema.parse>>;
  banks(): Promise<ReturnType<typeof bankAccountsResponseSchema.parse>>;
  settings(): Promise<ReturnType<typeof invoiceSettingsResponseSchema.parse>>;
  previewRevision(
    input: Extract<FinancialIntentInput, { operation: "invoice.revise" }>,
  ): Promise<ReturnType<typeof transactionResponseSchema.parse>>;
  transactions: Client["transactions"]["list"];
  transaction: Client["transactions"]["get"];
  ledger: Client["parties"]["ledger"];
  outstanding: Client["reports"]["outstanding"];
  ageing: Client["reports"]["ageing"];
};
export function createFinancialWorkspaceClient(
  request: (operation: FinancialWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): FinancialWorkspaceApi {
  return {
    document: async (id) => financialDocumentSchema.parse(await request("document", [id])),
    banks: async () => bankAccountsResponseSchema.parse(await request("banks", [])),
    settings: async () => invoiceSettingsResponseSchema.parse(await request("settings", [])),
    previewRevision: async (input) =>
      transactionResponseSchema.parse(await request("previewRevision", [input])),
    issue: async (input) => {
      const intent = financialIntentSchema.parse(input);
      const result = await request("issue", [intent]);
      return intent.operation === "payment.allocate"
        ? paymentAllocationResponseSchema.parse(result)
        : transactionResponseSchema.parse(result);
    },
    preview: async (input) => previewInvoiceResponseSchema.parse(await request("preview", [input])),
    issues: async () => {
      const rows = await request("issues", []);
      if (!Array.isArray(rows)) throw new Error("Invalid issue history");
      return rows.map((row) => financialIssueSchema.parse(row));
    },
    issueDetail: async (id) => {
      const row = await request("issueDetail", [id]);
      return row === null ? null : financialIssueSchema.parse(row);
    },
    transactions: (...args) => request("transactions", args),
    transaction: (...args) => request("transaction", args),
    ledger: (...args) => request("ledger", args),
    outstanding: (...args) => request("outstanding", args),
    ageing: (...args) => request("ageing", args),
  } as FinancialWorkspaceApi;
}
