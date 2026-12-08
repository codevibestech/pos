import { useQuery } from "@tanstack/react-query";
import { SalesInvoiceDetailView } from "@pos/ui";
import { useAuth } from "@pos/ui/auth";
import { createFinancialWorkspaceClient } from "@pos/api-client";
import { uuidSchema } from "@pos/contracts";
import { useParams } from "react-router-dom";
import { desktopAuth } from "../platform/auth";
import { PARTIES_PATH } from "../config";

export default function SalesInvoiceDetail() {
  const { invoiceId = "" } = useParams();
  const { context, session } = useAuth();
  const scope = context?.businessId
    ? { userId: context.userId, businessId: context.businessId }
    : null;
  const invoice = useQuery({
    queryKey: ["sales-invoice", scope?.userId, scope?.businessId, invoiceId],
    enabled: !!scope && uuidSchema.safeParse(invoiceId).success,
    retry: false,
    queryFn: () =>
      createFinancialWorkspaceClient((operation, args) =>
        desktopAuth.financialRequest({ scope: scope!, operation, args }),
      ).transaction(invoiceId),
  });
  return (
    <>
      <p role="status" className="px-4 py-2 text-sm">
        Downloaded invoice snapshot. Financial changes and printing will be enabled after the
        offline posting foundation is complete.
      </p>
      <SalesInvoiceDetailView
        key={scope?.businessId + ":" + invoiceId}
        invoiceId={invoiceId}
        businessName={
          session?.businesses.find((row) => row.id === scope?.businessId)?.name ?? "My Business"
        }
        backTo={{
          to: invoice.data
            ? PARTIES_PATH + "/" + invoice.data.transaction.partyId + "?tab=transactions"
            : PARTIES_PATH,
          label: "Back to Party Transactions",
        }}
        data={invoice.data?.transaction.kind === "sale" ? invoice.data : undefined}
        loading={invoice.isFetching}
        failed={invoice.isError}
        onRetry={() => {
          void invoice.refetch();
        }}
      />
    </>
  );
}
