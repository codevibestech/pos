import type { ReactNode } from "react";
import { FormSelect } from "./FormControls.tsx";
import "./workspace-filters.css";

export function WorkspaceFilterSection({ label, className, children, actions }: {
  label: string;
  className?: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  if (actions) {
    return (
      <div className={["workspace-filter-bar", className].filter(Boolean).join(" ")}>
        <div className="workspace-filter-fields" role="group" aria-label={label}>{children}</div>
        <div className="workspace-filter-actions">{actions}</div>
      </div>
    );
  }
  return <div className={className} role="group" aria-label={label}>{children}</div>;
}

export function WorkspaceFilterSelect({ label, value, onChange, options, labelClassName, wrapLabel = true }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  labelClassName?: string;
  wrapLabel?: boolean;
}) {
  const select = (
    <FormSelect className="workspace-filter-control" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </FormSelect>
  );
  if (!wrapLabel) return select;
  return (
    <label className={labelClassName}>
      <span className="sr-only">{label}</span>
      {select}
    </label>
  );
}
