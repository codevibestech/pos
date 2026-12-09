import { ConnectedSalesInvoices } from "@pos/ui";
import { useAuth } from "../auth/AuthProvider.tsx";
import { readBusiness, sessionController } from "../auth/session.ts";
export default function SalesInvoices() {
  const { context } = useAuth();
  if (!context?.businessId) return null;
  const { userId, businessId, role } = context;
  return (
    <ConnectedSalesInvoices
      key={userId + ":" + businessId}
      userId={userId}
      businessId={businessId}
      load={(query) => readBusiness({ userId, businessId }, (api) => api.transactions.list(query))}
      onCancel={
        role === "owner"
          ? async (id, input) => {
              await sessionController.withBusiness(userId, businessId, (api) =>
                api.transactions.cancel(id, input),
              );
            }
          : undefined
      }
    />
  );
}
