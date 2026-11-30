import { calcLine, type InvoiceLine } from "./gst.ts";
import { sumPaise } from "./money.ts";

/** UI quote arithmetic. No payment execution, inventory reservation or posting. */
export function calculateStorefrontQuote(
  inputs: readonly (InvoiceLine & { itemId: string; name: string; unit: string })[],
  delivery: {
    minimumOrderPaise: number;
    deliveryChargePaise: number;
    freeDeliveryEnabled: boolean;
    freeDeliveryMinimumPaise: number;
  },
) {
  const lines = inputs.map((input) => {
    const tax = calcLine(input, "inter");
    return {
      itemId: input.itemId,
      name: input.name,
      unit: input.unit,
      qtyMilli: input.qtyMilli,
      ratePaise: input.ratePaise,
      gstRateBp: input.gstRateBp,
      cessRateBp: input.cessRateBp ?? 0,
      rateIsInclusive: input.rateIsInclusive ?? false,
      taxablePaise: tax.taxablePaise,
      taxPaise: sumPaise([tax.igstPaise, tax.cessPaise]),
      totalPaise: tax.totalPaise,
    };
  });
  const itemsTotalPaise = sumPaise(lines.map((line) => line.totalPaise));
  if (itemsTotalPaise < delivery.minimumOrderPaise)
    throw new RangeError("Cart is below the minimum order value.");
  const deliveryPaise =
    delivery.freeDeliveryEnabled && itemsTotalPaise >= delivery.freeDeliveryMinimumPaise
      ? 0
      : delivery.deliveryChargePaise;
  return {
    lines,
    taxablePaise: sumPaise(lines.map((line) => line.taxablePaise)),
    taxPaise: sumPaise(lines.map((line) => line.taxPaise)),
    itemsTotalPaise,
    deliveryPaise,
    totalPaise: sumPaise([itemsTotalPaise, deliveryPaise]),
  };
}
