import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@pos/ui/auth";
import { AsyncError, ContentSkeleton, SalesReturnEditor, SALES_INVOICES_PATH } from "@pos/ui";
import { financialInvalidationKeys } from "@pos/ui/query-policy";
import { uuidSchema } from "@pos/contracts";
import { desktopFinancial } from "../platform/financial";
export default function CreateSalesReturn() {
  const { context, session, canWrite } = useAuth(),
    [params] = useSearchParams(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const invoiceId = params.get("convertible_id") ?? "",
    scope = context?.businessId ? { userId: context.userId, businessId: context.businessId } : null,
    financial = scope ? desktopFinancial(scope) : null;
  const source = useQuery({
    queryKey: ["financial-document", scope?.userId, scope?.businessId, invoiceId],
    enabled: !!scope && uuidSchema.safeParse(invoiceId).success,
    queryFn: () => financial!.document(invoiceId),
  });
  if (!scope || !uuidSchema.safeParse(invoiceId).success)
    return <AsyncError title="Choose an invoice from Sales Invoices to issue a credit note." />;
  if (source.isError)
    return (
      <AsyncError
        title="Could not load the local invoice."
        onRetry={() => {
          void source.refetch();
        }}
      />
    );
  if (!source.data) return <ContentSkeleton label="Loading original invoice" />;
  if (source.data.invoice.transaction.kind !== "sale" || source.data.invoice.cancellation)
    return <AsyncError title="Credit notes require an active Sales invoice." />;
  return (
    <SalesReturnEditor
      key={scope.userId + ":" + scope.businessId + ":" + invoiceId}
      source={source.data.invoice.transaction}
      canWrite={canWrite}
      previousReturns={source.data.returns
        .filter((row) => !row.cancellation)
        .map((row) => row.transaction)}
      automaticNumbering
      prefix={() => undefined}
      register={async () => {}}
      save={async () => {
        throw new Error("Use local issuance.");
      }}
      businessName={
        session?.businesses.find((row) => row.id === scope.businessId)?.name ?? "My Business"
      }
      partyScope={scope.userId + ":" + scope.businessId}
      issue={async (input) => {
        await financial!.issue({ operation: "return.issue", input });
        await Promise.all(
          [
            ...financialInvalidationKeys(scope.userId, scope.businessId),
            ["financial-document", scope.userId, scope.businessId],
          ].map((queryKey) => cache.invalidateQueries({ queryKey })),
        );
      }}
      onSaved={() => {
        void navigate(SALES_INVOICES_PATH + "/view/" + invoiceId, { replace: true });
      }}
    />
  );
}
