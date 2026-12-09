import * as C from "@pos/contracts";
import type { createApiClient } from "./index.ts";

type QuotationClient = ReturnType<typeof createApiClient>["quotations"];
/**
 * The Quotations API client's methods over a local workspace transport (desktop IPC),
 * so the shared quotation screens work offline. Responses are validated like HTTP ones.
 * Omit number on create: the device issues the next number of its own series locally.
 */
export function createQuotationWorkspaceClient(
  request: (operation: C.QuotationWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): QuotationClient {
  return {
    list: async (input = {}) => C.quotationListResponseSchema.parse(await request("list", [C.quotationListQuerySchema.parse(input)])),
    get: async (quotationId) => C.quotationSchema.parse(await request("get", [quotationId])),
    create: async (input) => C.quotationSchema.parse(await request("create", [C.createQuotationSchema.parse(input)])),
    update: async (quotationId, input) => C.quotationSchema.parse(await request("update", [quotationId, C.updateQuotationSchema.parse(input)])),
    cancel: async (quotationId, input) => C.quotationSchema.parse(await request("cancel", [quotationId, C.cancelQuotationSchema.parse(input)])),
    convert: async (quotationId, input) => C.quotationSchema.parse(await request("convert", [quotationId, C.convertQuotationSchema.parse(input)])),
  };
}
