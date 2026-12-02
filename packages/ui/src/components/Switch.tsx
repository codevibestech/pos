import type { ComponentProps } from "react";
import "./switch.css";

type SwitchProps = Omit<ComponentProps<"input">, "type" | "role">;

/** Native checkbox interaction with the shared switch appearance. */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <input
      {...props}
      type="checkbox"
      role="switch"
      className={className ? `pos-switch ${className}` : "pos-switch"}
    />
  );
}
