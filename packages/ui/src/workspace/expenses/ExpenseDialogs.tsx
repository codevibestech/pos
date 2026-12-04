import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { Button } from "../../components/Button.tsx";
import {
  PreviewDraftDialog as ExpenseDraftDialog,
  PreviewField as ExpenseField,
} from "../../components/PreviewDraftDialog.tsx";
export { PreviewField as ExpenseField } from "../../components/PreviewDraftDialog.tsx";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import {
  expenseItemPreviewSchema,
  expenseCategoryPreviewSchema,
  expenseSettingsPreviewSchema,
  ITEM_MEASURING_UNITS,
  EXPENSE_PREVIEW_TAX_RATES,
  type ExpenseItemPreview,
  type ExpenseSettingsPreview,
} from "@pos/contracts";
import { formatINR } from "@pos/domain";
import { Modal } from "../../components/Modal.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { expensePaise } from "./expensePreview.ts";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";

export function ExpenseCategoryEditor({
  initial = "",
  onSave,
  onClose,
}: {
  initial?: string;
  onSave: (name: string) => boolean;
  onClose: () => void;
}) {
  return (
    <ExpenseDraftDialog
      title={initial ? "Edit Expense Category" : "Create Expense Category"}
      initial={{ name: initial }}
      schema={expenseCategoryPreviewSchema}
      onSave={(value) => onSave(value.name)}
      onClose={onClose}
    >
      {(draft, set, errors) => (
        <ExpenseField label="Category Name *" error={errors.name}>
          <FormInput
            autoFocus
            aria-label="Category Name"
            aria-invalid={!!errors.name}
            value={draft.name}
            maxLength={200}
            onChange={(event) => set("name", event.target.value)}
          />
        </ExpenseField>
      )}
    </ExpenseDraftDialog>
  );
}
export function ExpenseSettingsDialog({
  initial,
  onSave,
  onClose,
}: {
  initial: ExpenseSettingsPreview;
  onSave: (value: ExpenseSettingsPreview) => boolean;
  onClose: () => void;
}) {
  return (
    <ExpenseDraftDialog
      title="Quick Expense Settings"
      initial={initial}
      schema={expenseSettingsPreviewSchema}
      onSave={onSave}
      onClose={onClose}
    >
      {(draft, set, errors) => (
        <>
          <p className="expense-muted">Numbering preferences apply only to new preview drafts.</p>
          <label className="expense-toggle">
            Expense Prefix &amp; Sequence Number
            <FormInput
              type="checkbox"
              role="switch"
              checked={draft.customNumbering ?? false}
              onChange={(event) => set("customNumbering", event.target.checked)}
            />
          </label>
          {(draft.customNumbering || errors.prefix || errors.sequence) && (
            <div className="expense-fields">
              <ExpenseField label="Prefix" error={errors.prefix}>
                <FormInput
                  aria-label="Prefix"
                  aria-invalid={!!errors.prefix}
                  maxLength={40}
                  value={draft.prefix}
                  onChange={(event) => set("prefix", event.target.value)}
                />
              </ExpenseField>
              <ExpenseField label="Sequence Number" error={errors.sequence}>
                <FormInput
                  aria-label="Sequence Number"
                  inputMode="numeric"
                  aria-invalid={!!errors.sequence}
                  value={draft.sequence}
                  onChange={(event) => set("sequence", event.target.value)}
                />
              </ExpenseField>
            </div>
          )}
          <p>
            Expense Number: {draft.customNumbering ? draft.prefix : ""}
            {draft.sequence}
          </p>
          <label className="expense-toggle">
            Show item image on invoice
            <FormInput
              type="checkbox"
              checked={draft.showImages}
              onChange={(event) => set("showImages", event.target.checked)}
            />
          </label>
          <p className="expense-muted">
            Image preference only. Uploading images and invoice rendering are not connected.
          </p>
        </>
      )}
    </ExpenseDraftDialog>
  );
}
export function ExpenseItemEditor({
  initial,
  onSave,
  onClose,
}: {
  initial?: ExpenseItemPreview;
  onSave: (value: ExpenseItemPreview) => boolean;
  onClose: () => void;
}) {
  const defaults: ExpenseItemPreview = {
    id: uuidv7(),
    name: "",
    type: "Product",
    price: "0",
    inclusive: false,
    unit: "PCS",
    hsn: "",
    gstRateBp: 0,
    itc: "Eligible",
  };
  return (
    <ExpenseDraftDialog
      title={initial ? "Edit Expense Item" : "Create New Expense Item"}
      initial={initial ?? defaults}
      schema={expenseItemPreviewSchema}
      onSave={onSave}
      onClose={onClose}
    >
      {(draft, set, errors) => (
        <div className="expense-fields">
          <ExpenseField label="Item Name *" error={errors.name}>
            <FormInput
              autoFocus
              aria-label="Item Name"
              aria-invalid={!!errors.name}
              maxLength={200}
              value={draft.name}
              onChange={(event) => set("name", event.target.value)}
            />
          </ExpenseField>
          <ExpenseField label="Item Type">
            <FormSelect
              aria-label="Item Type"
              value={draft.type}
              onChange={(event) => set("type", event.target.value as ExpenseItemPreview["type"])}
            >
              <option>Product</option>
              <option>Service</option>
            </FormSelect>
          </ExpenseField>
          <ExpenseField label="Purchase Price (₹)" error={errors.price}>
            <FormInput
              aria-label="Purchase Price"
              inputMode="decimal"
              aria-invalid={!!errors.price}
              value={draft.price}
              onChange={(event) => set("price", event.target.value)}
            />
          </ExpenseField>
          <ExpenseField label="Price Tax">
            <FormSelect
              aria-label="Price Tax"
              value={String(draft.inclusive)}
              onChange={(event) => set("inclusive", event.target.value === "true")}
            >
              <option value="false">Without Tax</option>
              <option value="true">With Tax</option>
            </FormSelect>
          </ExpenseField>
          <ExpenseField label="Measuring Unit">
            <FormSelect
              aria-label="Measuring Unit"
              value={draft.unit}
              onChange={(event) => set("unit", event.target.value)}
            >
              {ITEM_MEASURING_UNITS.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </FormSelect>
          </ExpenseField>
          <ExpenseField label="HSN/SAC" error={errors.hsn}>
            <FormInput
              aria-label="HSN/SAC"
              aria-invalid={!!errors.hsn}
              maxLength={8}
              value={draft.hsn}
              onChange={(event) => set("hsn", event.target.value)}
            />
          </ExpenseField>
          <ExpenseField label="GST Tax rate">
            <FormSelect
              aria-label="GST Tax rate"
              value={draft.gstRateBp}
              onChange={(event) => set("gstRateBp", Number(event.target.value))}
            >
              {EXPENSE_PREVIEW_TAX_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate / 100}%
                </option>
              ))}
            </FormSelect>
          </ExpenseField>
          <ExpenseField label="ITC Applicable">
            <FormSelect
              aria-label="ITC Applicable"
              value={draft.itc}
              onChange={(event) => set("itc", event.target.value as ExpenseItemPreview["itc"])}
            >
              <option>Eligible</option>
              <option>Ineligible</option>
            </FormSelect>
          </ExpenseField>
        </div>
      )}
    </ExpenseDraftDialog>
  );
}
export function ExpenseItemPicker({
  items,
  onAdd,
  onCreate,
  onEdit,
  onClose,
}: {
  items: ExpenseItemPreview[];
  onAdd: (items: ExpenseItemPreview[]) => void;
  onCreate: () => void;
  onEdit: (item: ExpenseItemPreview) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <Modal title="Add Expense Items" className="expense-dialog expense-picker" onClose={onClose}>
      <WorkspaceFilterSection label="Expense item filters" className="expense-picker-toolbar">
        <FormInput
          autoFocus
          aria-label="Search expense items"
          placeholder="Search expense items"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <Button type="button" className="expense-link" onClick={onCreate}>
          + Create New Item
        </Button>
      </WorkspaceFilterSection>
      <TableRegion className="expense-table-wrap">
        <WorkspaceTable
          embedded
          header={<tr>
            <th>Item Name</th>
            <th>HSN/SAC</th>
            <th>Price</th>
            <th>Actions</th>
          </tr>}
        >
          {items
          .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()))
          .map((item) => (
            <tr key={item.id}>
              <td>
                <label>
                  <FormInput
                    type="checkbox"
                    aria-label={`Select ${item.name}`}
                    checked={selected.includes(item.id)}
                    onChange={() =>
                      setSelected((current) =>
                        current.includes(item.id)
                          ? current.filter((id) => id !== item.id)
                          : [...current, item.id],
                      )
                    }
                  />
                  {item.name}
                </label>
              </td>
              <td>{item.hsn || "—"}</td>
              <td>{formatINR(expensePaise(item.price))}</td>
              <td>
                <Button type="button" onClick={() => onEdit(item)}>
                  Edit
                </Button>
              </td>
            </tr>
          ))}
        </WorkspaceTable>
        {!items.length && (
          <p className="expense-empty">
            No expense items yet. Create an expense item to add it here.
          </p>
        )}
      </TableRegion>
      <footer>
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          className="expense-primary"
          disabled={!selected.length}
          onClick={() => {
            onAdd(items.filter((item) => selected.includes(item.id)));
            onClose();
          }}
        >
          Add selected
        </Button>
      </footer>
    </Modal>
  );
}
