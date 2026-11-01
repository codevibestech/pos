import { useEffect, useRef, useState } from "react";
import { toast } from "../store/toastStore.ts";

// ponytail: no SMS gateway yet — any 10-digit number gets this fixed code.
// Replace sendOtp/verifyOtp bodies with the real endpoints; callers do not change.
export const DEMO_OTP = "123456";
const RESEND_SECONDS = 60;

const digitsOnly = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

interface UseOtpStepOptions {
  /** Skip autofocus while this step isn't the one showing. */
  active?: boolean;
}

/** The OTP field + resend countdown, shared by register and the forgot-password flow. */
export function useOtpStep({ active = true }: UseOtpStepOptions = {}) {
  const [otp, setOtpValue] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  const setOtp = (value: string) => setOtpValue(digitsOnly(value, 6));
  const reset = () => {
    setOtpValue("");
    setSecondsLeft(0);
  };

  useEffect(() => {
    if (active) ref.current?.focus();
  }, [active]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((current) => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const startCountdown = () => { setOtpValue(""); setSecondsLeft(RESEND_SECONDS); };
  const sendOtp = () => {
    startCountdown();
    toast.success("OTP sent successfully");
  };

  const verifyOtp = () => {
    if (otp !== DEMO_OTP) {
      toast.error("That OTP is not correct.");
      ref.current?.select();
      return false;
    }
    return true;
  };

  return { otp, setOtp, secondsLeft, ref, sendOtp, verifyOtp, reset, startCountdown };
}
