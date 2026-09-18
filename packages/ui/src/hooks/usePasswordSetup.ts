import { useRef, useState } from "react";
import { toast } from "../store/toastStore.ts";

const MIN_LENGTH = 6;

/** New-password + confirm pair, shared by register and the forgot-password reset step. */
export function usePasswordSetup() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPassword("");
    setConfirm("");
  };

  const validate = () => {
    if (password.length < MIN_LENGTH) {
      toast.error(`Password must be at least ${MIN_LENGTH} characters.`);
      ref.current?.focus();
      return false;
    }
    if (password !== confirm) {
      toast.error("Passwords do not match.");
      return false;
    }
    return true;
  };

  return { password, setPassword, confirm, setConfirm, ref, validate, reset };
}
