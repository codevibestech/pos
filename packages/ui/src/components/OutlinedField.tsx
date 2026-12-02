import { cloneElement, isValidElement, useId, type HTMLAttributes, type ReactNode } from "react";

type OutlinedFieldProps = {
  label: string;
  error?: string | undefined;
  children: ReactNode;
} & ({ appearance?: "preview" } | { appearance: "invoice"; required?: boolean; errorId?: string });

/** Common caption and error wiring for an existing native control. */
export function OutlinedField(props: OutlinedFieldProps) {
  const generatedId = useId();
  const invoice = props.appearance === "invoice";
  const { label, error, children } = props;
  const errorId = (invoice ? props.errorId : undefined) ?? generatedId;
  const control = isValidElement<HTMLAttributes<HTMLElement>>(children)
    ? cloneElement(children, {
        "aria-label": children.props["aria-label"] ?? label,
        "aria-invalid": Boolean(error),
        "aria-describedby": error ? errorId : undefined,
      })
    : children;

  return (
    <label className={invoice ? undefined : "preview-field expense-field"}>
      <span className="outlined-field-caption" data-persistent={invoice ? undefined : true}>
        {label}
        {invoice && props.required && <span className="invoice-required"> *</span>}
      </span>
      {control}
      {error && (
        <small
          id={errorId}
          className={invoice ? "invoice-error" : undefined}
          role={invoice ? undefined : "alert"}
        >
          {error}
        </small>
      )}
    </label>
  );
}
