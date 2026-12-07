import type { ReactNode } from "react";
import { TableRegion } from "./TableRegion.tsx";

type WorkspaceTableProps = (
  | { embedded: true; label?: never; className?: never; afterTable?: never }
  | { embedded?: false; label: string; className?: string; afterTable?: ReactNode }
) & {
  tableClassName?: string;
  caption?: string;
  columns?: ReactNode;
  header: ReactNode;
  headClassName?: string;
  bodyClassName?: string;
  children?: ReactNode;
  footer?: ReactNode;
  footClassName?: string;
  busy?: boolean | undefined;
};

/** Features supply rows and state. The shared table owns native table structure and scrolling. */
export function WorkspaceTable({
  embedded, label, className, tableClassName, caption, columns, header, headClassName, bodyClassName,
  children, footer, footClassName, afterTable, busy,
}: WorkspaceTableProps) {
  const table = (
    <table className={tableClassName}>
      {caption && <caption className="sr-only">{caption}</caption>}
      {columns}
      <thead className={headClassName}>{header}</thead>
      <tbody className={bodyClassName} aria-busy={busy || undefined}>{children}</tbody>
      {footer && <tfoot className={footClassName}>{footer}</tfoot>}
    </table>
  );
  if (embedded) return table;
  return (
    <TableRegion className={className} role="region" aria-label={label} tabIndex={0}>
      {table}
      {afterTable}
    </TableRegion>
  );
}

export function TableHeaderRow({ columns }: { columns: readonly (string | { id: string; label: ReactNode })[] }) {
  return <tr>{columns.map(column => typeof column === "string"
    ? <th key={column} scope="col">{column}</th>
    : <th key={column.id} scope="col">{column.label}</th>)}</tr>;
}
