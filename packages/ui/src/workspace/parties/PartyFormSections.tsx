import { IconButton, Button } from "../../components/Button.tsx";
import type { InputHTMLAttributes } from "react";
import { ExternalLink, Info, Pencil, Plus, Trash2 } from "lucide-react";
import { isPhoneInputEdit, type PartyPreviewDraft, type PartySettingsPreview } from "@pos/contracts";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";
import { PartyCategorySelect } from "./PartyCategorySelect.tsx";
import { PartyAddressFields, PartyField, PartyInput } from "./PartyFields.tsx";

interface PartyFormFields {
  draft: PartyPreviewDraft;
  errors: Record<string, string>;
  change: <K extends keyof PartyPreviewDraft>(field: K, value: PartyPreviewDraft[K]) => void;
}

type TextField = Exclude<keyof PartyPreviewDraft, "type" | "openingDirection" | "billing" | "shipping" | "customValues">;
type TextOptions = Pick<InputHTMLAttributes<HTMLInputElement>, "placeholder" | "required" | "disabled" | "type" | "maxLength" | "max" | "autoComplete">;

function DraftInput({ form, field, label, ...options }: TextOptions & {
  form: PartyFormFields;
  field: TextField;
  label: string;
}) {
  const update = (event: { currentTarget: HTMLInputElement }) => {
    const value = event.currentTarget.value;
    if (field !== "phone" || isPhoneInputEdit(value)) form.change(field, value);
  };
  return (
    <PartyInput
      label={label}
      name={field}
      value={String(form.draft[field] ?? "")}
      onChange={update}
      onInput={options.type === "date" ? update : undefined}
      maxLength={200}
      error={form.errors[field]}
      {...options}
    />
  );
}

export function PartyBasicFields({ form, live, editing, openingLocked, hasOpening, onEditCategory }: {
  form: PartyFormFields;
  live: boolean;
  editing: boolean;
  openingLocked: boolean;
  hasOpening: boolean;
  onEditCategory: (name: string | null) => void;
}) {
  const { draft, errors, change } = form;
  const openingHint = openingLocked
    ? "Saved opening entries are read-only."
    : editing
      ? "An opening balance can be added once, before accounting activity."
      : "Optional. A non-zero balance requires an As of Date.";
  return (
    <>
      <section className="party-form-card party-form-grid" aria-label="Basic details">
        <PartyField label="Party Type" required>
          <div className="party-type-options" role="radiogroup" aria-label="Party Type">
            {(["Customer", "Supplier"] as const).map((type) => (
              <label key={type}>
                {type}
                <FormInput type="radio" name="type" value={type} checked={draft.type === type} onChange={() => change("type", type)} />
              </label>
            ))}
          </div>
        </PartyField>
        <PartyCategorySelect onEditCategory={onEditCategory} value={draft.category} onChange={(value) => change("category", value)} />
        <DraftInput form={form} field="name" label="Party Name" placeholder="Enter Name" required />
        <DraftInput form={form} field="phone" label="Mobile Number" placeholder="Enter Mobile Number" type="tel" autoComplete="tel" maxLength={undefined} />
        <DraftInput form={form} field="gstin" label="GSTIN" placeholder="Ex: 29ABCDE1234F1Z5" maxLength={15} />
        <DraftInput form={form} field="pan" label="PAN Number" placeholder="Enter PAN Number" maxLength={undefined} />
        <p className="party-form-note party-form-wide">GSTIN lookup is not available. Enter details manually.</p>
      </section>
      <section className="party-form-card party-form-grid" aria-label="Email and opening balance">
        <DraftInput form={form} field="email" label="Email" placeholder="Enter Email" type="email" maxLength={254} />
        <PartyField label="Opening Balance" error={errors.openingBalance}>
          <div className="party-input-group">
            <span>₹</span>
            <FormInput disabled={openingLocked} aria-invalid={Boolean(errors.openingBalance)}
              aria-label="Opening Balance" name="openingBalance" inputMode="decimal" maxLength={20}
              value={draft.openingBalance} onChange={(event) => change("openingBalance", event.target.value)} />
            <FormSelect disabled={openingLocked} aria-label="Opening balance direction" value={draft.openingDirection}
              onChange={(event) => change("openingDirection", event.target.value as PartyPreviewDraft["openingDirection"])}>
              <option value="collect">To Collect</option>
              <option value="pay">To Pay</option>
            </FormSelect>
          </div>
          {live && <small>{openingHint}</small>}
        </PartyField>
        {live && (hasOpening || Boolean(draft.openingAsOfDate)) && (
          <DraftInput form={form} field="openingAsOfDate" label="As of Date" placeholder="" type="date"
            disabled={openingLocked} required={hasOpening && !openingLocked} />
        )}
      </section>
    </>
  );
}

export function PartyAddressSection({ form, live, onEditShipping }: {
  form: PartyFormFields;
  live: boolean;
  onEditShipping: (index: number) => void;
}) {
  const { draft, errors, change } = form;

  function setDefault(index: number) {
    change("shipping", draft.shipping.map((address, position) => ({ ...address, isDefault: position === index })));
  }

  function remove(index: number) {
    const remaining = draft.shipping.filter((_, position) => position !== index);
    const hasDefault = remaining.some((address) => address.isDefault);
    change("shipping", remaining.map((address, position) => ({
      ...address,
      isDefault: hasDefault ? !!address.isDefault : position === 0,
    })));
  }

  return (
    <>
      <section className="party-form-card party-form-grid" aria-label="Billing address">
        <PartyAddressFields value={draft.billing} onChange={(value) => change("billing", value)} errors={errors} />
      </section>
      <section className="party-form-card party-shipping-list" aria-label="Shipping addresses">
        {draft.shipping.map((address, index) => (
          <div className="party-shipping-entry" key={address.id ?? index}>
            <div>
              <strong>{address.name}</strong>
              <p>{address.address}</p>
              {live && (
                <label>
                  <FormInput type="radio" name="defaultShipping" checked={!!address.isDefault} onChange={() => setDefault(index)} />
                  Default shipping address
                </label>
              )}
              <p>{[address.city, address.state, address.pincode].filter(Boolean).join(", ")}</p>
            </div>
            <IconButton type="button" aria-label={`Edit shipping address ${index + 1}`} onClick={() => onEditShipping(index)}><Pencil size={17} /></IconButton>
            <IconButton type="button" aria-label={`Remove shipping address ${index + 1}`} onClick={() => remove(index)}><Trash2 size={17} /></IconButton>
          </div>
        ))}
        <Button type="button" className="party-add-shipping" disabled={draft.shipping.length >= 20} onClick={() => onEditShipping(-1)}>
          <Plus size={16} />Add New Shipping Address
        </Button>
      </section>
    </>
  );
}

export function PartyCreditFields({ form, wholeDayCredit }: { form: PartyFormFields; wholeDayCredit: boolean }) {
  const { draft, errors, change } = form;
  return (
    <section className="party-form-card party-form-grid" aria-label="Credit settings">
      <PartyField label="Credit Period" error={errors.creditPeriod}>
        <div className="party-input-group">
          <FormInput aria-invalid={Boolean(errors.creditPeriod)} aria-label="Credit Period" name="creditPeriod" inputMode="numeric"
            maxLength={4} value={draft.creditPeriod} onChange={(event) => change("creditPeriod", event.target.value)} />
          <FormSelect aria-label="Credit period unit" value={draft.creditUnit}
            onChange={(event) => change("creditUnit", event.target.value as PartyPreviewDraft["creditUnit"])}>
            <option value="days">Days</option>
            <option value="weeks">Weeks</option>
            <option value="months" disabled={wholeDayCredit}>Months{wholeDayCredit ? " (pending clarification)" : ""}</option>
          </FormSelect>
        </div>
      </PartyField>
      <PartyField label="Credit Limit" error={errors.creditLimit}>
        <div className="party-input-group">
          <span>₹</span>
          <FormInput aria-invalid={Boolean(errors.creditLimit)} aria-label="Credit Limit" name="creditLimit"
            inputMode="decimal" maxLength={20} value={draft.creditLimit} onChange={(event) => change("creditLimit", event.target.value)} />
        </div>
      </PartyField>
    </section>
  );
}

export function PartyContactFields({ form, today }: { form: PartyFormFields; today: string }) {
  return (
    <section className="party-form-card party-form-grid" aria-label="Contact person details">
      <DraftInput form={form} field="contactName" label="Contact Person Name" placeholder="Ex: Ankit Mishra" />
      <DraftInput form={form} field="dateOfBirth" label="Date of Birth" placeholder="" type="date" maxLength={10} max={today} />
    </section>
  );
}

export function PartyBankFields({ form }: { form: PartyFormFields }) {
  return (
    <section className="party-form-card party-form-grid" aria-label="Party bank account">
      <DraftInput form={form} field="bankNumber" label="Bank Account Number" placeholder="Ex: 123456789" maxLength={34} required />
      <DraftInput form={form} field="bankConfirm" label="Re-Enter Bank Account Number" placeholder="Ex: 123456789" maxLength={34} required />
      <DraftInput form={form} field="ifsc" label="IFSC Code" placeholder="Ex: ICIC0001234" maxLength={11} />
      <DraftInput form={form} field="accountHolder" label="Account Holder's Name" placeholder="Ex: Babu Lal" />
      <DraftInput form={form} field="bankName" label="Bank Name" placeholder="Ex: ICICI Bank" />
      <DraftInput form={form} field="branchName" label="Branch Name" placeholder="Ex: Mumbai" />
      <DraftInput form={form} field="upi" label="UPI ID" placeholder="Ex: babulal@upi" />
    </section>
  );
}

export function PartyCustomValueFields({ form, fields, onOpenSettings }: {
  form: PartyFormFields;
  fields: PartySettingsPreview["customFields"];
  onOpenSettings: () => void;
}) {
  const { draft, change } = form;
  return (
    <section className="party-form-card">
      {fields.length > 0 && (
        <div className="party-form-grid party-custom-values">
          {fields.map((field) => (
            <PartyInput key={field.id} name={`customValues.${field.id}`} label={field.name}
              value={draft.customValues[field.id] ?? ""} maxLength={2000}
              onChange={(event) => change("customValues", { ...draft.customValues, [field.id]: event.target.value })} />
          ))}
        </div>
      )}
      <p className="party-custom-note">
        <Info size={17} />To add/manage party custom fields go to{" "}
        <Button type="button" onClick={onOpenSettings}>Party Settings<ExternalLink size={15} /></Button>
      </p>
    </section>
  );
}
