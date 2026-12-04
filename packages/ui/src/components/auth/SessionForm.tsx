import { Button } from "../Button.tsx";
import { WorkspaceForm } from "../WorkspaceForm.tsx";
import { PendingButton } from "../AsyncState.tsx";
import { Link } from "react-router-dom";
import type { MouseEvent } from "react";
import {
  type AuthConfig,
  type RegisterInput,
  BUSINESS_NAME_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  OTP_LENGTH,
} from "@pos/contracts";
import { PasswordField } from "./PasswordField.tsx";
import { useSessionForm } from "../../hooks/useSessionForm.ts";
import { FormInput } from "../FormControls.tsx";

export interface SessionFormProps {
  config: AuthConfig;
  register?: boolean;
  showRegistrationLink?: boolean;
  resendCooldownSeconds: number;
  login: (phone: string, password: string) => Promise<void>;
  signup: (input: RegisterInput) => Promise<void>;
  requestRegistrationOtp: (phone: string) => Promise<unknown>;
  requestOtp: (phone: string) => Promise<unknown>;
  verifyOtp: (phone: string, code: string) => Promise<void>;
  onPendingChange?: (pending: boolean) => void;
  onClose?: () => void;
  bindClose?: (request: () => void) => void;
}

/** Presentation for real, capability-driven authentication. */
export function SessionForm(props: SessionFormProps) {
  const form = useSessionForm(props);
  const { errors } = form.validation;
  let submitLabel = props.register ? "Create account" : "Login";
  if (props.config.method === "otp") submitLabel = "Verify code";
  if (!form.codeRequested && (props.config.method === "otp" || props.register))
    submitLabel = "Request code";
  return (
    <>
      <WorkspaceForm noValidate={false}
        className="space-y-4"
        onSubmit={() => {
          void form.submit();
        }}
      >
        <fieldset disabled={form.pending} className="space-y-4">
          <label className="block text-sm">
            <span className="outlined-field-caption">Mobile number</span>
            <FormInput
              id="auth-phone"
              name="phone"
              type="tel"
              autoFocus
              autoComplete="tel"
              inputMode="tel"
              value={form.phone}
              readOnly={form.codeRequested}
              placeholder="+91 mobile number"
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? "auth-phone-error" : undefined}
              className="mt-1 w-full rounded-lg border border-border p-3 aria-invalid:border-red-700"
              onChange={(event) => form.setPhone(event.target.value)}
            />
            {errors.phone && (
              <p id="auth-phone-error" role="alert" className="text-xs text-red-700">
                {errors.phone}
              </p>
            )}
          </label>
          {props.config.method === "password" && (
            <>
              <PasswordField
                id="auth-password"
                name="password"
                label="Password"
                value={form.password}
                error={errors.password ?? ""}
                onChange={form.setPassword}
                autoComplete={props.register ? "new-password" : "current-password"}
              />
              {props.register && (
                <>
                  <p className="text-xs text-ink-muted">
                    Use {PASSWORD_MIN_LENGTH}–{PASSWORD_MAX_LENGTH} characters.
                  </p>
                  <PasswordField
                    id="auth-confirmPassword"
                    name="confirmPassword"
                    label="Confirm password"
                    value={form.confirmPassword}
                    error={errors.confirmPassword ?? ""}
                    onChange={form.setConfirmPassword}
                    autoComplete="new-password"
                  />
                  <label className="block text-sm">
                    <span className="outlined-field-caption">Business name</span>
                    <FormInput
                      id="auth-businessName"
                      name="businessName"
                      autoComplete="organization"
                      maxLength={BUSINESS_NAME_MAX_LENGTH}
                      value={form.businessName}
                      onChange={(event) => form.setBusinessName(event.target.value)}
                      aria-invalid={!!errors.businessName}
                      aria-describedby={errors.businessName ? "auth-businessName-error" : undefined}
                      className="mt-1 w-full rounded-lg border border-border p-3"
                    />
                    {errors.businessName && (
                      <p id="auth-businessName-error" role="alert" className="text-xs text-red-700">
                        {errors.businessName}
                      </p>
                    )}
                  </label>
                </>
              )}
            </>
          )}
          {form.codeRequested && (
            <label className="block text-sm">
              <span className="outlined-field-caption">Verification code</span>
              <FormInput
                ref={form.codeRef}
                id="auth-code"
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={OTP_LENGTH}
                value={form.code}
                aria-invalid={!!errors.code}
                aria-describedby={errors.code ? "auth-code-error" : undefined}
                className="mt-1 w-full rounded-lg border border-border p-3"
                onChange={(event) => form.setCode(event.target.value)}
              />
              {errors.code && (
                <p id="auth-code-error" role="alert" className="text-xs text-red-700">
                  {errors.code}
                </p>
              )}
            </label>
          )}
          {form.failure && (
            <p role="alert" className="text-sm text-red-700">
              {form.failure}
            </p>
          )}
          <PendingButton
            pending={form.pending}
            className="w-full rounded-lg bg-primary p-3 font-semibold text-white"
            type="submit"
          >
            {submitLabel}
          </PendingButton>
          {form.codeRequested && (
            <div className="flex gap-4 text-sm">
              <Button type="button" onClick={form.changeNumber}>
                Change number
              </Button>
              <Button
                type="button"
                disabled={form.remaining > 0}
                onClick={() => {
                  void form.resend();
                }}
              >
                {form.remaining > 0 ? `Resend in ${form.remaining}s` : "Resend code"}
              </Button>
            </div>
          )}
        </fieldset>
        {props.config.method === "password" && (
          <p className="text-xs text-ink-muted">
            OTP login will be available when enabled. Password recovery and QR login are not
            available yet.
          </p>
        )}
        {!props.register && props.config.registrationEnabled && props.showRegistrationLink !== false && (
          <Link
            aria-disabled={form.pending}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
              if (form.pending) event.preventDefault();
            }}
            className="block text-sm text-primary"
            to="/create-account"
          >
            Create a development account
          </Link>
        )}
      </WorkspaceForm>
      {form.confirmation}
    </>
  );
}
