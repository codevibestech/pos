import { useCallback, useState } from "react";
import type {
  TransactionsQuery,
  TransactionsResponse,
  CancelTransactionInput,
} from "@pos/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AsyncError, ContentSkeleton } from "../../components/AsyncState.tsx";
import { SalesInvoicesView } from "./SalesInvoices.tsx";
import { financialInvalidationKeys } from "../readPolicy.ts";
type SalesFilters = Pick<
  TransactionsQuery,
  "search" | "status" | "overdue" | "sortBy" | "sortDirection"
>;
type SalesRange = Parameters<typeof SalesInvoicesView>[0]["range"];

function initialListing() {
  const end = new Date(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date()) +
      "T00:00:00Z",
  );
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  const range = {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
  const filters: SalesFilters = { sortBy: "date", sortDirection: "desc" };
  return { range, filters, page: 1 };
}

export function ConnectedSalesInvoices({
  userId,
  businessId,
  load,
  onCancel,
}: {
  userId: string;
  businessId: string;
  load: (query: TransactionsQuery) => Promise<TransactionsResponse>;
  onCancel?: (id: string, input: CancelTransactionInput) => Promise<void>;
}) {
  const cache = useQueryClient();
  const [{ range, filters, page }, setListing] = useState(initialListing);
  const changeFilters = useCallback((next: SalesFilters) => {
    setListing((previous) => {
      const { search, status, overdue, sortBy, sortDirection } = previous.filters;
      const unchanged =
        search === next.search &&
        status === next.status &&
        overdue === next.overdue &&
        sortBy === next.sortBy &&
        sortDirection === next.sortDirection;
      return unchanged ? previous : { ...previous, filters: next, page: 1 };
    });
  }, []);
  const changeRange = useCallback((next: SalesRange) => {
    setListing((previous) => ({ ...previous, range: next, page: 1 }));
  }, []);
  const changePage = useCallback((next: number) => {
    setListing((previous) => ({ ...previous, page: next }));
  }, []);
  const invoices = useQuery({
    queryKey: ["sales-invoices", userId, businessId, range, filters, page],
    queryFn: () => load({ kind: "sale", ...range, ...filters, page, perPage: 25 }),
  });

  return (
    <SalesInvoicesView
      data={invoices.data}
      page={page}
      onPage={changePage}
      range={range}
      onQueryChange={changeFilters}
      onCancelInvoice={
        onCancel
          ? async (id, input) => {
              await onCancel(id, input);
              void Promise.all(
                financialInvalidationKeys(userId, businessId).map((queryKey) =>
                  cache.invalidateQueries({ queryKey }),
                ),
              );
            }
          : undefined
      }
      onRange={changeRange}
      status={
        invoices.isError || invoices.isPaused ? (
          <AsyncError
            title="Could not load sales invoices."
            onRetry={() => {
              void invoices.refetch();
            }}
          />
        ) : invoices.isPending ? (
          <ContentSkeleton label="Loading sales invoices" />
        ) : undefined
      }
    />
  );
}
