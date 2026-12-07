import type { ComponentProps, ReactNode } from "react";
import { Search } from "lucide-react";
import { FormInput } from "./FormControls.tsx";
import "./workspace-directory.css";

export function WorkspaceDirectoryLayout({ sidebar, children, contentLabel, contentClassName, className }: {
  sidebar: ReactNode;
  children: ReactNode;
  contentLabel?: string;
  contentClassName?: string;
  className?: string;
}) {
  return (
    <div className={["workspace-directory-layout", className].filter(Boolean).join(" ")}>
      {sidebar}
      <section className={["workspace-directory-content", contentClassName].filter(Boolean).join(" ")}
        aria-label={contentLabel}>{children}</section>
    </div>
  );
}

export function WorkspaceDirectorySidebar({ label, toolbar, mobilePicker, cardRows, children }: {
  label: string;
  toolbar: ReactNode;
  mobilePicker?: ReactNode;
  cardRows?: boolean;
  children: ReactNode;
}) {
  return (
    <aside className="workspace-directory-sidebar" aria-label={label}
      data-card-rows={cardRows || undefined} data-mobile-picker={Boolean(mobilePicker) || undefined}>
      <div className="workspace-directory-toolbar">
        {toolbar}
        {mobilePicker && <div className="workspace-directory-picker">{mobilePicker}</div>}
      </div>
      <div className="workspace-directory-list">{children}</div>
    </aside>
  );
}

export function WorkspaceDirectorySearch({ label, placeholder = label, value, maxLength, onChange, inputProps }: {
  label: string;
  placeholder?: string;
  value: string;
  maxLength?: number;
  onChange: (value: string) => void;
  inputProps?: Pick<ComponentProps<typeof FormInput>, "type" | "autoFocus" | "onKeyDown">;
}) {
  return (
    <label className="workspace-directory-search">
      <Search size={16} aria-hidden="true" />
      <span className="sr-only">{label}</span>
      <FormInput {...inputProps} placeholder={placeholder} value={value} maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
