import { useEffect, useRef, useState } from "react";
import { isPhoneInputEdit, localMobileNumberSchema } from "@pos/contracts";

interface UsePhoneFieldOptions {
  /** Skip autofocus while the host is hidden (a closed drawer, an earlier step). */
  active?: boolean;
}

/** The +91 mobile number field, shared by every auth screen. */
export function usePhoneField({ active = true }: UsePhoneFieldOptions = {}) {
  const [phone, setPhone] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const parsed = localMobileNumberSchema.safeParse(phone);
  const error = submitted && !parsed.success ? parsed.error.issues[0]?.message : undefined;
  const ref = useRef<HTMLInputElement>(null);

  const reset = () => { setPhone(""); setSubmitted(false); };

  useEffect(() => {
    if (active) ref.current?.focus();
  }, [active]);

  const validate = () => {
    setSubmitted(true);
    if (!parsed.success) {
      ref.current?.focus();
      return false;
    }
    return true;
  };

  const changePhone = (value: string) => { if (isPhoneInputEdit(value, false)) setPhone(value); };
  return { phone, setPhone: changePhone, ref, validate, reset, error };
}
