import { ExpensesView } from "@pos/ui";
import { useAuth } from "../platform/AuthProvider";
import { readBusiness } from "../platform/session";
export default function Expenses() {
  const auth = useAuth();
  const context = auth.context;
  if (!context?.businessId) return null;
  const scope = { userId: context.userId, businessId: context.businessId };
  return (
    <ExpensesView
      key={scope.userId + ":" + scope.businessId}
      scope={scope.userId + ":" + scope.businessId}
      loadParties={(query) => readBusiness(scope, (api) => api.parties.list(query))}
      loadBankAccounts={() =>
        readBusiness(scope, async (api) => (await api.bankAccounts.list()).bankAccounts)
      }
    />
  );
}
