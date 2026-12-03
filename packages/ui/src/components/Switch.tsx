import type { ComponentProps } from "react";
import "./switch.css";
import { FormInput } from "./FormControls.tsx";

type SwitchProps = Omit<ComponentProps<"input">, "type" | "role">;

/** Native checkbox interaction with the shared switch appearance. */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <FormInput
      {...props}
      type="checkbox"
      role="switch"
      className={className ? `pos-switch ${className}` : "pos-switch"}
    />
  );
}
