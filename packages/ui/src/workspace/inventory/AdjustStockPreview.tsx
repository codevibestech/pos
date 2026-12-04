import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useRef, useState } from "react";
import { uuidv7 } from "uuidv7";
import { PendingButton } from "../../components/AsyncState.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import {
  type AdjustStockRequest,
  type Godown,
  adjustStockSchema,
  MAIN_GODOWN,
} from "@pos/contracts";
import { Calculator } from "lucide-react";
import { formatQty, parseScaledDecimal } from "@pos/domain";
import { Modal } from "../../components/Modal.tsx";
import "../parties/party-dialog.css";
import { FormInput, FormSelect, FormTextarea } from "../../components/FormControls.tsx";

const adjustmentFields = adjustStockSchema.pick({
  date: true,
  note: true,
  godownId: true,
  qtyMilli: true,
});

export function AdjustStockPreview({
  name,
  unit,
  currentQtyMilli,
  onClose,
  onSave,
  live,
}: {
  live?:
    | {
        godowns: readonly Godown[];
        balances?: readonly { godownId: string; qtyMilli: number }[] | undefined;
        save: (input: Omit<AdjustStockRequest, "itemId">) => Promise<void>;
      }
    | undefined;
  name: string;
  unit: string;
  currentQtyMilli: number;
  onClose: () => void;
  onSave: (quantity: number, date: string) => void;
}) {
  const action = useUIAction();
  const [intent] = useState(() => ({ mutationId: uuidv7() }));
  const submitted = useRef<string | null>(null);
  const [error, setError] = useState("");
  const [today] = useState(() =>
    new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date()),
  );
  const [date, setDate] = useState(today);
  const [godownId, setGodownId] = useState("");
  const [direction, setDirection] = useState("add");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const qtyMilli = parseScaledDecimal(quantity, 3);
  const signed = direction === "add" ? (qtyMilli ?? 0) : -(qtyMilli ?? 0);
  const current = live
    ? live.balances
      ? (live.balances.find((row) => row.godownId === godownId)?.qtyMilli ?? 0)
      : null
    : currentQtyMilli;
  const updated = (current ?? 0) + signed;
  const validQuantity = qtyMilli !== null && qtyMilli > 0 && Number.isSafeInteger(updated);
  const valid =
    validQuantity &&
    date <= today &&
    adjustmentFields.safeParse({ date, note, godownId, qtyMilli: signed }).success;

  return (
    <Modal
      title="Adjust Stock Quantity"
      className="party-create-dialog inventory-adjust-dialog"
      onClose={() => {
        if (!action.pending) onClose();
      }}
    >
      <WorkspaceForm noValidate={false}
        inert={action.pending}
        className="party-create-form"
        onSubmit={() => {
          if (!valid) return;
          if (!live) {
            onSave(updated, date);
            return;
          }
          const input = { ...intent, date, note, godownId, qtyMilli: signed };
          const snapshot = JSON.stringify(input);
          if (submitted.current !== null && submitted.current !== snapshot) {
            setError("Restore the previous values to retry this adjustment.");
            return;
          }
          void action.run(async () => {
            try {
              await live.save(input);
              onClose();
              return true;
            } catch (failure) {
              const status =
                failure instanceof Error && "status" in failure ? failure.status : undefined;
              if (typeof status !== "number" || status >= 500) submitted.current = snapshot;
              setError(
                failure instanceof Error ? failure.message : "Could not confirm the adjustment.",
              );
              return false;
            }
          }, intent);
        }}
      >
        <div className="inventory-adjust-layout">
          <div className="inventory-adjust-fields party-form-grid">
            <label className="party-form-field party-form-wide">
              Date
              <FormInput
                type="date"
                required
                max={today}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
            <label className="party-form-field party-form-wide">
              Godown *
              <FormSelect
                required
                value={godownId}
                onChange={(event) => setGodownId(event.target.value)}
              >
                <option value="">Select Godown</option>
                {live ? (
                  live.godowns
                    .filter((row) => !row.archived)
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))
                ) : (
                  <option value={MAIN_GODOWN}>Main Godown</option>
                )}
              </FormSelect>
            </label>
            <label className="party-form-field">
              Add or Reduce Stock
              <FormSelect value={direction} onChange={(event) => setDirection(event.target.value)}>
                <option value="add">Add (+)</option>
                <option value="reduce">Reduce (−)</option>
              </FormSelect>
            </label>
            <label className="party-form-field">
              Adjust quantity
              <span className="party-input-group">
                <FormInput
                  inputMode="decimal"
                  maxLength={80}
                  placeholder="0"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
                <span>{unit}</span>
              </span>
              {quantity && !validQuantity && (
                <small className="party-form-error">
                  Enter a positive quantity within the supported range.
                </small>
              )}
            </label>
            <label className="party-form-field party-form-wide">
              Remarks (optional)
              <FormTextarea
                maxLength={1000}
                placeholder="Enter remarks"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="party-form-error party-form-wide">
                {error}
              </p>
            )}
            {!live && (
              <p className="party-form-wide text-ink-muted">
                Preview. Stock changes apply to this session only.
              </p>
            )}
          </div>
          <aside className="inventory-adjust-summary" aria-label="Stock calculation">
            <h3>Item Name</h3>
            <p>{name}</p>
            <h3>
              <Calculator size={16} /> Stock Calculation
            </h3>
            <div className="party-form-card" aria-live="polite">
              {godownId && validQuantity ? (
                <dl>
                  <div>
                    <dt>Current Stock</dt>
                    <dd>{current === null ? "—" : `${formatQty(current)} ${unit}`}</dd>
                  </div>
                  <div className={direction === "reduce" ? "text-danger" : "text-primary-deep"}>
                    <dt>{direction === "reduce" ? "Stock Reduced" : "Stock Added"}</dt>
                    <dd>
                      {direction === "reduce" ? "−" : "+"}
                      {formatQty(qtyMilli)} {unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Updated Stock</dt>
                    <dd>{current === null ? "—" : `${formatQty(updated)} ${unit}`}</dd>
                  </div>
                </dl>
              ) : (
                <p>Select a godown and enter a quantity to see the adjustment.</p>
              )}
            </div>
          </aside>
        </div>
        <footer className="party-dialog-footer party-settings-footer">
          <Button type="button" onClick={onClose}>
            Close
          </Button>
          <PendingButton
            type="submit"
            pending={action.pending}
            className="party-dialog-save"
            disabled={!valid}
          >
            Save
          </PendingButton>
        </footer>
      </WorkspaceForm>
    </Modal>
  );
}
