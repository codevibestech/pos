import { calcInvoiceWithPricing, parseExactScaledDecimal } from "@pos/domain";
import type { ExpenseDraftPreview } from "@pos/contracts";

export const expensePaise = (text: string) => {
  const value = parseExactScaledDecimal(text, 2);
  if (value === null || value < 0)
    throw new Error("Enter a valid non-negative amount with up to 2 decimal places.");
  return value;
};
export function expensePreviewTotals(draft: ExpenseDraftPreview) {
  const lines = draft.lines.length
    ? draft.lines.map((line) => ({
        qtyMilli: parseExactScaledDecimal(line.qty, 3) ?? 0,
        ratePaise: expensePaise(line.price),
        gstRateBp: draft.withGst ? line.gstRateBp : 0,
        rateIsInclusive: draft.withGst && line.inclusive,
      }))
    : [{ qtyMilli: 1000, ratePaise: expensePaise(draft.amount), gstRateBp: 0 }];
  return calcInvoiceWithPricing(lines, "intra", {
    roundOff: false,
    additionalCharges: draft.charges.map((charge) => ({
      id: charge.id,
      name: charge.name,
      amountPaise: expensePaise(charge.amount),
      gstRateBp: draft.withGst ? charge.gstRateBp : 0,
    })),
    invoiceDiscount:
      draft.discountType === "amount"
        ? { type: "amount", timing: "after-tax", amountPaise: expensePaise(draft.discount) }
        : {
            type: "percentage",
            timing: "after-tax",
            rateBp: parseExactScaledDecimal(draft.discount, 2) ?? 0,
          },
  });
}
