import type { ComponentProps } from "react";
import "./table-region.css";

/** Scroll container for a native table and its optional empty state. */
export function TableRegion({ className, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className={className ? `pos-table-region ${className}` : "pos-table-region"} />
  );
}
