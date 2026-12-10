import { useCallback, useLayoutEffect, useState } from "react";
import type {
  TransactionsQuery,
  TransactionsResponse,
  CancelTransactionInput,
} from "@pos/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AsyncError, ContentSkeleton } from "../../components/AsyncState.tsx";
import { SalesInvoicesView, type InvoiceListFilters } from "./SalesInvoices.tsx";
import { financialInvalidationKeys } from "../readPolicy.ts";
type SalesFilters = InvoiceListFilters;
type SalesRange = Parameters<typeof SalesInvoicesView>[0]["range"];

export type InvoiceListing = {
  range: SalesRange;
  filters: SalesFilters;
  page: number;
  period?: string;
};

function defaultListing(): InvoiceListing {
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
  kind = "sale",
  userId,
  businessId,
  load,
  onCancel,
  initialListing,
  onListingChange,
}: {
  kind?: "sale" | "purchase";
  userId: string;
  businessId: string;
  load: (query: TransactionsQuery & { mobile?: string }) => Promise<TransactionsResponse>;
  onCancel?: (id: string, input: CancelTransactionInput) => Promise<void>;
  initialListing?: InvoiceListing | undefined;
  onListingChange?: ((listing: InvoiceListing) => void) | undefined;
}) {
  const cache = useQueryClient();
  const purchase = kind === "purchase";
  const label = purchase ? "purchase invoices" : "sales invoices";
  const [listing, setListing] = useState(() => initialListing ?? defaultListing());
  const { range, filters, page, period } = listing;
  useLayoutEffect(() => onListingChange?.(listing), [listing, onListingChange]);
  const changeFilters = useCallback((next: SalesFilters) => {
    setListing((previous) => {
      const { search, mobile, status, overdue, sortBy, sortDirection } = previous.filters;
      const unchanged =
        search === next.search &&
        mobile === next.mobile &&
        status === next.status &&
        overdue === next.overdue &&
        sortBy === next.sortBy &&
        sortDirection === next.sortDirection;
      return unchanged ? previous : { ...previous, filters: next, page: 1 };
    });
  }, []);
  const changeRange = useCallback((next: SalesRange, preset?: string) => {
    setListing((previous) => ({ ...previous, range: next, page: 1, ...(preset && { period: preset }) }));
  }, []);
  const changePage = useCallback((next: number) => {
    setListing((previous) => ({ ...previous, page: next }));
  }, []);
  const invoices = useQuery({
    queryKey: [purchase ? "purchase-invoices" : "sales-invoices", userId, businessId, range, filters, page],
    queryFn: () => load({ kind, ...range, ...filters, page, perPage: 25 }),
  });

  const { status: selectedStatus, ...summaryFilters } = filters;
  const summary = useQuery({
    queryKey: ["purchase-invoices", userId, businessId, "summary", range, summaryFilters],
    enabled: purchase && !!selectedStatus,
    queryFn: () => load({ kind, ...range, ...summaryFilters, page: 1, perPage: 1 }),
  });

  return (
    <SalesInvoicesView
      kind={kind}
      totals={purchase && selectedStatus ? summary.data?.summary : invoices.data?.summary}
      data={invoices.data}
      page={page}
      onPage={changePage}
      range={range}
      onQueryChange={changeFilters}
      initialFilters={purchase ? filters : undefined}
      initialPeriod={period}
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
            title={"Could not load " + label + "."}
            onRetry={() => {
              void invoices.refetch();
            }}
          />
        ) : invoices.isPending ? (
          <ContentSkeleton label={"Loading " + label} />
        ) : undefined
      }
    />
  );
}
