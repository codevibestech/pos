import {
  formatShopperDeliveryAddress,
  type OnlineQuote,
  type PreviewInvoiceResponse,
} from "@pos/contracts";
import { formatINR, formatQty, formatScaledInteger } from "@pos/domain";
import { FormInput } from "../../components/FormControls.tsx";

/** Compare immutable checkout facts with the authoritative proposed invoice. */
export function OnlineInvoiceReview({
  original,
  preview,
  reviewed,
  onReview,
  disabled,
}: {
  original: OnlineQuote;
  preview: PreviewInvoiceResponse;
  reviewed: boolean;
  onReview: (value: boolean) => void;
  disabled: boolean;
}) {
  const proposed = preview.invoice;
  const rate = (line: OnlineQuote["lines"][number]) => (
    <>
      {formatQty(line.qtyMilli)} {line.unit} · {formatINR(line.ratePaise)} ·{" "}
      {line.rateIsInclusive ? "tax inclusive" : "tax exclusive"} · GST{" "}
      {formatScaledInteger(line.gstRateBp, 2)}% · cess {formatScaledInteger(line.cessRateBp, 2)}%
    </>
  );
  return (
    <section
      className="mb-4 grid gap-3 rounded border border-border p-3"
      aria-label="Online order conversion review"
    >
      <h2 className="font-semibold">Review original and proposed invoice</h2>
      <p>
        Original total: {formatINR(original.totalPaise)} · Proposed total:{" "}
        {formatINR(proposed.totals.totalPaise)}
      </p>
      <p>
        Checkout ship-to: {original.shipping.name},{" "}
        {formatShopperDeliveryAddress(original.shipping)}
      </p>
      <p className="text-xs text-ink-muted">
        Review all items, taxes and charges. On narrow screens, scroll across the table to compare
        both columns.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left [&_td]:border-b [&_td]:border-border [&_td]:p-2 [&_th]:p-2">
          <thead>
            <tr>
              <th>Item</th>
              <th>Original checkout</th>
              <th>Proposed invoice</th>
            </tr>
          </thead>
          <tbody>
            {original.lines.map((line) => (
              <tr key={line.itemId}>
                <td>{line.name}</td>
                <td>{rate(line)}</td>
                <td>
                  {proposed.lines.some((row) => row.itemId === line.itemId)
                    ? proposed.lines
                        .filter((row) => row.itemId === line.itemId)
                        .map((row) => (
                          <div key={row.id}>
                            {rate({ ...row, name: row.nameSnapshot, unit: row.unitSnapshot })}
                            <p>
                              Discount {formatINR(row.discountPaise)} · Total{" "}
                              {formatINR(row.totalPaise)}
                            </p>
                          </div>
                        ))
                    : "Removed"}
                </td>
              </tr>
            ))}
            {proposed.lines
              .filter((line) => !original.lines.some((row) => row.itemId === line.itemId))
              .map((line) => (
                <tr key={line.id}>
                  <td>{line.nameSnapshot}</td>
                  <td>Added after checkout</td>
                  <td>{rate({ ...line, name: line.nameSnapshot, unit: line.unitSnapshot })}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <p>Original delivery including tax: {formatINR(original.deliveryPaise)}</p>
      <div>
        Proposed additional charges:{" "}
        {proposed.pricing?.additionalCharges.length
          ? proposed.pricing.additionalCharges.map((charge) => (
              <p key={charge.id}>
                {charge.name}: {formatINR(charge.amountPaise)} before GST{" "}
                {formatScaledInteger(charge.gstRateBp, 2)}% / cess{" "}
                {formatScaledInteger(charge.cessRateBp, 2)}% · {formatINR(charge.totalPaise)}{" "}
                including tax
              </p>
            ))
          : "None"}
      </div>
      {preview.issues.map((issue, index) => (
        <p role="alert" key={index}>
          {issue.message}
        </p>
      ))}
      {preview.warnings.map((warning, index) => (
        <p key={index}>{warning}</p>
      ))}
      <label className="flex items-center gap-2">
        <FormInput
          type="checkbox"
          disabled={disabled || !preview.canPost}
          checked={reviewed}
          onChange={(e) => onReview(e.target.checked)}
        />
        I reviewed the original and proposed invoice
      </label>
    </section>
  );
}
