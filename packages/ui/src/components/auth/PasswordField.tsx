import { useState, type Ref } from "react";
import { Eye, EyeOff } from "lucide-react";
import { authFieldClass, authFieldLabelClass } from "./fieldStyles.ts";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  autoComplete?: string;
  placeholder?: string;
}

/** Password input with a show/hide toggle. Used for login, set-password and reset-password. */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  inputRef,
  autoComplete = "current-password",
  placeholder = "Password",
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className={authFieldLabelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${authFieldClass} pr-10`}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded text-ink-faint transition hover:text-ink-muted"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  );
}
