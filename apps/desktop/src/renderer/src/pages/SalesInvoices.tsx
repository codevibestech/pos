import { ConnectedSalesInvoices } from "@pos/ui";
import { useAuth } from "@pos/ui/auth";
import { desktopFinancial } from "../platform/financial";
export default function SalesInvoices() {
  const { context, canWrite } = useAuth();
  if (!context?.businessId) return null;
  const scope = { userId: context.userId, businessId: context.businessId },
    financial = desktopFinancial(scope);
  return (
    <ConnectedSalesInvoices
      key={scope.userId + ":" + scope.businessId}
      {...scope}
      load={(query) => financial.transactions(query)}
      onCancel={
        canWrite
          ? async (transactionId, input) => {
              await financial.issue({ operation: "transaction.cancel", transactionId, input });
            }
          : undefined
      }
    />
  );
}
