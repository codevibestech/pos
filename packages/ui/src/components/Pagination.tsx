import type { ReactNode } from "react";
import { Button } from "./Button.tsx";

type PaginationDisplay = {
  status?: ReactNode;
  buttonClassName?: string;
};

/** The parent owns layout and supplies a callback for each available direction. */
export function PaginationControls({ previous, next, status, buttonClassName }: PaginationDisplay & {
  previous?: (() => void) | undefined;
  next?: (() => void) | undefined;
}) {
  return (
    <>
      <Button type="button" className={buttonClassName} disabled={!previous} onClick={previous}>
        Previous
      </Button>
      {status != null && <span>{status}</span>}
      <Button type="button" className={buttonClassName} disabled={!next} onClick={next}>
        Next
      </Button>
    </>
  );
}

export function PagePagination({
  page, onPageChange, pageInfo, hasNextPage, maxPage, pending, ...display
}: PaginationDisplay & {
  page: number;
  onPageChange: (page: number) => void;
  pageInfo?: { perPage: number; totalCount: number } | undefined;
  hasNextPage?: boolean;
  maxPage?: number;
  pending?: boolean;
}) {
  const hasNext = hasNextPage ?? (pageInfo !== undefined && page * pageInfo.perPage < pageInfo.totalCount);
  const canGoNext = hasNext && (maxPage === undefined || page < maxPage);
  return (
    <PaginationControls
      {...display}
      previous={!pending && page > 1 ? () => onPageChange(page - 1) : undefined}
      next={!pending && canGoNext ? () => onPageChange(page + 1) : undefined}
    />
  );
}

export function LoadMoreButton({ children = "Load more", ...props }: {
  children?: ReactNode;
  className?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return <Button type="button" {...props}>{children}</Button>;
}
