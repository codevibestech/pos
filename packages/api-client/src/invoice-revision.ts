import * as C from "@pos/contracts";
/** Preserve every existing editable value when constructing a full replacement. */
export function invoiceRevisionFields(
  source: C.PostedTransaction,
): C.ReviseInvoiceInput["invoice"] {
  return {
    supplyType: source.supplyType ?? "intra",
    dueDate: source.dueDate,
    shippingAddressId: source.shippingAddressId ?? null,
    note: source.note,
    roundOff: source.pricing?.roundOffMode === "auto",
    ...(source.pricing?.roundOffMode === "manual"
      ? { manualRoundOffPaise: source.totals.roundOffPaise }
      : {}),
    ...(source.pricing?.invoiceDiscount ? { invoiceDiscount: source.pricing.invoiceDiscount } : {}),
    additionalCharges:
      source.pricing?.additionalCharges.map(({ id, name, amountPaise, gstRateBp, cessRateBp }) => ({
        id,
        name,
        amountPaise,
        gstRateBp,
        cessRateBp,
      })) ?? [],
    lines: source.lines.map((line) => ({
      id: line.id,
      itemId: line.itemId,
      qtyMilli: line.qtyMilli,
      ratePaise: line.ratePaise,
      gstRateBp: line.gstRateBp,
      cessRateBp: line.cessRateBp,
      discountPaise: line.discountPaise,
      rateIsInclusive: line.rateIsInclusive,
      sellingUnit: line.unitSnapshot,
      ...(line.stockAllocations ? { stockAllocations: line.stockAllocations } : {}),
      ...(line.serialSelections ? { serialSelections: line.serialSelections } : {}),
    })),
  };
}
