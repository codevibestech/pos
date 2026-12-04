import type { ComponentProps, FormEvent } from "react";

type WorkspaceFormProps = Omit<ComponentProps<"form">, "onSubmit"> & {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void | boolean | Promise<void | boolean>;
  onSaved?: () => void;
};

/** Keep validation and writes with the caller while sharing native form behavior. */
export function WorkspaceForm({ onSubmit, onSaved, inert, noValidate = true, ...props }: WorkspaceFormProps) {
  return (
    <form
      {...props}
      noValidate={noValidate}
      inert={inert}
      onSubmit={(event) => {
        event.preventDefault();
        if (inert) return;
        void Promise.resolve(onSubmit(event)).then((saved) => {
          if (saved === true) onSaved?.();
        });
      }}
    />
  );
}
