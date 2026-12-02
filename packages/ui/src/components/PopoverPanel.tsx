import type { ComponentProps } from "react";

/** The top-layer panel for controls positioned by useDropdownPopover. */
export function PopoverPanel({ style, ...props }: Omit<ComponentProps<"div">, "popover">) {
  return (
    <div
      {...props}
      popover="manual"
      style={{ position: "fixed", margin: 0, overflowY: "auto", ...style }}
    />
  );
}
