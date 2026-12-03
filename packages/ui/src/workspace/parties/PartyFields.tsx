import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { PARTY_STATE_OPTIONS, GST_STATES, type PartyAddressDraft } from "@pos/contracts";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { SearchSelect } from "../../components/SearchSelect.tsx";
import { FormInput, FormTextarea } from "../../components/FormControls.tsx";

export function PartyField({
  label,
  error,
  required,
  children,
}: {
  label: string;
  error?: string | undefined;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="party-form-field">
      <span className="outlined-field-caption">
        {label}
        {required && <em aria-hidden="true">*</em>}
      </span>
      {children}
      {error && (
        <p className="party-form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function PartyInput({
  label,
  error,
  required,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | undefined }) {
  const id = useId();
  return (
    <div className="party-form-field">
      <label className="outlined-field-caption" htmlFor={id}>
        {label}
        {required && <em aria-hidden="true">*</em>}
      </label>
      <FormInput
        {...props}
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} className="party-form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
export function PartyAddressFields({
  value,
  onChange,
  errors,
  prefix = "billing",
  shipping = false,
  disabled = false,
}: {
  value: PartyAddressDraft;
  onChange: (value: PartyAddressDraft) => void;
  errors: Record<string, string>;
  prefix?: string;
  shipping?: boolean;
  disabled?: boolean;
}) {
  const { partyIntegration: live } = useWorkspaceUI();
  const change = (key: keyof PartyAddressDraft, text: string) =>
    onChange({ ...value, [key]: text });
  const id = useId();
  return (
    <fieldset disabled={disabled} className="party-address-fields party-form-wide">
      <div className="party-form-field party-form-wide">
        <label className="outlined-field-caption" htmlFor={id}>
          {shipping ? "Shipping Address" : "Billing Address"}
          {shipping && <em>*</em>}
        </label>
        <FormTextarea
          id={id}
          name={`${prefix}.address`}
          aria-invalid={Boolean(errors[`${prefix}.address`])}
          aria-describedby={errors[`${prefix}.address`] ? `${id}-error` : undefined}
          placeholder={shipping ? "Enter Shipping Address" : "Enter Billing Address"}
          value={value.address}
          onChange={(event) => change("address", event.target.value)}
          maxLength={2000}
        />
        {errors[`${prefix}.address`] && (
          <p id={`${id}-error`} className="party-form-error" role="alert">
            {errors[`${prefix}.address`]}
          </p>
        )}
      </div>
      <PartyInput
        label="Pincode"
        name={`${prefix}.pincode`}
        placeholder="Enter Pin Code"
        inputMode="numeric"
        maxLength={6}
        value={value.pincode}
        onChange={(event) => change("pincode", event.target.value)}
        error={errors[`${prefix}.pincode`]}
      />
      <div className="party-form-field">
        <SearchSelect
          label="State"
          name={`${prefix}.state`}
          options={
            live
              ? [
                  { id: "", label: "No state" },
                  ...GST_STATES.map((row) => ({ id: String(row.code), label: row.label })),
                ]
              : PARTY_STATE_OPTIONS
          }
          value={value.state}
          onChange={(text) => change("state", text)}
        />
      </div>
      <p className="party-form-note party-form-wide">
        Pincode lookup is not available. Enter state and city manually.
      </p>
      <div className="party-form-wide">
        <PartyInput
          label="City"
          name={`${prefix}.city`}
          placeholder="Enter City"
          maxLength={200}
          value={value.city}
          onChange={(event) => change("city", event.target.value)}
          error={errors[`${prefix}.city`]}
        />
      </div>
    </fieldset>
  );
}
