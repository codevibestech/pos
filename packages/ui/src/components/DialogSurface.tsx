import type { ComponentProps } from "react";

type DialogSurfaceProps = Omit<ComponentProps<"dialog">, "onCancel" | "aria-labelledby"> & {
  titleId: string;
  onDismiss: () => void;
  dismissDisabled?: boolean;
};

/** Let the caller's close policy handle Escape before the browser closes the dialog. */
export function DialogSurface({
  titleId,
  onDismiss,
  dismissDisabled,
  ...props
}: DialogSurfaceProps) {
  return (
    <dialog
      {...props}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!dismissDisabled) onDismiss();
      }}
    />
  );
}
