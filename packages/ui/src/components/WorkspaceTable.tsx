import type { ReactNode } from "react";
import { TableRegion } from "./TableRegion.tsx";

type WorkspaceTableProps = {
  label: string;
  className?: string;
  tableClassName?: string;
  caption?: string;
  header: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  afterTable?: ReactNode;
  busy?: boolean | undefined;
};

/** Features supply rows and state. The shared table owns native table structure and scrolling. */
export function WorkspaceTable({
  label, className, tableClassName, caption, header, children, footer, afterTable, busy,
}: WorkspaceTableProps) {
  return (
    <TableRegion className={className} role="region" aria-label={label} tabIndex={0}>
      <table className={tableClassName}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>{header}</thead>
        <tbody aria-busy={busy || undefined}>{children}</tbody>
        {footer && <tfoot>{footer}</tfoot>}
      </table>
      {afterTable}
    </TableRegion>
  );
}

export function TableHeaderRow({ columns }: { columns: readonly string[] }) {
  return <tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>;
}
