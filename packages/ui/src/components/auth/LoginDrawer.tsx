import { Button } from "../Button.tsx";
import { WorkspaceForm } from "../WorkspaceForm.tsx";
import { PendingButton } from '../AsyncState.tsx';
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { QrCode, ShieldCheck, Smartphone } from "lucide-react";
import { Drawer } from "../Drawer.tsx";
import { OtpFields } from "./OtpFields.tsx";
import { PasswordField } from "./PasswordField.tsx";
import { QrLoginPanel } from "./QrLoginPanel.tsx";
import { usePhoneField } from "../../hooks/usePhoneField.ts";
import { useOtpStep } from "../../hooks/useOtpStep.ts";
import { usePasswordSetup } from "../../hooks/usePasswordSetup.ts";
import { useMockAuthAdapter, type AuthUIAdapter } from "../../workspace/authAdapter.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { toast } from "../../store/toastStore.ts";

// 'otp' and 'set-password' are shared by two journeys that need the same two steps:
// a brand-new number (register) and an existing one whose password was forgotten
// (reset). `creatingAccount` is the only thing that tells them apart.
type Step = "phone" | "password" | "otp" | "set-password" | "qr";

const darkButtonClass =
  "flex w-full items-center justify-center gap-2 rounded-[10px] bg-ink py-3 text-sm font-semibold text-white transition hover:bg-ink/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const primaryButtonClass =
  "w-full rounded-[10px] bg-primary py-3 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:bg-primary-hover active:bg-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs text-ink-faint">
      <span className="h-px flex-1 bg-border" />
      Or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

/** Muted "+91 98765 43210" chip — the number is locked in for the rest of the flow. */
function LockedPhone({ phone, onEdit }: { phone: string; onEdit?: () => void }) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold text-ink-muted">Mobile number</span>
        {onEdit && (
          <Button type="button" onClick={onEdit} className="text-xs font-semibold text-primary underline-offset-2 hover:underline">
            Change number
          </Button>
        )}
      </div>
      <p className="rounded-[10px] border border-border bg-surface-alt px-3.5 py-2.5 text-sm font-semibold tabular-nums text-ink-muted">
        +91 {phone}
      </p>
    </div>
  );
}

interface LoginDrawerProps {
  auth?: AuthUIAdapter;
  onSuccess?: () => void;
  open: boolean;
  onClose: () => void;
}

export function LoginDrawer({ open, onClose, auth: suppliedAuth, onSuccess }: LoginDrawerProps) {
  const navigate = useNavigate();
  const mockAuth = useMockAuthAdapter();
  const auth = suppliedAuth ?? mockAuth;
  const action = useUIAction();
  const [step, setStep] = useState<Step>("phone");
  // True when 'otp'/'set-password' were reached because the number had no account
  // (register-in-place); false when reached via "Forgot password?" on an existing one.
  const [creatingAccount, setCreatingAccount] = useState(false);
  const phoneField = usePhoneField({ active: open && step === "phone" });
  const otpStep = useOtpStep({ active: open && step === "otp" });
  const passwordSetup = usePasswordSetup();
  const [loginPassword, setLoginPassword] = useState("");
  const loginPasswordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open && step === "password") loginPasswordRef.current?.focus();
  }, [open, step]);

  const title =
    step === "phone"
      ? "Login / Register"
      : step === "password"
        ? "Login"
        : step === "otp"
          ? "Verify your number"
          : step === "set-password"
            ? creatingAccount
              ? "Create your password"
              : "Reset password"
            : "Login with QR Code";

  const closeAndReset = () => {
    setStep("phone");
    setCreatingAccount(false);
    phoneField.reset();
    otpStep.reset();
    passwordSetup.reset();
    setLoginPassword("");
    onClose();
  };

  /** The number was wrong — go fix it. Keeps the digits so far. */
  const backToPhone = () => {
    setStep("phone");
    setCreatingAccount(false);
    otpStep.reset();
    passwordSetup.reset();
    setLoginPassword("");
  };

  const sendOtp = async () => { await auth.sendOtp(phoneField.phone); otpStep.startCountdown(); };
  const completeLogin = async () => {
    await auth.onAuthenticated(phoneField.phone);
    closeAndReset();
    if (onSuccess) onSuccess(); else void navigate("/app/dashboard");
  };
  const submit = async () => {
    if (step === "phone") {
      if (!phoneField.validate()) return;
      if (await auth.hasAccount(phoneField.phone)) {
        setStep("password");
      } else {
        setCreatingAccount(true);
        await sendOtp();
        setStep("otp");
      }
      return;
    }

    if (step === "password") {
      if (!await auth.verifyPassword(phoneField.phone, loginPassword)) {
        toast.error("Incorrect password.");
        return;
      }
      await completeLogin();
      return;
    }

    if (step === "otp") {
      if (!await auth.verifyOtp(phoneField.phone, otpStep.otp)) return;
      setStep("set-password");
      return;
    }

    // set-password
    if (!passwordSetup.validate()) return;
    await auth.setPassword(phoneField.phone, passwordSetup.password);
    toast.success(creatingAccount ? "Account created" : "Password reset. Logged in.");
    await completeLogin();
  };

  return (
    <Drawer
      open={open}
      onClose={() => { if (!action.pending) closeAndReset(); }}
      title={title}
      footer={
        <div className="flex items-center justify-center text-xs font-medium text-ink-muted">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-primary" />
            100% secure
          </span>
        </div>
      }
    >
      {step === "qr" ? (
        <div className="space-y-4">
          <QrLoginPanel />
          <OrDivider />

          <Button type="button" onClick={() => setStep("phone")} className={darkButtonClass}>
            <Smartphone className="size-4" />
            Login with Mobile Number
          </Button>
        </div>
      ) : (
        <WorkspaceForm noValidate={false} inert={action.pending}
          onSubmit={() => {
            void action.run(submit);
          }}
          className="space-y-5"
        >
          {step === "phone" && (
            <OtpFields
              idPrefix="login"
              phone={phoneField.phone}
              onPhoneChange={phoneField.setPhone}
              phoneRef={phoneField.ref}
              phoneError={phoneField.error}
              phoneReadOnly={false}
            />
          )}

          {step === "password" && (
            <>
              <LockedPhone phone={phoneField.phone} onEdit={backToPhone} />

              <PasswordField
                id="login-password"
                label="Password"
                value={loginPassword}
                onChange={setLoginPassword}
                inputRef={loginPasswordRef}
              />

              <Button
                type="button"
                onClick={() => { void action.run(async () => { await sendOtp(); setStep("otp"); }); }}
                className="text-xs font-semibold text-primary underline-offset-2 hover:underline"
              >
                Forgot password?
              </Button>
            </>
          )}

          {step === "otp" && (
            <OtpFields
              idPrefix="login-verify"
              phone={phoneField.phone}
              phoneReadOnly
              otp={otpStep.otp}
              onOtpChange={otpStep.setOtp}
              otpRef={otpStep.ref}
              secondsLeft={otpStep.secondsLeft}
              demo={auth.demo ?? false}
              onResend={() => void action.run(sendOtp)}
              onEditPhone={backToPhone}
            />
          )}

          {step === "set-password" && (
            <>
              <LockedPhone phone={phoneField.phone} onEdit={backToPhone} />
              <PasswordField
                id="login-new-password"
                label="New password"
                value={passwordSetup.password}
                onChange={passwordSetup.setPassword}
                inputRef={passwordSetup.ref}
                autoComplete="new-password"
                placeholder="At least 6 characters"
              />
              <PasswordField
                id="login-confirm-password"
                label="Confirm password"
                value={passwordSetup.confirm}
                onChange={passwordSetup.setConfirm}
                autoComplete="new-password"
                placeholder="Re-enter password"
              />
            </>
          )}

          <PendingButton pending={action.pending} type="submit" disabled={action.pending} className={primaryButtonClass}>
            {step === "phone" && "Continue"}
            {step === "password" && "Login"}
            {step === "otp" && "Verify OTP"}
            {step === "set-password" && (creatingAccount ? "Create account" : "Reset & Login")}
          </PendingButton>

          {step === "phone" && (
            <>
              <OrDivider />
              <Button type="button" onClick={() => setStep("qr")} className={darkButtonClass}>
                <QrCode className="size-4" />
                Login by scanning QR code
              </Button>
            </>
          )}
        </WorkspaceForm>
      )}
    </Drawer>
  );
}
