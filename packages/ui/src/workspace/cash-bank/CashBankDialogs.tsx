import { Button } from "../../components/Button.tsx";
import { useMemo, useState } from "react";
import {
  cashMovementFormSchema,
  type CashMovementPreview,
  type BankAccountPreviewDraft,
} from "@pos/contracts";
import {
  cashAccountEffect,
  formatINR,
  formatScaledInteger,
  parseExactScaledDecimal,
  sumPaise,
} from "@pos/domain";
import { PreviewDraftDialog, PreviewField } from "../../components/PreviewDraftDialog.tsx";
import { Modal } from "../../components/Modal.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { dateText } from "../dateRange.ts";
import { FormInput, FormSelect, FormTextarea } from "../../components/FormControls.tsx";

export function CashAdjustmentDetails({
  account,
  number,
  date,
  amountPaise,
  reducing,
  currentBalance,
  entryBalance,
  remarks,
  onClose,
}: {
  account: string;
  number: string;
  date: string;
  amountPaise: number;
  reducing: boolean;
  currentBalance: number;
  entryBalance: number;
  remarks: string;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Adjust Balance - ${number}`}
      className="cash-bank-dialog cash-adjustment-detail"
      onClose={onClose}
    >
      <div className="cash-bank-modal-body">
        <PreviewField label="Adjust money in">
          <FormSelect value="account" disabled aria-label="Adjust money in">
            <option value="account">{account}</option>
          </FormSelect>
        </PreviewField>
        <div className="cash-adjustment-choice">
          <span>Add or Reduce</span>
          <div className="cash-bank-kind" role="group" aria-label="Add or Reduce">
            <Button type="button" disabled aria-pressed={!reducing}>
              + Add Money
            </Button>
            <Button type="button" disabled aria-pressed={reducing}>
              − Reduce Money
            </Button>
          </div>
        </div>
        <div className="cash-bank-two">
          <div className="cash-bank-balance">
            <span>Current Balance</span>
            <strong>{formatINR(currentBalance)}</strong>
          </div>
          <PreviewField label="Date">
            <FormInput type="date" value={date} readOnly />
          </PreviewField>
        </div>
        <div className="cash-adjustment-amount">
          <label htmlFor="cash-adjustment-recorded-amount">Enter Amount</label>
          <div>
            <span className={reducing ? "cash-bank-danger" : "cash-adjustment-plus"}>
              {reducing ? "−" : "+"}
            </span>
            <span>₹</span>
            <FormInput
              id="cash-adjustment-recorded-amount"
              aria-label="Enter Amount"
              value={formatScaledInteger(amountPaise, 2)}
              readOnly
            />
          </div>
        </div>
        <div className="cash-bank-balance">
          <span>New balance</span>
          <strong title="Balance after this recorded entry">{formatINR(entryBalance)}</strong>
        </div>
        <PreviewField label="Remarks">
          <FormTextarea rows={3} value={remarks} readOnly />
        </PreviewField>
      </div>
    </Modal>
  );
}

export function CashMovementDialog({
  initial,
  accounts,
  onSave,
  onClose,
}: {
  initial: CashMovementPreview;
  accounts: { id: string; name: string; balance: number }[];
  onSave: (value: CashMovementPreview) => boolean;
  onClose: () => void;
}) {
  const today = dateText(new Date());
  const schema = useMemo(
    () =>
      cashMovementFormSchema(
        today,
        accounts.map((a) => a.id),
      ),
    [today, accounts],
  );
  const [remarks, setRemarks] = useState(Boolean(initial.remarks));
  const transfer = initial.kind === "transfer";
  return (
    <PreviewDraftDialog
      title={transfer ? "Transfer Balance" : "Adjust Balance"}
      className="cash-bank-dialog"
      initial={initial}
      schema={schema}
      onSave={onSave}
      onClose={onClose}
    >
      {(draft, set, errors) => {
        const source = accounts.find((a) => a.id === draft.sourceId);
        const target = accounts.find((a) => a.id === draft.destinationId);
        let amount = 0;
        amount = parseExactScaledDecimal(draft.amount, 2) ?? 0;
        let after = source?.balance ?? 0;
        try {
          if (source && amount > 0)
            after = sumPaise([
              source.balance,
              cashAccountEffect({ ...draft, amountPaise: amount }, source.id),
            ]);
        } catch {
          /* Incomplete transfer has no calculated result yet. */
        }
        return (
          <>
            <PreviewField
              label={transfer ? "Transfer money from" : "Adjust money in"}
              error={errors.sourceId}
            >
              <FormSelect value={draft.sourceId} onChange={(e) => set("sourceId", e.target.value)}>
                <option value="">Select account</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </FormSelect>
            </PreviewField>
            {transfer ? (
              <PreviewField label="Transfer money to" error={errors.destinationId}>
                <FormSelect
                  value={draft.destinationId}
                  onChange={(e) => set("destinationId", e.target.value)}
                >
                  <option value="">Select account</option>
                  {accounts
                    .filter((a) => a.id !== draft.sourceId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </FormSelect>
              </PreviewField>
            ) : (
              <div className="cash-bank-kind" role="group" aria-label="Add or Reduce">
                <Button
                  type="button"
                  aria-pressed={draft.kind === "add"}
                  onClick={() => set("kind", "add")}
                >
                  + Add Money
                </Button>
                <Button
                  type="button"
                  aria-pressed={draft.kind === "reduce"}
                  onClick={() => set("kind", "reduce")}
                >
                  − Reduce Money
                </Button>
              </div>
            )}
            {transfer && accounts.length < 2 && (
              <p className="cash-bank-hint">Add a bank account to transfer between accounts.</p>
            )}
            <div className="cash-bank-two">
              <div className="cash-bank-balance">
                <span>Current Balance</span>
                <strong>{formatINR(source?.balance ?? 0)}</strong>
              </div>
              <PreviewField label="Date" error={errors.date}>
                <FormInput
                  type="date"
                  max={today}
                  value={draft.date}
                  onChange={(e) => set("date", e.target.value)}
                />
              </PreviewField>
            </div>
            <PreviewField label="Enter Amount (₹)" error={errors.amount}>
              <FormInput
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={draft.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </PreviewField>
            <div className="cash-bank-balance">
              <span>{transfer ? "Source balance after transfer" : "New balance"}</span>
              <strong>{formatINR(after)}</strong>
            </div>
            {transfer && target && (
              <div className="cash-bank-balance">
                <span>Destination balance after transfer</span>
                <strong>{formatINR(sumPaise([target.balance, amount]))}</strong>
              </div>
            )}
            {remarks ? (
              <PreviewField label="Remarks" error={errors.remarks}>
                <FormTextarea
                  rows={3}
                  maxLength={1000}
                  value={draft.remarks}
                  onChange={(e) => set("remarks", e.target.value)}
                />
              </PreviewField>
            ) : (
              <Button type="button" className="cash-bank-link" onClick={() => setRemarks(true)}>
                + Add Remarks
              </Button>
            )}
            <p className="cash-bank-hint">
              Session preview only. No money is transferred and no accounting entry is posted.
            </p>
          </>
        );
      }}
    </PreviewDraftDialog>
  );
}

export function BankDetailsDialog({
  account,
  sharing = false,
  onEdit,
  onDelete,
  onClose,
}: {
  account: BankAccountPreviewDraft;
  sharing?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const action = useUIAction();
  const [notice, setNotice] = useState("");
  const facts = [
    ["Account Name", account.name],
    ["Account Holder's Name", account.holder],
    ["Account Number", account.number],
    ["IFSC Code", account.ifsc],
    ["Bank & Branch", [account.bank, account.branch].filter(Boolean).join(" · ")],
    ["UPI ID", account.upi],
  ];
  const copy = (value: string) =>
    action.run(async () => {
      if (!navigator.clipboard)
        throw new Error(
          "Copy is unavailable in this browser. Select and copy the displayed details.",
        );
      await navigator.clipboard.writeText(value);
      setNotice("Details copied.");
    });
  const allDetails = facts
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`)
    .join("\n");
  const shareIntent = useMemo(() => ({}), [allDetails]);
  const share = () =>
    action.run(async () => {
      if (navigator.share) {
        try {
          await navigator.share({ title: "Bank account details", text: allDetails });
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return false;
          throw error;
        }
        setNotice("Share completed.");
      } else {
        if (!navigator.clipboard)
          throw new Error("Sharing is unavailable. Select and copy the displayed details.");
        await navigator.clipboard.writeText(allDetails);
        setNotice("Share sheet unavailable. Details copied for you to share.");
      }
      return true;
    }, shareIntent);
  return (
    <Modal
      title={sharing ? "Share Account Details" : "Update Bank Account"}
      className="cash-bank-dialog"
      onClose={onClose}
    >
      <div className="cash-bank-modal-body">
        <dl className="cash-bank-facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value || "—"}
                {sharing && value && (
                  <Button
                    type="button"
                    title={`Copy ${label}`}
                    aria-label={`Copy ${label}`}
                    disabled={action.pending}
                    onClick={() => void copy(value!)}
                  >
                    Copy
                  </Button>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {notice && <p role="status">{notice}</p>}
        {sharing && (
          <p className="cash-bank-hint">
            Share opens your device’s share chooser when supported; otherwise it copies the details.
            No recipient is chosen automatically.
          </p>
        )}
      </div>
      <footer>
        {sharing ? (
          <>
            <Button type="button" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={action.pending}
              className="cash-bank-primary"
              onClick={() =>
                void copy(
                  facts
                    .filter(([, value]) => value)
                    .map(([label, value]) => `${label}: ${value}`)
                    .join("\n"),
                )
              }
            >
              Copy All Details
            </Button>
            <Button
              type="button"
              disabled={action.pending}
              className="cash-bank-primary"
              onClick={() => void share()}
            >
              Share Details
            </Button>
          </>
        ) : (
          <>
            <Button type="button" className="cash-bank-danger" onClick={onDelete}>
              Delete Account
            </Button>
            <Button type="button" className="cash-bank-primary" onClick={onEdit}>
              Edit Bank Details
            </Button>
          </>
        )}
      </footer>
    </Modal>
  );
}
