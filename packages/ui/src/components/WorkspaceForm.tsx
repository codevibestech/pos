import type { ComponentProps } from "react";

type WorkspaceFormProps = Omit<ComponentProps<"form">, "onSubmit" | "noValidate"> & {
  onSubmit: () => void | boolean | Promise<void | boolean>;
  onSaved?: () => void;
};

/** Keep validation and writes with the caller while sharing native form behavior. */
export function WorkspaceForm({ onSubmit, onSaved, inert, ...props }: WorkspaceFormProps) {
  return (
    <form
      {...props}
      noValidate
      inert={inert}
      onSubmit={(event) => {
        event.preventDefault();
        if (inert) return;
        void Promise.resolve(onSubmit()).then((saved) => {
          if (saved === true) onSaved?.();
        });
      }}
    />
  );
}
