import { PaginationControls } from "../../components/Pagination.tsx";

export function StockHistoryPageControls({
  offset,
  nextOffset,
  onChange,
}: {
  offset: number;
  nextOffset: number | null | undefined;
  onChange: (offset: number) => void;
}) {
  return (
    <PaginationControls
      previous={offset ? () => onChange(Math.max(0, offset - 50)) : undefined}
      next={nextOffset == null ? undefined : () => onChange(nextOffset)}
    />
  );
}
