import { useRef, type ComponentProps, type ReactNode } from "react";
import { FormInput } from "./FormControls.tsx";

type FilePickerProps = Omit<ComponentProps<"input">,
  "type" | "ref" | "children" | "multiple" | "value" | "defaultValue" | "onChange"
> & {
  onFileChange: (file: File | undefined) => void;
  children?: (open: () => void) => ReactNode;
};

/** Native single-file selection. The caller owns previews, validation and storage. */
export function FilePicker({ onFileChange, children, ...props }: FilePickerProps) {
  const input = useRef<HTMLInputElement>(null);

  return <>
    <FormInput
      {...props}
      ref={input}
      type="file"
      onChange={(event) => {
        const control = event.currentTarget;
        const file = control.files?.[0];
        control.value = "";
        onFileChange(file);
      }}
    />
    {children?.(() => input.current?.click())}
  </>;
}
