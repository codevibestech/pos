import { useEffect, useRef, useState } from "react";
import { toast } from "../store/toastStore.ts";

const digitsOnly = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

interface UsePhoneFieldOptions {
  /** Skip autofocus while the host is hidden (a closed drawer, an earlier step). */
  active?: boolean;
}

/** The +91 mobile number field, shared by every auth screen. */
export function usePhoneField({ active = true }: UsePhoneFieldOptions = {}) {
  const [phone, setPhoneValue] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const setPhone = (value: string) => setPhoneValue(digitsOnly(value, 10));
  const reset = () => setPhoneValue("");

  useEffect(() => {
    if (active) ref.current?.focus();
  }, [active]);

  const validate = () => {
    if (phone.length !== 10) {
      toast.error("Enter a 10-digit mobile number.");
      ref.current?.focus();
      return false;
    }
    return true;
  };

  return { phone, setPhone, ref, validate, reset };
}
