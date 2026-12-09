import { useEffect, useMemo, useRef, useState } from "react";
import { uuidv7 } from "uuidv7";
import { Link } from "react-router-dom";
import {
  reviseInvoiceSchema,
  type FinancialDocument,
  type ReviseInvoiceInput,
  transactionResponseSchema,
} from "@pos/contracts";
import { invoiceRevisionFields, definitiveWriteRejection } from "@pos/api-client";
import { formatINR, formatScaledInteger, parseExactScaledDecimal } from "@pos/domain";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { FormInput, FormTextarea } from "../../components/FormControls.tsx";
import { Button } from "../../components/Button.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { UnsavedDraftScope } from "../../components/UnsavedDraftScope.tsx";
import { InvoiceItemPicker, type InvoiceItemSelection } from "./InvoiceItemPicker.tsx";
import type { CreateSalesInvoiceView } from "./CreateSalesInvoice.tsx";
import { SALES_INVOICES_PATH } from "./routes.ts";
export function InvoiceRevisionEditor({
  source,
  canWrite,
  preview,
  save,
  loadItems,
  loadGodowns,
}: {
  source: FinancialDocument;
  canWrite: boolean;
  preview: (
    input: ReviseInvoiceInput,
  ) => Promise<ReturnType<typeof transactionResponseSchema.parse>>;
  save: (input: ReviseInvoiceInput) => Promise<void>;
} & Pick<Parameters<typeof CreateSalesInvoiceView>[0], "loadItems" | "loadGodowns">) {
  const document = source.invoice.transaction;
  const [addedNames, setAddedNames] = useState<Record<string, string>>({});
  const lineName = (id: string, itemId: string) =>
    document.lines.find((row) => row.id === id)?.nameSnapshot ?? addedNames[itemId] ?? "Added item";
  const [fields, setFields] = useState(() => invoiceRevisionFields(document));
  const [reason, setReason] = useState(""),
    [effectiveDate, setEffective] = useState(() =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()),
    );
  const [edits, setEdits] = useState<Record<string, string>>({}),
    [error, setError] = useState(""),
    [result, setResult] = useState<ReturnType<typeof transactionResponseSchema.parse>>(),
    [picker, setPicker] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [accepted, setAccepted] = useState(false),
    [discarded, setDiscarded] = useState(false);
  const [identity] = useState(() => ({ id: uuidv7(), mutationId: uuidv7() })),
    pending = useRef<ReviseInvoiceInput | null>(null),
    action = useUIAction(),
    previewAction = useUIAction(),
    form = useRef<HTMLFormElement>(null);
  const revision = useMemo(() => ({}), [fields, reason, effectiveDate, edits]);
  useEffect(() => setResult(undefined), [revision]);
  const blocked =
    document.kind !== "sale" ||
    !!source.invoice.cancellation ||
    document.payments.length > 0 ||
    source.returns.length > 0 ||
    source.payments.some((row) => !row.payment.cancellation);
  const input = () => {
    const decimal = (key: string, value: number, places: number) => {
      const text = edits[key] ?? formatScaledInteger(value, places),
        parsed = parseExactScaledDecimal(text, places);
      if (parsed === null || parsed < 0)
        throw new Error("Use valid nonnegative quantities and amounts.");
      return parsed;
    };
    return reviseInvoiceSchema.parse({
      ...identity,
      baseVersion: document.version,
      effectiveDate,
      reason,
      invoice: {
        ...fields,
        lines: fields.lines.map((line) => ({
          ...line,
          qtyMilli: decimal(line.id + ":qty", line.qtyMilli, 3),
          ratePaise: decimal(line.id + ":rate", line.ratePaise, 2),
          discountPaise: decimal(line.id + ":discount", line.discountPaise ?? 0, 2),
          gstRateBp: decimal(line.id + ":gst", line.gstRateBp, 2),
          stockAllocations: line.stockAllocations?.map((row, index) => ({
            ...row,
            qtyMilli: decimal(line.id + ":allocation:" + index, row.qtyMilli, 3),
          })),
        })),
      },
    });
  };
  const report = (failure: unknown) => {
    setError(failure instanceof Error ? failure.message : "Could not validate this revision.");
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus(),
    );
  };
  const submit = () =>
    action.run(async () => {
      try {
        if (!canWrite || blocked) throw new Error("This invoice is not eligible for revision.");
        pending.current ??= input();
        await preview(pending.current);
        await save(pending.current);
        setAccepted(true);
        return true;
      } catch (failure) {
        if (definitiveWriteRejection(failure)) {
          pending.current = null;
          setUncertain(false);
        } else if (pending.current) setUncertain(true);
        report(failure);
        return false;
      }
    }, revision);
  const edit = (key: string, value: string) => {
    setEdits((rows) => ({ ...rows, [key]: value }));
    setResult(undefined);
  };
  const add = (selections: InvoiceItemSelection[]) => {
    setAddedNames((old) => ({
      ...old,
      ...Object.fromEntries(selections.map((row) => [row.item.id, row.item.name])),
    }));
    setFields((old) => ({
      ...old,
      lines: [
        ...old.lines,
        ...selections.map((row) => ({
          id: uuidv7(),
          itemId: row.item.id,
          qtyMilli: row.quantity,
          ratePaise: row.item.salePricePaise,
          gstRateBp: row.item.gstRateBp,
          cessRateBp: row.item.cessRateBp,
          discountPaise: 0,
          rateIsInclusive: row.item.salePriceIncludesTax ?? !!row.item.priceIsInclusive,
          ...(row.serialSelections
            ? { serialSelections: row.serialSelections }
            : row.item.type === "product"
              ? {
                  stockAllocations:
                    row.stockAllocations ??
                    Object.entries(row.quantities)
                      .filter(([, qty]) => qty > 0)
                      .map(([godownId, qtyMilli]) => ({ godownId, batchId: null, qtyMilli })),
                }
              : {}),
        })),
      ],
    }));
    setPicker(false);
    setResult(undefined);
  };
  return (
    <UnsavedDraftScope
      dirty={!accepted && !discarded}
      onDiscard={() => setDiscarded(true)}
      onSave={submit}
      savingDisabled={action.pending || uncertain}
    >
      <WorkspaceForm
        ref={form}
        className="grid gap-4 p-4"
        onSubmit={() => {
          void submit();
        }}
      >
        <WorkspaceHeader
          title={"Revise " + document.number}
          actions={<Link to={SALES_INVOICES_PATH + "/view/" + document.id}>Back to invoice</Link>}
        />
        <p>
          The original number, date and party stay fixed. The correction records a new version and
          reverses old stock before applying new allocations.
        </p>
        {blocked && (
          <p role="alert">
            Revisions require an active unpaid Sales invoice with no initial payments, active
            allocations or return history.
          </p>
        )}
        {error && (
          <p role="alert" tabIndex={-1}>
            {error}
          </p>
        )}
        <fieldset
          disabled={!canWrite || blocked || action.pending || uncertain || accepted}
          className="grid gap-3"
        >
          <label>
            Correction date
            <FormInput
              type="date"
              value={effectiveDate}
              min={document.date}
              onChange={(e) => setEffective(e.target.value)}
            />
          </label>
          <label>
            Reason
            <FormTextarea
              required
              maxLength={500}
              aria-invalid={!!error && !reason.trim()}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <WorkspaceTable
            label="Revision items"
            header={
              <tr>
                <th>Item / unit</th>
                <th>Quantity</th>
                <th>Rate ₹</th>
                <th>Discount ₹</th>
                <th>GST %</th>
                <th>Allocations</th>
                <th>Action</th>
              </tr>
            }
          >
            {fields.lines.map((line) => (
              <tr key={line.id}>
                <td>
                  {lineName(line.id, line.itemId)} · {line.sellingUnit ?? "primary"}
                </td>
                {[
                  ["qty", line.qtyMilli, 3],
                  ["rate", line.ratePaise, 2],
                  ["discount", line.discountPaise ?? 0, 2],
                  ["gst", line.gstRateBp, 2],
                ].map(([key, value, places]) => (
                  <td key={key}>
                    <FormInput
                      aria-label={String(key) + " for " + lineName(line.id, line.itemId)}
                      inputMode="decimal"
                      value={
                        edits[line.id + ":" + key] ??
                        formatScaledInteger(Number(value), Number(places))
                      }
                      onChange={(e) => edit(line.id + ":" + key, e.target.value)}
                    />
                  </td>
                ))}
                <td>
                  {line.stockAllocations?.map((row, index) => (
                    <label key={index} className="grid">
                      {row.godownId === "main" ? "Main Godown" : "Saved godown " + (index + 1)} ·{" "}
                      {document.lines
                        .find((part) => part.id === line.id)
                        ?.batchSnapshots?.find((batch) => batch.batchId === row.batchId)?.number ??
                        "Stock allocation"}
                      <FormInput
                        aria-label={
                          "Primary allocation " +
                          (index + 1) +
                          " for " +
                          lineName(line.id, line.itemId)
                        }
                        value={
                          edits[line.id + ":allocation:" + index] ??
                          formatScaledInteger(row.qtyMilli, 3)
                        }
                        onChange={(e) => edit(line.id + ":allocation:" + index, e.target.value)}
                      />
                    </label>
                  ))}
                  {line.serialSelections?.map((row) => (
                    <label key={row.serialId}>
                      <FormInput
                        type="checkbox"
                        checked
                        onChange={() =>
                          setFields((old) => ({
                            ...old,
                            lines: old.lines.map((part) =>
                              part.id === line.id
                                ? {
                                    ...part,
                                    serialSelections: part.serialSelections?.filter(
                                      (serial) => serial.serialId !== row.serialId,
                                    ),
                                  }
                                : part,
                            ),
                          }))
                        }
                      />{" "}
                      {document.lines
                        .find((part) => part.id === line.id)
                        ?.serialNumbersSnapshot?.find((serial) => serial.serialId === row.serialId)
                        ?.number ?? "Selected serial"}
                    </label>
                  ))}
                </td>
                <td>
                  <Button
                    type="button"
                    onClick={() => {
                      setFields((old) => ({
                        ...old,
                        lines: old.lines.filter((row) => row.id !== line.id),
                      }));
                      setResult(undefined);
                    }}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </WorkspaceTable>
          <Button type="button" variant="neutral" onClick={() => setPicker(true)}>
            Add Item
          </Button>
          <label>
            Due date
            <FormInput
              type="date"
              min={document.date}
              value={fields.dueDate ?? ""}
              onChange={(e) => {
                setFields((old) => ({ ...old, dueDate: e.target.value || null }));
                setResult(undefined);
              }}
            />
          </label>
          <label>
            Note
            <FormTextarea
              maxLength={4000}
              value={fields.note ?? ""}
              onChange={(e) => {
                setFields((old) => ({ ...old, note: e.target.value }));
                setResult(undefined);
              }}
            />
          </label>
          <p>Existing invoice-level discounts, charges, rounding and shipping are preserved.</p>
          <Button
            type="button"
            variant="neutral"
            onClick={() => {
              void previewAction.run(async () => {
                try {
                  setResult(await preview(input()));
                  setError("");
                  return true;
                } catch (failure) {
                  report(failure);
                  return false;
                }
              }, revision);
            }}
          >
            Preview revision
          </Button>
        </fieldset>
        {result && (
          <p role="status">
            Revised total: {formatINR(result.transaction.totals.totalPaise)} · Version{" "}
            {result.transaction.version}
          </p>
        )}
        {uncertain && (
          <p>Result unconfirmed. Retry the same revision before making further changes.</p>
        )}
        <Button
          type="submit"
          variant="primary"
          pending={action.pending}
          disabled={!canWrite || blocked || accepted}
        >
          {uncertain ? "Retry same revision" : "Save revision"}
        </Button>
      </WorkspaceForm>
      {picker && (
        <InvoiceItemPicker
          scope={document.businessId}
          scanMode={false}
          pagedItems
          loadItems={loadItems}
          loadGodowns={loadGodowns}
          initial={[]}
          showPurchasePrice
          renderCreateItem={undefined}
          onClose={() => setPicker(false)}
          onConfirm={add}
        />
      )}
    </UnsavedDraftScope>
  );
}
