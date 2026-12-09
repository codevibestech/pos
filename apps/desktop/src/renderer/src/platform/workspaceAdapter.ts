import { restrictPreviewWorkspace, usePreviewWorkspace } from "@pos/ui";
import { usePartiesAdapter } from "@pos/ui/parties";
import { PARTIES_PATH } from "../config";
import { desktopAuth } from "./auth";
import { runDesktopPartyWorkspace } from "./partiesAdapter";
import { useAuth } from "@pos/ui/auth";
import { createFinancialWorkspaceClient } from "@pos/api-client";
import { SALES_INVOICE_DETAIL_PATH, AGEING_REPORT_PATH, type PartiesQuery } from "@pos/contracts";
import { generatePath, useLocation } from "react-router-dom";

export function useWorkspaceAdapter() {
  const preview = usePreviewWorkspace(null, { emptyParties: true });
  const { context } = useAuth();
  const { pathname, search } = useLocation();
  const report =
    pathname === AGEING_REPORT_PATH ||
    (pathname === "/app/reports/show" &&
      new URLSearchParams(search).get("report_type") === "party wise outstanding");
  const parties = usePartiesAdapter(
    PARTIES_PATH,
    runDesktopPartyWorkspace,
    undefined,
    runDesktopPartyWorkspace,
    report,
  );
  const scope = context?.businessId
    ? { userId: context.userId, businessId: context.businessId }
    : null;
  const financial = scope
    ? createFinancialWorkspaceClient((operation, args) =>
        desktopAuth.financialRequest({ scope, operation, args }),
      )
    : null;
  return {
    ...restrictPreviewWorkspace(preview),
    ...parties,
    ...(scope && financial
      ? {
          partyFinancials: {
            scope: scope.userId + ":" + scope.businessId,
            transactions: financial.transactions,
            ledger: financial.ledger,
            outstanding: financial.outstanding,
            ageing: financial.ageing,
            listParties: (query?: PartiesQuery) =>
              runDesktopPartyWorkspace(scope, (api) => api.list(query)),
            salesInvoicePath: (id: string) =>
              generatePath(SALES_INVOICE_DETAIL_PATH, { invoiceId: id }),
            sourceNote:
              "Local transaction history includes pending invoices, payments, returns and reversals. Review synchronization and conflicts in Saved Changes.",
          },
        }
      : {}),
    getBusinessCreationDraft: async () => (await desktopAuth.businessCreationDraft()) ?? undefined,
    createBusiness: desktopAuth.completeBusinessCreation,
  };
}
