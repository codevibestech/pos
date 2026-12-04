import { Button } from "../Button.tsx";
import { useState, type Ref } from "react";
import { Eye, EyeOff } from "lucide-react";
import { authFieldClass, authFieldLabelClass } from "./fieldStyles.ts";
import { FormInput } from "../FormControls.tsx";

interface PasswordFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  autoComplete?: string;
  placeholder?: string;
  error?: string;
  onBlur?: () => void;
  name?: string;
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
  error,
  onBlur,
  name = id,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={id} className={authFieldLabelClass + " outlined-field-caption"}>
        {label}
      </label>
      <div className="relative">
        <FormInput
          ref={inputRef}
          id={id}
          name={name}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onBlur={onBlur}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${authFieldClass} pr-10`}
        />
        <Button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded text-ink-faint transition hover:text-ink-muted"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
