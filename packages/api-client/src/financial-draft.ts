import * as C from "@pos/contracts";
import { resolveInvoiceCatalogueDefaults } from "@pos/domain";
import { FinancialValidationError } from "./financial-preparation.ts";
/** Catalogue defaults shared by online preview and offline issuance. */
export function resolveFinancialDraft(options: {
  request: ReturnType<typeof C.previewInvoiceSchema.parse>;
  catalogue: ReturnType<typeof C.itemSchema.parse>[];
  pricing: ReturnType<typeof C.itemPricingSchema.parse>[];
  flags: ReturnType<typeof C.itemSettingsValuesSchema.parse>;
  businessState: number | null;
  partyState: number | null;
}) {
  const { request, catalogue, pricing, flags, businessState, partyState } = options;
  const priceSources: C.PreviewInvoiceResponse["priceSources"] = [];
  const lines = request.lines.map((line) => {
    const item = catalogue.find((row) => row.id === line.itemId && !row.deletedAt);
    if (!item)
      throw new FinancialValidationError(
        400,
        "bad_request",
        "Choose active items from this business",
      );
    const price = pricing.find((row) => row.itemId === item.id);
    const defaults = resolveInvoiceCatalogueDefaults(
      item,
      line,
      request.kind,
      request.invoiceDiscount?.timing === "before-tax",
      {
        wholesaleEnabled: flags.wholesalePriceEnabled,
        partyPricesEnabled: flags.partyWisePriceEnabled,
        partyId: request.partyId,
        wholesale: price?.wholesale ?? null,
        partyPrices: price?.partyPrices ?? [],
      },
    );
    priceSources.push({
      lineId: line.id,
      source: defaults.source,
      pricingVersion: price?.version ?? 0,
    });
    return {
      ...line,
      ...defaults.values,
      ...(item.type === "product" && item.tracking.mode === "none" && !line.stockAllocations
        ? {
            stockAllocations: [
              { godownId: C.MAIN_GODOWN, batchId: null, qtyMilli: defaults.stockQtyMilli },
            ],
          }
        : {}),
    };
  });
  const resolved = C.createTransactionSchema.parse({
    ...request,
    lines,
    mutationId: request.id,
    number: "PREVIEW",
    supplyType:
      request.supplyType ??
      (businessState && partyState && businessState !== partyState ? "inter" : "intra"),
  });
  return { resolved, priceSources };
}
