import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { Button } from "../../components/Button.tsx";
import { LoadingSpinner } from "../../components/AsyncState.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Settings, Trash2 } from "lucide-react";
import { uuidv7 } from "uuidv7";
import { useQuery } from "@tanstack/react-query";
import {
  expenseDraftPreviewSchema,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_PREVIEW_TAX_RATES,
  type ExpenseDraftPreview,
  type ExpenseItemPreview,
  type PartiesQuery,
  type PartiesResponse,
  type BankAccount,
} from "@pos/contracts";
import { formatINR } from "@pos/domain";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useFormValidation } from "../../hooks/useFormValidation.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { UnsavedNavigation } from "../../components/UnsavedNavigation.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { ExpenseField, ExpenseItemPicker } from "./ExpenseDialogs.tsx";
import { expensePreviewTotals } from "./expensePreview.ts";
import { PartySelector } from "../parties/PartySelector.tsx";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { FormInput, FormSelect, FormTextarea } from "../../components/FormControls.tsx";

export function ExpenseEditor({
  initial,
  editing,
  customNumbering,
  categories,
  items,
  onSave,
  onClose,
  onSettings,
  onCategories,
  onItem,
  saveError,
  scope,
  loadParties,
  loadBankAccounts,
}: {
  initial: ExpenseDraftPreview;
  editing: boolean;
  customNumbering: boolean;
  categories: { id: string; name: string }[];
  items: ExpenseItemPreview[];
  onSave: (draft: ExpenseDraftPreview) => boolean;
  onClose: () => void;
  onSettings: () => void;
  onCategories: () => void;
  onItem: (item?: ExpenseItemPreview) => void;
  saveError?: string;
  scope: string;
  loadParties?: ((query: PartiesQuery) => Promise<PartiesResponse>) | undefined;
  loadBankAccounts?: (() => Promise<BankAccount[]>) | undefined;
}) {
  const [draft, setDraft] = useState(initial);
  const [picker, setPicker] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (closing) onClose();
  }, [closing, onClose]);
  const form = useRef<HTMLFormElement>(null);
  const action = useUIAction();
  const revision = useMemo(() => ({}), [draft]);
  const set = <K extends keyof ExpenseDraftPreview>(key: K, value: ExpenseDraftPreview[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));
  const bankPayment = draft.paymentMode !== "" && draft.paymentMode !== "Cash";
  const banks = useQuery({
    ...workspaceReadPolicy,
    queryKey: ["expense-bank-accounts", scope],
    enabled: bankPayment && !!loadBankAccounts,
    queryFn: () => loadBankAccounts!(),
  });
  const activeBanks = banks.data?.filter((bank) => bank.archivedAt === null) ?? [];
  let total: ReturnType<typeof expensePreviewTotals> | null = null;
  let calculationError = "";
  try {
    total = expensePreviewTotals(draft);
    if (total.totalPaise <= 0) calculationError = "Total expense must be greater than zero.";
  } catch (error) {
    calculationError = error instanceof Error ? error.message : "Check amounts.";
  }
  const validation = useFormValidation(expenseDraftPreviewSchema, draft, {
    extraErrors: {
      ...(calculationError ? { amount: calculationError } : {}),
      ...(bankPayment &&
      draft.bankAccountId &&
      banks.isSuccess &&
      !activeBanks.some((bank) => bank.id === draft.bankAccountId)
        ? { bankAccountId: "Select an active bank account." }
        : {}),
    },
  });
  const save = async (closeAfter = true) => {
    const value = validation.validate();
    if (!value) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
      );
      return false;
    }
    return action.run(() => {
      if (onSave(value) === false) return false;
      if (closeAfter) setClosing(true);
      return true;
    }, revision);
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useUnsavedClose({
    dirty,
    onClose: () => setClosing(true),
    onSave: save,
    savingDisabled: action.pending,
  });
  const lineChange = (id: string, key: "qty" | "price" | "gstRateBp", value: string | number) =>
    set(
      "lines",
      draft.lines.map((line) => (line.lineId === id ? { ...line, [key]: value } : line)),
    );
  return (
    <>
      <section
        className="expense-page expense-editor"
        onKeyDown={(event) => {
          if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
            event.preventDefault();
            guard.requestClose();
          }
        }}
      >
        <WorkspaceHeader
          title={editing ? "Edit Expense" : "Create Expense"}
          headingClassName="expense-title"
          leading={<WorkspaceBackButton label="Back to expenses" iconSize={18} onBack={guard.requestClose} />}
          badge={<span>Session preview</span>}
          actionsClassName="expense-actions"
          actions={<>
            <Button
              type="button"
              aria-label="Quick Expense Settings"
              title="Quick Expense Settings"
              onClick={onSettings}
            >
              <Settings size={16} />
            </Button>
            <Button type="button" onClick={guard.requestClose}>
              Cancel
            </Button>
            <Button
              type="button"
              className="expense-primary"
              disabled={action.pending}
              onClick={() => void save()}
            >
              Save Preview
            </Button>
          </>}
        />
        <WorkspaceForm
          ref={form}
          noValidate
          onSubmit={() => {
            void save();
          }}
          className="expense-editor-body"
        >
          <fieldset disabled={action.pending}>
            <p className="expense-muted">
              Local preview only. Nothing is posted to accounts, stock, GST reports or bank ledgers.
            </p>
            {saveError && (
              <p role="alert" className="expense-error">
                {saveError}
              </p>
            )}
            <div className="expense-editor-cards">
              <section className="expense-form-card">
                <label className="expense-toggle">
                  Expense With GST
                  <FormInput
                    type="checkbox"
                    role="switch"
                    checked={draft.withGst}
                    onChange={(event) => set("withGst", event.target.checked)}
                  />
                </label>
                {draft.withGst && (
                  <PartySelector
                    scope={scope}
                    loadParties={loadParties}
                    selected={draft.partyId ? { id: draft.partyId, name: draft.party } : null}
                    onChange={(party) =>
                      setDraft((current) => ({
                        ...current,
                        partyId: party?.id ?? null,
                        party: party?.name ?? "",
                      }))
                    }
                  />
                )}
                <ExpenseField label="Expense Category *" error={validation.errors.categoryId}>
                  <FormSelect
                    aria-label="Expense Category"
                    aria-invalid={!!validation.errors.categoryId}
                    value={draft.categoryId}
                    onChange={(event) => set("categoryId", event.target.value)}
                  >
                    <option value="">Select Category</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </FormSelect>
                </ExpenseField>
                <Button type="button" className="expense-link" onClick={onCategories}>
                  Add/Manage Category
                </Button>
                <div className="expense-fields">
                  {customNumbering && (
                    <ExpenseField label="Expense Prefix" error={validation.errors.prefix}>
                      <FormInput
                        aria-label="Expense Prefix"
                        maxLength={40}
                        value={draft.prefix}
                        onChange={(event) => set("prefix", event.target.value)}
                      />
                    </ExpenseField>
                  )}
                  <ExpenseField label="Expense Number *" error={validation.errors.sequence}>
                    <FormInput
                      aria-label="Expense Number"
                      inputMode="numeric"
                      aria-invalid={!!validation.errors.sequence}
                      value={draft.sequence}
                      onChange={(event) => set("sequence", event.target.value)}
                    />
                  </ExpenseField>
                </div>
              </section>
              <section className="expense-form-card">
                <div className="expense-fields">
                  <ExpenseField
                    label="Original Invoice Number"
                    error={validation.errors.originalNumber}
                  >
                    <FormInput
                      aria-label="Original Invoice Number"
                      maxLength={200}
                      value={draft.originalNumber}
                      onChange={(event) => set("originalNumber", event.target.value)}
                    />
                  </ExpenseField>
                  <ExpenseField label="Date *" error={validation.errors.date}>
                    <FormInput
                      aria-label="Expense Date"
                      type="date"
                      aria-invalid={!!validation.errors.date}
                      value={draft.date}
                      onChange={(event) => set("date", event.target.value)}
                    />
                  </ExpenseField>
                  <ExpenseField label="Payment Mode">
                    <FormSelect
                      aria-label="Payment Mode"
                      value={draft.paymentMode}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          paymentMode: event.target.value as ExpenseDraftPreview["paymentMode"],
                          bankAccountId: null,
                          bankAccountName: "",
                        }))
                      }
                    >
                      <option value="">Select</option>
                      {EXPENSE_PAYMENT_MODES.map((mode) => (
                        <option key={mode}>{mode}</option>
                      ))}
                    </FormSelect>
                  </ExpenseField>
                  {bankPayment && (
                    <div>
                      <ExpenseField
                        label="Payment Made From"
                        error={validation.errors.bankAccountId}
                      >
                        <FormSelect
                          value={draft.bankAccountId ?? ""}
                          onChange={(event) => {
                            const bank = activeBanks.find((row) => row.id === event.target.value);
                            setDraft((current) => ({
                              ...current,
                              bankAccountId: bank?.id ?? null,
                              bankAccountName: bank?.name ?? "",
                            }));
                          }}
                          disabled={banks.isFetching || !loadBankAccounts || banks.isError}
                        >
                          <option value="">Select</option>
                          {activeBanks.map((bank) => (
                            <option key={bank.id} value={bank.id}>
                              {bank.name}
                            </option>
                          ))}
                        </FormSelect>
                      </ExpenseField>
                      {banks.isFetching && !banks.data && <LoadingSpinner compact label="Loading bank accounts" />}
                      {!loadBankAccounts && (
                        <p className="expense-muted">Bank account list is not connected.</p>
                      )}
                      {banks.isError && (
                        <p role="alert" className="expense-error">
                          Could not load bank accounts.{" "}
                          <Button type="button" onClick={() => void banks.refetch()}>
                            Retry
                          </Button>
                        </p>
                      )}
                      {banks.isSuccess && !activeBanks.length && (
                        <p className="expense-muted">No active bank accounts are available.</p>
                      )}
                    </div>
                  )}
                </div>
                <ExpenseField label="Note" error={validation.errors.note}>
                  <FormTextarea
                    aria-label="Expense Note"
                    maxLength={2000}
                    rows={3}
                    placeholder="Enter notes"
                    value={draft.note}
                    onChange={(event) => set("note", event.target.value)}
                  />
                </ExpenseField>
              </section>
            </div>
            {!!draft.lines.length && (
              <TableRegion className="expense-table-wrap">
                <WorkspaceTable
                  embedded
                  header={<tr>
                    <th>No.</th>
                    <th>Items</th>
                    <th>Qty</th>
                    <th>Price / Item (₹)</th>
                    {draft.withGst && <th>GST</th>}
                    <th>Amount</th>
                    <th>Actions</th>
                  </tr>}
                >
                  {draft.lines.map((line, index) => (
                    <tr key={line.lineId}>
                      <td>{index + 1}</td>
                      <td>
                        {line.name}
                        <small>
                          {line.unit}
                          {draft.withGst
                            ? ` · ${line.inclusive ? "With tax" : "Without tax"}`
                            : ""}
                        </small>
                      </td>
                      <td>
                        <FormInput
                          aria-label={`Quantity for ${line.name}`}
                          aria-invalid={!!validation.errors[`lines.${index}.qty`]}
                          inputMode="decimal"
                          value={line.qty}
                          onChange={(event) => lineChange(line.lineId, "qty", event.target.value)}
                        />
                      </td>
                      <td>
                        <FormInput
                          aria-label={`Price for ${line.name}`}
                          aria-invalid={!!validation.errors[`lines.${index}.price`]}
                          inputMode="decimal"
                          value={line.price}
                          onChange={(event) =>
                            lineChange(line.lineId, "price", event.target.value)
                          }
                        />
                      </td>
                      {draft.withGst && (
                        <td>
                          <FormSelect
                            aria-label={`GST for ${line.name}`}
                            value={line.gstRateBp}
                            onChange={(event) =>
                              lineChange(line.lineId, "gstRateBp", Number(event.target.value))
                            }
                          >
                            {EXPENSE_PREVIEW_TAX_RATES.map((rate) => (
                              <option key={rate} value={rate}>
                                {rate / 100}%
                              </option>
                            ))}
                          </FormSelect>
                        </td>
                      )}
                      <td>
                        {total?.lines[index] ? formatINR(total.lines[index]!.totalPaise) : "—"}
                      </td>
                      <td>
                        <Button
                          type="button"
                          title={`Remove ${line.name}`}
                          aria-label={`Remove ${line.name}`}
                          onClick={() =>
                            set(
                              "lines",
                              draft.lines.filter((value) => value.lineId !== line.lineId),
                            )
                          }
                        >
                          <Trash2 size={15} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </WorkspaceTable>
              </TableRegion>
            )}
            <Button
              type="button"
              className="expense-add-item"
              aria-invalid={!!validation.errors.lines}
              onClick={() => setPicker(true)}
            >
              <Plus size={14} />
              Add Item
            </Button>
            {Object.entries(validation.errors)
              .filter(([key]) => key.startsWith("lines"))
              .map(([key, message]) => (
                <p key={key} className="expense-error" role="alert">
                  {message}
                </p>
              ))}
            {!draft.lines.length && !draft.withGst && (
              <ExpenseField label="Total Expense Amount (₹) *" error={validation.errors.amount}>
                <FormInput
                  aria-label="Total Expense Amount"
                  inputMode="decimal"
                  aria-invalid={!!validation.errors.amount}
                  value={draft.amount}
                  onChange={(event) => set("amount", event.target.value)}
                />
              </ExpenseField>
            )}
            {(draft.withGst || draft.charges.length > 0 || draft.discount !== "0") && (
              <div className="expense-adjustments">
                {draft.charges.map((charge, index) => (
                  <div className="expense-charge" key={charge.id}>
                    <ExpenseField
                      label="Charge name"
                      error={validation.errors[`charges.${index}.name`]}
                    >
                      <FormInput
                        aria-label={`Charge name ${index + 1}`}
                        aria-invalid={!!validation.errors[`charges.${index}.name`]}
                        value={charge.name}
                        onChange={(event) =>
                          set(
                            "charges",
                            draft.charges.map((value) =>
                              value.id === charge.id
                                ? { ...value, name: event.target.value }
                                : value,
                            ),
                          )
                        }
                      />
                    </ExpenseField>
                    <ExpenseField
                      label="Amount (₹)"
                      error={validation.errors[`charges.${index}.amount`]}
                    >
                      <FormInput
                        aria-label={`Charge amount ${index + 1}`}
                        inputMode="decimal"
                        aria-invalid={!!validation.errors[`charges.${index}.amount`]}
                        value={charge.amount}
                        onChange={(event) =>
                          set(
                            "charges",
                            draft.charges.map((value) =>
                              value.id === charge.id
                                ? { ...value, amount: event.target.value }
                                : value,
                            ),
                          )
                        }
                      />
                    </ExpenseField>
                    <FormSelect
                      aria-label={`Charge GST ${index + 1}`}
                      value={charge.gstRateBp}
                      onChange={(event) =>
                        set(
                          "charges",
                          draft.charges.map((value) =>
                            value.id === charge.id
                              ? { ...value, gstRateBp: Number(event.target.value) }
                              : value,
                          ),
                        )
                      }
                    >
                      {EXPENSE_PREVIEW_TAX_RATES.map((rate) => (
                        <option key={rate} value={rate}>
                          {rate / 100}% GST
                        </option>
                      ))}
                    </FormSelect>
                    <Button
                      type="button"
                      aria-label={`Remove charge ${index + 1}`}
                      onClick={() =>
                        set(
                          "charges",
                          draft.charges.filter((value) => value.id !== charge.id),
                        )
                      }
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  className="expense-link"
                  onClick={() =>
                    set("charges", [
                      ...draft.charges,
                      { id: uuidv7(), name: "", amount: "0", gstRateBp: 0 },
                    ])
                  }
                >
                  + Add Additional Charges
                </Button>
                <div className="expense-fields">
                  <ExpenseField label="Discount type">
                    <FormSelect
                      aria-label="Discount type"
                      value={draft.discountType}
                      onChange={(event) =>
                        set(
                          "discountType",
                          event.target.value as ExpenseDraftPreview["discountType"],
                        )
                      }
                    >
                      <option value="amount">Amount (₹)</option>
                      <option value="percentage">Percentage (%)</option>
                    </FormSelect>
                  </ExpenseField>
                  <ExpenseField label="Discount" error={validation.errors.discount}>
                    <FormInput
                      aria-label="Discount"
                      inputMode="decimal"
                      aria-invalid={!!validation.errors.discount}
                      value={draft.discount}
                      onChange={(event) => set("discount", event.target.value)}
                    />
                  </ExpenseField>
                </div>
              </div>
            )}
            {validation.errors.amount && (draft.lines.length > 0 || draft.withGst) && (
              <p role="alert" className="expense-error">
                {validation.errors.amount}
              </p>
            )}
            <div className="expense-totals">
              <span>
                Taxable amount <strong>{total ? formatINR(total.taxablePaise) : "—"}</strong>
              </span>
              {draft.withGst && (
                <>
                  <span>
                    CGST <strong>{total ? formatINR(total.cgstPaise) : "—"}</strong>
                  </span>
                  <span>
                    SGST <strong>{total ? formatINR(total.sgstPaise) : "—"}</strong>
                  </span>
                </>
              )}
              <span>
                Total Expense Amount <strong>{total ? formatINR(total.totalPaise) : "—"}</strong>
              </span>
            </div>
            <p className="expense-muted">
              Preview uses shared POS calculations, same-state GST and after-tax invoice discount.
              Reference tax/ITC and posting rules are not verified.
            </p>
          </fieldset>
        </WorkspaceForm>
      </section>
      {guard.confirmation}
      <UnsavedNavigation
        dirty={dirty && !action.pending && !closing}
        onSave={() => save(false)}
        onDiscard={() => {}}
        savingDisabled={action.pending}
      />
      {picker && (
        <ExpenseItemPicker
          items={items}
          onClose={() => setPicker(false)}
          onCreate={() => onItem()}
          onEdit={onItem}
          onAdd={(values) =>
            set("lines", [
              ...draft.lines,
              ...values.map((item) => ({ ...item, lineId: uuidv7(), qty: "1" })),
            ])
          }
        />
      )}
    </>
  );
}
