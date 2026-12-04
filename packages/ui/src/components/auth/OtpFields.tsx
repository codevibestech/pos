import { Button } from "../Button.tsx";
import type { Ref } from "react";
import { DEMO_OTP } from "../../hooks/useOtpStep.ts";
import { authFieldClass, authFieldLabelClass } from "./fieldStyles.ts";
import { FormInput } from "../FormControls.tsx";

interface OtpFieldsProps {
  demo?: boolean;
  idPrefix: string;
  phone: string;
  /** True once the phone number is locked in and the OTP field is showing. */
  phoneReadOnly: boolean;
  onPhoneChange?: (value: string) => void;
  phoneRef?: Ref<HTMLInputElement>;
  phoneError?: string | undefined;
  otp?: string;
  onOtpChange?: (value: string) => void;
  otpRef?: Ref<HTMLInputElement>;
  secondsLeft?: number;
  onResend?: () => void;
  /** Shown as "Change number" once the phone is locked in, so a typo isn't a dead end. */
  onEditPhone?: () => void;
}

/**
 * The mobile + OTP pair. Used two ways: editable-phone-then-OTP (register), and
 * phone-already-known-show-OTP (forgot password). The OTP props are only read
 * when `phoneReadOnly` is true, so a caller in the editable phase can omit them.
 */
export function OtpFields({
  demo = true,
  idPrefix,
  phone,
  phoneReadOnly,
  onPhoneChange = () => {},
  phoneRef,
  phoneError,
  otp = "",
  onOtpChange = () => {},
  otpRef,
  secondsLeft = 0,
  onResend = () => {},
  onEditPhone,
}: OtpFieldsProps) {
  const phoneId = `${idPrefix}-phone`;
  const otpId = `${idPrefix}-otp`;

  return (
    <>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor={phoneId} className="text-xs font-semibold text-ink-muted outlined-field-caption">
            Enter your mobile number
          </label>
          {phoneReadOnly && onEditPhone && (
            <Button
              type="button"
              onClick={onEditPhone}
              className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
            >
              Change number
            </Button>
          )}
        </div>
        <div className="outlined-phone-control flex items-stretch gap-2">
          <span className="grid shrink-0 place-items-center rounded-[10px] border border-border bg-surface-alt px-3 text-sm font-semibold text-ink-body">
            +91
          </span>
          <FormInput
            ref={phoneRef}
            id={phoneId}
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="Mobile Number"
            value={phone}
            readOnly={phoneReadOnly}
            aria-invalid={!!phoneError}
            aria-describedby={phoneError ? `${phoneId}-error` : undefined}
            onChange={(event) => onPhoneChange(event.target.value)}
            className={`${authFieldClass} tabular-nums read-only:bg-surface-alt read-only:text-ink-muted`}
          />
        </div>
      </div>

      {phoneError && <p id={`${phoneId}-error`} role="alert" className="text-xs text-red-700">{phoneError}</p>}

      {phoneReadOnly && (
        <div>
          <label htmlFor={otpId} className={authFieldLabelClass + " outlined-field-caption"}>
            Enter OTP
          </label>
          <FormInput
            ref={otpRef}
            id={otpId}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="OTP"
            value={otp}
            onChange={(event) => onOtpChange(event.target.value)}
            className={`${authFieldClass} tracking-[0.5em] tabular-nums`}
          />
          <p className="mt-2 text-xs text-ink-muted">
            {secondsLeft > 0 ? (
              <>
                You can request another OTP in <span className="font-semibold text-ink">{secondsLeft}</span> seconds
              </>
            ) : (
              <Button type="button" onClick={onResend} className="font-semibold text-primary underline-offset-2 hover:underline">
                Resend OTP
              </Button>
            )}
          </p>
          {demo && <p className="mt-2 text-center text-xs text-ink-faint">
            Demo build — use OTP <span className="font-semibold text-ink-muted">{DEMO_OTP}</span>
          </p>}
        </div>
      )}
    </>
  );
}
