import type { ComponentProps } from "react";
import { Spinner } from "./Spinner.tsx";
import "./button.css";

type ButtonProps = ComponentProps<"button"> & {
  variant?: "neutral" | "primary";
  pending?: boolean | undefined;
};

export function Button({ variant, pending, className, disabled, children, ...props }: ButtonProps) {
  const classes = [
    className,
    variant && `pos-action-button pos-action-button--${variant}`,
    pending !== undefined && "pos-pending-button",
  ]
    .filter(Boolean)
    .join(" ");

  if (pending === undefined) {
    return (
      <button {...props} className={classes || undefined} disabled={disabled}>
        {children}
      </button>
    );
  }

  return (
    <button
      {...props}
      className={classes}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
    >
      <span className="pos-pending-label">{children}</span>
      {pending && <Spinner />}
    </button>
  );
}

export function IconButton(props: ButtonProps & { "aria-label": string }) {
  return <Button {...props} />;
}
