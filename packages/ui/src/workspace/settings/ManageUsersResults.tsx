import { AsyncError, LoadingSpinner } from "../../components/AsyncState.tsx";
import { PagePagination } from "../../components/Pagination.tsx";

export function ManageUsersReadState({ query, label }: {
  query: { isPending: boolean; error: unknown; refetch: () => Promise<unknown> };
  label: string;
}) {
  if (query.error) {
    return <AsyncError title={`Could not load ${label}`} onRetry={() => { void query.refetch(); }}>
      {query.error instanceof Error ? query.error.message : null}
    </AsyncError>;
  }
  return query.isPending ? <LoadingSpinner label={`Loading ${label}`} /> : null;
}

export function ManageUsersPagination({ label, data, page, onChange, pending }: {
  label: string;
  data: { totalCount: number; pageSize: number } | undefined;
  page: number;
  onChange: (page: number) => void;
  pending?: boolean;
}) {
  if (page === 1 && (!data || data.totalCount <= data.pageSize)) return null;
  return (
    <nav className="manage-users-pagination" aria-label={label}>
      <PagePagination page={page} pageInfo={data && { perPage: data.pageSize, totalCount: data.totalCount }}
        maxPage={1_000_000} onPageChange={onChange} pending={pending ?? false}
        status={`Page ${page}`} buttonClassName="manage-users-page-button" />
    </nav>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true,
});

export function manageUsersTimestamp(at: string) {
  const date = new Date(at);
  return `${dateFormat.format(date).replaceAll("/", "-")} | ${timeFormat.format(date)}`;
}
