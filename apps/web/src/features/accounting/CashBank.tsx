import { useMemo } from "react";
import { ConnectedCashBankView, type CashBankWorkspace } from "@pos/ui";
import { useAuth } from "../auth/AuthProvider.tsx";
import { readBusiness, sessionController } from "../auth/session.ts";

/** Cash & Bank over the API: balances and statements are derived on the server. */
export default function CashBank() {
  const { context } = useAuth();
  const userId = context?.userId, businessId = context?.businessId, role = context?.role;
  const workspace = useMemo<CashBankWorkspace | null>(() => {
    if (!userId || !businessId) return null;
    const scope = { userId, businessId };
    const write = <T,>(run: Parameters<typeof sessionController.withBusiness<T>>[2]) => sessionController.withBusiness(userId, businessId, run);
    return {
      scope: userId + ":" + businessId,
      owner: role === "owner",
      client: {
        summary: () => readBusiness(scope, (api) => api.cashBank.summary()),
        statement: (input) => readBusiness(scope, (api) => api.cashBank.statement(input)),
        createEntry: (input) => write((api) => api.cashBank.createEntry(input)),
      },
      loadBanks: () => readBusiness(scope, async (api) => (await api.bankAccounts.list({ includeArchived: "true" })).bankAccounts),
      createBank: (input) => write((api) => api.bankAccounts.create(input)),
    };
  }, [userId, businessId, role]);
  return workspace && <ConnectedCashBankView key={workspace.scope} workspace={workspace} />;
}
